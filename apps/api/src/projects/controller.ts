import {projectCopy,copyContents} from './duplicate';
import {DrawingRepository} from '../drawings/persistence/repository';
import {duplicateModel} from './catalog-links';
import {modelBatch} from './equipment-schema';
import {modelKey} from './equipment-types';
import {mediaChanges,reviseMedia} from './media';
import {attachmentBytes,filename} from './attachments';
import {fence} from '../drawings/persistence/coordination';
import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,NotFoundException,Param,ParseUUIDPipe,Put,Query,Res,StreamableFile,UseGuards} from '@nestjs/common';
import {ApiBearerAuth,ApiBody,ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import type {Response} from 'express';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {and,desc,eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {Database,type Scope} from '../database';
import {AccessGuard,WorkspaceScope,Current} from '../identity/access';
import {secret,IdentityStore,type Principal} from '../identity/store';
import {read} from '../identity/auth';
import {clients,projectEvents,projects,locations,drawings,catalog,files,hiddenModels} from '../drawings/schema';
import {equipment,models,legacyExample} from './catalog';

import {client,type ClientData,project,site,name,type ProjectData} from './fields';
const version=z.int().min(0).max(2147483646);
const availability=z.strictObject({version,retired:z.boolean()});
const manageDrawing=z.strictObject({version,action:z.enum(['primary','archive','restore'])});
const manageFile=z.discriminatedUnion('action',[z.strictObject({action:z.literal('delete')}),z.strictObject({action:z.literal('rename'),name:filename})]);
const saveProject=z.strictObject({version,data:project,copy:projectCopy.optional(),reason:z.string().trim().max(500).optional(),newClient:client.optional(),initialSite:site.optional()});
const saveClient=z.strictObject({version,data:client});
const removeSite=z.strictObject({version});
const saveSite=z.strictObject({version,project:z.uuid(),data:site});
const publish=z.strictObject({version,data:equipment,media:mediaChanges,restore:z.literal(true).optional()});
const batchChange=z.strictObject({action:z.enum(['retire','restore','purge']),items:modelBatch});
const upload=z.strictObject({name:filename,content:z.base64().max(960000),
  parent:z.discriminatedUnion('kind',[z.object({kind:z.literal('plan'),site:z.uuid()}),
    z.object({kind:z.literal('sheet'),model:z.uuid(),revision:z.int().positive()})])});
const body=(schema:z.ZodType)=>{
  const {$schema,...shape}=z.toJSONSchema(schema,{target:'openapi-3.0',io:'input'});
  return ApiBody({schema:shape as import('@nestjs/swagger/dist/interfaces/open-api-spec.interface').SchemaObject});
};
function saved<T>(rows:T[]){
  if(!rows.length)throw new ConflictException('Record already exists or has changed. Refresh and check the reference.');
  return rows[0];
}
function signature(s:Scope,id:string,expires:string){
  return createHmac('sha256',secret()).update(['asset',s.actor,s.org,s.workspace,id,expires].join('/')).digest('hex');
}
const fileInfo={id:files.id,name:files.name,sha:files.sha,site:files.site,model:files.model,revision:files.revision};
@ApiTags('Projects and equipment')
@ApiBearerAuth()
@ApiCookieAuth()
@UseGuards(AccessGuard)
@Controller()
export class ProjectsController {
  constructor(private readonly db:Database,private readonly identities:IdentityStore,private readonly repo:DrawingRepository){}
  private roster(s:Scope){
    return this.identities.tx(async tx=>(await tx.query(
      'SELECT a.id,a.name FROM accounts a JOIN organization_profiles o ON o.org_id=$1 WHERE a.verified AND (o.account=a.id OR EXISTS (SELECT 1 FROM workspace_members m WHERE m.org_id=$1 AND m.workspace_id=$2 AND m.account=a.id)) ORDER BY a.name',
      [s.org,s.workspace])).rows as {id:string;name:string}[]);
  }
  @Get('project-roster')
  async members(@WorkspaceScope() s:Scope,@Current() p:Principal){
    if(p.key||!p.manage)throw new ForbiddenException();
    return this.roster(s);
  }
  @Put('drawings/:id/manage')
  @body(manageDrawing)
  manage(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {version,action}=read(manageDrawing,raw);
    return this.db.scoped(s,async tx=>{
      const drawing=await fence(tx,id,s);
      if(!drawing)throw new NotFoundException();
      if(drawing.version!==version)throw new ConflictException('Drawing changed. Reload first.');
      if(action==='primary'){
        if(!drawing.site||drawing.archived)throw new BadRequestException('Choose an active project drawing');
        const [site]=await tx.select().from(locations).where(eq(locations.id,drawing.site));
        if(!site)throw new NotFoundException();
        const [project]=await tx.select().from(projects).where(eq(projects.id,site.project)).for('update');
        if(!project||(project.data as ProjectData).archived)throw new ConflictException('Project unavailable');
        await tx.update(drawings).set({primaryFor:null}).where(eq(drawings.primaryFor,site.project));
        await tx.update(drawings).set({primaryFor:site.project}).where(eq(drawings.id,id));
      }else{
        if(action==='archive')await tx.execute(sql`update design_shares set revoked=true where drawing_id=${id}`);
        await tx.update(drawings).set({archived:action==='archive',primaryFor:null}).where(eq(drawings.id,id));
      }
      return {id,action};
    });
  }
  @Put('files/:id/manage')
  @body(manageFile)
  manageFile(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const action=read(manageFile,raw);
    return this.db.scoped(s,async tx=>{
      const [file]=await tx.select(fileInfo).from(files).where(eq(files.id,id)).for('update');
      if(!file)throw new NotFoundException();
      if(action.action==='delete'){
        await tx.delete(files).where(eq(files.id,id));
      }else{
        if(action.name.split('.').pop()?.toLowerCase()!==file.name.split('.').pop()?.toLowerCase())
          throw new BadRequestException('Keep the original extension');
        await tx.update(files).set({name:action.name}).where(eq(files.id,id));
      }
      return {id};
    });
  }
  @Put('catalog/:id/availability')
  @body(availability)
  availability(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {retired,version}=read(availability,raw);
    return this.db.scoped(s,async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(4180121)`);
      const shared=(await tx.execute(sql`SELECT version,retired FROM shared_equipment WHERE id=${id} ORDER BY version DESC LIMIT 1`)).rows[0];
      if(shared){
        if(shared.version!==version||shared.retired)throw new ConflictException('Shared equipment changed. Refresh first.');
        if(retired)await tx.insert(hiddenModels).values({org:s.org,model:id}).onConflictDoNothing();
        else await tx.delete(hiddenModels).where(and(eq(hiddenModels.org,s.org),eq(hiddenModels.model,id)));
        return {id,retired};
      }
      const [last]=await tx.select().from(catalog).where(eq(catalog.id,id)).orderBy(desc(catalog.version)).limit(1).for('update');
      if(!last)throw new NotFoundException();
      if(last.version!==version)throw new ConflictException('Equipment changed. Refresh first.');
      await tx.update(catalog).set({retired}).where(eq(catalog.id,id));
      return {id,retired};
    });
  }
  @Put('clients/:id/availability')
  @body(availability)
  clientAvailability(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {retired,version}=read(availability,raw);
    return this.db.scoped(s,async tx=>saved(await tx.update(clients).set({retired,version:version+1})
      .where(and(eq(clients.id,id),eq(clients.version,version))).returning()));
  }
  @Get('projects')
  index(@WorkspaceScope() s:Scope){
    return this.db.scoped(s,async tx=>({
      projects:await tx.select().from(projects).orderBy(desc(projects.created)),
      sites:await tx.select().from(locations).orderBy(locations.created),
      clients:await tx.select().from(clients).orderBy(desc(clients.created)),
      designs:await tx.select({archived:drawings.archived,primaryFor:drawings.primaryFor,id:drawings.id,site:drawings.site,version:drawings.version,updated:drawings.updated,
        name:sql<string>`drawing->>'name'`,
        panelLabel:sql<string|null>`drawing#>>'{equipment,module,label}'`,
        inverterLabel:sql<string|null>`drawing#>>'{equipment,inverter,label}'`,
        acKw:sql<number|null>`(drawing#>>'{ratings,acKw}')::float`,
        modules:sql<number>`jsonb_array_length(drawing->'panels')`,
        watts:sql<number>`coalesce((select avg(coalesce((m->'variant'->>'watts')::float,(drawing->'ratings'->>'watts')::float,500)) from jsonb_array_elements(drawing->'panels') m), (drawing->'ratings'->>'watts')::float,500)`,
        inverters:sql<number>`jsonb_array_length(drawing->'inverters')`,
        strings:sql<number>`jsonb_array_length(drawing->'strings')`
      }).from(drawings).orderBy(desc(drawings.updated))
    }));
  }
  @Get('projects/:id/activity')
  activity(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [parent]=await tx.select().from(projects).where(eq(projects.id,id));
      if(!parent)throw new NotFoundException();
      return {
        history:await tx.select().from(projectEvents).where(eq(projectEvents.project,id)).orderBy(desc(projectEvents.version)),
        plans:await tx.select(fileInfo).from(files).innerJoin(locations,eq(files.site,locations.id))
          .where(eq(locations.project,id)).orderBy(desc(files.created))
      };
    });
  }
  @Put('clients/:id')
  @body(saveClient)
  client(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {version,data}=read(saveClient,raw);
    return this.db.scoped(s,async tx=>saved(version?
      await tx.update(clients).set({data,version:version+1}).where(and(eq(clients.id,id),eq(clients.version,version))).returning():
      await tx.insert(clients).values({id,org:s.org,workspace:s.workspace,data,version:1}).onConflictDoNothing().returning()));
  }
  @Put('projects/:id')
  @body(saveProject)
  save(@WorkspaceScope() s:Scope,@Current() principal:Principal,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {data,version,initialSite,newClient,reason,copy}=read(saveProject,raw);
    if(copy&&(version||initialSite||newClient||data.archived||data.assigned?.length))throw new BadRequestException('Copy into a new draft without assignments.');
    const scope={org:s.org,workspace:s.workspace};
    return this.db.scoped(s,async tx=>{
      const [current]=await tx.select().from(projects).where(eq(projects.id,id)).for('update');
      if((current?.version??0)!==version)throw new ConflictException('Project changed. Refresh and try again.');
      const previous=current?.data as ProjectData|undefined;
      if(JSON.stringify(previous?.assigned??[])!==JSON.stringify(data.assigned??[])){
        if(!principal.manage||principal.key)throw new ForbiddenException('Only workspace managers can assign the team');
        const roster=await this.roster(s);
        const ids=(data.assigned??[]).map(a=>a.id);
        if(new Set(ids).size!==ids.length||ids.some(key=>!roster.some(m=>m.id===key)&&!previous?.assigned?.some(m=>m.id===key)))
          throw new BadRequestException('Choose current workspace members');
      }
      const before=previous?.status??'DRAFT';
      const next=data.status??before;
      const allowed:Record<string,string[]>={DRAFT:['ACTIVE','CANCELLED'],ACTIVE:['ON_HOLD','COMPLETED','CANCELLED'],ON_HOLD:['ACTIVE','CANCELLED']};
      if(next!==before&&(!previous||!allowed[before]?.includes(next)))throw new ConflictException('Invalid project status change');
      if(next!==before&&(before==='ON_HOLD'||next==='ON_HOLD'||next==='CANCELLED')&&!reason)
        throw new BadRequestException('Enter a reason for the change');
      data.status=next;
      if(version&&initialSite)throw new BadRequestException('Add a site through Locations');
      if(newClient){
        const [created]=await tx.insert(clients).values({...scope,version:1,data:newClient}).returning();
        data.clientId=created.id;
        data.client=newClient.name;
      }else if(data.clientId){
        const [linked]=await tx.select().from(clients).where(eq(clients.id,data.clientId));
        if(!linked||linked.retired&&previous?.clientId!==linked.id)throw new NotFoundException('Client unavailable');
        data.client=(linked.data as ClientData).name;
      }
      const values={data,reference:data.reference,version:version+1};
      try{
        const record=saved(version?
          await tx.update(projects).set(values).where(and(eq(projects.id,id),eq(projects.version,version))).returning():
          await tx.insert(projects).values({...scope,...values,id}).onConflictDoNothing().returning());
        if(copy)await copyContents(tx,s,id,copy,this.repo);
        if(initialSite)await tx.insert(locations).values({...scope,project:id,version:1,data:initialSite});
        if(!previous||before!==next||previous.archived!==data.archived)
          await tx.insert(projectEvents).values({...scope,actor:s.actor,project:id,version:record.version,
            status:data.archived?'ARCHIVED':next,reason:copy?'Copied from '+copy.source.id:reason||(!previous?'Project created':previous.archived?'Restored':'')});
        return record;
      }catch(e){
        if((e as {cause?:{code:string}}).cause?.code==='23505')throw new ConflictException('Reference already in use');
        throw e;
      }
    });
  }
  @Put('locations/:id/remove')
  @body(removeSite)
  remove(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {version}=read(removeSite,raw);
    return this.db.scoped(s,async tx=>{
      try{
        return saved(await tx.delete(locations).where(and(eq(locations.id,id),eq(locations.version,version))).returning({id:locations.id}));
      }catch(e){
        if((e as {cause?:{code:string}}).cause?.code==='23503')throw new ConflictException('This site has drawings or plans and cannot be deleted.');
        throw e;
      }
    });
  }
  @Put('locations/:id')
  @body(saveSite)
  location(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {data,project,version}=read(saveSite,raw);
    return this.db.scoped(s,async tx=>{
      const [parent]=await tx.select().from(projects).where(eq(projects.id,project));
      if(!parent)throw new NotFoundException();
      if((parent.data as ProjectData).archived)throw new ConflictException('Restore the project first');
      const values={data,version:version+1};
      return saved(version?await tx.update(locations).set(values).where(and(eq(locations.id,id),eq(locations.project,project),eq(locations.version,version))).returning():
        await tx.insert(locations).values({...values,id,project,org:s.org,workspace:s.workspace}).onConflictDoNothing().returning());
    });
  }
  @Get('locations/:id')
  detail(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [site]=await tx.select().from(locations).where(eq(locations.id,id));
      if(!site)throw new NotFoundException();
      return {site,drawings:await tx.select({id:drawings.id,name:sql<string>`${drawings.drawing}->>'name'`,version:drawings.version})
        .from(drawings).where(eq(drawings.site,id)).orderBy(desc(drawings.updated)),
        files:await tx.select(fileInfo).from(files).where(eq(files.site,id)).orderBy(desc(files.created))};
    });
  }
  @Get('catalog')
  library(@WorkspaceScope() s:Scope){
    return this.db.scoped(s,async tx=>({models:await models(tx,s.org),
      files:await tx.select(fileInfo).from(files).where(sql`model is not null`).orderBy(desc(files.created))}));
  }
  @Put('catalog/batch/manage')
  @body(batchChange)
  batch(@WorkspaceScope() s:Scope,@Current() p:Principal,@Body() raw:unknown){
    const {action,items}=read(batchChange,raw);
    if(p.key||!p.write||action==='purge'&&!p.manage)throw new ForbiddenException();
    return this.db.scoped(s,async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(4180121)`);
      const ids=items.map(i=>i.id.toLowerCase());
      const latest=(await tx.execute(sql`SELECT DISTINCT ON(id) id,version,retired FROM equipment_revisions
        WHERE org_id=${s.org} AND id=ANY(${sql.param(ids)}::uuid[]) ORDER BY id,version DESC`)).rows;
      if(items.some(i=>!latest.some(m=>m.id===i.id.toLowerCase()&&m.version===i.version&&m.retired===(action!=='retire'))))
        throw new ConflictException('Private equipment changed. Refresh and check your selection.');
      if(action==='purge'){
        const r=await tx.execute(sql`SELECT sc_purge_private(${sql.param(ids)}::uuid[]) AS ok`);
        if(!r.rows[0].ok)throw new ConflictException('A saved drawing or revision uses a selected model. Nothing was deleted. Deselect models in use and try again.');
      }else await tx.execute(sql`UPDATE equipment_revisions SET retired=${action==='retire'}
        WHERE org_id=${s.org} AND id=ANY(${sql.param(ids)}::uuid[])`);
      return {count:ids.length};
    });
  }
  @Put('catalog/:id')
  @body(publish)
  publish(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {data,version,media,restore}=read(publish,raw);
    return this.db.scoped(s,async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(4180121)`);
      const entries=await models(tx,s.org);
      const last=entries.filter(m=>m.id===id.toLowerCase()).sort((a,b)=>b.version-a.version)[0];
      if(Object.values(legacyExample).includes(id.toLowerCase())||!!last?.retired!==!!restore||last?.global||(last?.version??0)!==version||last&&last.data.kind!==data.kind||
        restore&&(!last||modelKey(last.data)!==modelKey(data)))
        throw new ConflictException('Choose a private model and its latest revision');
      if(duplicateModel(data,id.toLowerCase(),entries.filter(m=>!m.global)))
        throw new ConflictException('This private model already exists. Edit its latest revision or restore it from deleted equipment.');
      if(restore)await tx.update(catalog).set({retired:false}).where(and(eq(catalog.org,s.org),eq(catalog.id,id)));
      const refs=await reviseMedia(last?.media,media,f=>tx.execute(sql`INSERT INTO equipment_media(id,org_id,mime,bytes,sha,content)
        VALUES(${f.id},${s.org},${f.mime},${f.bytes},${f.sha},${f.content})`));
      return saved(await tx.insert(catalog).values({org:s.org,id,version:version+1,data,media:refs}).onConflictDoNothing().returning());
    });
  }
  @Put('files/:id')
  @body(upload)
  attach(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {name,content,parent}=read(upload,raw);
    const bytes=attachmentBytes(name,content);
    const sha=createHash('sha256').update(bytes).digest('hex');
    return this.db.scoped(s,async tx=>{
      const plan=parent.kind==='plan';
      const rows=plan?await tx.select().from(locations).where(eq(locations.id,parent.site)):
        await tx.select().from(catalog).where(and(eq(catalog.id,parent.model),eq(catalog.version,parent.revision)));
      if(!rows.length)throw new NotFoundException();
      const link=plan?{site:parent.site}:{model:parent.model,revision:parent.revision};
      return saved(await tx.insert(files).values({org:s.org,workspace:s.workspace,id,...link,name,content,sha}).onConflictDoNothing().returning(fileInfo));
    });
  }
  @Get('files/:id/link')
  link(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [file]=await tx.select(fileInfo).from(files).where(eq(files.id,id));
      if(!file)throw new NotFoundException();
      const expires=String(Date.now()+60000);
      return {url:'/api/v1/files/'+id+'?expires='+expires+'&sig='+signature(s,id,expires),sha:file.sha};
    });
  }
  @Get('files/:id')
  download(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Query('expires') expires:string,@Query('sig') sig:string,
    @Res({passthrough:true}) res:Response){
    if(typeof expires!=='string'||typeof sig!=='string'||!/^\d{13}$/.test(expires)||Number(expires)<=Date.now()||
      !/^[a-f0-9]{64}$/.test(sig)||!timingSafeEqual(Buffer.from(sig),Buffer.from(signature(s,id,expires))))throw new ForbiddenException();
    return this.db.scoped(s,async tx=>{
      const [file]=await tx.select().from(files).where(eq(files.id,id));
      if(!file)throw new NotFoundException();
      res.setHeader('X-Content-Type-Options','nosniff');
      const bytes=Buffer.from(file.content,'base64');
      if(createHash('sha256').update(bytes).digest('hex')!==file.sha)throw new ConflictException('File integrity check failed.');
      res.attachment(file.name);
      return new StreamableFile(bytes,{type:'application/octet-stream'});
    });
  }
}
