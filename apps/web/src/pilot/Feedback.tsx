import {useEffect,useState} from 'react';
import {active,call,type Account} from '../session';
import {Modal} from '../account/Billing';
import {downloadCsv} from '../projects/downloadCsv';
import {closed,severities,workflows,type Board,type Event,type Decision,type Workflow} from '../../../api/src/pilot/workflows';
import '../projects/projects.css';
import './feedback.css';

const labels={Report:'Report issue',Pass:'Log passed test',Edit:'Edit report',Assign:'Assign owner',Fix:'Record fix',
  Retest:'Record retest',Withdraw:'Withdraw',Decide:'Record decision'};
type Action=keyof typeof labels;
type Form={action:Action;item?:Event;workflow?:Workflow};
type Version=Event|Event<Decision>;
function stamp(event:Version){
  return [event.author||'Former member',new Date(event.created).toLocaleString(),'Build '+event.build.slice(0,12)].join(' · ');
}
function Evidence({entry}:{entry:Version}){
  const r=entry.data;
  const rows='decision' in r?[[r.decision,r.reason]]:[
    ['Steps',r.steps],['Expected',r.expected],['Observed',r.actual],['Fix',r.fix],['Retest',r.retest],['Withdrawal',r.reason]
  ];
  return <dl className="pilot-evidence">{rows.map(([label,value])=>value&&<div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
function History({id,close}:{id:string;close:()=>void}){
  const [rows,set]=useState<Version[]>(),[error,fail]=useState('');
  useEffect(()=>{call<Version[]>('pilot/'+id).then(set).catch(e=>fail(e.message));},[id]);
  return <Modal title="Version history" close={close}>
    {error?<p role="alert">{error}</p>:!rows?<p>Loading…</p>:rows.map(e=><section className="pilot-version" key={e.version}>
      <strong>v{e.version} · {e.action}</strong><p>{stamp(e)}</p>
      {'title' in e.data&&<><b>{e.data.title}</b><p>{[e.data.workflow,e.data.severity,e.data.state,e.ownerName].filter(Boolean).join(' · ')}</p></>}
      <Evidence entry={e}/>
    </section>)}
  </Modal>;
}

function EntryForm({form,board,close,saved}:{form:Form;board:Board;close:()=>void;saved:()=>void}){
  const {action,item}=form,r=item?.data;
  const [error,fail]=useState(''),[busy,save]=useState(false);
  const [members,roster]=useState<{id:string;name:string}[]>([]);
  const [workflow,setWorkflow]=useState(form.workflow??r?.workflow??workflows[0][0]);
  useEffect(()=>{
    if(action==='Assign')call<typeof members>('project-roster').then(roster).catch(e=>fail(e.message));
  },[action]);
  function note(name:string,title:string,value?:string){
    return <label>{title}<textarea name={name} defaultValue={value} required maxLength={1600} rows={2}/></label>;
  }
  const blocked=!!(board.blockers||board.missing.length);
  return <Modal title={labels[action]} close={()=>{if(!busy)close();}}>
    <form onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const fields=Object.fromEntries(new FormData(e.currentTarget));
      if(Object.values(fields).some(v=>!String(v).trim())){fail('Complete all fields.');return;}
      const {outcome,...rest}=fields;
      const body={action,...rest,...(item&&{id:item.id,version:item.version}),
        ...(action==='Retest'&&{passed:outcome==='pass'}),...(action==='Decide'&&{checkpoint:board.checkpoint})};
      save(true);fail('');
      try{await call('pilot',body);saved();}catch(e){fail((e as Error).message);save(false);}
    }}>
      {r&&<b>{r.title}</b>}
      <p>Everyone in this workspace can read the history. Use fictional examples. Keep personal data, passwords and private links out of reports.</p>
      {['Report','Edit','Pass'].includes(action)&&<>
        <label>Workflow<select name="workflow" value={workflow} onChange={e=>setWorkflow(e.target.value as Workflow)}>
          {workflows.map(([name])=><option key={name}>{name}</option>)}</select></label>
        <p>{workflows.find(([name])=>name===workflow)?.[1]}</p>
        <label>Summary<input name="title" maxLength={120} required defaultValue={r?.title}/></label>
        {note('steps','Steps performed',r?.steps)}{note('expected','Expected result',r?.expected)}
        {note('actual','Observed result',r?.actual)}
      </>}
      {action==='Assign'&&<label>Issue owner<select name="owner" required defaultValue={r?.owner??''} key={members.length}>
        <option value="">Choose a member</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      {['Report','Edit','Assign'].includes(action)&&<><label>Severity<select name="severity" defaultValue={r?.severity??'Medium'}>
        {severities.map(s=><option key={s}>{s}</option>)}</select></label>
        <p>Use Critical for unsafe results, data loss or privacy risks. High means a core workflow is blocked. Report sensitive details privately to the workspace owner.</p></>}
      {action==='Fix'&&note('fix','What changed and how to retest')}
      {action==='Retest'&&<><label>Outcome<select required defaultValue="" name="outcome"><option value="">Choose a result</option>
        <option value="pass">Passed</option><option value="fail">Failed</option></select></label>{note('retest','Retest observations')}</>}
      {action==='Withdraw'&&note('reason','Why withdraw this entry?')}
      {action==='Decide'&&<>
        <p>{blocked?'Resolve high and critical issues and pass every workflow on this build to recommend wider testing.':'All required workflows have passing evidence on this build.'} This records a recommendation only. Enrollment is unchanged.</p>
        <label>Decision<select name="decision"><option>Hold</option><option disabled={blocked}>Recommend wider testing</option></select></label>
        {note('reason','Reason for decision')}
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="actions"><button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button disabled={busy} className="solid">{busy?'Saving…':'Save entry'}</button></div>
    </form>
  </Modal>;
}

function exportItems(items:Event[]){
  downloadCsv('pilot-results',[
    ['ID','Version','Build','Updated','Workflow','Summary','State','Severity','Reporter','Owner','Steps','Expected','Observed','Fix','Retest','Withdrawal'],
    ...items.map(({id,version,build,created,reporterName,ownerName,data:r})=>[id,version,build,created,r.workflow,r.title,r.state,r.severity,
      reporterName,ownerName,r.steps,r.expected,r.actual,r.fix,r.retest,r.reason])
  ]);
}

export default function Feedback({user}:{user:Account}){
  const member=active(user);
  const [board,set]=useState<Board>(),[error,fail]=useState(''),[refresh,bump]=useState(0);
  const [form,open]=useState<Form>(),[history,show]=useState<string>();
  const [q,search]=useState(''),[status,filter]=useState(''),[severity,rank]=useState('');
  function reload(){set(undefined);fail('');bump(n=>n+1);}
  useEffect(()=>{
    let active=true;
    call<Board>('pilot').then(data=>{if(active)set(data);}).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[refresh]);
  if(!board)return <main className="settings projects pilot-board">{error?<p role="alert">{error} <button onClick={reload}>Retry</button></p>:<p>Loading test results…</p>}</main>;
  const {decision,missing,blockers,items}=board;
  const shown=items.filter(({data:r,ownerName,reporterName})=>(!status||status===r.state)&&(!severity||severity===r.severity)&&
    [r.title,r.workflow,r.steps,r.expected,r.actual,ownerName,reporterName,r.fix,r.retest].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  const current=decision&&decision.seq===board.checkpoint&&decision.build===board.build;
  return <main className="settings projects pilot-board">
    <section className="card">
      <div className="bar"><div><span className="kicker">Private beta · Build {board.build.slice(0,12)}</span>
        <h2>Workspace test results</h2></div>
        <div className="actions"><button onClick={()=>open({action:'Pass'})}>Log passed test</button>
          <button className="solid" onClick={()=>open({action:'Report'})}>Report issue</button></div></div>
      <div className="pilot-totals">
        <div><strong>{workflows.length-missing.length} / {workflows.length}</strong>Workflows passed on this build</div>
        <div data-blocked={!!blockers}><strong>{blockers}</strong>Open high or critical issues</div>
        <div><strong>{!decision?'Pending':current?decision.data.decision:'Review again'}</strong>Owner decision</div>
      </div>
      <details><summary>Test plan and decision criteria</summary>
        <p>Run each workflow using fictional data. Record a passed test or an issue with the steps and result. A verified fix also counts as a pass on the build you retest.</p>
        {workflows.map(([name,task,url])=><div className="pilot-task" key={name}>
          <div><a href={url}>{name} ↗</a><p>{task}</p></div>
          <span>{missing.includes(name)?'Needs testing':'Passed'}</span>
          <button onClick={()=>open({action:'Pass',workflow:name})}>Log pass</button>
        </div>)}
        <p>Managers assign owners and prioritize issues. Record a fix before retesting. Resolve high and critical issues and pass all six workflows before recommending wider testing.</p>
      </details>
      {decision&&<div className="pilot-version"><b>{current?'Decision':'Previous decision'} · {decision.data.decision}</b>
        <p>{decision.data.reason}</p><small>{stamp(decision)}</small></div>}
      <div className="actions">
        {member.owner&&<button onClick={()=>open({action:'Decide'})}>Record decision</button>}
        {decision&&<button onClick={()=>show(decision.id)}>Decision history</button>}
        <a href="/help">Help center →</a>
      </div>
    </section>
    <section className="card">
      <div className="bar"><h2>Feedback ({shown.length})</h2><div className="actions"><button onClick={reload}>Refresh</button>
        <button disabled={!shown.length} onClick={()=>exportItems(shown)}>Export CSV</button></div></div>
      <div className="pilot-filters">
        <label>Search<input type="search" placeholder="Workflow, issue or member" value={q} onChange={e=>search(e.target.value)}/></label>
        <label>Status<select value={status} onChange={e=>filter(e.target.value)}><option value="">All statuses</option>
          {['Reported','In progress','Retest','Verified','Passed','Withdrawn'].map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Severity<select value={severity} onChange={e=>rank(e.target.value)}><option value="">All severities</option>
          {severities.map(s=><option key={s}>{s}</option>)}</select></label>
      </div>
      {!shown.length&&<p>{items.length?'No results match these filters.':'No feedback yet. Open the test plan to choose a workflow.'}</p>}
      {shown.map(item=>{
        const r=item.data,mine=r.reporter===user.id,manager=member.manage;
        function button(action:Action){return <button onClick={()=>open({action,item})}>{labels[action]}</button>;}
        return <details key={item.id} className="pilot-entry"><summary>
          <span className="pilot-label" data-state={r.state}>{r.state}</span>
          {r.severity&&<span className="pilot-severity" data-severity={r.severity}>{r.severity}</span>}
          <b>{r.title}</b><small>{r.workflow} · {item.ownerName||(!closed(r)?'Unassigned':item.reporterName||'Former member')}</small>
        </summary>
          <p>Reported by {item.reporterName||'former member'} · Last update by {stamp(item)}</p>
          <Evidence entry={item}/>
          <div className="actions">
            {(manager||mine)&&r.state==='Reported'&&button('Edit')}
            {manager&&!closed(r)&&button('Assign')}
            {(manager||r.owner===user.id)&&r.state==='In progress'&&button('Fix')}
            {(manager||mine)&&r.state==='Retest'&&button('Retest')}
            <button onClick={()=>show(item.id)}>History</button>
            {r.state!=='Withdrawn'&&(manager||(mine&&['Reported','Passed'].includes(r.state)))&&button('Withdraw')}
          </div>
        </details>;
      })}
    </section>
    {form&&<EntryForm form={form} board={board} close={()=>open(undefined)} saved={()=>{
      open(undefined);search('');filter('');rank('');reload();
    }}/>}
    {history&&<History id={history} close={()=>show(undefined)}/>}
  </main>;
}
