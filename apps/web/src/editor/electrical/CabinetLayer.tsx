import {straightDelta,type DragLine,screenAngle} from '../cad/straightDrag';
import {planMatrix} from '../cad/planView';
import {cableInk,cableSpec} from './cableSpecs';
import {useEffect,useRef,type PointerEvent} from 'react';
import {cabinets,cabinetPort,type CabinetRun} from '../../../../api/src/drawings/plan-geometry';
import type {Drawing,Point} from '../model';
import {list,put,reroute,routes,splitRun,type Cabinets} from './cabinets';

type Drag=DragLine&{id:number;start:Point;move:(delta:Point)=>Drawing};
type Props={trace?:Set<string>;hidden?:Set<string>;c:Cabinets;scene:Drawing;preview:(d?:Drawing)=>void;pixel:number;step:number;enabled:boolean;wiring:boolean};
function locate(e:{clientX:number;clientY:number;currentTarget:SVGElement}){
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(planMatrix(e.currentTarget.ownerSVGElement!).inverse());
  return {x:p.x,y:p.y};
}
export function CabinetLayer({trace,hidden,c,scene,preview,pixel,step,enabled,wiring}:Props){
  const drag=useRef<Drag>();
  function cancel(){drag.current=undefined;preview();}
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&drag.current){e.stopImmediatePropagation();e.preventDefault();cancel();}
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[]);
  function begin(e:PointerEvent<SVGElement>,id:string,move:(delta:Point)=>Drawing){
    if(e.button!==0||drag.current)return;
    e.stopPropagation();e.preventDefault();
    if(c.id!==id||!c.active)c.pick(id);
    if(c.disabled)return;
    drag.current={id:e.pointerId,start:locate(e),move};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e:PointerEvent<SVGGElement>,end=false){
    const g=drag.current;
    if(!g||g.id!==e.pointerId)return;
    e.stopPropagation();
    const p=locate(e),unit=e.altKey?0:step;
    const round=(n:number)=>unit?Math.round(n/unit)*unit:n;
    const delta=straightDelta(g,{x:p.x-g.start.x,y:p.y-g.start.y},e.ctrlKey,round,screenAngle(planMatrix(e.currentTarget.ownerSVGElement!)),2*pixel);
    const moved=Math.hypot(delta.x,delta.y)>pixel*2;
    const next=moved?g.move(delta):undefined;
    if(end){cancel();if(next)c.apply(next);}
    else preview(next);
  }
  function draw(r:CabinetRun){
    const key='feed/'+r.feed;
    const split=!r.ac&&(cableSpec(scene,key+'/positive')?.color||cableSpec(scene,key+'/negative')?.color);
    const color=r.earth?'#21d887':r.ac?'#bd99ff':split?cableInk(scene,key+'/positive','#ef4444'):'#44dbc7';
    const traced=trace?.has(r.cabinet)&&trace.has(r.inverter);
    const active=r.cabinet===c.id;
    const path=r.points.map(p=>p.x+','+p.y).join(' ');
    return <g key={r.feed} aria-label={r.label} data-cabinet-run={r.feed}>
      <title>{r.label} · {r.metres.toFixed(2)} m in plan</title>
      <polyline points={path} fill="none" stroke="#111e2a" strokeWidth={6*pixel} strokeLinejoin="round"/>
      <polyline points={path} fill="none" stroke={traced?'#ffca66':color} strokeDasharray={r.spec?.containment==='Underground sleeve'?'10 5':undefined} strokeWidth={(active?3:2)*pixel} strokeLinejoin="round"/>
      {split&&<polyline points={path} fill="none" stroke={cableInk(scene,key+'/negative','#101113')} strokeDasharray="7 7" strokeWidth={(active?3:2)*pixel}/>}
      {r.points.slice(1).map((b,i)=>{
        const a=r.points[i];
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12*pixel}
          cursor="pointer" onPointerDown={e=>{if(e.button===0){e.stopPropagation();if(c.id!==r.cabinet)c.pick(r.cabinet);}}}
          onDoubleClick={e=>{e.stopPropagation();c.route(r.feed,splitRun(r.points,i,locate(e)));}}/>;
      })}
      {active&&!c.disabled&&r.points.slice(1,-1).map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={5*pixel} fill="#142337"
        stroke={color} strokeWidth={2*pixel} cursor="move" aria-label={'Cable bend '+(i+1)}
        onPointerDown={e=>begin(e,r.cabinet,by=>reroute(c.d,r.feed,r.points.slice(1,-1).map((v,k)=>k===i?
          {x:v.x+by.x,y:v.y+by.y}:v)))}
        onDoubleClick={e=>{e.stopPropagation();c.route(r.feed,r.points.slice(1,-1).filter((_,k)=>k!==i));}}/>)}
    </g>;
  }
  return <g onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)} onPointerCancel={cancel}
    onLostPointerCapture={()=>{if(drag.current)cancel();}} pointerEvents={enabled?'auto':'none'}>
    {wiring&&routes(scene,c.compact).map(draw)}
    {cabinets(scene).filter(b=>!hidden?.has(b.id)).map(b=>{
      const item=list(c.d).find(v=>v.id===b.id)!;
      const color=b.ac?'#c7acff':'#5ce6ce';
      const board=scene.engineering?.boards?.find(t=>t.id===b.id);
      if(b.anchor&&board?.mount){
        const a=b.anchor;
        return <g key={b.id} aria-label={b.name} data-cabinet={b.id} transform={'translate('+a.x+' '+a.y+')'} cursor="pointer"
          onPointerDown={e=>{e.stopPropagation();c.pick(b.id);}}>
          <title>{b.name} · {board.mount.top} cm above ground</title>
          <g transform={'rotate('+(-a.angle*180/Math.PI)+')'}>
            <rect x={-b.w/2} y={-b.h/2} width={b.w} height={b.h} fill="#38315c" stroke={c.id===b.id||trace?.has(b.id)?'#ffca66':color} strokeWidth={2*pixel}/>
            <path d={'M'+(-b.w/2)+' '+b.h/2+'h'+b.w} stroke="#5ce6ce" strokeWidth={3*pixel}/>
          </g>
          <text y={-Math.hypot(b.h,b.w)/2-3*pixel} textAnchor="middle" fill="#f3faff" stroke="#112333" strokeWidth={3*pixel} paintOrder="stroke" fontSize={12*pixel}>{b.name}</text>
        </g>;
      }
      const used=board?.upstream?[1]:b.ac?scene.engineering?.boards?.find(v=>v.id===b.id)?.inlets.map(a=>a.way)??[]:
        scene.strings.filter(s=>s.combiner?.id===b.id).map(s=>s.combiner!.input);
      return <g key={b.id} aria-label={b.name} data-cabinet={b.id} transform={'translate('+b.x+' '+b.y+')'}
        cursor={c.disabled?'pointer':'move'} onPointerDown={e=>begin(e,b.id,by=>put(c.d,{...item,position:{x:b.x+by.x,y:b.y+by.y}}))}>
        <title>{b.name} · {b.ac?'AC distribution board':'DC combiner box'} · {used.length} of {b.ways}</title>
        <rect width={b.w} height={b.h} rx="9" fill="#142537" stroke={c.id===b.id||trace?.has(b.id)?'#ffca66':color} strokeWidth="2.8"/>
        <rect width={b.w-14} x="7" y="6" height="30" rx="4" fill={b.ac?'#3b3356':'#18403e'}/>
        <text textLength={b.name.length>12?b.w-28:undefined} lengthAdjust="spacingAndGlyphs" x="14" y="27" fill="#f3faff" fontSize="17" fontWeight="700">{b.name}</text>
        <text x="19" y="57" fill={color} fontSize="14">{b.ac?board?.role??'AC BOARD':'DC COMBINER'}</text>
        <text x="19" y="78" fill="#d0e1f4" fontSize="14">{used.length} / {b.ways} {b.ac?'ways':'inputs'}</text>
        {Array.from({length:b.ways},(_,i)=>{
          const y=cabinetPort({x:0,y:0},b.ways,i+1).y;
          const inv=b.ac&&scene.inverters.find(v=>v.id===scene.engineering?.boards?.find(board=>board.id===b.id)?.inlets.find(a=>a.way===i+1)?.inverter);
          const x=inv&&inv.x+50>b.x+b.w/2?b.w:0;
          return <g key={i}><circle cx={x} cy={y} r="4.5" fill={used.includes(i+1)?color:'#648099'}/>
            {b.h>130&&<rect x="19" y={90+i*(b.h-100)/b.ways} width="110" height="5" rx="2" fill={used.includes(i+1)?color:'#30475d'}/>}</g>;
        })}
      </g>;
    })}
  </g>;
}
