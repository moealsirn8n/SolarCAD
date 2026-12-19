import {placementIssue,type Region} from '../../../../../api/src/drawings/geometry';
import {dimensions,uid,type Drawing,type Point,type SketchLine,type Structure} from '../../model';
import {checkEdit} from '../cad';
import {checkFramePlacement} from '../../layout/spacing';
import {rectangle,validPath} from './geometry';

export type Block={
  id:string;name:string;base:Point;frames:Structure[];panels:Drawing['panels'];devices:Drawing['inverters'];
  lines:SketchLine[];regions:Region[];dimensions:NonNullable<Drawing['dimensions']>;
};

export function captureBlock(d:Drawing,ids:string[],base:Point,name:string):Block{
  const selected=new Set(ids);
  const frames=d.structures?.filter(s=>selected.has(s.id)||s.panelsLocked&&d.panels.some(p=>p.structureId===s.id&&selected.has(p.id)))??[];
  const mounted=new Set(frames.map(s=>s.id));
  const panels=d.panels.filter(p=>selected.has(p.id)||!!p.structureId&&mounted.has(p.structureId));
  const regions=d.roof.regions?.filter(r=>selected.has(r.id))??[];
  const devices=d.inverters.filter(v=>selected.has(v.id));
  const lines=d.linework?.filter(l=>selected.has(l.id))??[];
  const members=new Set([...panels,...frames,...regions,...devices,...lines].map(o=>o.id));
  if(!members.size)throw Error('Select frames, equipment, site objects or paths to copy first.');
  const dimensions=d.dimensions?.filter(m=>m.anchors.every(a=>a.target&&members.has(a.target)))??[];
  return {id:uid(),name:name.trim().slice(0,60),base:{x:base.x,y:base.y},frames,panels,devices,lines,regions,dimensions};
}

export function outlines(b:Block){
  return [
    ...b.frames.map(f=>({points:rectangle(f.x,f.y,f.w,f.h),closed:true})),
    ...b.panels.map(p=>({points:rectangle(p.x,p.y,dimensions(p).w,dimensions(p).h),closed:true})),
    ...b.devices.map(p=>({points:rectangle(p.x,p.y,100,96),closed:true})),
    ...b.regions.map(r=>({points:r.points,closed:true})),...b.lines
  ];
}

// Each insertion is independent. Rebuild all internal references once and
// leave electrical assignments on the original equipment.
export function insertBlock(d:Drawing,b:Block,at:Point){
  const ids=new Map<string,string>();
  function fresh(id:string){
    if(!ids.has(id))ids.set(id,uid());
    return ids.get(id)!;
  }
  const shift=(p:Point)=>({x:p.x+at.x-b.base.x,y:p.y+at.y-b.base.y});
  const layers=new Set(d.layers?.map(l=>l.id));
  const names=new Set(d.structures?.map(s=>s.name));
  const frames=b.frames.map(f=>{
    let n=1,name=f.name.slice(0,50)+' copy';
    while(names.has(name))name=f.name.slice(0,50)+' copy '+(++n);
    names.add(name);
    return {...f,...shift(f),id:fresh(f.id),name,positionLocked:undefined};
  });
  const panels=b.panels.map(p=>{
    const item={...p,...shift(p),id:fresh(p.id),structureId:p.structureId?ids.get(p.structureId):undefined,
      group:p.group?fresh(p.group):undefined,layer:p.layer&&layers.has(p.layer)?p.layer:undefined,locked:false};
    if(!item.variant){
      const a=dimensions(p),z=dimensions({...p,footprint:d.footprint});
      if(a.w!==z.w||a.h!==z.h)throw Error('Choose a module with the block’s original dimensions before inserting.');
      item.footprint=d.footprint;
    }
    if(placementIssue(d.roof,{...item,...dimensions(item)}))throw Error('Keep copied panels inside the usable roof.');
    return item;
  });
  const devices=b.devices.map(p=>({...p,...shift(p),id:fresh(p.id),locked:false}));
  const lines=b.lines.map(l=>({...l,id:fresh(l.id),points:l.points.map(shift)}));
  const regions=b.regions.map(r=>({...r,id:fresh(r.id),points:r.points.map(shift),layer:r.layer&&layers.has(r.layer)?r.layer:undefined}));
  for(const l of lines)validPath(l.points,l.closed);
  for(const r of regions)validPath(r.points,true);
  const dims=b.dimensions.map(m=>({...m,id:uid(),anchors:m.anchors.map(a=>({...a,...shift(a),target:ids.get(a.target!)}))}));
  if((d.dimensions?.length??0)+dims.length>100||(d.linework?.length??0)+lines.length>300||(d.roof.regions?.length??0)+regions.length>60)
    throw Error('This copy exceeds the drawing limits for dimensions, paths or site objects.');
  const next:Drawing={...d,
    structures:frames.length?[...d.structures??[],...frames]:d.structures,
    panels:panels.length?[...d.panels,...panels]:d.panels,
    inverters:devices.length?[...d.inverters,...devices]:d.inverters,
    linework:lines.length?[...d.linework??[],...lines]:d.linework,
    dimensions:dims.length?[...d.dimensions??[],...dims]:d.dimensions,
    roof:regions.length?{...d.roof,regions:[...d.roof.regions??[],...regions]}:d.roof};
  checkEdit(d,next);
  if(frames.length)checkFramePlacement(next,new Set(frames.map(s=>s.id)));
  return {drawing:next,selected:[...frames,...panels.filter(p=>!p.structureId),...devices,...regions,...lines].map(o=>o.id)};
}
