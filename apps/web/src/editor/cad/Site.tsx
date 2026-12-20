import {BuildingRotation} from '../BuildingRotation';
import {useState} from 'react';
import {kinds,simplePolygon,type Region} from '../../../../api/src/drawings/geometry';
import {uid,dimensions,type Point,type Anchor,type Drawing,type Dimension} from '../model';
import type {Tool} from './Plan';

export const measures=['Distance','Area','Angle'] as const;
export function outline(d:Drawing){
  const {width:x,height:y,boundary}=d.roof;
  return boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}];
}
function area(v:Point[]){
  return Math.abs(v.reduce((n,p,i)=>{const q=v[(i+1)%v.length];return n+p.x*q.y-p.y*q.x},0))/20000;
}
export function hidden(d:Drawing,p:{layer?:string}){return d.layers?.some(l=>l.id===p.layer&&l.hidden)}
function anchors(d:Drawing){
  const pts:Anchor[]=outline(d).map((p,vertex)=>({...p,vertex}));
  for(const r of d.roof.regions??[])if(!hidden(d,r))r.points.forEach((p,vertex)=>pts.push({...p,target:r.id,vertex}));
  for(const p of d.panels)if(!hidden(d,p)){
    const {w,h}=dimensions(p);
    [[0,0],[w,0],[w,h],[0,h]].forEach(([dx,dy],vertex)=>pts.push({x:p.x+dx,y:p.y+dy,target:p.id,vertex}));
  }
  return pts;
}
export function reference(d:Drawing,at:Point,tolerance:number){
  let best:Anchor=at;
  for(const p of anchors(d)){
    const dist=Math.hypot(p.x-at.x,p.y-at.y);
    if(dist<tolerance){best=p;tolerance=dist;}
  }
  return best;
}
import {resolve} from '../../../../api/src/drawings/plan-geometry';
export {resolve};
export function Regions({d}:{d:Drawing}){
  return <g pointerEvents="none">
    {d.roof.regions?.map(r=>{
      if(hidden(d,r))return null;
      const color=r.detached?'#329cad':r.kind==='Roof face'?'#4862a3':r.kind==='Mounting area'?'#0c8664':r.kind==='Walkway'?'#be7007':r.kind==='Parapet'?'#b7cadd':'#e26751';
      const points=r.points.map(p=>p.x+','+p.y).join(' ');
      return <g key={r.id}><polygon points={points} fill={color} fillOpacity={r.kind==='Parapet'?.76:.18} stroke={color} strokeWidth={3}/>
        {r.margin>0&&<polygon points={points} fill="none" stroke={color} strokeWidth={2*r.margin} strokeOpacity=".12" strokeLinejoin="round"/>}
        <text x={r.points[0].x} y={r.points[0].y-6} fontSize={18} fill={color}>{r.name}{r.detached?' · '+r.height/100+' m above ground':''}</text></g>
    })}
    <g className="print-north" transform={'translate('+d.roof.width+' -34) rotate('+(d.roof.north??0)+')'}><path d="M0 -23L10 8L0 3L-10 8Z" fill="#173b56"/><text y={25} fontSize={16} textAnchor="middle">N</text></g>
  </g>
}
export function Dimensions({d,edit}:{d:Drawing;edit?:(m:Dimension)=>void}){
  return <g pointerEvents="none">{d.dimensions?.map(m=>{
    const {pts,label,broken}=resolve(d,m),color=broken?'#bd3026':'#194ba5';
    const line=m.kind==='Area'?[...pts,pts[0]]:pts;
    return <g key={m.id} className={broken?undefined:'pc-dimension'+(m.lockedCm!=null?' locked':'')}><polyline points={line.map(p=>p.x+','+p.y).join(' ')} stroke={color} strokeWidth="3" fill="none"/>
      {pts.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={5} fill={color}/>)}
      <text pointerEvents={edit?'all':'none'} style={{cursor:edit?'pointer':undefined}}
        aria-label={'Dimension '+label} onPointerDown={e=>{if(edit&&e.button===0)e.stopPropagation();}}
        onDoubleClick={e=>{if(edit){e.stopPropagation();edit(m);}}} fontSize="21" x={(pts[0].x+pts[1].x)/2} y={(pts[0].y+pts[1].y)/2-8} textAnchor="middle" stroke="white" strokeWidth="5" paintOrder="stroke" fill={color}>{m.lockedCm!=null?'Locked · ':''}{label}</text></g>
  })}</g>
}
type Props={importRoof:()=>void;d:Drawing;change:(d:Drawing)=>boolean;selected:string[];select:(ids:string[])=>void;start:(tool:Tool)=>void;message:(s:string)=>void};
export function Site({d,change,selected,select,start,message,importRoof}:Props){
  const [kind,setKind]=useState<Region['kind']>('Roof face');
  const roof=d.roof,regions=roof.regions??[],layers=d.layers??[],groups=[...new Set(d.panels.flatMap(p=>p.group?[p.group]:[]))];
  const patch=(delta:Partial<typeof roof>)=>change({...d,roof:{...roof,...delta}});
  function number(label:string,n:number,apply:(v:number)=>void,max=10000,min=0){
    return <label>{label}<input key={n} type="number" min={min} max={max} step="any" defaultValue={n} onBlur={e=>{
      if(!e.target.value||!e.target.validity.valid)e.target.value=String(n);
      else if(n!==e.target.valueAsNumber)apply(e.target.valueAsNumber);
    }}/></label>
  }
  function rename(name:string,apply:(name:string)=>void){
    return <input key={name} aria-label={'Rename '+name} defaultValue={name} maxLength={60} onBlur={e=>{
      const v=e.target.value.trim();if(!v)e.target.value=name;else if(v!==name)apply(v);
    }}/>
  }
  return <details className="site-card"><summary>Site &amp; dimensions</summary><div>
    <strong>Roof · {area(outline(d)).toFixed(2)} m²</strong>
    <BuildingRotation d={d} change={change}/>
    <button onClick={importRoof}>Import roof plan</button>
    {number('North clockwise (°)',roof.north??0,north=>patch({north}),360)}
    <div className="pair">{(['x','y'] as const).map(axis=><div key={axis}>{number('Origin '+axis+' (cm)',roof.origin?.[axis]??0,n=>patch({origin:{...roof.origin??{x:0,y:0},[axis]:n}}),10000,-10000)}</div>)}</div>
    <div className="pair"><button onClick={()=>start('Wall')}>Create wall</button>
      <button onClick={()=>start('Box obstacle')}>Box obstacle</button></div>
    <select aria-label="Site feature" value={kind} onChange={e=>setKind(e.target.value as Region['kind'])}>{kinds.map(k=><option key={k}>{k}</option>)}</select>
    <button disabled={regions.length>=60} onClick={()=>start(kind)}>Draw {kind.toLowerCase()}</button>
    <b>Anchored measurements</b>
    {measures.map(k=><button key={k} disabled={(d.dimensions?.length??0)>=100} onClick={()=>start(k)}>Measure {k.toLowerCase()}</button>)}
    {d.dimensions?.map(m=><div className="site-item" key={m.id}>{m.kind} · {resolve(d,m).label}
      <button onClick={()=>change({...d,dimensions:d.dimensions?.filter(v=>v!==m)})}>Delete dimension</button></div>)}
    {regions.map(r=>{
      const update=(delta:Partial<Region>)=>patch({regions:regions.map(v=>v===r?{...v,...delta}:v)});
      return <details className="site-item" key={r.id}><summary>{r.name}</summary>
        {['Obstacle','Parapet'].includes(r.kind)&&<button onClick={()=>{select([r.id]);start('Select');}}>Edit dimensions &amp; gaps</button>}
        {rename(r.name,name=>update({name}))}
        <small>Plan {area(r.points).toFixed(2)} m² · Surface {(area(r.points)/Math.cos(r.tilt*Math.PI/180)).toFixed(2)} m²</small>
        {number('Height (cm)',r.height,height=>update({height}))}
        {number('Setback (cm)',r.margin,margin=>update({margin}))}
        <div className="pair">{number('Slope (°)',r.tilt,tilt=>update({tilt}),89)}{number('Azimuth (°)',r.azimuth,azimuth=>update({azimuth}),360)}</div>
        <select aria-label="Feature layer" value={r.layer??''} onChange={e=>update({layer:e.target.value||undefined})}><option value="">Base layer</option>{layers.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
        {r.points.map((p,i)=><div className="pair" key={i}>{(['x','y'] as const).map(axis=><div key={axis}>{number((i+1)+' · '+axis,p[axis],n=>{
          const points=r.points.map(v=>v===p?{...p,[axis]:n}:v);
          if(!simplePolygon(points))return message('Corners cannot overlap or cross.');
          update({points});
        },10000,-10000)}</div>)}</div>)}
        <button onClick={()=>patch({regions:regions.filter(v=>v!==r)})}>Delete feature</button>
      </details>
    })}
    <details><summary>CAD history</summary>
      {!d.cadHistory?.length&&<small>No edits recorded</small>}
      {d.cadHistory?.slice().reverse().map((v,i)=><div className="site-item" key={i}>
        <b>{v.action}</b><span>{new Date(v.time).toLocaleTimeString()} · +{v.added} −{v.removed} · {v.modified} changed</span>
      </div>)}
    </details>
    <b>Layers &amp; groups</b>
    <button disabled={layers.length>=50} onClick={()=>change({...d,layers:[...layers,{id:uid(),name:'Layer '+(layers.length+1),hidden:false}]})}>Add layer</button>
    {layers.map(l=>{
      const update=(delta:Partial<typeof l>)=>change({...d,layers:layers.map(v=>v===l?{...l,...delta}:v)});
      return <div key={l.id} className="site-item">{rename(l.name,name=>update({name}))}
        <button onClick={()=>{update({hidden:!l.hidden});select([])}}>{l.hidden?'Show layer':'Hide layer'}</button>
        <button disabled={!selected.length} onClick={()=>change({...d,panels:d.panels.map(p=>selected.includes(p.id)?{...p,layer:l.id}:p)})}>Move panels to layer</button>
        <button onClick={()=>change({...d,layers:layers.filter(v=>v!==l),roof:{...roof,regions:regions.map(r=>r.layer===l.id?{...r,layer:undefined}:r)},panels:d.panels.map(p=>p.layer===l.id?{...p,layer:undefined}:p)})}>Delete layer, keep objects</button>
      </div>
    })}
    {groups.map((id,i)=><div className="site-item" key={id}>{rename(d.groupNames?.[id]??'Group '+(i+1),name=>change({...d,groupNames:{...d.groupNames,[id]:name}}))}
      <button onClick={()=>select(d.panels.filter(p=>p.group===id).map(p=>p.id))}>Select group</button></div>)}
  </div></details>
}
