import {forwardRef,useImperativeHandle,useState} from 'react';
import {Vector3,type Camera} from 'three';
import {inside,type Scene} from '../../../../api/src/drawings/solar';
import {FrameDimensions} from '../layout/FrameSpacing';
import type {FramePreview,Grip} from '../layout/frameDrag';
import type {Drawing,Point} from '../model';
import {projectPoint} from './cableDrag';

// The drawing measures horizontal clearances. Lift the endpoints onto the
// supporting deck only for projection, independent of module tilt or height.
export function deckPoint(point:Point,faces:Scene['solids']){
  const p=new Vector3(point.x/100,-point.y/100,0);
  for(const face of faces){
    if(face.kind!=='Roof face'||!inside(p,face.top))continue;
    const n=face.normal,o=face.top[0];
    p.z=Math.max(p.z,o.z-((p.x-o.x)*n.x+(p.y-o.y)*n.y)/n.z);
  }
  return p;
}
type Snapshot={d:Drawing;camera:Camera;bounds:DOMRect;preview?:FramePreview};
type Props={selected:string[];model:Scene;readOnly:boolean;hidden:boolean;change:(d:Drawing)=>boolean;
  start:(event:PointerEvent,grip:Grip)=>void};
export type DimensionDisplay={show:(view:Snapshot)=>void};

// Keep pointer/OrbitControls updates local to the SVG. Repainting labels
// must not rebuild the scene or run the solar calculation on every move.
export const SiteDimensions=forwardRef<DimensionDisplay,Props>(function SiteDimensions(props,ref){
  const [view,show]=useState<Snapshot>();
  useImperativeHandle(ref,()=>({show}),[]);
  if(!view||props.hidden||!view.d.structures?.length)return null;
  const {d,camera,bounds,preview}=view;
  const faces=props.model.solids.filter(s=>s.kind==='Roof face');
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
