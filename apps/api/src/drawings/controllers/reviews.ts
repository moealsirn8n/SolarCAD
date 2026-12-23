import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,NotFoundException,Param,ParseUUIDPipe,Post,Put,UseGuards} from '@nestjs/common';
import {ApiBody,ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import {randomUUID} from 'node:crypto';
import {and,desc,eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {Database,type Scope,type Tx} from '../../database';
import {Current,SessionGuard,WorkspaceScope} from '../../identity/access';
import {IdentityStore,digest,token,type Principal} from '../../identity/store';
import {activity,discussion,drawings,leases,shares,versions} from '../schema';
import {DrawingRepository} from '../persistence/repository';
import {validateSave} from '../validation';
import {holder,keyFor,lockDesign,record} from '../persistence/coordination';
import {electricalReport} from '../engineering';
import {present} from '../presentation';

const statuses=['In review','Changes requested','Approved'] as const;
const version=z.int().positive().max(2147483647);
const label=z.string().trim().min(1).max(80);
const note=z.string().trim().min(1).max(1600);
const command=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('Name'),version,label:label.or(z.literal(''))}),
  z.strictObject({action:z.literal('Template'),version,enabled:z.boolean()}),
  z.strictObject({action:z.literal('Duplicate'),version,name:label,fromTemplate:z.uuid().optional()}),
  z.strictObject({action:z.literal('Restore'),version,expected:version}),
  z.strictObject({action:z.enum(statuses),version,note:note.optional(),expectedEvent:z.uuid().nullable().optional()}),
  z.strictObject({action:z.literal('Comment'),version,body:note}),
  z.strictObject({action:z.literal('Edit'),version,id:z.uuid(),body:note}),
  z.strictObject({action:z.enum(['Remove','Resolve','Reopen']),version,id:z.uuid()}),
  z.strictObject({action:z.literal('Publish'),version,days:z.int().min(1).max(90)}),
  z.strictObject({action:z.literal('Revoke'),version,id:z.uuid()})
]);
const leaseAction=z.strictObject({action:z.enum(['acquire','renew','release']),version});
const submitted=(schema:z.ZodType)=>ApiBody({schema:z.toJSONSchema(schema,{target:'openapi-3.0'}) as import('@nestjs/swagger/dist/interfaces/open-api-spec.interface').SchemaObject});
function parse<S extends z.ZodType>(schema:S,raw:unknown){
  const found=schema.safeParse(raw);
  if(!found.success)throw new BadRequestException('Check the revision, action and required fields.');
  return found.data;
}
function revision(id:string,v:number){return and(eq(versions.drawingId,id),eq(versions.version,v));}
async function snapshot(tx:Tx,id:string,v:number){
  const [row]=await tx.select().from(versions).where(revision(id,v));
  if(!row)throw new NotFoundException('Revision unavailable.');
  return row;
}
const author=(column:typeof versions.author|typeof activity.actor|typeof discussion.author)=>sql<string>`coalesce(public.design_author(${column}),'Earlier contributor')`;
const status=sql<string>`coalesce((select a.action from design_activity a where a.org_id=design_versions.org_id
 and a.workspace_id=design_versions.workspace_id and a.drawing_id=design_versions.drawing_id
 and a.version=design_versions.version and a.action in ('In review','Approved','Changes requested') order by a.created desc,a.id desc limit 1),'Draft')`;

@ApiTags('Design revisions')
@Controller('presentations')
export class PresentationController {
  constructor(private readonly identity:IdentityStore){}
  @Post('open')
  async open(@Body() raw:unknown){
    const {key}=parse(z.strictObject({key:z.string().regex(/^[a-f0-9]{64}$/)}),raw);
    const result=await this.identity.tx(async tx=>(await tx.query('select public.open_presentation($1) as view',[digest(key)])).rows[0].view);
    if(!result)throw new NotFoundException('This presentation is no longer available.');
    return result;
  }
}

@ApiTags('Design revisions')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('drawings/:id')
export class ReviewsController {
  constructor(private readonly db:Database,private readonly repo:DrawingRepository){}
  @Get('lock')
  async state(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [row]=await tx.select({version:drawings.version,archived:drawings.archived}).from(drawings).where(eq(drawings.id,id));
      if(!row)throw new NotFoundException();
      return {...row,lock:await holder(tx,id,s)};
    });
  }
  @Put('lock')
  @submitted(leaseAction)
  async lock(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const {action,version}=parse(leaseAction,raw);
    return this.db.scoped(s,async tx=>{
      const row=await lockDesign(tx,id);
      const lock=await holder(tx,id,s);
      if(action==='acquire'){
        if(row.archived||row.version!==version)throw new ConflictException('The drawing changed. Open the latest version or save a copy.');
        if(lock)throw new ConflictException(lock.name+' already holds the edit lock.');
      }else if(!lock?.mine)throw new ConflictException('Edit lock lost. Review the latest version before continuing.');
      const key=action==='acquire'?token():s.lease!;
      const values={holder:s.actor,digest:digest(key),expires:action==='release'?sql`clock_timestamp()`:sql`clock_timestamp()+interval '90 seconds'`};
      await tx.insert(leases).values({...keyFor(s,id),...values}).onConflictDoUpdate({
        target:[leases.org,leases.workspace,leases.drawingId],set:values});
      if(action!=='renew')await record(tx,s,id,row.version,action==='release'?'Released edit lock':'Locked for editing');
      return {version:row.version,key:action==='release'?undefined:key,lock:await holder(tx,id,{...s,lease:key})};
    });
  }
  @Get('revisions')
  async list(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const [row]=await tx.select({site:drawings.site}).from(drawings).where(eq(drawings.id,id));
      if(!row)throw new NotFoundException();
      const revisions=await tx.select({version:versions.version,created:versions.created,author:author(versions.author),
        label:versions.label,template:versions.template,status,
        decisionId:sql<string|null>`(select a.id from design_activity a where a.org_id=design_versions.org_id
          and a.workspace_id=design_versions.workspace_id and a.drawing_id=design_versions.drawing_id
          and a.version=design_versions.version and a.action in ('In review','Approved','Changes requested')
          order by a.created desc,a.id desc limit 1)`,name:sql<string>`${versions.snapshot}->>'name'`})
        .from(versions).where(eq(versions.drawingId,id)).orderBy(desc(versions.version));
      const templates=await tx.select({id:versions.drawingId,version:versions.version,label:versions.label,
        name:sql<string>`${versions.snapshot}->>'name'`}).from(versions).innerJoin(drawings,eq(drawings.id,versions.drawingId))
        .where(and(eq(versions.template,true),eq(drawings.archived,false))).orderBy(desc(versions.created));
      const alternatives=await tx.select({id:drawings.id,version:drawings.version,name:sql<string>`${drawings.drawing}->>'name'`})
        .from(drawings).where(and(eq(drawings.archived,false),row.site?eq(drawings.site,row.site):sql`${drawings.site} is null`)).orderBy(desc(drawings.updated));
      const events=await tx.select({id:activity.id,version:activity.version,created:activity.created,author:author(activity.actor),action:activity.action,detail:activity.detail})
        .from(activity).where(eq(activity.drawingId,id)).orderBy(desc(activity.created),desc(activity.id)).limit(250);
      const links=await tx.select({id:shares.id,version:shares.version,expires:shares.expires,revoked:shares.revoked})
        .from(shares).where(eq(shares.drawingId,id)).orderBy(desc(shares.created));
      return {revisions,templates,alternatives,events,links};
    });
  }
  @Get('revisions/:v')
  async details(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('v') v:string){
    const n=parse(version,Number(v));
    return this.db.scoped(s,async tx=>{
      const row=await snapshot(tx,id,n);
      const comments=await tx.select({id:discussion.id,created:discussion.created,updated:discussion.updated,
        body:discussion.body,resolved:discussion.resolved,author:author(discussion.author),mine:eq(discussion.author,s.actor).mapWith(Boolean)})
        .from(discussion).where(and(eq(discussion.drawingId,id),eq(discussion.version,n),sql`${discussion.body}<>''`)).orderBy(discussion.created);
      return {version:n,drawing:row.snapshot,comments,presentation:present(row)};
    });
  }
  @Post('revisions')
  @submitted(command)
  async action(@Current() p:Principal,@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const c=parse(command,raw);
    const {action,version:v}=c;
    const decision=action==='Approved'||action==='Changes requested';
    const commenting=['Comment','Edit','Remove','Resolve','Reopen'].includes(action);
    if(decision?!p.review:commenting?!p.review&&!s.write:!s.write)throw new ForbiddenException('Insufficient design permissions.');
    const key={...keyFor(s,id),version:v};
    if(action==='Duplicate'||action==='Restore'){
      const source=action==='Duplicate'&&c.fromTemplate||id;
      const drawing=await this.db.scoped(s,async tx=>{
        const [target]=await tx.select().from(drawings).where(eq(drawings.id,id));
        if(!target||target.archived)throw new NotFoundException();
        const row=await snapshot(tx,source,v);
        const d=validateSave({version:v,drawing:row.snapshot}).drawing;
        if(action==='Restore')return d;
        if(c.fromTemplate){
          const [original]=await tx.select({archived:drawings.archived}).from(drawings).where(eq(drawings.id,source));
          if(!row.template||original?.archived)throw new ConflictException('Template no longer available.');
        }
        return {...d,name:c.name,site:target.site??undefined,cadHistory:undefined};
      });
      const restore=action==='Restore';
      return this.repo.save(s,restore?id:randomUUID(),validateSave({drawing,version:restore?c.expected:0}),
        {id:source,version:v,kind:restore?'Restored':c.fromTemplate?'From template':'Duplicated'});
    }
    return this.db.scoped(s,async tx=>{
      const row=await lockDesign(tx,id);
      if(row.archived&&action!=='Revoke')throw new ConflictException('Restore the archived drawing first.');
      const rev=await snapshot(tx,id,v);
      if(action==='Approved'||action==='Publish'){
        const result=electricalReport(validateSave({drawing:rev.snapshot,version:v}).drawing);
        const issue=result.findings.find(f=>f.level==='Limit');
        if(issue)throw new ConflictException('Resolve electrical limits in Validation before approval or sharing. '+issue.text);
      }
      let detail='',keyText:string|undefined;
      if(action==='Name'||action==='Template'){
        await tx.update(versions).set(action==='Name'?{label:c.label}:{template:c.enabled}).where(revision(id,v));
        detail=action==='Name'?c.label:c.enabled?'Added':'Removed';
      }else if(action==='Comment'){
        const [result]=await tx.insert(discussion).values({...key,author:s.actor,body:c.body}).returning({id:discussion.id});
        detail=result.id;
      }else if(action==='Publish'){
        const [r]=await tx.select({status}).from(versions).where(revision(id,v));
        if(r.status!=='Approved')throw new ConflictException('Approve this revision before sharing.');
        keyText=token();
        const [link]=await tx.insert(shares).values({...key,digest:digest(keyText),presentation:present(rev),
          expires:sql`clock_timestamp()+${c.days}*interval '1 day'`}).returning({id:shares.id});
        detail=link.id;
      }else if(action==='Revoke'){
        const result=await tx.update(shares).set({revoked:true}).where(and(eq(shares.id,c.id),eq(shares.drawingId,id),eq(shares.version,v),eq(shares.revoked,false)));
        if(!result.rowCount)throw new NotFoundException();
        detail=c.id;
      }else if('id' in c){
        const match=and(eq(discussion.id,c.id),eq(discussion.drawingId,id),eq(discussion.version,v),sql`${discussion.body}<>''`);
        const [item]=await tx.select().from(discussion).where(match);
        if(!item)throw new NotFoundException();
        if((action==='Edit'||action==='Remove')&&item.author!==s.actor)throw new ForbiddenException('Only the author can edit this comment.');
        await tx.update(discussion).set(action==='Edit'||action==='Remove'?{body:action==='Edit'?c.body:'',updated:new Date()}:{resolved:action==='Resolve'}).where(match);
        detail=c.id;
      }else{
        const previous=await tx.execute(sql`select id,action from design_activity
          where org_id=${s.org} and workspace_id=${s.workspace} and drawing_id=${id} and version=${v}
          and action in ('In review','Changes requested','Approved') order by created desc,id desc limit 1`);
        const last=previous.rows[0],current=last?.action??'Draft';
        if(c.expectedEvent!==undefined&&c.expectedEvent!==(last?.id??null))
          throw new ConflictException('Another review round has started. Refresh before deciding.');
        if(action==='In review'?current!=='Draft'&&current!=='Changes requested':current!=='In review')
          throw new ConflictException('Review state changed. Refresh to see the decision.');
        if(action==='Changes requested'&&!c.note)throw new BadRequestException('Explain the requested changes.');
        if(action==='Approved'){
          const [open]=await tx.select({id:discussion.id}).from(discussion).where(and(eq(discussion.drawingId,id),
            eq(discussion.version,v),eq(discussion.resolved,false),sql`${discussion.body}<>''`)).limit(1);
          if(open)throw new ConflictException('Resolve the open comments before approval.');
        }
        detail=c.note??'';
      }
      await record(tx,s,id,v,action,detail);
      return {action,version:v,key:keyText};
    });
  }
}
