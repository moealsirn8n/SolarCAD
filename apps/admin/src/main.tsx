import {HelpButton} from '../../web/src/learn/HelpButton';
import {downloadCsv} from '../../web/src/projects/downloadCsv';
import {exportCatalog} from '../../web/src/projects/EquipmentUsage';
import {EquipmentCard,useEquipmentView} from '../../web/src/projects/EquipmentCard';
import {useModelSelection} from '../../web/src/projects/EquipmentActions';
import {Thumbnail,Datasheet} from '../../web/src/projects/EquipmentMedia';
import {rating} from '../../web/src/projects/EquipmentFields';
import {typeLabel,useEquipmentFilters} from '../../web/src/projects/EquipmentFilters';
import {useEffect,useState,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '../../web/src/style.css';
import '../../web/src/shell.css';
import {AccountGate} from '../../web/src/AccountGate';
import {call,logout,RequestError,type Account} from '../../web/src/session';
import {date,stamp,money,mb,PlanList,Modal,type Feature,type Plan,type Invoice,type Usage} from '../../web/src/Billing';
import {Edit,type Editor,type Organization,type Announcement,type Model} from './Editors';
import './admin.css';
import '../../web/src/platform.css';
import {ThemeButton} from '../../web/src/workspace/Appearance';
import {useWorkspaceChrome} from '../../web/src/workspace/WorkspaceChrome';

import {AuditTrail,type Log} from './AuditTrail';
import {OrganizationLimits,pressure} from './OrganizationLimits';
type Job={id:string;org_id:string;created:string;progress:number;state:string;version:number;attempts:number;message:string;expires:string;bytes:number};
type Dashboard={readiness:{overdue:number;mismatches:number;invoices:number;exceptions:number};organizations:Organization[];accounts:{id:string;name:string;email:string;verified:boolean;operator:boolean;disabled:boolean;created:string}[];
  plans:Plan[];features:Feature[];messages:Announcement[];catalog:Model[];invoices:Invoice[];
  health:{release:{build:string;api:string;schema:string;applied:number;expected:number;compatible:boolean};checked:string;exporter:boolean;waiting:number;due:number;metrics?:{requests:number;denied:number;errors:number;throttled:number;p50:number;p95:number;heapMb:number;cache:string;alerts:string[]}};jobs:Job[];audit:Log[];security:Log[];
  events:{id:string;org:string;kind:string;sequence:number;created:string;outcome:string}[];usage:{month:string;calls:number}[]};
const groups=[
  ['Platform','Overview','Organizations','Users'],
  ['Billing','Subscriptions','Plans','Invoices','Payment events','Billing readiness'],
  ['Resources','Equipment','Feature flags','Announcements'],
  ['Operations','Usage','Export jobs','System health','Audit log','Security events']
];
const path=(tab:string)=>'/admin/?tab='+encodeURIComponent(tab);
const tab=new URLSearchParams(location.search).get('tab')||'Overview';
const current=groups.flatMap(g=>g.slice(1)).includes(tab)?tab:'Overview';
const badge=(title:string,positive=true)=><span className={positive?'bill-tag':'bill-off'}>{title}</span>;
const pair=(a:string,b:string)=><><b>{a}</b><small>{b}</small></>;
function Table({columns,rows}:{columns:string[];rows:ReactNode[][]}){
  return <div className="op-table">{rows.length?<table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>:<p>No matching records.</p>}</div>;
}
function Portal({user}:{user:Account}){
  const [detail,inspect]=useState(''),[attention,onlyIssues]=useState(false);
  const [navQuery,findTab]=useState('');
  const filterEquipment=useEquipmentFilters();
  const view=useEquipmentView('admin');
  const selection=useModelSelection(true);
  const [data,set]=useState<Dashboard>(),[editor,edit]=useState<Editor>(),[error,fail]=useState(''),[busy,wait]=useState(false);
  const [search,filter]=useState(''),[message,tell]=useState('');
  const chrome=useWorkspaceChrome(user,'admin');
  const {open,toggle}=chrome;
  const [denied,restrict]=useState(false);
  async function load(){
    const read=()=>call<Dashboard>('platform');
    const result=await read().catch(e=>{
      if(e instanceof RequestError&&[502,503,504].includes(e.status))return read();
      throw e;
    });
    set(result);
  }
  async function check(){
    fail('');
    try{await load();}
    catch(e){
      restrict(e instanceof RequestError&&e.status===403);
      fail(e instanceof RequestError?e.message:'Could not reach SolarCAD. Check your connection and try again.');
    }
  }
  useEffect(()=>{void check();},[]);
  async function act(change?:unknown,confirm?:string){
    if(busy||confirm&&!window.confirm(confirm))return;
    wait(true);fail('');tell('');
    try{
      if(change)await call('platform/manage',change);
      edit(undefined);await load();
      if(change)tell('Changes saved.');
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  if(!data)return <div className="billing op-gate"><section className="bill-box"><small>SolarCAD / Administration</small>
    <h2>{error?(denied?'Platform access restricted':'Administration unavailable'):'Checking platform access…'}</h2>
    {error&&<><p role="alert">{error}</p><p>Signed in as {user.email}.{denied&&' Organization ownership and operator access are separate permissions.'}</p>
      <div className="bill-tools">{!denied&&<button onClick={check}>Retry</button>}<a href="/dashboard">Return to workspace</a><button onClick={logout}>Sign out</button></div></>}
    </section></div>;
  const d=data,org=(id:string)=>d.organizations.find(o=>o.id===id)?.name??'Platform';
  const match=(...values:unknown[])=>values.join(' ').toLowerCase().includes(search.toLowerCase().trim());
  const orgs=d.organizations.filter(o=>match(o.name,o.owner,o.plan,o.status,o.id)&&(!attention||o.suspended||o.status==='past_due'||pressure(o)!=='Within limits'));
  const selected=d.organizations.find(o=>o.id===detail);
  const capacityButton=(o:Organization)=><button aria-label={'Inspect '+o.name+' · '+(o.owner||o.id)} onClick={()=>inspect(o.id)}>{pressure(o)}</button>;
  const sum=(key:keyof Usage)=>d.organizations.reduce((n,o)=>n+o.usage[key],0);
  const newEditor=(e:Editor)=>{fail('');tell('');edit(e);};
  const manage=(change:unknown,label:string)=>void act(change,label+'?');
  const table=(columns:string[],rows:ReactNode[][])=><Table columns={columns} rows={rows}/>;
  const stats=(items:[string,string|number,string][])=> <div className="op-metrics">{items.map(([label,n,page])=>
    <a key={label} href={path(page)}><small>{label}</small><strong>{n}</strong></a>)}</div>;
  const usage=()=>table(['Organization','Projects','Designs','Seats','File storage','API calls / month','Capacity'],orgs.map(o=>[
    pair(o.name,o.plan+' v'+o.version),o.usage.projects,o.usage.designs,o.usage.seats,mb(o.usage.storage)+' MB',o.usage.api,capacityButton(o)]));
  const metrics=d.health.metrics;
  const health=()=> <div className="op-health">{[
    ['API','Responding'],['PostgreSQL','Connected'],['Export worker',d.health.exporter?'Connected':'Disconnected'],
    ['Queued or running',d.health.waiting],['Renewals due',d.health.due]
  ].map(([name,v])=><div key={name}><small>{name}</small>{badge(String(v),v!=='Disconnected')}</div>)}</div>;
  function content(){
    switch(current){
      case 'Overview':return <>
        {stats([['Organizations',d.organizations.length,'Organizations'],['Registered users',d.accounts.length,'Users'],
          ['Active projects',sum('projects'),'Usage'],['Saved designs',sum('designs'),'Usage'],['Exports in progress',d.health.waiting,'Export jobs']])}
        <section className="bill-box"><div className="bill-row"><h2>Platform health</h2><a href={path('System health')}>View system health →</a></div>{health()}</section>
        <section className="bill-box"><div className="bill-row"><h2>Organization activity</h2><a href={path('Organizations')}>Manage organizations →</a></div>{usage()}</section>
        <section className="bill-box"><h2>Recent administration</h2>{audit(d.audit.slice(0,6))}</section></>;
      case 'Organizations':return table(['Organization','Created','Subscription','Status','Capacity','Actions'],orgs.map(o=>[
        pair(o.name,o.owner||'Local workspace'),date(o.created),o.plan+' v'+o.version,badge(o.suspended?'Suspended':'Active',!o.suspended),capacityButton(o),
        <div className="bill-tools"><button onClick={()=>newEditor({kind:'subscription',data:o})}>Change plan</button>
          <button onClick={()=>manage({action:'organization',id:o.id,suspended:!o.suspended},(o.suspended?'Restore ':'Suspend ')+o.name)}>{o.suspended?'Restore':'Suspend'}</button></div>]));
      case 'Users':return table(['User','Joined','Access','Status','Action'],d.accounts.filter(a=>match(a.email,a.name)).map(a=>[
        pair(a.name,a.email),date(a.created),a.operator?'Operator':'Customer',badge(a.disabled?'Suspended':a.verified?'Verified':'Unverified',a.verified&&!a.disabled),
        a.operator?'Protected':<button onClick={()=>manage({action:'account',id:a.id,disabled:!a.disabled},(a.disabled?'Reactivate ':'Suspend and sign out ')+a.email)}>{a.disabled?'Reactivate':'Suspend'}</button>]));
      case 'Subscriptions':return table(['Organization','Plan','Status','Period ends','Pending','Action'],orgs.map(o=>[pair(o.name,o.owner),o.plan+' v'+o.version+' · '+o.cycle,badge(o.status),date(o.due),o.pending||'—',
        <button onClick={()=>newEditor({kind:'subscription',data:o})}>Change plan</button>]));
      case 'Plans':return <div className="bill-plans">{d.plans.filter(p=>match(p.terms.name)).map(p=><section className="bill-box" key={p.id}>
        <div className="bill-row"><h3>{p.terms.name}</h3>{badge('v'+p.version+' · '+(p.baseline?'Default':p.active?'Active':'Archived'),p.active)}</div>
        <b>{money(p.terms.monthly)} / month</b><small>{money(p.terms.annual)} / year · {p.terms.trial} trial days</small>
        <PlanList plan={p.terms} features={d.features}/>
        <div className="bill-tools"><button onClick={()=>newEditor({kind:'plan',data:p})}>Edit plan</button>{!p.baseline&&
          <button onClick={()=>manage({action:'availability',id:p.plan,active:!p.active},(p.active?'Archive ':'Restore ')+p.terms.name)}>{p.active?'Archive':'Restore'}</button>}</div>
      </section>)}</div>;
      case 'Billing readiness':{
        const paid=d.plans.filter(p=>p.active&&!p.baseline);
        const tests:[string,string,string][]=[
          ['Free fallback',d.plans.filter(p=>p.active&&p.baseline&&!p.terms.monthly&&!p.terms.annual).length===1?'Configured':'Review','One active free plan'],
          ['Paid offers',paid.length&&paid.every(p=>p.terms.monthly>0&&p.terms.annual>0)?'Configured':'Review',paid.length+' active · verify pricing and trial terms'],
          ['Invoice reconciliation',d.readiness.exceptions?'Review':d.readiness.invoices?'Matched':'No invoices',d.readiness.exceptions+' exceptions across '+d.readiness.invoices+' receipts · plan version, event and dates'],
          ['Past due',d.readiness.overdue?'Review':'Clear',d.readiness.overdue+' subscriptions'],
          ['Renewal processing',d.health.due?'Review':'Clear',d.health.due+' past the period end'],
          ['Event history',d.readiness.mismatches?'Review':'Clear',d.readiness.mismatches+' mismatched events · all time'],
          ['Payment provider','Sandbox','Live checkout, settlement and refund workflows are disabled'],
          ['Tax and invoicing','Pending','Confirm invoicing requirements, rates and merchant settings before launch']
        ];
        const heads=['Check','Status','Evidence'];
        return <section className="bill-box"><div className="bill-row"><h2>Sandbox reconciliation</h2>
          <button onClick={()=>downloadCsv('SolarCAD-billing-checks',[heads,...tests])}>Download checklist</button></div>
          <p>Local subscription checks across all organizations. No live charges. Use Refresh to recheck.</p>
          {table(heads,tests.filter(row=>match(...row)).map(([key,value,note])=>[key,badge(value,['Configured','Matched','Clear'].includes(value)),note]))}</section>;
      }
      case 'Invoices':return table(['Organization','Invoice','Issued','Cycle','Total'],d.invoices.filter(i=>match(i.customer,i.id)).map(i=>[i.customer,i.id,date(i.issued),i.cycle,money(i.total)]));
      case 'Payment events':return table(['Received','Organization','Event','Sequence','Result'],d.events.filter(e=>match(e.id,e.kind,org(e.org))).map(e=>[stamp(e.created),org(e.org),pair(e.kind,e.id),e.sequence,badge(e.outcome,e.outcome==='applied')]));
      case 'Equipment':{
        const {visible,controls,deleted}=filterEquipment(d.catalog);
        const shown=visible.filter(m=>match(m.data.model,m.data.manufacturer,typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid)));
        const actions=(m:Model)=><div className="bill-tools">{selection.checkbox(m)}{!m.retired&&<button onClick={()=>newEditor({kind:'equipment',data:m})}>Edit model</button>}
          <button onClick={()=>manage({action:'retire',id:m.id,retired:!m.retired,version:m.version},(m.retired?'Restore ':'Remove ')+m.data.manufacturer+' '+m.data.model+(m.retired?' for all organizations':' from new designs in all organizations. Saved designs keep their specifications. Continue'))}>{m.retired?'Restore':'Delete'}</button></div>;
        return <section className="bill-box">
          <div className="bill-row"><h2>Shared equipment</h2>{badge(shown.length+(deleted?' deleted':' active')+(shown.length===1?' model':' models'),!deleted)}<div className="bill-tools"><button disabled={!shown.length} onClick={()=>exportCatalog(shown.map(m=>({...m,global:true})))}>Export CSV</button>{view.switcher}</div></div>
          <p>Published models appear in every organization, including new accounts. Projects keep the revision used at design time.</p>
          {controls}
          {selection.bar(shown,deleted,true)}
          {view.cards&&shown.length?<div className="eq-gallery">{shown.map(m=><EquipmentCard key={m.id} model={m} scope="Shared">{actions(m)}</EquipmentCard>)}</div>:
            table(['Equipment','Type','Rating','Revision','Reference','Actions'],shown.map(m=>[
            <div className="eq-name"><Thumbnail file={m.media?.thumbnail} kind={m.data.kind}/><div><b>{m.data.manufacturer}</b><small>{m.data.model}</small></div></div>,
            typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid),rating(m.data),'R'+m.version,<div><Datasheet file={m.media?.datasheet}/><small>{m.data.source||(m.media?.datasheet?'':'—')}</small></div>,
            actions(m)]))}
        </section>;
      }
      case 'Feature flags':return <><small>Pausing a capability stops new use across plans. Existing design records are retained.</small>
        {table(['Capability','Global availability','Action'],d.features.filter(f=>match(f.title)).map(f=>[f.title,badge(f.enabled?'Enabled':'Paused',f.enabled),
          <button onClick={()=>manage({action:'flag',key:f.key,enabled:!f.enabled},(f.enabled?'Pause ':'Enable ')+f.title+' for all customers')}>{f.enabled?'Pause':'Enable'}</button>]))}</>;
      case 'Announcements':return table(['Announcement','Updated','Visibility','Actions'],d.messages.filter(m=>match(m.title,m.body)).map(m=>[
        pair(m.title,m.body),stamp(m.updated),badge(m.visible?'Published':'Draft',m.visible),<div className="bill-tools">
          <button onClick={()=>newEditor({kind:'message',data:m})}>Edit</button>
          <button onClick={()=>manage({action:'remove',id:m.id},'Delete '+m.title)}>Delete</button></div>]));
      case 'Usage':return <>
        {stats([['Active seats',sum('seats'),'Users'],['Project files and exports',mb(sum('storage'))+' MB','Usage'],['API calls this month',sum('api'),'Usage']])}
        {usage()}<h3>API key usage by month · UTC</h3>{table(['Month','Calls'],d.usage.map(u=>[u.month.slice(0,7),u.calls]))}</>;
      case 'Export jobs':return table(['Job','Organization','Status','Attempts','Actions'],d.jobs.filter(j=>match(j.id,j.state,org(j.org_id))).map(j=>[
        pair('v'+j.version+' · '+stamp(j.created),j.id),org(j.org_id),pair(j.state+' · '+j.progress+'%',j.message||''),j.attempts,
        <div className="bill-tools">{(['running','queued'].includes(j.state)?['cancel']:['failed','cancelled'].includes(j.state)?['retry','delete']:['delete']).map(operation=>
          <button key={operation} onClick={()=>manage({action:'job',operation,id:j.id},operation+' export '+j.id)}>{operation}</button>)}</div>]));
      case 'System health':return <>
        <section className="bill-box"><div className="bill-row"><h2>Release diagnostics</h2>{badge(d.health.release.compatible?'Schema verified':'Schema mismatch',d.health.release.compatible)}</div>
          <div className="op-health">{[['Build',d.health.release.build],['API version',d.health.release.api],['Expected schema',d.health.release.schema],['Migrations',d.health.release.applied+' / '+d.health.release.expected]].map(([k,v])=>
            <div key={k}><small>{k}</small><strong style={{overflowWrap:'anywhere'}}>{v}</strong></div>)}</div>
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">OpenAPI definition ↗</a></section>
        <section className="bill-box">{health()}<p>Checked {stamp(d.health.checked)}. Worker connectivity is based on an open database session.</p></section>
        {metrics&&<section className="bill-box"><div className="bill-row"><h2>API performance</h2>{badge(metrics.cache==='ready'?'Redis connected':'Cache · '+metrics.cache,metrics.cache==='ready')}</div>
          <p>Last 15 minutes on this API instance · Up to 10,000 completed requests, excluding health probes</p>
          {metrics.alerts.map(v=><p key={v} className="op-alert" role="alert">{v}</p>)}
          <div className="op-health">{[['Requests',metrics.requests],['Median',metrics.p50+' ms'],['95th percentile',metrics.p95+' ms'],['Heap used',metrics.heapMb+' MB'],['Access denied',metrics.denied],['Rate limited',metrics.throttled],['Server errors',metrics.errors]].map(([label,v])=><div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div>
        </section>}</>;
      case 'Security events':
      default:return <AuditTrail items={current==='Security events'?d.security:d.audit} organizations={d.organizations}
        accounts={d.accounts} search={search} security={current==='Security events'}/>;
    }
  }
  function audit(items:Log[]){
    return table(['When','Action','Organization','Actor'],items.filter(i=>match(i.action,i.email,org(i.org||i.org_id||''))).map(i=>[
      stamp(i.created),i.detail?<details><summary>{i.action}</summary><pre>{JSON.stringify(i.detail,null,2)}</pre></details>:i.action,org(i.org||i.org_id||''),i.email||'System']));
  }
  return <div className={'sc-shell op-shell'+chrome.layout}>
    {chrome.skip}
    {open&&<button className="sc-mask" tabIndex={-1} aria-label="Close navigation" onClick={()=>toggle(false)}/>}
    <div className="sc-rail" id="sc-navigation" ref={chrome.rail}>{chrome.closeMenu}
      <a href="/admin/" className="sc-logo"><img src="/mark.svg" width="35" alt=""/><b>SolarCAD<small>Platform admin</small></b></a>
      <label className="admin-find">Find a section<input type="search" placeholder="Search navigation" value={navQuery} onChange={e=>findTab(e.target.value)}/></label>
      <nav aria-label="Administration">{groups.map(([label,...all])=>{
        const tabs=all.filter(t=>t.toLowerCase().includes(navQuery.trim().toLowerCase()));
        return !!tabs.length&&<section key={label}><small>{label}</small>{tabs.map(name=>
        <a key={name} aria-current={current===name?'page':undefined} href={path(name)}><span>{name}</span></a>)}</section>;})}</nav>
      <footer><a href="/dashboard">← Customer workspace</a></footer>
    </div>
    <div className="sc-page" ref={chrome.page}><header className="sc-top">
      <button className="sc-menu" aria-controls="sc-navigation" aria-expanded={open} onClick={()=>toggle(true)}>Menu</button><div className="page-title"><small>Administration</small><h1>{current}</h1></div>
      <span className="bill-test">Sandbox billing</span>{chrome.density}<HelpButton/><ThemeButton/><span>{user.name}</span><button onClick={logout}>Sign out</button>
    </header>
    <div id="sc-content" className="billing">
      <div className="bill-row">
        {!['Overview','System health'].includes(current)?<input type="search" aria-label={'Search '+current} placeholder={'Search '+current.toLowerCase()} value={search} onChange={e=>filter(e.target.value)}/>:<b>Platform administration</b>}
        <div className="bill-tools"><small>Updated {stamp(d.health.checked)}</small><button disabled={busy} onClick={()=>void act()}>Refresh</button>
          {current==='Plans'&&<button className="bill-primary" onClick={()=>newEditor({kind:'plan'})}>Add plan</button>}
          {current==='Announcements'&&<button className="bill-primary" onClick={()=>newEditor({kind:'message'})}>Add announcement</button>}
          {current==='Equipment'&&<button className="bill-primary" onClick={()=>newEditor({kind:'equipment'})}>Add equipment</button>}
        </div>
      </div>
      {error&&!editor&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
      {(current==='Usage'||current==='Organizations')&&<div className="bill-row">
        <label className="op-check"><input type="checkbox" checked={attention} onChange={e=>onlyIssues(e.target.checked)}/> Near or over limits, suspended or past due</label>
        <small role="status">{orgs.length} of {d.organizations.length} organizations</small>
      </div>}
      {content()}
      {selected&&<Modal title="Organization details" close={()=>inspect('')}>
        <div><h3>{selected.name}</h3><p>{selected.owner||'Local workspace'}</p><small>{selected.id}</small></div>
        <b>{selected.plan} v{selected.version} · {selected.cycle} · {selected.suspended?'Suspended':selected.status}</b>
        {selected.pending&&<small>Scheduled plan · {selected.pending}</small>}
        <OrganizationLimits org={selected}/>
        <div className="bill-tools"><a href={path('Audit log')+'&org='+selected.id}>Audit history</a>
          <a href={path('Security events')+'&org='+selected.id}>Account history</a>
          <button className="bill-primary" onClick={()=>{inspect('');newEditor({kind:'subscription',data:selected});}}>Change plan</button>
        </div>
      </Modal>}
      {editor&&<Edit records={d.catalog} editor={editor} close={()=>{if(!busy){edit(undefined);fail('');}}} busy={busy} submit={data=>void act(data)} error={error} plans={d.plans} features={d.features}/>}
    </div></div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<AccountGate>{user=><Portal user={user}/>}</AccountGate>);
