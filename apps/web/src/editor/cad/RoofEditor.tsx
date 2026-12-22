import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import type {Drawing} from '../model';
import {dragRoof,roofBox,sizeRoof,type Axis,type Handle} from './roofGeometry';
import {useFrame} from './useFrame';
import './roof-editor.css';
import {turn} from '../../../../api/src/drawings/rotation';

type Props={dragAngle?:number;d:Drawing;viewAngle?:number;editable:boolean;handles:boolean;dimensions:boolean;pixel:number;step:number;
  commit:(d:Drawing)=>boolean;message:(s:string)=>void;fit:(d:Drawing)=>void};
import {straightDelta,type DragLine} from './straightDrag';
type Grip=Handle&DragLine&{id:number;start:DOMPoint;matrix:DOMMatrix;base:Drawing;target:SVGGElement};
const millimetres=(cm:number)=>Number((cm*10).toFixed(2));

function ExactDimension({axis,d,commit,close,fit}:Pick<Props,'d'|'commit'|'fit'>&{axis:Axis;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const node=ref.current!;
    node.showModal();
    node.querySelector('input')?.select();
    return ()=>node.close();
  },[]);
  return createPortal(<dialog ref={ref} className="roof-exact" onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()} onCancel={close} aria-label={'Edit roof '+axis}>
    <form onSubmit={e=>{
      e.preventDefault();
      try{
        const value=Number(new FormData(e.currentTarget).get('size'))/10;
        const roof=sizeRoof(d.roof,axis,value);
        if(millimetres(roofBox(d.roof)[axis])!==millimetres(value)){
          if(!commit({...d,roof})){setError('Cannot apply this change. Check the drawing lock.');return;}
          fit({...d,roof});
        }
        close();
      }catch(err){setError((err as Error).message);}
    }}>
      <label>Roof {axis} (mm)<input name="size" type="number" step="any" min=".01"
        defaultValue={millimetres(roofBox(d.roof)[axis])} required/></label>
      <small>Fitted walls follow the roof edges. Panels stay in place.</small>
      {error&&<div role="alert">{error}</div>}
      <div><button type="button" onClick={close}>Cancel</button><button type="submit">Apply</button></div>
    </form>
  </dialog>,document.body);
}

export function RoofEditor({d,viewAngle=0,dragAngle=viewAngle,editable,handles,dimensions,pixel,step,commit,message,fit}:Props){
  const [axis,edit]=useState<Axis>();
  const [preview,show]=useState<Drawing['roof']>();
  const [invalid,warn]=useState('');
  const drag=useRef<Grip>();
  const frame=useFrame();
  function cancel(){
    frame.clear();
    const g=drag.current;
    drag.current=undefined;
    if(g?.target.hasPointerCapture(g.id))g.target.releasePointerCapture(g.id);
    show(undefined);warn('');
  }
  useEffect(()=>{
    const stop=(e:KeyboardEvent)=>{if(e.key==='Escape'&&drag.current){e.stopPropagation();cancel();}};
    window.addEventListener('keydown',stop,true);
    window.addEventListener('blur',cancel);
    return ()=>{window.removeEventListener('keydown',stop,true);window.removeEventListener('blur',cancel);};
  },[]);
  useEffect(()=>{cancel();edit(undefined);},[d,handles,editable]);
  const box=roofBox(preview??d.roof),{points,rectangle}=box;
  // Dimension the visible extents in view axes. Resizing in the true drawing
  // axes remains a separate command, so a camera roll never scales the roof.
  const {left,top,width,height}=viewAngle?roofBox({...d.roof,
    boundary:points.map(p=>turn(p,{x:0,y:0},viewAngle))}):box;
  function down(e:PointerEvent<SVGElement>,index:number,edge:boolean){
    if(e.button!==0||!e.isPrimary||drag.current)return;
    e.preventDefault();e.stopPropagation();
    const target=e.currentTarget.closest<SVGGElement>('[data-roof-handles]')!;
    const matrix=target.getScreenCTM()!.inverse();
    target.ownerSVGElement?.focus({preventScroll:true});
    target.setPointerCapture(e.pointerId);
    drag.current={target,matrix,base:d,id:e.pointerId,index,edge,start:new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix)};
  }
  function move(e:PointerEvent<SVGGElement>,finish=false){
    const g=drag.current;
    if(!g||g.id!==e.pointerId||g.base!==d)return;
    e.stopPropagation();
    const at=new DOMPoint(e.clientX,e.clientY).matrixTransform(g.matrix);
    const snap=(n:number)=>e.altKey||!step?Math.round(n*10)/10:Math.round(n/step)*step;
    const delta=straightDelta(g,{x:at.x-g.start.x,y:at.y-g.start.y},e.ctrlKey&&!g.edge,snap,dragAngle,2*pixel);
    try{
      const roof=dragRoof(d.roof,g,delta);
      if(finish){
        cancel();
        if(delta.x||delta.y){
          const original=roofBox(d.roof).points;
          if(roofBox(roof).points.some((p,i)=>p.x!==original[i].x||p.y!==original[i].y))commit({...d,roof});
        }
      }else frame.paint(()=>{show(roof);warn('');});
    }catch(err){
      const text=(err as Error).message;
      if(finish){cancel();message(text);}
      else frame.paint(()=>warn(text));
    }
  }
  const names=['top','right','bottom','left'],corners=['top left','top right','bottom right','bottom left'];
  const cursor=['ns-resize','ew-resize','ns-resize','ew-resize'];
  const corner=['nwse-resize','nesw-resize','nwse-resize','nesw-resize'];
  function grip(index:number,edge:boolean){
    const a=points[index],b=points[(index+1)%points.length];
    const x=edge?(a.x+b.x)/2:a.x,y=edge?(a.y+b.y)/2:a.y;
    const label=rectangle?(edge?names:corners)[index]:(index+1);
    const title='Resize roof '+label+(edge?' side':' corner');
    const r=(edge?3.5:4.5)*pixel;
    return <g key={index} className="roof-grip" aria-label={title}
      cursor={rectangle?(edge?cursor:corner)[index]:'move'} onPointerDown={e=>down(e,index,edge)}>
      <title>{title} · Alt bypasses snap</title>
      {edge&&<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12*pixel}/>}
      <circle cx={x} cy={y} r={10*pixel} fill="transparent"/>
      <rect x={x-r} y={y-r} width={2*r} height={2*r} rx={edge?r:pixel} stroke="#9cd8ff"
        fill={edge?'#203f59':'#267ab6'} strokeWidth={1.35*pixel}/>
    </g>;
  }
  return <>
    {handles&&<g data-roof-handles="" data-grip="" onPointerMove={move} onPointerUp={e=>move(e,true)}
      onLostPointerCapture={cancel} onPointerCancel={cancel}>
      {preview&&<polygon pointerEvents="none" points={points.map(p=>p.x+','+p.y).join(' ')}
        stroke={invalid?'#ff8073':'#55c3ff'} strokeWidth={2*pixel} fill="#6ec9ff" fillOpacity=".08"/>}
      {points.map((_,i)=>grip(i,true))}
      {points.map((_,i)=>grip(i,false))}
      {invalid&&<text x={box.left+box.width/2} y={box.top+25*pixel} textAnchor="middle" fontSize={13*pixel} fill="#ffab9b">{invalid}</text>}
    </g>}
    {(dimensions||preview)&&(['width','height'] as const).map(k=>{
      const length=k==='width'?width:height,offset=29*pixel;
      const transform=k==='width'?'translate('+left+' '+(top-offset)+')':'translate('+(left-offset)+' '+(top+height)+') rotate(-90)';
      return <g key={k} transform={(viewAngle?'rotate('+(-viewAngle)+') ':'')+transform} className="roof-dimension" pointerEvents={editable?'auto':'none'}>
        <path d={'M0 '+(offset-6*pixel)+'V-8M0 0H'+length+'M'+length+' '+(offset-6*pixel)+'V-8M-7 7L7 -7M'+(length-7)+' 7l14 -14'}
          stroke="#98aebe" strokeWidth={1.2*pixel} fill="none" pointerEvents="none"/>
        <text x={length/2} y={4*pixel} textAnchor="middle" fontSize={13*pixel} fontWeight="500"
          aria-label={'Roof '+k+' dimension'} stroke="#14212f" strokeWidth={6*pixel} paintOrder="stroke"
          fill="#cbe5ff" cursor={editable?'text':'default'} pointerEvents={editable?'all':'none'}
          onPointerDown={e=>{if(e.button===0)e.stopPropagation();}} onDoubleClick={e=>{e.stopPropagation();if(editable)edit(k);}}>
          {millimetres(length)} mm</text>
      </g>;
    })}
    {axis&&<ExactDimension axis={axis} d={d} commit={commit} close={()=>edit(undefined)} fit={fit}/>}
  </>;
}
