import {useMemo,useState} from 'react';
import {conflict,type Region} from '../../../../api/src/drawings/geometry';
import {localRoof} from '../../../../api/src/drawings/rotation';
import {dimensions,type Drawing,type Point} from '../model';
import {perimeter,setFeatures,wallDefaults} from '../cad/features';
import {metres,nearestRoofEdge,roofEdges,wallLevels} from '../cad/roofWalls';
import {RoofSelector,RoofEdgePicker} from '../cad/RoofEdgePicker';
import {badge} from './VillaWall';

type Plan={levelId:string;edges:number[];fitId?:string;height:number;thickness:number};
const initial:Plan={levelId:'deck',edges:[],height:wallDefaults.height,thickness:wallDefaults.thickness};

export function useRoofWalls(d:Drawing,active:boolean){
  const [plan,set]=useState(initial);
  const open=(levelId:string,wall?:Region)=>{
    if(!wall){set({...initial,levelId});return;}
    const near=nearestRoofEdge(wallLevels(d.roof),wall);
    set({levelId:near.level.id,edges:[near.edge.i],height:wall.height,thickness:near.thickness,fitId:wall.id});
  };
  const draft=useMemo(()=>{
    if(!active)return;
    const levels=wallLevels(d.roof),level=levels.find(l=>l.id===plan.levelId)??levels[0];
    const sides=roofEdges(level);
    const fit=d.roof.regions?.find(r=>r.kind==='Parapet'&&r.id===plan.fitId);
    const edges=plan.levelId===level.id?plan.edges.filter(i=>sides[i]):[];
    const choose=(id:string)=>{
      if(level.id!==id&&levels.some(l=>l.id===id))set({...plan,levelId:id,edges:[]});
    };
    const pick=(edges:number[])=>set({...plan,levelId:level.id,edges});
    const toggle=(i:number)=>pick(fit?[i]:edges.includes(i)?edges.filter(j=>j!==i):[...edges,i]);
    const data={levels,level,sides,edges,plan,fit,choose,pick,toggle,set};
    let walls:Region[]=[],next:Drawing|undefined,error='';
    try{
      if(plan.fitId&&!fit)throw Error('The selected wall is no longer available. Cancel and select a wall.');
      if(edges.length){
        walls=perimeter(d,{...plan,outside:false},edges,level.id,fit);
        next=setFeatures(d,walls);
      }
    }catch(e){error=(e as Error).message;}
    const roof={...d.roof,regions:walls};
    const frames=new Map(d.structures?.map(s=>[s.id,localRoof(roof,s)]));
    const hits=next?d.panels.filter(p=>{
      const box={...p,...dimensions(p)};
      return conflict(frames.get(p.structureId??'')??localRoof(roof,box),box);
    }).length:0;
    return {...data,next,error,hits,walls:walls.slice(0,edges.length),
      updated:walls.slice(0,edges.length).filter(w=>d.roof.regions?.some(r=>r.id===w.id)).length};
  },[active,d,plan]);
  return {draft,open};
}
export type RoofDraft=NonNullable<ReturnType<typeof useRoofWalls>['draft']>;

export function RoofWallForm({draft,change,finish,disabled}:{draft:RoofDraft;change:(d:Drawing)=>boolean;finish:(id?:string)=>void;disabled:boolean}){
  const {levels,level,edges,sides,plan,fit,next,error,updated}=draft;
  const length=edges.reduce((sum,i)=>sum+sides[i].length,0);
  return <form className="feature-panel" aria-label="Roof wall settings" onSubmit={e=>{
    e.preventDefault();
    if(next&&!disabled&&change(next))finish(draft.walls[0].id);
  }}>
    <b>{fit?'Fit '+fit.name:'Roof walls'}</b>
    <RoofSelector levels={levels} level={level} choose={draft.choose}/>
    <small>{fit?'Pick one edge to refit this wall.':'Pick edges on the roof or below.'} Each outside face runs from corner to corner. Thickness extends inward.</small>
    <div className="feature-fields">{(['height','thickness'] as const).map(key=>
      <label key={key}>{key==='height'?'Height':'Thickness'} (cm)
        <input type="number" min="1" max={key==='height'?10000:1000} step="any" required value={Number.isFinite(plan[key])?plan[key]:''}
          onChange={e=>draft.set({...plan,[key]:e.target.valueAsNumber})}/>
      </label>)}</div>
    <RoofEdgePicker level={level} edges={edges} pick={draft.pick} single={!!fit}/>
    <div className="roof-wall-total"><span>{edges.length} selected</span><span>{metres(length)}</span></div>
    {!fit&&updated>0&&<small>{updated} existing {updated===1?'wall':'walls'} will be updated.</small>}
    {draft.hits>0&&<small role="alert">Panels intersecting the proposed walls or setbacks · {draft.hits}. Check the layout before applying.</small>}
    {error&&<small role="alert">{error}</small>}
    <button className="feature-action" disabled={!next||disabled}>{fit?'Fit wall':edges.length===1?'Apply roof wall':'Apply roof walls'}</button>
    <button type="button" onClick={()=>finish()}>Cancel</button>
  </form>;
}

type Screen=Point&{z:number};
export function RoofWallPreview({draft,project}:{draft:RoofDraft;project:(p:Point,z:number)=>Screen}){
  const {sides,level,walls,edges}=draft;
  const polygon=(points:Screen[])=>points.map(p=>p.x+','+p.y).join(' ');
  return <svg className="site-dimensions" aria-label="Pick roof edges">
    {walls.map(w=>{
      const top=w.points.map(p=>project(p,level.z+w.height/100)),base=w.points.map(p=>project(p,level.z));
      if([...top,...base].some(p=>Math.abs(p.z)>1))return null;
      return <g key={w.id} stroke="#69ffea" fill="#02c4ac" fillOpacity=".36">
        {top.map((p,i)=>{
          const j=(i+1)%top.length;
          return <polygon key={i} points={polygon([p,top[j],base[j],base[i]])}/>;
        })}
        <polygon points={polygon(top)} fillOpacity=".75"/>
      </g>;
    })}
    {sides.map(({a,b,i,length})=>{
      const p=project(a,level.z),q=project(b,level.z),active=edges.includes(i);
      if(Math.abs(p.z)>1||Math.abs(q.z)>1)return null;
      const mid=project({x:(a.x+b.x)/2,y:(a.y+b.y)/2},level.z);
      const text=(i+1)+(Math.hypot(p.x-q.x,p.y-q.y)>108?' · '+metres(length):'');
      const path='M'+p.x+' '+p.y+' L'+q.x+' '+q.y;
      return <g key={i}>
        <path d={path} stroke="#10293e" strokeWidth="5"/>
        <path d={path} stroke={active?'#4effdf':'#ffce67'} strokeWidth="3"/>
        <circle cx={p.x} cy={p.y} r="4" stroke="#10293e" fill="#fff"/>
        <path d={path} fill="none" stroke="transparent" strokeWidth="16" style={{pointerEvents:'stroke',cursor:'pointer'}}
          onClick={()=>draft.toggle(i)}/>
        {badge(mid,text,Math.max(28,text.length*7+14),()=>draft.toggle(i),active)}
      </g>;
    })}
  </svg>;
}
