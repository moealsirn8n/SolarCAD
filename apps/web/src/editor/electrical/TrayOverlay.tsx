import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {useFrame} from '../cad/useFrame';
import type {CableTray,Drawing} from '../model';
import {lane,moveTray} from './trays';
import type {Wiring} from './useWiring';
import {wireColor} from './wireColors';

type Gesture={t:CableTray;matrix:DOMMatrix;start:DOMPoint;id:number};
export function TrayOverlay({drawing:d,wire:w,pixel,preview}:{drawing:Drawing;wire:Wiring;pixel:number;preview:(d?:Drawing)=>void}){
  const drag=useRef<Gesture>();
  const render=useFrame();
  const [draft,paint]=useState<CableTray>();
  const editing=w.tool==='Drag cables';
  const visible=editing||w.tool==='Select';
  function clear(){drag.current=undefined;render.clear();paint(undefined);preview(undefined);}
  useEffect(()=>{
    function key(e:KeyboardEvent){if(e.key==='Escape'&&drag.current){e.preventDefault();e.stopImmediatePropagation();clear();}}
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);preview(undefined);};
  },[editing,d]);
  function begin(e:PointerEvent<SVGGElement>,t:CableTray){
    if(!editing||e.button!==0||!e.isPrimary)return;
    e.stopPropagation();e.preventDefault();
    const svg=e.currentTarget.ownerSVGElement!,matrix=svg.getScreenCTM()!.inverse();
    svg.focus({preventScroll:true});
    const m=t.members.find(v=>v.stringId===w.current?.id)??t.members[0];
    w.focus(m.stringId);w.pickLink(m.from??'');w.selectPart(m.from?'jumpers':m.pole);
    w.selectSection({id:m.stringId,pole:m.pole,from:m.from,index:m.at+1,pinned:true});
    drag.current={t,matrix,start:new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix),id:e.pointerId};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e:PointerEvent<SVGGElement>,finish=false){
    const g=drag.current;
    if(!g||e.pointerId!==g.id)return;
    e.stopPropagation();
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(g.matrix);
    const delta={x:+(p.x-g.start.x).toFixed(1),y:+(p.y-g.start.y).toFixed(1)};
    const draw=()=>{
      try{
        const next=moveTray(d,g.t,delta);
        if(finish){clear();if(next!==d)w.commit(next);}
        else{preview(next);paint(next.cableTrays?.find(t=>t.id===g.t.id));}
      }catch(error){clear();w.message((error as Error).message);}
    };
    if(finish)draw();else render.paint(draw);
  }
  if(!visible)return null;
  const colors=new Map(d.strings.map((s,i)=>[s.id,wireColor(i)]));
  return <g data-shared-trays="">{d.cableTrays?.map(original=>{
    const t=draft?.id===original.id?draft:original;
    const width=t.widthMm/10;
    return <g key={t.id} aria-label={t.name+' · '+t.members.length+' cables'} cursor={editing?'move':undefined}
      pointerEvents={editing?'stroke':'none'} onPointerDown={e=>begin(e,original)} onPointerMove={e=>update(e)}
      onPointerUp={e=>update(e,true)} onPointerCancel={clear} onLostPointerCapture={clear}>
      <title>{t.name} · {t.widthMm} × {t.heightMm} mm · {t.members.length} cables</title>
      <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke="#9eb3c5" strokeWidth={width}/>
      <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke="#23374b" strokeWidth={width*.89}/>
      {t.members.map((m,i)=>{
        const [a,b]=lane(t,i);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors.get(m.stringId)} strokeWidth={2.1}/>;
      })}
      {editing&&<>
        <text x={(t.a.x+t.b.x)/2} y={(t.a.y+t.b.y)/2-width/2-7*pixel} textAnchor="middle" fontSize={12*pixel}
          fill="#d4f6ff" stroke="#122237" strokeWidth={4*pixel} paintOrder="stroke" pointerEvents="none">{t.name} · {t.members.length} cables</text>
        <line data-tray-grip="" x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} stroke="transparent" strokeWidth={Math.max(15*pixel,width)}/>
      </>}
    </g>;
  })}</g>;
}
