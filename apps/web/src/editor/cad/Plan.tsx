import {optimizerPaths} from '../electrical/optimizerPaths';
import {straightDelta,type DragLine} from './straightDrag';
import {dragEquipment} from '../installation/drag';
import {CabinetLayer} from '../electrical/CabinetLayer';
import {cabinets,cabinetPaths} from '../../../../api/src/drawings/plan-geometry';
import type {Cabinets} from '../electrical/cabinets';
import {put} from '../electrical/cabinets';
import {PrecisionOverlay,TravelDimensions,type Hit,type Preview} from './precision/PrecisionOverlay';
import {matchSnap,nearby,pathsInBox,segments,shapes} from './precision/geometry';
import type {Precision} from './precision/usePrecision';
import {PlanLayers} from './import/PlanLayers';
import {imageCorners} from './planTransform';
import {roofBox} from './roofGeometry';
import {FrameDimensions} from '../layout/FrameSpacing';
import {frameDrag,type FramePreview,type Grip} from '../layout/frameDrag';
import {RoofEditor} from './RoofEditor';
import {Dimensions,Regions,reference,hidden,outline as roofOutline,measures} from './Site';
import {kinds} from '../../../../api/src/drawings/geometry';
import {StudioIcon} from '../workspace/StudioIcon';
import {wireColor,wireSurface} from '../electrical/wireColors';
import {Glyph} from '../workspace/Glyph';
import {useFrame} from './useFrame';
import type {useArrays} from '../layout/Arrays';
import {terminal} from '../electrical/wiring';
import {crossed} from './sweep';
import {kw} from '../sizing';
import {Inverter} from '../electrical/Inverter';
import {cardBounds} from '../electrical/inverterCard';
import {sockets} from '../electrical/wiring';
import {panelLabels} from '../../../../api/src/drawings/numbering';
import {TrayOverlay} from '../electrical/TrayOverlay';
import {RotationHandle} from '../layout/RotationHandle';
import {world,svgTurn,localRoof,turn} from '../../../../api/src/drawings/rotation';
import {mainOutline} from '../../../../api/src/drawings/geometry';
import {circuitPath} from '../electrical/proposal';
import {Views,type Navigation} from './Views';
import {buildingAngle,nearestLine,objectBox} from './navigation';
import {boundsOf,corners,panelShapes} from './levels';
import {planMatrix,sheetAngle} from './planView';
import { StringPaths,WiringLayer } from '../electrical/WiringLayer';
import type { Wiring } from '../electrical/useWiring';
import type { WireTool } from '../electrical/wiring';
import { frame, mount } from '../layout/structures';
import {size, bounds, boxed, equipment, expand, mergeSelection, units } from './cad';
import { lazy, Suspense, useEffect, useMemo, useImperativeHandle, useRef, type Ref, useState, type PointerEvent } from 'react';
import { placementIssue } from '../../../../api/src/drawings/geometry';
import { colors, dimensions, prepareObjectMove, uid, type Drawing, type Point } from '../model';

import {FeatureOverlay} from './FeatureOverlay';
import {isFeature,type WallSettings} from './features';
import {SiteTextEditor,grabText,TextList,withPreview} from '../SiteTextEditor';
import {BuildingHandles,Compass} from '../BuildingHandles';
export type Tool = 'Move / turn building'|'Add text'|'Wall'|'Box obstacle'|WireTool | typeof kinds[number] | typeof measures[number] | 'Place grid' | 'Fill area' | 'Brush select' | 'Ruler' | 'Draw structure' | 'Box select' | 'Select' | 'Pan' | 'Module' | 'Inverter' | 'Draw roof' | 'Exclusion zone';
type Camera = { x: number; y: number; width: number; height: number };
const PassageHandles=lazy(()=>import('../studies/PassageHandles'));

function fit(d: Drawing,studio=false,angle=0): Camera {
  const points = [...(d.linework??[]).flatMap(l=>l.points),...(d.roof.regions??[]).flatMap(r=>r.points),...mainOutline(d.roof),...(d.roof.exclusions??[]).flat()];
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  function box({x,y}:Point,w:number,h:number,frame?:Parameters<typeof world>[1]){
    for(const p of [{x,y},{x:x+w,y},{x,y:y+h},{x:x+w,y:y+h}])points.push(world(p,frame));
  }
  for(const s of frames.values())box(s,s.w,s.h,s);
  for(const p of d.panels){
    const size=dimensions(p);
    box(p,size.w,size.h,frames.get(p.structureId??'')??{...p,...size});
  }
  const plan=d.roofPlan;
  if(plan&&!plan.hidden){
    if(plan.png)points.push(...imageCorners(plan));
    for(const layer of plan.layers??[])if(!layer.hidden)for(const path of layer.paths)points.push(...path.points);
  }
  for(const v of d.inverters){
    const count=sockets(d,v.id).length;
    const card=studio?cardBounds(v,count):{...v,width:100,height:Math.max(100,32+32*count)};
    box(card,card.width,card.height);
  }
  for(const b of cabinets(d))box(b,b.w,b.h);
  for(const r of cabinetPaths(d))points.push(...r.points);
  const zero={x:0,y:0};
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const point of points){
    const {x,y}=angle?turn(point,zero,angle):point;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const mx=studio?105:75,my=studio?125:75;
  const centre=turn({x:(left+right)/2,y:(top+bottom)/2},zero,-angle);
  const width=right-left+2*mx,height=bottom-top+2*my;
  return {x:centre.x-width/2,y:centre.y-height/2,width,height};
}
import {captureBlock,insertBlock} from './precision/blocks';
export type PlanControls = { views:()=>void;straighten:()=>void;moving:()=>boolean;constrain:(axis:'x'|'y')=>void;finishMove:()=>void; isDragging:()=>boolean; fit:()=>void; locate:()=>void; cancel:()=>void; zoom:(factor:number)=>void };
type Props = { nav:Navigation;levelHidden:Set<string>;viewTurns?:number;setViewTurns:(v?:number)=>void;previewEquipment?:(draft?:import('../installation/geometry').Draft)=>void;shortcutPreview?:Drawing;cabinet:Cabinets;precision:Precision;quick?:React.ReactNode;wallSettings:WallSettings;resizeRoof:boolean;message:(s:string)=>void;compact:boolean;directional:boolean;tracking:boolean;grid:boolean;layers:string[];ortho:boolean;polar:boolean;coords:React.RefObject<HTMLOutputElement>;context:(x:number,y:number,id?:string)=>void;inspect:(id:string)=>void;arrays:ReturnType<typeof useArrays>;weight:number;labels:string;ends:boolean;map:boolean;step:number;display:string;sequence:boolean;edges:boolean;wire:Wiring; controls:Ref<PlanControls>; vertices:Point[]; addPoint:(point:Point)=>void; drawing: Drawing; selected: string[]; select: (ids:string[])=>void; change:(d:Drawing)=>boolean; tool:Tool; snap:boolean; electrical:boolean };
export function Plan({nav,levelHidden,viewTurns,setViewTurns,previewEquipment,shortcutPreview,cabinet,precision,quick,wallSettings,resizeRoof,message,compact:studio,directional,tracking,grid,layers,ortho,polar,coords:readout,context,inspect,arrays,weight,labels,ends,map,step,display,sequence,edges,wire,controls,vertices,addPoint,drawing, selected, select, change, tool, snap, electrical}:Props) {
  const framePaint=useFrame(),pointer=useRef<number>();
  const isolated=[...levelHidden].some(id=>id.startsWith('isolate:'));
  const visible=(name:string)=>!layers.includes(name)&&!(isolated&&['DC wiring','Dimensions','Setbacks'].includes(name));
  const modules=visible('PV modules');
  const pointerGuide=useRef<HTMLDivElement>(null);
  const ref = useRef<SVGSVGElement>(null);
  const planPreview=useRef<SVGGElement>(null);
  const [views,openViews]=useState(false);
  const [alignLine,alignTo]=useState<'line'|'points'>();
  const startLine=useRef<Point>();

  const angle=viewTurns===undefined?0:viewTurns*90-sheetAngle(drawing);
  const dragAngle=useMemo(()=>nav.localAxes?-buildingAngle(drawing,selected):angle,[drawing,selected,nav.localAxes,angle]);
  const [camera, setCamera] = useState(()=>fit(drawing,studio,angle));
  const [offset,setOffset] = useState<Point>({x:0,y:0});
  const [marquee,setMarquee]=useState<{a:Point;b:Point}>();
  const placing=useRef<DragLine&{origin:Point;grab:Point;matrix:DOMMatrix}>();
  const ghost=useRef<SVGGElement>(null);
  const brush=useRef<{last:Point;matrix:DOMMatrix;ids:Set<string>;subtract:boolean}>();
  const [preview,showFrames]=useState<FramePreview>();
  const drag = useRef<DragLine&{ copying?:boolean; frames?:ReturnType<typeof frameDrag>;grip?:Grip;motion?:ReturnType<typeof prepareObjectMove>; box:boolean; add:boolean; toggle:boolean; start:Point; camera:Camera; ids:string[]; pan:boolean; matrix:DOMMatrix }>();
  const point = (x:number,y:number,matrix:DOMMatrix) => new DOMPoint(x,y).matrixTransform(matrix);
  const [measure,setMeasure]=useState<Point[]>([]);
  useEffect(()=>{if(tool!=='Ruler')setMeasure([]);},[tool]);
  useEffect(()=>{
    const node=ref.current!;
    const block=(e:WheelEvent)=>e.preventDefault();
    node.addEventListener('wheel',block,{passive:false});
    return ()=>node.removeEventListener('wheel',block);
  },[]);
  const align = (n:number) => snap ? Math.round(n/step)*step : Math.round(n);
  const gridPoint=(p:Point,free=false)=>{
    const {x,y}=drawing.roof.origin??{x:0,y:0};
    return free?{x:p.x,y:p.y}:{x:x+align(p.x-x),y:y+align(p.y-y)};
  };
  const extent=useMemo(()=>fit(drawing,studio,angle),[drawing,studio,angle]);
  const mapExtent=useMemo(()=>map&&angle?fit(drawing,studio):extent,[map,angle,extent,drawing,studio]);
  const previousAngle=useRef(angle);
  useEffect(()=>{
    if(previousAngle.current!==angle)setCamera(extent);
    previousAngle.current=angle;
  },[angle,extent]);
  const previousPlan=useRef(drawing.roofPlan);
  useEffect(()=>{
    const next=drawing.roofPlan,old=previousPlan.current;
    if(next&&!next.hidden&&(!old||next.png!==old.png||next.source!==old.source))setCamera(extent);
    previousPlan.current=next;
  },[drawing.roofPlan,extent]);
  const previewDrawing=useMemo(()=>arrays.previewRoof?{...drawing,roof:arrays.previewRoof}:drawing,[drawing,arrays.previewRoof]);
  useEffect(()=>{
    if(previewDrawing===drawing)return;
    const proposed=fit(previewDrawing,studio,angle);
    setCamera(c=>proposed.x<c.x||proposed.y<c.y||proposed.x+proposed.width>c.x+c.width||
      proposed.y+proposed.height>c.y+c.height?proposed:c);
  },[previewDrawing,drawing,studio,angle]);
  const [viewport,resize]=useState({width:0,height:0});
  const aspect=viewport.height?viewport.width/viewport.height:0;
  const unitsPerPixel=viewport.width&&viewport.height?Math.max(camera.width/viewport.width,camera.height/viewport.height):1;
  useEffect(()=>{
    const watcher=new ResizeObserver(([{contentRect:r}])=>resize({width:r.width,height:r.height}));
    watcher.observe(ref.current!);
    return ()=>watcher.disconnect();
  },[]);
  const overlay=useRef<Preview>(null);
  const action=precision.active;
  const pointTool=measures.some(k=>k===tool)||kinds.some(k=>k===tool)||tool==='Draw roof'||tool==='Exclusion zone'||tool==='Ruler';
  const pickingEdge=action==='Trim'||action==='Extend'||action==='Offset'||action==='Fillet';
  const track=!!action||pointTool&&!electrical;
  const topology=useMemo(()=>track?segments(shapes(drawing,layers)):[],[drawing,layers,track]);
  const base=action==='Line'?precision.points.at(-1):tool==='Ruler'&&measure.length===1?measure[0]:vertices.at(-1);
  const rubber=useRef<SVGLineElement>(null);
  function obstaclePoint(at:Point,alt:boolean,ctrl:boolean){
    const hit=edges||alt||precision.page?precisionHit(at,alt).point:reference(drawing,at,Math.max(10,step));
    const q=edges||alt||precision.page||'vertex' in hit&&hit.vertex!==undefined?hit:gridPoint(at);
    if(!base||!ctrl)return q;
    const first=vertices[0];
    const close=(v:number,start:number)=>vertices.length>=3&&Math.abs(v-start)<=10*unitsPerPixel?start:v;
    return Math.abs(q.x-base.x)>=Math.abs(q.y-base.y)?
      {x:close(q.x,first.x),y:base.y}:{x:base.x,y:close(q.y,first.y)};
  }
  function precisionHit(at:Point,alt:boolean):Hit{
    if(pickingEdge){
      const hits=nearby(topology,at,10*unitsPerPixel);
      const edge=hits.find(({edge})=>edge.shape.kind!=='equipment'&&!edge.shape.locked&&edge!==precision.boundary)?.edge??hits[0]?.edge;
      return {point:at,edge};
    }
    if(!alt&&edges){
      const match=matchSnap(topology,at,10*unitsPerPixel,precision.snapModes,base);
      if(match)return match;
      if(action==='Line'&&precision.points.length>=3){
        const p=precision.points[0];
        if(Math.hypot(p.x-at.x,p.y-at.y)<=10*unitsPerPixel)return {name:'Endpoint',point:p};
      }
    }
    if(!alt&&action==='Line'&&base&&(ortho||polar)){
      const angle=Math.atan2(at.y-base.y,at.x-base.x),step=ortho?Math.PI/2:Math.PI/4;
      const a=Math.round(angle/step)*step,c=Math.cos(a),s=Math.sin(a);
      const amount=align((at.x-base.x)*c+(at.y-base.y)*s);
      return {point:{x:base.x+amount*c,y:base.y+amount*s}};
    }
    return {point:gridPoint(at,alt)};
  }
  function snapEdge(delta:Point,keys:Set<string>){
    if(!edges)return;
    const items=equipment(drawing);
    const moving=items.filter(p=>keys.has(p.id));
    const frames=drawing.structures?.filter(f=>keys.has(f.id))??[];
    if(!moving.length&&!frames.length)return;
    const box=frames.length===1?frames[0]:moving.length?bounds(moving):frames[0];
    const targets:{x:number;y:number;w:number;h:number}[]=items.filter(p=>!keys.has(p.id)).map(p=>({...p,...size(p)}));
    if(frames.length)targets.unshift(...drawing.structures?.filter(s=>!keys.has(s.id))??[]);
    const {width,height,setback,boundary}=drawing.roof;
    if(!boundary)targets.push({x:setback,y:setback,w:width-2*setback,h:height-2*setback});
    for(const p of [...roofOutline(drawing),...drawing.roof.regions?.flatMap(r=>r.points)??[]])targets.push({...p,w:0,h:0});
    for(const axis of ['x','y'] as const){
      const dimension=axis==='x'?'w':'h';
      const limit=frames.length?Math.min(20,Math.max(step,6*unitsPerPixel)):step;
      let best=limit+1;
      for(const target of targets)for(const from of [box[axis],box[axis]+box[dimension]])
        for(const to of [target[axis],target[axis]+target[dimension]]){
          const offset=to-from-delta[axis];
          if(Math.abs(offset)<Math.abs(best))best=offset;
        }
      if(Math.abs(best)<=limit)delta[axis]+=best;
    }
  }
  function zoom(factor:number, anchor?:Point) {
    setCamera(c=>{
      const width=Math.max(200,Math.min(30000,c.width*factor)), ratio=width/c.width;
      const a=anchor??{x:c.x+c.width/2,y:c.y+c.height/2};
      return {x:a.x+(c.x-a.x)*ratio,y:a.y+(c.y-a.y)*ratio,width,height:c.height*ratio};
    });
  }
  const toggleOnClick=useRef<string[]>();
  // Pointer capture retargets clicks to the plan. Remember the actual hit before dragging.
  const pressedObject=useRef<string>();
  const axisLock=useRef<'x'|'y'>(),lastMove=useRef<PointerEvent<SVGSVGElement>>(),space=useRef(false);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.code!=='Space')return;
      if(e.type==='keyup'){space.current=false;return}
      if(document.querySelector('dialog[open]')||(e.target as HTMLElement)?.closest?.('input,textarea,button,select,[contenteditable]'))return;
      e.preventDefault();space.current=true;
    }
    const reset=()=>{space.current=false};
    window.addEventListener('keydown',key);window.addEventListener('keyup',key);window.addEventListener('blur',reset);
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);window.removeEventListener('blur',reset)}
  },[]);
  function cancel() {
    alignTo(undefined);startLine.current=undefined;
    if(drag.current?.pan&&ref.current)ref.current.setAttribute('viewBox',[camera.x,camera.y,camera.width,camera.height].join(' '));
    framePaint.clear();pointer.current=undefined;
    placing.current=undefined;ghost.current?.removeAttribute('transform');
    drag.current=undefined;brush.current=undefined;
    showFrames(undefined);
    setMarquee(undefined);
    setOffset({x:0,y:0});
  }
  useEffect(cancel,[tool,drawing,electrical]);
  useEffect(()=>{
    if(arrays.area||wire.review)ref.current?.focus({preventScroll:true});
  },[arrays.area,wire.review]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape'||!drag.current?.frames)return;
      e.stopImmediatePropagation();e.preventDefault();cancel();
    }
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',cancel);
    return ()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',cancel);};
  },[]);
  useImperativeHandle(controls,()=>({
    views:()=>openViews(true),straighten:()=>roll(-sheetAngle(drawing)),
    moving:()=>!!drag.current?.motion&&!drag.current.grip,
    constrain:axis=>{axisLock.current=axis;if(lastMove.current)update(lastMove.current,false)},
    finishMove:()=>{if(lastMove.current)move(lastMove.current,true);else cancel()},
    isDragging:()=>pointer.current!==undefined,
    fit:()=>{setCamera(extent);if(wire.trace.length)ref.current?.focus({preventScroll:true});}, cancel, zoom,
    locate:()=>{
      const ids=new Set(selected);
      for(const string of drawing.strings)if(ids.has(string.id)){
        for(const id of string.panels)ids.add(id);
        if(string.inverter)ids.add(string.inverter);
      }
      const pts:Point[]=[];
      for(const {p,points} of panelShapes(drawing))if(ids.delete(p.id))pts.push(...points);
      for(const id of ids){
        const box=objectBox(drawing,id);
        if(box)pts.push(...corners(box));
      }
      if(!pts.length)return;
      const b=boundsOf(pts,95),c=Math.abs(Math.cos(angle*Math.PI/180)),s=Math.abs(Math.sin(angle*Math.PI/180));
      const width=b.w*c+b.h*s,height=b.h*c+b.w*s;
      setCamera({x:b.x+(b.w-width)/2,y:b.y+(b.h-height)/2,width,height});
    }
  }));
  const brushTargets=useMemo(()=>modules?electrical?drawing.panels:drawing.panels.filter(p=>!levelHidden.has(p.id)&&!hidden(drawing,p)):[],[modules,electrical,drawing,levelHidden]);
  function paint(at:Point,finish=false){
    const stroke=brush.current!;
    let changed=false;
    for(const id of crossed(brushTargets,stroke.last,at)){
      if(stroke.ids.has(id)===stroke.subtract)changed=true;
      if(stroke.subtract)stroke.ids.delete(id);else stroke.ids.add(id);
    }
    stroke.last=at;
    if(finish){framePaint.clear();select([...stroke.ids]);}
    else if(changed)framePaint.paint(()=>select([...stroke.ids]));
  }
  function grab(e:PointerEvent<SVGGElement>,grip:Grip){
    if(!e.isPrimary||pointer.current!==undefined||drag.current||!resizeRoof)return;
    const matrix=planMatrix(ref.current!).inverse(),start=point(e.clientX,e.clientY,matrix);
    const ids=[grip.frame],motion=prepareObjectMove(drawing,ids);
    if(motion.fixed)return;
    const frames=frameDrag(drawing,motion.moving,grip);
    drag.current={start,camera,ids,pan:false,box:false,add:false,toggle:false,matrix,motion,frames,grip};
    pointer.current=e.pointerId;
    // Leave a click on the label for native double-click editing.
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  const [textPreview,previewText]=useState<import('../model').SiteText>();
  const [note,setNote]=useState<import('../model').SiteText>();
  function roll(target:number,box?:Camera){
    const turns=(target+sheetAngle(drawing))/90;
    previousAngle.current=turns*90-sheetAngle(drawing);
    setViewTurns(turns);setCamera(box??fit(drawing,studio,target));openViews(false);
  }
  function down(e:PointerEvent<SVGSVGElement>) {
    if(alignLine&&e.button===0){
      const p=point(e.clientX,e.clientY,planMatrix(ref.current!).inverse());
      let line=nearestLine(drawing,p,12*unitsPerPixel);
      if(alignLine==='points'){
        const a=startLine.current;
        if(!a){startLine.current=p;message('Click the other end of the line.');return;}
        if(Math.hypot(p.x-a.x,p.y-a.y)<2*unitsPerPixel)return;
        line=Math.atan2(p.y-a.y,p.x-a.x)*180/Math.PI;
      }
      if(line===undefined){message('Click closer to a line or choose Two points for a photo.');return;}
      roll(180*Math.round((angle+line)/180)-line);
      alignTo(undefined);startLine.current=undefined;message('View straightened.');return;
    }
    if (e.button===1)e.preventDefault();
    if (wire.trace.length&&e.button!==1||pointer.current!==undefined||drag.current || (e.button!==0 && e.button!==1)) return;
    e.currentTarget.focus({preventScroll:true});
    const matrix=planMatrix(ref.current!).inverse(), start=point(e.clientX,e.clientY,matrix);
    const id=(e.target as Element).closest('[data-object]')?.getAttribute('data-object');
    axisLock.current=undefined;lastMove.current=undefined;
    const pan=space.current||tool==='Pan'||e.button===1;
    if(!pan&&tool==='Move / turn building')return;
    if(!pan&&tool==='Add text'){
      const key=(e.target as Element).closest('[data-site-text]')?.getAttribute('data-site-text');
      setNote(drawing.siteTexts?.find(t=>t.id===key)??{id:uid(),text:'',x:start.x,y:start.y});
      return;
    }
    if(!pan&&tool==='Place grid'&&arrays.area){
      const origin=arrays.area;
      const inside=arrays.slots.some(p=>start.x>=p.x&&start.x<=p.x+p.w&&start.y>=p.y&&start.y<=p.y+p.h);
      const grab=inside?{x:start.x-origin.x,y:start.y-origin.y}:{x:0,y:0};
      placing.current={origin,grab,matrix};pointer.current=e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      move(e);return;
    }
    if(!pan&&tool==='Brush select'){
      const subtract=e.ctrlKey||e.metaKey;
      brush.current={last:start,matrix,ids:new Set(subtract||e.shiftKey?selected:[]),subtract};
      pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);
      paint(start);return;
    }
    if(!pan&&tool==='Ruler'){
      setMeasure(prev=>[...prev.length===1?prev:[],precisionHit(start,e.altKey).point]);return;
    }
    if(!pan&&(measures.some(k=>k===tool)||kinds.some(k=>k===tool))){
      if(tool==='Obstacle'){
        const q=obstaclePoint(start,e.altKey,e.ctrlKey);
        if(!base||q.x!==base.x||q.y!==base.y)addPoint(q);
        return;
      }
      if(edges||e.altKey||precision.page)addPoint(precisionHit(start,e.altKey).point);
      else{
        const hit=reference(drawing,start,Math.max(10,step));
        addPoint(hit.vertex!==undefined?hit:gridPoint(start));
      }
      return;
    }
    if(!pan && (tool==='Draw roof'||tool==='Exclusion zone')) {
      const {x,y}=precisionHit(start,e.altKey).point;addPoint({x,y});
      return;
    }
    if(!pan && (tool==='Module'||tool==='Inverter')) {
      const item={id:uid(),...gridPoint(start,e.altKey)};
      if(change(tool==='Module'?{...drawing,panels:[...drawing.panels,{...item,footprint:drawing.footprint,landscape:arrays.o.landscape,flipped:arrays.o.flipped}]}:{...drawing,inverters:[...drawing.inverters,item]})) select([item.id]);
      return;
    }
    const box=!pan && (tool==='Fill area'||tool==='Draw structure'||tool==='Box select'||!id);
    const toggle=e.ctrlKey||e.metaKey;
    const hits=id?expand(drawing,[id]):[];
    const parent=id&&drawing.panels.find(p=>p.id===id)?.structureId;
    const alreadySelected=id&&(selected.includes(id)||!!parent&&selected.includes(parent));
    const ctrl=e.ctrlKey&&!pan&&!box;
    const copying=ctrl&&e.shiftKey;
    toggleOnClick.current=ctrl?mergeSelection(selected,hits,false,true):undefined;
    const keep=(!toggle||ctrl)&&(!e.shiftKey||copying)&&alreadySelected;
    const frameHit=drawing.structures?.some(s=>s.id===id);
    const ids=keep?selected:ctrl?(frameHit?[id!]:hits):frameHit&&!toggle&&!e.shiftKey?[id!]:mergeSelection(selected,hits,e.shiftKey,toggle);
    if (!pan && !box) select(ids);
    if (!pan && !box && (!ctrl&&(toggle||e.shiftKey) || equipment(drawing).some(p=>p.locked && ids.includes(p.id)))) {
      if(toggleOnClick.current)select(toggleOnClick.current);
      return;
    }
    const motion=pan||box?undefined:prepareObjectMove(drawing,ids);
    if(motion?.fixed){if(toggleOnClick.current)select(toggleOnClick.current);return;}
    const frames=motion&&!electrical&&(resizeRoof||drawing.roof.regions?.some(r=>r.kind==='Roof face'))?frameDrag(drawing,motion.moving):undefined;
    drag.current={start,camera,ids,pan,box,add:e.shiftKey,toggle,matrix,motion,frames,copying};
    pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<SVGSVGElement>,finish=false) {
    if(pointer.current!==e.pointerId)return;
    if(finish){pointer.current=undefined;framePaint.clear();}
    if(placing.current){
      const {origin,grab,matrix}=placing.current;
      const at=point(e.clientX,e.clientY,matrix);
      const by=straightDelta(placing.current,{x:at.x-grab.x-origin.x,y:at.y-grab.y-origin.y},e.ctrlKey,e.altKey?undefined:align,dragAngle,2*unitsPerPixel);
      const next=e.ctrlKey?{x:origin.x+by.x,y:origin.y+by.y}:gridPoint({x:at.x-grab.x,y:at.y-grab.y},e.altKey);
      if(finish){
        cancel();arrays.mark({...next,w:0,h:0});
      }else framePaint.paint(()=>ghost.current?.setAttribute('transform','translate('+(next.x-origin.x)+' '+(next.y-origin.y)+')'));
      return;
    }
    if(brush.current){
      paint(point(e.clientX,e.clientY,brush.current.matrix),finish);
      if(finish)brush.current=undefined;
      return;
    }
    const d=drag.current;if(!d)return;
    lastMove.current=e;
    if(!finish){framePaint.paint(()=>update(e,false));return;}
    update(e,true);
  }
  function hitsInBox(a:Point,b:Point){
    const ids=boxed({...drawing,panels:drawing.panels.filter(p=>modules&&!levelHidden.has(p.id)&&(electrical||!hidden(drawing,p)))},a,b,directional);
    if(!electrical){
      const crossing=directional&&a.x>b.x;
      if(drawing.linework)ids.push(...pathsInBox(drawing.linework,a,b,crossing));
      if(drawing.structures?.length&&visible('Mounting frames')){
        const populated=new Set(drawing.panels.map(p=>p.structureId));
        for(const f of drawing.structures)if(!populated.has(f.id)){
          const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);
          if(crossing?f.x<=right&&f.x+f.w>=left&&f.y<=bottom&&f.y+f.h>=top:
            f.x>=left&&f.x+f.w<=right&&f.y>=top&&f.y+f.h<=bottom)ids.push(f.id);
        }
      }
    }
    return ids;
  }
  function update(e:PointerEvent<SVGSVGElement>,finish:boolean){
    const d=drag.current;if(!d)return;
    const at=point(e.clientX,e.clientY,d.matrix);
    const straight=e.ctrlKey&&!d.copying&&!e.shiftKey&&!d.grip&&!!d.motion;
    const delta=straightDelta(d,{x:at.x-d.start.x,y:at.y-d.start.y},straight,e.altKey?undefined:align,dragAngle,2*unitsPerPixel);
    if(d.box) {
      if(finish) {
        if(tool==='Fill area'){
          const {x,y}=gridPoint(d.start,e.altKey),{x:ex,y:ey}=gridPoint(at,e.altKey);
          if(x!==ex&&y!==ey)arrays.mark({x:Math.min(x,ex),y:Math.min(y,ey),w:Math.abs(x-ex),h:Math.abs(y-ey)});
        } else if(tool==='Draw structure'){
          const {x,y}=gridPoint(d.start,e.altKey),{x:ex,y:ey}=gridPoint(at,e.altKey);
          const s=frame(drawing,{x:Math.min(x,ex),y:Math.min(y,ey),w:Math.max(10,Math.abs(x-ex)),h:Math.max(10,Math.abs(y-ey))});
          if(change(mount(drawing,s)))select([s.id]);
        } else select(mergeSelection(selected,hitsInBox(d.start,at),d.add,d.toggle));
        cancel();
      } else setMarquee({a:d.start,b:at});
      return;
    }
    if(d.grip&&!ref.current!.hasPointerCapture(e.pointerId)){
      if(Math.hypot(at.x-d.start.x,at.y-d.start.y)<3*unitsPerPixel){
        if(finish)cancel();
        return;
      }
      if(!finish)ref.current!.setPointerCapture(e.pointerId);
    }
    if(!d.pan&&!straight&&!e.altKey&&(delta.x||delta.y)){
      if(d.motion&&!d.grip)snapEdge(delta,d.motion.moving);
      if((ortho||polar||e.shiftKey)&&!axisLock.current&&!d.grip){
        const a=Math.atan2(delta.y,delta.x),step=ortho||e.shiftKey?Math.PI/2:Math.PI/4;
        const dir=Math.round(a/step)*step;
        const n=delta.x*Math.cos(dir)+delta.y*Math.sin(dir);
        delta.x=align(n*Math.cos(dir));delta.y=align(n*Math.sin(dir));
      }
    }
    if(d.motion&&!d.grip){
      if(!straight&&axisLock.current)delta[axisLock.current==='x'?'y':'x']=0;
      if(finish&&toggleOnClick.current&&Math.hypot(at.x-d.start.x,at.y-d.start.y)<3*unitsPerPixel){
        select(toggleOnClick.current);cancel();return
      }
      if(finish&&(d.copying||e.ctrlKey&&e.shiftKey)&&(delta.x||delta.y)){
        try{
          const copy=insertBlock(drawing,captureBlock(drawing,d.ids,{x:0,y:0},'Copy'),delta);
          if(change(copy.drawing))select(copy.selected);
        }catch(err){message((err as Error).message)}
        cancel();return
      }
    }
    if(d.frames&&d.motion){
      const axis=d.grip?undefined:axisLock.current??(ortho||e.shiftKey?(delta.x?'x':'y'):undefined);
      const guides=straight?[]:d.frames.align(delta,e.altKey||!delta.x&&!delta.y?0:Math.min(20,8*unitsPerPixel),axis);
      const next=d.motion.at(delta);
      const live=d.frames.preview(next,guides);
      if(!finish)showFrames(live);
      else{
        if(live.issue)message(live.issue);
        else if(next!==drawing&&change(next)&&d.grip)select(d.ids);
        cancel();return;
      }
    }
    if(d.pan){
      const next={...d.camera,x:d.camera.x-at.x+d.start.x,y:d.camera.y-at.y+d.start.y};
      // Pan the SVG directly. Recompute the visible objects before leaving the padded viewport.
      ref.current?.setAttribute('viewBox',[next.x,next.y,next.width,next.height].join(' '));
      if(finish||map||angle||Math.abs(next.x-camera.x)>450||Math.abs(next.y-camera.y)>450)setCamera(next);
    }
    else if(finish && d.motion && (delta.x||delta.y))change(d.motion.at(delta));
    else setOffset(old=>old.x===delta.x&&old.y===delta.y?old:delta);
    if(finish){drag.current=undefined;setOffset({x:0,y:0});}
  }
  const [trayPreview,previewTray]=useState<Drawing>();
  const [cabinetPreview,previewCabinet]=useState<Drawing>();
  useEffect(()=>{previewCabinet(undefined);},[drawing,electrical,tool]);
  const [rotation,previewRotation]=useState<Drawing>();
  const scene = rotation??shortcutPreview??cabinetPreview??trayPreview??drag.current?.motion?.at(offset)??drawing;
  const traced=drawing.strings.find(s=>selected.includes(s.id));
  const path=useMemo(()=>traced?circuitPath(drawing,traced):[],[drawing,traced]);
  const selection=useMemo(()=>new Set([...selected,...path.map(x=>x.id),...traced?.panels??[]]),[selected,path,traced]);
  const frameMap=useMemo(()=>new Map(scene.structures?.map(s=>[s.id,s])),[scene.structures]);
  const selectedFrames=useMemo(()=>new Set(scene.panels.filter(p=>selection.has(p.id)).map(p=>p.structureId)),[scene.panels,selection]);
  // Include the extra area visible around the viewBox on wide or tall screens.
  const radiusX=Math.max(camera.width,camera.height*aspect)*.5;
  const radiusY=Math.max(camera.height,camera.width/(aspect||1))*.5;
  const cx=camera.x+camera.width/2,cy=camera.y+camera.height/2;
  const dense=scene.panels.length>600;
  const compact=dense&&radiusX>2300;
  const radius=Math.hypot(radiusX,radiusY);
  const inView=(p:{x:number;y:number})=>!dense||!aspect||(Math.abs(p.x-cx)<(angle?radius:radiusX)+1100&&Math.abs(p.y-cy)<(angle?radius:radiusY)+1100);
  const blocks=useMemo(()=>units(scene.panels.filter(p=>p.group&&!hidden(scene,p))).filter(b=>b.items.length>1),[scene.panels,scene.layers]);
  const numbering=useMemo(()=>panelLabels(drawing.panels,drawing.numbering),[drawing.panels,drawing.numbering]);
  const assignments=useMemo(()=>{
    const map=new Map<string,{index:number;position:number}>();
    drawing.strings.forEach((s,index)=>s.panels.forEach((id,position)=>map.set(id,{index,position})));
    return map;
  },[drawing.strings]);
  const violations=useMemo(()=>{
    const roofs=new Map(scene.structures?.map(s=>[s.id,localRoof(scene.roof,s)]));
    return new Map(scene.panels.map(p=>[p,placementIssue(roofs.get(p.structureId??'')??localRoof(scene.roof,{...p,...dimensions(p)}),{...p,...dimensions(p)})]));
  },[scene.roof,scene.panels,scene.structures]);
  const tracing=useMemo(()=>new Set(wire.trace),[wire.trace]);
  const coords=(points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');
  const {boundary,exclusions=[],setback,clearance=0,width:roofW,height:roofH}=previewDrawing.roof;
  const outline=boundary?coords(boundary):'';
  const picking=marquee&&tool!=='Fill area'&&tool!=='Draw structure';
  const windowing=picking&&directional&&marquee.a.x<=marquee.b.x;
  return <div className="planboard"><svg ref={ref} onDoubleClickCapture={e=>{
    if(tool!=='Select'||alignLine||wire.trace.length)return;
    const target=(e.target as Element).closest<SVGElement>('[data-object],[data-cabinet]');
    const id=target?.dataset.object??target?.dataset.cabinet??pressedObject.current;
    if(!id)return;
    const b=objectBox(drawing,id);
    if(!b)return;
    e.stopPropagation();select([id]);
    const c=Math.abs(Math.cos(angle*Math.PI/180)),s=Math.abs(Math.sin(angle*Math.PI/180));
    const width=b.w*c+b.h*s,height=b.h*c+b.w*s;
    setCamera({x:b.x+(b.w-width)/2,y:b.y+(b.h-height)/2,width,height});
  }} tabIndex={-1} aria-label="Interactive roof plan" className={'plan tool-'+tool} viewBox={[camera.x,camera.y,camera.width,camera.height].join(' ')}
    onDragOver={e=>e.preventDefault()} onDrop={e=>{
      e.preventDefault();
      if(e.dataTransfer.getData('text/plain')==='sc-panel'){
        const p=point(e.clientX,e.clientY,planMatrix(ref.current!).inverse());
        arrays.drop(gridPoint(p,e.altKey));
      }
    }}
    onContextMenu={e=>{
      e.preventDefault();
      if(wire.trace.length||wire.start||arrays.area||vertices.length)return;
      const hit=(e.target as Element).closest<SVGElement>('[data-object],[data-circuit]');
      context(e.clientX,e.clientY,hit?.dataset.object??hit?.dataset.circuit);
    }}
    onPointerDownCapture={e=>{
      const target=(e.target as Element).closest<SVGElement>('[data-cabinet],[data-object]');
      pressedObject.current=target?.dataset.cabinet??target?.dataset.object;
      if(alignLine&&e.button===0){e.stopPropagation();down(e);return;}
      if(cabinet.pending&&e.button===0&&pointer.current===undefined){
        e.preventDefault();e.stopPropagation();
        const at=gridPoint(point(e.clientX,e.clientY,planMatrix(e.currentTarget).inverse()),e.altKey);
        const item=cabinet.pending;
        cabinet.apply(put(drawing,{...item,position:at}),item.id);return;
      }
      if(!action&&!cabinet.disabled&&tool==='Select'&&!wire.trace.length&&!wire.start&&pointer.current===undefined){
        const id=pressedObject.current;
        if(id&&(target?.dataset.cabinet||drawing.inverters.some(i=>i.id===id&&i.wallMount))){
          const matrix=planMatrix(e.currentTarget);
          const handle=dragEquipment(e.nativeEvent,id,{drawing,selected,change,message,
            select:ids=>target?.dataset.cabinet&&ids.length===1?cabinet.pick(ids[0]):select(ids),
            project:(_,x,y)=>({x:x*matrix.a-y*matrix.c,y:x*matrix.b-y*matrix.d}),
            preview:draft=>{previewCabinet(draft?.drawing);previewEquipment?.(draft);}});
          if(handle){e.preventDefault();e.stopPropagation();return;}
        }
      }
      if(!action||e.button!==0||pointer.current!==undefined)return;
      e.preventDefault();e.stopPropagation();
      e.currentTarget.focus({preventScroll:true});
      const hit=precisionHit(point(e.clientX,e.clientY,planMatrix(e.currentTarget).inverse()),e.altKey);
      precision.pick(hit.point,hit.edge);
    }}
    onPointerLeave={()=>{overlay.current?.show();rubber.current?.setAttribute('visibility','hidden')}} onPointerDown={down} onPointerMove={e=>{
      if(tool==='Obstacle'&&rubber.current){
        const q=obstaclePoint(point(e.clientX,e.clientY,planMatrix(e.currentTarget).inverse()),e.altKey,e.ctrlKey);
        rubber.current.setAttribute('visibility','visible');
        rubber.current.setAttribute('x2',String(q.x));
        rubber.current.setAttribute('y2',String(q.y));
        rubber.current.setAttribute('stroke',e.ctrlKey?'#63f9cd':'#ffd37c');
      }
      if(track&&tool!=='Obstacle'&&pointer.current===undefined)overlay.current?.show(precisionHit(
        point(e.clientX,e.clientY,planMatrix(e.currentTarget).inverse()),e.altKey));
      if(!studio&&pointerGuide.current){
        const rect=e.currentTarget.getBoundingClientRect();
        pointerGuide.current.style.transform='translate3d('+(e.clientX-rect.left)+'px,'+(e.clientY-rect.top)+'px,0)';
      }
      if(readout.current){
        const pos=point(e.clientX,e.clientY,drag.current?.matrix??planMatrix(e.currentTarget).inverse());
        readout.current.value=(10*(pos.x-(drawing.roof.origin?.x??0))).toFixed(1)+', '+(10*(pos.y-(drawing.roof.origin?.y??0))).toFixed(1)+', 0.0';
      }
      move(e)
    }} onPointerUp={e=>move(e,true)} onPointerCancel={e=>{if(pointer.current===e.pointerId)cancel()}} onLostPointerCapture={e=>{if(pointer.current===e.pointerId&&!e.currentTarget.hasPointerCapture(e.pointerId))cancel()}}
    onWheel={e=>pointer.current===undefined&&zoom(e.deltaY>0?1.12:1/1.12,point(e.clientX,e.clientY,planMatrix(ref.current!).inverse()))}>
    <defs><pattern id="grid" x={drawing.roof.origin?.x} y={drawing.roof.origin?.y} width={studio?35:50} height={studio?35:50} patternUnits="userSpaceOnUse"><path d={studio?'M35 0H0V35':'M50 0H0V50'} fill="none" stroke={studio?'#1d2b39':'#394959'} strokeWidth="1"/></pattern>
    <pattern id="major" x={drawing.roof.origin?.x} y={drawing.roof.origin?.y} width="175" height="175" patternUnits="userSpaceOnUse">
      <rect width="175" height="175" fill="url(#grid)"/><path d="M175 0H0V175" fill="none" stroke="#293a4b" strokeWidth="1.4"/>
    </pattern>
    <linearGradient id="cell-glass" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#d2e4ff" stopOpacity=".10"/><stop offset="1" stopColor="#0a182e" stopOpacity=".14"/></linearGradient>
    {[-1,0,1,2,3,4].map(i=><pattern key={i} id={'cells'+i} width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" stroke={wireColor(i)} strokeOpacity=".36" fill="none" strokeWidth="1.6"/></pattern>)}
    <pattern id="cells" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#5482ac" strokeWidth="1.5"/></pattern></defs>
    <g data-plan-view="" transform={angle?'rotate('+angle+' '+cx+' '+cy+')':undefined}>
    <rect x="-100000" y="-100000" width="200000" height="200000" fill={grid?studio?"url(#major)":"url(#grid)":"transparent"}/>
    {!isolated&&drawing.roofPlan&&!drawing.roofPlan.hidden&&visible('Roof boundary')&&
      <g ref={planPreview}><PlanLayers plan={drawing.roofPlan}/></g>}
    {!levelHidden.has('deck')&&(boundary ? <g aria-label="Roof boundary">
      <clipPath id="roof-mask"><polygon points={outline}/></clipPath>
      <polygon points={outline} fill="#1c303d" fillOpacity={drawing.roofPlan?.paper&&!drawing.roofPlan.hidden?0:.42}/>
      <polygon points={outline} fill="none" stroke={visible('Setbacks')?'#e5b16e':'none'} strokeOpacity=".32" strokeWidth={2*setback} strokeLinejoin="round" clipPath="url(#roof-mask)"/>
      <polygon points={outline} stroke={visible('Roof boundary')&&!levelHidden.has('deck')?'#d1e4ea':'none'} strokeWidth="2.5" fill="none"/>
    </g> : <>
    <rect width={roofW} height={roofH} fill="#1c303d" fillOpacity={drawing.roofPlan?.paper&&!drawing.roofPlan.hidden?0:.42} stroke={visible('Roof boundary')&&!levelHidden.has('deck')?'#d1e4ea':'none'} strokeWidth="2.5"/>
    <rect x={setback} y={setback} width={Math.max(0,roofW-2*setback)} height={Math.max(0,roofH-2*setback)} stroke={visible('Setbacks')?'#deb16d':'none'} strokeDasharray="10 8" fill="none" strokeWidth="2"/>
    </>)}
    {arrays.previewRoof&&<polygon aria-label="Original roof before expansion" points={coords(roofBox(drawing.roof).points)} stroke="#62deb9" strokeDasharray="8 5" strokeWidth={2} fill="none" pointerEvents="none"/>}
    <Regions d={levelHidden.size?{...scene,roof:{...scene.roof,regions:scene.roof.regions?.filter(r=>!levelHidden.has(r.id))}}:scene}/>
    {!isolated&&scene.linework?.map(l=>{
      const pts=coords(l.closed?[...l.points,l.points[0]]:l.points);
      const active=selection.has(l.id);
      return <g key={l.id} data-object={l.id} className={active?"pc-path selected":"pc-path"} aria-label={l.closed?'CAD outline':'CAD path'}>
        <polyline points={pts} stroke="transparent" strokeWidth={12*unitsPerPixel} fill="none"/>
        <polyline points={pts} stroke={active?'#ffca69':'#8ed7ff'} strokeWidth={(active?3:1.7)*unitsPerPixel} fill="none"/>
        {active&&l.points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={3.2*unitsPerPixel} fill="#ffca69"/>)}
      </g>;
    })}
    {visible('Mounting frames')&&scene.structures?.filter(s=>!levelHidden.has(s.id)).map(s=>{
      const active=selection.has(s.id)||selectedFrames.has(s.id);
      const ink=active?'#ffbf67':'#56c9b7';
      return <g key={s.id} transform={svgTurn(s)||undefined} data-object={s.id} aria-label={s.name}>
        <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={ink} fillOpacity=".09" stroke={ink} strokeWidth={active?6:4}/>
        {s.edge>0&&<rect x={s.x+s.edge} y={s.y+s.edge} width={Math.max(0,s.w-2*s.edge)} height={Math.max(0,s.h-2*s.edge)} fill="none" stroke={ink} strokeDasharray="8 5" strokeWidth="2"/>}
        <text x={s.x} y={s.y-9} fill={ink} fontWeight="600" fontSize="19">{s.name} · {s.plane?'One plane '+Number(s.tilt.toFixed(2))+'°':scene.panels.some(p=>p.structureId===s.id&&p.inclination)?'Row tilt':s.tilt+'° / '+s.azimuth+'°'}{s.positionLocked?' · Position locked':s.panelsLocked?' · Attached':''}</text>
      </g>;
    })}
    {!isolated&&modules&&blocks.map(block=>
      <rect key={block.items[0].group} x={block.x-5} y={block.y-5} width={block.w+10} height={block.h+10}
        stroke="#238b80" strokeDasharray="7 4" strokeWidth="2" fill="none" pointerEvents="none"/>)}
    {modules&&scene.panels.map((p,i)=>{const frame=frameMap.get(p.structureId??'')??(p.rotationDeg?{...p,...dimensions(p)}:undefined);if(levelHidden.has(p.id)||!inView(world(p,frame))||hidden(scene,p)&&!electrical)return null;const {w,h}=dimensions(p), index=assignments.get(p.id)?.index??-1;
      if(compact){
        const marked=selection.has(p.id),colored=(electrical||display==='strings'||display==='mppt')&&display!=='clean'&&display!=='physical'&&index>=0;
        const issue=violations.has(p)?violations.get(p):placementIssue(localRoof(scene.roof,frame),{...p,w,h});
        return <rect key={p.id} transform={svgTurn(frame)||undefined} data-object={p.id} aria-label={'Module '+(i+1)} x={p.x} y={p.y} width={w} height={h}
          fill={colored?colors[(display==='mppt'?scene.strings[index].mppt-1:index)%colors.length]:marked?'#21669c':'#204269'}
          stroke={marked?'#60dfff':issue?'#cf4628':'#72b7e7'} vectorEffect="non-scaling-stroke" strokeWidth={marked?2:.8}
          onDoubleClick={()=>{if(tool==='Select'&&index>=0)inspect(scene.strings[index].id)}}/>;
      }
      const label=index>=0&&sequence&&display!=='number'&&display!=='physical'?(index+1)+'.'+String(assignments.get(p.id)!.position+1).padStart(2,'0'):numbering.get(p.id)??'';
      const labelWidth=Math.max(1,w-16);
      const channel=display==='mppt'&&index>=0?(scene.strings[index].mppt-1)%5:index%5;
      const tone=display==='physical'||display==='clean'||display==='number'?-1:channel;
      const accent=wireColor(tone),marked=selection.has(p.id)||tracing.has(p.id);
      const invalid=violations.has(p)?violations.get(p):placementIssue(localRoof(scene.roof,frame),{...p,w,h});
      const tag='M'+String(i+1).padStart(2,'0');
      const sequenceOnPlan=studio&&display!=='clean'&&display!=='number';
      return <g key={p.id} onDoubleClick={()=>{if(tool==='Select'&&index>=0)inspect(scene.strings[index].id)}} data-object={p.id} aria-label={'Module '+(i+1)} transform={svgTurn(frame)+`translate(${p.x} ${p.y})`}>
      <rect width={w} height={h} rx="2" fill={studio?(marked?'#1b5489':wireSurface(tone)):(electrical||display==='strings'||display==='mppt') && display!=='clean' && display!=='physical' && index>=0?colors[(display==='mppt'?scene.strings[index].mppt-1:index)%colors.length]:selection.has(p.id)?'#21669c':'#204269'} stroke={marked?'#ebf6ff':invalid?'#ff795f':studio?accent:'#72b7e7'} strokeWidth={marked?3:1.8}/>
      <rect x="4" y="4" width={w-8} height={h-8} fill={studio?'url(#cells'+tone+')':'url(#cells)'}/>
      {studio&&<rect width={w} height={h} rx="2" fill="url(#cell-glass)" pointerEvents="none"/>}
      {sequenceOnPlan&&<g pointerEvents="none">
        <rect x="5" y="5" rx="4" width={Math.min(labelWidth,tag.length*10+12)} height="22" fill="#0a1523" fillOpacity=".65"/>
        <text x="10" y="21" fontSize="15" fill="#e3f0fd" textLength={tag.length*10>labelWidth?labelWidth:undefined} lengthAdjust="spacingAndGlyphs">{tag}</text>
        {label&&<text x={w/2} y={h-9} fontSize="16" fontWeight="600" textAnchor="middle" fill={accent} textLength={label.length*11>labelWidth?labelWidth:undefined} lengthAdjust="spacingAndGlyphs">{label}</text>}
      </g>}{selection.has(p.id)&&<g pointerEvents="none">{[[0,0],[w,0],[0,h],[w,h],[w/2,h/2]].map(([x,y],i)=><rect key={i} x={x-4} y={y-4} width={8} height={8} fill="#2194ff" stroke="#a4e6ff"/>)}</g>}{selection.has(p.id)&&!electrical&&<text x={terminal(p,'positive').x-p.x} y={terminal(p,'positive').y-p.y+6} fontSize="22" textAnchor="middle" fill="#ffde79">+</text>}{!sequenceOnPlan&&display!=='clean'&&<text x="8" y="21" fill="white" fontSize="15" lengthAdjust="spacingAndGlyphs" textLength={label.length*10>labelWidth?labelWidth:undefined}>{label}</text>}</g>})}
    {!electrical&&scene.structures?.filter(s=>!levelHidden.has(s.id)).map(s=>{
      if(!s.plane||!s.tilt||!(selection.has(s.id)||selectedFrames.has(s.id)))return null;
      const angle=s.azimuth+(scene.roof.north??0)+(s.plane==='back'?180:0);
      return <g key={s.id} pointerEvents="none" aria-label="Panel downhill direction"
        transform={`translate(${s.x+s.w/2} ${s.y+s.h/2}) rotate(${angle}) scale(${unitsPerPixel})`}>
        <circle r="20" fill="#102738" stroke="#71edca"/>
        <path d="M0 -16L10 1H3V14H-3V1H-10Z" fill="#71edca"/>
      </g>;
    })}
    {scene.inverters.map((inv,i)=>!levelHidden.has(inv.id)&&<Inverter compact={studio} key={inv.id} d={scene} v={inv} index={i} selected={selection.has(inv.id)} wiring={electrical&&display==='wiring'&&visible('DC wiring')}/>)}
    {!isolated&&exclusions.map((zone,i)=><g key={i} pointerEvents="none" aria-label={'Exclusion zone '+(i+1)}>
      <polygon points={coords(zone)} stroke="#db632d" strokeOpacity=".22" strokeWidth={2*clearance} strokeLinejoin="round" fill="#ff9e4e" fillOpacity=".48"/>
      <polygon points={coords(zone)} fill="none" stroke="#b44514" strokeWidth="4"/>
      <text x={zone[0].x} y={zone[0].y-9} fontSize="20" fill="#96380e">Zone {i+1}</text>
    </g>)}
    {equipment(scene).filter(p=>!levelHidden.has(p.id)&&p.locked&&(modules||!('landscape' in p))).map(p=>
      <g key={p.id} transform={svgTurn('structureId' in p?frameMap.get(p.structureId??''):undefined)+`translate(${p.x+72} ${p.y+8})`} pointerEvents="none" aria-label="Locked">
        <rect width="21" height="23" rx="3" fill="#ffdfa0"/>
        <path d="M6 11V8a4.5 4.5 0 0 1 9 0v3" stroke="#294538" strokeWidth="2" fill="none"/>
        <rect x="4" y="10" width="13" height="10" fill="#294538"/>
      </g>)}
    {display==='strings'&&visible('DC wiring')&&<StringPaths scene={scene} active={wire.current} weight={weight}/>}
    {electrical&&display==='wiring'&&visible('DC wiring')&&<WiringLayer pixel={unitsPerPixel} compact={studio} step={step} inView={inView} weight={weight} labels={labels} ends={ends} key={tool+wire.current?.id} wire={wire} scene={scene} snap={snap}/>}
    {visible('DC wiring')&&scene.strings.some(s=>s.optimizers)&&(()=>{
      const paths=optimizerPaths(scene.strings,new Map(scene.panels.filter(p=>!levelHidden.has(p.id)&&!hidden(scene,p)).map(p=>{
        const {w,h}=dimensions(p);
        return [p.id,world({x:p.x+w/2,y:p.y+h/2},frameMap.get(p.structureId??''))];
      })));
      return <g pointerEvents="none" aria-label="Optimizer wiring">
        {[paths.inputs,paths.outputs].map((links,index)=><g key={index} stroke={index?'#ffbb39':'#48f9ed'} strokeWidth={4} strokeDasharray={index?'12 5':undefined}>
          {links.map(([a,b],i)=><line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>)}</g>)}
        {paths.nodes.map(({point,label},i)=><g key={i} transform={'translate('+point.x+' '+point.y+')'}>
          <rect x="-31" y="-13" width="62" height="26" rx="5" fill="#ffcb58"/>
          <text y="6" textAnchor="middle" style={{fontSize:16,fill:'#182438'}}>{label}</text></g>)}
      </g>;
    })()}
    {visible('Dimensions')&&<Dimensions d={scene} edit={!electrical&&resizeRoof&&tool==='Select'&&!action?precision.editDimension:undefined}/>}
    {electrical&&display==='wiring'&&visible('DC wiring')&&!!drawing.cableTrays?.length&&
      <TrayOverlay drawing={drawing} wire={wire} pixel={unitsPerPixel} preview={previewTray}/>}
    {arrays.area&&<g ref={ghost} pointerEvents="none">
      {!!arrays.area.w&&<rect x={arrays.area.x} y={arrays.area.y} width={arrays.area.w} height={arrays.area.h} fill="#08978c" fillOpacity=".05" stroke="#078676" strokeDasharray="8 6" strokeWidth={3}/>}
      {arrays.slots.map((p,i)=><g key={i} transform={'translate('+p.x+' '+p.y+')'}>
        <rect width={p.w} height={p.h} rx={studio?2:0} fill={p.invalid?'#ba3823':studio?'#1b4166':'#086f86'} fillOpacity={studio&&!p.invalid?1:.65} stroke={studio&&!p.invalid?'#7eb6f7':'#fff'} strokeWidth={2}/>
        {studio&&!p.invalid&&<><rect width={p.w} height={p.h} fill="url(#cells-1)"/><rect width={p.w} height={p.h} fill="url(#cell-glass)"/>
          <text x="9" y="21" fill="#dfefff" fontSize="15">M{String(drawing.panels.length+i+1).padStart(2,'0')}</text></>}
        {['−','+'].map((sign,j)=>{const t=terminal({...p,id:'',footprint:drawing.footprint},j?'positive':'negative');return <text key={sign} x={t.x-p.x} y={t.y-p.y+7} textAnchor="middle" fontSize={24} fill="white">{sign}</text>})}</g>)}
    </g>}
    {tracking&&drag.current&&!drag.current.pan&&!drag.current.box&&(offset.x!==0||offset.y!==0)&&<g stroke="#72d2ee" strokeDasharray="7 5" strokeWidth="1" pointerEvents="none" opacity=".75">
      <path d={'M-100000 '+(drag.current.start.y+offset.y)+'h200000M'+(drag.current.start.x+offset.x)+' -100000v200000'}/>
    </g>}
    {marquee && <rect x={Math.min(marquee.a.x,marquee.b.x)} y={Math.min(marquee.a.y,marquee.b.y)}
      width={Math.abs(marquee.a.x-marquee.b.x)} height={Math.abs(marquee.a.y-marquee.b.y)}
      stroke={windowing?'#67c4ff':'#60e4bb'} fill={windowing?'#3493de':'#37a496'} fillOpacity=".2" strokeDasharray={windowing?undefined:'6 4'} vectorEffect="non-scaling-stroke"/>}
    {!action&&!electrical&&resizeRoof&&(tool==='Select'||tool==='Wall'||tool==='Box obstacle')&&<FeatureOverlay hiddenIds={levelHidden} dragAngle={dragAngle} key={tool} viewAngle={angle}
      d={drawing} selected={selected} select={select} settings={wallSettings} step={snap?step:0} pixel={unitsPerPixel}
      change={change} message={message} tool={tool}/>}
    <RoofEditor dragAngle={dragAngle} d={previewDrawing} viewAngle={angle}
      dimensions={!levelHidden.has('deck')&&visible('Dimensions')&&(electrical||tool!=='Select'||!scene.roof.regions?.some(r=>r.kind==='Parapet'&&selection.has(r.id)))}
      editable={!angle&&!action&&tool==='Select'&&resizeRoof}
      handles={!levelHidden.has('deck')&&!action&&visible('Roof boundary')&&tool==='Select'&&resizeRoof&&!electrical&&
        !drawing.roof.regions?.some(r=>r.id===selected[0]&&isFeature(r))} step={snap?step:0} pixel={unitsPerPixel}
      message={message} commit={change} fit={next=>setCamera(fit(next,studio,angle))}/>
    {!action&&!electrical&&visible('Dimensions')&&visible('Mounting frames')&&(tool==='Select'||tool==='Draw structure')&&!!scene.structures?.length&&
      <FrameDimensions d={scene} selected={selected} pixel={unitsPerPixel} disabled={!resizeRoof||!!preview} preview={preview} grab={grab} change={change}/>}
    {vertices.length>0 && <g pointerEvents="none">
      {tool==='Obstacle'&&base&&<line ref={rubber} key={vertices.length} x1={base.x} y1={base.y} visibility="hidden" strokeWidth={2*unitsPerPixel}/>}
      <polygon points={coords(vertices)} fill="#d0a435" fillOpacity=".25" stroke="#d48311" strokeWidth="4" strokeDasharray="10 5"/>
      {vertices.map((v,i)=><circle key={i} cx={v.x} cy={v.y} r="7" fill="#af6016" stroke="#fff" strokeWidth="2"/>)}
    </g>}
    {measure.length===2&&<g pointerEvents="none">
      <polyline points={coords(measure)} stroke="#c7520b" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
      <text x={(measure[0].x+measure[1].x)/2} y={(measure[0].y+measure[1].y)/2-10} fill="#9e3b08" fontSize="24">
        {(Math.hypot(measure[1].x-measure[0].x,measure[1].y-measure[0].y)/100).toFixed(2)} m</text></g>}
    <CabinetLayer trace={selection} hidden={levelHidden} c={cabinet} scene={scene} preview={previewCabinet} pixel={unitsPerPixel} step={snap?step:1}
      enabled={!cabinet.pending&&(tool==='Select'||tool==='Drag cables')} wiring={electrical&&display==='wiring'&&visible('DC wiring')}/>
    {electrical&&display==='wiring'&&visible('DC wiring')&&(drawing.cableFit?.inverter||drawing.cableTrays?.some(t=>t.sleeveRadiusMm)||drawing.wallPassages?.length||tool==='Drag cables'&&wire.passage)?
      <Suspense fallback={null}><PassageHandles d={drawing} active={tool==='Drag cables'?wire.passage:''} change={wire.commit} pixel={unitsPerPixel}/></Suspense>:null}
    {resizeRoof&&!action&&!electrical&&!cabinet.pending&&tool==='Select'&&visible('Mounting frames')&&!preview&&
      <RotationHandle d={drawing} selected={selected} pixel={unitsPerPixel} preview={previewRotation} change={change} message={message}/>}
    {track&&<PrecisionOverlay ref={overlay} pixel={unitsPerPixel} cad={precision} origin={base}/>}
    {drag.current?.motion&&(!!offset.x||!!offset.y)&&<TravelDimensions pixel={unitsPerPixel} a={drag.current.start}
      b={{x:drag.current.start.x+offset.x,y:drag.current.start.y+offset.y}}/>}
    {tool==='Move / turn building'&&<BuildingHandles d={drawing} pixel={unitsPerPixel} change={change} message={message} planPreview={planPreview}/>}
    {cabinet.mountPreview&&<rect aria-label={(cabinet.mountPreview.kind??'DB')+' mounting preview'} pointerEvents="none"
      transform={`translate(${cabinet.mountPreview.x} ${cabinet.mountPreview.y}) rotate(${-cabinet.mountPreview.angle*180/Math.PI})`}
      x={-cabinet.mountPreview.width/2} y={-cabinet.mountPreview.depth/2} width={cabinet.mountPreview.width} height={cabinet.mountPreview.depth}
      strokeWidth={2*unitsPerPixel} stroke={cabinet.mountPreview.fits?'cyan':'tomato'} fill={cabinet.mountPreview.fits?'cyan':'tomato'} fillOpacity={.55}/>}
    {withPreview(drawing,textPreview)?.filter(t=>!t.hidden).map(t=><text key={t.id} data-site-text={t.id} onPointerDown={e=>grabText(e,t,drawing,change,setNote,(x,y)=>point(x,y,planMatrix(ref.current!).inverse()))} x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central"
      style={{cursor:'grab',pointerEvents:tool==='Add text'?'all':'none',fill:'#fff',stroke:'#102438',strokeWidth:4*unitsPerPixel,paintOrder:'stroke',fontSize:(t.size??16)*unitsPerPixel,fontWeight:700}}>{t.text}</text>)}
    </g></svg>
    {tool==='Add text'&&<TextList drawing={drawing} edit={setNote}/>}
    {note&&<SiteTextEditor preview={previewText} drawing={drawing} item={note} change={change} close={()=>setNote(undefined)}/>}
    {cabinet.pending&&<div className="pc-prompt" role="status">Click to place {cabinet.pending.name} · Esc to cancel</div>}
    {action&&<div className={'pc-prompt'+(precision.error?' is-error':'')} role="status">
      <b>{action}</b>{precision.error||precision.prompt}
    </div>}
    {!action&&quick}
    {map&&tool==='Select'&&<div className="nav-map">Navigation map<svg aria-label="Navigation map" viewBox={[mapExtent.x,mapExtent.y,mapExtent.width,mapExtent.height].join(' ')}
      onClick={e=>{
        const p=point(e.clientX,e.clientY,planMatrix(e.currentTarget).inverse());
        setCamera(c=>({...c,x:p.x-c.width/2,y:p.y-c.height/2}));
      }}>
      <rect width={drawing.roof.width} height={drawing.roof.height} fill="#e1e8ed"/>
      {drawing.panels.filter(p=>modules&&!levelHidden.has(p.id)&&(electrical||!hidden(drawing,p))).map(p=>{const size=dimensions(p);return <rect key={p.id} transform={svgTurn(frameMap.get(p.structureId??''))||undefined} x={p.x} y={p.y} width={size.w} height={size.h} fill="#426789"/>;})}
      <rect transform={'rotate('+(-angle)+' '+cx+' '+cy+')'} x={camera.x} y={camera.y} width={camera.width} height={camera.height} fill="#dfa11b" fillOpacity=".15" stroke="#b47f0f" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
    </svg></div>}
    {wire.review&&<div className="confirm-trace" role="group" aria-label="Review new string">
      <div><b>Confirm new string?</b><small>{wire.trace.length} panels · {kw(wire.trace,drawing).toFixed(3)} kWp</small></div>
      <button onClick={wire.confirm} aria-keyshortcuts="Enter">Confirm string <kbd aria-hidden="true">Enter</kbd></button>
      <button onClick={wire.reset} aria-keyshortcuts="Escape">Cancel string <kbd aria-hidden="true">Esc</kbd></button>
    </div>}
    <div className="pointer-guide" ref={pointerGuide}/>
    {drag.current&&!drag.current.pan&&!drag.current.box&&!!(preview||offset.x||offset.y)&&
      <div className={'live-size'+(preview?.issue?' blocked':'')} role="status">
        {preview?.issue||<>{preview?.caption&&<strong>{preview.caption} · </strong>}
          ΔX {+(offset.x*10).toFixed(1)} · ΔY {+(offset.y*10).toFixed(1)} mm{preview&&' · Alt for free movement'}
        </>}
      </div>}
    {marquee&&<div className="live-size">{picking&&(directional?(windowing?'Window':'Crossing'):'Center')+' · '+hitsInBox(marquee.a,marquee.b).length+' objects · '}{Math.round(Math.abs(marquee.a.x-marquee.b.x)*10)} × {Math.round(Math.abs(marquee.a.y-marquee.b.y)*10)} mm</div>}
    <div className="top-hud">[−]　[Top]　[2D Wireframe]<small>Roof 01　/　{tool}</small></div>
    {traced&&electrical&&<div className="flow-path" role="status">{path.map(p=>p.name).join(' → ')}</div>}
    {views&&<Views d={drawing} mode="2D" nav={nav} selected={selected} change={change}
      capture={()=>({mode:'2D',...camera,angle})} close={()=>openViews(false)}
      restore={v=>{if(v.mode==='2D')roll(v.angle,{x:v.x,y:v.y,width:v.width,height:v.height});}}>
      <div className="row"><button onClick={()=>roll(-(drawing.roof.north??0))}>North up</button>
        <button onClick={()=>roll(-buildingAngle(drawing,selected))}>Building up</button>
        <button onClick={()=>roll(-sheetAngle(drawing))}>Drawing up</button></div>
      <div className="row"><b>Straighten</b>
        <button onClick={()=>{alignTo('line');openViews(false);}}>Click a line</button>
        <button onClick={()=>{alignTo('points');startLine.current=undefined;openViews(false);}}>Two points</button>
        <small>Use two points on photos and scanned plans.</small></div>
    </Views>}
    <div className="plan-orientation" style={pointTool||wire.trace.length?{display:'none'}:undefined} role="group" aria-label="2D view orientation">
      <button onClick={()=>openViews(true)}>2D views</button>
      {alignLine&&<button onClick={()=>alignTo(undefined)}>{alignLine==='line'?'Click a line':'Pick two points'} · Cancel</button>}
      {isolated&&<button onClick={()=>nav.hide(new Set())}>Show all</button>}
      <button title="Align the view with the imported plan or longest roof edge. Keeps true north and the design unchanged."
        aria-pressed={viewTurns===0} onClick={()=>roll(-sheetAngle(drawing))}>Straighten view</button>
      {viewTurns!==undefined&&<>
        <button aria-label="Turn view left 90°" title="Turn view left 90°" onClick={()=>setViewTurns((viewTurns+3)%4)}>↶</button>
        <button aria-label="Turn view right 90°" title="Turn view right 90°" onClick={()=>setViewTurns((viewTurns+1)%4)}>↷</button>
        <button onClick={()=>{setViewTurns(undefined);setCamera(fit(drawing,studio));}}>Reset view</button>
      </>}
    </div>
    <Compass degrees={(drawing.roof.north??0)+angle}/>
    <div className="ucs" style={{transform:'rotate('+angle+'deg)'}}><i>Y</i><b>X</b>WCS</div>
    <div className="camera" style={{display:measures.some(k=>k===tool)||kinds.some(k=>k===tool)||arrays.area?"none":undefined}}><button aria-label="Zoom out" onClick={()=>zoom(1.25)}>−</button>{studio&&<span>{Math.round(100*extent.width/camera.width)}%</span>}<button onClick={()=>setCamera(extent)} aria-label="Fit drawing" title="Fit drawing">{studio?<StudioIcon name="fit" size={15}/>:<Glyph name="fit"/>}</button><button aria-label="Zoom in" onClick={()=>zoom(.8)}>+</button></div></div>;
}
