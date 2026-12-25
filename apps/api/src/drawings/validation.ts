import {specKeys,jacketPalette,earthIssue,passageIssue,passageOwners} from './passages';
import {cabinetPaths} from './plan-geometry';
import {alignBoards} from './boardMount';
import {siteSolids,locateMount} from './solar';
import {validMesh} from './equipment-model';
import {attachmentBytes} from '../projects/attachments';
import {lane,samePoint,trayError} from './trayGeometry';
import {minMountHeight,maxMountHeight} from './mounting';
import {maxTrackers} from '../projects/equipment-types';
import {panelLimit} from './spatial';
import {engineering,terminal} from './engineering-schema';
import {networkError,trackerCount} from './topology';
import {mounts,orientations} from './layout-types';
import {selection} from '../projects/catalog';
import {BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {symbols,reconcile} from './sheet';
import {ratingError} from './ratings';
import {invalidDistanceLock} from './plan-geometry';
import {buildingIssue,simplePolygon,kinds,cadActions} from './geometry';

const id = z.string().uuid();
const position = z.number().min(-10000).max(10000);
const drawnObject = z.object({ id, x: position, y: position, locked: z.boolean().optional() });
const bends=z.array(z.object({x:position,y:position})).max(64).optional();
const polygon = z.array(z.object({ x: position, y: position })).min(3).max(60).refine(simplePolygon);
const gap=z.number().min(0).max(10000);
const extent=z.number().positive().max(20000);
const clearanceCm=z.number().min(minMountHeight).max(maxMountHeight).optional();
const postLayout=z.object({
  frontCount:z.number().int().min(1).max(20),
  front:z.enum(['top','right','bottom','left']),
  posts:z.array(z.object({
    x:z.number().min(0).max(1),y:z.number().min(0).max(1),
    widthMm:z.number().min(10).max(500),depthMm:z.number().min(10).max(500),
    wallMm:z.number().positive().max(100).optional()
  })).min(2).max(40)
});
export type PostLayout=z.infer<typeof postLayout>;
const structure=z.object({
  rotationDeg:z.number().min(0).max(360).optional(),
  postLayout:postLayout.optional(),
  clearanceCm,plane:z.enum(['front','back']).optional(),showGaps:z.boolean().optional(),positionLocked:z.boolean().optional(),
  id,x:position,y:position,w:extent,h:extent,name:z.string().trim().min(1).max(60),kind:z.string().trim().min(1).max(60),
  tilt:z.number().min(0).max(90),azimuth:z.number().min(0).max(360),columns:z.number().int().min(1).max(100),
  gapX:gap,gapY:gap,edge:gap,landscape:z.boolean(),panelsLocked:z.boolean()
});
const rating=z.number().min(0.001).max(100000);
const coefficient=z.number().min(-1).max(0).optional();
const ratings=z.object({
  watts:rating,voc:rating,vmp:rating,imp:rating,isc:rating,systemV:rating.optional(),
  vocCoeff:coefficient,vmpCoeff:coefficient,acKw:rating,maxV:rating,
  minMppt:rating.optional(),maxMppt:rating.optional(),maxImp:rating.optional(),
  maxIsc:rating.optional(),maxKw:rating.optional()
}).refine(r=>!ratingError(r));
const sheetCoord=z.number().min(0).max(60000);
const point=z.object({x:sheetCoord,y:sheetCoord});
const line=z.string().max(120);
const sheet=z.object({
  title:line,company:line,number:line,author:line,notes:z.string().max(500),
  parts:z.array(z.object({id,kind:z.enum(symbols),name:line,detail:z.string().max(240)})).max(100),
  links:z.array(z.object({id,from:id,to:id,label:line})).max(200),
  positions:z.array(point.extend({id})).max(250),
  routes:z.array(z.object({id:line,cable:line,points:z.array(point).max(20)})).max(300)
});
const mm=z.number().min(100).max(10000);
const footprint=z.object({widthMm:mm,heightMm:mm}).optional();
const anchor=z.object({x:position,y:position,target:id.optional(),fraction:z.number().min(0).max(1).optional(),vertex:z.number().int().min(0).max(59).optional()});
const title=z.string().trim().min(1).max(60);
const region=z.object({wallSupport:z.union([z.literal('deck'),id]).optional(),baseOffset:gap.optional(),detached:z.boolean().optional(),id,name:title,kind:z.enum(kinds),points:polygon,height:gap,margin:gap,tilt:z.number().min(0).max(89),azimuth:z.number().min(0).max(360),layer:id.optional()});
export const settings=z.object({
  clearanceCm,
  surface:z.union([id,z.literal('roof'),z.literal('all')]),orientation:z.enum(orientations),mount:z.enum(mounts),
  objective:z.enum(['Panels','DC capacity','Shade-aware']),
  target:z.int().min(1).max(panelLimit).optional(),maxShade:z.number().min(0).max(100).optional(),gapX:gap,gapY:gap,edge:gap,alternate:z.boolean(),
  tilt:z.number().min(0).max(89),azimuth:z.number().min(0).max(360),
  secondary:z.object({id,version:z.int().positive()}).optional()
});
const variant=z.object({id,technology:z.string().max(100).optional(),version:z.int().positive(),label:z.string().max(210),watts:rating,voc:rating,vmp:rating,imp:rating,isc:rating,systemV:rating,vocCoeff:z.number().min(-1).max(0),vmpCoeff:coefficient});
const accepted=z.object({id,version:z.int().nonnegative(),option:z.int().min(0).max(1),options:settings,added:z.array(id).max(panelLimit),
  structures:z.array(id).max(500),usable:z.number().nonnegative(),kw:z.number().nonnegative(),excluded:z.array(z.string().max(110)).max(80),
  approximate:z.boolean(),limit:z.int(),checks:z.int(),tries:z.int(),limited:z.boolean()});
const trayPoint=z.object({x:position,y:position});
const cableTray=z.object({
  sleeveBends:z.array(trayPoint).max(60).optional(),
  sleeveWall:z.array(z.object({offsetCm:position,fraction:z.number().min(0).max(1)})).max(60).optional(),
  sleeveRadiusMm:z.number().min(5).max(200).optional(),
  id,name:title,a:trayPoint,b:trayPoint,bends:z.array(trayPoint).max(60).optional(),widthMm:z.number().min(60).max(2000),heightMm:z.number().min(40).max(1000),
  baseCm:z.number().min(0).max(1000),
  members:z.array(z.object({stringId:id,pole:z.enum(['positive','negative']),from:id.optional(),to:id.optional(),
    at:z.int().min(1).max(61),reverse:z.boolean()})).min(1).max(32)
});
const planDistance=z.number().positive().max(100000);
const opacity=z.number().min(0).max(1);
const planLayer=z.object({
  name:z.string().trim().min(1).max(128),hidden:z.boolean(),locked:z.boolean(),opacity,
  paths:z.array(z.object({closed:z.boolean(),text:z.string().max(120).optional(),
    points:z.array(trayPoint).min(1).max(512)})).max(3000)
});
const roofPlan=z.object({
  imageRotationDeg:z.number().min(0).max(360).optional(),cadRotationDeg:z.number().min(0).max(360).optional(),
  imageOffset:trayPoint.optional(),paper:z.boolean().optional(),enhance:z.boolean().optional(),
  png:z.base64().min(60).max(900000).optional(),page:z.int().positive(),source:z.enum(['image','dwg','dxf']).optional(),
  opacity:opacity.optional(),locked:z.boolean().optional(),layers:z.array(planLayer).max(100).optional(),
  width:z.number().positive().max(10000),height:z.number().positive().max(10000),
  hidden:z.boolean().optional(),reference:planDistance,expected:planDistance,measured:planDistance
}).refine(p=>Math.abs(p.expected-p.measured)<=p.expected*.01).refine(p=>{
  const paths=p.layers?.flatMap(l=>l.paths)??[];
  if(paths.length>3000||paths.reduce((sum,x)=>sum+x.points.length,0)>16000)return false;
  return p.source==='dwg'||p.source==='dxf'?paths.length>0:!!p.png;
});
const opening=z.object({edge:z.int().min(0).max(499),alongM:z.number().min(0).max(300),heightM:z.number().min(0).max(20000)});
const viewNumber=z.number().min(-1e8).max(1e8);
const viewScale=z.number().positive().max(1e8);
const cameraVector=z.tuple([viewNumber,viewNumber,viewNumber]);
export const drawing = z.object({
  views:z.array(z.discriminatedUnion('mode',[
    z.object({mode:z.literal('2D'),name:z.string().trim().min(1).max(48),
      x:viewNumber,y:viewNumber,width:viewScale,height:viewScale,angle:viewNumber}),
    z.object({mode:z.literal('3D'),name:z.string().trim().min(1).max(48),position:cameraVector,
      target:cameraVector,zoom:viewScale,radius:viewScale,perspective:z.boolean()})
  ])).max(30).optional(),
  cableSpecs:z.array(z.object({key:z.string().min(1).max(200),area:z.number().min(.01).max(2500).optional(),
    od:z.number().min(.1).max(200).optional(),
    color:z.string().max(24).refine(v=>Object.hasOwn(jacketPalette,v)||/^#[0-9A-F]{6}$/.test(v)).optional()
  })).max(10000).optional(),
  installationSlack:z.object({dc:z.number().min(0).max(1000),earth:z.number().min(0).max(1000)}).optional(),
  cableFit:z.object({anchors:z.array(z.object({structure:id,u:z.number().min(0).max(1),v:z.number().min(0).max(1)})).max(500).optional(),order:z.array(id).max(500).optional(),routes:z.array(z.object({feed:z.string().max(90),points:z.array(trayPoint).max(64).optional(),trayId:id.optional(),reverse:z.boolean().optional()})).max(500).optional(),area:z.union([z.literal(4),z.literal(6)]),earthArea:z.union([z.literal(4),z.literal(6)]),
    od4:z.number().min(2.26).max(200),od6:z.number().min(2.77).max(200),earthOD:z.number().min(2.26).max(200),
    wall:z.number().positive().max(100),gap:z.number().min(0).max(100),fill:z.number().min(1).max(100),inverter:id.optional()}).optional(),
  wallPassages:z.array(z.object({owner:z.string().min(1).max(200),wallId:z.union([id,z.literal('deck')]),
    sleeve:z.object({id,holeMm:z.number().positive().max(2000),sleeveMm:z.number().positive().max(2000),reverse:z.boolean()}).optional(),
    occurrence:z.int().min(0).max(4095),entry:opening,exit:opening})).max(400).optional(),
  roofPlan:roofPlan.optional(),
  cableTrays:z.array(cableTray).max(100).optional(),
  numbering:z.object({prefix:z.string().regex(/^[a-zA-Z0-9_-]{0,8}$/),start:z.int().min(0).max(99999),digits:z.int().min(1).max(5),order:z.enum(['Drawing','Rows','Columns'])}).optional(),
  engineering:engineering.optional(), layout:accepted.optional(),
  cadHistory:z.array(z.object({action:z.enum(cadActions),time:z.number().int().nonnegative().max(8640000000000000),
    added:z.number().int().min(0).max(panelLimit),removed:z.number().int().min(0).max(panelLimit),modified:z.number().int().min(0).max(panelLimit)})).max(60).optional(),
  layers:z.array(z.object({id,name:title,hidden:z.boolean()})).max(50).optional(),
  groupNames:z.record(id,title).optional(),
  siteTexts:z.array(z.object({id,hidden:z.boolean().optional(),heightCm:position.optional(),size:z.number().min(8).max(96).optional(),text:z.string().trim().min(1).max(100),x:position,y:position})).max(200).optional(),
  linework:z.array(z.object({id,closed:z.boolean(),points:z.array(trayPoint).min(2).max(60)})
    .refine(p=>(!p.closed||simplePolygon(p.points))&&p.points.every((v,i)=>!i||Math.hypot(v.x-p.points[i-1].x,v.y-p.points[i-1].y)>.00001))).max(300).optional(),
  dimensions:z.array(z.object({id,axis:z.enum(['x','y']).optional(),lockedCm:z.number().min(0).max(30000).optional(),kind:z.enum(['Distance','Area','Angle']),anchors:z.array(anchor).min(2).max(60)}).refine(m=>m.kind==='Distance'?m.anchors.length===2:m.kind==='Angle'?m.anchors.length===3:m.anchors.length>=3)).max(100).optional(),
  models:z.array(z.object({key:z.string().min(1).max(150),file:z.string().min(1).max(160),
    unit:z.enum(['mm','m']),turn:z.int().min(0).max(3),data:z.string().max(667000)})
    .refine(validMesh)).max(6).refine(list=>new Set(list.map(m=>m.key)).size===list.length&&
      list.reduce((sum,m)=>sum+m.data.length,0)<=1400000).optional(),
  footprint,site:id.optional(),equipment:selection.optional(),
  sheet:sheet.optional(),
  ratings:ratings.optional(),
  climate:z.object({coldC:z.number().min(-100).max(25),hotC:z.number().min(25).max(120)}).optional(),
  roof: z.object({
    buildingHeightM:z.number().min(0).max(1000).optional(),
    regions:z.array(region).max(60).optional(),loosePanelAzimuth:z.number().min(0).max(360).optional(),north:z.number().min(0).max(360).optional(),
    origin:z.object({x:position,y:position}).optional(),
    boundary: polygon.optional(),
    exclusions: z.array(polygon).max(20).optional(),
    clearance: z.number().min(0).max(10000).optional(),
    gap: z.number().min(0).max(10000).optional(),
    landscape: z.boolean().optional(),
    width:z.number().positive().max(10000),height:z.number().positive().max(10000),setback:z.number().nonnegative()}).refine(r=>r.boundary || 2*r.setback<Math.min(r.width,r.height)).default({width:1000,height:800,setback:50}),
  name: z.string().trim().min(1).max(80),
  structures:z.array(structure).max(500).optional(),
  panels: z.array(drawnObject.extend({
    inclination:z.object({tilt:z.number().min(0).max(90).optional(),reverse:z.boolean()}).optional(),
    rotationDeg:z.number().min(0).max(360).optional(),variant:variant.optional(),layer:id.optional(),footprint,structureId:id.optional(), flipped:z.boolean().optional(), landscape: z.boolean(), group: id.optional() })).max(panelLimit),
  inverters: z.array(drawnObject.extend({name:z.string().trim().min(1).max(40).optional(),wallMount:z.object({
      wallId:z.union([id,z.literal('deck')]),edge:z.int().min(0).max(59),
      alongM:z.number().min(0).max(300),heightM:z.number().min(.1).max(1000)
    }).optional()})).max(50),
  strings: z.array(z.object({ id,
    optimizers:z.object({standbyV:z.number().min(.001).max(100000).optional(),model:z.string().trim().min(1).max(210),groups:z.array(z.array(id).min(1).max(2)).min(1).max(500)}).optional(),
    jumpers:z.array(z.object({from:id,to:id,points:z.array(z.object({x:position,y:position})).max(32)})).max(499).optional(), port:z.int().min(1).max(32).optional(), combiner:terminal.optional(), positive:bends, negative:bends, name: z.string().min(1).max(60), panels: z.array(id).max(500), inverter: id.nullable(), mppt: z.number().int().min(1).max(maxTrackers) })).max(100),
});
const input = z.object({ revision:z.boolean().optional(), version: z.number().int().nonnegative(), drawing });

export function validateSave(raw:unknown){
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new BadRequestException({message:'Invalid drawing',
      fields:parsed.error.issues.slice(0,20).map(i=>({path:i.path.join('.'),message:i.message}))});
    const { version, drawing: doc } = parsed.data;
    const issue=buildingIssue(doc.roof);
    if(issue)throw new BadRequestException(issue);
    if(doc.inverters.some(i=>i.wallMount)){
      const solids=siteSolids(doc.roof);
      for(const inv of doc.inverters)if(inv.wallMount){
        const at=locateMount(solids,inv.wallMount,doc.equipment);
        if(!at||at.maxHeight+1e-7<inv.wallMount.heightM||Math.hypot(at.x-inv.x,at.y-inv.y)>.01)
          throw new BadRequestException('Check the inverter wall position and height.');
      }
    }
    if(doc.roofPlan?.png)attachmentBytes('roof-plan.png',doc.roofPlan.png);
    if(doc.panels.some(p=>p.variant?!p.footprint:(p.footprint?.widthMm!==doc.footprint?.widthMm||p.footprint?.heightMm!==doc.footprint?.heightMm)))
      throw new BadRequestException('Inconsistent module dimensions');
    if(doc.strings.some(s=>s.mppt>trackerCount(doc)))throw new BadRequestException("Tracker unavailable");
    if([...doc.panels,...doc.roof.regions??[]].some(p=>p.layer&&!doc.layers?.some(l=>l.id===p.layer)))throw new BadRequestException('Unknown drawing layer');
    const assignedRuns=new Set<string>();
    const mounted=new Map(doc.panels.map(p=>[p.id,p.structureId]));
    const circuits=new Map(doc.strings.map(s=>[s.id,s]));
    for(const tray of doc.cableTrays??[]){
      if(trayError(tray)||
         tray.widthMm<30*tray.members.length+20)throw new BadRequestException('Invalid cable tray dimensions');
      for(const [slot,member] of tray.members.entries()){
        const s=circuits.get(member.stringId);
        const {from,to,pole,at}=member;
        const key=member.stringId+'/'+(from??pole);
        const bends=from?s?.jumpers?.find(j=>j.from===from&&j.to===to)?.points:s?.[pole];
        const route=lane(tray,slot);
        if(!s||!bends||at+route.length>=bends.length||assignedRuns.has(key)||
          route.some((p,i)=>!samePoint(p,bends[at+i]))||
          (from?pole!=='positive'||!to||!mounted.get(from)||!mounted.get(to)||mounted.get(from)===mounted.get(to):
            !!to||!s.inverter||!mounted.get(s.panels[pole==='positive'?s.panels.length-1:0])))
          throw new BadRequestException('Invalid shared cable tray membership');
        assignedRuns.add(key);
      }
    }
    if(doc.cableSpecs?.length){
      const keys=specKeys(doc,cabinetPaths(doc).map(c=>c.feed));
      for(const v of doc.cableSpecs)if(!keys.delete(v.key)||(!v.area&&!v.color&&!v.od)||
        (v.od&&v.area&&Math.PI*v.od*v.od/4<v.area))
        throw new BadRequestException('Invalid cable selection or outside diameter.');
    }
    const earthError=earthIssue(doc);
    if(earthError)throw new BadRequestException(earthError);
    if(doc.wallPassages?.length){
      const problem=passageIssue(doc.wallPassages,siteSolids(doc.roof),passageOwners(doc,cabinetPaths(doc).map(f=>f.feed)));
      if(problem)throw new BadRequestException(problem);
    }
    if(invalidDistanceLock(doc))throw new BadRequestException('Unlock the fixed dimension before changing its distance.');
    const ids = [...doc.siteTexts??[],...doc.linework??[],...doc.cableTrays??[],...doc.layers??[],...doc.dimensions??[],...doc.roof.regions??[],...doc.structures??[], ...doc.panels, ...doc.inverters, ...doc.strings].map(obj => obj.id);
    const e=doc.engineering;
    if(e)ids.push(...[...e.boards??[],...e.combiners,...e.conductors,...e.equipment].map(c=>c.id));
    if(doc.engineering){
      try{doc.engineering=alignBoards(doc.roof,doc.engineering);}
      catch(e){throw new BadRequestException((e as Error).message);}
    }
    const error=networkError(doc);
    if(error)throw new BadRequestException(error);
    if(doc.sheet){
      const t=doc.sheet;
      ids.push(...t.parts.map(p=>p.id),...t.links.map(l=>l.id));
      const valid=reconcile(t,doc);
      if(valid.links.length!==t.links.length||valid.positions.length!==t.positions.length||valid.routes.length!==t.routes.length||
        new Set(t.links.map(l=>[l.from,l.to].sort().join('/'))).size!==t.links.length||
        new Set(t.positions.map(p=>p.id)).size!==t.positions.length||new Set(t.routes.map(r=>r.id)).size!==t.routes.length)
        throw new BadRequestException('Invalid diagram connections');
    }
    // Panel groups are a selection aid and can span multiple physical frames.
    for(const s of doc.structures??[]){
      if(s.postLayout){
        const back=s.postLayout.posts.length-s.postLayout.frontCount;
        if(back<1||back>20)throw new BadRequestException('Use 1 to 20 posts per side.');
      }
      if(s.postLayout?.posts.some(p=>2*(p.wallMm??0)>=Math.min(p.widthMm,p.depthMm)))
        throw new BadRequestException('Column wall thickness must be less than half the smaller side.');
    }
    const frameIds=new Set(doc.structures?.map(s=>s.id));
    if(doc.panels.some(p=>p.structureId&&!frameIds.has(p.structureId)))
      throw new BadRequestException('Invalid structure membership');
    for(const s of doc.strings)if(s.jumpers){
      const next=new Map(s.panels.map((id,i)=>[id,s.panels[i+1]]));
      if(s.jumpers.some(j=>next.get(j.from)!==j.to)||new Set(s.jumpers.map(j=>j.from)).size!==s.jumpers.length)
        throw new BadRequestException('Invalid series cable route');
    }
    const panelIds=new Set(doc.panels.map(p=>p.id));
    const assigned = doc.strings.flatMap(s => s.panels);

    if (new Set(ids).size !== ids.length || new Set(assigned).size !== assigned.length ||
      assigned.some(p => !panelIds.has(p)) ||
      doc.strings.some(s => s.inverter && !doc.inverters.some(i => i.id === s.inverter))) throw new BadRequestException('Invalid equipment connections');
    return parsed.data;
}
