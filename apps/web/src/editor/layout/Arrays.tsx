import {SpatialIndex,panelLimit} from '../../../../api/src/drawings/spatial';
import {useMemo,useState} from 'react';
import {dimensions,equipmentName,uid,type Drawing,type Point,type Panel} from '../model';
import {bounds,equipment,size} from '../cad/cad';
import {frame,mount} from './structures';
import {placementIssue} from '../../../../api/src/drawings/geometry';
import {kw} from '../sizing';
import {StudioIcon} from '../workspace/StudioIcon';
import type {Tool} from '../cad/Plan';

export type Box=Point & {w:number;h:number};
export const defaults={rows:2,columns:4,gapX:10,gapY:10,landscape:false,flipped:false,mount:true,alternate:false};
type Options=typeof defaults;
type Slot=Box & {invalid:boolean;flipped:boolean;landscape:boolean};
export function grid(d:Drawing,o:Options,area:Box,fill:boolean,region?:string){
  if(fill&&(area.w<=0||area.h<=0))return [];
  const {w,h}=dimensions({...o,footprint:d.footprint});
  const dx=w+o.gapX,dy=h+o.gapY;
  const cols=fill?Math.floor((area.w+o.gapX+1e-7)/dx):o.columns;
  const rows=fill?Math.floor((area.h+o.gapY+1e-7)/dy):o.rows;
  const slots:Slot[]=[];
  const occupied=new SpatialIndex(equipment(d).map(p=>({...p,...size(p)})));
  const face=d.roof.regions?.find(f=>f.id===region);
  if(cols*rows>10000)return [];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const x=area.x+c*dx,y=area.y+r*dy;
    const rect={x,y,w,h};
    const invalid=!!placementIssue(d.roof,rect)||!!(face&&placementIssue({...d.roof,boundary:face.points,setback:face.margin},rect))||
      occupied.some(rect,p=>x<p.x+p.w&&x+w>p.x&&y<p.y+p.h&&y+h>p.y);
    if(!fill||!invalid)slots.push({...rect,invalid,landscape:o.landscape,flipped:o.flipped!==(o.alternate&&r%2===1)});
    if(slots.length>panelLimit) return slots;
  }
  return slots;
}


export function useArrays(d:Drawing,edit:(d:Drawing)=>boolean,choose:(t:Tool)=>void,select:(ids:string[])=>void,focus:()=>void,compact=false){
  const [o,set]=useState(defaults);
  const [area,mark]=useState<Box>();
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
  const slots=useMemo(()=>area?grid(d,o,area,fill,region):[],[d,o,area,fill,region]);
  const count=slots.filter(s=>!s.invalid).length;
  const problem=!count?'No panels fit here':count!==slots.length?'Red panels are blocked':count+d.panels.length>panelLimit?panelLimit+' panel limit':null;
  function commit(){
    if(problem)return;
    const items=slots.map(({x,y,landscape,flipped})=>({id:uid(),x,y,landscape,flipped,footprint:d.footprint}));
    let next:Drawing={...d,panels:[...d.panels,...items]};
    if(o.mount){
      const f=frame(d,bounds(items));
      next=mount(next,{...f,landscape:o.landscape,gapX:o.gapX,gapY:o.gapY,columns:Math.min(100,new Set(items.map(p=>p.x)).size),
        tilt:zone?.tilt??0,azimuth:zone?.azimuth??180},items);
    }
    if(edit(next)){select(items.map(p=>p.id));choose('Select');}
  }
  function number(k:'rows'|'columns'|'gapX'|'gapY',label:string,min:number){
    return <label>{label}<input type="number" min={min} max={min?100:1000} key={k+o[k]} defaultValue={o[k]} onBlur={e=>{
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
    <label><input type="checkbox" checked={o.mount} onChange={()=>set({...o,mount:!o.mount})}/> Create structure</label>
    <select aria-label="Placement surface" value={zone?.id??''} onChange={e=>{target(e.target.value);choose('Select');}}><option value="">Whole roof</option>
    {d.roof.regions?.filter(f=>['Roof face','Mounting area'].includes(f.kind)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
    {preview?<><div className="studio-fact">Total modules <b>{count}</b></div>
      <div className="studio-fact">DC capacity <b>{kw(count,d).toFixed(2)} kWp</b></div>
      {problem&&<small role="status" className="array-warning">{problem}</small>}
      <button className="studio-action" onClick={commit} disabled={!!problem}><StudioIcon name="check"/>{fill?'Fill selected area':'Apply array'}</button>
      <button onClick={()=>choose('Select')}>Cancel</button></>:<button className="primary" onClick={()=>start()}>Generate grid</button>}
    <div className="pair"><button onClick={()=>start(!fill)}>{preview&&fill?'By grid':'By area'}</button><button draggable onDragStart={e=>e.dataTransfer.setData('text/plain','sc-panel')} onClick={()=>start(false,true)}>+ Panel / drag</button></div>
  </div>;
  const review=area&&<div className="array-review"><strong>{count} panels · {kw(count,d).toFixed(2)} kWp</strong>
    <span>{problem??(fill?'Drag a rectangle to change area':'Click or drag to move grid')}</span>
    <button disabled={!!problem} onClick={commit}>Place panels</button><button onClick={()=>choose('Select')}>Cancel placement</button></div>;
  return {o,start,controls,review,slots,area,mark,rotate:()=>set(o=>({...o,landscape:!o.landscape})),flip:()=>set(o=>({...o,flipped:!o.flipped})),clear:()=>mark(undefined),drop:(at:Point)=>{start(false,true);mark({...at,w:0,h:0});}};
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
