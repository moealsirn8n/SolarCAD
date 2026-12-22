import {cabinets} from '../../../../api/src/drawings/plan-geometry';
import {scopedFetch} from '../../session';
import {useFrame} from '../cad/useFrame';
import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import {symbols,type Sheet,type SymbolKind,type Route} from '../../../../api/src/drawings/sheet';
import {findings,uid,type Drawing,type Point} from '../model';
import {sourceReport,blankSheet,diagram,lineCenter,pathPoints} from '../diagram';
import {QuickProperties} from '../workspace/QuickProperties';
import {ContextMenu} from '../workspace/WorkspaceParts';
import {SheetCanvas} from './SheetCanvas';
import {exportSheet} from './sheetExport';
import './sheet.css';

type Props={locate:(ids:string[],in3D:boolean)=>void;selected:string[];sync:(id:string)=>void;readOnly:boolean;onSnapshot:(v:boolean)=>void;drawing:Drawing;version:number;doc:string;dirty:boolean;saving:boolean;change:(d:Drawing)=>boolean;
  save:()=>void;inspect:(id:string)=>void;message:(m:string)=>void;validate:()=>void};
type Snapshot={version:number;snapshot:Drawing};
type Drag={id:string;index?:number;origin:Point;base:Point;matrix:DOMMatrix;pointer:number};

export function SingleLine({locate,selected,sync,readOnly,onSnapshot,drawing,version,doc,dirty,saving,change,save,inspect,message,validate}:Props){
  const [past,setPast]=useState<Snapshot>();
  const [list,setList]=useState<{version:number;created:string}[]>([]);
  const [loading,setLoading]=useState(false);
  const [reload,refresh]=useState(0);
  const [menu,setMenu]=useState<{x:number;y:number}>();
  const [selection,setSelection]=useState(()=>drawing.strings.find(s=>selected.includes(s.id)||s.panels.some(p=>selected.includes(p)))?.id??selected[0]??'');
  function pick(id:string){
    setSelection(id);
    if(!past&&graph.blocks.some(b=>b.source&&b.id===id))sync(id);
    else if(!past&&!id)sync('');
  }
  const viewport=useRef<HTMLElement>(null);
  const [area,setArea]=useState({w:900,h:600});
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setArea({w:entry.contentRect.width,h:entry.contentRect.height}));
    observer.observe(viewport.current!);
    return ()=>observer.disconnect();
  },[]);
  const [zoom,setZoom]=useState(1);
  const [kind,setKind]=useState<SymbolKind>('Isolator');
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const [preview,setPreview]=useState<Sheet>();
  const svg=useRef<SVGSVGElement>(null),drag=useRef<Drag>();
  const url='/api/v1/drawings/'+doc+'/sheets';
  const d=past?.snapshot??drawing;
  const sheet=d.sheet??blankSheet(d);
  const source=useMemo(()=>sourceReport(d),[d]);
  const graph=diagram(d,preview??sheet,source);
  const paperWidth=Math.min(area.w,area.h*graph.width/graph.height)*zoom;
  useEffect(()=>{
    onSnapshot(!!past||loading);
    return ()=>onSnapshot(false);
  },[past,loading,onSnapshot]);
  const warnings=[...findings(d),...graph.report.findings.map(f=>f.text)];
  const block=graph.blocks.find(b=>b.id===selection);
  const wire=graph.wires.find(l=>l.id===selection);
  const placed=new Set([...d.inverters,...cabinets(d)].map(x=>x.id));
  const targets=wire?[wire.from,wire.to]:block?.source?[block.id]:[];
  const physical=[...new Set(targets.flatMap(id=>placed.has(id)?[id]:d.strings.find(s=>s.id===id)?.panels??[]))];
  const locked=readOnly||!!past||loading;
  const stamp=past?'Saved SLD · v'+past.version:dirty||!version?'Working draft':'Drawing v'+version;
  useEffect(()=>{
    if(!version)return;
    const abort=new AbortController();
    scopedFetch(url,{signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const items=await r.json();
      if(!abort.signal.aborted)setList(items);
    }).catch(()=>{if(!abort.signal.aborted)message('Could not load SLD revisions.');});
    return ()=>abort.abort();
  },[url,version,reload]);
  async function load(value:string){
    setSelection('');setZoom(1);message('');
    if(!value){setPast(undefined);return;}
    setLoading(true);
    try{
      const r=await scopedFetch(url+'/'+value);
      if(!r.ok)throw Error();
      setPast(await r.json());
    }catch{message('Could not open this SLD revision.');}
    finally{setLoading(false);}
  }
  function commit(patch:Partial<Sheet>){
    if(!locked)change({...drawing,sheet:{...sheet,...patch}});
  }
  function reroute(id:string,patch:Partial<Route>){
    const before=sheet.routes.find(r=>r.id===id)??{id,cable:'',points:[]};
    return [...sheet.routes.filter(r=>r.id!==id),{...before,...patch}];
  }
  function remove(){
    if(block&&!block.source)commit({parts:sheet.parts.filter(p=>p.id!==selection)});
    else if(wire&&!wire.source)commit({links:sheet.links.filter(l=>l.id!==selection)});
    else return;
    pick('');
  }
  const render=useFrame();
  function cancel(){render.clear();drag.current=undefined;setPreview(undefined);}
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if((e.target as Element).closest('input,textarea,select'))return;
      if(e.key==='Escape'){cancel();pick('');}
      if(e.key==='Delete'&&!locked)remove();
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  function start(e:PointerEvent,id:string,index?:number){
    e.stopPropagation();pick(id);
    if(locked||e.button!==0||drag.current)return;
    const matrix=svg.current!.getScreenCTM()!.inverse();
    const origin=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);
    const base=index===undefined?graph.blocks.find(b=>b.id===id)!:wire!.points[index];
    drag.current={origin,base,id,index,matrix,pointer:e.pointerId};
    svg.current!.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent,finish:boolean){
    const a=drag.current;
    if(!a||a.pointer!==e.pointerId)return;
    const at=new DOMPoint(e.clientX,e.clientY).matrixTransform(a.matrix);
    const dx=at.x-a.origin.x,dy=at.y-a.origin.y;
    if(Math.hypot(dx,dy)<3){if(finish)cancel();else render.paint(()=>setPreview(undefined));return;}
    const snap=(n:number,min:number)=>Math.min(60000,Math.max(min,Math.round(n/5)*5));
    const pt={x:snap(a.base.x+dx,35),y:snap(a.base.y+dy,105)};
    const next=a.index===undefined?
      {...sheet,positions:[...sheet.positions.filter(p=>p.id!==a.id),{id:a.id,...pt}]}:
      {...sheet,routes:reroute(a.id,{points:wire!.points.map((p,i)=>a.index===i?pt:p)})};
    if(finish){commit(next);cancel();}else render.paint(()=>setPreview(next));
  }
  function add(){
    const id=uid();
    const name=kind+' '+(sheet.parts.filter(p=>p.kind===kind).length+1);
    const parts=[...sheet.parts,{id,kind,name,detail:''}];
    const b=diagram(d,{...sheet,parts}).blocks.find(b=>b.id===id)!;
    let y=b.y;
    while(y<59852&&graph.blocks.some(p=>Math.abs(p.x-b.x)<270&&Math.abs(p.y-y)<130))y+=148;
    commit({parts,positions:[...sheet.positions,{id,x:b.x,y}]});
    pick(id);setTo(id);setZoom(1);
  }
  function connect(){
    if(!sources.some(b=>b.id===from)||!sheet.parts.some(p=>p.id===to)||to===from)return message('Choose two distinct components.');
    if(sheet.links.some(l=>l.from===from&&l.to===to||l.from===to&&l.to===from))return message('These components are already connected.');
    const id=uid();
    commit({links:[...sheet.links,{id,from,to,label:'Circuit '+(sheet.links.length+1)}]});
    pick(id);setFrom(to);setTo('');
  }
  function text(label:string,value:string,update:(value:string)=>void,max=120,multi=false){
    const props={value,maxLength:max,disabled:locked,onChange:(e:{target:{value:string}})=>update(e.target.value)};
    return <label>{label}{multi?<textarea {...props}/>:<input {...props}/>}</label>;
  }
  function output(png:boolean){
    void exportSheet(svg.current!,sheet.number,png).catch(()=>message('Export failed. Try the SVG format.'));
  }
  const sources=graph.blocks.filter(b=>!b.source||b.kind==='Inverter'||b.kind==='Distribution board');
  const options=(items:{id:string;name:string}[])=>items.map(p=><option value={p.id} key={p.id}>{p.name}</option>);
  function addBend(){
    if(!wire||wire.points.length>=20)return;
    const p=lineCenter(pathPoints(graph.blocks,wire));
    commit({routes:reroute(wire.id,{points:[p,...wire.points]})});
  }
  const actions:[string,()=>void][]=[];
  if(block?.source&&block.kind!=='Inverter'&&!past)actions.push(['Edit in Electrical Design',()=>inspect(block.id)]);
  if(!locked&&wire){
    if(wire.points.length<20)actions.push(['Add route bend',addBend]);
    if(wire.points.length)actions.push(['Reset automatic route',()=>commit({routes:reroute(wire.id,{points:[]})})]);
  }
  if(!locked&&((block&&!block.source)||(wire&&!wire.source)))actions.push([block?'Remove component':'Remove connection',remove]);
  actions.push(['Fit sheet',()=>setZoom(1)],['Zoom in',()=>setZoom(Math.min(80,zoom*1.25))],
    ['Zoom out',()=>setZoom(Math.max(.5,zoom/1.25))],['Export SVG',()=>output(false)]);
  return <div className="sld-work">
    {menu&&<ContextMenu at={menu} close={()=>setMenu(undefined)} items={actions}/>}
    <div className="cad-strip">
      <button disabled={locked||saving} className="apply" onClick={save}>Save new SLD revision</button>
      <select aria-label="Saved SLD revisions" disabled={loading} value={past?.version??''} onChange={e=>void load(e.target.value)}>
        <option value="">Live drawing</option>
        {list.map(item=><option key={item.version} value={item.version}>SLD v{item.version} · {new Date(item.created).toLocaleString()}</option>)}
      </select>
      <button onClick={()=>refresh(n=>n+1)}>Refresh history</button>
      <button disabled={locked} onClick={()=>{commit({positions:[],routes:sheet.routes.map(r=>({...r,points:[]}))});setZoom(1);}}>Auto-arrange</button>
      <button onClick={()=>setZoom(Math.max(.5,zoom/1.25))}>Zoom −</button>
      <button onClick={()=>setZoom(1)}>Fit sheet</button>
      <button onClick={()=>setZoom(Math.min(80,zoom*1.25))}>Zoom +</button>
      <button onClick={()=>output(false)}>Export SVG</button><button onClick={()=>output(true)}>Export PNG</button>
      <button onClick={()=>window.print()}>Print / Save PDF</button>
    </div>
    {past&&<div className="ed-alert">Read-only SLD v{past.version}{past.version!==version||dirty?' · Source drawing has changed.':''} <button onClick={()=>void load('')}>Return to live drawing</button></div>}
    <div className="ed-body">
      <aside className="ed-side props">
        <h2>Drawing title block</h2>
        {text('Title',sheet.title,title=>commit({title}))}
        {text('Company',sheet.company,company=>commit({company}))}
        {text('Drawing number',sheet.number,number=>commit({number}))}
        {text('Prepared by',sheet.author,author=>commit({author}))}
        {text('Engineering notes',sheet.notes,notes=>commit({notes}),500,true)}
        <details><summary>Source findings ({warnings.length})</summary>
          {warnings.map((w,i)=><p key={i}>{w}</p>)}
          {!past&&<button onClick={validate}>Review validation</button>}
        </details>
        <h3>Sheet components</h3>
        {graph.blocks.map(b=><button key={b.id} className="tree-row" aria-pressed={selection===b.id} onClick={()=>pick(b.id)}>{b.name}</button>)}
      </aside>
      <section className="sld-viewport" ref={viewport} onContextMenu={e=>{
        e.preventDefault();
        if((e.target as Element).closest('.cad-quick')){setMenu({x:e.clientX,y:e.clientY});return;}
        const item=(e.target as Element).closest('[data-wire],[data-part]');
        pick(item?.getAttribute('data-wire')??item?.getAttribute('data-part')??'');
        setMenu({x:e.clientX,y:e.clientY});
      }}>
        <div className="sheet-paper" style={{width:Math.floor(paperWidth)}}>
          <SheetCanvas graph={graph} svg={svg} selected={selection} stamp={stamp} sheet={sheet} pick={pick} start={start} move={move} cancel={cancel} readonly={locked}/>
          {(block||wire)&&<QuickProperties sheet ids={[selection]} name={block?.name??wire?.label??'Connection'} more={(x,y)=>setMenu({x,y})}>
            {wire&&!locked&&wire.points.length<20&&<button onClick={addBend}>Add bend</button>}
            <button onClick={()=>setZoom(1)} aria-label="Fit diagram to viewport">Fit</button>
          </QuickProperties>}
        </div>
      </section>
      <aside className="ed-side props">
        <h2>Diagram inspector</h2>
        {(block||wire)&&!past&&!loading&&(physical.length?<div className="sheet-locate">
          <button onClick={()=>locate(physical,false)}>Locate in 2D</button>
          <button onClick={()=>locate(physical,true)}>Locate in 3D</button>
          {wire&&targets.some(id=>!placed.has(id)&&!d.strings.some(s=>s.id===id&&s.panels.length))&&<small>Only the placed end is shown.</small>}
        </div>:<small>{block&&!block.source?'Diagram-only symbol.':'No physical placement yet.'}</small>)}
        {block?<><h3>{block.kind}</h3>
          {block.source?<><strong>{block.name}</strong><p>{block.detail}</p>
            {block.kind!=='Inverter'&&!past&&<button onClick={()=>inspect(block.id)}>Edit in Electrical Design</button>}
            <small>Linked to the source drawing. Drag to reposition.</small></>:<>
            {text('Name',block.name,name=>commit({parts:sheet.parts.map(p=>p.id===selection?{...p,name}:p)}))}
            {text('Specification / rating',block.detail,detail=>commit({parts:sheet.parts.map(p=>p.id===selection?{...p,detail}:p)}),240,true)}
            <button disabled={locked} onClick={remove}>Remove component</button></>}
        </>:wire?<><h3>Connection</h3>
          {wire.source?<strong>{wire.label}</strong>:text('Connection label',wire.label,label=>commit({links:sheet.links.map(l=>l.id===selection?{...l,label}:l)}))}
          {text('Cable type / size / reference',wire.cable,cable=>commit({routes:reroute(wire.id,{cable})}))}
          <button disabled={locked||wire.points.length>=20} onClick={addBend}>Add route bend</button>
          <button disabled={locked||!wire.points.length} onClick={()=>commit({routes:reroute(wire.id,{points:[]})})}>Reset automatic route</button>
          {!wire.source&&<button disabled={locked} onClick={remove}>Remove connection</button>}
        </>:<p>Select a symbol or connection. Drag symbols and bend handles to adjust the sheet.</p>}
        <h3>Add electrical component</h3>
        <label>Symbol<select value={kind} onChange={e=>setKind(e.target.value as SymbolKind)}>{symbols.map(k=><option key={k}>{k}</option>)}</select></label>
        <button disabled={locked||sheet.parts.length>=100} onClick={add}>Add component</button>
        <h3>Manual connection</h3>
        <label>From<select value={from} onChange={e=>setFrom(e.target.value)}><option value="">Choose source</option>{options(sources)}</select></label>
        <label>To<select value={to} onChange={e=>setTo(e.target.value)}><option value="">Choose destination</option>{options(sheet.parts.filter(p=>p.id!==from))}</select></label>
        <button disabled={locked||sheet.links.length>=200} onClick={connect}>Connect</button>
        <p>Manual symbols and connections are schematic only. They do not change electrical sizing.</p>
      </aside>
    </div>
  </div>;
}
