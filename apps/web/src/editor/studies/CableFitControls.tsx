import {inverterName} from '../../../../api/src/drawings/inverterName';
import {incomingEarth} from './InverterSleeve';
import {CableSection} from '../electrical/CableSection';
import {candidates} from '../electrical/trays';
import {requiredLength} from './cableSchedule';
import {buildScene} from '../../../../api/src/drawings/solar';
import {earthRuns,routeLength} from './siteWiring';
import {setEarthPoint} from './earthPoints';
import {useMemo,useLayoutEffect,useRef,useState} from 'react';
import type {Drawing} from '../model';
import {earthFrames,earthLinks,earthIssue,type EarthRoute} from '../../../../api/src/drawings/passages';
import {defaults,sizeOpening} from './cableFit';
import type {Crossing} from './passages';

export function setEarth(d:Drawing,r:EarthRoute):Drawing{
  const routes=d.cableFit?.routes?.filter(v=>v.feed!==r.feed)??[];
  if(r.trayId||r.points)routes.push(r);
  return {...d,cableFit:{...d.cableFit!,routes}};
}

export function CableSettings({d,change,active,select,spacing}:{spacing:number;d:Drawing;change:(d:Drawing)=>boolean;active:string;select:(id:string)=>void}){
  const f=d.cableFit??defaults;
  const [error,fail]=useState('');
  const frames=earthFrames(d),links=earthLinks(d);
  const runs=useMemo(()=>d.cableFit?.inverter&&d.structures?.length?earthRuns(d,buildScene(d)):[],[d]);
  const lengths=runs.map(r=>routeLength(r.points));
  const [part,choosePart]=useState(0);
  const path=runs.find(r=>r.feed===active)?.path??[];
  const index=Math.max(0,Math.min(part,path.length-2));
  const slack=d.installationSlack?.earth??0;
  const total=lengths.reduce((a,b)=>a+b,0);
  const editing=active==='earth/points';
  const leg=links.find(l=>l.feed===active);
  const route=f.routes?.find(r=>r.feed===active);
  const [sequence,setSequence]=useState<string[]>([]);
  const [picking,pick]=useState(false);
  function reorder(order:string[]){
    if(order.length!==frames.length||new Set(order).size!==frames.length||frames.some(s=>!order.includes(s.id)))return fail('Select each structure once.');
    if(change({...d,cableFit:{...f,order}})){select('');pick(false);setSequence([]);fail('')}
    else fail('Unable to change structure order.');
  }
  function move(i:number,step:number){
    const order=frames.map(s=>s.id);
    [order[i],order[i+step]]=[order[i+step],order[i]];
    reorder(order);
  }
  function assign(r:EarthRoute){
    const next=setEarth(d,r);
    const issue=earthIssue(next);
    if(issue)return fail(issue);
    fail(change(next)?'':'Cannot update the earth route.');
  }
  const groups=new Map<string,string[]>();
  for(const p of d.wallPassages??[])if(p.sleeve){
    const ids=groups.get(p.sleeve.id)??[];
    ids.push(p.owner);groups.set(p.sleeve.id,ids);
  }
  const warnings=[...groups].filter(([id,owners])=>{
    const s=d.wallPassages!.find(p=>p.sleeve?.id===id)!.sleeve!;
    return sizeOpening(d,owners,s.sleeveMm,s.holeMm).warning;
  });
  return <>
  {!!warnings.length&&<small role="alert">Check fit at {warnings.length} saved opening(s).</small>}
  <details>
    <summary>Cable sizes &amp; earth</summary>
    <form key={JSON.stringify({...f,order:undefined,routes:undefined})} onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const num=(key:string)=>Number(data.get(key));
      const inverter=String(data.get('inverter')||'')||undefined;
      if(inverter&&!d.structures?.length)return fail('Create a structure first.');
      if(num('earthArea')===6&&num('earthOD')<2.77)return fail('Check the insulated earth diameter.');
      fail(change({...d,cableFit:{...f,area:num('area')===4?4:6,earthArea:num('earthArea')===4?4:6,earthOD:num('earthOD'),
        od4:num('od4'),od6:num('od6'),wall:num('wall'),gap:num('gap'),fill:num('fill'),inverter}})?'':'Cannot update drawing.');
    }}>
      <fieldset>
        <legend>Drawing defaults</legend>
        {(['area','earthArea'] as const).map(key=><label key={key}>{key==='area'?'PV':'Earth'} (mm²)
          <select name={key} defaultValue={f[key]} onChange={e=>{
            if(key==='earthArea'){
              const form=e.target.form!;
              (form.elements.namedItem('earthOD') as HTMLInputElement).value=(form.elements.namedItem('od'+e.target.value) as HTMLInputElement).value;
            }
          }}><option>6</option><option>4</option></select></label>)}
        <small>Insulated outside diameters (mm). Replace estimates with datasheet values.</small>
        {([['od4','4 mm² OD',2.26,200],['od6','6 mm² OD',2.77,200],['earthOD','Earth OD',2.26,200],
          ['fill','Target fill (%)',1,100],['wall','Sleeve wall (mm)',.01,100],['gap','Radial gap (mm)',0,100]] as const)
          .map(([key,label,min,max])=><label key={key}>{label}<input required type="number" step="any" name={key} min={min} max={max} defaultValue={f[key]}/></label>)}
        <small>Planning estimates only. Verify fill, earthing and hole requirements separately.</small>
      </fieldset>
      <label>Earth route<select name="inverter" defaultValue={f.inverter??''}>
        <option value="">Off</option>
        {d.inverters.map((v,i)=><option value={v.id} key={v.id}>All structures → {inverterName(d,i)}</option>)}
      </select></label>
      <small>{frames.map(s=>s.name).join(' → ')||'No structures'}</small>
      <button type="submit">Apply cable settings</button>
    </form>
  </details>
  {!!links.length&&<details className="earth-order">
      <summary>Structure order</summary>
      <button type="button" onClick={()=>{setSequence([]);pick(!picking)}}>{picking?'Cancel new order':'Pick new order'}</button>
      {picking&&<div>
        <small>Choose structures in route order. The inverter is always last.</small>
        <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
          {frames.map(s=><button style={{width:'auto'}} type="button" key={s.id} disabled={sequence.includes(s.id)}
            onClick={()=>setSequence([...sequence,s.id])}>{s.name}</button>)}
        </div>
        <p>{sequence.map(id=>frames.find(s=>s.id===id)?.name).join(' → ')} → {inverterName(d,f.inverter)}</p>
        <button type="button" disabled={!sequence.length} onClick={()=>setSequence(sequence.slice(0,-1))}>Undo last</button>
        <button type="button" disabled={sequence.length!==frames.length} onClick={()=>reorder(sequence)}>Apply order</button>
      </div>}
      <small>Changes apply immediately. Changed connections return to automatic routing.</small>
      <div style={{maxHeight:200,overflow:'auto'}}>
        {frames.map((s,i)=><div key={s.id} style={{display:'grid',gridTemplateColumns:'1fr 32px 32px',gap:3,alignItems:'center'}}>
          <span>{i+1}. {s.name}</span>
          <button type="button" aria-label={'Move '+s.name+' up'} disabled={!i} onClick={()=>move(i,-1)}>↑</button>
          <button type="button" aria-label={'Move '+s.name+' down'} disabled={i===frames.length-1} onClick={()=>move(i,1)}>↓</button>
        </div>)}
      </div>
    </details>}
  {!!links.length&&<>
    <button type="button" aria-pressed={editing} onClick={()=>select(editing?'':'earth/points')}>
      {editing?'Done editing earth points':'Edit earth points'}</button>
    {editing&&<small>Drag a numbered point to connect to the nearest rail or beam. Empty frames use the roof footprint. Esc cancels.</small>}
    <strong aria-label="Total earth cable length">Total earth cable · {total.toFixed(3)} m</strong>
    <small>Required (+{slack}%) · {requiredLength(total,slack).toFixed(3)} m</small>
    <div aria-label="Earth section lengths" style={{maxHeight:180,overflow:'auto'}}>
      {links.map(({feed,index:i})=><div key={feed} style={{display:'flex',gap:5,alignItems:'center',padding:'4px 0',borderBottom:'1px solid #385373'}}>
        <small style={{flex:1,overflowWrap:'anywhere'}}>{i+1}. {frames[i].name} → {frames[i+1]?.name??inverterName(d,f.inverter)}</small>
        <span style={{textAlign:'right',fontVariantNumeric:'tabular-nums',fontSize:12}}>
          <b>{lengths[i]?.toFixed(3)} m</b>
          <small style={{display:'block'}}>Req. {requiredLength(lengths[i],slack).toFixed(3)} m</small>
        </span>
        {editing&&f.anchors?.some(a=>a.structure===frames[i].id)&&<button type="button" style={{width:'auto'}} aria-label={'Reset earth point '+frames[i].name} onClick={()=>change(setEarthPoint(d,frames[i]))}>Reset</button>}
      </div>)}
    </div>
    <label>Earth section<select aria-label="Earth section" value={leg?.feed??''} onChange={e=>{fail('');choosePart(0);select(e.target.value);}}>
      <option value="">Edit earth route…</option>
      {links.map(({feed,index:i})=><option key={feed} value={feed}>{frames[i].name} → {frames[i+1]?.name??inverterName(d,f.inverter)}</option>)}
    </select></label>
    {leg&&<>
      <label>Share DC tray<select aria-label="Share DC tray" value={route?.trayId??''} onChange={e=>{
        const t=d.cableTrays?.find(v=>v.id===e.target.value);
        const a=frames[leg.index];
        const dist=(p:{x:number;y:number})=>Math.hypot(p.x-a.x,p.y-a.y);
        const reverse=!!t&&!t.sleeveRadiusMm&&dist(t.b)<dist(t.a);
        assign({feed:active,trayId:t?.id,reverse,points:t?incomingEarth(d,active,reverse?t.b:t.a):undefined});
      }}>
        <option value="">Independent route</option>
        {d.cableTrays?.map(t=><option key={t.id} value={t.id}>{t.name} · {t.widthMm} mm</option>)}
      </select></label>
      {route?.trayId?<><small>Drag the DC tray to move all its cables.</small>
        {!d.cableTrays?.find(t=>t.id===route.trayId)?.sleeveRadiusMm&&<button type="button" onClick={()=>assign({...route,reverse:!route.reverse})}>Reverse tray direction</button>}</>:
        <>
          <CableSection earth key={active} limit={64} path={path} index={index} select={choosePart} spacing={spacing}
            neighbors={candidates(d).filter(r=>!r.from).map(r=>({key:r.stringId+'/'+r.pole,name:r.name,path:r.path}))}
            apply={points=>{if(points.length>64)return fail('Use at most 64 earth bends.');assign({feed:active,points})}}/>
          <small>Drag a yellow point to move a bend or a green midpoint to add one. Double-click a bend to remove it.</small>
        </>}
      <button type="button" disabled={!route} onClick={()=>assign({feed:active})}>Reset earth section</button>
      <button type="button" onClick={()=>select('')}>Done editing earth</button>
    </>}
  </>}
  {error&&<small role="alert">{error}</small>}
  </>;
}

export function FitPreview({d,c,eligible}:{d:Drawing;c:Crossing;eligible:Crossing[]}){
  const ref=useRef<HTMLDivElement>(null);
  const [fit,set]=useState<ReturnType<typeof sizeOpening>>();
  useLayoutEffect(()=>{
    const form=ref.current!.closest('form')!;
    function read(){
      const data=new FormData(form);
      const chosen=new Set(data.getAll('member'));
      set(sizeOpening(d,[c,...eligible.filter(v=>chosen.has(v.key))].map(v=>v.auto.owner),Number(data.get('sleeve')),Number(data.get('hole'))));
    }
    read();form.addEventListener('input',read);
    return ()=>form.removeEventListener('input',read);
  },[d,c,eligible]);
  return <div ref={ref} style={{gridColumn:'1/-1',display:'grid',gap:4}} aria-live="polite">
    {fit&&<>
      <strong>{fit.n} cables · {fit.earth} earth</strong>
      {!fit.unknown&&<>
        <small>Clear bore {Math.max(0,fit.inner).toFixed(1)} mm · Fill {Number.isFinite(fit.percent)?fit.percent.toFixed(1)+'%':'—'}</small>
        <small>Suggested sleeve Ø{fit.outer} mm · Hole Ø{fit.opening} mm</small>
        <button type="button" onClick={e=>{
          const form=e.currentTarget.form!;
          const sleeve=form.elements.namedItem('sleeve') as HTMLInputElement;
          sleeve.value=String(fit.outer);
          (form.elements.namedItem('hole') as HTMLInputElement).value=String(fit.opening);
          sleeve.dispatchEvent(new Event('input',{bubbles:true}));
        }}>Use calculated sizes</button>
      </>}
      {fit.warning&&<small role="alert">{fit.warning}</small>}
    </>}
  </div>;
}
