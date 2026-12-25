import {cablePlan} from './electrical/moveCables';
import {SpatialIndex,panelLimit} from '../../../api/src/drawings/spatial';
import type {Accepted,Variant} from '../../../api/src/drawings/layout-types';
import type { Sheet } from '../../../api/src/drawings/sheet';
import type {EquipmentSelection} from '../../../api/src/projects/catalog';
import {reference} from '../../../api/src/drawings/ratings';
import type { Ratings, Climate } from '../../../api/src/drawings/ratings';
import {oriented,intersects,localRoof} from '../../../api/src/drawings/rotation';
import { type CadEntry, conflict, crossesLevel, placementIssue, type Roof } from '../../../api/src/drawings/geometry';
import { samplePanels } from '../../../../packages/designer-core/src/sample';
export type Point = { x: number; y: number };
export type Device = Point & { id: string; locked?: boolean };
type Footprint={widthMm:number;heightMm:number};
export type Panel = Device & { rotationDeg?:number; inclination?:import('../../../api/src/drawings/inclination').Inclination; variant?:Variant; layer?:string; footprint?:Footprint; landscape: boolean; flipped?:boolean; group?: string; structureId?: string };
import type {Engineering,Connection} from '../../../api/src/drawings/topology';
export type Circuit = Connection & { optimizers?:{standbyV?:number;model:string;groups:string[][]}; jumpers?:{from:string;to:string;points:Point[]}[]; id: string; name: string; panels: string[]; inverter: string | null; mppt: number; positive?:Point[]; negative?:Point[] };
export const defaultRoof = { width: 1000, height: 800, setback: 50 };
export type Structure = Point & {
  clearanceCm?:number;
  plane?:'front'|'back';
  rotationDeg?:number;
  postLayout?:import('../../../api/src/drawings/validation').PostLayout;
  showGaps?:boolean;
  positionLocked?:boolean;
  id:string; w:number; h:number; name:string; kind:string; tilt:number; azimuth:number;
  columns:number; gapX:number; gapY:number; edge:number; landscape:boolean; panelsLocked:boolean;
};
const ratingFields={
  module:['watts','voc','vmp','imp','isc','vocCoeff','vmpCoeff','systemV'],
  inverter:['acKw','maxV','minMppt','maxMppt','maxImp','maxIsc','maxKw']
} as const;
export function equipmentName(d:Pick<Drawing,'equipment'|'ratings'>,kind:keyof typeof ratingFields){
  const pin=d.equipment?.[kind];
  if(pin)return pin.label;
  const r=d.ratings??reference;
  return (ratingFields[kind].some(key=>r[key]!==reference[key])?'Manual ':'Reference ')+kind;
}
export type Anchor=Point & {target?:string;vertex?:number;fraction?:number};
export type SketchLine={id:string;closed:boolean;points:Point[]};
export type Dimension={id:string;axis?:'x'|'y';lockedCm?:number;kind:'Distance'|'Area'|'Angle';anchors:Anchor[]};
export type TrayMember={stringId:string;pole:'positive'|'negative';from?:string;to?:string;at:number;reverse:boolean};
export type CableTray={sleeveBends?:Point[];sleeveWall?:{offsetCm:number;fraction:number}[];sleeveRadiusMm?:number;id:string;name:string;a:Point;b:Point;bends?:Point[];widthMm:number;heightMm:number;baseCm:number;members:TrayMember[]};
export type SiteText=Point & {hidden?:boolean;heightCm?:number;size?:number;id:string;text:string};
export type PlanCamera={mode:'2D';x:number;y:number;width:number;height:number;angle:number};
export type SiteCamera={mode:'3D';position:[number,number,number];target:[number,number,number];zoom:number;radius:number;perspective:boolean};
export type Drawing = { views?:((PlanCamera|SiteCamera)&{name:string})[];siteTexts?:SiteText[]; cableSpecs?:import('../../../api/src/drawings/passages').CableSpec[]; installationSlack?:{dc:number;earth:number}; cableFit?:import('../../../api/src/drawings/passages').CableFit; wallPassages?:import('../../../api/src/drawings/passages').WallPassage[]; models?:import('../../../api/src/drawings/equipment-model').EquipmentModel[]; linework?:SketchLine[]; roofPlan?:import('../../../api/src/drawings/geometry').RoofPlan; cableTrays?:CableTray[]; numbering?:import('../../../api/src/drawings/numbering').Numbering; engineering?:Engineering; layout?:Accepted; cadHistory?:CadEntry[]; dimensions?:Dimension[];layers?:{id:string;name:string;hidden:boolean}[];groupNames?:Record<string,string>; footprint?:Footprint; site?:string; equipment?:EquipmentSelection; sheet?:Sheet; ratings?:Ratings; climate?:Climate; structures?:Structure[]; roof: Roof; name: string; panels: Panel[]; inverters: (Device & {name?:string;wallMount?:import('../../../api/src/drawings/geometry').WallMount})[]; strings: Circuit[] };
export const uid = () => crypto.randomUUID();
export function initialDrawing(blank = false): Drawing {
  if (blank) return { roof: { ...defaultRoof }, name: 'Untitled rooftop', panels: [], inverters: [], strings: [] };
  const panels = samplePanels('P500', uid).map(({ id, x, y }) => ({ id, x, y, landscape: false }));
  const inverter = { id: uid(), x: 1080, y: 330 };
  return { roof: { ...defaultRoof }, name: 'Reference rooftop', panels, inverters: [inverter], strings: [0, 1].map(i => ({
    id: uid(), name: 'String ' + (i + 1), panels: panels.slice(12 * i, 12 * i + 12).map(p => p.id),
    inverter: inverter.id, mppt: i + 1,
  })) };
}
export const dimensions = (p: Pick<Panel, "landscape"|"footprint">) => {
  const w=(p.footprint?.widthMm??1000)/10,h=(p.footprint?.heightMm??2000)/10;
  return p.landscape?{w:h,h:w}:{w,h};
};
export const colors = ['#097669', '#966a1c', '#8559a4', '#4679ad'];
export function fillRoof(d: Drawing): Drawing {
  const panels = [...d.panels];
  const obstacles = new SpatialIndex([
    ...panels.map(p => ({ ...p, ...dimensions(p) })),
    ...d.inverters.map(p => ({ ...p, w: 100, h: 96 })),
  ]);
  const { width, height, setback, boundary, gap=10, landscape=false } = d.roof;
  const { w,h } = dimensions({landscape,footprint:d.footprint});
  const xs = boundary?.map(p=>p.x) ?? [0,width];
  const ys = boundary?.map(p=>p.y) ?? [0,height];
  const right = Math.max(...xs)-setback, bottom = Math.max(...ys)-setback;
  for (let y=Math.min(...ys)+setback; y+h<=bottom && panels.length<panelLimit; y+=h+gap) {
    for (let x=Math.min(...xs)+setback; x+w<=right && panels.length<panelLimit; x+=w+gap) {
      if (obstacles.some({x,y,w,h},p => x < p.x+p.w+gap && x+w+gap > p.x && y < p.y+p.h+gap && y+h+gap > p.y,gap,gap)) continue;
      if (placementIssue(d.roof,{x,y,w,h})) continue;
      panels.push({ id: uid(), x, y, landscape, footprint:d.footprint });
    }
  }
  return { ...d, panels };
}
export type LayoutCheck={
  kind:'unwired'|'step'|'overlap'|'boundary'|'exclusion'|'frame'|'string'|'empty'|'dimension'|'mount'|'cable';
  text:string;
  ids:string[];
  reference?:string;
  pairs?:number;
  cable?:'lead'|'link'|'feed';
};
export function layoutChecks(d: Drawing) {
  const issues:LayoutCheck[]=[];
  const wired = new Set(d.strings.flatMap(s => s.panels));
  const loose = d.panels.filter(p => !wired.has(p.id)).map(p=>p.id);
  if (loose.length) issues.push({kind:'unwired',ids:loose,text:loose.length+' unassigned module'+(loose.length===1?'':'s')});
  const index=new SpatialIndex<ReturnType<typeof oriented>&{id:string;n:number}>();
  const frames=new Map(d.structures?.map(s=>[s.id,{s,roof:localRoof(d.roof,s)}]));
  d.panels.forEach((p,i) => {
    const { w,h } = dimensions(p);
    const frame=frames.get(p.structureId??''),body=frame?.s??{...p,w,h},roof=frame?.roof??localRoof(d.roof,body);
    const issue = placementIssue(roof,{x:p.x,y:p.y,w,h});
    const name='Module '+(i+1);
    if(issue==='boundary')issues.push({kind:issue,ids:[p.id],text:name+' crosses the '+roof.setback+' cm roof setback.'});
    if(issue==='step')issues.push({kind:issue,ids:[p.id],text:name+' crosses a roof step. Move it onto one level.'});
    const zone=issue?conflict(roof,{...p,w,h}):undefined;
    if(zone||issue==='exclusion')issues.push({kind:'exclusion',ids:[p.id],reference:zone?.id,text:zone?
      name+' · '+zone.kind+' · '+zone.name+' · '+zone.margin+' cm setback':
      name+' enters an exclusion zone or its clearance.'});
    const box={...oriented({x:p.x,y:p.y,w,h},body),id:p.id,n:i+1};
    let clash:LayoutCheck|undefined;
    index.some(box,q=>{
      if(!intersects(box,q))return false;
      if(!clash)clash={kind:'overlap',ids:[p.id,q.id],text:name+' overlaps module '+q.n+'.',pairs:1};
      else clash.pairs=(clash.pairs??1)+1;
      return false;
    });
    if(clash){
      if((clash.pairs??1)>1)clash.text=name+' overlaps '+clash.pairs+' modules.';
      issues.push(clash);
    }
    index.add(box);
  });
  for(const s of d.structures??[]) {
    const members=d.panels.filter(p=>p.structureId===s.id);
    if(crossesLevel(frames.get(s.id)!.roof,s))issues.push({kind:'step',ids:[s.id],text:s.name+' crosses a roof step. Keep the frame on one level.'});
    if(!members.length)issues.push({kind:'frame',ids:[s.id],text:s.name+' has no modules'});
    if(members.some(p=>p.x<s.x+s.edge || p.y<s.y+s.edge || p.x+dimensions(p).w>s.x+s.w-s.edge || p.y+dimensions(p).h>s.y+s.h-s.edge))
      issues.push({kind:'frame',ids:[s.id],text:s.name+' has modules outside its usable area'});
  }
  d.strings.forEach(s => {
    if (!s.panels.length) issues.push({kind:'string',ids:[s.id],text:s.name+' has no modules'});
    if (!s.inverter) issues.push({kind:'string',ids:[s.id],text:s.name+' needs an inverter input'});
  });
  if (!d.panels.length)issues.push({kind:'empty',ids:[],text:'Place a module to start the layout'});
  return issues;
}
// Retain the compact counts used by the single-line diagram and reports.
export function findings(d:Drawing){
  const all=layoutChecks(d);
  const issues=all.filter(i=>i.kind!=='overlap'&&i.kind!=='boundary'&&(i.kind!=='exclusion'||i.reference)).map(i=>i.text);
  const outside=all.filter(i=>i.kind==='boundary').length;
  const excluded=all.filter(i=>i.kind==='exclusion').length;
  const pairs=all.reduce((n,i)=>n+(i.pairs??0),0);
  if(outside)issues.push(outside+' module(s) cross the roof setback');
  if(excluded)issues.push(excluded+' module(s) enter an exclusion zone or its clearance');
  if(pairs)issues.push(pairs+' overlapping module pair(s)');
  return issues;
}
export function removeObjects(d: Drawing, ids: string[]): Drawing {
  const removing=new Set(ids);
  const linework=d.linework?.filter(r=>!removing.has(r.id));
  const roof=d.roof.regions?.some(r=>removing.has(r.id))?
    {...d.roof,regions:d.roof.regions.filter(r=>!removing.has(r.id))}:d.roof;
  if(![...d.panels,...d.inverters,...d.structures??[],...d.strings].some(v=>removing.has(v.id)))return {...d,roof,linework};
  return { ...d,roof,linework, structures:d.structures?.filter(s=>!ids.includes(s.id)),
    panels: d.panels.filter(p => !ids.includes(p.id)).map(p=>p.structureId && ids.includes(p.structureId)?{...p,structureId:undefined}:p), inverters: d.inverters.filter(i => !ids.includes(i.id)),
    strings: d.strings.filter(s => !ids.includes(s.id)).map(s => ({ ...s, panels: s.panels.filter(id => !ids.includes(id)), ...(s.inverter && ids.includes(s.inverter) ? {inverter:null,port:undefined,combiner:undefined,positive:undefined,negative:undefined} : {}) })) };
}
export function moveObjects(d: Drawing, ids: string[], delta: Point): Drawing {
  return prepareObjectMove(d,ids).at(delta);
}

export function fixedFrame(d:Drawing,ids:ReadonlySet<string>){
  const fixed=d.structures?.filter(s=>s.positionLocked);
  if(!fixed?.length)return;
  const parents=new Set(d.panels.filter(p=>ids.has(p.id)).map(p=>p.structureId));
  return fixed.find(s=>ids.has(s.id)||parents.has(s.id));
}

// Also guard edits that rebuild coordinates without a drag, such as numeric alignment.
export function movesFixedFrame(d:Drawing,next:Drawing){
  const fixed=new Map(d.structures?.filter(s=>s.positionLocked).map(s=>[s.id,s]));
  if(!fixed.size)return false;
  if(next.structures?.some(s=>{
    const before=fixed.get(s.id);
    return before&&(before.x!==s.x||before.y!==s.y);
  }))return true;
  if(next.panels===d.panels)return false;
  const held=new Map(d.panels.filter(p=>p.structureId&&fixed.has(p.structureId)).map(p=>[p.id,p]));
  return next.panels.some(p=>{
    const before=held.get(p.id);
    return before&&(before.x!==p.x||before.y!==p.y);
  });
}

export function prepareObjectMove(d:Drawing,ids:string[],followLocks=true) {
  const moving=new Set(ids);
  const links=new Map<string,string[]>();
  function link(a:string,b:string){
    if(!links.has(a))links.set(a,[]);
    links.get(a)!.push(b);
  }
  for(const p of d.panels)if(p.structureId)link(p.structureId,p.id);
  const attached=new Set(d.structures?.filter(s=>s.panelsLocked).map(s=>s.id));
  for(const p of d.panels)if(p.structureId&&attached.has(p.structureId))link(p.id,p.structureId);
  if(followLocks)for(const m of d.dimensions??[]){
    if(m.lockedCm==null)continue;
    const [a,b]=m.anchors;
    if(a.target&&b.target){link(a.target,b.target);link(b.target,a.target);}
  }
  // Set iteration visits each newly linked object exactly once, even in a cycle.
  for(const id of moving)for(const other of links.get(id)??[])moving.add(other);
  const fixed=fixedFrame(d,moving);
  const cables=cablePlan(d,moving);
  function at(delta:Point):Drawing {
    if(fixed||!delta.x&&!delta.y)return d;
    const move = <T extends Device>(p: T) => moving.has(p.id) ? { ...p, x: p.x + delta.x, y: p.y + delta.y } : p;
    const translate=<T extends {id:string;points:Point[]}>(p:T)=>moving.has(p.id)?
      {...p,points:p.points.map(q=>({x:q.x+delta.x,y:q.y+delta.y}))}:p;
    const roof=d.roof?.regions?.some(r=>moving.has(r.id))?{...d.roof,regions:d.roof.regions.map(translate)}:d.roof;
    const linework=d.linework?.some(l=>moving.has(l.id))?d.linework.map(translate):d.linework;
    return { ...d, roof,linework,structures:d.structures?.map(move), panels: d.panels.map(move), inverters: d.inverters.map(move), strings:cables(delta) };
  }
  return {moving,at,fixed};
}
