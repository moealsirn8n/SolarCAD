import {planMatrix} from '../cad/planView';
import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {middle,turn} from '../../../../api/src/drawings/rotation';
import type {Drawing,Point,Structure} from '../model';
import {checkEdit} from '../cad/cad';
import {chosenFrames} from './spacing';
import {rotateFrame,snapTurn,wallAxes} from './rotationDrag';

type Props={
  d:Drawing;selected:string[];pixel:number;change:(d:Drawing)=>boolean;
  preview:(draft?:Drawing)=>void;message:(text:string)=>void;
  projection?:(s:Structure)=>{project:(p:Point)=>Point;unproject:(p:Point)=>Point|undefined};
};
const bearing=(a:Point,b:Point)=>Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
const identity=(p:Point)=>p;

export function RotationHandle(props:Props){
  const frames=chosenFrames(props.d,props.selected);
  const s=frames[0];
  if(frames.length!==1||s.positionLocked||props.d.panels.some(p=>p.structureId===s.id&&p.locked))return null;
  return <Dial key={s.id} {...props} s={s}/>;
}

function Dial({d,s,pixel,projection,change,preview,message}:Props&{s:Structure}){
  const [live,show]=useState<ReturnType<typeof snapTurn>>();
  const gesture=useRef<{id:number;start:number;axes:ReturnType<typeof wallAxes>;frame:number;
    angle:(e:PointerEvent)=>number;origin:Point;target:SVGGElement;draft?:Drawing}>();
  const center=middle(s),current=s.rotationDeg??0;
  const {project,unproject}=projection?.(s)??{project:identity,unproject:identity};
  const pivot=project(center);
  const corner=project(turn({x:s.x+s.w,y:s.y},center,live?.angle??current));
  const dx=corner.x-pivot.x,dy=corner.y-pivot.y;
  const radius=Math.hypot(dx,dy);
  const scale=Math.min(160*pixel,radius+32*pixel)/Math.max(radius,.0001);
  const tip={x:pivot.x+dx*scale,y:pivot.y+dy*scale};
  function stop(){
    const g=gesture.current;
    if(!g)return;
    gesture.current=undefined;
    cancelAnimationFrame(g.frame);
    if(g.target.hasPointerCapture(g.id))g.target.releasePointerCapture(g.id);
    preview();show(undefined);
  }
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(gesture.current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop();}
    }
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',stop);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('blur',stop);
      stop();
    };
  },[d]);
  function start(e:PointerEvent<SVGGElement>){
    if(!e.isPrimary||e.button!==0||gesture.current)return;
    e.preventDefault();e.stopPropagation();
    const inverse=planMatrix(e.currentTarget.ownerSVGElement!).inverse();
    const point=(ev:PointerEvent)=>new DOMPoint(ev.clientX,ev.clientY).matrixTransform(inverse);
    const plan=unproject(point(e));
    const angle=(ev:PointerEvent)=>{
      const p=point(ev),q=plan&&unproject(p);
      return q?bearing(center,q):bearing(pivot,p);
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current={id:e.pointerId,start:angle(e),angle,axes:wallAxes(d,s),frame:0,
      origin:{x:e.clientX,y:e.clientY},target:e.currentTarget};
    show({angle:current,edge:undefined});
  }
  function drag(e:PointerEvent,finish=false){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId)return;
    e.stopPropagation();
    if(Math.hypot(e.clientX-g.origin.x,e.clientY-g.origin.y)<2){
      if(finish)stop();
      return;
    }
    const result=snapTurn(current+g.angle(e)-g.start,g.axes,e.altKey);
    g.draft=rotateFrame(d,s,result.angle);
    if(!finish){
      show(result);
      if(!g.frame)g.frame=requestAnimationFrame(()=>{g.frame=0;preview(g.draft);});
      return;
    }
    stop();
    if(Math.abs(result.angle-current)<1e-8)return;
    try{checkEdit(d,g.draft);change(g.draft);}
    catch(err){message((err as Error).message);}
  }
  const edge=live?.edge,a=edge&&project(edge.p),b=edge&&project(edge.q);
  const color=edge?'#55f0b0':'#ffcb70';
  const label=live?live.angle.toFixed(2)+'°'+(edge?' · ∥ '+edge.name.slice(0,18):''):'';
  const width=label.length*8+20;
  return <g pointerEvents="none">
    {a&&b&&<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={4*pixel}/>}
    {live&&<line x1={pivot.x} y1={pivot.y} x2={tip.x} y2={tip.y} stroke={color} strokeWidth={2*pixel} strokeDasharray={5*pixel+' '+4*pixel}/>}
    <g transform={'translate('+tip.x+' '+tip.y+') scale('+pixel+')'}>
      <g aria-label="Drag to rotate structure" data-rotation-handle={s.id} pointerEvents="all"
        style={{cursor:live?'grabbing':'grab',touchAction:'none'}}
        onPointerDown={start} onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)}
        onPointerCancel={stop} onLostPointerCapture={stop}>
        <title>Drag to rotate · Alt bypasses wall snap · Esc cancels</title>
        <circle r="15" fill="#112638" stroke={color} strokeWidth="2"/>
        <path d="M7 0A7 7 0 1 1 2 -6.7L6 -4M6 -10V-4H0" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      </g>
      {live&&<g transform={'translate(0 '+(dy<0?38:-38)+')'}>
        <rect x={-width/2} y="-13" width={width} height="26" rx="6" fill="#102336" stroke={color}/>
        <text aria-label="Live structure angle" textAnchor="middle" y="5" fill={color} fontSize="13" fontWeight="bold">{label}</text>
      </g>}
    </g>
  </g>;
}
