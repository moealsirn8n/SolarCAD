import {reference} from './ratings';
import {validateSave} from './validation';
import type {versions} from './schema';

export function present(row:typeof versions.$inferSelect){
  const d=validateSave({drawing:row.snapshot,version:row.version}).drawing;
  const ratings=d.ratings??reference;
  return {version:row.version,name:d.name,label:row.label,saved:row.created,modules:d.panels.length,
    dc:d.panels.reduce((n,p)=>n+(p.variant?.watts??ratings.watts),0)/1000,
    ac:d.inverters.length*ratings.acKw,strings:d.strings.length,
    outline:d.roof.boundary??[{x:0,y:0},{x:d.roof.width,y:0},{x:d.roof.width,y:d.roof.height},{x:0,y:d.roof.height}],
    exclusions:d.roof.exclusions??[],north:d.roof.north??0,
    panels:d.panels.map(p=>{
      const w=(p.footprint?.widthMm??1000)/10,h=(p.footprint?.heightMm??2000)/10;
      return {x:p.x,y:p.y,w:p.landscape?h:w,h:p.landscape?w:h};
    }),inverters:d.inverters.map(({x,y,name})=>({x,y,...(name?{name}:{})}))};
}
export type Presentation=ReturnType<typeof present>;

