import {forwardRef,useImperativeHandle,useState} from 'react';
import {type Camera} from 'three';
import {type Scene} from '../../../../api/src/drawings/solar';
import {FrameDimensions} from '../layout/FrameSpacing';
import type {FramePreview,Grip} from '../layout/frameDrag';
import type {Drawing,Point} from '../model';
import {projectPoint} from './cableDrag';
import PassageHandles from './PassageHandles';
import {deckPoint} from './deckPoint';

type Snapshot={d:Drawing;camera:Camera;bounds:DOMRect;preview?:FramePreview};
type Props={passage:string;previewPassage:(d:Drawing)=>void;selected:string[];model:Scene;readOnly:boolean;hidden:boolean;change:(d:Drawing)=>boolean;
  start:(event:PointerEvent,grip:Grip)=>void};
export type DimensionDisplay={show:(view:Snapshot)=>void};

// Keep pointer/OrbitControls updates local to the SVG. Repainting labels
// must not rebuild the scene or run the solar calculation on every move.
export const SiteDimensions=forwardRef<DimensionDisplay,Props>(function SiteDimensions(props,ref){
  const [view,show]=useState<Snapshot>();
  useImperativeHandle(ref,()=>({show}),[]);
  if(view&&props.passage)return <svg className="site-dimensions" aria-label="3D wall openings">
    <PassageHandles d={view.d} view={view} active={props.passage} change={props.change} preview={props.previewPassage}/>
  </svg>;
  if(!view||props.hidden||!view.d.structures?.length)return null;
  const {d,camera,bounds,preview}=view;
  const faces=props.model.solids;
  const project=(p:Point)=>{
    const screen=projectPoint(deckPoint(p,faces),camera,bounds);
    if(Math.abs(screen.z)<=1)return screen;
  };
  return <svg className="site-dimensions" aria-label="Structure clearances in plan">
    <FrameDimensions d={d} selected={props.selected} pixel={1} preview={preview} project={project}
      disabled={props.readOnly||!!preview} change={props.change}
      grab={(e,grip)=>{
        if(!e.isPrimary||e.ctrlKey||e.metaKey||e.shiftKey)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        props.start(e.nativeEvent,grip);
      }}/>
  </svg>;
});
