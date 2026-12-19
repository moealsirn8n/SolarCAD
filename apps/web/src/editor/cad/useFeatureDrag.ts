import {useEffect,useRef,type PointerEvent,type RefObject} from 'react';
import type {Point} from '../model';
import type {PlanItem,PlanTrace} from './planDetection';
import {dragFeature,type FeaturePreview,type Grip} from './featureDrag';

type Pointer=PointerEvent<SVGSVGElement>;
type Session={
  id:number;index:number;original:PlanItem;start:Point;pixel:number;grip:Grip;
  frame?:number;last?:FeaturePreview;delta?:Point;
};
export type FeatureActions={
  previewFeature:(value?:FeaturePreview)=>void;
  finishFeature:(index:number,item:PlanItem)=>void;
  editCorners:boolean;
  preview?:FeaturePreview;
};

export function useFeatureDrag(svg:RefObject<SVGSVGElement>,draft:PlanTrace,page:HTMLCanvasElement,scale:number,
  {previewFeature,finishFeature}:FeatureActions){
  const grab=useRef<Session>();
  useEffect(()=>{
    function cancel(){
      const g=grab.current;
      if(!g)return;
      grab.current=undefined;
      if(g.frame!=null)cancelAnimationFrame(g.frame);
      if(svg.current?.hasPointerCapture(g.id))svg.current.releasePointerCapture(g.id);
      previewFeature();
    }
    function key(e:KeyboardEvent){
      if(!grab.current)return;
      if(e.key==='Escape'){
        e.stopPropagation();e.preventDefault();cancel();
      }
    }
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancel);
      cancel();
    };
  },[svg,previewFeature]);

  function begin(e:Pointer,index:number,grip:Grip,pixel:number){
    grab.current={id:e.pointerId,index,grip,original:draft.items[index],pixel,start:{x:e.clientX,y:e.clientY}};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:Pointer,end=false){
    const g=grab.current;
    if(!g)return false;
    if(g.id!==e.pointerId)return true;
    const dx=e.clientX-g.start.x,dy=e.clientY-g.start.y;
    const moved=Math.hypot(dx,dy)>3;
    // Pointer down can also commit a pending numeric edit on blur.
    if(!g.delta)g.original=draft.items[g.index]??g.original;
    g.delta=moved?{x:dx*g.pixel,y:dy*g.pixel}:{x:0,y:0};
    const read=()=>dragFeature(g.original,g.grip,g.delta!,scale,page,draft.roof);
    if(end){
      if(g.frame!=null)cancelAnimationFrame(g.frame);
      grab.current=undefined;
      previewFeature();
      // The release position can be newer than the last animation frame.
      if(moved){
        const result=read();
        if(!result.error&&result.item!==g.original)finishFeature(g.index,result.item);
      }
    }else if((moved||g.last)&&g.frame==null){
      g.frame=requestAnimationFrame(()=>{
        g.frame=undefined;
        if(grab.current!==g)return;
        g.last=read();
        previewFeature(g.last);
      });
    }
    return true;
  }
  function lost(id:number){
    const g=grab.current;
    if(!g||g.id!==id)return;
    if(g.frame!=null)cancelAnimationFrame(g.frame);
    grab.current=undefined;
    previewFeature();
  }
  return {grab,begin,move,lost};
}
