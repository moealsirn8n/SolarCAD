import {straightDelta,type DragLine,screenAngle} from './cad/straightDrag';
import {planMatrix,sheetAngle} from './cad/planView';
import {cabinets} from '../../../api/src/drawings/plan-geometry';
import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent,type RefObject} from 'react';
import {belongs,sharesEdge,buildings,pivot,moveBuilding,turnBuilding,type Building} from './buildingTurn';
import {dimensions} from './model';
import {turn,world} from '../../../api/src/drawings/rotation';
import {checkEdit} from './cad/cad';
import type {Drawing,Point} from './model';

type Props={d:Drawing;pixel:number;message:(s:string)=>void;change:(d:Drawing)=>boolean;
  planPreview?:RefObject<SVGGElement>;
  projection?:(b:Building)=>{project:(p:Point)=>Point;unproject:(p:Point)=>Point|undefined}};
export function BuildingHandles(props:Props){
  return <>{buildings(props.d).map(b=><Dial key={b.id} {...props} b={b}/>)}</>;
}
const identity=(p:Point)=>p;
function Dial({d,b,pixel,projection,message,change,planPreview}:Props&{b:Building}){
  const [angle,set]=useState<number>();
  const [shift,translate]=useState<Point>();
  const gesture=useRef<DragLine&{start:number;id:number;origin?:Point}>();
  const {project,unproject}=projection?.(b)??{project:identity,unproject:identity};
  const o=pivot(b);
  // Preview the complete sheet without rebuilding its paths on every pointer move.
  useLayoutEffect(()=>{
    const node=planPreview?.current;
    if(b.id!=='deck'||!node||angle===undefined)return;
    node.setAttribute('transform',shift?'translate('+shift.x+' '+shift.y+')':'rotate('+angle+' '+o.x+' '+o.y+')');
    return ()=>node.removeAttribute('transform');
  },[planPreview,b.id,angle,shift,o.x,o.y]);
  const preview=(p:Point)=>project(shift?{x:p.x+shift.x,y:p.y+shift.y}:turn(p,o,angle??0));
  const c=preview(o),path=b.points.map(preview);
  const q=path[0],radius=Math.hypot(q.x-c.x,q.y-c.y);
  const k=Math.max(48*pixel,Math.min(radius*.8,128*pixel))/Math.max(.001,radius);
  const x=c.x+k*(q.x-c.x),y=c.y+k*(q.y-c.y);
  function position(e:PointerEvent<SVGGElement>){
    const svg=e.currentTarget.ownerSVGElement!;
    return unproject(new DOMPoint(e.clientX,e.clientY).matrixTransform(planMatrix(svg).inverse()));
  }
  function bearing(e:PointerEvent<SVGGElement>){
    const point=position(e);
    if(point)return Math.atan2(point.y-o.y,point.x-o.x)*180/Math.PI;
  }
  function stop(){gesture.current=undefined;set(undefined);translate(undefined);}
  useEffect(()=>{
    if(angle===undefined)return;
    const escape=(ev:KeyboardEvent)=>{if(ev.key==='Escape')stop();};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[angle!==undefined]);
  function drag(e:PointerEvent<SVGGElement>,done=false){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId)return;
    e.stopPropagation();
    if(g.origin){
      const p=position(e);
      if(!p){stop();return;}
      const angle=projection?-sheetAngle(d):screenAngle(planMatrix(e.currentTarget.ownerSVGElement!));
      const offset=straightDelta(g,{x:p.x-g.origin.x,y:p.y-g.origin.y},e.ctrlKey,n=>Math.round(n*100)/100,angle);
      if(!done){translate(offset);return;}
      stop();
      if(offset.x||offset.y)try{
        const next=moveBuilding(d,b,offset);
        checkEdit(d,next);
        if(change(next))message(b.name+' moved '+Math.round(Math.hypot(offset.x,offset.y)*10)+' mm');
      }catch(error){message((error as Error).message);}
      return;
    }
    const a=bearing(e);
    if(a===undefined){stop();return;}
    const delta=Math.round(((a-g.start+540)%360-180)*10)/10;
    if(!done){set(delta);return;}
    stop();
    if(delta)try{
      const next=turnBuilding(d,b,delta);
      checkEdit(d,next);
      if(change(next))message(b.name+' rotated '+delta+'°');
    }catch(error){message((error as Error).message);}
  }
  return <g style={{pointerEvents:'none'}}>
    <g role="button" aria-label={'Move '+b.name} style={{pointerEvents:'all',cursor:shift?'grabbing':'grab',touchAction:'none'}}
      onPointerDown={e=>{
        if(e.button!==0||gesture.current)return;
        e.preventDefault();e.stopPropagation();
        const origin=position(e);
        if(!origin){message('Switch to Top view to move the building.');return;}
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current={start:0,id:e.pointerId,origin};translate({x:0,y:0});set(0);
      }} onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onPointerCancel={stop} onLostPointerCapture={stop}>
      <title>Drag this roof to move the complete building</title>
      <polygon points={path.map(p=>p.x+','+p.y).join(' ')} fill="#2dcfb322" stroke="#40efd1" strokeWidth={2*pixel} strokeDasharray={6*pixel}/>
      <g transform={'translate('+c.x+' '+c.y+') scale('+pixel+')'}>
        <circle r="16" fill="#102438" stroke="#40efd1" strokeWidth="2"/>
        <path d="M-11 0H11M0 -11V11M-7 -4L-11 0L-7 4M7 -4L11 0L7 4M-4 -7L0 -11L4 -7M-4 7L0 11L4 7" stroke="white" strokeWidth="1.7" fill="none"/>
        {shift&&<g><rect x="-96" y="-47" width="192" height="24" rx="5" fill="#102438"/>
          <text y="-30" textAnchor="middle" style={{fontSize:13,fill:'white'}}>X {Math.round(shift.x*10)} · Y {Math.round(shift.y*10)} mm</text></g>}
      </g>
    </g>
    {angle!==undefined&&<MovePreview d={d} b={b} pixel={pixel} project={preview} turning={!shift}/>}
    <line x1={x} y1={y} x2={c.x} y2={c.y} stroke="#40efd1" strokeWidth={2*pixel}/>

    <g transform={'translate('+x+' '+y+') scale('+pixel+')'} style={{cursor:'grab',pointerEvents:'all',touchAction:'none'}}
      role="button" aria-label={'Turn '+b.name} onPointerDown={e=>{
        if(e.button!==0)return;
        e.preventDefault();e.stopPropagation();
        const start=bearing(e);
        if(start===undefined){message('Switch to Top view to rotate the building.');return;}
        e.currentTarget.setPointerCapture(e.pointerId);gesture.current={start,id:e.pointerId};set(0);
      }} onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onLostPointerCapture={stop} onPointerCancel={stop}>
      <circle r="18" fill="#0b2834" stroke="#40efd1" strokeWidth="2"/>
      <text y="7" textAnchor="middle" style={{fontSize:22,fill:'white'}}>↻</text>
      <rect x="-68" width="136" y="21" height="24" rx="5" fill="#102438"/>
      <text y="38" textAnchor="middle" style={{fontSize:13,fill:'white'}}>{angle===undefined||shift?b.name.slice(0,18):angle+'°'}</text>
    </g>
  </g>;
}

// Draw the moving footprint over the untouched scene until pointer release.
function MovePreview({d,b,pixel,project,turning}:{d:Drawing;b:Building;pixel:number;project:(p:Point)=>Point;turning:boolean}){
  const frames=new Map(d.structures?.map(f=>[f.id,f]));
  const others=buildings(d).filter(v=>v.id!==b.id);
  const follows=(p:Point)=>belongs(p,b)||(turning&&b.id==='deck'&&!others.some(v=>belongs(p,v)));
  const points=(ps:Point[])=>ps.map(p=>{const q=project(p);return q.x+','+q.y;}).join(' ');
  return <g pointerEvents="none" strokeWidth={pixel}>
    {d.roof.regions?.filter(r=>!r.detached&&(r.points.some(follows)||sharesEdge(r.points,b))).map(r=>
      <polygon key={r.id} points={points(r.points)} stroke="#ffbd75" fill="#ffbd7540"/>)}
    {d.panels.map(p=>{
      const f=frames.get(p.structureId??''),{w,h}=dimensions(p),base=f??{...p,w,h};
      if(!follows(world({x:p.x+w/2,y:p.y+h/2},base)))return null;
      return <polygon key={p.id} stroke="#8fdcff" fill="#15477a88" points={points([p,{x:p.x+w,y:p.y},{x:p.x+w,y:p.y+h},{x:p.x,y:p.y+h}].map(q=>world(q,base)))}/>;
    })}
    {[...cabinets(d),...d.inverters].filter(follows).map(v=>{
      const q=project(v);
      return <circle key={v.id} cx={q.x} cy={q.y} r={5*pixel} fill="#ffcf54" stroke="#15324a"/>;
    })}
    {d.siteTexts?.filter(follows).map(t=>{
      const q=project(t);
      return <text key={t.id} x={q.x} y={q.y} textAnchor="middle" fill="white" fontSize={(t.size??16)*pixel}>{t.text}</text>;
    })}
  </g>;
}

export function Compass({degrees}:{degrees:number}){
  return <svg aria-label="North East South West" width="82" height="82" viewBox="-42 -42 84 84"
    style={{position:'absolute',right:12,top:12,zIndex:2,pointerEvents:'none'}}>
    <circle r={40} fill="#0e2239de" stroke="#537891"/>
    <path d="M0 -21 L-6 5 L0 0 L6 5Z" fill="#40efd1" transform={'rotate('+degrees+')'}/>
    {['N','E','S','W'].map((label,i)=>{
      const a=(degrees+90*i)*Math.PI/180;
      return <text key={label} x={30*Math.sin(a)} y={-30*Math.cos(a)+5} textAnchor="middle" style={{fill:i?'white':'#40efd1',fontSize:14,fontWeight:700}}>{label}</text>;
    })}
  </svg>;
}
