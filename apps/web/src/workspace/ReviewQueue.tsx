import {useEffect,useState} from 'react';
import {active,scopedFetch,type Account} from '../session';
import './review-queue.css';

const states=['All','In review','Changes requested','Draft','Approved'] as const;
type Status=typeof states[number];
type Entry={id:string;version:number;head:number;name:string;label:string;project?:string;site?:string;
  state:Status;updated:string;unresolved:number;contributor?:string;editor?:string;expires?:string};
type Queue={counts:Partial<Record<Status,number>>;items:Entry[];pageSize:number};
const shortDate=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const defaults={state:'All' as Status,latest:false,open:false,locked:false,q:'',page:1};

export default function ReviewQueue({user}:{user:Account}){
  const w=active(user);
  const [filters,set]=useState(defaults),[result,load]=useState<{key:string;value:Queue}>();
  const [error,fail]=useState(''),[refresh,again]=useState(0);
  const {state,latest,open,locked,q,page}=filters;
  const key=new URLSearchParams({state,q:q.trim(),page:String(page),latest:latest?'1':'0',open:open?'1':'0',locked:locked?'1':'0'}).toString();
  const update=(patch:Partial<typeof filters>)=>set(old=>({...old,page:1,...patch}));
  const data=result?.key===key?result.value:undefined;
  const count=(s:Status)=>s==='All'?Object.values(data?.counts??{}).reduce((a,b)=>a+b,0):data?.counts[s]??0;
  useEffect(()=>{
    const controller=new AbortController();
    fail('');
    async function read(){
      try{
        const response=await scopedFetch('/api/v1/reviews?'+key,{signal:controller.signal});
        if(!response.ok)throw Error();
        const value:Queue=await response.json();
        if(!controller.signal.aborted){load({key,value});fail('');}
      }catch{if(!controller.signal.aborted)fail('Could not refresh reviews. Check your connection and try again.');}
    }
    const delay=setTimeout(read,200);
    const timer=setInterval(()=>{if(!document.hidden)void read();},30000);
    return ()=>{controller.abort();clearTimeout(delay);clearInterval(timer);};
  },[key,refresh]);
  function nextStep(item:Entry){
    if(item.state==='Approved')return 'View approval';
    if(item.state==='In review'&&w.review)return item.unresolved?'Check comments':'Review design';
    if(item.state==='Changes requested'&&w.write)return 'Review changes';
    return 'Open revision';
  }
  const pages=Math.max(1,Math.ceil(count(state)/(data?.pageSize??25)));
  return <main className="settings projects review-queue">
    <section className="card">
      <div className="bar"><div><h2>Design reviews</h2><p>{w.name} · {w.role} · {w.review?'Can approve revisions':w.write?'Can submit revisions':'Read only'}</p></div>
        <button onClick={()=>again(n=>n+1)}>Refresh reviews</button></div>
      <div className="rq-states" role="group" aria-label="Review status">{states.map(s=>
        <button key={s} onClick={()=>update({state:s})} aria-pressed={s===state} aria-label={s}>{s}<strong>{data?count(s):'—'}</strong></button>)}</div>
      <div className="rq-filters">
        <input type="search" aria-label="Find a revision" placeholder="Design, label, project or site" maxLength={100} value={q} onChange={e=>update({q:e.target.value})}/>
        <label><input type="checkbox" checked={latest} onChange={e=>update({latest:e.target.checked})}/> Latest only</label>
        <label><input type="checkbox" checked={open} onChange={e=>update({open:e.target.checked})}/> Open comments</label>
        <label><input type="checkbox" checked={locked} onChange={e=>update({locked:e.target.checked})}/> Locked drawings</label>
        <button onClick={()=>set(defaults)}>Clear filters</button>
      </div>
      <small>Latest drafts and earlier revisions with a review decision, submission or open comment. Archived drawings are hidden.</small>
    </section>
    <section className="card" aria-label="Review results" aria-busy={!data&&!error}>
      {error&&<p role="alert">{error}</p>}
      <div className="bar"><strong role="status">{data?count(state)+' '+(count(state)===1?'revision':'revisions'):error?'Reviews unavailable':'Loading reviews…'}</strong>
        {(pages>1||page>1)&&<div className="actions"><button disabled={page===1} onClick={()=>update({page:page-1})}>Previous</button>
        <span>Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>update({page:page+1})}>Next</button></div>}</div>
      {data&&!data.items.length&&<p>{state==='All'&&!q&&!open&&!locked&&!latest?'Save a drawing to see it here.':'No matching revisions. Try clearing the filters.'}</p>}
      {data?.items.map(item=><article className="rq-item" key={item.id+'/'+item.version}>
        <div><small>{[item.project,item.site].filter(Boolean).join(' / ')||'Workspace drawing'}</small>
          <h3>{item.name} · v{item.version}</h3>
          <small>{item.label&&item.label+' · '}{item.head===item.version?'Latest':'Earlier revision · latest v'+item.head}</small></div>
        <div><span className="rq-status" data-state={item.state}>{item.state}</span>
          <small>{item.contributor||'Earlier contributor'} · {shortDate.format(new Date(item.updated))}</small></div>
        <div><b>{item.unresolved} open {item.unresolved===1?'comment':'comments'}</b>
          <small>{item.expires?'Editing · '+(item.editor||'Workspace member'):'No edit lock'}</small></div>
        <a aria-label={nextStep(item)+' · '+item.name+' v'+item.version} href={'/designs/'+item.id+'/revisions?version='+item.version}>{nextStep(item)} →</a>
      </article>)}
    </section>
  </main>;
}
