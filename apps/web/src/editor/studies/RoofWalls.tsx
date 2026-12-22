import {planeHeight,siteSolids} from '../../../../api/src/drawings/solar';
import type {WallSettings} from '../cad/features';
import {useMemo,useState} from 'react';
import {conflict,type Region} from '../../../../api/src/drawings/geometry';
import {localRoof} from '../../../../api/src/drawings/rotation';
import {dimensions,type Drawing,type Point} from '../model';
import {perimeter,setFeatures,wallDefaults} from '../cad/features';
import {metres,nearestRoofEdge,roofEdges,wallLevels} from '../cad/roofWalls';
import {RoofSelector,RoofEdgePicker} from '../cad/RoofEdgePicker';
import {badge} from './VillaWall';

type Plan=Pick<WallSettings,'startGap'|'endGap'|'opening'>&{levelId:string;edges:number[];fitId?:string;height:number;thickness:number};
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
      if(level.id!==id&&levels.some(l=>l.id===id))set({...plan,levelId:id,edges:[],startGap:0,endGap:0,opening:undefined});
    };
    const pick=(edges:number[])=>set({...plan,levelId:level.id,edges,startGap:0,endGap:0,opening:undefined});
    const toggle=(i:number)=>pick(fit?[i]:edges.includes(i)?edges.filter(j=>j!==i):[...edges,i]);
    const host=siteSolids(d.roof).find(s=>s.id===level.id)!;
    const elevation=(p:Point)=>planeHeight(host,{x:p.x/100,y:-p.y/100});
    const data={elevation,levels,level,sides,edges,plan,fit,choose,pick,toggle,set};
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
    return {...data,next,error,hits,walls,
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
    {edges.length===1&&<details>
      <summary>Shorten wall or add an opening</summary>
      <small>Measure along edge {edges[0]+1} from its numbered start.</small>
      <div className="feature-fields">{(['startGap','endGap'] as const).map(k=>
        <label key={k}>{k==='startGap'?'Start gap':'End gap'} (cm)
          <input type="number" step="any" min="0" value={plan[k]??0} onChange={e=>draft.set({...plan,[k]:Number(e.target.value)})}/>
        </label>)}</div>
      <label><input type="checkbox" checked={!!plan.opening} onChange={e=>draft.set({...plan,opening:e.target.checked?
        {start:Math.max(0,Math.round(length/2-50)),width:100,height:Math.min(210,plan.height)}:undefined})}/> Door or gate</label>
      {plan.opening&&<div className="feature-fields">{(['start','width','height'] as const).map(k=>
        <label key={k}>{{start:'From start',width:'Width',height:'Height'}[k]} (cm)
          <input type="number" min={k==='start'?0:1} step="any" value={plan.opening![k]} onChange={e=>draft.set({...plan,opening:{...plan.opening!,[k]:Number(e.target.value)}})}/>
        </label>)}</div>}
      <small>Wall length · {metres(length-(plan.startGap??0)-(plan.endGap??0)-(plan.opening?.width??0))} at the base</small>
    </details>}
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
      const top=w.points.map(p=>project(p,draft.elevation(p)+((w.baseOffset??0)+w.height)/100)),base=w.points.map(p=>project(p,draft.elevation(p)+(w.baseOffset??0)/100));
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
      const p=project(a,draft.elevation(a)),q=project(b,draft.elevation(b)),active=edges.includes(i);
      if(Math.abs(p.z)>1||Math.abs(q.z)>1)return null;
      const mid=project({x:(a.x+b.x)/2,y:(a.y+b.y)/2},(draft.elevation(a)+draft.elevation(b))/2);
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
