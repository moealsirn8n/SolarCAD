import {SpatialIndex,panelLimit} from '../../../../api/src/drawings/spatial';
import {placementIssue,type Roof} from '../../../../api/src/drawings/geometry';
import {dimensions,type Drawing,type Point} from '../model';
import {equipment,size} from '../cad/cad';
import {roofBox,sizeRoof} from '../cad/roofGeometry';

export type Box=Point & {w:number;h:number};
export const defaults={rows:2,columns:4,gapX:10,gapY:10,landscape:false,flipped:false,mount:true,alternate:false};
export type Options=typeof defaults;
export type Slot=Box & {invalid:boolean;flipped:boolean;landscape:boolean};
export function grid(d:Drawing,o:Options,area:Box,fill:boolean,region?:string){
  if(fill&&(area.w<=0||area.h<=0))return [];
  const {w,h}=dimensions({...o,footprint:d.footprint});
  const dx=w+o.gapX,dy=h+o.gapY;
  const cols=fill?Math.floor((area.w+o.gapX+1e-7)/dx):o.columns;
  const rows=fill?Math.floor((area.h+o.gapY+1e-7)/dy):o.rows;
  const slots:Slot[]=[];
  const occupied=new SpatialIndex(equipment(d).map(p=>({...p,...size(p)})));
  const face=d.roof.regions?.find(f=>f.id===region);
  if(!fill&&cols*rows>10000)return [];
  // Limit work for unusually small equipment on large polygons and stop once the drawing is full.
  const maxChecks=36000;
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    if(r*cols+c>=maxChecks)return slots;
    const x=area.x+c*dx,y=area.y+r*dy;
    const rect={x,y,w,h};
    const invalid=!!placementIssue(d.roof,rect)||!!(face&&placementIssue({...d.roof,boundary:face.points,setback:face.margin},rect,true))||
      occupied.some(rect,p=>x<p.x+p.w&&x+w>p.x&&y<p.y+p.h&&y+h>p.y);
    if(!fill||!invalid)slots.push({...rect,invalid,landscape:o.landscape,flipped:o.flipped!==(o.alternate&&r%2===1)});
    if(slots.length>panelLimit) return slots;
  }
  return slots;
}

export const roofDimensions=(roof:Roof)=>{
  const box=roofBox(roof);
  return [box.width,box.height].map(n=>Number((n*10).toFixed(2))).join(' × ')+' mm';
};

// Keep the top-left survey point and both setbacks. Grow only the edges that need it.
export function growRoof(roof:Roof,right:number,bottom:number){
  const box=roofBox(roof);
  if(!box.rectangle)return roof;
  let next=roof;
  const width=right+roof.setback-box.left,height=bottom+roof.setback-box.top;
  // Round outward to a whole millimetre while avoiding a spurious millimetre from floating-point error.
  const outward=(v:number)=>Math.max(v,Math.ceil(v*10-1e-7)/10);
  if(width>box.width+1e-7)next=sizeRoof(next,'width',outward(width));
  if(height>box.height+1e-7)next=sizeRoof(next,'height',outward(height));
  return next;
}

export function previewGrid(d:Drawing,o:Options,area:Box,fill:boolean,region:string,expand:boolean){
  const current=grid(d,o,area,fill,region);
  const fits=current.filter(p=>!p.invalid).length;
  const original={slots:current,fits,roof:d.roof,issue:''};
  if(d.roofPlan||d.roof.regions?.some(f=>f.detached)||!expand||fill||region||fits===current.length||current.length>panelLimit||!roofBox(d.roof).rectangle)return original;
  const last=current.at(-1);
  if(!last)return original;
  try{
    const roof=growRoof(d.roof,last.x+last.w,last.y+last.h);
    if(roof===d.roof)return original;
    const slots=grid({...d,roof},o,area,false);
    return {slots,fits,roof,issue:''};
  }catch(error){return {...original,issue:(error as Error).message};}
}
