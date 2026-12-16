import {useEffect,useState} from 'react';
import {call} from '../session';
import type {Index,Project,Design} from './Projects';
import type {Run} from '../../../api/src/drawings/yield';
import './design-options.css';

interface Context {
  project:Project;
  sites:Index['sites'];
  rows:Design[];
  put:(path:string,body:unknown)=>Promise<void>;
  run:(work:()=>Promise<void>)=>void;
}
function ref({id,version}:{id:string;version:number}){return {id,version};}
function toggle(ids:string[],id:string){return ids.includes(id)?ids.filter(i=>i!==id):[...ids,id];}

export function CopyProject({project,sites,rows,put,run}:Context){
  const [selected,set]=useState(sites.map(s=>s.id));
  const [open,show]=useState(false);
  const d=project.data;
  return <section className="card copy-project">
    <div className="bar"><h2>Reuse this project</h2>
      <button aria-expanded={open} onClick={()=>show(!open)}>{open?'Cancel copy':'Duplicate project'}</button></div>
    {open&&<form onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      const id=crypto.randomUUID();
      const data={name:form.get('name'),reference:form.get('reference'),system:d.system,application:d.application,
        client:form.has('client')?d.client:'',clientId:form.has('client')?d.clientId:undefined,brief:form.has('brief')?d.brief:'',
        startDate:form.has('dates')?d.startDate:undefined,targetDate:form.has('dates')?d.targetDate:undefined,
        status:'DRAFT',archived:false};
      const copy={source:ref(project),sites:sites.filter(s=>selected.includes(s.id)).map(ref),
        plans:form.has('plans'),designs:rows.filter(r=>!r.archived&&r.site&&selected.includes(r.site)&&form.has(r.id)).map(ref)};
      run(async()=>{await put('projects/'+id,{version:0,data,copy});location.assign('/projects/'+id);});
    }}>
      <p>Start a new draft with the same system and application. The original project stays unchanged.</p>
      <div className="pair">
        <label>New project name<input name="name" required maxLength={100} defaultValue={d.name.slice(0,93)+' (copy)'}/></label>
        <label>New reference<input name="reference" required maxLength={40} defaultValue={d.reference.slice(0,35)+'-COPY'}/></label>
      </div>
      <div className="check-row">
        {!!(d.client||d.clientId)&&<label><input type="checkbox" name="client"/> Link existing client</label>}
        {!!d.brief&&<label><input type="checkbox" name="brief" defaultChecked/> Project description</label>}
        {!!(d.startDate||d.targetDate)&&<label><input type="checkbox" name="dates"/> Dates</label>}
        {!!sites.length&&<label><input type="checkbox" name="plans" disabled={!selected.length}/> Site plans for selected sites</label>}
      </div>
      {sites.map(s=><div className="copy-site" key={s.id}>
        <label><input type="checkbox" checked={selected.includes(s.id)} onChange={()=>set(toggle(selected,s.id))}/>{s.data.name}</label>
        <div className="check-row">{rows.filter(r=>!r.archived&&r.site===s.id).map(r=>
          <label key={r.id}><input type="checkbox" name={r.id} disabled={!selected.includes(s.id)}/>{r.name} · v{r.version}</label>)}</div>
      </div>)}
      <p>Only selected drawings are copied. Team assignments, shares, history, approvals and simulation results stay with this project.</p>
      <button className="primary">Create duplicate</button>
    </form>}
  </section>;
}

const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2});
function Comparison({designs}:{designs:Design[]}){
  const [runs,setRuns]=useState<Record<string,Run[]|null>>({});
  const [chosen,pick]=useState<Record<string,string>>({});
  const ids=designs.map(d=>d.id).join(',');
  useEffect(()=>{
    let active=true;
    for(const id of ids.split(',')){
      call<Run[]>('drawings/'+id+'/analysis').then(data=>{
        if(active)setRuns(old=>({...old,[id]:data.filter(r=>!r.archived)}));
      }).catch(()=>{if(active)setRuns(old=>({...old,[id]:null}));});
    }
    return ()=>{active=false;};
  },[ids]);
  const current=designs.map(d=>{
    const all=runs[d.id],valid=all?.filter(r=>r.version===d.version);
    const run=valid?.find(r=>r.id===chosen[d.id])??valid?.[0];
    return {d,valid,run,state:all===undefined?'Loading…':all===null?'Unavailable':all.length?'Older revisions only':'No saved run'};
  });
  const different=new Set(current.filter(c=>c.run).map(c=>JSON.stringify([c.run!.result.method,c.run!.inputs]))).size>1;
  const base=current[0].run?.result.ac;
  return <section className="card"><h2>Compare alternatives</h2>
    <p>Choose a saved simulation for each current revision. The first column is the baseline.</p>
    {different&&<p role="status">Simulation inputs or methods differ. Check weather, location and loss settings before drawing conclusions.</p>}
    <div className="scroll"><table className="option-metrics"><thead><tr><th>Design</th>{current.map(({d})=>
      <th key={d.id}>{d.name} · v{d.version}</th>)}</tr></thead>
      <tbody><tr><th>Simulation</th>{current.map(({d,valid,run,state})=><td key={d.id}>
        {run?<select aria-label={'Simulation for '+d.name} value={run.id} onChange={e=>pick({...chosen,[d.id]:e.target.value})}>
          {valid?.map(r=><option key={r.id} value={r.id}>{r.name} · {new Date(r.created).toLocaleDateString()}</option>)}</select>:state}
        <a href={'/designs/'+d.id+'/analysis'}>Open analysis</a></td>)}</tr>
        {(['DC capacity (kWp)','Modules','Strings','Inverters','AC capacity (kW)','DC / AC','Source','Annual AC (kWh)','Difference (kWh)','Specific yield (kWh/kWp)','Shading loss (kWh)','Clipping (kWh)']).map((label,i)=>
          <tr key={label}><th>{label}</th>{current.map(({d,run})=>{
            const ac=d.acKw==null?null:d.acKw*d.inverters,dc=d.modules*d.watts/1000;
            const n=[dc,d.modules,d.strings,d.inverters,ac,ac?dc/ac:null,run&&run.inputs.source+' · '+run.inputs.year,
              run?.result.ac,run&&base!=null?run.result.ac-base:null,run?.result.specific,run?.result.shadeLoss,run?.result.clipping][i];
            return <td key={d.id}>{typeof n==='number'?fmt(n):n??'—'}</td>;
          })}</tr>)}
      </tbody></table></div></section>;
}

export function Alternatives({project,sites,rows,put,run,write}:Context&{write:boolean}){
  const active=rows.filter(r=>!r.archived);
  const [picked,choose]=useState<string[]>([]);
  const [source,start]=useState<Design>();
  const selected=picked.map(id=>active.find(r=>r.id===id)!).filter(Boolean);
  return <>
    <section className="card alternatives"><div className="bar"><h2>Design alternatives</h2>
      <a href={'/projects/'+project.id+'/visual-designer'}>Open Visual Designer</a></div>
      <p>{active.length?'Select two to four drawings to compare. Set one as the project design for portfolio totals.':'Save a drawing at a project site to start exploring alternatives.'}</p>
      {active.map(d=><div key={d.id} className="option-line">
        <input type="checkbox" aria-label={'Compare '+d.name} checked={picked.includes(d.id)} disabled={picked.length===4&&!picked.includes(d.id)}
          onChange={()=>choose(toggle(picked,d.id))}/>
        <div><a href={'/designs/'+d.id+'/layout'}><b>{d.name}</b> · v{d.version}</a>
          <small>{sites.find(s=>s.id===d.site)?.data.name} · {fmt(d.watts*d.modules/1000)} kWp · {d.strings} strings</small></div>
        {d.primaryFor?<strong>Project design</strong>:write&&<button disabled={!d.modules} onClick={()=>run(async()=>{
          await put('drawings/'+d.id+'/manage',{action:'primary',version:d.version});location.reload();
        })}>Set as project design</button>}
        {write&&<button onClick={()=>start(d)}>Create alternative</button>}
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
        <label>Alternative name<input required name="name" maxLength={80} defaultValue={source.name.slice(0,64)+' · Option '+(active.length+1)}/></label>
        <p>This creates an independent drawing at the same site from {source.name} v{source.version}.</p>
        <div className="actions"><button type="button" onClick={()=>start(undefined)}>Cancel</button>
          <button className="primary">Create and open</button></div>
      </form>}
    </section>
    {selected.length>=2&&<Comparison designs={selected}/>}
  </>;
}
