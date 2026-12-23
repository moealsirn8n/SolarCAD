import {SpatialIndex,panelLimit} from '../spatial';
import {BadRequestException} from '@nestjs/common';
import type {validateSave} from '../validation';
import {exposureStudy} from './exposure';
import {oriented,intersects} from '../rotation';
import {placementIssue} from '../geometry';
import {usable,type Surface} from './usable';
import type {Options,Proposal,Slot,Variant,SunSite} from '../layout-types';
import {frameGroups,placement} from './placement';
import {randomUUID} from 'node:crypto';
import {reconcile} from '../sheet';

export type Doc=ReturnType<typeof validateSave>['drawing'];
export type Alternative={variant:Variant;widthMm:number;heightMm:number};
const size=(fp:Doc['footprint'],landscape:boolean)=>{
  const w=(fp?.widthMm??1000)/10,h=(fp?.heightMm??2000)/10;
  return landscape?{w:h,h:w}:{w,h};
};
const snap=(n:number)=>Math.round(n*1e6)/1e6;
export async function optimize(d:Doc,o:Options,alt:Alternative|undefined,cancel:()=>boolean,site?:SunSite):Promise<Proposal>{
  const r=d.roof,regions=r.regions??[],{width:x,height:y}=r;
  const roof={id:'roof',points:r.boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}],margin:r.setback+o.edge};
  const placeable=regions.filter(a=>a.kind==='Roof face'||a.kind==='Mounting area');
  const areas:Surface[]=o.surface==='roof'?[roof]:placeable.filter(a=>o.surface==='all'||a.id===o.surface).map(a=>({...a,margin:a.margin+o.edge}));
  if(o.surface==='all'&&placeable.some(a=>a.detached))areas.push(roof);
  if(!areas.length)throw new BadRequestException('Choose an available mounting area.');
  const blocks=regions.filter(a=>!placeable.includes(a));
  const cuts=[...blocks,...(r.exclusions??[]).map((points,i)=>({id:'zone '+(i+1),points,margin:r.clearance??0}))];
  const excluded=[...blocks.map(b=>b.name+' · '+b.margin+' cm'),...(r.exclusions??[]).map((_,i)=>'Zone '+(i+1)+' · '+(r.clearance??0)+' cm')];
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const occupied:ReturnType<typeof oriented>[]=[...d.panels.map(p=>{
    const rect={...p,...size(p.footprint,p.landscape)};
    return oriented(rect,frames.get(p.structureId??'')??rect);
  }),...d.inverters.map(p=>oriented({...p,w:100,h:96}))];
  const limit=Math.max(1200,Math.min(36000,Math.floor(1500000/(1+cuts.reduce((n,c)=>n+c.points.length,0)+roof.points.length))));
  const result:Proposal={options:o,excluded,limit,...usable(roof,areas,cuts,placeable.filter(r=>r.detached)),variant:alt?.variant,slots:[],kw:0,checks:0,tries:0,limited:false};
  const cap=panelLimit-d.panels.length;
  const smart=o.objective==='Shade-aware';
  if(smart&&!site)throw new BadRequestException('Confirm the location before optimizing for shade.');
  const study=site?await exposureStudy(d,site,cancel):undefined;
  if(!cap)return {...result,limited:true,review:(await study?.([],o,alt))?.review};
  const primary=d.ratings?.watts??500;
  const orientations=o.orientation==='Portrait'?[false]:o.orientation==='Landscape'?[true]:[false,true];
  const passes=orientations.flatMap(landscape=>(alt?[false,true]:[false]).map(secondary=>({landscape,secondary,...size(secondary?alt:d.footprint,landscape)})));
  const base={...r,setback:roof.margin};
  const available=areas.map(area=>{
    const xs=area.points.map(p=>p.x),ys=area.points.map(p=>p.y);
    return {area,left:Math.min(...xs)+area.margin,top:Math.min(...ys)+area.margin,right:Math.max(...xs)-area.margin,bottom:Math.max(...ys)-area.margin};
  });
  // Fixed priority and offsets make ties reproducible. A second pass can backfill voids.
  const offsets=[[0,0],[.5,.5],[1,1]];
  if(smart)offsets.push([0,1],[1,0],[.5,0],[0,.5],[1,.5],[.5,1]);
  let evaluated=0;
  patterns:for(const [ox,oy] of offsets)for(const first of passes){
    result.tries++;
    const slots:Slot[]=[];
    const index=new SpatialIndex(occupied);
    const end=smart?cap:Math.min(cap,o.target??cap);
    const order=[first,...passes.filter(p=>p!==first&&(p.landscape===first.landscape||o.orientation==='Mixed'))];
    outer:for(const {area,left,top,right,bottom} of available)for(const pass of order){
      const {w,h,secondary,landscape}=pass,dx=w+o.gapX,dy=h+o.gapY;
      const cols=Math.floor((right-left+o.gapX+1e-7)/dx),rows=Math.floor((bottom-top+o.gapY+1e-7)/dy);
      if(cols<=0||rows<=0)continue;
      const startX=left+(right-left+o.gapX-cols*dx)*ox,startY=top+(bottom-top+o.gapY-rows*dy)*oy;
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        if(o.target&&slots.length===end&&end<cap)break outer;
        if(result.checks>=limit||slots.length>=cap){result.limited=true;break outer;}
        if(result.checks++%128===0){
          await new Promise<void>(resolve=>setImmediate(resolve));
          if(cancel())throw new Error('Cancelled');
        }
        const item={x:snap(startX+col*dx),y:snap(startY+row*dy),w,h,secondary,landscape,row,area:area.id};
        if(Math.abs(item.x)>10000||Math.abs(item.y)>10000)continue;
        const clearance=oriented({x:item.x-o.gapX,y:item.y-o.gapY,w:w+2*o.gapX,h:h+2*o.gapY});
        if(index.some(clearance,b=>intersects(clearance,b)))continue;
        if(placementIssue(base,item)||area!==roof&&placementIssue({...r,boundary:area.points,setback:area.margin,regions:[],exclusions:[]},item))continue;
        index.add(oriented(item));slots.push(item);
      }
    }
    const trial=smart&&study?await study(slots,o,alt):{slots,review:undefined};
    const kw=trial.slots.reduce((sum,s)=>sum+(s.secondary?alt!.variant.watts:primary),0)/1000;
    const dc=o.objective==='DC capacity';
    const diff=dc?kw-result.kw:trial.slots.length-result.slots.length;
    const better=diff>0||diff===0&&(dc?trial.slots.length>result.slots.length:kw>result.kw);
    const gain=(trial.review?.gain??0)-(result.review?.gain??0);
    const closer=(trial.review?.distance??0)<(result.review?.distance??0);
    if(smart?(!result.review||gain>1e-7||Math.abs(gain)<1e-7&&(better||kw===result.kw&&closer)):better){
      result.slots=trial.slots;result.kw=kw;result.review=trial.review;
    }
    evaluated+=slots.length+d.panels.length;
    if(result.checks>=limit||smart&&evaluated>=30000){result.limited=true;break patterns;}
  }
  if(study&&!smart)result.review=(await study(result.slots,o,alt)).review;
  result.structureCount=frameGroups(result).size+(d.structures?.length??0);
  return result;
}

export function applyProposal(d:Doc,p:Proposal,version:number,id:string,option:number,alt?:Alternative):Doc{
  const added=placement(d,p,alt,randomUUID);
  const panels=d.panels.concat(added.panels),structures=(d.structures??[]).concat(added.structures);
  if(structures.length>500)throw new BadRequestException('This proposal exceeds the 500 structure limit.');
  const {slots,variant,review,structureCount,...summary}=p;
  const next={...d,panels,structures,layout:{...summary,id,option,version,added:panels.slice(d.panels.length).map(p=>p.id),structures:structures.slice(d.structures?.length??0).map(s=>s.id)}};
  if(next.sheet)next.sheet=reconcile(next.sheet,next);
  return next;
}
