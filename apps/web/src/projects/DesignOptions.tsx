import {lazy,Suspense,useEffect,useState} from 'react';
import {call} from '../session';
import type {Index,Project,Design} from './Projects';
import './design-options.css';

const Comparison=lazy(()=>import('./SimulationComparison'));

interface Context {
  project:Project;
  sites:Index['sites'];
  rows:Design[];
  put:(path:string,body:unknown)=>Promise<void>;
  run:(work:()=>Promise<void>)=>void;
}
function ref({id,version}:{id:string;version:number}){return {id,version};}
function toggle(ids:string[],id:string){return ids.includes(id)?ids.filter(i=>i!==id):[...ids,id];}

const quantity=(count:number,noun:string)=>count+' '+noun+(count===1?'':'s');

function copyDefaults(project:Project,projects:Project[]){
  const names=new Set(projects.map(p=>p.data.name.toLowerCase()));
  const codes=new Set(projects.map(p=>p.data.reference.toUpperCase()));
  for(let i=1;;i++){
    const label=i===1?' (copy)':' (copy '+i+')',suffix=i===1?'-COPY':'-COPY-'+i;
    const name=project.data.name.slice(0,100-label.length)+label;
    const reference=project.data.reference.slice(0,40-suffix.length)+suffix;
    if(!names.has(name.toLowerCase())&&!codes.has(reference.toUpperCase()))return {name,reference};
  }
}

export function CopyProject({project,sites,rows,put,run,projects,plans}:Context&{
  projects:Project[];plans?:{site:string|null}[];
}){
  const [selected,set]=useState(sites.map(s=>s.id));
  const [drawings,include]=useState<string[]>([]);
  const [withPlans,attach]=useState(false);
  const [open,show]=useState(()=>new URLSearchParams(location.search).get('copy')==='1');
  const d=project.data;
  const [defaults]=useState(()=>copyDefaults(project,projects));
  const active=rows.filter(r=>!r.archived&&r.site);
  const available=active.filter(r=>selected.includes(r.site!));
  const copied=available.filter(r=>drawings.includes(r.id));
  const planCount=plans?.filter(p=>p.site&&selected.includes(p.site)).length;
  useEffect(()=>{
    if(open)document.getElementById('duplicate')?.scrollIntoView({block:'nearest'});
  },[open]);
  function preset(mode:'empty'|'sites'|'all'){
    set(mode==='empty'?[]:sites.map(s=>s.id));
    include(mode==='all'?active.map(r=>r.id):[]);
    attach(mode==='all');
  }
  return <section className="card copy-project" id="duplicate">
    <div className="bar"><div><h2>Reuse this project</h2>
      <small>{quantity(sites.length,'site')} · {quantity(active.length,'active drawing')}</small></div>
      <button aria-expanded={open} onClick={()=>{
        if(open&&new URLSearchParams(location.search).has('copy'))window.history.replaceState(null,'',location.pathname);
        show(!open);
      }}>{open?'Cancel copy':'Duplicate project'}</button></div>
    {open&&<form onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      const id=crypto.randomUUID();
      const data={name:form.get('name'),reference:form.get('reference'),system:d.system,application:d.application,
        client:form.has('client')?d.client:'',clientId:form.has('client')?d.clientId:undefined,brief:form.has('brief')?d.brief:'',
        startDate:form.has('dates')?d.startDate:undefined,targetDate:form.has('dates')?d.targetDate:undefined,
        status:'DRAFT',archived:false};
      const copy={source:ref(project),sites:sites.filter(s=>selected.includes(s.id)).map(ref),
        plans:withPlans&&!!selected.length,designs:copied.map(ref)};
      run(async()=>{await put('projects/'+id,{version:0,data,copy});location.assign('/projects/'+id);});
    }}>
      <p>Start an independent draft with the same system and application.</p>
      <div className="pair">
        <label>New project name<input name="name" required maxLength={100} defaultValue={defaults.name}/></label>
        <label>New reference<input name="reference" required maxLength={40} defaultValue={defaults.reference}/></label>
      </div>
      <div className="check-row">
        {!!(d.client||d.clientId)&&<label><input type="checkbox" name="client"/> Link existing client</label>}
        {!!d.brief&&<label><input type="checkbox" name="brief" defaultChecked/> Project description</label>}
        {!!(d.startDate||d.targetDate)&&<label><input type="checkbox" name="dates"/> Dates</label>}
      </div>
      {!!sites.length&&<>
        <div className="copy-presets"><b>Sites and drawings</b>
          <button type="button" onClick={()=>preset('empty')}>Clear selection</button>
          <button type="button" onClick={()=>preset('sites')}>Sites only</button>
          <button type="button" onClick={()=>preset('all')}>All site content</button>
        </div>
        <label className="copy-plans"><input type="checkbox" disabled={!selected.length} checked={!!selected.length&&withPlans}
          onChange={e=>attach(e.target.checked)}/> Site plans for selected sites {planCount!=null?'('+planCount+')':''}</label>
      </>}
      {sites.map(s=>{
        const on=selected.includes(s.id),options=active.filter(r=>r.site===s.id);
        const all=options.every(r=>drawings.includes(r.id));
        return <div className="copy-site" key={s.id}>
          <div className="copy-presets">
            <label><input type="checkbox" checked={on} onChange={()=>{
              set(toggle(selected,s.id));
              if(on)include(drawings.filter(id=>!options.some(r=>r.id===id)));
            }}/>{s.data.name}</label>
            {options.length>1&&<button type="button" disabled={!on} onClick={()=>{
              const other=drawings.filter(id=>!options.some(r=>r.id===id));
              include(all?other:[...other,...options.map(r=>r.id)]);
            }}>{all?'Clear drawings':'Select all drawings'}</button>}
          </div>
          <div className="check-row">{options.map(r=>
            <label key={r.id}><input type="checkbox" checked={on&&drawings.includes(r.id)} onChange={()=>include(toggle(drawings,r.id))} disabled={!on}/>{r.name} · v{r.version}</label>)}</div>
        </div>;
      })}
      <p>Team assignments, shares, history, approvals and simulation results stay with the original project.</p>
      <div className="copy-total"><span role="status">{quantity(selected.length,'site')} · {quantity(copied.length,'drawing')} · {withPlans&&selected.length&&planCount==null?'All selected plans':quantity(withPlans&&selected.length?planCount??0:0,'plan')}</span>
        <button className="primary">Create duplicate</button></div>
    </form>}
  </section>;
}

const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2});

export function Alternatives({project,sites,rows,put,run,write}:Context&{write:boolean}){
  const active=rows.filter(r=>!r.archived);
  const archived=rows.filter(r=>r.archived);
  const [query,search]=useState('');
  const [site,at]=useState('');
  const options=active.filter(d=>(!site||d.site===site)&&d.name.toLowerCase().includes(query.trim().toLowerCase()));
  function changeStatus(d:Design,action:'archive'|'restore'){
    if(action==='archive'&&!window.confirm('Archive '+d.name+'? This revokes shared links'+
      (d.primaryFor?' and removes the project design designation':'')+'. You can restore the drawing later.'))return;
    run(async()=>{await put('drawings/'+d.id+'/manage',{action,version:d.version});location.reload();});
  }
  const [picked,choose]=useState<string[]>([]);
  const [source,start]=useState<Design>();
  const selected=picked.map(id=>active.find(r=>r.id===id)!).filter(Boolean);
  return <>
    <section className="card alternatives"><div className="bar"><h2>Design alternatives</h2>
      <a href={'/projects/'+project.id+'/visual-designer'}>Open Visual Designer</a></div>
      <p>{active.length?'Select two to four drawings to compare. Set one as the project design for portfolio totals.':'Save a drawing at a project site to start exploring alternatives.'}</p>
      {!!active.length&&<div className="option-tools">
        <input type="search" placeholder="Find a design" aria-label="Find a design" value={query} onChange={e=>search(e.target.value)}/>
        {sites.length>1&&<select aria-label="Filter by site" value={site} onChange={e=>at(e.target.value)}>
          <option value="">All sites</option>{sites.map(s=><option value={s.id} key={s.id}>{s.data.name}</option>)}</select>}
        <button disabled={options.length<2} onClick={()=>choose(options.slice(0,4).map(d=>d.id))}>
          {options.length>4?'Compare first four':'Compare all'}</button>
        <span role="status">{selected.length} of 4 selected</span>
        {!!selected.length&&<button onClick={()=>choose([])}>Clear comparison</button>}
      </div>}
      {selected.length>=2&&<div className="option-baseline">
        <label>Comparison baseline<select value={picked[0]} onChange={e=>{
          const next=e.target.value;choose([next,...picked.filter(id=>id!==next)]);
        }}>{selected.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
        <a href="#comparison">View comparison ↓</a>
      </div>}
      {!!active.length&&!options.length&&<p role="status">No designs match this search.</p>}
      {options.map(d=><div key={d.id} className="option-line" data-selected={picked.includes(d.id)}>
        <input type="checkbox" aria-label={'Compare '+d.name} checked={picked.includes(d.id)} disabled={picked.length===4&&!picked.includes(d.id)}
          onChange={()=>choose(toggle(picked,d.id))}/>
        <div><a href={'/designs/'+d.id+'/layout'}><b>{d.name}</b> · v{d.version}</a>
          <small>{sites.find(s=>s.id===d.site)?.data.name} · {fmt(d.watts*d.modules/1000)} kWp · {quantity(d.modules,'panel')} · {quantity(d.strings,'string')}</small></div>
        {d.primaryFor?<strong>Project design</strong>:write&&<button disabled={!d.modules} onClick={()=>run(async()=>{
          await put('drawings/'+d.id+'/manage',{action:'primary',version:d.version});location.reload();
        })}>Set as project design</button>}
        {write&&<><button onClick={()=>start(d)}>Create alternative</button>
          <button className="option-archive" aria-label={'Archive '+d.name} title="Archive drawing" onClick={()=>changeStatus(d,'archive')}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M3 4h18v5H3zM5 9v11h14V9m-10 4h6"/>
            </svg>
          </button></>}
      </div>)}
      {source&&<form key={source.id} onSubmit={e=>{
        e.preventDefault();
        const name=String(new FormData(e.currentTarget).get('name')).trim();
        run(async()=>{
          if(active.some(r=>r.name.toLowerCase()===name.toLowerCase()))throw Error('Give this alternative a distinct name.');
          const result=await call<{id:string}>('drawings/'+source.id+'/revisions',{action:'Duplicate',version:source.version,name});
          location.assign('/designs/'+result.id+'/layout');
        });
      }}>
        <label>Alternative name<input autoFocus required name="name" maxLength={80} defaultValue={source.name.slice(0,64)+' · Option '+(active.length+1)}/></label>
        <p>This creates an independent drawing at the same site from {source.name} v{source.version}.</p>
        <div className="actions"><button type="button" onClick={()=>start(undefined)}>Cancel</button>
          <button className="primary">Create and open</button></div>
      </form>}
    </section>
    {selected.length>=2&&<div id="comparison">
      <Suspense fallback={<p role="status">Loading comparison…</p>}><Comparison designs={selected}/></Suspense>
    </div>}
    {!!archived.length&&<details className="card option-archive-list">
      <summary>Archived designs ({archived.length})</summary>
      {archived.map(d=><div className="bar" key={d.id}><span>{d.name} · v{d.version}</span>
        {write&&<button aria-label={'Restore '+d.name} onClick={()=>changeStatus(d,'restore')}>Restore</button>}
      </div>)}
      <small>Restoring a design leaves previous sharing links revoked.</small>
    </details>}
  </>;
}
