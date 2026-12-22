import {duplicateModel} from '../projects/catalog-links';
import {modelBatch} from '../projects/equipment-schema';
import {modelKey} from '../projects/equipment-types';
import {mediaChanges,reviseMedia} from '../projects/media';
import {snapshot} from '../operations/telemetry';
import {BadRequestException,Body,CanActivate,ConflictException,Controller,ExecutionContext,ForbiddenException,Get,Headers,Injectable,Module,Post,Req,UseGuards,type RawBodyRequest} from '@nestjs/common';
import {ApiCookieAuth,ApiHeader,ApiTags} from '@nestjs/swagger';
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import type {Request} from 'express';
import {z} from 'zod';
import {Current,SessionGuard,type UserRequest} from '../identity/access';
import type {Principal} from '../identity/store';
import {equipment} from '../projects/catalog';
import {body,input,log,PlatformStore} from './store';
import {releaseInfo} from '../operations/release';
import {change,Billing,changePlan,event,recordPayment,terms} from './billing';

@ApiTags('Subscriptions')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('subscriptions')
class Subscriptions {
  constructor(private store:PlatformStore,private billing:Billing){}
  @Get()
  summary(@Current() p:Principal){return this.billing.summary(p.org,p.owner);}
  @Post('change')
  @body(change)
  update(@Current() p:Principal,@Body() raw:unknown){
    return this.store.tx(tx=>changePlan(tx,p.org,p.id,input(change,raw)));
  }
  @Get('notices')
  notices(@Current() p:Principal){
    return this.store.tx(async tx=>({
      operator:!!(await tx.query('SELECT 1 FROM platform_operators WHERE account=$1',[p.id])).rowCount,
      notices:(await tx.query('SELECT * FROM platform_messages WHERE visible ORDER BY updated DESC')).rows
    }));
  }
}

@ApiTags('Sandbox provider')
@Controller('billing')
class ProviderEvents {
  constructor(private store:PlatformStore){}
  @Post('webhook')
  @ApiHeader({name:'x-solarcad-signature',required:true})
  @body(event)
  accept(@Req() req:RawBodyRequest<Request>,@Headers('x-solarcad-signature') header:string,@Body() raw:unknown){
    const secret=process.env.BILLING_WEBHOOK_SECRET;
    const m=typeof header==='string'&&/^t=(\d{10}),v1=([a-f0-9]{64})$/.exec(header);
    if(!secret||!req.rawBody||!m||Math.abs(Date.now()/1000-Number(m[1]))>300)throw new ForbiddenException('Invalid provider signature.');
    const expected=createHmac('sha256',secret).update(m[1]+'.').update(req.rawBody).digest();
    if(!timingSafeEqual(expected,Buffer.from(m[2],'hex')))throw new ForbiddenException('Invalid provider signature.');
    const item=input(event,raw);
    return this.store.tx(tx=>recordPayment(tx,item,'provider'));
  }
}
@Injectable()
class OperatorGuard implements CanActivate{
  constructor(private store:PlatformStore){}
  async canActivate(ctx:ExecutionContext){
    const p=ctx.switchToHttp().getRequest<UserRequest>().principal;
    return this.store.operator(p.id,async()=>true);
  }
}
const version=z.int().min(0);
const command=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('plan'),id:z.uuid().optional(),version,terms}),
  z.strictObject({action:z.literal('availability'),id:z.uuid(),active:z.boolean()}),
  z.strictObject({action:z.literal('flag'),key:z.string().max(40),enabled:z.boolean()}),
  z.strictObject({action:z.literal('message'),id:z.uuid().optional(),title:z.string().trim().min(1).max(90),body:z.string().trim().min(1).max(900),visible:z.boolean()}),
  z.strictObject({action:z.literal('remove'),id:z.uuid()}),
  z.strictObject({action:z.literal('account'),id:z.uuid(),disabled:z.boolean()}),
  z.strictObject({action:z.literal('organization'),id:z.uuid(),suspended:z.boolean()}),
  z.strictObject({action:z.literal('subscription'),id:z.uuid(),data:change}),
  z.strictObject({action:z.literal('job'),id:z.uuid(),operation:z.enum(['cancel','retry','delete'])}),
  z.strictObject({action:z.literal('equipment'),id:z.uuid().optional(),version,data:equipment,media:mediaChanges,restore:z.literal(true).optional()}),
  z.strictObject({action:z.literal('shareEquipment'),items:modelBatch,includeFiles:z.boolean()}),
  z.strictObject({action:z.literal('sharedBatch'),operation:z.enum(['retire','restore','purge']),items:modelBatch}),
  z.strictObject({action:z.literal('retire'),id:z.uuid(),retired:z.boolean(),version:version.optional()})
]);
@ApiTags('Platform administration')
@ApiCookieAuth()
@UseGuards(SessionGuard,OperatorGuard)
@Controller('platform')
class PlatformAdmin {
  constructor(private store:PlatformStore){}
  @Get()
  dashboard(@Current() p:Principal){
    return this.store.operator(p.id,async tx=>{
      const rows=async(text:string)=>(await tx.query(text)).rows;
      const organizations=await rows(`SELECT o.id,o.name,o.created,s.revision,s.suspended,s.status,s.offer,s.cycle,s.due,s.generation,
        s.event_sequence,v.version,v.terms->>'name' AS plan,v.terms->'limits' AS limits,a.email AS owner,sc_usage(o.id) AS usage,n.terms->>'name' AS pending
        FROM organizations o JOIN subscriptions s ON o.id=s.org JOIN plan_versions v ON v.id=s.offer
        LEFT JOIN plan_versions n ON n.id=s.pending LEFT JOIN organization_profiles op ON op.org_id=o.id
        LEFT JOIN accounts a ON a.id=op.account ORDER BY o.created DESC`);
      const accounts=await rows(`SELECT a.id,a.email,a.name,a.created,a.verified,a.disabled,p.account IS NOT NULL AS operator
        FROM accounts a LEFT JOIN platform_operators p ON p.account=a.id ORDER BY a.created DESC`);
      const health=(await rows(`SELECT now() AS checked,EXISTS(SELECT FROM pg_stat_activity WHERE usename='sc_exporter' AND datname=current_database()) AS exporter,
        (SELECT count(*) FROM design_exports WHERE state IN ('running','queued'))::int AS waiting,
        (SELECT count(*) FROM subscriptions WHERE due<now())::int AS due`))[0];
      const readiness=(await rows(`SELECT
        (SELECT count(*)::int FROM subscriptions WHERE status='past_due') AS overdue,
        (SELECT count(*)::int FROM payment_events WHERE outcome='mismatch') AS mismatches,
        (SELECT count(*)::int FROM billing_invoices) AS invoices,
        (SELECT count(*)::int FROM billing_invoices i
          JOIN plan_versions v ON v.id=i.offer JOIN payment_events e ON e.id=i.event_id
          WHERE i.org<>e.org OR e.kind<>'invoice.paid' OR e.outcome<>'applied' OR i.end_at<=i.start_at
            OR i.total IS DISTINCT FROM (v.terms->>i.cycle)::int) AS exceptions`))[0];
      const release=releaseInfo(await rows('SELECT * FROM public.sc_release_ledger()'));
      return {organizations,accounts,readiness,health:{...health,release,metrics:snapshot()},
        plans:await rows("SELECT * FROM published_plans ORDER BY active DESC,(terms->>'monthly')::int"),
        features:await rows('SELECT * FROM platform_features ORDER BY key'),
        catalog:await rows('SELECT DISTINCT ON (id) * FROM shared_equipment ORDER BY id,version DESC'),
        messages:await rows('SELECT * FROM platform_messages ORDER BY updated DESC'),
        invoices:await rows('SELECT * FROM billing_invoices ORDER BY issued DESC LIMIT 200'),
        usage:await rows('SELECT month,sum(calls)::int AS calls FROM api_usage GROUP BY month ORDER BY month DESC LIMIT 12'),
        events:await rows('SELECT * FROM payment_events ORDER BY created DESC LIMIT 200'),
        jobs:await rows(`SELECT id,org_id,created,version,state,progress,attempts,message,bytes,expires FROM design_exports
          WHERE state<>'deleted' ORDER BY created DESC LIMIT 200`),
        audit:await rows(`SELECT l.*,a.email FROM platform_log l LEFT JOIN accounts a ON a.id=l.actor ORDER BY l.created DESC LIMIT 250`),
        security:await rows(`SELECT i.id,i.created,i.action,i.org_id,a.email,
          CASE WHEN i.action IN ('member.updated','member.removed','owner.transferred') THEN i.target END AS member
          FROM identity_events i LEFT JOIN accounts a
          ON a.id=i.account ORDER BY i.created DESC LIMIT 250`)};
    });
  }
  @Post('manage')
  @body(command)
  manage(@Current() p:Principal,@Body() raw:unknown){
    const c=input(command,raw);
    return this.store.operator(p.id,async tx=>{
      const write=async(text:string,args:unknown[])=>{
        if(!(await tx.query(text,args)).rowCount)throw new ConflictException('This entry is protected or changed. Refresh the page.');
      };
      let id='id' in c?c.id:undefined;
      let org:string|null=null;
      switch(c.action){
        case 'plan':{
          const offer=c.terms;
          await tx.query("SELECT pg_advisory_xact_lock(4180120)");
          const previous=(await tx.query('SELECT * FROM published_plans WHERE plan=$1',[c.id])).rows[0];
          if(c.id&&!previous||c.version!==(previous?.version??0))throw new ConflictException('A newer plan version exists.');
          if(previous?.baseline&&(offer.monthly||offer.annual||offer.trial))throw new BadRequestException('The default plan must remain free and cannot offer a trial.');
          if((await tx.query("SELECT 1 FROM published_plans WHERE lower(terms->>'name')=lower($1) AND plan IS DISTINCT FROM $2",[offer.name,c.id])).rowCount)
            throw new ConflictException('Choose a unique plan name.');
          if((await tx.query('SELECT key FROM platform_features WHERE key=ANY($1)',[offer.features])).rowCount!==offer.features.length)
            throw new BadRequestException('Invalid or duplicated feature.');
          if(!id)id=(await tx.query('INSERT INTO service_plans DEFAULT VALUES RETURNING id')).rows[0].id;
          await write('INSERT INTO plan_versions(plan,version,terms) VALUES($1,$2,$3)',[id,c.version+1,offer]);
          break;
        }
        case 'availability':
          await write('UPDATE service_plans SET active=$2 WHERE id=$1 AND NOT baseline',[id,c.active]);break;
        case 'flag':
          await write('UPDATE platform_features SET enabled=$2 WHERE key=$1',[c.key,c.enabled]);break;
        case 'message':
          if(id)await write('UPDATE platform_messages SET title=$2,body=$3,visible=$4,updated=now() WHERE id=$1',[id,c.title,c.body,c.visible]);
          else{
            id=randomUUID();
            await write('INSERT INTO platform_messages(id,title,body,visible) VALUES($1,$2,$3,$4)',[id,c.title,c.body,c.visible]);
          }
          break;
        case 'remove':
          await write('DELETE FROM platform_messages WHERE id=$1',[id]);break;
        case 'account':
          await write('UPDATE accounts SET disabled=$2 WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM platform_operators WHERE account=$1)',[id,c.disabled]);
          if(c.disabled)await tx.query('DELETE FROM device_sessions WHERE account=$1',[id]);
          break;
        case 'organization':
          org=c.id;
          await write('UPDATE subscriptions SET suspended=$2,revision=revision+1 WHERE org=$1',[org,c.suspended]);break;
        case 'subscription':
          org=c.id;
          await changePlan(tx,org,p.id,c.data,true);break;
        case 'job':{
          const job=(await tx.query('SELECT org_id FROM design_exports WHERE id=$1',[id])).rows[0];
          if(!job||!(await tx.query('SELECT sc_job($1,$2) AS id',[id,c.operation])).rows[0].id)
            throw new ConflictException('Job no longer available for this operation.');
          org=job.org_id;break;
        }
        case 'shareEquipment':{
          if(!p.write||!p.manage)throw new ForbiddenException('Workspace management access required.');
          org=p.org;
          await tx.query('SELECT pg_advisory_xact_lock(4180121)');
          if((await tx.query('SELECT suspended FROM subscriptions WHERE org=$1',[org])).rows[0]?.suspended)throw new ForbiddenException();
          const current=(await tx.query('SELECT DISTINCT ON(id) id,version,data FROM shared_equipment ORDER BY id,version DESC')).rows;
          for(const item of c.items){
            const target=randomUUID();
            const data=(await tx.query('SELECT sc_share_private($1,$2,$3,$4,$5) AS data',
              [org,item.id,item.version,target,c.includeFiles])).rows[0].data;
            if(!data)throw new ConflictException('Private equipment changed. Refresh and check your selection.');
            if(duplicateModel(data,target,current))throw new ConflictException(data.model+' already exists in shared equipment. Edit or restore that model in Administration.');
            current.push({id:target,version:1,data});
            await log(tx,p.id,org,'operator.equipment',{id:target,version:1,from:item.id,revision:item.version,includeFiles:c.includeFiles});
          }
          return {ok:true,count:c.items.length};
        }
        case 'sharedBatch':{
          await tx.query('SELECT pg_advisory_xact_lock(4180121)');
          const ids=c.items.map(i=>i.id.toLowerCase());
          const latest=(await tx.query('SELECT DISTINCT ON(id) id,version,retired FROM shared_equipment WHERE id=ANY($1::uuid[]) ORDER BY id,version DESC',[ids])).rows;
          if(c.items.some(i=>!latest.some(m=>m.id===i.id.toLowerCase()&&m.version===i.version&&m.retired===(c.operation!=='retire'))))
            throw new ConflictException('Shared equipment changed. Refresh and check your selection.');
          if(c.operation==='purge'){
            if(!(await tx.query('SELECT sc_purge_shared($1::uuid[]) AS ok',[ids])).rows[0].ok)
              throw new ConflictException('Examples and models used in saved drawings or revisions cannot be permanently deleted. Nothing was deleted.');
          }else await write('UPDATE shared_equipment SET retired=$2 WHERE id=ANY($1::uuid[])',[ids,c.operation==='retire']);
          break;
        }
        case 'equipment':{
          id=c.id??randomUUID();
          await tx.query('SELECT pg_advisory_xact_lock(4180121)');
          const last=(await tx.query('SELECT * FROM shared_equipment WHERE id=$1 ORDER BY version DESC LIMIT 1',[id])).rows[0];
          if((c.id&&!last)||(last?.version??0)!==c.version||!!last?.retired!==!!c.restore||last&&last.data.kind!==c.data.kind||
              c.restore&&(!last||modelKey(last.data)!==modelKey(c.data))||
              !last&&(await tx.query('SELECT sc_catalog_collision($1) AS taken',[id])).rows[0].taken)
            throw new ConflictException('Choose a current, active global model.');
          const current=(await tx.query('SELECT DISTINCT ON(id) id,version,data FROM shared_equipment ORDER BY id,version DESC')).rows;
          if(duplicateModel(c.data,id.toLowerCase(),current))throw new ConflictException('This shared model already exists. Edit the current revision or restore the model.');
          if(c.restore)await write('UPDATE shared_equipment SET retired=false WHERE id=$1',[id]);
          const media=await reviseMedia(last?.media,c.media,f=>tx.query(
            'INSERT INTO equipment_media(id,mime,bytes,sha,content) VALUES($1,$2,$3,$4,$5)',[f.id,f.mime,f.bytes,f.sha,f.content]));
          await write('INSERT INTO shared_equipment(id,version,data,media) VALUES($1,$2,$3,$4)',[id,c.version+1,c.data,media]);break;
        }
        case 'retire':
          await tx.query('SELECT pg_advisory_xact_lock(4180121)');
          if(c.version!==undefined&&(await tx.query('SELECT max(version) AS latest FROM shared_equipment WHERE id=$1',[c.id])).rows[0].latest!==c.version)
            throw new ConflictException('Equipment changed. Refresh and review the latest revision.');
          await write('UPDATE shared_equipment SET retired=$2 WHERE id=$1',[c.id,c.retired]);break;
      }
      const detail=c.action==='equipment'?{action:c.action,id,version:c.version+1,data:c.data,changedFiles:Object.keys(c.media??{})}:{...c,id};
      await log(tx,p.id,org,'operator.'+c.action,detail);
      return {ok:true,id};
    });
  }
}

@Module({controllers:[Subscriptions,ProviderEvents,PlatformAdmin],providers:[PlatformStore,Billing,OperatorGuard]})
export class PlatformModule {}
