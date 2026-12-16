import {useEffect,useState,useRef} from 'react';
import type {ElectricalReport} from '../../../api/src/drawings/engineering';
import type {Run} from '../../../api/src/drawings/yield';
import {active,call,type Account} from '../session';
import {normalize,type Index,type Design} from '../projects/Projects';
import {Estimates} from './Estimates';
import {engineering,portfolio,production} from './sections';
import {saveExcel,saveHtml,type Preview} from './export';
import './reports.css';

const types=['Portfolio','Technical summary','Materials','Energy study','Commercial estimate'];
export function Reports({user}:{user:Account}){
  const query=new URLSearchParams(location.search);
  const [index,set]=useState<Index>(),[project,choose]=useState(query.get('project')??'');
  const [design,pick]=useState(query.get('drawing')??''),[type,select]=useState(project||design?1:0);
  const [error,fail]=useState('');
  useEffect(()=>{
    let live=true;
    call<Index>('projects').then(i=>{if(live)set(normalize(i));}).catch(e=>{if(live)fail(e.message);});
    return ()=>{live=false;};
  },[]);
  if(!index)return <p>{error||'Opening report center…'}</p>;
  const p=index.projects.find(p=>p.id===project);
  const sites=new Set(index.sites.filter(s=>s.project===p?.id).map(s=>s.id));
  const drawings=index.designs.filter(d=>!d.archived&&(!project||d.site&&sites.has(d.site)));
  const d=drawings.find(d=>d.id===design)??drawings.find(d=>d.primaryFor===project)??drawings[0];
  return <main className="settings projects reports">
    <section className="card">
      <div className="report-head"><div><small>WORKSPACE DOCUMENTS</small><h2>Report center</h2></div><span>Preview · Excel · HTML · Print / PDF</span></div>
      <div className="report-types">{types.map((label,i)=><button key={label} aria-pressed={type===i} onClick={()=>select(i)}>{label}</button>)}</div>
      {type>0&&<div className="report-actions">
        <label>Project<select value={project} onChange={e=>{choose(e.target.value);pick('');}}>
          <option value="">All drawings</option>{index.projects.map(p=><option key={p.id} value={p.id}>{p.data.name}</option>)}</select></label>
        <label>Drawing<select value={d?.id??''} onChange={e=>pick(e.target.value)}>
          {drawings.map(d=><option key={d.id} value={d.id}>{d.name} · v{d.version}{d.primaryFor?' · Project design':''}</option>)}</select></label>
        {d&&<a href={'/designs/'+d.id+'/exports'}>Drawing exports ↗</a>}
      </div>}
    </section>
    {type>0&&!d?<section className="card">Save a drawing in this project to create a report.</section>:
      <Builder key={[type,project,d?.id].join('/')} user={user} index={index} d={type?d:undefined} type={type}/>}
  </main>;
}
function Builder({d,type,user,index}:{d?:Design;type:number;user:Account;index:Index}){
  const [preview,render]=useState<Preview>(),[status,filter]=useState(''),[error,fail]=useState('');
  const [report,set]=useState<ElectricalReport&{version:number}>(),[runs,list]=useState<Run[]>(),[run,pick]=useState('');
  const [logo,image]=useState(''),[footer,caption]=useState('');
  const node=useRef<HTMLElement>(null);
  const w=active(user);
  useEffect(()=>{
    if(!d)return;
    let live=true;
    const path='drawings/'+d.id;
    Promise.all([call<ElectricalReport&{version:number}>(path+'/engineering'),
      type>=3?call<Run[]>(path+'/analysis'):Promise.resolve([])]).then(([r,study])=>{
        if(!live)return;
        if(r.version!==d.version)throw Error('Drawing changed. Reload the report center.');
        const available=study.filter(v=>!v.archived&&v.version===d.version);
        set(r);list(available);pick(available[0]?.id??'');
      }).catch(e=>{if(live)fail(e.message);});
    return ()=>{live=false;};
  },[d,type]);
  const chosen=runs?.find(s=>s.id===run);
  const project=index.projects.find(p=>p.id===index.sites.find(s=>s.id===d?.site)?.project);
  function generate(){
    const subtitle=d?d.name+' · v'+d.version+' · '+(d.primaryFor?'Project design':'Draft'):'Project status · '+(status||'All');
    const sections=!d?portfolio(index,status):chosen?production(chosen):engineering(report!,type===2);
    render({title:types[type],subtitle,sections,note:chosen?.result.scope??(d?report!.scope:'Each project uses its designated drawing or latest active draft. Unavailable values are shown as dashes.')});
  }
  return <>
    <section className="card report-options">
      <div className="report-actions">
        {type===0&&<label>Project status<select value={status} onChange={e=>{filter(e.target.value);render(undefined);}}>
          <option value="">All statuses</option>{['DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED','ARCHIVED'].map(v=><option key={v}>{v}</option>)}</select></label>}
        {type===3&&<label>Simulation<select value={run} onChange={e=>{pick(e.target.value);render(undefined);}}>
          {runs?.map(s=><option key={s.id} value={s.id}>{s.name} · {s.result.method}</option>)}</select></label>}
        {type===3&&d&&<a href={'/designs/'+d.id+'/analysis'}>Open energy analysis ↗</a>}
        {type!==4&&<button className="solid" onClick={generate} disabled={!!d&&!report||type===3&&!chosen}>Generate preview</button>}
        <details><summary>Logo and footer</summary>
          <label>Report footer<input value={footer} maxLength={240} onChange={e=>caption(e.target.value)}/></label>
          <label>Local logo · PNG or JPEG up to 1 MB<input type="file" accept="image/png,image/jpeg" onChange={e=>{
            const file=e.target.files?.[0];
            if(!file)return;
            if(file.size>1048576||!['image/png','image/jpeg'].includes(file.type)){e.target.value='';return fail('Choose a PNG or JPEG up to 1 MB.');}
            const reader=new FileReader();
            reader.onload=()=>{image(String(reader.result));fail('');};reader.readAsDataURL(file);
          }}/></label>
          {logo&&<button onClick={()=>image('')}>Remove logo</button>}
        </details>
      </div>
      {error?<p role="alert">{error}</p>:d&&!report?<p>Loading saved drawing…</p>:
        type===3&&!chosen?<p>No active simulation for this version. Create one in Energy analysis.</p>:null}
    </section>
    {type===4&&report&&d&&<Estimates design={d} write={w.write} bom={report.bom} runs={runs??[]} preview={render}/>}
    {preview?<section className="card report-output">
      <div className="report-actions"><strong>Preview</strong><button onClick={()=>saveExcel({...preview,subtitle:[w.organization,project?.data.name??w.name,preview.subtitle].join(' / '),note:[preview.note,footer].filter(Boolean).join(' · ')})}>Download Excel</button>
        <button onClick={()=>node.current&&saveHtml(node.current)}>Download HTML</button><button onClick={()=>window.print()}>Print / PDF</button></div>
      <article ref={node} className="report-sheet">
        {logo&&<img src={logo} alt="Report logo"/>}
        <small>{w.organization}　/　{project?.data.name??w.name}</small><h2>{preview.title}</h2><p>{preview.subtitle}</p>
        {preview.sections.map(s=><section key={s.title}><h3>{s.title}</h3><div className="scroll"><table>
          <thead><tr>{s.heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{s.rows.map((row,i)=><tr key={i}>{row.map((v,k)=><td key={k}>{typeof v==='number'?v.toLocaleString('en-GB',{maximumFractionDigits:4}):v??'—'}</td>)}</tr>)}</tbody></table></div>
          {!s.rows.length&&<small>No matching records.</small>}</section>)}
        <p>{preview.note}</p>{footer&&<footer>{footer}</footer>}
      </article>
    </section>:type!==4&&<section className="card report-placeholder"><h3>{types[type]}</h3>
      <p>Choose your inputs and generate a preview to review the tables before downloading.</p></section>}
  </>;
}
