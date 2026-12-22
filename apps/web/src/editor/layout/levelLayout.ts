import {localRoof,intersects,middle,oriented,turn} from '../../../../api/src/drawings/rotation';
import {placementIssue,supportFace} from '../../../../api/src/drawings/geometry';
import {SpatialIndex,panelLimit} from '../../../../api/src/drawings/spatial';
import {dimensions,uid,type Drawing,type Panel,type Point,type Structure} from '../model';
import {boundsOf,heading,panelShapes} from '../cad/levels';
import {wallLevels} from '../cad/roofWalls';
import {checkEdit} from '../cad/cad';
import {frame,layoutFrame} from './structures';
import {checkFramePlacement} from './spacing';
import {normalize,rotateFrame} from './rotationDrag';

export const styles=[
  {name:'Flat roof',kind:'Roof mount',clearanceCm:15,tilt:0},
  {name:'Tilted',kind:'Fixed tilt',clearanceCm:15,tilt:10},
  {name:'Elevated',kind:'Roof mount',clearanceCm:100,tilt:0},
  {name:'Carport',kind:'Carport',clearanceCm:240,tilt:5}
];
function suggestion(s:Structure):Structure['postLayout']{
  const frontCount=Math.min(20,Math.max(2,Math.ceil(s.w/300)+1));
  const posts=[.12,.88].flatMap(y=>Array.from({length:frontCount},(_,i)=>({
    x:.08+.84*i/(frontCount-1),y,widthMm:100,depthMm:100
  })));
  return {front:'top',frontCount,posts};
}
type Options={landscape:boolean;gap:number;style:number;posts:boolean;tilt:number;clearance:number};
function preset(s:Structure,o:Options):Structure{
  if(!(o.clearance>=5&&o.clearance<=10000&&o.tilt>=0&&o.tilt<=90))throw Error('Check tilt and clearance.');
  return {...s,kind:styles[o.style].kind,tilt:o.tilt,clearanceCm:o.clearance,
    plane:o.posts?'front':s.plane,postLayout:o.posts?suggestion(s):s.postLayout};
}

// Work in a roof-aligned plane. Each uninterrupted row becomes an independent
// frame so a skipped obstacle never has a mounting table through it.
export function fillLevel(d:Drawing,id:string,line:Point[],o:Options){
  if(line.length===1)throw Error('Pick the other end of the row.');
  if(!(o.gap>=0&&o.gap<=10000))throw Error('Use a non-negative spacing.');
  const target=wallLevels(d.roof).find(l=>l.id===id)!;
  const [a,b]=line.length?line:target.points;
  const angle=normalize(heading([a,b])),tr=(p:Point)=>turn(p,a,-angle);
  const {w,h}=dimensions({landscape:o.landscape,footprint:d.footprint});
  const edge=d.roof.regions?.find(r=>r.id===id)?.margin??d.roof.setback;
  const area=line.length?{x:a.x,y:a.y-h/2,w:tr(b).x-a.x,h}:boundsOf(target.points.map(tr),-edge);
  const cols=Math.floor((area.w+o.gap+1e-6)/(w+o.gap)),rows=Math.floor((area.h+o.gap+1e-6)/(h+o.gap));
  if(cols<=0||rows<=0)throw Error('There is not enough space for one panel.');
  if(cols*rows>36000)throw Error('Try a shorter row or a smaller roof.');
  const roof=localRoof(d.roof,{...a,w:0,h:0,rotationDeg:angle});
  const boundary=target.points.map(tr);
  const occupied=new SpatialIndex([...panelShapes(d).map(s=>oriented(s.rect,s.host)),
    ...d.inverters.map(v=>oriented({...v,w:100,h:96})),...d.structures?.map(s=>oriented(s,s))??[]]);
  const panels:Panel[]=[],structures:Structure[]=[];
  for(let j=0;j<rows;j++){
    let run:Point[]=[];
    const flush=()=>{
      if(!run.length)return;
      const length=run.length*(w+o.gap)-o.gap;
      const mid=turn({x:run[0].x+length/2,y:run[0].y+h/2},a,angle);
      const s=preset({...frame(d,{x:mid.x-length/2,y:mid.y-h/2,w:length,h}),rotationDeg:angle,
        name:'Row '+((d.structures?.length??0)+structures.length+1),columns:run.length,
        gapX:o.gap,gapY:o.gap,landscape:o.landscape,azimuth:normalize(180+angle)},o);
      structures.push(s);
      run.forEach((_,i)=>panels.push({id:uid(),structureId:s.id,footprint:d.footprint,
        x:s.x+i*(w+o.gap),y:s.y,landscape:o.landscape}));
      run=[];
    };
    for(let i=0;i<cols;i++){
      const rect={x:area.x+i*(w+o.gap),y:area.y+j*(h+o.gap),w,h};
      const center=turn(middle(rect),a,angle),body={x:center.x-w/2,y:center.y-h/2,w,h,rotationDeg:angle};
      const box=oriented(body,body);
      if(placementIssue(roof,rect)||placementIssue({...roof,boundary,setback:edge},rect,true)||
        (supportFace(d.roof,center)?.id??'deck')!==id||occupied.some(box,item=>intersects(item,box)))flush();
      else run.push(rect);
      if(run.length===100)flush();
      if(panels.length+run.length+d.panels.length>panelLimit)throw Error('This fill would exceed the drawing limit.');
    }
    flush();
  }
  if(!panels.length)throw Error('No panels fit clear of setbacks, roof steps and other objects.');
  const next={...d,panels:[...d.panels,...panels],structures:[...d.structures??[],...structures]};
  checkEdit(d,next);
  return next;
}

export function styleFrames(d:Drawing,targets:Structure[],o:Options,source?:Structure,axis?:number){
  if(!targets.length)throw Error('Pick a framed panel to select its structure.');
  let next=d;
  const ids=new Set<string>();
  for(const s of targets){
    if(s===source)continue;
    if(s.positionLocked)throw Error('Unlock '+s.name+' first.');
    const items=d.panels.filter(p=>p.structureId===s.id);
    if(items.some(p=>p.locked))throw Error('Unlock the selected panels first.');
    ids.add(s.id);
    if(axis!==undefined){
      const a=axis-(s.h>s.w?90:0);
      next=rotateFrame(next,s,a+180*Math.round(((s.rotationDeg??0)-a)/180));
    }else{
      const updated=source?{...s,kind:source.kind,tilt:source.tilt,azimuth:source.azimuth,rotationDeg:source.rotationDeg,
        landscape:source.landscape,edge:source.edge,gapX:source.gapX,gapY:source.gapY,clearanceCm:source.clearanceCm,
        plane:source.plane,postLayout:source.postLayout}:preset(s,o);
      next={...next,structures:next.structures?.map(f=>f.id===s.id?updated:f)};
      if(source&&items.length)next=layoutFrame(next,updated,items,0);
    }
  }
  if(!ids.size)throw Error('Choose a target other than the source frame.');
  checkEdit(d,next);
  checkFramePlacement(next,ids);
  const all=panelShapes(next),boxes=all.map(s=>oriented(s.rect,s.host));
  for(const [i,s] of all.entries())if(ids.has(s.p.structureId??'')&&
    (boxes.some((b,j)=>j!==i&&intersects(boxes[i],b))||d.inverters.some(v=>intersects(boxes[i],oriented({...v,w:100,h:96})))))
    throw Error('This change would overlap other equipment.');
  return next;
}
