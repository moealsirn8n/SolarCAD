import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {distance,metres} from './planCalibration';
import {DesignOverlay} from './import/CadReview';
import type {Point,Drawing} from '../model';
import type {PlanTrace} from './planDetection';
import {featureSize} from './featureMeasurements';
import {PlanFeatureLabels,type FeatureOverlay} from './PlanFeatureLabels';
import {FeatureGrips,featureHandles} from './FeatureGrips';
import type {Grip} from './featureDrag';
import {useFeatureDrag,type FeatureActions} from './useFeatureDrag';
import {RoofSideLabels} from './RoofSideLabels';
import {itemName} from './planObjects';

type Props={
  page:HTMLCanvasElement;
  cropping?:boolean;
  enhance?:boolean;
  align?:Drawing;
  points:Point[];
  change:(points:Point[],moving?:boolean)=>void;
  scale:number;
  tracing:boolean;
  review:boolean;
  edge:number;
  feature?:FeatureOverlay;
  actions:FeatureActions;
  onSide?:(index:number)=>void;
  checking:boolean;
  close:()=>void;
  draft:PlanTrace;
  active:number;
  select:(index:number)=>void;
  closed:boolean;
  corner:number;
  mark:(index:number)=>void;
  pick?:(p:Point)=>void;
  start?:Point;
  focus?:Point[];
  beginEdit:()=>void;
};
type Grab={id:number;start:Point;mode:'click'|'pan'|'vertex';index:number;view:View;units:number};
type View={x:number;y:number;zoom:number};
const fit={x:0,y:0,zoom:1};

export function PlanViewport({page,align,points,change,scale,tracing,close,review,checking,edge,onSide,feature,actions,draft,active,select,
  closed,corner,mark,pick,start,focus,beginEdit,cropping,enhance}:Props){
  const svg=useRef<SVGSVGElement>(null),paper=useRef<HTMLDivElement>(null);
  const [view,setView]=useState(fit),[base,setBase]=useState(1);
  const [size,resize]=useState({width:0,height:0});
  const [cursor,hover]=useState<Point>();
  const drag=useRef<Grab>();
  const gesture=useFeatureDrag(svg,draft,page,scale,actions);
  const {preview,editCorners}=actions;
  const {width,height}=page;
  const pixel=base/view.zoom;
  const handles=feature&&!editCorners&&draft.items[active]?featureHandles(draft.items[active],pixel):[];
  useEffect(()=>{
    const container=paper.current!,node=svg.current!;
    container.replaceChildren(page);
    const observer=new ResizeObserver(()=>{
      resize({width:node.clientWidth,height:node.clientHeight});
      setBase(Math.max(width/node.clientWidth,height/node.clientHeight)||1);
    });
    observer.observe(node);
    return ()=>{observer.disconnect();container.replaceChildren();};
  },[page,width,height]);
  useEffect(()=>{
    if(!focus?.length){setView(fit);return;}
    const xs=focus.map(p=>p.x),ys=focus.map(p=>p.y);
    const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys);
    const zoom=Math.min(64,Math.max(1,Math.min(width/(r-l),height/(b-t))*.75));
    setView({x:(r+l-width/zoom)/2,y:(t+b-height/zoom)/2,zoom});
  },[focus,width,height]);
  function zoom(by:number,at?:Point){
    setView(old=>{
      const next=Math.min(64,Math.max(1,old.zoom*by));
      const p=at??{x:old.x+width/old.zoom/2,y:old.y+height/old.zoom/2};
      const ratio=old.zoom/next;
      return next===1?fit:{x:p.x+(old.x-p.x)*ratio,y:p.y+(old.y-p.y)*ratio,zoom:next};
    });
  }
  function position(e:{clientX:number;clientY:number}){
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
  }
  useEffect(()=>{
    const node=svg.current!;
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      if(!drag.current&&!gesture.grab.current)zoom(e.deltaY<0?1.25:.8,position(e));
    };
    node.addEventListener('wheel',wheel,{passive:false});
    return ()=>node.removeEventListener('wheel',wheel);
  },[width,height]);
  function snap(e:PointerEvent,index:number){
    const p=position(e);
    const last=points[index-1]??(closed?points.at(-1):undefined),next=points[(index+1)%points.length];
    if(pick)return p;
    if(checking&&!e.altKey){
      const shared=points.slice(0,2).find(corner=>distance(p,corner)<6*pixel);
      if(shared)return shared;
    }
    if(tracing&&!e.altKey){
      for(const axis of ['x','y'] as const){
        const other=index===points.length?points[0]:next;
        const perpendicular=axis==='x'?'y':'x';
        for(const candidate of [last,other]){
          if(candidate&&Math.abs(p[axis]-candidate[axis])<7*pixel&&Math.abs(p[perpendicular]-candidate[perpendicular])>2*pixel){
            p[axis]=candidate[axis];break;
          }
        }
      }
    }
    return {x:p.x,y:p.y};
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(drag.current||gesture.grab.current||e.button>1)return;
    e.preventDefault();
    const focused=document.activeElement;
    if(focused instanceof HTMLInputElement&&focused.closest('.rp-feature-editor'))focused.blur();
    const at=position(e);
    let index=-1,nearest=9*pixel;
    points.forEach((p,i)=>{
      const gap=distance(at,p);
      if((!checking||i>=2)&&gap<nearest){index=i;nearest=gap;}
    });
    const hit=index>=0&&!review&&(!pick||align)&&(!feature||editCorners);
    if(e.button===0&&tracing&&closed&&!pick&&!hit){
      const target=e.target as SVGElement;
      const grip=target.closest('[data-grip]')?.getAttribute('data-grip') as Grip|null;
      const id=grip?active:Number(target.closest('[data-item]')?.getAttribute('data-item')??-1);
      if(id>=0&&draft.items[id]&&(!editCorners||id!==active)){
        if(id!==active)select(id);
        gesture.begin(e,id,grip??'move',pixel);
        return;
      }
    }
    const mode=e.button===1?'pan':hit?'vertex':'click';
    if(mode==='vertex'&&tracing){mark(index);beginEdit();}
    drag.current={id:e.pointerId,mode,index,view,units:pixel,start:{x:e.clientX,y:e.clientY}};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<SVGSVGElement>,end=false){
    if(gesture.move(e,end))return;
    const g=drag.current;
    if(!g){if(tracing&&!review&&!end&&(!closed||start))hover(snap(e,points.length));return;}
    if(e.pointerId!==g.id)return;
    const dx=e.clientX-g.start.x,dy=e.clientY-g.start.y;
    const moved=Math.hypot(dx,dy)>3;
    if(g.mode==='click'&&moved)g.mode='pan';
    if(g.mode==='pan'){
      setView({...g.view,x:g.view.x-dx*g.units,y:g.view.y-dy*g.units});
    }else{
      const editing=g.mode==='vertex';
      const p=snap(e,editing?g.index:points.length);
      if(p.x>=0&&p.y>=0&&p.x<=width&&p.y<=height){
        if(editing){
          if(moved)change(points.map((old,i)=>i===g.index?p:old),true);
          else if(end&&tracing&&!closed&&g.index===0&&points.length>=3)close();
        }else if(end){
          if(pick&&!review)pick({x:p.x,y:p.y});
          else if(tracing&&closed){
            const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-item]');
            if(hit)select(Number(hit.getAttribute('data-item')));
          }else if(!review&&points.length<(tracing?60:checking?4:2))change([...points,p]);
        }
      }
    }
    if(end){drag.current=undefined;hover(undefined);}
  }
  function label(p:Point,text:string,color:string,key:string){
    return <text key={key} x={p.x} y={p.y-13*pixel} fontSize={12*pixel} textAnchor="middle" fontWeight={700}
      fill={color} stroke="white" paintOrder="stroke" strokeWidth={4*pixel}>{text}</text>;
  }
  const pairs=tracing?points:points.filter((_,i)=>i%2===0);
  return <section className="rp-viewport">
    <svg ref={svg} className={preview?'rp-dragging':undefined} aria-label="Plan drawing" viewBox={[view.x,view.y,width/view.zoom,height/view.zoom].join(' ')}
      onPointerDown={down} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
      onPointerLeave={()=>hover(undefined)} onPointerCancel={e=>{gesture.lost(e.pointerId);drag.current=undefined;}}
      onLostPointerCapture={e=>{gesture.lost(e.pointerId);if(drag.current?.id===e.pointerId)drag.current=undefined;}}>
      <foreignObject width={width} height={height} pointerEvents="none"><div ref={paper} style={{filter:enhance?'invert(1) brightness(2.4) invert(1)':undefined}}/></foreignObject>
      {cropping&&points.length===2&&<rect x={Math.min(points[0].x,points[1].x)} y={Math.min(points[0].y,points[1].y)}
        width={Math.abs(points[0].x-points[1].x)} height={Math.abs(points[0].y-points[1].y)}
        fill="#079e8619" stroke="#007f70" strokeWidth={pixel*2} strokeDasharray={pixel*5} pointerEvents="none"/>}
      {align&&points[0]&&<g transform={'translate('+points[0].x+' '+points[0].y+') scale('+1/scale+')'}><DesignOverlay drawing={align}/></g>}
      {tracing&&<g>
        <polygon data-item="-1" points={draft.roof.map(p=>p.x+','+p.y).join(' ')} fill="#079e8619" stroke="#007f70" strokeWidth={1.8*pixel}/>
        {!pick&&draft.items.map((item,i)=>item.kind==='Parapet'&&<polygon key={'hit'+i} className="rp-object" data-item={i}
          points={item.points.map(p=>p.x+','+p.y).join(' ')} stroke="transparent" strokeWidth={10*pixel} fill="none"/>)}
        {draft.items.map((item,i)=><polygon key={i} data-item={i} aria-label={itemName(item,i)}
          points={item.points.map(p=>p.x+','+p.y).join(' ')} strokeWidth={(i===active?2:1.4)*pixel}
          className={pick?undefined:'rp-object'} fill={item.kind==='Parapet'?'#8354dc70':'#f59e0b55'} stroke={item.kind==='Parapet'?'#6633ae':'#c26800'}>
          <title>{itemName(item,i)} · {featureSize(item,scale)} · {item.height} cm high</title>
        </polygon>)}
      </g>}
      <g pointerEvents="none">
        {!cropping&&pairs.map((a,i)=>{
          const b=tracing?points[(i+1)%points.length]:points[i*2+1];
          if(!b||a===b)return null;
          const selected=!!onSide&&edge===i;
          const color=selected?'#ba4800':tracing?(active>=0?'#1761bc':'#007f70'):i?'#166dd2':'#b55300';
          const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
          return <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={pixel*(selected?4:2.5)}
              strokeDasharray={tracing&&!review&&!closed&&i===points.length-1?4*pixel:undefined}/>
            {!onSide&&!feature&&scale>0&&(!tracing||points.length>2||i===0)&&(!tracing||selected||distance(a,b)>74*pixel)&&label(center,(tracing?(i+1)+' · ':'')+metres(distance(a,b)*scale),color,'length')}
          </g>;
        })}
        {start&&<circle cx={start.x} cy={start.y} r={5*pixel} fill="#de7100"/>}
        {start&&cursor&&<line x1={start.x} y1={start.y} x2={cursor.x} y2={cursor.y} stroke="#de7100" strokeWidth={pixel*2}/>}
        {tracing&&!review&&!closed&&!pick&&cursor&&!!points.length&&<line x1={points.at(-1)!.x} y1={points.at(-1)!.y} x2={cursor.x} y2={cursor.y}
          stroke="#007f70" strokeDasharray={4*pixel} strokeWidth={1.5*pixel}/>}
        {!handles.length&&points.map((p,i)=><g key={i}>
          {tracing&&!review&&corner===i&&<circle cx={p.x} cy={p.y} r={8*pixel} fill="#227df5" stroke="white" strokeWidth={pixel*1.5}/>}
          <circle cx={p.x} cy={p.y} r={pixel*(tracing&&!i&&!closed?6:4.5)} strokeWidth={pixel*1.8} stroke="white" fill={tracing?'#007f70':i<2?'#b55300':'#166dd2'}/>
          {onSide&&(i===edge||i===(edge+1)%points.length)&&label(p,i===edge?'A':'B','#a24a12','end')}
          {!tracing&&label(p,align?'Origin':'ABCD'[i],i<2?'#b55300':'#166dd2','point')}
        </g>)}
      </g>
      {feature&&draft.items[active]&&<PlanFeatureLabels {...size} {...feature} handles={handles} roof={draft.roof} item={draft.items[active]}
        center={{x:view.x+width/view.zoom/2,y:view.y+height/view.zoom/2}} pixel={pixel} scale={scale}/>}
      {!!handles.length&&<FeatureGrips handles={handles} pixel={pixel} dragging={preview?.grip}/>}
      {onSide&&<RoofSideLabels {...size} center={{x:view.x+width/view.zoom/2,y:view.y+height/view.zoom/2}}
        points={points} edge={edge} pixel={pixel} scale={scale} onSelect={onSide}/>}
    </svg>
    {preview&&<div className={'rp-motion'+(preview.error?' invalid':'')}>
      {preview.error?preview.error+' Release to cancel.':(preview.grip==='move'?'Move':'Resize')+' · '+featureSize(preview.item,scale)+' · Release to set · Esc to cancel'}
    </div>}
    <div className="rp-zoom"><button onClick={()=>zoom(.75)} aria-label="Zoom out">−</button>
      <button onClick={()=>setView(fit)}>Fit page</button><button onClick={()=>zoom(1.4)} aria-label="Zoom in">+</button></div>
  </section>;
}
