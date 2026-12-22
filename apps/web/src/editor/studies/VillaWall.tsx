import {useMemo,useState} from 'react';
import {type Drawing,type Point,uid} from '../model';
import {fmt,setFeatures} from '../cad/features';
import {fittedEdge,metres} from '../cad/roofWalls';
import {initialWall,planWall,villaEdges,villaGaps,type WallPlan} from '../cad/villaWalls';
import type {Region} from '../../../../api/src/drawings/geometry';

export function useWallPlan(d:Drawing,active:boolean){
  const [plan,set]=useState(initialWall);
  return useMemo(()=>{
    if(!active)return;
    const faces=villaEdges(d);
    const settings={...plan,edge:faces[plan.edge]?plan.edge:0};
    const pick=(edge:number)=>set({...settings,edge});
    const data={faces,settings,set,pick,wall:undefined,error:undefined};
    try{return {...data,wall:planWall(d,'preview',settings)};}
    catch(e){return {...data,error:(e as Error).message};}
  },[active,d,plan]);
}
export type WallDraft=NonNullable<ReturnType<typeof useWallPlan>>;

export function VillaWallForm({d,draft,change,finish,disabled}:{d:Drawing;draft:WallDraft;change:(next:Drawing)=>boolean;finish:(id?:string)=>void;disabled:boolean}){
  const {settings:s,faces,wall,set}=draft;
  const walls=d.roof.regions?.filter(r=>r.kind==='Parapet');
  function field(key:Exclude<keyof WallPlan,'edge'|'joined'>,name:string,min=0){
    return <label>{name} (cm)<input type="number" step="any" min={min} required
      value={Number.isFinite(s[key])?s[key]:''} onChange={e=>set({...s,[key]:e.target.valueAsNumber})}/></label>;
  }
  return <form className="feature-panel" aria-label="Add villa wall" onSubmit={event=>{
    event.preventDefault();
    if(!wall||disabled)return;
    const id=uid();
    if(change(setFeatures(d,[{...wall,id}])))finish(id);
  }}>
    <b>Add a ground wall</b>
    {!!walls?.length&&<label>Edit existing wall<select value="" onChange={e=>finish(e.target.value)}>
      <option value="">Choose a wall…</option>{walls.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select></label>}
    <small>Choose a numbered side in 3D or from the list. Gaps run to the inside wall face. Use Top to see behind the villa.</small>
    <label>Villa side<select value={s.edge} onChange={e=>draft.pick(+e.target.value)}>
      {faces.map(f=><option key={f.index} value={f.index}>Side {f.index+1} · {+f.length.toFixed(2)} cm</option>)}
    </select></label>
    {field('gap','Villa gap')}
    <label className="wall-check"><input type="checkbox" checked={s.joined} onChange={e=>set({...s,joined:e.target.checked})}/>Join next side ({(s.edge+1)%faces.length+1})</label>
    {s.joined&&field('nextGap','Next side gap')}
    <div className="feature-fields">{field('height','Height',1)}{field('thickness','Thickness',1)}</div>
    <details><summary>Extend or shorten ends</summary>
      <small>Use negative values to shorten a free end.</small>
      <div className="feature-fields">{field('start','Start',-20000)}{field('end','End',-20000)}</div>
    </details>
    {draft.error&&<small role="alert">{draft.error}</small>}
    <button className="feature-action" disabled={!wall||disabled}>Create wall</button>
    <button type="button" onClick={()=>finish()}>Cancel</button>
  </form>;
}

type Screen=Point&{z:number};
type Project=(p:Point,z:number)=>Screen;
export function badge(p:Screen,text:string,width:number,action?:()=>void,active=false){
  if(Math.abs(p.z)>1)return null;
  return <g transform={'translate('+p.x+' '+p.y+')'} role={action?'button':undefined} aria-label={action?text:undefined}
    tabIndex={action?0:undefined} style={action?{pointerEvents:'all',cursor:'pointer'}:undefined}
    onClick={action} onKeyDown={e=>{if(action&&(e.key==='Enter'||e.key===' ')){e.preventDefault();action();}}}>
    <rect x={-width/2} y={-12} rx="5" width={width} height="24" stroke="#62e8d8" fill={active?'#067269':'#10293e'}/>
    <text y="4" textAnchor="middle" fontWeight="600" fill="#fff">{text}</text>
  </g>;
}

export function WallDimensions({d,wall,draft,project,base,edit}:{d:Drawing;wall?:Region;draft?:WallDraft;project:Project;base:number;edit?:(edge:number,face:number)=>void}){
  const fitted=useMemo(()=>wall&&!draft?fittedEdge(d.roof,wall):undefined,[d,wall,draft]);
  const gaps=useMemo(()=>wall&&!fitted?villaGaps(d,wall):[],[d,wall,fitted]);
  const z=base+(wall?.height??0)/100;
  const top=wall?.points.map(p=>project(p,z))??[],bottom=wall?.points.map(p=>project(p,base))??[];
  const polygon=(points:Screen[])=>points.map(p=>p.x+','+p.y).join(' ');
  return <svg className="site-dimensions" aria-label="Villa wall gaps">
    {fitted&&top.every(p=>Math.abs(p.z)<=1)&&<g>
      <line x1={top[0].x} y1={top[0].y} x2={top[1].x} y2={top[1].y} stroke="#ffcf62" strokeWidth="2"/>
      {top.slice(0,2).map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="4" stroke="#102634" fill="#ffcf62"/>)}
      {badge(project({x:(fitted.edge.a.x+fitted.edge.b.x)/2,y:(fitted.edge.a.y+fitted.edge.b.y)/2},z),
        metres(fitted.edge.length),90)}
    </g>}
    {draft&&top.length>0&&top.every(p=>Math.abs(p.z)<=1)&&<g stroke="#48e5cd" fill="#0ccca4" fillOpacity=".2">
      {top.map((p,i)=>{
        const j=(i+1)%top.length;
        return <polygon key={i} points={polygon([p,top[j],bottom[j],bottom[i]])}/>;
      })}
      <polygon points={polygon(top)} fillOpacity=".65"/>
    </g>}
    {draft?.faces.map(f=>{
      const mid=project({x:(f.a.x+f.b.x)/2,y:(f.a.y+f.b.y)/2},0);
      return <g key={f.index}>{badge(mid,'Side '+(f.index+1),60,()=>draft.pick(f.index),draft.settings.edge===f.index)}</g>;
    })}
    {gaps.map(g=>{
      const a=project(g.from,z),b=project(g.to,z);
      if(Math.abs(a.z)>1||Math.abs(b.z)>1)return null;
      const label='Side '+(g.face+1)+' · '+fmt(g.gap)+' cm';
      const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:a.z};
      return <g key={g.inner}>
        <path d={'M'+a.x+' '+a.y+' L'+b.x+' '+b.y} stroke="#102634" strokeWidth={5}/>
        <path d={'M'+a.x+' '+a.y+' L'+b.x+' '+b.y} stroke="#ffd35f" strokeWidth={2}/>
        {[a,b].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={3.5} fill="#ffd35f" stroke="#102634"/>)}
        {badge({...mid,y:mid.y-18},label,Math.max(108,label.length*7+10),edit?()=>edit(g.inner,g.face):undefined)}
      </g>;
    })}
  </svg>;
}
