import {straightDelta,type DragLine,screenAngle} from '../cad/straightDrag';
import {planMatrix} from '../cad/planView';
import {cableInk,cableSpec} from './cableSpecs';
import {offsetPath} from '../../../../api/src/drawings/trayGeometry';
import {earthSlots} from '../../../../api/src/drawings/passages';
import {useEffect,useRef,useState,type MouseEvent,type PointerEvent} from 'react';
import {useFrame} from '../cad/useFrame';
import type {CableTray,Drawing,Point} from '../model';
import {lane,trayPoints} from './trays';
import {memberStart,sectionOf,slideTray,splitTray,trayLength} from './traySections';
import type {Wiring} from './useWiring';
import {wireColor} from './wireColors';

type Gesture=DragLine&{t:CableTray;slot:number;index:number;whole:boolean;matrix:DOMMatrix;start:DOMPoint;id:number};
const coords=(points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');
export function TrayOverlay({drawing:d,wire:w,pixel,preview}:{drawing:Drawing;wire:Wiring;pixel:number;preview:(d?:Drawing)=>void}){
  const drag=useRef<Gesture>();
  const render=useFrame();
  const [draft,paint]=useState<{tray:CableTray;section:number}>();
  const editing=w.tool==='Drag cables';
  const visible=editing||w.tool==='Select';
  function clear(){drag.current=undefined;render.clear();paint(undefined);preview(undefined);}
  useEffect(()=>{
    function key(e:KeyboardEvent){if(e.key==='Escape'&&drag.current){e.preventDefault();e.stopImmediatePropagation();clear();}}
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);preview(undefined);};
  },[editing,d]);
  function slotOf(t:CableTray){
    const chosen=w.section;
    const slot=t.members.findIndex(m=>m.stringId===chosen?.id&&m.pole===chosen.pole&&m.from===chosen.from);
    return slot>=0?slot:Math.max(0,t.members.findIndex(m=>m.stringId===w.current?.id));
  }
  function choose(t:CableTray,slot:number,section:number,drawing=d){
    const m=t.members[slot];
    w.focus(m.stringId);w.pickLink(m.from??'');w.selectPart(m.from?'jumpers':m.pole);
    w.selectSection({id:m.stringId,pole:m.pole,from:m.from,index:memberStart(drawing,t,slot)+sectionOf(t,slot,section),pinned:true});
  }
  function begin(e:PointerEvent<SVGLineElement>,t:CableTray,index:number){
    if(!editing||e.button!==0||!e.isPrimary)return;
    e.stopPropagation();e.preventDefault();
    const svg=e.currentTarget.ownerSVGElement!,matrix=planMatrix(svg).inverse();
    svg.focus({preventScroll:true});
    const slot=slotOf(t);
    choose(t,slot,index);
    drag.current={t,slot,index,whole:e.shiftKey,matrix,start:new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix),id:e.pointerId};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function split(e:MouseEvent<SVGLineElement>,t:CableTray,index:number){
    if(!editing)return;
    e.stopPropagation();
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(planMatrix(e.currentTarget.ownerSVGElement!).inverse());
    const path=trayPoints(t),a=path[index],b=path[index+1],axis=a.x===b.x?'y':'x';
    try{
      const result=splitTray(d,t,index,(p[axis]-a[axis])/(b[axis]-a[axis]));
      if(w.commit(result.next))choose(result.tray,slotOf(t),result.section,result.next);
    }catch(err){w.message((err as Error).message);}
  }
  function update(e:PointerEvent<SVGGElement>,finish=false){
    const g=drag.current;
    if(!g||e.pointerId!==g.id)return;
    e.stopPropagation();
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(g.matrix);
    const delta=straightDelta(g,{x:p.x-g.start.x,y:p.y-g.start.y},e.ctrlKey,n=>+n.toFixed(1),-screenAngle(g.matrix));
    function draw(){
      if(!g)return;
      try{
        const {next,tray,section}=slideTray(d,g.t,g.index,delta,g.whole);
        if(finish){
          clear();
          if(next!==d&&w.commit(next))choose(tray,g.slot,section,next);
        }else{preview(next);paint({tray,section});}
      }catch(error){
        // A new elbow needs room for both tray edges. Keep tracking while the pointer passes through it.
        if(finish){clear();w.message((error as Error).message);}
      }
    }
    if(finish)draw();else render.paint(draw);
  }
  if(!visible)return null;
  const colors=new Map(d.strings.map((s,i)=>[s.id,wireColor(i)]));
  return <g data-shared-trays="">{d.cableTrays?.map(original=>{
    const moving=draft?.tray.id===original.id;
    const t=moving?draft.tray:original,path=trayPoints(t),width=t.widthMm/10;
    const count=t.members.length+earthSlots(d,t.id).length;
    const slot=slotOf(t),m=t.members[slot],choice=w.section;
    const selected=moving?draft.section:choice?.id===m.stringId&&choice.pole===m.pole&&choice.from===m.from?
      sectionOf(t,slot,choice.index-memberStart(d,t,slot)):-1;
    return <g key={t.id} aria-label={t.name+' · '+count+' cables'} pointerEvents="none"
      onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)} onPointerCancel={clear} onLostPointerCapture={clear}>
      <title>{t.name} · {t.widthMm} × {t.heightMm} mm · {count} cables</title>
      <polyline points={coords(path)} stroke="#9eb3c5" strokeWidth={width} fill="none"/>
      <polyline points={coords(path)} stroke="#23374b" strokeWidth={width*.89} fill="none"/>
      {t.members.map((member,i)=><polyline key={i} points={coords(lane(t,i))} fill="none"
        stroke={cableInk(d,member.stringId+'/'+(member.from?member.from+'/'+member.to:member.pole),colors.get(member.stringId)??'#eee')} strokeWidth={2.1}/>)}
      {moving&&earthSlots(d,t.id).map((r,i)=>{
        const offset=((t.members.length+1)/2+Math.floor(i/2))*3*(i%2?-1:1);
        const points=coords(offsetPath(path,offset));
        return <g key={r.feed} fill="none"><polyline points={points} stroke={cableInk(d,'feed/'+r.feed,'#009b52')} strokeWidth={3*pixel}/>
          <polyline points={points} stroke={(cableSpec(d,'feed/'+r.feed)?.color??'Green / yellow')==='Green / yellow'?'#ffea12':'none'} strokeDasharray={7*pixel+' '+7*pixel} strokeWidth={2*pixel}/></g>;
      })}
      {editing&&<>
        <text x={(path[0].x+path[1].x)/2} y={(path[0].y+path[1].y)/2-width/2-7*pixel} textAnchor="middle" fontSize={12*pixel}
          fill="#d4f6ff" stroke="#122237" strokeWidth={4*pixel} paintOrder="stroke">{t.name} · {count} cables · {(trayLength(path)/100).toFixed(2)} m</text>
        {path.slice(1,-1).map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={4*pixel} stroke="white" fill="#15769f" strokeWidth={pixel}/>)}
        {path.slice(1).map((b,i)=>{
          const a=path[i];
          return <line key={i} data-tray-grip={i} aria-label={t.name+' section '+(i+1)} pointerEvents="stroke"
            x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={i===selected?'#63edff':'transparent'} strokeOpacity={.28}
            strokeWidth={Math.max(15*pixel,width)} cursor={path.length===2?'move':a.x===b.x?'ew-resize':'ns-resize'}
            onPointerDown={e=>begin(e,original,i)} onDoubleClick={e=>split(e,original,i)}/>;
        })}
      </>}
    </g>;
  })}</g>;
}
