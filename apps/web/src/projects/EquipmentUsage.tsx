import {useEffect,useRef,useState} from 'react';
import {call} from '../session';
import {downloadCsv} from './downloadCsv';
import type {Model} from '../../../api/src/catalog';
import {typeLabel} from './EquipmentFilters';

type Usage={id:string;name:string;project:string|null;role:string;label:string;model:string;revision:string;version:number;primaryFor?:string;archived:boolean;historical:boolean};
const state=(r:Usage)=>r.historical?'Historical':r.archived?'Archived':r.primaryFor?'Project design':'Draft';

export function EquipmentUsage({id}:{id:string}){
  const [rows,setRows]=useState<Usage[]|null>();
  useEffect(()=>{
    let active=true;
    setRows(undefined);
    call<Usage[]>('catalog/'+id+'/usage').then(data=>{if(active)setRows(data);})
      .catch(()=>{if(active)setRows(null);});
    return ()=>{active=false;};
  },[id]);
  return <section className="eq-usage">
    <h3>Used in drawings</h3>
    {rows===null?<p>Drawing references unavailable.</p>:!rows?<p>Checking references…</p>:
      !rows.length?<p>No saved drawings in this workspace use this model.</p>:<>
        {rows.length===100&&<small>Showing the 100 most recent references</small>}
        {rows.map(r=><a key={[r.id,r.role,r.revision].join('/')} className="record-link" href={'/designs/'+r.id+'/layout'}>
          <b>{r.project&&r.project+' / '}{r.name}</b><span>{r.role} R{r.revision} · Drawing v{r.version} · {state(r)}</span>
        </a>)}
      </>}
  </section>;
}

export function exportCatalog(models:Model[]){
  const headers=[...new Set(models.flatMap(m=>Object.keys(m.data)))].filter(k=>!['kind','manufacturer','model'].includes(k));
  downloadCsv('SolarCAD-equipment',[
    ['Type','Manufacturer','Model','Revision','Scope','Status','Image','Datasheet',...headers],
    ...models.map(m=>[typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid),m.data.manufacturer,m.data.model,m.version,m.global?'Shared':'Private',
      m.retired?'Deleted':'Active',m.media?.thumbnail?.name,m.media?.datasheet?.name,...headers.map(k=>k==='sourcePages'?JSON.stringify(m.data.sourcePages??{}):Reflect.get(m.data,k))])
  ]);
}

export function UsageMatrix(){
  const dialog=useRef<HTMLDialogElement>(null);
  const [rows,setRows]=useState<Usage[]>([]),[busy,wait]=useState(false),[error,fail]=useState('');
  const [q,search]=useState(''),[scope,filter]=useState(''),[past,history]=useState(false),[more,setMore]=useState(false);
  async function load(append=false,history=past){
    wait(true);fail('');
    const offset=append?rows.length:0;
    if(!append){setRows([]);setMore(false);}
    try{
      const data=await call<Usage[]>('catalog/usage?offset='+offset+(history?'&history=1':''));
      setRows(append?[...rows,...data]:data);setMore(data.length===200);
    }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  const visible=rows.filter(r=>(!scope||state(r)===scope)&&[r.name,r.project,r.label,r.role].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  const heads=['Project','Drawing','Version','Status','Type','Model','Revision'];
  return <>
    <button type="button" onClick={()=>{dialog.current?.showModal();void load();}}>Usage matrix</button>
    <dialog className="usage-dialog" ref={dialog} aria-label="Equipment usage">
      <div className="bar"><h2>Equipment usage</h2><button type="button" onClick={()=>dialog.current?.close()}>Close</button></div>
      <div className="filters">
        <input aria-label="Search usage" value={q} onChange={e=>search(e.target.value)} placeholder="Project, drawing or model"/>
        <select aria-label="Drawing status" value={scope} onChange={e=>filter(e.target.value)}><option value="">All statuses</option>
          {['Project design','Draft','Archived',...past?['Historical']:[]].map(s=><option key={s}>{s}</option>)}</select>
        <label className="inline"><input type="checkbox" checked={past} disabled={busy} onChange={e=>{
          history(e.target.checked);filter('');void load(false,e.target.checked);
        }}/> Include history</label>
        <button type="button" disabled={busy} onClick={()=>void load()}>Refresh</button>
      </div>
      <div className="bar"><small role="status">{busy?'Loading…':visible.length+' matching references · '+rows.length+' loaded'}</small>
        <button type="button" disabled={!visible.length} onClick={()=>downloadCsv('SolarCAD-usage',[heads,...visible.map(r=>[r.project,r.name,r.version,state(r),r.role,r.label,r.revision])])}>Export visible CSV</button></div>
      {error&&<p role="alert">{error}</p>}
      <div className="scroll"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{visible.map(r=><tr key={[r.id,r.version,r.role,r.model,r.revision].join('/')}>
          <td>{r.project||'—'}</td><td>{r.historical?r.name:<a href={'/designs/'+r.id+'/layout'}>{r.name}</a>}</td>
          <td>v{r.version}</td><td>{state(r)}</td><td>{r.role}</td>
          <td><a href={'/catalog/'+r.model+'?revision='+r.revision}>{r.label}</a></td><td>R{r.revision}</td></tr>)}</tbody></table></div>
      {!visible.length&&!busy&&!error&&<p>No matching references in the loaded drawings.</p>}
      {more&&<button type="button" disabled={busy} onClick={()=>void load(true)}>Load more references</button>}
    </dialog>
  </>;
}
