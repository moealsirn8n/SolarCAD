import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,NotFoundException,Param,ParseUUIDPipe,Post,UseGuards} from '@nestjs/common';
import {ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import {Throttle} from '@nestjs/throttler';
import {sql} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Database,type Scope,type Tx} from '../database';
import {Current,SessionGuard,WorkspaceScope} from '../identity/access';
import {read} from '../identity/auth';
import type {Principal} from '../identity/store';
import {closed,severities,workflows,type Result,type Board,type Decision,type Event} from './workflows';

const build=process.env.SOLARCAD_BUILD_ID||'local';
const note=z.string().trim().min(1).max(1600);
const fields={
  title:note.max(120),workflow:z.enum(workflows.map(([name])=>name)),
  steps:note,expected:note,actual:note
};
const ref={id:z.uuid(),version:z.int().positive()};
const commands=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('Report'),...fields,severity:z.enum(severities)}),
  z.strictObject({action:z.literal('Pass'),...fields}),
  z.strictObject({action:z.literal('Edit'),...ref,...fields,severity:z.enum(severities)}),
  z.strictObject({action:z.literal('Assign'),...ref,owner:z.uuid(),severity:z.enum(severities)}),
  z.strictObject({action:z.literal('Fix'),...ref,fix:note}),
  z.strictObject({action:z.literal('Retest'),...ref,passed:z.boolean(),retest:note}),
  z.strictObject({action:z.literal('Withdraw'),...ref,reason:note}),
  z.strictObject({action:z.literal('Decide'),checkpoint:z.string().regex(/^\d{1,20}$/),decision:z.enum(['Hold','Recommend wider testing']),reason:note})
]);

const columns=sql`id,version,seq,actor,public.design_author(actor) AS author,created,build,action,data,
  public.design_author((data->>'owner')::uuid) AS "ownerName",public.design_author((data->>'reporter')::uuid) AS "reporterName"`;
const where=(s:Scope)=>sql`org_id=${s.org} AND workspace_id=${s.workspace}`;
async function board(tx:Tx,s:Scope):Promise<Board>{
  const entries=(await tx.execute(sql`SELECT ${columns} FROM (
    SELECT DISTINCT ON(id) * FROM pilot_records WHERE ${where(s)}
    ORDER BY id,version DESC) latest ORDER BY seq DESC`)).rows as unknown as Event[];
  const decision=entries.find(e=>e.action==='Decide') as unknown as Event<Decision>|undefined;
  const items=entries.filter(e=>e.action!=='Decide');
  const missing=workflows.map(([name])=>name).filter(name=>!items.some(e=>e.build===build&&
    e.data.workflow===name&&['Passed','Verified'].includes(e.data.state)));
  const blockers=items.filter(e=>!closed(e.data)&&['Critical','High'].includes(e.data.severity!)).length;
  return {items,decision,checkpoint:entries[0]?.seq??'0',missing,blockers,build};
}
function denied(){throw new ForbiddenException('Your role cannot make this change.');}
function changed(){throw new ConflictException('Feedback changed. Refresh the list before continuing.');}
function requireState(ok:boolean){if(!ok)throw new ConflictException('This action is unavailable at the current stage.');}

@ApiTags('Private beta')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('pilot')
export class PilotController {
  constructor(private readonly db:Database){}
  @Get()
  list(@WorkspaceScope() scope:Scope){
    return this.db.scoped(scope,tx=>board(tx,scope));
  }
  @Get(':id')
  history(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const events=await tx.execute(sql`SELECT ${columns} FROM pilot_records WHERE ${where(s)} AND id=${id} ORDER BY version DESC`);
      if(!events.rowCount)throw new NotFoundException();
      return events.rows;
    });
  }
  @Post()
  @Throttle({default:{limit:50,ttl:60000}})
  async record(@WorkspaceScope() s:Scope,@Current() p:Principal,@Body() body:unknown){
    const c=read(commands,body);
    return this.db.scoped(s,async tx=>{
      // A decision must cover the exact workspace results the owner reviewed.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'pilot/'+s.org+'/'+s.workspace},0))`);
      const append=async(data:Result|Decision,id:string=randomUUID(),version=1)=>{
        await tx.execute(sql`INSERT INTO pilot_records(org_id,workspace_id,id,version,actor,build,action,data)
          VALUES (${s.org},${s.workspace},${id},${version},${s.actor},${build},${c.action},${JSON.stringify(data)}::jsonb)`);
        return {id,version};
      };
      if(c.action==='Decide'){
        if(!p.owner)denied();
        const state=await board(tx,s);
        if(c.checkpoint!==state.checkpoint)changed();
        if(c.decision!=='Hold'&&(state.blockers||state.missing.length))
          throw new ConflictException('Resolve high and critical issues and test every workflow on this build first.');
        return append({decision:c.decision,reason:c.reason},state.decision?.id,(state.decision?.version??0)+1);
      }
      const details=(v:Extract<z.infer<typeof commands>,{title:string}>)=>({
        title:v.title,workflow:v.workflow,steps:v.steps,expected:v.expected,actual:v.actual
      });
      if(c.action==='Report'||c.action==='Pass'){
        return append({...details(c),reporter:p.id,state:c.action==='Report'?'Reported':'Passed',
          severity:c.action==='Report'?c.severity:undefined});
      }
      const row=(await tx.execute(sql`SELECT version,data FROM pilot_records WHERE ${where(s)}
        AND id=${c.id} AND action<>'Decide' ORDER BY version DESC LIMIT 1`)).rows[0];
      if(!row)throw new NotFoundException();
      if(row.version!==c.version)changed();
      const r=row.data as Result;
      const mine=r.reporter===p.id;
      if(c.action==='Withdraw'){
        if(!p.manage&&(!mine||!['Reported','Passed'].includes(r.state)))denied();
        requireState(r.state!=='Withdrawn');
        r.state='Withdrawn';r.reason=c.reason;
      }else if(c.action==='Edit'){
        if(!mine&&!p.manage)denied();
        requireState(r.state==='Reported');
        Object.assign(r,details(c),{severity:c.severity});
      }else if(c.action==='Assign'){
        if(!p.manage)denied();
        requireState(!closed(r));
        const target=await tx.execute(sql`SELECT public.design_author(${c.owner}::uuid) AS name`);
        if(!target.rows[0].name)throw new BadRequestException('Choose a member of this workspace.');
        r.owner=c.owner;r.severity=c.severity;
        if(r.state==='Reported')r.state='In progress';
      }else if(c.action==='Fix'){
        if(!p.manage&&p.id!==r.owner)denied();
        requireState(r.state==='In progress'&&!!r.owner);
        r.fix=c.fix;delete r.retest;r.state='Retest';
      }else{
        if(!mine&&!p.manage)denied();
        requireState(r.state==='Retest');
        r.retest=c.retest;r.state=c.passed?'Verified':'In progress';
      }
      return append(r,c.id,c.version+1);
    });
  }
}
