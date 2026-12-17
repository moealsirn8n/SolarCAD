import {Injectable} from '@nestjs/common';
import {createHmac,randomUUID} from 'node:crypto';
import {IdentityStore,digest,secret} from './store';

type Purpose='verify'|'reset'|'invite';
type Queue='account_tickets'|'workspace_invites';
type Job={email:string;purpose:Purpose;digest:string;mail_seed:string;mail_attempts:number;expires:Date};

// Persist a random nonce and a one-way verifier. Only the service can reconstruct
// the link while delivery is pending. Replacement and redemption remove the job.
function code(seed:string,purpose:Purpose){
  return createHmac('sha256',secret()).update('SolarCAD/mail/v1/'+purpose+'/'+seed).digest('hex');
}
export function issue(purpose:Purpose){
  const seed=randomUUID();
  return {seed,hash:digest(code(seed,purpose))};
}

@Injectable()
export class Delivery {
  constructor(private readonly store:IdentityStore){}
  private timer?:ReturnType<typeof setInterval>;
  private active?:Promise<void>;
  onModuleInit(){
    if(!process.env.SMTP_HOST)return;
    this.timer=setInterval(()=>this.wake(),1500);
    this.timer.unref();
  }
  async onModuleDestroy(){
    clearInterval(this.timer);
    await this.active;
  }
  wake(){
    if(this.active||!process.env.SMTP_HOST)return;
    this.active=this.flush().catch(()=>console.warn('Account mail queue unavailable. Retrying.'))
      .finally(()=>{this.active=undefined;});
  }
  private async flush(){
    // Table names are fixed. A short lease avoids holding a transaction during SMTP.
    for(const table of ['account_tickets','workspace_invites'] as const){
      const invite=table==='workspace_invites';
      const jobs=await this.store.tx(async tx=>(await tx.query<Job>(`
        WITH batch AS (
          SELECT q.digest FROM ${table} q WHERE q.mail_due<=now() AND q.expires>now()
          ORDER BY q.mail_due LIMIT 4 FOR UPDATE SKIP LOCKED
        )
        UPDATE ${table} q SET mail_due=now()+interval '60 seconds',mail_attempts=mail_attempts+1
        FROM batch WHERE batch.digest=q.digest
        RETURNING q.digest,q.mail_seed,q.mail_attempts,q.expires,
          ${invite?"q.email,'invite'::text AS purpose":"(SELECT email FROM accounts WHERE id=q.account) AS email,q.purpose"}`)).rows);
      await Promise.all(jobs.map(job=>this.send(table,job)));
    }
  }
  private async send(table:Queue,job:Job){
    const raw=code(job.mail_seed,job.purpose);
    let accepted=false;
    if(digest(raw)===job.digest&&job.expires.getTime()>Date.now()){
      try{
        await this.store.mail(job.email,job.purpose,raw,job.expires);
        accepted=true;
      }catch{
        console.warn('Account email delivery failed',job.purpose,job.mail_attempts);
      }
    }
    const delay=accepted?null:[5,30,120][job.mail_attempts-1]??null;
    // A late completion must never update a replacement invitation or ticket.
    await this.store.tx(tx=>tx.query(`UPDATE ${table} SET
      mail_accepted=CASE WHEN $2 THEN now() END,
      mail_due=now()+$3::int*interval '1 second',
      mail_seed=CASE WHEN $3::int IS NOT NULL THEN mail_seed END
      WHERE digest=$1 AND mail_attempts=$4`,[job.digest,accepted,delay,job.mail_attempts]));
  }
}
