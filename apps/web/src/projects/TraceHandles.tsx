import {useRef,type PointerEvent} from 'react';
import type {XY} from './orientation';

const limit=(n:number)=>Math.min(1,Math.max(0,n));
export function TraceHandles({points,change,facing}:{points:XY[];change:(p:XY[])=>void;facing?:number}){
  const host=useRef<HTMLDivElement>(null);
  function place(e:PointerEvent,i:number){
    const box=host.current!.getBoundingClientRect();
    const p={x:limit((e.clientX-box.left)/box.width),y:limit((e.clientY-box.top)/box.height)};
    change(i===points.length?[...points,p]:points.map((q,j)=>j===i?p:q));
  }
  const coords=points.map(p=>({x:p.x*100+'%',y:p.y*100+'%'}));
  return <div ref={host} className="bearing-trace" aria-label="Reference line" role="group"
    onPointerDown={e=>{if(e.button===0&&points.length<2)place(e,points.length);}}>
    {coords.length===2&&<svg width="100%" height="100%" aria-hidden="true">
      {['#082734','#5ff9e2'].map((color,i)=><line key={i} x1={coords[0].x} y1={coords[0].y} x2={coords[1].x} y2={coords[1].y} stroke={color} strokeWidth={i?3:6}/>)}
    </svg>}
    {coords.length===2&&facing!==undefined&&<svg width="80" height="80" role="img" aria-label={'Front faces '+facing+'°'}
      style={{position:'absolute',pointerEvents:'none',left:(points[0].x+points[1].x)*50+'%',top:(points[0].y+points[1].y)*50+'%',
        transform:'translate(-50%,-50%) rotate('+facing+'deg)'}}>
      <path d="M36 36V19H29L40 3L51 19H44V36Z" fill="#ffb84e" stroke="#082734" strokeWidth="2"/>
    </svg>}
    {coords.map((q,i)=><button type="button" key={i} className="trace-point" style={{left:q.x,top:q.y}}
      aria-label={'Point '+(i?'B':'A')} onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))place(e,i);}}
      onKeyDown={e=>{
        const d:Record<string,number[]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        if(!d[e.key])return;
        e.preventDefault();
        const box=host.current!.getBoundingClientRect(),n=e.shiftKey?10:1;
        change(points.map((p,j)=>i===j?{x:limit(p.x+d[e.key][0]*n/box.width),y:limit(p.y+d[e.key][1]*n/box.height)}:p));
      }}>{i?'B':'A'}</button>)}
  </div>;
}
