import type {Point} from '../model';
import {axes,parallelLanes} from './cableSnap';
import {slideSection} from './cablePaths';
import type {Pole} from './wiring';

export type CableChoice={id:string;pole:Pole;index:number;from?:string;pinned?:boolean};
export function sectionAxis(path:Point[],index:number){
  const a=path[index],b=path[index+1];
  return Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
}
export function CableSection({path,index,count=path.length-1,select,apply,neighbors,spacing}:{
  neighbors:Point[][];spacing:number;
  path:Point[];index:number;count?:number;select:(index:number)=>void;apply:(points:Point[])=>void;
}){
  if(!count||index>=count)return null;
  const axis=sectionAxis(path,index);
  const level=+((path[index][axis]+path[index+1][axis])/2).toFixed(5);
  const {best,overlap}=parallelLanes(path[index],path[index+1],axes(neighbors),spacing);
  const length=path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.y-path[i].y),0)/100;
  return <form className="cable-section" onSubmit={e=>{
    e.preventDefault();
    const value=Number(new FormData(e.currentTarget).get('position'));
    if(value!==level)apply(slideSection(path,index,{x:0,y:0},value));
  }}>
    <label>Cable section<select aria-label="Cable section" value={index} onChange={e=>select(+e.target.value)}>
      {path.slice(0,count).map((_,i)=><option key={i} value={i}>{i+1} · {sectionAxis(path,i)==='x'?'Vertical':'Horizontal'}</option>)}
    </select></label>
    <div>
      <label>{axis.toUpperCase()} position (cm)
        <input key={index+'-'+level} type="number" step="any" name="position" min={-10000} max={10000} defaultValue={level} required/>
      </label>
      <button type="submit">Set position</button>
    </div>
    <small>Plan length · {length.toFixed(2)} m{overlap?' · Below requested spacing':''}</small>
    {best!==undefined&&<button type="button" disabled={Math.abs(best-level)<1e-6}
      title={'Move section to '+axis.toUpperCase()+' '+best+' cm beside the nearest parallel run'}
      onClick={()=>apply(slideSection(path,index,{x:0,y:0},best))}>Space parallel · {spacing} cm</button>}
  </form>;
}
