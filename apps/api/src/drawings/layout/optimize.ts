import {SpatialIndex,panelLimit} from '../spatial';
import {BadRequestException} from '@nestjs/common';
import type {validateSave} from '../validation';
import {placementIssue} from '../geometry';
import {usable,type Surface} from './usable';
import type {Options,Proposal,Slot,Variant} from '../layout-types';
import {randomUUID} from 'node:crypto';
import {reconcile} from '../sheet';

export type Doc=ReturnType<typeof validateSave>['drawing'];
export type Alternative={variant:Variant;widthMm:number;heightMm:number};
type Box={x:number;y:number;w:number;h:number};
const size=(fp:Doc['footprint'],landscape:boolean)=>{
  const w=(fp?.widthMm??1000)/10,h=(fp?.heightMm??2000)/10;
  return landscape?{w:h,h:w}:{w,h};
};
const snap=(n:number)=>Math.round(n*1e6)/1e6;
export async function optimize(d:Doc,o:Options,alt:Alternative|undefined,cancel:()=>boolean):Promise<Proposal>{
  const r=d.roof,regions=r.regions??[],{width:x,height:y}=r;
  const roof={id:'roof',points:r.boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}],margin:r.setback+o.edge};
  const placeable=regions.filter(a=>a.kind==='Roof face'||a.kind==='Mounting area');
  const areas:Surface[]=o.surface==='roof'?[roof]:placeable.filter(a=>o.surface==='all'||a.id===o.surface).map(a=>({...a,margin:a.margin+o.edge}));
  if(o.surface==='all'&&placeable.some(a=>a.detached))areas.push(roof);
  if(!areas.length)throw new BadRequestException('Choose an available mounting area.');
  const blocks=regions.filter(a=>!placeable.includes(a));
  const cuts=[...blocks,...(r.exclusions??[]).map((points,i)=>({id:'zone '+(i+1),points,margin:r.clearance??0}))];
  const excluded=[...blocks.map(b=>b.name+' · '+b.margin+' cm'),...(r.exclusions??[]).map((_,i)=>'Zone '+(i+1)+' · '+(r.clearance??0)+' cm')];
  const occupied:Box[]=[...d.panels.map(p=>({...p,...size(p.footprint,p.landscape)})),...d.inverters.map(p=>({...p,w:100,h:96}))];
  const limit=Math.max(1200,Math.min(36000,Math.floor(1500000/(1+cuts.reduce((n,c)=>n+c.points.length,0)+roof.points.length))));
  const result:Proposal={options:o,excluded,limit,...usable(roof,areas,cuts,placeable.filter(r=>r.detached)),variant:alt?.variant,slots:[],kw:0,checks:0,tries:0,limited:false};
  const cap=panelLimit-d.panels.length;
  if(!cap)return {...result,limited:true};
  const clash=(a:Box,b:Box)=>a.x<b.x+b.w+o.gapX-1e-7&&a.x+a.w+o.gapX>b.x+1e-7&&a.y<b.y+b.h+o.gapY-1e-7&&a.y+a.h+o.gapY>b.y+1e-7;
  const primary=d.ratings?.watts??500;
  const orientations=o.orientation==='Portrait'?[false]:o.orientation==='Landscape'?[true]:[false,true];
  const passes=orientations.flatMap(landscape=>(alt?[false,true]:[false]).map(secondary=>({landscape,secondary,...size(secondary?alt:d.footprint,landscape)})));
  const base={...r,setback:roof.margin};
  const available=areas.map(area=>{
    const xs=area.points.map(p=>p.x),ys=area.points.map(p=>p.y);
    return {area,left:Math.min(...xs)+area.margin,top:Math.min(...ys)+area.margin,right:Math.max(...xs)-area.margin,bottom:Math.max(...ys)-area.margin};
  });
  // Fixed priority and offsets make ties reproducible. A second pass can backfill voids.
  for(const offset of [0,.5,1])for(const first of passes){
    result.tries++;
    const slots:Slot[]=[];
    const index=new SpatialIndex(occupied);
    let watts=0;
    const order=[first,...passes.filter(p=>p!==first&&(p.landscape===first.landscape||o.orientation==='Mixed'))];
    outer:for(const {area,left,top,right,bottom} of available)for(const pass of order){
      const {w,h,secondary,landscape}=pass,dx=w+o.gapX,dy=h+o.gapY;
      const cols=Math.floor((right-left+o.gapX+1e-7)/dx),rows=Math.floor((bottom-top+o.gapY+1e-7)/dy);
      if(cols<=0||rows<=0)continue;
      const startX=left+(right-left+o.gapX-cols*dx)*offset,startY=top+(bottom-top+o.gapY-rows*dy)*offset;
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        if(result.checks>=limit||slots.length>=cap){result.limited=true;break outer;}
        if(result.checks++%128===0){
          await new Promise<void>(resolve=>setImmediate(resolve));
          if(cancel())throw new Error('Cancelled');
        }
        const item={x:snap(startX+col*dx),y:snap(startY+row*dy),w,h,secondary,landscape,row,area:area.id};
        if(index.some(item,b=>clash(item,b),o.gapX,o.gapY))continue;
        if(placementIssue(base,item)||area!==roof&&placementIssue({...r,boundary:area.points,setback:area.margin,regions:[],exclusions:[]},item))continue;
        index.add(item);slots.push(item);watts+=secondary?alt!.variant.watts:primary;
      }
    }
    const kw=watts/1000,dc=o.objective==='DC capacity';
    const diff=dc?kw-result.kw:slots.length-result.slots.length;
    if(diff>0||diff===0&&(dc?slots.length>result.slots.length:kw>result.kw)){result.slots=slots;result.kw=kw;}
    if(result.checks>=limit)return result;
  }
  return result;
}

export function applyProposal(d:Doc,p:Proposal,version:number,id:string,option:number,alt?:Alternative):Doc{
  const o=p.options, structures=[...d.structures??[]],panels=[...d.panels];
  const groups=new Map<string,Slot[]>();
  for(const slot of p.slots){
    const key=[slot.area,slot.landscape,slot.secondary,o.mount==='East-west'?slot.y:''].join(':');
    const group=groups.get(key)??[];group.push(slot);groups.set(key,group);
  }
  if(structures.length+groups.size>500)throw new BadRequestException('This proposal exceeds the 500 structure limit.');
  for(const group of groups.values()){
    const first=group[0],area=d.roof.regions?.find(a=>a.id===first.area);
    const x=Math.min(...group.map(s=>s.x)),y=Math.min(...group.map(s=>s.y));
    const frame=randomUUID(),east=o.mount==='East-west',side=first.row%2;
    const label=(area?.name??o.mount).slice(0,40);
    structures.push({id:frame,name:label+' · '+(structures.length+1),kind:o.mount,x,y,clearanceCm:o.clearanceCm,
      w:Math.max(...group.map(s=>s.x+s.w))-x,h:Math.max(...group.map(s=>s.y+s.h))-y,
      columns:Math.min(100,new Set(group.map(s=>s.x)).size),gapX:o.gapX,gapY:o.gapY,edge:0,landscape:first.landscape,panelsLocked:true,
      tilt:o.mount==='Pitched roof'?area?.tilt??o.tilt:o.tilt,azimuth:east?(side?270:90):o.mount==='Pitched roof'?area?.azimuth??o.azimuth:o.azimuth});
    for(const s of group)panels.push({id:randomUUID(),x:s.x,y:s.y,landscape:s.landscape,flipped:o.alternate&&s.row%2===1,
      structureId:frame,variant:s.secondary?alt!.variant:undefined,footprint:s.secondary?{widthMm:alt!.widthMm,heightMm:alt!.heightMm}:d.footprint});
  }
  const {slots,variant,...summary}=p;
  const next={...d,panels,structures,layout:{...summary,id,option,version,added:panels.slice(d.panels.length).map(p=>p.id),structures:structures.slice(d.structures?.length??0).map(s=>s.id)}};
  if(next.sheet)next.sheet=reconcile(next.sheet,next);
  return next;
}
