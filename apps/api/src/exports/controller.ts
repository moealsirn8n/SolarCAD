import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,NotFoundException,Param,ParseUUIDPipe,ParseIntPipe,Post,Put,Query,StreamableFile,UseGuards} from '@nestjs/common';
import {ApiBody,ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import {and,desc,eq,inArray,sql} from 'drizzle-orm';
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {Database,type Scope} from '../database';
import {AccessGuard,WorkspaceScope} from '../identity/access';
import {secret} from '../identity/store';
import {exportsQueue as jobs,locations,drawings,projects} from '../drawings/schema';
import {record,keyFor} from '../drawings/persistence/coordination';
import {validateSave} from '../drawings/validation';
import {DrawingRepository} from '../drawings/persistence/repository';
import {checkSchedule} from '../projects/catalog-links';
import {checkSelection,models} from '../projects/catalog';
import {evidenceTopics,formats,sections,layouts} from './options';
import {brand,hash,prepare,references,packagePreview} from './source';

const names=<T extends Record<string,string>>(labels:T)=>z.enum(Object.keys(labels) as [keyof T&string,...(keyof T&string)[]]);
const options=z.strictObject({
  version:z.int().positive(),format:names(formats),paper:z.enum(['A3','A4']).default('A3'),
  sheets:z.array(names(sections)).max(Object.keys(sections).length).default(['physical']),scale:z.int().min(0).max(50000).default(0),
  grid:z.boolean().default(false),legend:z.boolean().default(true),villa:z.string().trim().max(100).default(''),
  plot:z.string().trim().max(100).default(''),notes:z.string().trim().max(800).default(''),
  review:z.strictObject({stage:z.enum(['Design','Inspection']),prepared:z.string().trim().max(100).optional(),
    reference:z.string().trim().max(100).optional(),evidence:z.array(z.strictObject({id:z.uuid(),sha:z.string().regex(/^[0-9a-f]{64}$/)})).max(10),
    records:z.array(z.strictObject({topic:names(evidenceTopics),reference:z.string().trim().min(1).max(180)})).max(6)}).optional(),
  study:z.uuid().optional(),retention:z.int().min(1).max(90).default(30),
  logo:z.string().max(280000).regex(/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/).optional()
});
const bundle=z.strictObject({schema:z.literal('solarcad.design/1'),source:z.strictObject({id:z.uuid(),version:z.int().positive()}),
  drawing:z.record(z.string(),z.unknown()),attachments:z.array(z.strictObject({id:z.uuid(),name:z.string(),sha:z.string(),
    site:z.uuid().nullable(),model:z.uuid().nullable(),revision:z.int().nullable()})),checksum:z.string().length(64)});
const upload=z.strictObject({archive:bundle,apply:z.boolean(),name:z.string().trim().min(1).max(80).optional()});
const action=z.strictObject({action:z.enum(['cancel','delete','retry'])});
const body=(schema:z.ZodType)=>ApiBody({schema:z.toJSONSchema(schema,{target:'openapi-3.0',io:'input'}) as import('@nestjs/swagger/dist/interfaces/open-api-spec.interface').SchemaObject});
function parse<T extends z.ZodType>(schema:T,raw:unknown){
  const input=schema.safeParse(raw);
  if(!input.success)throw new BadRequestException('Invalid export settings or design archive. Check the format and required fields.');
  return input.data;
}
const columns={id:jobs.id,name:jobs.name,created:jobs.created,version:jobs.version,progress:jobs.progress,state:jobs.state,
  message:jobs.message,manifest:jobs.manifest,sha:jobs.sha,bytes:jobs.bytes,expires:jobs.expires};
function match(id:string,job:string){return and(eq(jobs.drawingId,id),eq(jobs.id,job));}
const signed=(s:Scope,id:string,job:string,expires:string)=>createHmac('sha256',secret())
  .update(['export',s.org,s.workspace,s.actor,id,job,expires].join('/')).digest('hex');
const mime:Record<string,string>={pdf:'application/pdf',png:'image/png',svg:'image/svg+xml',json:'application/json',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',zip:'application/zip',dxf:'application/dxf'};

@ApiTags('Reports and exports')
@ApiCookieAuth()
@UseGuards(AccessGuard)
@Controller('drawings/:id/exports')
export class ExportController{
  constructor(private db:Database,private repo:DrawingRepository){}
  @Get()
  list(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [doc]=await tx.select({id:drawings.id}).from(drawings).where(eq(drawings.id,id));
      if(!doc)throw new NotFoundException();
      const items=await tx.select(columns).from(jobs).where(and(eq(jobs.drawingId,id),sql`${jobs.state} <> 'deleted'`))
        .orderBy(desc(jobs.created)).limit(100);
      return {items,...await brand(tx)};
    });
  }
  @Get('package/:version')
  package(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('version',ParseIntPipe) version:number){
    return this.db.scoped(s,tx=>packagePreview(tx,id,version));
  }
  @Put()
  @body(options)
  queue(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const input=parse(options,raw);
    if(input.review&&input.format!=='review')throw new BadRequestException('Evidence belongs to review packages only.');
    if(new Set(input.sheets).size!==input.sheets.length)throw new BadRequestException('Do not repeat a sheet.');
    if(input.format==='pdf'&&!input.sheets.length)throw new BadRequestException('Select at least one sheet.');
    if(['png','svg'].includes(input.format)&&(input.sheets.length!==1||!Object.hasOwn(layouts,input.sheets[0])&&input.sheets[0]!=='sld'))
      throw new BadRequestException('Choose one drawing for image output.');
    if(input.format==='dxf'&&(input.sheets.length!==1||!Object.hasOwn(layouts,input.sheets[0])))throw new BadRequestException('Select a plan for DXF.');
    return this.db.scoped(s,async tx=>{
      const [d]=await tx.select({archived:drawings.archived}).from(drawings).where(eq(drawings.id,id)).for('update');
      if(!d)throw new NotFoundException();
      if(d.archived)throw new ConflictException('Restore the design before exporting.');
      const [{count}]=await tx.select({count:sql<number>`count(*)::integer`}).from(jobs).where(inArray(jobs.state,['queued','running']));
      if(count>=20)throw new ConflictException('Wait for another workspace export to finish.');
      const data=await prepare(tx,s,id,input);
      const [item]=await tx.insert(jobs).values({...keyFor(s,id),...data,actor:s.actor,version:input.version,
        expires:sql`now()+${input.retention}*interval '1 day'`}).returning(columns);
      await record(tx,s,id,item.version,'Export queued',item.name);
      return item;
    });
  }
  @Put('import')
  @body(upload)
  async restore(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {archive,apply,name}=parse(upload,raw),{checksum,...source}=archive;
    if(hash(source)!==checksum)throw new BadRequestException('Archive checksum mismatch. Choose the unmodified JSON export.');
    const d=validateSave({drawing:source.drawing,version:0}).drawing;
    const problems=await this.db.scoped(s,async tx=>{
      const errors:string[]=[];
      const [dest]=await tx.select({site:drawings.site,archived:drawings.archived}).from(drawings).where(eq(drawings.id,id));
      if(!dest||dest.archived)throw new NotFoundException('Choose an active destination drawing.');
      if(d.site){
        const [site]=await tx.select({data:projects.data}).from(locations).innerJoin(projects,eq(projects.id,locations.project)).where(eq(locations.id,d.site));
        if(!site||(site.data as {archived?:boolean}).archived)errors.push('Original location missing or archived in this workspace.');
      }
      if(d.equipment)try{await checkSelection(tx,s.org,d.equipment,d.ratings,d.footprint);}catch(e){
        if(!(e instanceof BadRequestException))throw e;
        errors.push(e.message);
      }
      const catalog=await models(tx,s.org);
      if(d.engineering){const error=checkSchedule(d.engineering,catalog);if(error)errors.push(error);}
      for(const p of d.panels){
        if(!p.variant)continue;
        const m=catalog.find(m=>m.id===p.variant!.id&&m.version===p.variant!.version)?.data;
        if(m?.kind!=='module'||m.widthMm!==p.footprint?.widthMm||m.heightMm!==p.footprint.heightMm||
          (['watts','voc','vmp','isc','imp','systemV','vocCoeff','vmpCoeff','technology'] as const).some(k=>m[k]!==p.variant![k]))
          errors.push('Module unavailable or changed: '+p.variant.label+' R'+p.variant.version);
      }
      const available=await references(tx,d);
      for(const f of source.attachments)if(!available.some(a=>a.id===f.id&&a.sha===f.sha&&a.site===f.site&&a.model===f.model&&a.revision===f.revision))
        errors.push('Attachment missing or changed: '+f.name);
      return [...new Set(errors)];
    });
    const preview={name:d.name,source:archive.source,checksum,panels:d.panels.length,strings:d.strings.length,inverters:d.inverters.length,
      attachments:source.attachments.length,dimensions:d.dimensions?.length??0,regions:d.roof.regions?.length??0,problems};
    if(!apply)return preview;
    if(problems.length)throw new ConflictException('Resolve import issues before applying.');
    const saved=await this.repo.save(s,randomUUID(),validateSave({version:0,drawing:{...d,name:name||d.name}}),
      {id:archive.source.id,version:archive.source.version,kind:'Imported'});
    return {...preview,id:saved.id};
  }
  @Put(':job/manage')
  @body(action)
  manage(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const {action:a}=parse(action,raw);
    return this.db.scoped(s,async tx=>{
      const [entry]=await tx.select(columns).from(jobs).where(match(id,job)).for('update');
      if(!entry||entry.state==='deleted')throw new NotFoundException();
      if(a==='retry'){
        if(!['failed','cancelled'].includes(entry.state)||entry.expires.getTime()<=Date.now())throw new ConflictException('Choose an unexpired failed or cancelled export.');
        const [copy]=await tx.select({payload:jobs.payload}).from(jobs).where(match(id,job));
        if(!copy.payload)throw new ConflictException('Export input has expired.');
        const [item]=await tx.insert(jobs).values({...keyFor(s,id),version:entry.version,actor:s.actor,name:entry.name,
          expires:entry.expires,manifest:entry.manifest,payload:copy.payload}).returning(columns);
        await record(tx,s,id,entry.version,'Export retried',item.name);
        return item;
      }
      if(a==='cancel'&&!['queued','running'].includes(entry.state))throw new ConflictException('This job already stopped.');
      const [updated]=await tx.update(jobs).set({state:a==='cancel'?'cancelled':'deleted',lease:null,content:null,
        ...a==='delete'?{payload:null}:{}}).where(match(id,job)).returning(columns);
      await record(tx,s,id,entry.version,a==='cancel'?'Export cancelled':'Export removed',entry.name);
      return updated;
    });
  }
  @Post(':job/link')
  link(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string){
    return this.db.scoped(s,async tx=>{
      const [item]=await tx.select({expires:jobs.expires,state:jobs.state}).from(jobs).where(match(id,job));
      if(item?.state!=='ready'||item.expires.getTime()<=Date.now())throw new NotFoundException();
      const expires=String(Math.min(Date.now()+60000,item.expires.getTime()));
      return {url:'/api/v1/drawings/'+id+'/exports/'+job+'/file?expires='+expires+'&sig='+signed(s,id,job,expires)};
    });
  }
  @Get(':job/file')
  async download(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,
    @Query('expires') expires:string,@Query('sig') sig:string){
    if(typeof sig!=='string'||typeof expires!=='string'||!/^\d{13}$/.test(expires)||Number(expires)<=Date.now()||
      !/^[a-f0-9]{64}$/.test(sig)||!timingSafeEqual(Buffer.from(sig),Buffer.from(signed(s,id,job,expires))))throw new ForbiddenException('Download link expired or invalid.');
    const [item]=await this.db.scoped(s,tx=>tx.select({name:jobs.name,content:jobs.content,sha:jobs.sha}).from(jobs)
      .where(and(match(id,job),eq(jobs.state,'ready'),sql`${jobs.expires}>now()`)));
    if(!item?.content)throw new NotFoundException();
    const bytes=Buffer.from(item.content,'base64');
    if(createHash('sha256').update(bytes).digest('hex')!==item.sha)throw new ConflictException('Artifact integrity check failed. Generate a new file.');
    return new StreamableFile(bytes,{type:mime[item.name.split('.').pop()!],disposition:'attachment; filename="'+item.name+'"',length:bytes.length});
  }
}
