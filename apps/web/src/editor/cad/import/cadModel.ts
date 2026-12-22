import type {Point} from '../../model';
import type {PlanLayer,PlanPath} from '../../../../../api/src/drawings/geometry';
import {identify,type Category} from './recognition';
export type Role='Linework'|'Roof'|'Wall'|'Obstacle'|Category;
export type Path=PlanPath&{layer:string;role:Role;height:number;printed?:number};
export type Style=Omit<PlanLayer,'paths'>;
export type SourceBlock={name:string;from:number;to:number};
export type Sheet={paths:Path[];layers:Style[];units:number;skipped:number;blocks?:SourceBlock[]};
export const planLimits={paths:3000,vertices:16000,layers:100};
export function planSize(paths:Path[]){
  const layers=new Set(paths.map(p=>p.layer)).size;
  const vertices=paths.reduce((n,p)=>n+p.points.length,0);
  return {layers,vertices,fits:paths.length>0&&layers<=planLimits.layers&&vertices<=planLimits.vertices&&paths.length<=planLimits.paths};
}
export const units:Record<number,[string,number]>={1:['Inches',2.54],2:['Feet',30.48],4:['Millimetres',.1],5:['Centimetres',1],6:['Metres',100]};
export function bounds(paths:PlanPath[]){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const path of paths)for(const p of path.points){
    x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y);
  }
  return {x,y,w:r-x,h:b-y};
}
type Vertex=Point&{bulge?:number;z?:number};
type Entity={
  type:string;layer?:string;name?:string;vertices?:Vertex[];center?:Point;radius?:number;closed?:boolean;
  shape?:boolean;flag?:number;flags?:number;startPoint?:Point;endPoint?:Point;startAngle?:number;endAngle?:number;
  position?:Point;insertionPoint?:Point;rotation?:number;xScale?:number;yScale?:number;isInPaperSpace?:boolean;
  text?:string;textValue?:string;actualMeasurement?:number;measurement?:number;anchorPoint?:Point;
  linearOrAngularPoint1?:Point;linearOrAngularPoint2?:Point;subDefinitionPoint1?:Point;subDefinitionPoint2?:Point;
};
export type Block={entities:Entity[];basePoint?:Point;position?:Point};
const tau=2*Math.PI;
function curve(c:Point,r:number,a:number,span:number,n:number){
  return Array.from({length:n+1},(_,i)=>({x:c.x+r*Math.cos(a+i*span/n),y:c.y+r*Math.sin(a+i*span/n)}));
}
const equal=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-6;
function polyline(vertices:Vertex[],closed:boolean){
  const points:Point[]=[];
  for(const [i,p] of vertices.entries()){
    const b=p.bulge,q=vertices[(i+1)%vertices.length];
    if(!b||!closed&&i===vertices.length-1){points.push(p);continue;}
    const f=(1-b*b)/(4*b);
    const c={x:(p.x+q.x)/2-(q.y-p.y)*f,y:(p.y+q.y)/2+(q.x-p.x)*f};
    const span=4*Math.atan(b);
    points.push(...curve(c,Math.hypot(c.x-p.x,c.y-p.y),Math.atan2(p.y-c.y,p.x-c.x),span,Math.ceil(Math.abs(span)*6)).slice(0,-1));
  }
  return points;
}

// Only join unambiguous closed chains of lines on the same layer.
function loops(paths:Path[]){
  const ends=new Map<string,Path[]>(),used=new Set<Path>();
  const key=(layer:string,p:Point)=>layer+'\0'+p.x.toFixed(5)+','+p.y.toFixed(5);
  const linked=(path:Path,p:Point)=>ends.get(key(path.layer,p))??[];
  for(const path of paths)if(!path.closed&&!path.printed&&path.points.length===2){
    for(const p of path.points){
      const id=key(path.layer,p);
      if(!ends.has(id))ends.set(id,[]);
      ends.get(id)!.push(path);
    }
  }
  const joined:Path[]=[];
  for(const path of paths){
    if(used.has(path)||path.closed||path.points.length!==2||path.printed)continue;
    const points=[...path.points],chain=new Set([path]);
    while(points.length<=61){
      const p=points.at(-1)!;
      if(equal(points[0],p)){
        if(points.length>=4){joined.push({...path,closed:true,points:points.slice(0,-1)});chain.forEach(v=>used.add(v));}
        break;
      }
      const neighbours=linked(path,p);
      const next=neighbours.length===2&&neighbours.find(v=>!chain.has(v));
      if(!next)break;
      chain.add(next);points.push(next.points[equal(next.points[0],p)?1:0]);
    }
  }
  return joined.concat(paths.filter(p=>!used.has(p)));
}

export function parseGeometry(entities:Entity[],blocks:Map<string,Block>,unit:number,dwg:boolean):Sheet{
  const out:Path[]=[];
  const inserts:SourceBlock[]=[];
  let skipped=0,total=0,remaining=150000;
  function visit(list:Entity[],transform:(p:Point)=>Point,inherited:string,depth:number){
    for(const e of list){
      if(--remaining<0||depth>12)throw Error('Too many nested objects. Export a smaller model space.');
      if(e.isInPaperSpace)continue;
      const layer=(e.layer&&e.layer!=='0'?e.layer:inherited).trim().slice(0,128)||'0';
      const p=e.position??e.insertionPoint;
      if(e.type==='INSERT'&&e.name&&p){
        const block=blocks.get(e.name);
        if(!block){skipped++;continue;}
        const a=(e.rotation??0)*(dwg?1:Math.PI/180),base=block.basePoint??block.position;
        const from=out.length;
        visit(block.entities??[],v=>{
          const x=(v.x-(base?.x??0))*(e.xScale??1),y=(v.y-(base?.y??0))*(e.yScale??1);
          return transform({x:p.x+x*Math.cos(a)-y*Math.sin(a),y:p.y+x*Math.sin(a)+y*Math.cos(a)});
        },layer,depth+1);
        if(!depth&&out.length>from)inserts.push({name:e.name.slice(0,128),from,to:out.length});
        continue;
      }
      let points:Point[]=[],closed=false,text:string|undefined,printed:number|undefined;
      if(e.type==='LINE'&&e.startPoint&&e.endPoint)points=[e.startPoint,e.endPoint];
      else if(['LINE','LWPOLYLINE','POLYLINE','POLYLINE2D','POLYLINE3D'].includes(e.type)&&e.vertices?.length){
        if(e.vertices.length>512){skipped++;continue;}
        closed=!!(e.shape||e.closed||((e.flag??e.flags??0)&1)||equal(e.vertices[0],e.vertices.at(-1)!));
        points=polyline(e.vertices,closed);
      }else if((e.type==='CIRCLE'||e.type==='ARC')&&e.center&&e.radius){
        closed=e.type==='CIRCLE';
        const a=e.startAngle??0,b=e.endAngle??tau;
        points=curve(e.center,e.radius,a,b>a?b-a:b+tau-a,closed?32:20);
      }else if(e.type==='TEXT'||e.type==='MTEXT'){
        const pos=e.startPoint??p;
        if(pos)points=[pos];
        text=(e.text??e.textValue??'').slice(0,120);
      }else if(e.type.includes('DIMENSION')){
        const a=e.linearOrAngularPoint1??e.subDefinitionPoint1,b=e.linearOrAngularPoint2??e.subDefinitionPoint2;
        if(a&&b)points=[a,b];
        printed=Number(e.text)>0?Number(e.text):e.actualMeasurement??e.measurement;
      }
      if(closed&&points.length&&equal(points[0],points.at(-1)!))points.pop();
      if(points.length<(text?1:closed?3:2)||points.length>512){skipped++;continue;}
      points=points.map(transform);
      if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))){skipped++;continue;}
      total+=points.length;
      if(total>400000||out.length>=100000)throw Error('This model exceeds the preview limit of 100,000 paths or 400,000 vertices. Export a smaller region.');
      out.push({layer,points,closed,text,printed,role:'Linework',height:100});
    }
  }
  visit(entities,p=>({x:p.x,y:-p.y}),'0',0);
  if(!out.length)throw Error('No supported model-space geometry. Export outlines as lines or polylines.');
  const size=planSize(out);
  if(size.layers>2000)throw Error('More than 2,000 source layers. Export a smaller region.');
  const extent=bounds(out);
  if(!size.fits||Math.max(extent.w,extent.h)*(units[unit]?.[1]??0)>10000)
    return {paths:out,layers:[],blocks:inserts,units:unit,skipped};
  return reviewGeometry(out,unit,skipped);
}

// Source block ranges refer to raw paths. Join and classify only the paths
// chosen for editing, without modifying the original preview.
export function reviewGeometry(out:Path[],unit:number,skipped:number):Sheet{
  if(!planSize(out).fits)throw Error('Choose a smaller area or fewer layers.');
  const paths=loops(out.map(p=>({...p})));
  let largest:Path|undefined,area=0;
  const notes=paths.filter(p=>p.text&&identify(p.text));
  const outlines=paths.filter(p=>p.closed).map(p=>({p,b:bounds([p])}));
  const maxArea=outlines.reduce((a,{b})=>Math.max(a,b.w*b.h),0);
  // A label belongs to the smallest enclosing feature, never an enclosing building.
  const labels=new Map<Path,ReturnType<typeof identify>>();
  for(const note of notes){
    const {x,y}=note.points[0];
    let owner:Path|undefined,min=Infinity;
    for(const {p,b} of outlines){
      if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h&&b.w*b.h<min){owner=p;min=b.w*b.h;}
    }
    if(owner&&maxArea>min)labels.set(owner,identify(note.text!));
  }
  for(const path of paths){
    if(!path.closed||path.points.length>60)continue;
    const {w,h}=bounds([path]);
    const type=identify(path.layer)??labels.get(path);
    if(/roof|building|terrace|level/i.test(path.layer)&&!type)path.role='Roof';
    else if(type)path.role=type;
    else if(/obstacle|equipment/i.test(path.layer))path.role='Obstacle';
    else if(!/plot|site|border|title/i.test(path.layer)&&w*h>area){largest=path;area=w*h;}
  }
  if(!paths.some(p=>p.role==='Roof')&&largest)largest.role='Roof';
  const layers=[...new Set(paths.map(p=>p.layer))].map(name=>({name,hidden:false,locked:false,opacity:1}));
  return {paths,layers,units:unit,skipped};
}
