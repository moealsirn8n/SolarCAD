import {panelLimit} from '../../../../api/src/drawings/spatial';
import {useMemo,useState} from 'react';
import {dimensions,equipmentName,uid,type Drawing,type Point,type Panel} from '../model';
import {bounds} from '../cad/cad';
import {insideFrame} from './assembly';
import {frame,mount} from './structures';
import {roofBox} from '../cad/roofGeometry';
import {kw} from '../sizing';
import {StudioIcon} from '../workspace/StudioIcon';
import type {Tool} from '../cad/Plan';

import {defaults,previewGrid,roofDimensions} from './gridFit';
import type {Box} from './gridFit';
export {grid,defaults,type Box} from './gridFit';


export function useArrays(d:Drawing,edit:(d:Drawing)=>boolean,choose:(t:Tool)=>void,select:(ids:string[])=>void,focus:()=>void,compact=false){
  const [o,set]=useState(defaults);
  const [area,mark]=useState<Box>();
  const [autoGrow,setAutoGrow]=useState(true);
  const [region,target]=useState('');
  const zone=d.roof.regions?.find(f=>f.id===region);
  const outline=zone?.points??d.roof.boundary??[{x:0,y:0},{x:d.roof.width,y:d.roof.height}];
  const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y),edge=zone?.margin??d.roof.setback;
  const x=Math.min(...xs)+edge,y=Math.min(...ys)+edge;
  const full={x,y,w:Math.max(...xs)-edge-x,h:Math.max(...ys)-edge-y};
  function start(fill=false,single=false){
    if(single)set({...o,rows:1,columns:1,mount:false});
    choose(fill?'Fill area':'Place grid');mark(fill?full:{...full,w:0,h:0});focus();
  }
  const fill=!!area&&(area.w!==0||area.h!==0);
  const canGrow=!d.roof.regions?.some(f=>f.detached)&&!d.roofPlan&&!fill&&!zone&&roofBox(d.roof).rectangle;
  const {slots,fits,roof,issue}=useMemo(()=>area?previewGrid(d,o,area,fill,zone?.id??'',autoGrow):
    {slots:[],fits:0,roof:d.roof,issue:''},[d,o,area,fill,zone,autoGrow]);
  const expanded=roof!==d.roof;
  const fitInfo=expanded?fits+' of '+slots.length+' fit now · Roof → '+roofDimensions(roof):'';
  const count=slots.filter(s=>!s.invalid).length;
  const problem=issue||(slots.length+d.panels.length>panelLimit?panelLimit+' panel limit':!count?'No panels fit here':count!==slots.length?'Red panels are blocked':null);
  const containing=useMemo(()=>slots.length?d.structures?.filter(s=>s.panelsLocked&&slots.every(p=>
    insideFrame(s,{...p,id:'',footprint:d.footprint})))??[]:[],[slots,d.structures,d.footprint]);
  function commit(){
    if(problem)return;
    const items=slots.map(({x,y,landscape,flipped})=>({id:uid(),x,y,landscape,flipped,footprint:d.footprint}));
    let next:Drawing={...d,roof,panels:[...d.panels,...items]};
    if(containing.length===1){
      const id=containing[0].id;
      next.panels=[...d.panels,...items.map(p=>({...p,structureId:id}))];
    }else if(o.mount){
      const f=frame(d,bounds(items));
      next=mount(next,{...f,landscape:o.landscape,gapX:o.gapX,gapY:o.gapY,columns:Math.min(100,new Set(items.map(p=>p.x)).size),
        tilt:zone?.tilt??0,azimuth:zone?.azimuth??180},items);
    }
    if(edit(next)){select(items.map(p=>p.id));choose('Select');}
  }
  function number(k:'rows'|'columns'|'gapX'|'gapY',label:string,min:number){
    return <label>{label}<input data-gap={k} onKeyDown={e=>{
      if(e.key==='Escape'){focus();return}
      if(e.key==='Tab'&&area&&k.startsWith('gap')){e.preventDefault();e.currentTarget.closest('.array-card')?.querySelector<HTMLInputElement>('[data-gap="'+(k==='gapX'?'gapY':'gapX')+'"]')?.select()}
    }} type="number" min={min} max={min?100:1000} key={k+o[k]} defaultValue={o[k]} onBlur={e=>{
      const v=e.target.valueAsNumber;
      if(e.target.validity.valid&&Number.isFinite(v))set({...o,[k]:v});else e.target.value=String(o[k]);
    }}/></label>;
  }
  const preview=compact&&!!area;
  const controls=<div className={'array-card'+(preview?' studio-tool-info':'')}>
    {preview?<><div className="studio-title"><StudioIcon name={fill?'area':'array'}/><b>{fill?'Fill area':'Panel array'}</b>{!fill&&<kbd>A</kbd>}</div>
      <p>{fill?'Drag a rectangle on the plan to choose the area.':'Drag the grid into position. Existing modules and wiring stay in place.'}</p></>:<b>Panel layout</b>}<small>{equipmentName(d,'module')} · {kw(1,d)*1000} W</small>
    {preview&&fill?<div className="studio-fact">Rows × columns <b>{new Set(slots.map(s=>s.y)).size} × {new Set(slots.map(s=>s.x)).size}</b></div>:
      <div className="pair">{number('rows','Grid rows',1)}{number('columns','Grid columns',1)}</div>}
    <div className="pair">{number('gapX','Column gap · cm',0)}{number('gapY','Row gap · cm',0)}</div>
    <div className="pair">{['Portrait','Landscape'].map((label,i)=><button key={label} aria-pressed={o.landscape===!!i} onClick={()=>set({...o,landscape:!!i})}>{label}</button>)}</div>
    <button onClick={()=>set({...o,flipped:!o.flipped})}>Flip sides · + {o.landscape?(o.flipped?'top':'bottom'):(o.flipped?'left':'right')}</button>
    <label><input type="checkbox" checked={o.alternate} onChange={()=>set({...o,alternate:!o.alternate})}/> Alternate row polarity</label>
    {containing.length===1?<small>Locks to {containing[0].name}</small>:
      <label><input type="checkbox" checked={o.mount} onChange={()=>set({...o,mount:!o.mount})}/> Create structure</label>}
    <select aria-label="Placement surface" value={zone?.id??''} onChange={e=>{const face=d.roof.regions?.find(f=>f.id===e.target.value);
      target(e.target.value);
      if(!compact||!area){choose('Select');return;}
      const pts=face?.points??d.roof.boundary??[{x:0,y:0},{x:d.roof.width,y:d.roof.height}];
      const xx=pts.map(p=>p.x),yy=pts.map(p=>p.y),gap=face?.margin??d.roof.setback;
      mark({x:Math.min(...xx)+gap,y:Math.min(...yy)+gap,w:fill?Math.max(...xx)-Math.min(...xx)-2*gap:0,h:fill?Math.max(...yy)-Math.min(...yy)-2*gap:0});
      focus();}}><option value="">Whole roof</option>
    {d.roof.regions?.filter(f=>['Roof face','Mounting area'].includes(f.kind)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
    {canGrow&&<label><input type="checkbox" checked={autoGrow} onChange={e=>setAutoGrow(e.target.checked)}/> Auto-expand roof</label>}
    {preview&&expanded&&<small className="array-fit" role="status">{fitInfo}</small>}
    {preview?<><div className="studio-fact">Total modules <b>{count}</b></div>
      <div className="studio-fact">DC capacity <b>{kw(count,d).toFixed(2)} kWp</b></div>
      {problem&&<small role="status" className="array-warning">{problem}</small>}
      <button className="studio-action" aria-keyshortcuts="Enter" onClick={commit} disabled={!!problem}><StudioIcon name="check"/>{fill?'Fill selected area':'Apply array'}</button>
      <button onClick={()=>choose('Select')}>Cancel</button></>:<button className="primary" onClick={()=>start()}>Generate grid</button>}
    <div className="pair"><button onClick={()=>start(!fill)}>{preview&&fill?'By grid':'By area'}</button><button draggable onDragStart={e=>e.dataTransfer.setData('text/plain','sc-panel')} onClick={()=>start(false,true)}>+ Panel / drag</button></div>
  </div>;
  const review=area&&<div className="array-review"><strong>{count} panels · {kw(count,d).toFixed(2)} kWp</strong>
    <span>{problem||(fitInfo||(fill?'Drag a rectangle to change area':'Click or drag to move grid'))}</span>
    <button disabled={!!problem} aria-keyshortcuts="Enter" onClick={commit}>Place panels</button><button onClick={()=>choose('Select')}>Cancel placement</button></div>;
  return {adjust:(k:'rows'|'columns',by:number)=>{if(!fill)set(prev=>({...prev,[k]:Math.max(1,Math.min(100,prev[k]+by))}))},focusGap:()=>document.querySelector<HTMLInputElement>('.array-card [data-gap="gapX"]')?.select(),o,start,commit,controls,review,slots,area,mark,previewRoof:expanded?roof:undefined,rotate:()=>set(o=>({...o,landscape:!o.landscape})),flip:()=>set(o=>({...o,flipped:!o.flipped})),clear:()=>mark(undefined),drop:(at:Point)=>{start(false,true);mark({...at,w:0,h:0});}};
}

export function reorient(d:Drawing,items:Panel[],landscape:boolean){
  const ordered=[...items].sort((a,b)=>a.y-b.y||a.x-b.x);
  const ids=new Set(items.map(p=>p.id));
  const structure=d.structures?.find(s=>items.every(p=>p.structureId===s.id)&&d.panels.every(p=>p.structureId!==s.id||ids.has(p.id)));
  const box=bounds(items),cols=new Set(items.map(p=>p.x)).size;
  const {w,h}=dimensions({landscape,footprint:items[0].footprint});
  const changes=new Map(ordered.map((p,i)=>[p.id,{...p,landscape,x:box.x+i%cols*(w+(structure?.gapX??d.roof.gap??10)),y:box.y+Math.floor(i/cols)*(h+(structure?.gapY??d.roof.gap??10))}]));
  const b=bounds([...changes.values()]);
  return {...d,panels:d.panels.map(p=>changes.get(p.id)??p),structures:d.structures?.map(s=>s===structure?{...s,landscape,w:b.w+2*s.edge,h:b.h+2*s.edge,x:b.x-s.edge,y:b.y-s.edge}:s)};
}
