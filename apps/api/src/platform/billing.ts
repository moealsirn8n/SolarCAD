import {BadRequestException,ConflictException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {PlatformStore,log,type Tx} from './store';

const count=z.int().min(0).max(100000000);
export const terms=z.strictObject({
  name:z.string().trim().min(1).max(60),monthly:count,annual:count,trial:z.int().min(0).max(365),
  limits:z.strictObject({projects:count,designs:count,storage:count,seats:count.min(1),api:count}),
  features:z.array(z.string().max(40)).max(50)
});
type Terms=z.infer<typeof terms>;
const period=z.enum(['monthly','annual']);
export const change=z.strictObject({action:z.enum(['trial','subscribe','cancel','undo']),revision:z.int().positive(),
  offer:z.uuid().optional(),cycle:period.optional()});
export const event=z.strictObject({id:z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),org:z.uuid(),generation:z.uuid(),
  sequence:z.int().positive(),type:z.enum(['invoice.paid','invoice.payment_failed']),total:count});
type Payment=z.infer<typeof event>;
type State={org:string;offer:string;plan:string;cycle:'monthly'|'annual';generation:string;revision:number;
  baseline:boolean;status:string;terms:Terms;trial_used:boolean;due:Date|null;started:Date;pending:string|null;
  pending_cycle:'monthly'|'annual'|null;event_sequence:string;suspended:boolean};
const subscription=`SELECT s.*,v.terms,v.version,v.plan,p.baseline,n.terms->>'name' AS next_name,n.version AS next_version
  FROM subscriptions s JOIN plan_versions v ON v.id=s.offer JOIN service_plans p ON p.id=v.plan
  LEFT JOIN plan_versions n ON n.id=s.pending`;
const lock=async(tx:Tx,org:string):Promise<State>=>{
  const s=(await tx.query(subscription+' WHERE s.org=$1 FOR UPDATE OF s',[org])).rows[0];
  if(!s)throw new NotFoundException('Subscription unavailable.');
  return s;
};
async function baseline(tx:Tx){return (await tx.query('SELECT id FROM published_plans WHERE baseline')).rows[0].id as string;}

// A sandbox receipt represents one service period. Subsequent provider updates change
// collection status for that period, never its price, revision, or service dates.
export async function recordPayment(tx:Tx,item:Payment,source:'sandbox'|'provider'){
  const s=await lock(tx,item.org);
  const current=s.generation===item.generation&&item.sequence>Number(s.event_sequence);
  const eligible=!s.baseline&&s.status!=='trialing'&&item.total===s.terms[s.cycle];
  const outcome=!current?'stale':eligible?'applied':'mismatch';
  const insert=await tx.query(`INSERT INTO payment_events(id,org,kind,generation,sequence,outcome)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,[item.id,item.org,item.type,item.generation,item.sequence,outcome]);
  if(!insert.rowCount)return {outcome:'duplicate'};
  if(outcome==='applied'){
    const paid=item.type==='invoice.paid';
    await tx.query(`UPDATE subscriptions SET event_sequence=$2,status=$3,revision=revision+1 WHERE org=$1`,
      [item.org,item.sequence,paid?'active':'past_due']);
    if(paid)await tx.query(`INSERT INTO billing_invoices(org,offer,cycle,total,event_id,start_at,end_at,customer)
      SELECT $1,$2,$3,$4,$5,$6,$7,name FROM organizations WHERE id=$1 ON CONFLICT DO NOTHING`,
      [s.org,s.offer,s.cycle,item.total,item.id,s.started,s.due]);
  }
  await log(tx,null,s.org,'billing.'+item.type,{source,outcome,event:item.id,total:item.total});
  return {outcome};
}

async function activate(tx:Tx,s:State,offer:string,cycle:State['cycle'],trial=false,at=new Date(),cancelled=false){
  const row=(await tx.query('SELECT v.terms,p.baseline FROM plan_versions v JOIN service_plans p ON p.id=v.plan WHERE v.id=$1',[offer])).rows[0];
  const status=trial?'trialing':cancelled?'cancelled':'active';
  const duration=trial?row.terms.trial+' days':cycle==='annual'?'1 year':'1 month';
  const {generation}=(await tx.query(`UPDATE subscriptions SET offer=$2,cycle=$3,status=$4,started=$5,
    due=CASE WHEN $6 THEN NULL ELSE $5::timestamptz+$7::interval END,trial_used=trial_used OR $8,
    pending=NULL,pending_cycle=NULL,generation=gen_random_uuid(),event_sequence=0,revision=revision+1 WHERE org=$1 RETURNING generation`,
    [s.org,offer,cycle,status,at,row.baseline,duration,trial])).rows[0];
  if(!trial&&!row.baseline)await recordPayment(tx,{id:'sandbox_'+randomUUID(),org:s.org,generation,sequence:1,
    type:'invoice.paid',total:row.terms[cycle]},'sandbox');
}
export async function current(tx:Tx,org:string){
  let s=await lock(tx,org);
  // Advance one service period at a time, including after local downtime.
  for(let i=0;s.due&&s.due.getTime()<=Date.now()&&i<120;i++){
    const free=await baseline(tx);
    const lapse=['trialing','past_due'].includes(s.status);
    const offer=lapse?free:s.pending??s.offer;
    await activate(tx,s,offer,offer===free?'monthly':s.pending_cycle??s.cycle,false,s.due,offer===free);
    await log(tx,null,org,offer===free?'subscription.ended':'subscription.renewed',{offer});
    s=await lock(tx,org);
  }
  return s;
}
export async function changePlan(tx:Tx,org:string,actor:string,data:z.infer<typeof change>,operator=false){
  const s=await current(tx,org);
  if(!operator){
    const owner=await tx.query('SELECT 1 FROM organization_profiles WHERE org_id=$1 AND account=$2',[org,actor]);
    if(!owner.rowCount||s.suspended)throw new ForbiddenException('Only the active organization owner can change a plan.');
  }
  if(s.revision!==data.revision)throw new ConflictException('Subscription changed. Refresh Billing before continuing.');
  let scheduled=false;
  if(data.action==='undo'){
    if(!s.pending)throw new ConflictException('No pending change.');
    await tx.query('UPDATE subscriptions SET pending=NULL,pending_cycle=NULL,revision=revision+1 WHERE org=$1',[org]);
  }else{
    const offer=data.action==='cancel'?await baseline(tx):data.offer;
    const next=(await tx.query('SELECT * FROM published_plans WHERE id=$1 AND active',[offer])).rows[0];
    if(!next)throw new ConflictException('Choose an available plan revision.');
    const cycle=next.baseline?'monthly':data.cycle??'monthly';
    const trial=data.action==='trial';
    if(trial&&(!s.baseline||s.trial_used||!next.terms.trial||next.baseline))throw new BadRequestException('Trial unavailable for this organization.');
    if(offer===s.offer&&cycle===s.cycle&&s.status!=='trialing'&&s.status!=='past_due')
      throw new ConflictException('This plan and interval are already active.');
    if(!operator&&!s.baseline&&s.status!=='trialing'&&
      (next.baseline||next.terms.monthly<s.terms.monthly||next.plan===s.plan&&cycle==='monthly'&&s.cycle==='annual')){
      await tx.query('UPDATE subscriptions SET pending=$2,pending_cycle=$3,revision=revision+1 WHERE org=$1',[org,offer,cycle]);
      scheduled=true;
    }else await activate(tx,s,offer!,cycle,trial,new Date(),next.baseline);
  }
  await log(tx,actor,org,'subscription.'+data.action,{...data,operator,scheduled,previous:s.offer});
  return {scheduled};
}

@Injectable()
export class Billing {
  constructor(private store:PlatformStore){}
  private timer?:ReturnType<typeof setInterval>;
  private busy=false;
  onModuleInit(){
    if(process.argv.includes('--openapi'))return;
    const tick=async()=>{
      if(this.busy)return;
      this.busy=true;
      try{
        const due=await this.store.tx(async tx=>(await tx.query('SELECT org FROM subscriptions WHERE due<=now() ORDER BY due LIMIT 50')).rows);
        for(const row of due)await this.store.tx(tx=>current(tx,row.org));
      }catch{console.warn('Subscription reconciliation deferred');}finally{this.busy=false;}
    };
    void tick();this.timer=setInterval(tick,15000);
  }
  onModuleDestroy(){clearInterval(this.timer);}
  async summary(org:string,owner:boolean){
    return this.store.tx(async tx=>{
      const state=await current(tx,org);
      const plans=(await tx.query("SELECT * FROM published_plans WHERE active ORDER BY (terms->>'monthly')::int, created")).rows;
      const features=(await tx.query('SELECT * FROM platform_features ORDER BY key')).rows;
      const usage=(await tx.query('SELECT sc_usage($1) AS data',[org])).rows[0].data;
      const invoices=owner?(await tx.query(`SELECT i.*,v.terms->>'name' AS name,v.version FROM billing_invoices i
        JOIN plan_versions v ON v.id=i.offer WHERE i.org=$1 ORDER BY issued DESC`,[org])).rows:[];
      const history=owner?(await tx.query(`SELECT action,created,detail FROM platform_log WHERE org=$1 AND
        (action LIKE 'subscription.%' OR action LIKE 'billing.%') ORDER BY created DESC LIMIT 100`,[org])).rows:[];
      return {state,plans,features,usage,invoices,history};
    });
  }
}
