import {forwardRef,useImperativeHandle,useState} from 'react';
import {type Camera,Plane,Raycaster,Vector2,Vector3} from 'three';
import {RotationHandle} from '../layout/RotationHandle';
import type {MountMeasure} from '../electrical/cabinets';
import {endGaps,faceDirection} from '../installation/endGaps';
import {wallEdges,type Scene} from '../../../../api/src/drawings/solar';
import {FrameDimensions} from '../layout/FrameSpacing';
import type {FramePreview,Grip} from '../layout/frameDrag';
import type {Drawing,Point} from '../model';
import {projectPoint} from './cableDrag';
import PassageHandles from './PassageHandles';
import {deckPoint} from './deckPoint';
import {RoofWallPreview,type RoofDraft} from './RoofWalls';
import {badge,WallDimensions,type WallDraft} from './VillaWall';

type Snapshot={d:Drawing;sliding?:Drawing;camera:Camera;bounds:DOMRect;preview?:FramePreview};
import {BuildingHandles,Compass} from "../BuildingHandles";
function BoardGaps({view,model,measure}:{view:Snapshot;model:Scene;measure:MountMeasure}){
  const m=view.sliding?.engineering?.boards?.find(b=>b.id===measure.id)?.mount??measure;
  const wall=model.solids.find(s=>s.id===m.wallId);
  const face=wall&&wallEdges(wall)[m.edge];
  if(!face)return null;
  const {a,b,length}=face;
  const gaps=endGaps(face,m.width,m.along);
  const z=model.solids[0].base+(m.top-m.height/2)/100;
  const project=(t:number)=>projectPoint(new Vector3(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,z),view.camera,view.bounds);
  const l=project(0),r=project(1);
  if(Math.abs(l.z)>1||Math.abs(r.z)>1||Math.hypot(l.x-r.x,l.y-r.y)<50)return null;
  return <svg className="site-dimensions" aria-label="DB wall end gaps">
    {(['left','right'] as const).map((side,i)=>{
      const sign=(i?-1:1)*faceDirection(face);
      const start=sign>0?l:r,edge=project((m.along-sign*m.width/2)/(100*length));
      const label=(i?'Right':'Left')+' · '+ +(gaps[side]/100).toFixed(4)+' m';
      const width=Math.max(92,label.length*7+12);
      const short=Math.hypot(start.x-edge.x,start.y-edge.y)<width+12;
      const x=short?edge.x+(sign*(r.x-l.x)>0?-1:1)*(width/2+20):(start.x+edge.x)/2;
      const mid={x:Math.min(view.bounds.width-width/2-6,Math.max(width/2+6,x)),y:(start.y+edge.y)/2-18,z:start.z};
      const path='M'+start.x+' '+start.y+' L'+edge.x+' '+edge.y;
      return <g key={side}>
        <path d={path} stroke="#102634" strokeWidth="4"/>
        <path d={path} stroke="#ffcf62" strokeWidth="2"/>
        {[start,edge].map((p,j)=><circle key={j} cx={p.x} cy={p.y} r="3" fill="#ffcf62" stroke="#102634"/>)}
        {badge(mid,label,width,measure.edit?()=>measure.edit?.(side):undefined)}
      </g>;
    })}
  </svg>;
}
type Props={measure?:MountMeasure;turning:boolean;previewRotation:(draft?:Drawing)=>void;message:(s:string)=>void;passage:string;previewPassage:(d:Drawing)=>void;selected:string[];model:Scene;readOnly:boolean;hidden:boolean;change:(d:Drawing)=>boolean;
  wallDraft?:WallDraft;roofDraft?:RoofDraft;editGap:(edge:number,face:number)=>void;start:(event:PointerEvent,grip:Grip)=>void};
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
  const projectWall=(p:Point,z:number)=>projectPoint(new Vector3(p.x/100,-p.y/100,z),camera,bounds);
  if(props.roofDraft)return <>{compass}<RoofWallPreview draft={props.roofDraft} project={projectWall}/></>;
  const wall=props.wallDraft?.wall??d.roof.regions?.find(r=>r.kind==='Parapet'&&r.id===props.selected[0]);
  if(props.wallDraft||wall){
    const base=faces.find(f=>f.id===wall?.id)?.base??faces[0].base;
    return <>{compass}<WallDimensions d={d} wall={wall} draft={props.wallDraft} base={base}
      project={projectWall}
      edit={props.readOnly||props.wallDraft?undefined:props.editGap}/></>;
  }
  if(props.measure)return <>{compass}<BoardGaps view={view} model={props.model} measure={props.measure}/></>;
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
