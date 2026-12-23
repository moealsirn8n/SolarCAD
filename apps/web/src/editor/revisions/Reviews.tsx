import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {active,scopedFetch,type Account} from '../../session';
import type {Drawing} from '../model';
import {Metrics,RoofPreview,Presentation} from './Presentation';
import type {Presentation as View} from '../../../../api/src/drawings/presentation';
import {reportLink} from '../../projects/snapshots';
import {PlanOverlay} from './Overlay';
import {differences} from './revisionDiff';
import {electricalReport} from '../../../../api/src/drawings/engineering';

type Revision={decisionId:string|null;version:number;name:string;created:string;author:string;label:string;status:string;template:boolean};
type Entry={id:string;version:number;name:string;label?:string};
type History={revisions:Revision[];alternatives:Entry[];templates:Entry[];
  events:{id:string;version:number;author:string;created:string;action:string;detail:string}[];
  links:{id:string;version:number;expires:string;revoked:boolean}[]};
type Detail={version:number;drawing:Drawing;presentation:View;
  comments:{id:string;author:string;body:string;created:string;updated?:string;resolved:boolean;mine:boolean}[]};
type Props={compare?:boolean;editingState:ReturnType<typeof import('../cad/useEditing').useEditing>;onExport:(v:number)=>void;id:string;user:Account;version:number;blocked:boolean;archived:boolean;headers:()=>Record<string,string>;restore:(d:Drawing,v:number)=>void;leave:()=>Promise<void>};
const date=(s:string)=>new Date(s).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
const url=(id:string)=>'/api/v1/drawings/'+id+'/revisions';
const tabs=['Overview','Compare','Alternatives','Share','Activity'];
async function request<T>(path:string,headers:Record<string,string>={},body?:object):Promise<T>{
  const response=await scopedFetch(path,{headers:{'Content-Type':'application/json',...headers},method:body?'POST':'GET',body:body&&JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error?.message??'Revision unavailable.');
  return data;
}
function status(text:string){
  return <span className="review-badge" data-state={text}>{text}</span>;
}
function Comparison({id,v,selected,history}:{id:string;v:number;selected:Detail;history:History}){
  const alternatives=history.alternatives.filter(a=>a.id!==id);
  const versions=history.revisions.filter(r=>r.version!==v);
  const [target,pick]=useState(versions.length?id+'/'+versions[0].version:alternatives.length?alternatives[0].id+'/'+alternatives[0].version:'');
  const [other,set]=useState<Detail>(),[failed,fail]=useState(false);
  useEffect(()=>{
    if(!target)return;
    let open=true;
    const [doc,n]=target.split('/');
    set(undefined);fail(false);
    request<Detail>(url(doc)+'/'+n).then(r=>{if(open)set(r);}).catch(()=>{if(open)fail(true);});
    return ()=>{open=false;};
  },[target]);
  const changes=useMemo(()=>other?differences(other.drawing,selected.drawing):[],[other,selected]);
  return <><label>Compare selected v{v} against<select value={target} onChange={e=>pick(e.target.value)}>
    <optgroup label="Saved revisions">{versions.map(r=><option key={r.version} value={id+'/'+r.version}>v{r.version} · {r.label||r.name}</option>)}</optgroup>
    <optgroup label="Other designs">{alternatives.map(a=><option key={a.id} value={a.id+'/'+a.version}>{a.name} · v{a.version}</option>)}</optgroup>
  </select></label>
  {!target?<p>Save another revision or create an alternative to compare.</p>:failed?<p>Comparison unavailable.</p>:other?<>
    <PlanOverlay key={target} before={other.drawing} after={selected.drawing}/>
    <div className="review-pair">{[other,selected].map((r,i)=><section key={i}>
      <strong>{i?'Selected':'Baseline'} · v{r.version}</strong>
      <RoofPreview view={r.presentation}/><small>{r.drawing.name} · {r.presentation.dc.toFixed(2)} kWp · {r.presentation.modules} modules</small>
    </section>)}</div>
    <h3>{changes.length} changes from baseline</h3>
    {changes.map((c,i)=><article key={i}><b>{c.name}</b>　{c.action}<p>{c.detail}</p></article>)}
  </>:<p>Comparing…</p>}</>;
}

function PresentRevision({view,close}:{view:View;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="review-show" ref={dialog} aria-label="Design presentation" onCancel={close}>
    <Presentation view={view} close={close}/>
  </dialog>;
}

export function Reviews({compare,editingState,onExport,id,user,version,blocked,archived,headers,restore,leave}:Props){
  const [history,setHistory]=useState<History>(),[detail,setDetail]=useState<Detail>();
  const loadedVersion=useRef(0);
  const [pane,switchPane]=useState('Design');
  const [syncError,setSyncError]=useState('');
  const [openOnly,filterOpen]=useState(false),[thisRevision,filterEvents]=useState(false);
  const [v,select]=useState(0),[tab,choose]=useState(compare?'Compare':'Overview'),[refresh,update]=useState(0);
  const [error,fail]=useState(''),[busy,wait]=useState(false),[present,show]=useState(false);
  const [comment,write]=useState(''),[editing,edit]=useState(''),[reason,note]=useState('');
  const [name,rename]=useState(''),[source,pick]=useState(''),[draft,title]=useState('');
  const [days,setDays]=useState(7),[link,setLink]=useState(''),[copied,copy]=useState(false);
  const rights=active(user),canEdit=rights.write&&!archived,review=!!rights.review&&!archived;
  const revision=history?.revisions.find(r=>r.version===v);
  const head=history?.revisions[0]?.version??version;
  const report=useMemo(()=>detail?electricalReport(detail.drawing):null,[detail]);
  useEffect(()=>{
    if(!v)return;
    let open=true,pending=false,previous:History|undefined;
    const load=async()=>{
      if(pending)return;
      pending=true;
      try{
        // Geometry is immutable. Poll history first after the initial parallel load.
        // Refresh the snapshot only if this version's label or comments may have changed.
        const [h,initial]=await Promise.all([request<History>(url(id)),previous?undefined:request<Detail>(url(id)+'/'+v)]);
        if(!open)return;
        const last=previous?.events[0]?.id;
        const index=last?h.events.findIndex(e=>e.id===last):-1;
        const changed=index<0?h.events.length>0:h.events.slice(0,index).some(e=>e.version===v&&
          ['Comment','Edit','Remove','Resolve','Reopen','Name'].includes(e.action));
        const d=initial??(changed?await request<Detail>(url(id)+'/'+v):undefined);
        if(open){
          previous=h;setHistory(h);setSyncError('');
          if(d)setDetail(d);
        }
      }catch(e){if(open)setSyncError((e as Error).message);}
      finally{pending=false;}
    };
    const poll=()=>{if(!document.hidden)void load();};
    void load();
    const ticker=setInterval(poll,15000);
    document.addEventListener('visibilitychange',poll);
    return ()=>{open=false;clearInterval(ticker);document.removeEventListener('visibilitychange',poll);};
  },[id,v,refresh]);
  useEffect(()=>{
    if(!version||loadedVersion.current===version)return;
    const requested=loadedVersion.current?0:Number(new URLSearchParams(location.search).get('version'));
    loadedVersion.current=version;
    select(Number.isSafeInteger(requested)&&requested>0?requested:version);
  },[version]);
  useEffect(()=>{
    if(!v||!version||!location.pathname.endsWith('/revisions'))return;
    const target=location.pathname+(v===version?'':'?version='+v);
    if(location.pathname+location.search!==target)window.history.replaceState(null,'',target);
  },[version,v]);
  useEffect(()=>{title(revision?.label??'');},[v,revision?.label]);
  useEffect(()=>{
    write('');edit('');note('');setLink('');pick('');copy(false);fail('');
    rename(((revision?.name??'Design')+' · Alternative').slice(0,80));
  },[v,revision?.name]);
  async function run(action:string,args:object={}){
    if(busy)return;
    fail('');wait(true);
    try{
      const decision=['Approved','Changes requested','In review'].includes(action);
      const expectedEvent=decision?revision?.decisionId:undefined;
      const saved=await request<{id:string;drawing:Drawing;version:number;key?:string}>(url(id),headers(),{action,version:v,expectedEvent,...args});
      if(action==='Restore'){restore(saved.drawing,saved.version);select(saved.version);choose('Overview');}
      if(action==='Duplicate'){await leave();location.assign('/designs/'+saved.id+'/layout');return;}
      if(action==='Comment'||action==='Edit'){write('');edit('');}
      if(action==='Remove'&&editing){write('');edit('');}
      if(['Approved','Changes requested','In review'].includes(action))note('');
      if(saved.key){setLink(location.origin+'/present#'+saved.key);copy(false);}
      if(action==='Revoke')setLink('');
      update(n=>n+1);
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  if(!version||!v)return <section className="review-empty">Save your drawing to start revision history.</section>;
  const open=detail?.comments.filter(c=>!c.resolved).length??0;
  const decisions=history?.events.filter(e=>e.version===v&&['Approved','In review','Changes requested'].includes(e.action));
  const isApproved=revision?.status==='Approved';
  return <div className="review-work" role="region" aria-label="Revision workspace" data-pane={pane}>
    <nav className="review-sections" aria-label="Revision sections">
      {['History','Design','Review'].map(name=><button key={name} aria-pressed={pane===name} onClick={()=>switchPane(name)}>
        {name}{name==='Review'&&open?' ('+open+')':''}</button>)}
    </nav>
    <aside className="review-history" aria-label="Saved revisions"><header><h2>Revision history</h2><button onClick={()=>{fail('');update(n=>n+1);}} aria-label="Refresh revisions">↻</button></header>
      <div className="review-lock">
        <a href="/reviews">All design reviews →</a>
        <span>{editingState.held?'You hold the edit lock':editingState.other?'Editing · '+editingState.other:editingState.remote?'No edit lock':'Checking edit lock…'}</span>
        {editingState.remote?.lock&&<small>Expires {new Date(editingState.remote.lock.expires).toLocaleTimeString()} unless renewed</small>}
        {canEdit&&!editingState.other&&<button disabled={editingState.busy||editingState.stale} onClick={editingState.toggle}>{editingState.held?'Release editing reservation':'Reserve for editing'}</button>}
      </div>
      {history?.revisions.map(r=><button className="revision-row" key={r.version} disabled={busy} onClick={()=>{select(r.version);switchPane('Design');}} aria-pressed={r.version===v}>
        <span><b>v{r.version}</b>{r.version===head&&<small>Latest</small>}{status(r.status)}</span>
        <strong>{r.label||r.name}{r.template?'　◇':''}</strong>
        <small>{r.author}</small><small>{date(r.created)}</small>
      </button>)}
    </aside>
    <section className="review-main">
      <nav>{tabs.map(t=><button key={t} onClick={()=>choose(t)} aria-pressed={t===tab}>{t}</button>)}</nav>
      {(error||syncError)&&<p role="alert">{error||syncError}</p>}
      {blocked&&<p className="review-warning">Showing saved revisions. Finish or save your local edits before restoring or switching designs.</p>}
      {(error||syncError)&&(!detail||detail.version!==v)&&<button onClick={()=>{fail('');select(version);update(n=>n+1);}}>Open latest saved revision</button>}
      {!history||!detail||detail.version!==v||!revision?(!error&&!syncError&&<p>Loading revision…</p>):<>
      <header><div><small>DESIGN　/　V{v}</small><h2>{revision.label||detail.drawing.name}</h2></div>
        <div><a href={reportLink(id,v)} target="_blank" rel="noreferrer">Reports · v{v} ↗</a><button onClick={()=>onExport(v)}>Export revision</button><button onClick={()=>show(true)}>▶　Present</button></div></header>
      {tab==='Overview'&&<>
        <Metrics view={detail.presentation}/><RoofPreview view={detail.presentation}/>
        <div className="review-row"><strong>Engineering review</strong><span>{report?.findings.length??0} findings</span></div>
        <details><summary>Review findings and equipment</summary>
          <p>{detail.drawing.equipment?[detail.drawing.equipment.module,detail.drawing.equipment.inverter].flatMap(e=>e?[e.label+' R'+e.version]:[]).join(' · '):'Reference equipment'}</p>
          {report?.findings.map((f,i)=><p key={i}>{f.level} · {f.text}</p>)}</details>
        {canEdit&&<fieldset disabled={busy}>
          <label>Revision label<input value={draft} maxLength={80} placeholder="For example, East roof option" onChange={e=>title(e.target.value)}/></label>
          <div className="review-row"><button disabled={draft.trim()===revision.label} onClick={()=>run('Name',{label:draft.trim()})}>Save label</button>
            <button onClick={()=>run('Template',{enabled:!revision.template})}>{revision.template?'Remove template':'Save as template'}</button>
            <button disabled={blocked||v===head||head!==version} onClick={()=>{if(confirm('Restore v'+v+' as a new draft? The current version will stay in history.'))void run('Restore',{expected:version});}}>Restore as new draft</button>
          </div>
        </fieldset>}
      </>}
      {tab==='Compare'&&<Comparison key={v} id={id} v={v} selected={detail} history={history}/>}
      {tab==='Alternatives'&&<>
        {canEdit&&<fieldset disabled={busy||blocked}><h3>Create a design alternative</h3>
          <label>Starting point<select value={source} onChange={e=>pick(e.target.value)}>
            <option value="">Selected revision · v{v}</option>
            {history.templates.map(t=><option key={t.id+t.version} value={t.id+'/'+t.version}>Template · {t.label||t.name} · v{t.version}</option>)}
          </select></label>
          <label>Alternative name<input maxLength={80} value={name} onChange={e=>rename(e.target.value)}/></label>
          <p>Copies the layout, roof, equipment and wiring into a new drawing at the current location. Check site dimensions before using a template.</p>
          <button className="accent" disabled={!name.trim()} onClick={()=>run('Duplicate',{name,fromTemplate:source.split('/')[0]||undefined,version:source?Number(source.split('/')[1]):v})}>Duplicate and open</button>
        </fieldset>}
        <h3>Other designs at this location</h3>
        {history.alternatives.filter(a=>a.id!==id).map(a=><article key={a.id}><a href={'/designs/'+a.id+'/layout'}>{a.name}　·　v{a.version} ↗</a></article>)}
      </>}
      {tab==='Share'&&<>
        <h3>Read-only presentation · v{v}</h3>
        <p>Anyone with a valid link can see this saved roof plan and capacity summary. Internal comments, project records and later edits stay private.</p>
        {isApproved&&canEdit?<fieldset disabled={busy}><label>Link lifetime<select value={days} onChange={e=>setDays(+e.target.value)}>
          {[1,7,14,30,90].map(n=><option key={n} value={n}>{n} day{n===1?'':'s'}</option>)}</select></label>
          <button className="accent" onClick={()=>run('Publish',{days})}>Create read-only link</button>
          {link&&<><label>Copy this link now<input readOnly value={link} onFocus={e=>e.target.select()}/></label>
            <button onClick={()=>navigator.clipboard.writeText(link).then(()=>copy(true)).catch(()=>fail('Select the URL to copy it manually.'))}>{copied?'Copied':'Copy link'}</button></>}
        </fieldset>:<p>Design editors can share an approved revision.</p>}
        {(location.hostname==='localhost'||location.hostname==='127.0.0.1')&&<p className="review-warning">This local server is only accessible from this computer.</p>}
        {history.links.filter(l=>l.version===v).map(l=><article key={l.id}>Link {l.id.slice(0,8)} · {l.revoked?'Revoked':(Date.parse(l.expires)<Date.now()?'Expired ':'Expires ')+date(l.expires)}
          {canEdit&&!l.revoked&&Date.parse(l.expires)>Date.now()&&<button disabled={busy} onClick={()=>{if(confirm('Revoke access for this link?'))void run('Revoke',{id:l.id});}}>Revoke link</button>}</article>)}
      </>}
      {tab==='Activity'&&<div className="review-row">
        <button aria-pressed={thisRevision} onClick={()=>filterEvents(!thisRevision)}>{thisRevision?'Show all revisions':'Only v'+v}</button>
        <small>Most recent 250 events</small></div>}
      {tab==='Activity'&&history.events.filter(e=>!thisRevision||e.version===v).map(e=><article key={e.id}><small>{date(e.created)} · {e.author}</small>
        <b>v{e.version}　{e.action}</b>{e.detail&&<p>{e.detail}</p>}</article>)}
      </>}
    </section>
    <aside className="review-decision" aria-label="Review decision">
      {(error||syncError)&&pane==='Review'&&<p className="review-mobile-error" role="alert">{error||syncError}</p>}
      {revision&&detail?.version===v&&<>
        <header><h2>Review · v{v}</h2>{status(revision.status)}</header>
        <div className="review-guide" role="status">
          {v<head&&<strong>Reviewing v{v} · Latest is v{head}</strong>}
          {revision.status==='Changes requested'?'Address the feedback and resubmit this version, or save edits as a new draft.':
            revision.status==='In review'?open?'Resolve outstanding comments before approval.':'Ready for a review decision.':
            isApproved?'Approval applies to this saved version only.':'Submit this saved version when ready.'}
        </div>
        {decisions?.slice(0,2).map(e=><article key={e.id}><small>{e.author} · {date(e.created)}</small><b>{e.action}</b>{e.detail&&<p>{e.detail}</p>}</article>)}
        {!isApproved&&<fieldset disabled={busy}>
          {(revision.status==='In review'?review:canEdit)?<>
            <label>Review note<textarea maxLength={1600} value={reason} onChange={e=>note(e.target.value)} placeholder="What should the team check?"/></label>
            {revision.status==='In review'?<>
              <button className="accent" disabled={!!open} onClick={()=>run('Approved',{note:reason.trim()||undefined})}>Approve revision</button>
              <button disabled={!reason.trim()} onClick={()=>run('Changes requested',{note:reason.trim()})}>Request changes</button>
              {!!open&&<small>Resolve open comments before approval.</small>}
            </>:<button className="accent" onClick={()=>run('In review',{note:reason.trim()||undefined})}>{revision.status==='Changes requested'?'Resubmit for review':'Submit for review'}</button>}
          </>:<p>{revision.status==='In review'?'Waiting for a reviewer or manager.':'Waiting for a designer to submit.'}</p>}
        </fieldset>}
        <div className="review-row"><h3>Comments · {open} open</h3>
          <button aria-pressed={openOnly} onClick={()=>filterOpen(!openOnly)}>Open only</button>
        </div>
        {(review||canEdit)&&<fieldset disabled={busy}><textarea aria-label="Revision comment" placeholder="Add a comment to this revision" maxLength={1600} value={comment} onChange={e=>write(e.target.value)}/>
          <button disabled={!comment.trim()} onClick={()=>run(editing?'Edit':'Comment',{body:comment.trim(),id:editing||undefined})}>{editing?'Update comment':'Post comment'}</button>
          {editing&&<button onClick={()=>{edit('');write('');}}>Cancel edit</button>}
        </fieldset>}
        {detail.comments.filter(c=>!openOnly||!c.resolved).map(c=><article key={c.id}><b>{c.author}{c.resolved?'　✓ Resolved':''}</b><small>{date(c.created)}{c.updated?' · Edited':''}</small>
          <p>{c.body}</p>{(canEdit||review)&&<fieldset disabled={busy}>
            <button onClick={()=>run(c.resolved?'Reopen':'Resolve',{id:c.id})}>{c.resolved?'Reopen':'Resolve'}</button>
            {c.mine&&<><button onClick={()=>{edit(c.id);write(c.body);}}>Edit</button>
              <button onClick={()=>{if(confirm('Delete your comment?'))void run('Remove',{id:c.id});}}>Delete</button></>}
          </fieldset>}</article>)}
      </>}
    </aside>
    {present&&detail&&<PresentRevision view={detail.presentation} close={()=>show(false)}/>}
  </div>;
}
