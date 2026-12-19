import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import {Plane,Raycaster,Vector2,Vector3,type Camera} from 'three';
import {buildScene} from '../../../../api/src/drawings/solar';
import {earthSlots} from '../../../../api/src/drawings/passages';
import type {CableTray,Drawing,Point} from '../model';
import {deckPoint} from './deckPoint';
import {projectPoint} from './cableDrag';
import {siteRuns,type Conduit} from './siteWiring';

type Props={d:Drawing;active:string;change:(d:Drawing)=>boolean};
function replace(d:Drawing,id:string,patch:Partial<CableTray>){
  return {...d,cableTrays:d.cableTrays?.map(t=>t.id===id?{...t,...patch}:t)};
}

export function SleeveControls({d,active,select,change,spatial}:Props&{select:(s:string)=>void;spatial?:boolean}){
  const pipes=d.cableTrays?.filter(t=>t.sleeveRadiusMm&&t.members.some(m=>
    !m.from&&d.inverters.some(v=>v.wallMount&&v.id===d.strings.find(s=>s.id===m.stringId)?.inverter)));
  if(!pipes?.length)return null;
  const t=pipes.find(t=>'pipe/'+t.id===active);
  return <>
    <label>Edit sleeve route<select aria-label="Edit sleeve route" value={t?.id??''} onChange={e=>select(e.target.value?'pipe/'+e.target.value:'')}>
      <option value="">Choose a round sleeve…</option>
      {pipes.map(p=><option key={p.id} value={p.id}>{p.name} · Ø {p.sleeveRadiusMm!*2} mm</option>)}
    </select></label>
    {t&&<>
      <strong>{t.members.length} DC · {earthSlots(d,t.id).length} earth</strong>
      <small>Drag a teal + to add a bend. Drag gold points to move them. Double-click a gold point to remove it. Esc cancels a drag.</small>
      <small>{spatial?'Orbit to face the wall to edit the descent.':'Use 3D to edit bends down the wall.'}</small>
      <button type="button" onClick={()=>change(replace(d,t.id,{sleeveBends:undefined,sleeveWall:undefined}))}>Reset sleeve route</button>
      <button type="button" onClick={()=>select('')}>Done editing sleeve</button>
    </>}
  </>;
}

type View={camera:Camera;bounds:DOMRect};
type Grip={point:Vector3;index:number;insert:boolean;wall:boolean};
type Drag=Grip&{id:number;start:Vector3;client:Point;plane:Plane;raf?:number};
const plan=(p:Vector3)=>({x:p.x*100,y:-p.y*100});
function pathPatch(pipe:Conduit,wall:boolean,index:number,insert:boolean,target?:Vector3){
  if(wall){
    const [a]=pipe.wall,b=pipe.stop;
    const points=pipe.wall.slice(1,-1);
    points.splice(index,insert?0:1,...target?[target]:[]);
    const sleeveWall=points.map((p,i)=>{
      const delta=p.clone().sub(a);
      const fraction=(q:Vector3)=>Math.min(1,Math.max(0,(q.z-a.z)/(b.z-a.z)));
      const min=i?fraction(points[i-1]):0,max=i+1<points.length?fraction(points[i+1]):1;
      return {fraction:i===index&&target?Math.max(min,Math.min(max,fraction(p))):fraction(p),
        offsetCm:100*Math.max(pipe.minOffset,Math.min(pipe.maxOffset,delta.dot(pipe.tangent)))};
    });
    return {sleeveWall};
  }
  const sleeveBends=pipe.roof.slice(1,-1);
  sleeveBends.splice(index,insert?0:1,...target?[plan(target)]:[]);
  return {sleeveBends};
}

export function SleeveHandles({d,active,change,pixel=1,view,preview}:Props&{pixel?:number;view?:View;preview?:(d:Drawing)=>void}){
  const scene=useMemo(()=>buildScene(d),[d]);
  const pipe=useMemo(()=>siteRuns(d,scene).find(r=>r.conduit&&'pipe/'+r.conduit.id===active)?.conduit,[d,scene,active]);
  const [draft,show]=useState<Conduit>();
  const drag=useRef<Drag>();
  const layer=useRef<SVGGElement>(null);
  const restore=useRef(preview);restore.current=preview;
  function cancel(){
    if(!drag.current)return;
    cancelAnimationFrame(drag.current.raf??0);drag.current=undefined;show(undefined);restore.current?.(d);
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){if(e.key==='Escape'&&drag.current){e.preventDefault();e.stopImmediatePropagation();cancel()}}
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);cancel()};
  },[d]);
  if(!pipe)return null;
  function hit(e:PointerEvent<SVGGElement>,plane:Plane){
    if(!view){
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(layer.current!.getScreenCTM()!.inverse());
      return new Vector3(p.x*pixel/100,-p.y*pixel/100,0);
    }
    const b=view.bounds,ray=new Raycaster();
    ray.setFromCamera(new Vector2((e.clientX-b.left)*2/b.width-1,1-(e.clientY-b.top)*2/b.height),view.camera);
    return ray.ray.intersectPlane(plane,new Vector3());
  }
  function move(e:PointerEvent<SVGGElement>,done=false){
    const s=drag.current;
    if(!s||s.id!==e.pointerId||!pipe)return;
    e.stopPropagation();
    const p=hit(e,s.plane);
    if(!p||Math.hypot(s.client.x-e.clientX,s.client.y-e.clientY)<2){if(done)cancel();return}
    const target=p.sub(s.start).add(s.point);
    if(!Number.isFinite(target.length())||Math.max(Math.abs(target.x),Math.abs(target.y))>100){if(done)cancel();return}
    const next=replace(d,pipe.id,pathPatch(pipe,s.wall,s.index,s.insert,target));
    cancelAnimationFrame(s.raf??0);
    if(done){
      drag.current=undefined;show(undefined);
      if(!change(next))preview?.(d);
    }else s.raf=requestAnimationFrame(()=>{
      show(siteRuns(next,scene).find(r=>r.conduit?.id===pipe.id)?.conduit);
      preview?.(next);
    });
  }
  const project=(p:Vector3)=>view?projectPoint(p,view.camera,view.bounds):{x:p.x*100/pixel,y:-p.y*100/pixel};
  const route=draft??pipe;
  const roof=route.roof.map(p=>{const v=deckPoint(p,scene.solids);v.z+=.055;return v});
  const grips:Grip[]=[];
  function add(points:Vector3[],wall:boolean){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(points.length<62&&a.distanceTo(b)>.01)grips.push({wall,point:a.clone().lerp(b,.5),index:i-1,insert:true});
      if(i+1<points.length)grips.push({wall,point:b,index:i-1,insert:false});
    }
  }
  add(roof,false);
  if(view&&Math.abs(route.wall[0].z-route.stop.z)>.01)add(route.wall,true);
  return <g ref={layer} className="wall-handles" pointerEvents="none" transform={'scale('+pixel+')'}
    onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    <polyline fill="none" stroke="#56eadf" strokeWidth={3} points={[...roof,...view?route.wall:[]].map(v=>{
      const p=project(v);return p.x+','+p.y}).join(' ')}/>
    {grips.map(g=>{
      const q=project(g.point),label=(g.wall?'wall':'roof')+' '+(g.insert?'midpoint ':'bend ')+(g.index+1);
      return <g role="button" aria-label={'Drag sleeve '+label} key={label} transform={'translate('+q.x+' '+q.y+')'}
        onDoubleClick={e=>{e.stopPropagation();if(!g.insert)change(replace(d,pipe.id,pathPatch(pipe,g.wall,g.index,false)))}}
        onPointerDown={e=>{
          if(e.button||drag.current)return;
          e.stopPropagation();e.preventDefault();
          const normal=g.wall?new Vector3(pipe.tangent.y,-pipe.tangent.x,0):new Vector3(0,0,1);
          const plane=new Plane().setFromNormalAndCoplanarPoint(normal,g.point);
          const group=layer.current;
          if(!group)return;
          const start=hit(e,plane);
          if(!start)return;
          group.setPointerCapture(e.pointerId);
          drag.current={...g,plane,start,id:e.pointerId,client:{x:e.clientX,y:e.clientY}};
        }}>
        <title>{g.insert?'Drag to add a bend':'Drag to move · Double-click to remove'}</title>
        <circle r={8} fill={g.insert?'#4ee3cf':'#ffd263'} stroke="#102537" strokeWidth={2}/>
        {g.insert&&<path d="M-4 0H4 M0 -4V4" stroke="#102537" strokeWidth={2}/>}
      </g>
    })}
  </g>
}
