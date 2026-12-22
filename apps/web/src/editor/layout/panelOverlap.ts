import {dimensions,type Drawing,type Panel} from '../model';
import {checkEdit} from '../cad/cad';
import {placementIssue} from '../../../../api/src/drawings/geometry';
import {intersects,localRoof,oriented} from '../../../../api/src/drawings/rotation';
import {SpatialIndex} from '../../../../api/src/drawings/spatial';

// Changing module type can leave the previous grid pitch in the drawing.
// Work in each frame's local coordinates, independently of true north.
export function overlappingFrames(d:Drawing){
  const index=new SpatialIndex(d.panels.map(p=>({...p,...dimensions(p)})));
  const ids=new Set<string>();
  for(const p of d.panels){
    if(!p.structureId||ids.has(p.structureId))continue;
    const rect={...p,...dimensions(p)};
    if(index.some(rect,q=>q.id!==p.id&&q.structureId===p.structureId&&intersects(oriented(rect),oriented(q))))
      ids.add(p.structureId);
  }
  return ids;
}

export function repairPanelGrid(d:Drawing,ids=overlappingFrames(d)){
  if(!ids.size)return d;
  const replacements=new Map<string,Panel>();
  const structures=d.structures?.map(f=>{
    if(!ids.has(f.id))return f;
    const items=d.panels.filter(p=>p.structureId===f.id);
    if(f.positionLocked||items.some(p=>p.locked))throw Error('Unlock '+f.name+' and its panels first.');
    const {w,h}=dimensions(items[0]);
    const xs=[...new Set(items.map(p=>p.x))].sort((a,b)=>a-b);
    const ys=[...new Set(items.map(p=>p.y))].sort((a,b)=>a-b);
    if(xs.length!==f.columns||xs.length*ys.length!==items.length||
      new Set(items.map(p=>p.x+','+p.y)).size!==items.length||
      items.some(p=>dimensions(p).w!==w||dimensions(p).h!==h))
      throw Error(f.name+' has an irregular layout. Adjust its panel spacing manually.');
    function spread(values:number[],size:number,gap:number,center:number){
      const offsets=[0];
      for(let i=1;i<values.length;i++){
        const pitch=values[i]-values[i-1];
        offsets.push(offsets[i-1]+(pitch<size-1e-7?size+gap:pitch));
      }
      const span=offsets[offsets.length-1]+size;
      return {span,positions:new Map(values.map((v,i)=>[v,center-span/2+offsets[i]]))};
    }
    const cols=spread(xs,w,f.gapX,f.x+f.w/2),rows=spread(ys,h,f.gapY,f.y+f.h/2);
    const dw=Math.max(0,cols.span+2*f.edge-f.w),dh=Math.max(0,rows.span+2*f.edge-f.h);
    const frame={...f,x:f.x-dw/2,y:f.y-dh/2,w:f.w+dw,h:f.h+dh};
    const roof=localRoof(d.roof,frame);
    for(const p of items){
      const next={...p,x:cols.positions.get(p.x)!,y:rows.positions.get(p.y)!};
      const rect={...next,w,h};
      if(placementIssue(roof,rect)||d.inverters.some(v=>intersects(oriented(rect,frame),oriented({...v,w:100,h:96}))))
        throw Error('Insufficient clearance around '+f.name+'. Adjust frame spacing or position first.');
      replacements.set(p.id,next);
    }
    return frame;
  });
  const next={...d,structures,panels:d.panels.map(p=>replacements.get(p.id)??p)};
  checkEdit(d,next);
  if([...overlappingFrames(next)].some(id=>ids.has(id)))throw Error('Some panels still overlap. Check the affected structures.');
  return next;
}
