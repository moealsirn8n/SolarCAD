import {useMemo,useState} from 'react';
import {world} from '../../../../api/src/drawings/rotation';
import {cabinets,outline} from '../../../../api/src/drawings/plan-geometry';
import {panelLabels} from '../../../../api/src/drawings/numbering';
import {corners,panelShapes} from '../cad/levels';
import type {Drawing,Point} from '../model';

type Shape={id:string;label:string;points:Point[];open?:boolean;height?:number;tone?:string};
export function shapes(d:Drawing):Shape[]{
  const labels=panelLabels(d.panels,d.numbering);
  // IDs persist across revisions, even if the user changes panel numbering.
  return [
    {id:'deck',label:'Main roof',points:outline(d),height:d.roof.buildingHeightM},
    ...(d.roof.regions??[]).map(r=>({id:r.id,label:r.name,points:r.points,height:r.height,tone:r.kind==='Roof face'?'#76cdae':'#f6b576'})),
    ...(d.roof.exclusions??[]).map((points,i)=>({id:'exclude-'+i,label:'Exclusion',points,tone:'#ffb67e'})),
    ...(d.structures??[]).map(f=>({id:f.id,label:f.name,points:corners(f).map(p=>world(p,f)),height:f.clearanceCm})),
    ...panelShapes(d).map(({p,points})=>({id:p.id,label:labels.get(p.id)!,points,tone:'#62baff'})),
    ...d.inverters.map((p,i)=>({id:p.id,label:p.name||'INV-'+(i+1),points:corners({...p,w:100,h:96}),height:p.wallMount?.heightM,tone:'#77e4d3'})),
    ...cabinets(d).map(b=>({id:b.id,label:b.name,points:corners(b),height:b.anchor?.top,tone:'#ceacff'})),
    ...(d.cableTrays??[]).map(t=>({id:t.id,label:t.name,points:[t.a,...t.bends??[],t.b],open:true,height:t.baseCm})),
    ...(d.linework??[]).map(l=>({id:l.id,label:'Linework',points:l.points,open:!l.closed}))
  ];
}
const tones={Added:'#5be4b9',Removed:'#ff808b',Moved:'#ffcb65',Same:'#7790a6'};
type Change=keyof typeof tones;
const coords=(s:Shape)=>s.points.map(p=>p.x+','+p.y).join(' ');
export function compareShapes(before:Shape[],after:Shape[]){
  const old=new Map(before.map(s=>[s.id,s]));
  const result:{s:Shape;status:Change;from?:Shape}[]=[];
  for(const s of after){
    const from=old.get(s.id);
    old.delete(s.id);
    const moved=from&&(s.height!==from.height||s.points.length!==from.points.length||
      from.points.some((p,i)=>Math.hypot(p.x-s.points[i].x,p.y-s.points[i].y)>.001));
    result.push({s,status:!from?'Added':moved?'Moved':'Same',from:moved?from:undefined});
  }
  for(const s of old.values())result.push({s,status:'Removed'});
  return result.sort((a,b)=>Number(b.status==='Same')-Number(a.status==='Same'));
}
export function PlanOverlay({before,after}:{before?:Drawing;after:Drawing}){
  const [filter,set]=useState<Change>();
  const rows=useMemo(()=>{const next=shapes(after);return compareShapes(before?shapes(before):next,next);},[before,after]);
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const row of rows)for(const p of [...row.s.points,...row.from?.points??[]]){
    x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y);
  }
  const pad=Math.max(r-x,b-y)*.04;
  return <div className="plan-overlay">
    {before&&<div><b>Revision overlay</b> {(['Added','Removed','Moved'] as const).map(k=>
      <button key={k} aria-pressed={filter===k} onClick={()=>set(filter===k?undefined:k)}>
        <i style={{background:tones[k]}}/>{k} · {rows.filter(row=>row.status===k).length}</button>)}</div>}
    <svg role="img" aria-label={before?'Revision overlay':'Saved layout'} viewBox={[x-pad,y-pad,r-x+2*pad,b-y+2*pad].join(' ')}>
      {rows.map(({s,status,from})=>{
        const Tag=s.open?'polyline':'polygon',color=before?tones[status]:s.tone??tones.Same;
        return <g key={s.id} opacity={filter&&filter!==status ? .15 : 1} stroke={color} fill={color}>
          <title>{s.label}{before?' · '+status:''}</title>
          {from&&<Tag points={coords(from)} strokeDasharray="5 3" fill="none" vectorEffect="non-scaling-stroke"/>}
          <Tag points={coords(s)} fillOpacity={s.open?0:status==='Same'&&(before||!s.tone) ? .16 : .36} vectorEffect="non-scaling-stroke" strokeWidth={status==='Same'?1:2}/>
        </g>;
      })}
    </svg>
    {before&&<small>Dashed outlines show previous positions. Moved includes height and shape changes. Select a colour to isolate changes.</small>}
  </div>;
}
