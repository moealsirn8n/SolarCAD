import {BadRequestException,ConflictException,NotFoundException} from '@nestjs/common';
import {and,desc,eq,inArray,sql} from 'drizzle-orm';
import {createHash} from 'node:crypto';
import {type Tx,type Scope} from '../database';
import {activity,versions,locations,projects,clients,simulations,files} from '../drawings/schema';
import type {SiteData,ProjectData,ClientData} from '../projects/fields';
import {validateSave} from '../drawings/validation';
import {diagram,blankSheet,pathPoints} from '../drawings/diagram';
import {cabinetPaths,cabinets,outline,planRoute,lead,sockets,resolve,dimensions} from '../drawings/plan-geometry';
import {electricalReport} from '../drawings/engineering';
import {kw} from '../drawings/sizing';
import {panelLabels} from '../drawings/numbering';
import {buildScene} from '../drawings/solar';
import {elevations,levels,quantities} from './installation';
import {extensions,type Options} from './options';

export type Doc=ReturnType<typeof validateSave>['drawing'];
export function hash(value:unknown){
  const stable=JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  return createHash('sha256').update(stable).digest('hex');
}
export async function references(tx:Tx,d:Doc){
  const models=[d.equipment?.module,d.equipment?.inverter,...d.panels.map(p=>p.variant),
    ...[...d.engineering?.equipment??[],...d.engineering?.combiners??[],...d.engineering?.conductors??[]].map(a=>a.catalog)];
  const pins=new Set(models.filter(Boolean).map(m=>m!.id+'/'+m!.version));
  const found=await tx.select({id:files.id,site:files.site,model:files.model,revision:files.revision,name:files.name,sha:files.sha}).from(files);
  return found.filter(f=>f.site?f.site===d.site:pins.has(f.model+'/'+f.revision)).sort((a,b)=>a.id.localeCompare(b.id));
}
export async function brand(tx:Tx){
  return (await tx.execute(sql`select public.export_brand() as data`)).rows[0].data as {organization:string;color:string};
}
async function projectFor(tx:Tx,id?:string){
  if(!id)return {};
  const [s]=await tx.select().from(locations).where(eq(locations.id,id));
  if(!s)throw new NotFoundException('Source location unavailable.');
  const [p]=await tx.select().from(projects).where(eq(projects.id,s.project));
  const site=s.data as SiteData,project=p.data as ProjectData;
  const client=project.clientId?(await tx.select().from(clients).where(eq(clients.id,project.clientId)))[0]?.data as ClientData:undefined;
  return {project:project.name,ref:project.reference,system:project.system,client:client?.name||project.client,
    location:site.name,area:site.area,address:site.address,latitude:site.latitude,longitude:site.longitude};
}
export function scene(d:Doc){
  const sheet=d.sheet??blankSheet(d);
  const g=diagram(d,sheet);
  const byId=new Map(d.panels.map(p=>[p.id,p]));
  const stringInfo=new Map(d.strings.flatMap((s,i)=>s.panels.map((id,n)=>[id,{string:i+1,seq:n+1,mppt:s.inverter?s.mppt:null}] as const)));
  const labels=panelLabels(d.panels,d.numbering);
  const model=buildScene(d),layout=levels(d);
  const panels=d.panels.map((p,i)=>({...p,panelLabel:labels.get(p.id),...dimensions(p),...stringInfo.get(p.id),n:i+1,...layout.panels[i]}));
  const cables=d.strings.flatMap(s=>{
    const paths=s.panels.slice(1).map((to,i)=>{
      const a=byId.get(s.panels[i])!,b=byId.get(to)!;
      return {kind:'series',points:planRoute(d,s,a,b,i)};
    });
    // The drawn series leads are schematic. Combined circuits are documented through the SLD.
    if(!s.combiner||d.engineering?.combiners.find(b=>b.id===s.combiner?.id)?.position)for(const kind of ['positive','negative'] as const){
      const pts=lead(d,s,kind);
      if(pts.length)paths.push({kind,points:pts});
    }
    return paths;
  });
  const electrical=electricalReport(d);
  return {decks:layout.decks,elevations:elevations(d,model),materials:quantities(d,electrical,model),
    outline:outline(d),panels,cables,cabinets:cabinets(d),cabinetRuns:cabinetPaths(d),dimensions:d.dimensions?.map(m=>({...resolve(d,m),kind:m.kind}))??[],
    inverters:d.inverters.map(v=>({...v,inputs:sockets(d,v.id)})),kw:kw(d.panels,d),
    electrical:{...electrical,routes:electrical.routes.map(({candidates,...row})=>row)},
    diagram:{sheet,blocks:g.blocks,wires:g.wires.map(w=>({...w,points:pathPoints(g.blocks,w)})),width:g.width,footer:g.footer,notes:g.notes}};
}
export async function prepare(tx:Tx,s:Scope,id:string,options:Options){
  const {version,format,logo,...settings}=options;
  const [rev]=await tx.select().from(versions).where(and(eq(versions.drawingId,id),eq(versions.version,version)));
  if(!rev)throw new NotFoundException('Revision unavailable.');
  const [decision]=await tx.select({action:activity.action}).from(activity).where(and(eq(activity.drawingId,id),eq(activity.version,version),
    inArray(activity.action,['Approved','Changes requested','In review']))).orderBy(desc(activity.created)).limit(1);
  const status=decision?.action??'Draft';
  if(format==='handover'&&status!=='Approved')throw new ConflictException('Approve the selected revision before handover.');
  const d=validateSave({drawing:rev.snapshot,version}).drawing;
  if(format==='handover'&&electricalReport(d).findings.some(f=>f.level==='Limit'))
    throw new ConflictException('Resolve electrical limits in Validation before handover.');
  if(format==='pdf'&&settings.sheets.includes('upperRoofs')&&!d.roof.regions?.some(r=>r.kind==='Roof face'&&(r.tilt||r.height||r.detached)))
    throw new BadRequestException('This revision has no additional roof levels.');
  if(format==='pdf'&&settings.sheets.includes('elevations')&&!d.inverters.length&&!d.engineering?.boards?.some(b=>b.mount))
    throw new BadRequestException('Place an inverter or mount a board to create an elevation.');
  const refs=await references(tx,d);
  const [run]=options.study?await tx.select({id:simulations.id,name:simulations.name,created:simulations.created,inputs:simulations.inputs,result:simulations.result})
    .from(simulations).where(and(eq(simulations.id,options.study),eq(simulations.drawingId,id),eq(simulations.version,version),eq(simulations.archived,false))):[];
  if(options.study&&!run)throw new BadRequestException('Choose a saved study for this revision.');
  if(format==='pdf'&&settings.sheets.some(t=>t==='energy'||t==='shade')&&!run)throw new BadRequestException('Save an analysis for this revision first.');
  const project=await projectFor(tx,d.site);
  const identity=await brand(tx);
  const archive={schema:'solarcad.design/1',source:{id,version},drawing:d,attachments:refs};
  const manifest={method:'SC-X1',engineeringStatus:'Preliminary',id,version,format,...settings,status,project,...identity,label:rev.label,name:d.name,
    saved:rev.created,generated:new Date(),units:'mm',layoutHash:hash(d),archiveHash:hash(archive),studyHash:run?hash(run):undefined,
    logoHash:logo?hash(logo):undefined,imagery:'Vector geometry only. No third-party basemaps or imagery included.'};
  const suffix={pdf:'drawings',json:'design',xlsx:'schedules',png:'sheet',svg:'sheet',dxf:'layout',report:'report',proposal:'proposal',handover:'handover'}[format];
  const name=(d.name.replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,50).replace(/^-+|-+$/g,'')||'SolarCAD')+'-v'+version+'-'+suffix+'.'+extensions[format];
  const payload={archive:{...archive,checksum:manifest.archiveHash},run,logo,scene:format==='json'?undefined:scene(d)};
  if((format==='json'||format==='handover')&&Buffer.byteLength(JSON.stringify(payload.archive))>4100000)
    throw new BadRequestException('This design exceeds the 4 MB JSON import limit. Reduce drawing detail or export a report.');
  if(Buffer.byteLength(JSON.stringify(payload))>12*1024*1024)throw new BadRequestException('Export source exceeds the 12 MB limit.');
  return {name,manifest,payload};
}
