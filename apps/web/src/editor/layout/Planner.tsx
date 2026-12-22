import {panelLimit} from '../../../../api/src/drawings/spatial';
import {useEffect,useRef,useState} from 'react';
import {scopedFetch} from '../../session';
import {minMountHeight,maxMountHeight,mountHeight} from '../../../../api/src/drawings/mounting';
import {mounts,orientations,type Options,type Proposal} from '../../../../api/src/drawings/layout-types';
import {ModelReference} from '../../projects/EquipmentMedia';
import type {Model} from '../../../../api/src/catalog';
import {dimensions,uid,type Drawing,type Point} from '../model';
import {outline} from '../cad/Site';
import {kw} from '../sizing';
import {useFrame} from '../cad/useFrame';
import './planner.css';

import type {Inputs} from '../../../../api/src/drawings/yield';
type Props={headers:()=>Record<string,string>;weather:Inputs;d:Drawing;id:string;version:number;dirty:boolean;save:()=>void;saving:boolean;message:string;close:()=>void;accept:(d:Drawing,v:number)=>void};
const pts=(ps:Point[])=>ps.map(p=>p.x+','+p.y).join(' ');
function Preview({d,p}:{d:Drawing;p?:Proposal}){
  const base=outline(d),xs=base.map(v=>v.x),ys=base.map(v=>v.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const initial={x:x-70,y:y-70,w:w+140,h:h+140};
  const [view,set]=useState(initial);
  const pan=useRef<{at:Point;view:typeof initial;matrix:DOMMatrix;id:number}>();
  const frame=useFrame();
  function zoom(f:number){
    if(pan.current||view.w*f<80||view.w*f>60000)return;
    set({...view,x:view.x+view.w*(1-f)/2,y:view.y+view.h*(1-f)/2,w:view.w*f,h:view.h*f});
  }
  function move(e:React.PointerEvent,finish=false){
    const a=pan.current;if(!a||e.pointerId!==a.id)return;
    const b=new DOMPoint(e.clientX,e.clientY).matrixTransform(a.matrix);
    const next={...a.view,x:a.view.x+a.at.x-b.x,y:a.view.y+a.at.y-b.y};
    if(finish){frame.clear();set(next);pan.current=undefined;}else frame.paint(()=>set(next));
  }
  return <div className="opt-map">
    <svg aria-label="Layout preview" viewBox={[view.x,view.y,view.w,view.h].join(' ')}
      onPointerDown={e=>{
        if(e.button!==0||pan.current)return;
        const matrix=e.currentTarget.getScreenCTM()!.inverse();
        pan.current={matrix,at:new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix),view,id:e.pointerId};
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
      onLostPointerCapture={()=>{frame.clear();pan.current=undefined}} onWheel={e=>zoom(e.deltaY>0?1.12:1/1.12)}>
      <defs><pattern id="opt-cells" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5"/></pattern>
        <clipPath id="opt-bound"><polygon points={pts(base)}/></clipPath></defs>
      <polygon points={pts(base)} fill="#fff" stroke="#597289" strokeWidth={3}/>
      <polygon points={pts(base)} fill="none" stroke="#ebbb68" strokeOpacity=".24" strokeWidth={2*(d.roof.setback+(p?.options.edge??0))} clipPath="url(#opt-bound)"/>
      {d.roof.exclusions?.map((v,i)=><polygon key={i} points={pts(v)} fill="#d77258" stroke="#bc4027" strokeWidth={2}/>)}
      {d.roof.regions?.map(r=><polygon key={r.id} points={pts(r.points)} fill={['Roof face','Mounting area'].includes(r.kind)?'#579bd5':'#d77258'} fillOpacity=".28" stroke="#577087" strokeWidth={2}><title>{r.name}</title></polygon>)}
      {d.inverters.map(v=><rect key={v.id} x={v.x} y={v.y} width={100} height={96} fill="#324560"/>)}
      {d.panels.map(v=><rect key={v.id} x={v.x} y={v.y} width={dimensions(v).w} height={dimensions(v).h} fill="#718298" stroke="white" strokeWidth={2}/>)}
      {p?.slots.map((s,i)=><g key={i} data-slot={i} transform={'translate('+s.x+' '+s.y+')'}>
        <rect width={s.w} height={s.h} fill={s.secondary?'#466bbe':'#07796d'} stroke="#fff" strokeWidth={2}/>
        <rect width={s.w} height={s.h} fill="url(#opt-cells)"/>
        {p.options.mount==='East-west'&&<text x={s.w/2} y={s.h/2+6} textAnchor="middle" fontSize={19} fill="white">{s.row%2?'W':'E'}</text>}
      </g>)}
    </svg>
    <div className="opt-zoom"><button onClick={()=>zoom(.8)}>+</button><button onClick={()=>zoom(1.25)}>−</button><button onClick={()=>set(initial)}>Fit roof</button></div>
  </div>
}

export function Planner({headers,weather,d,id,version,dirty,save,saving,message,close,accept}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const areas=d.roof.regions?.filter(r=>['Roof face','Mounting area'].includes(r.kind))??[];
  const initial:Options={surface:'roof',orientation:'Portrait',mount:'Roof',objective:'Panels',gapX:d.roof.gap??10,gapY:d.roof.gap??10,edge:0,tilt:0,azimuth:d.roof.loosePanelAzimuth??180,alternate:false};
  const saved=d.layout?.options;
  const [choices,put]=useState<Options[]>([saved&&(['all','roof'].includes(saved.surface)||areas.some(a=>a.id===saved.surface))?saved:initial,{...initial,orientation:'Optimize'}]);
  const [index,pick]=useState(0),[results,show]=useState<Proposal[]>([]);
  const [scores,score]=useState<number[]>([]),[ranking,rank]=useState(false);
  async function compareEnergy(){
    const url=job.current;
    rank(true);fail('');
    try{
      const data=await request(url+'/energy',weather);
      if(job.current===url)score(data.scores);
    }catch(e){fail((e as Error).message);}finally{rank(false);}
  }
  const [catalog,setCatalog]=useState<Model[]>([]);
  const [running,run]=useState(false),[applying,apply]=useState(false),[error,fail]=useState('');
  const job=useRef(''),o=choices[index],p=results[index];
  const secondary=catalog.find(m=>m.id===o.secondary?.id&&m.version===o.secondary.version);
  useEffect(()=>{
    dialog.current?.showModal();
    scopedFetch('/api/v1/catalog').then(async r=>{if(r.ok)setCatalog((await r.json()).models.filter((m:Model)=>m.data.kind==='module'&&!m.retired));}).catch(()=>fail('The equipment library could not be loaded.'));
    return ()=>{job.current=''};
  },[]);
  function patch(delta:Partial<Options>){
    put(choices.map((a,i)=>i===index?{...a,...delta}:a));
    show([]);fail('');
  }
  async function request(url:string,body?:object){
    const response=await scopedFetch(url,body?{method:'PUT',body:JSON.stringify(body),headers:{'Content-Type':'application/json',...headers()}}:{});
    const data=await response.json();
    if(!response.ok)throw Error(response.status===409?'Preview unavailable or drawing changed. Reopen the latest version and generate again.':data.message||'Unable to generate the layout.');
    return data;
  }
  function cancel(){
    const url=job.current;job.current='';run(false);show([]);score([]);fail('');
    if(url)void request(url+'/cancel',{}).catch(()=>{});
  }
  async function generate(){
    cancel();
    if(choices.some(c=>c.clearanceCm!==undefined&&!(c.clearanceCm>=minMountHeight&&c.clearanceCm<=maxMountHeight))){
      fail('Use a low-edge height between '+minMountHeight+' and '+maxMountHeight+' cm in both options.');return;
    }
    const url='/api/v1/drawings/'+id+'/layout/'+uid();
    job.current=url;run(true);
    try{
      await request(url,{version,options:choices,drawing:version?undefined:d});
      if(job.current!==url){void request(url+'/cancel',{}).catch(()=>{});return;}
      while(job.current===url){
        const data=await request(url);
        if(job.current!==url)return;
        if(data.state==='ready'){show(data.results);return;}
        if(data.state!=='running')throw Error(data.error??'Preview cancelled.');
        await new Promise(resolve=>setTimeout(resolve,150));
      }
    }catch(e){if(job.current===url)fail((e as Error).message);}
    finally{if(job.current===url)run(false);}
  }
  async function commit(){
    apply(true);fail('');
    try{
      const result=await request(job.current+'/apply',{option:index});
      accept(result.drawing,result.version);
    }catch(e){fail((e as Error).message);apply(false);}
  }
  function field(key:'gapX'|'gapY'|'edge'|'tilt'|'azimuth',label:string,max=10000){
    return <label>{label}<input type="number" step="any" min={0} max={max} value={o[key]} onChange={e=>patch({[key]:Math.min(max,Math.max(0,Number(e.target.value)))})}/></label>;
  }
  const exit=()=>{if(!applying){cancel();close()}};
  return <dialog ref={dialog} className="optimizer" onCancel={e=>{e.preventDefault();exit()}} onKeyDown={e=>e.stopPropagation()}>
    <header><div><small>2D LAYOUT / {d.name}</small><h2>Automatic panel layout</h2></div><button disabled={applying} onClick={exit}>Close planner ×</button></header>
    <div className="opt-body">
      <fieldset disabled={running||applying||saving}>
        <b>Compare configurations</b>
        <div className="opt-pair">{choices.map((a,i)=><button key={i} aria-pressed={index===i} onClick={()=>pick(i)}>Option {i?'B':'A'}</button>)}</div>
        <label>Placement area<select value={o.surface} onChange={e=>patch({surface:e.target.value})}><option value="roof">Whole roof</option>
          {!!areas.length&&<option value="all">All faces and mounting areas</option>}{areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Mounting type<select value={o.mount} onChange={e=>patch({mount:e.target.value as Options['mount']})}>{mounts.map(a=><option key={a}>{a}</option>)}</select></label>
        <label>Priority<select value={o.objective} onChange={e=>patch({objective:e.target.value as Options['objective']})}><option>Panels</option><option>DC capacity</option></select></label>
        <label>Orientation<select value={o.orientation} onChange={e=>patch({orientation:e.target.value as Options['orientation']})}>{orientations.map(a=><option key={a} value={a}>{a==='Optimize'?'Optimize portrait / landscape':a==='Mixed'?'Mixed orientation':a}</option>)}</select></label>
        <div className="opt-pair">{field('gapX','Panel gap (cm)')}{field('gapY','Row gap (cm)')}</div>
        {field('edge','Extra edge setback (cm)')}
        <div className="opt-pair">{field('tilt','Tilt (°)',89)}{o.mount!=='East-west'&&field('azimuth','Azimuth (°)',360)}</div>
        <label>Low-edge height (cm)<input type="number" step="any" min={minMountHeight} max={maxMountHeight}
          placeholder={String(mountHeight(o.mount))} value={o.clearanceCm??''}
          onChange={e=>patch({clearanceCm:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>
        {o.mount==='Pitched roof'&&<small>Named surfaces supply their own slope and bearing.</small>}
        <b>{d.equipment?.module?.label??'Drawing module'} · {kw(1,d)*1000} W</b>
        <label>Additional PV module<select value={o.secondary?o.secondary.id+'/'+o.secondary.version:''} onChange={e=>{
          const m=catalog.find(m=>m.id+'/'+m.version===e.target.value);patch({secondary:m?{id:m.id,version:m.version}:undefined});
        }}><option value="">Use drawing module only</option>{catalog.filter(m=>m.id!==d.equipment?.module?.id||m.version!==d.equipment?.module?.version).map(m=><option key={m.id+'/'+m.version} value={m.id+'/'+m.version}>{m.data.manufacturer} {m.data.model} · R{m.version}</option>)}</select></label>
        {secondary&&<ModelReference kind="module" media={secondary.media} pin={{id:secondary.id,version:secondary.version,label:secondary.data.manufacturer+' '+secondary.data.model}}/>}
        <label><input type="checkbox" checked={o.alternate} onChange={e=>patch({alternate:e.target.checked})}/> Alternate row polarity</label>
        <button onClick={()=>{put(choices.map((a,i)=>i===index?a:{...o}));show([])}}>Copy settings to {index?'A':'B'}</button>
        <button onClick={()=>patch({...initial,secondary:undefined})}>Reset option</button>
      </fieldset>
      <main>
        <div className="opt-cards">{choices.map((a,i)=>{
          const v=results[i];
          return <button key={i} disabled={applying} aria-pressed={i===index} onClick={()=>pick(i)}><b>{i?'B':'A'} · {a.orientation} · {a.objective}</b>
            <strong>{v?'+'+v.slots.length+' panels · '+v.kw.toFixed(3)+' kWp':a.mount}</strong>
            {v&&scores.length===2&&<span>{Math.round(scores[i]).toLocaleString()} kWh/year {scores[i]>scores[1-i]?' · Higher yield':''}</span>}
            <small>{v?(v.approximate?'≈ ':'')+v.usable+' m² usable · '+v.tries+' patterns · '+v.checks+'/'+v.limit+' checks'+(v.limited?' · Limit reached':''):a.gapX+' / '+a.gapY+' cm gaps'}</small></button>
        })}</div>
        {p&&<div><button disabled={ranking||applying} onClick={compareEnergy}>{ranking?'Calculating…':'Compare annual yield'}</button> <small>{weather.source} · {weather.ac} kW AC · Preliminary</small></div>}
        <Preview d={d} p={p}/>
        <div className="opt-legend"><span>● New panels</span><span>● Additional model</span><span>● Existing ({d.panels.length})</span><span>● Exclusions</span></div>
        {p&&<div>{p.slots.length?<>After applying · <b>{d.panels.length+p.slots.length} panels · {(kw(d.panels,d)+p.kw).toFixed(3)} kWp</b></>:'No free positions. Check setbacks, spacing and the selected area.'} · {p.excluded.length} exclusions</div>}
        <small>Plan view · Maximum {panelLimit.toLocaleString()} panels · Heuristic search · Existing panels and strings stay in place.</small>
        {d.layout&&<small>Last applied · {d.layout.options.mount} · {d.layout.added.length} panels · {d.layout.kw.toFixed(3)} kWp · from v{d.layout.version}</small>}
      </main>
    </div>
    <footer>{error||message?<span role="alert">{error||message}</span>:<span>{version&&dirty?'Save changes before comparing.':running?'Searching for free positions…':applying?'Saving layout…':'Review the preview before saving.'}</span>}
      {running?<button onClick={cancel}>Cancel generation</button>:version&&dirty?<button disabled={saving} onClick={save}>Save drawing changes</button>:<>
        <button disabled={applying||saving} onClick={generate}>Generate panel layout</button>
        <button className="accept-layout" disabled={!p?.slots.length||applying||saving} onClick={commit}>Apply {index?'B':'A'} &amp; save</button></>}
    </footer>
  </dialog>
}
