import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {components} from '../api.generated';
import {cleanLabel} from '../names';
import {scopedFetch} from '../session';

type Row=components['schemas']['SummaryDto'];
type Action='archive'|'restore';
type Outcome={action:Action;done:Row[];failed:{row:Row;reason:string}[]};
export const drawingTitle=(row:Row)=>cleanLabel(row.name,'Drawing '+row.id.slice(0,8));
export const drawingRef=(row:Row)=>row.id.slice(0,8).toUpperCase()+' · v'+row.version;
const count=(n:number)=>n+(n===1?' drawing':' drawings');

export function Trash(){
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>
  </svg>;
}

// Use the same workspace, permission, edit-lock and version checks as File → Manage.
// Work in small batches so selecting many pages never floods the API.
async function updateDrawings(rows:Row[],action:Action,progress:(n:number)=>void){
  const result:Outcome={action,done:[],failed:[]};
  for(let i=0;i<rows.length;i+=3){
    const batch=rows.slice(i,i+3);
    const requests=await Promise.allSettled(batch.map(async row=>{
      const response=await scopedFetch('/api/v1/drawings/'+row.id+'/manage',{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,version:row.version})
      });
      const data=await response.json();
      if(!response.ok)throw Error(data.error?.message||'The server declined the request.');
      if(data.id!==row.id||data.action!==action)throw Error('Could not confirm this change. Refresh the list.');
    }));
    requests.forEach((r,index)=>{
      const row=batch[index];
      if(r.status==='fulfilled')result.done.push(row);
      else result.failed.push({row,reason:r.reason instanceof TypeError||r.reason instanceof SyntaxError
        ?'Connection interrupted. Refresh to check this drawing.':r.reason?.message||'Unable to update this drawing.'});
    });
    progress(i+batch.length);
  }
  return result;
}

export function useDrawingActions(refresh:()=>void){
  const [selected,setSelected]=useState(new Map<string,Row>());
  const [pending,confirm]=useState<Row[]>([]);
  const [outcome,report]=useState<Outcome>();
  const [progress,setProgress]=useState('');
  const running=useRef(false);
  function toggle(rows:Row[],checked:boolean){
    setSelected(current=>{
      const next=new Map(current);
      for(const row of rows)if(checked)next.set(row.id,row);else next.delete(row.id);
      return next;
    });
  }
  async function apply(rows:Row[],action:Action){
    if(!rows.length||running.current)return;
    running.current=true;
    const status=(n:number)=>setProgress((action==='archive'?'Deleting':'Restoring')+' '+n+' of '+rows.length+'…');
    status(0);
    try{
      const result=await updateDrawings(rows,action,status);
      report(result);
      toggle(rows,false);
      confirm([]);
      refresh();
    }finally{running.current=false;setProgress('');}
  }
  return {selected,toggle,clear:()=>setSelected(new Map()),pending,confirm,apply,outcome,progress};
}
type Controls=ReturnType<typeof useDrawingActions>;

export function DrawingSelection({rows,actions}:{rows:Row[];actions:Controls}){
  const {selected,toggle,clear,confirm,progress}=actions;
  const checkbox=useRef<HTMLInputElement>(null);
  const here=rows.filter(row=>selected.has(row.id)).length;
  const elsewhere=selected.size-here;
  useEffect(()=>{
    if(checkbox.current)checkbox.current.indeterminate=here>0&&here<rows.length;
  },[rows,here]);
  return <div className="drawing-select" data-active={selected.size>0}>
    <label><input ref={checkbox} type="checkbox" checked={!!rows.length&&here===rows.length}
      disabled={!rows.length||!!progress} onChange={e=>toggle(rows,e.target.checked)}/> Select page</label>
    {selected.size>0&&<>
      <span role="status">{selected.size} selected{elsewhere>0?' · '+elsewhere+' on other pages':''}</span>
      <button disabled={!!progress} onClick={clear}>Clear selection</button>
      <button className="drawing-danger" disabled={!!progress} onClick={()=>confirm([...selected.values()])}>
        <Trash/>Delete selected</button>
    </>}
  </div>;
}

export function DeleteDrawings({actions}:{actions:Controls}){
  const {pending,confirm,apply,progress}=actions;
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const label=pending.length===1?'Delete drawing':'Delete '+count(pending.length);
  return <dialog ref={ref} className="drawing-confirm" aria-labelledby="delete-drawings-title"
    aria-describedby="delete-drawings-info" onCancel={event=>{event.preventDefault();if(!progress)confirm([]);}}>
    <h3 id="delete-drawings-title">{label}?</h3>
    <p id="delete-drawings-info">This moves {pending.length===1?'the drawing':'these drawings'} to the archive.
      You can restore {pending.length===1?'it':'them'} later. Shared links will stop working. Any drawing marked as the project design will lose that designation.</p>
    <ul>{pending.map(row=><li key={row.id}><strong>{drawingTitle(row)}</strong><small>{drawingRef(row)}</small></li>)}</ul>
    <footer>
      {progress&&<span role="status">{progress}</span>}
      <button disabled={!!progress} onClick={()=>confirm([])}>Cancel</button>
      <button className="drawing-danger" disabled={!!progress} onClick={()=>void apply(pending,'archive')}><Trash/>{label}</button>
    </footer>
  </dialog>;
}

export function DrawingNotice({actions}:{actions:Controls}){
  const {outcome,apply,progress,pending}=actions;
  const notice=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!outcome)return;
    notice.current?.focus({preventScroll:true});
    notice.current?.scrollIntoView({block:'nearest'});
  },[outcome]);
  if(!outcome)return null;
  const {done,failed,action}=outcome;
  const restoring=action==='restore';
  const undo=restoring?failed.map(f=>f.row):done;
  return <div ref={notice} tabIndex={-1} className="drawing-notice">
    {(!!done.length||!!undo.length)&&<div role="status">
      {progress&&!pending.length?progress:!!done.length&&<strong>{count(done.length)} {restoring?'restored':'moved to the archive'}.</strong>}
      {!!undo.length&&<button disabled={!!progress} onClick={()=>void apply(undo,'restore')}>{restoring?'Retry restore':'Restore'}</button>}
    </div>}
    {!!failed.length&&<div role="alert">
      <strong>Could not confirm {restoring?'restore':'deletion'} for {count(failed.length)}.</strong>
      <ul>{failed.map(({row,reason})=><li key={row.id}>{drawingTitle(row)} ({drawingRef(row)}) · {reason}</li>)}</ul>
    </div>}
  </div>;
}
