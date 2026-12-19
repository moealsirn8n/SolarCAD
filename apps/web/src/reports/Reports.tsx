import {useEffect,useMemo,useState,useRef} from 'react';
import {electricalReport} from '../../../api/src/drawings/engineering';
import type {Estimate} from '../../../api/src/projects/pricing';
import {studiesOf,useDetail,useResource,versionsOf} from '../projects/snapshots';
import {matchRun} from '../projects/comparison';
import {ProposalPlan,ProposalSlides,ReportTable} from './Proposal';
import {active,call,type Account} from '../session';
import {normalize,type Index,type Design} from '../projects/Projects';
import {Estimates} from './Estimates';
import {engineering,portfolio,production,proposal,sourceTables} from './sections';
import {saveExcel,saveHtml,type Preview} from './export';
import './reports.css';

const types=['Portfolio','Technical summary','Materials','Energy study','Commercial estimate','Customer proposal'];
const estimatesOf=(id:string)=>call<Estimate[]>('drawings/'+id+'/estimates');
export function Reports({user}:{user:Account}){
  const query=new URLSearchParams(location.search);
  const [index,set]=useState<Index>(),[project,choose]=useState(query.get('project')??'');
  const [design,pick]=useState(query.get('drawing')??''),[type,select]=useState(query.get('type')==='energy'?3:project||design?1:0);
  const [revision,setRevision]=useState<number|undefined>(query.has('version')?Number(query.get('version')):undefined);
  const [study,chooseStudy]=useState(query.get('run')??'');
  function reset(){setRevision(undefined);chooseStudy('');}
  const [error,fail]=useState('');
  useEffect(()=>{
    let live=true;
    call<Index>('projects').then(i=>{if(live)set(normalize(i));}).catch(e=>{if(live)fail(e.message);});
    return ()=>{live=false;};
  },[]);
  const available=index?.designs.filter(d=>!d.archived&&(!project||index.sites.some(s=>s.project===project&&s.id===d.site)))??[];
  const d=design?available.find(d=>d.id===design):available.find(d=>d.primaryFor===project)??available[0];
  const history=useResource(type&&d?d.id:'',versionsOf);
  const version=revision??d?.version??0;
  const valid=!!d&&(version===d.version||history?.some(r=>r.version===version));
  if(!index)return <p>{error||'Opening report center…'}</p>;
  return <main className="settings projects reports">
    <section className="card">
      <div className="report-head"><div><small>WORKSPACE DOCUMENTS</small><h2>Report center</h2></div><span>Preview · Excel · HTML · Print / PDF</span></div>
      <div className="report-types">{types.map((label,i)=><button key={label} aria-pressed={type===i} onClick={()=>select(i)}>{label}</button>)}</div>
      {type>0&&<div className="report-actions">
        <label>Project<select value={project} onChange={e=>{choose(e.target.value);pick('');reset();}}>
          <option value="">All drawings</option>{index.projects.map(p=><option key={p.id} value={p.id}>{p.data.name}</option>)}</select></label>
        <label>Drawing<select value={d?.id??''} onChange={e=>{pick(e.target.value);reset();}}>
          {!d&&<option value="">Select a drawing</option>}
          {available.map(d=><option key={d.id} value={d.id}>{d.name} · v{d.version}{d.primaryFor?' · Project design':''}</option>)}</select></label>
        {d&&<label>Drawing revision<select value={valid?version:''} onChange={e=>{setRevision(Number(e.target.value));chooseStudy('');}}>
          {!valid&&<option value="" disabled>Select a revision</option>}
          {(history??[d]).map(r=><option key={r.version} value={r.version}>v{r.version} · {'label' in r&&r.label||r.name}{'status' in r?' · '+r.status:''}</option>)}
        </select></label>}
        {d&&<a href={'/designs/'+d.id+'/exports'}>{version===d.version?'Drawing exports':'Latest drawing exports'} ↗</a>}
        {history===null&&<span role="alert">Revision list unavailable. Reload to retry.</span>}
      </div>}
    </section>
    {type>0&&!d?<section className="card">{design?'Requested drawing unavailable. Choose another drawing.':'Save a drawing in this project to create a report.'}</section>:
      type>0&&!valid?<section className="card">{history===undefined?'Opening revision…':'Requested revision unavailable. Choose another revision.'}</section>:
      <Builder key={[type,project,d?.id,version].join('/')} user={user} index={index} d={type?d:undefined} type={type}
        version={version} study={study} chooseStudy={chooseStudy}/>}
  </main>;
}
function Builder({d,type,user,index,version,study,chooseStudy}:{d?:Design;type:number;user:Account;index:Index;
  version:number;study:string;chooseStudy:(id:string)=>void}){
  const customer=type===5;
  const [present,show]=useState(false);
  const [estimateId,pickEstimate]=useState('');
  const [message,describe]=useState('');
  const [preview,render]=useState<Preview>(),[status,filter]=useState(''),[error,fail]=useState('');
  const saved=useDetail(d?.id??'',version);
  const drawing=saved?.drawing;
  const report=useMemo(()=>drawing&&electricalReport(drawing),[drawing]);
  const source=useMemo(()=>drawing&&report?sourceTables(drawing,version,report):[],[drawing,version,report]);
  const runs=useResource(d&&type>=3?d.id:'',studiesOf);
  const offers=useResource(customer&&d?d.id:'',estimatesOf);
  const available=offers?.filter(o=>o.version===version&&!o.deleted);
  const estimate=available?.find(o=>o.id===estimateId);
  const linked=estimate?.data.offer.study;
  const requested=linked??study;
  const {valid,run,state}=matchRun(runs,version,requested||undefined);
  const chosen=type===3||customer&&requested?run:undefined;
  const mismatch=!!requested&&!chosen&&(type===3||customer);
  const disabled=!!d&&!report||type===3&&!chosen||mismatch||customer&&!!estimateId&&!estimate;
  const [logo,image]=useState(''),[footer,caption]=useState('');
  const node=useRef<HTMLElement>(null);
  const w=active(user);
  const project=index.projects.find(p=>p.id===index.sites.find(s=>s.id===d?.site)?.project);
  const identity=[w.organization,project?.data.name??w.name].join(' / ');
  function generate(){
    if(disabled)return;
    const title=d&&drawing?drawing.name+' · v'+version+' · '+(version!==d.version?'Saved revision':d.primaryFor?'Project design':'Draft'):'Project status · '+(status||'All');
    const subtitle=[title,customer?message.trim():''].filter(Boolean).join('\n');
    const sections=!d?portfolio(index,status):customer?proposal(source,chosen,estimate):
      [...(chosen?production(chosen):engineering(report!,type===2)),...source];
    const note=customer?[
      'Preliminary design for discussion. A separate engineering review is required.',
      chosen?.result.scope,estimate?'Indicative AED price. No payment or acceptance is created.':'Pricing excluded.',
      estimate?.data.energy?'Simple payback assumes unchanged production, demand and rates. Finance, degradation and replacement are excluded.':''
    ].filter(Boolean).join(' '):chosen?.result.scope??(d?report!.scope:'Each project uses its designated drawing or latest active draft. Unavailable values are shown as dashes.');
    render({title:types[type],subtitle,sections,note});
  }
  const branded=preview&&{...preview,subtitle:identity+' / '+preview.subtitle,note:[preview.note,footer].filter(Boolean).join(' · ')};
  return <>
    <section className="card report-options">
      <div className="report-actions">
        {type===0&&<label>Project status<select value={status} onChange={e=>{filter(e.target.value);render(undefined);}}>
          <option value="">All statuses</option>{['DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED','ARCHIVED'].map(v=><option key={v}>{v}</option>)}</select></label>}
        {customer&&<label>Proposal price<select value={estimateId} onChange={e=>{
          pickEstimate(e.target.value);chooseStudy('');render(undefined);
        }}>
          <option value="">Exclude pricing</option>
          {available?.map(o=><option key={o.id} value={o.id}>{o.data.offer.name} · R{o.revision} · AED {o.data.total.toFixed(2)}</option>)}
        </select></label>}
        {(type===3||customer)&&<label>Simulation<select disabled={!!linked} value={chosen?.id??''} onChange={e=>{chooseStudy(e.target.value);render(undefined);}}>
          {(!chosen||customer)&&<option value="" disabled={!customer}>{customer?'Exclude energy estimate':'Choose a simulation'}</option>}
          {valid.map(s=><option key={s.id} value={s.id}>{s.name} · {s.result.method}</option>)}</select></label>}
        {customer&&<label>Customer message<input placeholder="Prepared for…" maxLength={300} value={message} onChange={e=>{describe(e.target.value);render(undefined);}}/></label>}
        {type===3&&d&&<a href={'/designs/'+d.id+'/analysis'}>Open energy analysis ↗</a>}
        {type!==4&&<button className="solid" onClick={generate} disabled={disabled}>Generate preview</button>}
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
      {error&&<p role="alert">{error}</p>}
      {saved===null?<p role="alert">Saved drawing unavailable. Reload to retry.</p>:d&&!report?<p>Loading saved drawing…</p>:null}
      {drawing&&<small>{drawing.name} · v{version} · {drawing.panels.length} {drawing.panels.length===1?'module':'modules'} · {drawing.inverters.length} {drawing.inverters.length===1?'inverter':'inverters'}</small>}
      {runs?.length===100&&<p>Only the 100 most recent simulations are listed.</p>}
      {mismatch&&customer&&!linked&&runs&&<button onClick={()=>chooseStudy('')}>Exclude unavailable simulation</button>}
      {type>=3&&runs===null&&<p role="alert">Simulations unavailable. Reload to retry.</p>}
      {mismatch&&runs&&<p role="alert">{linked?'The estimate’s linked simulation is unavailable. Choose a different estimate or exclude pricing.':'Requested simulation unavailable for this revision. Select another study.'}</p>}
      {type===3&&!chosen&&!mismatch&&runs&&<p>{state}. Create a simulation for the latest version in Energy analysis.</p>}
      {customer&&<p>Customer copy excludes unit costs, markup and internal notes. {linked?'The saved estimate determines the energy study.':''}
        {offers===null?' Saved estimates unavailable.':available&&!available.length?' No active estimate for this revision.':''}</p>}
      {type===4&&version!==d?.version&&<p>Viewing a historical revision. Create and edit estimates on the latest drawing.</p>}
    </section>
    {type===4&&report&&drawing&&d&&<Estimates design={{...d,name:drawing.name,version}} write={w.write&&version===d.version} manage={w.write}
      bom={report.bom} runs={valid} preview={p=>render(p&&{...p,sections:[...p.sections,...source]})}/>}
    {preview&&branded?<section className="card report-output">
      <div className="report-actions"><strong>Preview</strong>
        {customer&&<button className="solid" onClick={()=>show(true)}>Present proposal</button>}
        <button onClick={()=>saveExcel(branded)}>Download Excel</button>
        <button onClick={()=>node.current&&saveHtml(node.current)}>Download HTML</button><button onClick={()=>window.print()}>Print / PDF</button></div>
      {customer&&present&&saved&&<ProposalSlides view={saved.presentation} report={branded} logo={logo} close={()=>show(false)}/>}
      <article ref={node} className="report-sheet">
        {logo&&<img src={logo} alt="Report logo"/>}
        <small>{w.organization}　/　{project?.data.name??w.name}</small><h2>{preview.title}</h2><p>{preview.subtitle}</p>
        {customer&&saved&&<ProposalPlan view={saved.presentation}/>}
        {preview.sections.map(s=><ReportTable key={s.title} section={s}/>)}
        <p>{preview.note}</p>{footer&&<footer>{footer}</footer>}
      </article>
    </section>:type!==4&&<section className="card report-placeholder"><h3>{types[type]}</h3>
      <p>Choose your inputs and generate a preview to review the tables before downloading.</p></section>}
  </>;
}
