import {createContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {active,call,type Account} from '../session';
import {downloadCsv} from '../projects/downloadCsv';
import './billing.css';

export const units={projects:'Projects',designs:'Designs',seats:'Seats',storage:'File storage',api:'API calls'};
export const resources=Object.keys(units) as (keyof typeof units)[];
export type Usage=Record<keyof typeof units,number>;
export type Terms={name:string;monthly:number;annual:number;trial:number;limits:Usage;features:string[]};
export type Plan={plan:string;id:string;version:number;terms:Terms;active:boolean;baseline:boolean};
export type Feature={key:string;title:string;enabled:boolean};
export type Cycle='monthly'|'annual';
export type Invoice={id:string;customer:string;issued:string;name:string;version:number;total:number;cycle:Cycle;start_at:string;end_at:string};
type State={revision:number;cycle:Cycle;offer:string;status:string;due?:string;started:string;trial_used:boolean;pending?:string;next_name:string;next_version:number;pending_cycle:Cycle;suspended:boolean}&Plan;
type Result={state:State;usage:Usage;plans:Plan[];features:Feature[];invoices:Invoice[];history:{action:string;created:string;detail:{scheduled?:boolean;outcome?:string}}[]};
export const money=(n:number)=>'AED '+(n/100).toLocaleString('en-GB',{maximumFractionDigits:2});
export const date=(d?:string)=>d?new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'—';
export const stamp=(d:string)=>date(d)+' · '+new Date(d).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
export const mb=(n:number)=>+(n/1048576).toFixed(2);
export function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog className="bill-modal" aria-label={title} ref={dialog} onCancel={close}>
    <div className="bill-row"><h2>{title}</h2><button type="button" onClick={close} aria-label="Close dialog">×</button></div>
    {children}</dialog>;
}
export function PlanList({plan,features}:{plan:Terms;features:Feature[]}){
  return <><ul className="bill-allowance">{resources.map(k=><li key={k}><span>{units[k]}{k==='api'?' / month':''}</span><b>{plan.limits[k].toLocaleString()}{k==='storage'?' MB':''}</b></li>)}</ul>
    <div className="bill-grants">{features.map(f=>{
      const on=plan.features.includes(f.key)&&f.enabled;
      return <span key={f.key} data-on={on}>{on?'✓':'–'}　{f.title}{!f.enabled?' (paused)':''}</span>;
    })}</div></>;
}
export function Billing({user}:{user:Account}){
  const [section,pick]=useState(location.hash.slice(1)||'Subscription');
  useEffect(()=>{
    const sync=()=>pick(location.hash.slice(1)||'Subscription');
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  const org=active(user);
  const [data,set]=useState<Result>(),[error,fail]=useState(''),[busy,wait]=useState(false);
  const [cycle,select]=useState<Cycle>('monthly'),[message,tell]=useState(''),[invoice,view]=useState<Invoice>();
  const [review,show]=useState<{action:string;title:string;plan?:Plan;later?:boolean}>();
  const reload=()=>call<Result>('subscriptions').then(set);
  useEffect(()=>{void reload().catch(e=>fail(e.message));},[]);
  if(!data)return <div className="billing">{error||'Loading subscription…'}</div>;
  const {state:s,features,usage}=data,t=s.terms;
  const trial=s.status==='trialing',can=org.owner&&!s.suspended;
  const target=review?.plan??(review?.action==='cancel'?data.plans.find(p=>p.baseline):undefined);
  const impact=target?resources.filter(k=>usage[k]>target.terms.limits[k]*(k==='storage'?1048576:1)):[];
  const losing=target?features.filter(f=>f.enabled&&t.features.includes(f.key)&&!target.terms.features.includes(f.key)):[];
  async function confirm(){
    if(!review||busy)return;
    wait(true);fail('');tell('');
    try{
      const result=await call<{scheduled:boolean}>('subscriptions/change',{action:review.action,offer:review.plan?.id,cycle,revision:s.revision});
      tell(result.scheduled?'Change scheduled for '+date(s.due)+'.':'Subscription updated.');
      await reload();show(undefined);window.scrollTo(0,0);
    }catch(e){fail((e as Error).message);void reload().catch(()=>{});show(undefined);window.scrollTo(0,0);}
    finally{wait(false);}
  }
  return <div className="billing">
    <div className="bill-row"><div className="bill-tabs">{['Subscription','Plans','Invoices','History'].map((v,i)=>
      (i<2||org.owner)&&<a key={v} aria-current={section===v?'location':undefined} href={'#'+v}>{v}</a>)}</div><span className="bill-test">Sandbox · No real charges</span></div>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    <section className="bill-box" id="Subscription">
      <div className="bill-row">
        <div><small className="bill-eye">{org.organization} / Current plan</small>
          <h2>{t.name}　<span className="bill-tag">{s.suspended?'Suspended':s.status==='cancelled'?'Free access':s.status.replace('_',' ')}</span></h2>
          <span>Version {s.version} · {s.baseline?'Since '+date(s.started):s.cycle+' · '+money(t[s.cycle])+(trial?' after trial':'')}</span></div>
        <div><b>{s.pending?s.next_name+' v'+s.next_version+' · '+s.pending_cycle+' from '+date(s.due):
          trial?'Trial ends '+date(s.due):s.due?'Current period ends '+date(s.due):'No renewal charge'}</b>
          <small>{trial?'Returns to the free plan unless you subscribe.':s.pending?'Your current access continues until the change.':s.baseline?'Upgrade when you need more capacity.':'Sandbox renewal · No payment method required'}</small></div>
        <div className="bill-tools">{can&&!s.baseline&&<button disabled={busy} onClick={()=>show(s.pending?
          {action:'undo',title:'Keep current plan'}:{action:'cancel',title:trial?'End trial':'Cancel subscription',later:!trial})}>{s.pending?'Undo change':trial?'End trial':'Cancel subscription'}</button>}
          <a className="bill-primary" href="#Plans">{can?'Compare plans':'View plans'}</a></div>
      </div>
      {!can&&<p>Plan changes require the owner of an active organization.</p>}
      <div className="bill-meters">{resources.map(k=>{
        const used=k==='storage'?mb(usage[k]):usage[k],limit=t.limits[k],pct=limit?100*used/limit:used?100:0;
        return <div key={k}><small>{units[k]}</small><strong>{used.toLocaleString()} <span>/ {limit.toLocaleString()}{k==='storage'?' MB':''}</span></strong>
          <progress aria-label={units[k]} max="100" value={Math.min(100,pct)} data-full={used>=limit}/></div>;
      })}</div>
      <small>Across all workspaces · Active projects and designs · Unique members including the owner · Uploads and exports · API key calls reset monthly in UTC</small>
      <div className="bill-tools">{features.map(f=><span key={f.key} className={f.enabled&&t.features.includes(f.key)?'bill-tag':'bill-off'}>{f.title}{!f.enabled?' · Paused':!t.features.includes(f.key)?' · Excluded':''}</span>)}</div>
    </section>
    <div className="bill-row" id="Plans"><h2>Available plans</h2><div className="bill-switch">{(['monthly','annual'] as const).map(v=>
      <button key={v} aria-pressed={cycle===v} onClick={()=>select(v)}>{v==='monthly'?'Monthly':'Annual'}</button>)}</div></div>
    <div className="bill-plans">{data.plans.map(plan=>{
      const o=plan.terms,selected=s.offer===plan.id&&(s.cycle===cycle||plan.baseline)&&!trial&&s.status!=='past_due';
      const later=!s.baseline&&!trial&&(plan.baseline||o.monthly<t.monthly||s.plan===plan.plan&&cycle==='monthly'&&s.cycle==='annual');
      return <section className="bill-box" key={plan.id} data-selected={selected}>
        <div className="bill-row"><h3>{o.name}</h3><small>v{plan.version}</small></div>
        <div className="bill-price">{money(o[cycle])} <span>/ {cycle==='annual'?'year':'month'}</span></div>
        {cycle==='annual'&&!plan.baseline&&<small>{money(Math.round(o.annual/12))} / month equivalent
          {o.annual<12*o.monthly?' · Save '+money(12*o.monthly-o.annual)+' per year':''}</small>}
        <button className="bill-primary" disabled={selected||!can||busy} onClick={()=>show({title:'Switch to '+o.name,plan,action:'subscribe',later})}>
          {selected?'Current plan':later?'Schedule downgrade':s.offer===plan.id&&trial?'Subscribe now':'Choose '+o.name}</button>
        {can&&!!o.trial&&s.baseline&&!s.trial_used&&<button className="bill-trial" onClick={()=>show({action:'trial',plan,title:'Start '+o.name+' trial'})}>Start {o.trial}-day trial</button>}
        <PlanList plan={o} features={features}/>
      </section>;
    })}</div>
    {org.owner&&<>
    <section className="bill-box" id="Invoices"><div className="bill-row"><h2>Invoices</h2>
      <button disabled={!data.invoices.length} onClick={()=>downloadCsv('SolarCAD-sandbox-invoices',[
        ['Invoice','Customer','Issued','Plan','Revision','Interval','Start','End','Sandbox total AED'],
        ...data.invoices.map(i=>[i.id,i.customer,i.issued,i.name,i.version,i.cycle,i.start_at,i.end_at,i.total/100])
      ])}>Download invoice CSV</button></div>{!data.invoices.length?<p>No sandbox invoices yet.</p>:
      data.invoices.map(i=><div className="bill-invoice" key={i.id}><span>{date(i.issued)}</span><b>{i.name} v{i.version} · {i.cycle}</b><span>{money(i.total)}</span>
        <button onClick={()=>view(i)}>View invoice</button></div>)}</section>
    <section className="bill-box" id="History"><h2>Billing history</h2>{!data.history.length?<p>No changes recorded yet.</p>:data.history.map((h,i)=>
      <div key={i} className="bill-event"><span>{stamp(h.created)}</span><b>{({'subscription.trial':'Trial started','subscription.subscribe':h.detail.scheduled?'Plan change requested':'Plan activated','subscription.cancel':'Cancellation requested','subscription.undo':'Scheduled change removed','billing.invoice.paid':'Invoice paid','billing.invoice.payment_failed':'Payment failed','subscription.ended':'Paid access ended','subscription.renewed':'Subscription renewed'} as Record<string,string>)[h.action]??h.action}</b>
        <span>{h.detail.scheduled?'Scheduled':h.detail.outcome}</span></div>)}</section></>}
    {review&&<Modal title={review.title} close={()=>!busy&&show(undefined)}>
      <p>{review.action==='undo'?'Remove the scheduled change and keep the current subscription.':
        review.action==='trial'?review.plan!.terms.trial+' days at no cost. Your organization returns to free access at the end of the trial unless you subscribe.':
        review.action==='cancel'?'Your organization returns to free access '+(review.later?'on '+date(s.due):'today')+'.':
        money(review.plan!.terms[cycle])+' · '+cycle+' · v'+review.plan!.version+(review.later?' from '+date(s.due):' starting today. A new term starts without proration.')}</p>
      {target&&<div className="bill-impact"><b>Plan impact</b>
        <p>{impact.length?'Above new limits · '+impact.map(k=>units[k]+' ('+(k==='storage'?mb(usage[k]):usage[k])+' / '+target.terms.limits[k]+')').join(', '):'Current usage fits the proposed limits.'}</p>
        {!!losing.length&&<p>Features removed · {losing.map(f=>f.title).join(', ')}</p>}
        <p>Due now · {money(review.action==='subscribe'&&!review.later?target.terms[cycle]:0)} simulated</p></div>}
      <p>Sandbox only. No money will be collected. Existing drawings are kept if you exceed a new allowance.</p>
      <div className="bill-tools"><button disabled={busy} onClick={()=>show(undefined)}>Go back</button><button className="bill-primary" disabled={busy} onClick={confirm}>Confirm change</button></div>
    </Modal>}
    {invoice&&<Modal title="Sandbox invoice" close={()=>view(undefined)}>
      <div className="bill-paper">
        <div className="bill-row"><h2><img src="/mark.svg" height="32" alt=""/> SolarCAD</h2><span className="bill-test">Sandbox invoice</span></div>
        <div className="bill-row"><div><small>Issued to</small><h3>{invoice.customer}</h3></div><div><small>Issue date</small><b>{date(invoice.issued)}</b></div></div>
        <small>Invoice ID　{invoice.id}</small>
        <div className="bill-row bill-service"><div><b>{invoice.name} v{invoice.version} · {invoice.cycle}</b>
          <small>{date(invoice.start_at)} – {date(invoice.end_at)}</small></div><b>{money(invoice.total)}</b></div>
        <div className="bill-row"><strong>Sandbox total</strong><h2>{money(invoice.total)}</h2></div>
        <small>Simulated subscription only. No actual payment collected.</small>
      </div>
      <button className="bill-primary" onClick={()=>window.print()}>Print / Save PDF</button>
    </Modal>}
  </div>;
}

export const OperatorContext=createContext(false);
export function Notices({onOperator}:{onOperator?:(operator:boolean)=>void}){
  const [state,set]=useState<{notices:{id:string;title:string;body:string}[];operator:boolean}>();
  useEffect(()=>{void call<NonNullable<typeof state>>('subscriptions/notices').then(s=>{set(s);onOperator?.(s.operator);}).catch(()=>{});},[onOperator]);
  if(!state||!state.operator&&!state.notices.length)return null;
  return <div className="sc-notices">{state.operator&&<a href="/admin/">Platform administration ↗</a>}
    {state.notices.map(n=><div key={n.id}><b>{n.title}</b>　{n.body}</div>)}</div>;
}
