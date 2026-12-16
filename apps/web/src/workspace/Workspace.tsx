
import {cleanLabel} from '../names';
import {scopedFetch,active,type Account} from '../session';
import {useEffect,useState} from 'react';
import createClient from 'openapi-fetch';
import type {components,paths} from '../api.generated';
import './workspace.css';

const api=createClient<paths>({fetch:scopedFetch});
type Result=components['schemas']['ListDto'];
export function Workspace({user}:{user:Account}){
  const [context,setContext]=useState<components['schemas']['WorkspaceDto']>();
  const [result,setResult]=useState<Result>();
  const [cursors,setCursors]=useState<string[]>([]);
  const [cards,change]=useState(()=>localStorage.getItem('sc.drawing.view')==='cards');
  const [search,setSearch]=useState('');
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    setFailed(false);setResult(undefined);
    Promise.all([api.GET('/api/v1/workspace',{signal}),
      api.GET('/api/v1/drawings',{signal,params:{query:{limit:12,after:cursors.at(-1),search:search||undefined}}})
    ]).then(([workspace,page])=>{
      if(!workspace.data||!page.data)throw Error();
      if(!signal.aborted){setContext(workspace.data);setResult(page.data);}
    }).catch(()=>{if(!signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[search,cursors,retry]);
  return <>
    
    <section className="workspace">
      <div className="page-heading"><div><p className="kicker">{context?.workspace??'Workspace'}</p>
        <h2>Drawings</h2></div>
        {active(user).write?<a className="new-draft" href="/designer?blank">+ New drawing</a>:<span>Read only</span>}
      </div>
      <section className="card">
        <div className="drawing-filter">
          <input type="search" value={search} maxLength={80} aria-label="Search drawings" placeholder="Search drawings" onChange={e=>{setSearch(e.target.value);setCursors([]);}}/>
          <div className="drawing-tools"><a href="/">Open example</a>
            <button aria-pressed={cards} onClick={()=>{localStorage.setItem('sc.drawing.view',cards?'list':'cards');change(!cards);}}>{cards?'Drawing list':'Drawing cards'}</button></div>
        </div>
        {failed?<p role="alert">Workspace unavailable. <button onClick={()=>setRetry(retry+1)}>Retry</button></p>:
          !result?<p role="status">Loading drawings…</p>:!result.data.length?<p>No drawings found.</p>:
          <div className={cards?'drawing-gallery':''}>{result.data.map(row=><a className="drawing-record" href={'/designs/'+row.id+'/layout'} key={row.id}>
            <span><strong>{cleanLabel(row.name,'Drawing '+row.id.slice(0,8))}</strong><small>{row.id.slice(0,8).toUpperCase()} · v{row.version}</small></span>
            <time dateTime={row.updated}>{new Date(row.updated).toLocaleString()}</time>
            <span aria-hidden="true">→</span>
          </a>)}</div>}
        <div className="drawing-pages">
          <button disabled={!result||!cursors.length} onClick={()=>setCursors(cursors.slice(0,-1))}>Previous</button>
          Page {cursors.length+1}
          <button disabled={!result?.next} onClick={()=>result?.next&&setCursors([...cursors,result.next])}>Next</button>
        </div>
      </section>
      <p>{user.email} · {active(user).role}</p>
    </section>
  </>;
}
