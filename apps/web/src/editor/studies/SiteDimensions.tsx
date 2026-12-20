import {forwardRef,useImperativeHandle,useState} from 'react';
import {type Camera,Plane,Raycaster,Vector2,Vector3} from 'three';
import {RotationHandle} from '../layout/RotationHandle';
import {type Scene} from '../../../../api/src/drawings/solar';
import {FrameDimensions} from '../layout/FrameSpacing';
import type {FramePreview,Grip} from '../layout/frameDrag';
import type {Drawing,Point} from '../model';
import {projectPoint} from './cableDrag';
import PassageHandles from './PassageHandles';
import {deckPoint} from './deckPoint';

type Snapshot={d:Drawing;camera:Camera;bounds:DOMRect;preview?:FramePreview};
import {BuildingHandles,Compass} from "../BuildingHandles";
type Props={turning:boolean;previewRotation:(draft?:Drawing)=>void;message:(s:string)=>void;passage:string;previewPassage:(d:Drawing)=>void;selected:string[];model:Scene;readOnly:boolean;hidden:boolean;change:(d:Drawing)=>boolean;
  start:(event:PointerEvent,grip:Grip)=>void};
export type DimensionDisplay={show:(view:Snapshot)=>void};

// Keep pointer/OrbitControls updates local to the SVG. Repainting labels
// must not rebuild the scene or run the solar calculation on every move.
export const SiteDimensions=forwardRef<DimensionDisplay,Props>(function SiteDimensions(props,ref){
  const [view,show]=useState<Snapshot>();
  useImperativeHandle(ref,()=>({show}),[]);
  if(!view)return null;
  const right=view.camera.matrixWorld.elements;
  const compass=<Compass degrees={props.model.north+Math.atan2(right[1],right[0])*180/Math.PI}/>;
  if(props.passage)return <>{compass}<svg className="site-dimensions" aria-label="3D wall openings">
    <PassageHandles d={view.d} view={view} active={props.passage} change={props.change} preview={props.previewPassage}/>
  </svg></>;
  if(props.hidden)return compass;
  const {d,camera,bounds,preview}=view;
  const faces=props.model.solids;
  const project=(p:Point)=>{
    const screen=projectPoint(deckPoint(p,faces),camera,bounds);
    if(Math.abs(screen.z)<=1)return screen;
  };
  const projection=(z:number)=>{
    const plane=new Plane(new Vector3(0,0,1),-z),ray=new Raycaster();
    return {
      project:(p:Point)=>projectPoint(new Vector3(p.x/100,-p.y/100,z),camera,bounds),
      unproject:(p:Point)=>{
        ray.setFromCamera(new Vector2(2*p.x/bounds.width-1,1-2*p.y/bounds.height),camera);
        if(Math.abs(ray.ray.direction.z)<.12)return;
        const q=ray.ray.intersectPlane(plane,new Vector3());
        if(q)return {x:q.x*100,y:-q.y*100};
      }
    };
  };
  if(props.turning&&!props.readOnly)return <>{compass}<svg className="site-dimensions">
    <BuildingHandles d={d} pixel={1} change={props.change} message={props.message}
      projection={b=>projection(faces.find(f=>f.id===b.id)?.top[0]?.z??0)}/>
  </svg></>;
  if(!d.structures?.length)return compass;
  return <>{compass}<svg className="site-dimensions" aria-label="Structure clearances in plan">
    <FrameDimensions d={d} selected={props.selected} pixel={1} preview={preview} project={project}
      disabled={props.readOnly||!!preview} change={props.change}
      grab={(e,grip)=>{
        if(!e.isPrimary||e.ctrlKey||e.metaKey||e.shiftKey)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        props.start(e.nativeEvent,grip);
      }}/>
    {!props.readOnly&&!preview&&<RotationHandle d={d} selected={props.selected} pixel={1} change={props.change}
      preview={props.previewRotation} message={props.message} projection={s=>{
        const panels=props.model.panels.filter(p=>p.mount===s.id);
        const z=panels.length?panels.reduce((sum,p)=>sum+p.center.z,0)/panels.length:deckPoint(s,faces).z;
        return projection(z);
      }}/>}
  </svg></>;
});
