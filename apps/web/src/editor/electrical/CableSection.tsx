import {useState} from 'react';
import type {Point} from '../model';
import {laneChoices,parallelLanes,type NamedRoute} from './cableSnap';
import {slideSection,splitSection} from './cablePaths';
import type {Pole} from './wiring';
import './lanes.css';

export type CableChoice={id:string;pole:Pole;index:number;from?:string;pinned?:boolean};
export function sectionAxis(path:Point[],index:number){
  const a=path[index],b=path[index+1];
  return Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
}

export function CableSection({earth=false,path,index,count=path.length-1,select,apply,neighbors,spacing,visible=path,plan=path,limit}:{
  earth?:boolean;plan?:Point[];limit:number;
  neighbors:NamedRoute[];spacing:number;visible?:Point[];
  path:Point[];index:number;count?:number;select:(index:number)=>void;apply:(points:Point[])=>void;
}){
  const [key,choose]=useState('');
  if(index<0||index>=count||!path[index+1])return null;
  const axis=sectionAxis(path,index);
  const level=+((path[index][axis]+path[index+1][axis])/2).toFixed(5);
  const a=visible[index],b=visible[index+1];
  const {refs,besideLevel,targets}=laneChoices(a,b,neighbors,spacing);
  const {best,overlap}=parallelLanes(a,b,targets,spacing);
  const ref=refs.find(r=>r.key===key)??refs[0];
  const length=plan.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-plan[i].x,p.y-plan[i].y),0)/100;
  const remaining=limit-(path.length-2);
  const canBreak=Math.hypot(b.x-a.x,b.y-a.y)>.01;
  function split(twice:boolean){
    const points=splitSection(path,index,twice?[1/3,2/3]:[.5],visible);
    apply(points);
    select(index+1);
  }
  function move(value:number){
    if(!Number.isFinite(value)||value===level)return;
    const points=slideSection(path,index,{x:0,y:0},value);
    apply(points);
    // An entry stub may have been inserted before the moved section.
    const result=[path[0],...points,path.at(-1)!];
    const along=axis==='x'?'y':'x';
    const next=result.findIndex((p,i)=>p[axis]===value&&p[along]===path[index][along]&&
      result[i+1]?.[axis]===value&&result[i+1][along]===path[index+1][along]);
    if(next>=0&&next!==index)select(next);
  }
  return <form className="cable-section" onSubmit={e=>{
    e.preventDefault();
    move(Number(new FormData(e.currentTarget).get('position')));
  }}>
    <label>{earth?'Earth segment':'Cable section'}<select aria-label={earth?'Earth segment':'Cable section'} value={index} onChange={e=>select(+e.target.value)}>
      {path.slice(0,count).map((_,i)=><option key={i} value={i}>{i+1} · {sectionAxis(path,i)==='x'?'Vertical':'Horizontal'}</option>)}
    </select></label>
    <div className="break-actions">
      <button type="button" disabled={!canBreak||remaining<1} onClick={()=>split(false)}
        data-key-action="break" title="Split at the midpoint and select the second half">{earth?'Break earth section':'Break section'}</button>
      <button data-key-action="remove" disabled={path.length<=2} onClick={()=>{
        const points=path.slice(1,-1),i=Math.max(0,index-1);
        points.splice(i,1);apply(points);select(i);
      }}>{earth?'Remove earth bend':'Remove bend'}</button>
      <button type="button" disabled={!canBreak||remaining<2} onClick={()=>split(true)}
        title="Insert two breaks and select the middle section">Break twice</button>
    </div>
    <small>{remaining<1?'Bend limit reached. Remove a bend or undo.':'Break twice, then drag the middle section around an obstacle.'}</small>
    <div>
      <label>{axis.toUpperCase()} position (cm)
        <input key={index+'-'+level} type="number" step="any" name="position" min={-10000} max={10000} defaultValue={level} required/>
      </label>
      <button type="submit">Set position</button>
    </div>
    <small>Plan length · {length.toFixed(3)} m{overlap?' · Below requested spacing':''}</small>
    {best!==undefined&&<button type="button" disabled={Math.abs(best-level)<1e-6}
      title={'Move section to '+axis.toUpperCase()+' '+best+' cm beside the nearest parallel run'}
      data-key-action="align" onClick={()=>move(best)}>Space parallel · {spacing} cm</button>}
    {ref&&<fieldset className="lane-options">
      <label>Route beside<select value={ref.key} onChange={e=>choose(e.target.value)}>
        {refs.map(r=><option key={r.key} value={r.key}>{r.name} · {axis.toUpperCase()} {+r.level.toFixed(3)}</option>)}
      </select></label>
      <div>{([-1,1] as const).map(side=>{
        const dest=besideLevel(ref.level,side);
        const direction=axis==='y'?(side<0?'↑ Above':'↓ Below'):(side<0?'← Left':'→ Right');
        return <button type="button" key={side} disabled={dest===undefined||Math.abs(dest-level)<1e-6}
          onClick={()=>dest!==undefined&&move(dest)}>
          {direction}<small>{dest===undefined?'Limit':+Math.abs(dest-ref.level).toFixed(3)+' cm'}</small>
        </button>;
      })}</div>
      <small>Gaps include any occupied lanes.</small>
    </fieldset>}
  </form>;
}
