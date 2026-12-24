import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {scopedFetch} from '../../session';
import {type Format,type ReviewDetails,type PackageInfo,type Options,type Section,extensions,formats,layouts,sections,installation} from '../../../../api/src/exports/options';
import type {Presentation} from '../../../../api/src/drawings/presentation';
import {Review,type ReviewPage} from './Review';
import {VoltageInputs} from './VoltageInputs';
import type {Drawing} from '../model';
import {ReviewPackage} from './ReviewPackage';
import './exports.css';
import './package.css';

const PdfPages=lazy(()=>import('./PdfPages'));

type Revision={version:number;label:string;name:string;status:string};
type Study={id:string;name:string;version:number;archived:boolean;inputs:{source:string}};
type Job={id:string;name:string;version:number;created:string;expires:string;state:string;progress:number;
  message:string;bytes:number;sha:string;manifest:Options&{status:string;layoutHash:string}};
type Listing={items:Job[];organization:string;color:string};
type ImportResult={problems:string[];name:string;panels:number;strings:number;dimensions:number;regions:number;attachments:number;id?:string};
export type ExportStart=ReviewPage|'Installation set'|'Review package';
function installationSet(d?:Drawing){
  const upper=d?.roof.regions?.filter(r=>r.kind==='Roof face'&&(r.tilt||r.height||r.detached))??[];
  const hasCases=!!(d?.inverters.length||d?.engineering?.boards?.some(b=>b.mount));
  const sheets:Section[]=['mainRoof'];
  if(upper.length)sheets.push('upperRoofs');
  if(hasCases)sheets.push('elevations');
  sheets.push('routing','sld','bom');
  return {sheets,upper,hasCases};
}
type Props={start?:ExportStart;validate:()=>void;design:Drawing;change:(next:Drawing)=>boolean;id:string;version:number;dirty:boolean;write:boolean;saving:boolean;save:()=>void;current:string;requested?:number};
const keys=<T extends object>(o:T)=>Object.keys(o) as (keyof T)[];
const running=(j:Job)=>j.state==='queued'||j.state==='running';
const date=(s:string)=>new Date(s).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const summary=(fmt:Format)=>({
  review:'Review a saved revision with calculations, drawings and selected evidence. No submission or approval.',
  report:'System summary, dimensioned layout, wiring, SLD, electrical calculations, findings, schedules and materials.',
  proposal:'Branded system overview, dimensioned layout and selected production study.',
  xlsx:'Summary, panel order, string connections, equipment, materials, electrical calculations and findings.',
  json:'An editable design archive with equipment pins and attachment IDs and hashes. Linked files remain in the original workspace.',
  handover:'Approved revision only. Includes an engineering PDF, Excel schedules, CAD layout, JSON archive and SHA-256 manifest.',
  png:'4,800 px wide. One sheet with title block, drawn without editor controls.',
  svg:'One scalable vector sheet for print or reuse.',
  dxf:'Model space in millimetres, positive Y up. Includes roof, site features, modules, inverters and annotations.',
  pdf:'Choose layouts and schedules in the order shown below.'
})[fmt];
async function request<T>(url:string,body?:unknown,method=body?'PUT':'GET'):Promise<T>{
  const r=await scopedFetch(url,{method,body:body?JSON.stringify(body):undefined,headers:{'Content-Type':'application/json'}});
  const value=await r.json();
  if(!r.ok)throw Error(value.error?.message||'Request failed.');
  return value;
}
function download(blob:Blob,name:string){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function Exports({start,validate,design,change,id,version,dirty,write,saving,save,current,requested}:Props){
  const [v,select]=useState(requested||version),[format,choose]=useState<Format>(start==='Review package'?'review':'pdf');
  const [issue,displayIssue]=useState<PackageInfo>();
  const [details,updateDetails]=useState<ReviewDetails>({stage:'Design',records:[],evidence:[]});
  const base='/api/v1/drawings/'+id,path=base+'/exports';
  const [revs,setRevs]=useState<Revision[]>([]),[studies,setStudies]=useState<Study[]>([]);
  const [listing,set]=useState<Listing>(),[view,show]=useState<Presentation & {drawing:Drawing}>();
  const [error,fail]=useState(''),[busy,wait]=useState(false),[preview,display]=useState<{url:string;job:Job}>();
  const [tab,open]=useState<'create'|'import'>('create');
  const [archive,load]=useState<unknown>(),[result,inspect]=useState<ImportResult>(),[newName,rename]=useState('');
  const focused=useRef<HTMLDivElement>(null);
  const layout=current==='number'?'numbering':Object.hasOwn(layouts,current)?current as keyof typeof layouts:'physical';
  const [drawing,pick]=useState<Section>(layout);
  const preset=useRef(start==='Installation set');
  const [checked,check]=useState<Section[]>([layout,...layout==='wiring'?[]:['wiring' as const],'sld','stringsTable','equipment']);
  const [settings,configure]=useState<Omit<Options,'format'|'sheets'|'version'>>({paper:'A3',scale:0,legend:true,grid:false,villa:'',plot:'',notes:'',retention:30});
  const options=(values:Partial<typeof settings>)=>configure(old=>({...old,...values}));
  const [logoName,logo]=useState('');
  const list=listing?.items??[],active=list.some(running);
  const revision=revs.find(r=>r.version===v);
  const runs=studies.filter(r=>r.version===v&&!r.archived);
  const run=runs.find(r=>r.id===settings.study);
  const report=['proposal','report','handover','review'].includes(format),one=['png','svg','dxf'].includes(format);
  const paper=format==='pdf'||report||one&&format!=='dxf';
  const sheets=one?[drawing]:format==='pdf'?keys(sections).filter(s=>checked.includes(s)):[];
  const stop=(e:unknown)=>fail(e instanceof Error?e.message:'Unable to complete this action.');
  const reload=()=>request<Listing>(path).then(set);
  useEffect(()=>{
    updateDetails({stage:'Design',records:[],evidence:[]});
  },[path,v]);
  useEffect(()=>{
    displayIssue(undefined);
    if(format!=='review'||!v)return;
    let active=true;
    request<PackageInfo>(path+'/package/'+v).then(info=>{if(active)displayIssue(info);})
      .catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[path,v,format]);
  useEffect(()=>{
    if(!version)return;
    Promise.all([request<{revisions:Revision[]}>(base+'/revisions'),request<Study[]>(base+'/analysis')]).then(([r,s])=>{
      setRevs(r.revisions);setStudies(s);
      select(requested&&r.revisions.some(t=>t.version===requested)?requested:version);
    }).catch(stop);
    void reload().catch(stop);
  },[id,version]);
  useEffect(()=>{
    if(!active)return;
    const t=setInterval(()=>void reload().catch(stop),1300);
    return ()=>clearInterval(t);
  },[active,id]);
  useEffect(()=>{
    if(!v)return;
    let live=true;
    show(undefined);
    request<{presentation:Presentation;drawing:Drawing}>(base+'/revisions/'+v).then(r=>{
      if(!live)return;
      show({...r.presentation,drawing:r.drawing});
      if(preset.current){
        check(installationSet(r.drawing).sheets);
        preset.current=false;
      }
    }).catch(stop);
    return ()=>{live=false;};
  },[id,v]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  async function action(work:()=>Promise<void>){
    if(busy)return;
    wait(true);fail('');
    try{await work();}catch(e){stop(e);}finally{wait(false);}
  }
  function queue(){
    void action(async()=>{
      await request(path,{...settings,format,version:v,sheets,study:run?.id,logo:paper?settings.logo:undefined,review:format==='review'?details:undefined});
      await reload();focused.current?.scrollTo(0,0);
    });
  }
  function file(job:Job,preview:boolean){
    void action(async()=>{
      const {url}=await request<{url:string}>(path+'/'+job.id+'/link',{},'POST');
      const response=await scopedFetch(url);
      if(!response.ok)throw Error('The download expired or is unavailable. Refresh the queue.');
      const blob=await response.blob();
      if(preview)display({job,url:URL.createObjectURL(blob)});
      else download(blob,job.name);
    });
  }
  function manage(j:Job,command:'cancel'|'retry'|'delete'){
    if(command==='delete'&&!confirm('Delete this export? The design and revision will be preserved.'))return;
    void action(async()=>{
      await request(path+'/'+j.id+'/manage',{action:command});
      if(preview?.job.id===j.id)display(undefined);
      await reload();
    });
  }
  function readLogo(f?:File){
    if(!f)return;
    void action(async()=>{
      if(f.size>200000||!['image/png','image/jpeg'].includes(f.type))throw Error('Choose a PNG or JPEG logo up to 200 KB.');
      const value=await new Promise<string>((ok,reject)=>{
        const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>reject(Error('Logo unreadable.'));r.readAsDataURL(f);
      });
      options({logo:value});logo(f.name);
    });
  }
  function readArchive(f?:File){
    inspect(undefined);load(undefined);
    if(!f)return;
    void action(async()=>{
      if(f.size>4100000)throw Error('Choose a SolarCAD design archive under 4 MB.');
      const input=JSON.parse(await f.text());
      const preview=await request<ImportResult>(path+'/import',{archive:input,apply:false});
      load(input);inspect(preview);rename((preview.name+' · Imported').slice(0,80));
    });
  }
  const {upper,hasCases,sheets:installation}=installationSet(view?.drawing);
  const notes:string[]=[];
  if(dirty)notes.push('Unsaved changes are excluded. Save to update calculations and sheets.');
  if(v!==version)notes.push('Older revision selected. Changes after v'+v+' are excluded.');
  if(!runs.length)notes.push(studies.some(r=>!r.archived&&r.version!==v)?'Production results belong to a different revision. Run Analysis again for v'+v+'.':'No saved production study on this revision. Energy and shade results are excluded.');
  else if(!run&&(report||format==='xlsx'))notes.push('Choose a saved study to include production and shade results.');
  if(run?.inputs.source.startsWith('Synthetic'))notes.push('Selected study uses example weather.');
  if(format==='handover'&&revision?.status!=='Approved')notes.push('This revision has no approval for handover.');
  const unavailable=(s:Section)=>s==='upperRoofs'&&!upper.length||s==='elevations'&&!hasCases;
  const disabled=busy||format==='review'&&issue?.version!==v||!write||!revision||view?.version!==v||format==='handover'&&revision.status!=='Approved'||format==='pdf'&&(!sheets.length||sheets.some(unavailable));
  const replaceLayouts=(values:Section[])=>check([...checked.filter(s=>!Object.hasOwn(layouts,s)&&!Object.hasOwn(installation,s)),...values]);
  if(!version)return <div className="review-empty">Save this drawing to create a version for reports and exports. {write&&<button disabled={saving} onClick={save}>Save drawing first</button>}</div>;
  return <section className="export-center">
    <header><div><h2>Reports &amp; exports</h2><small>{listing?.organization}　/　Saved design documents</small></div>
      {dirty&&<span>Local changes excluded　<button disabled={saving||!write} onClick={save}>Save latest changes</button></span>}
      <div><button aria-pressed={tab==='create'} onClick={()=>open('create')}>Create export</button>
        {write&&<button aria-pressed={tab==='import'} onClick={()=>open('import')}>Import JSON</button>}</div></header>
    {error&&<div role="alert">{error}</div>}
    <div className="export-body">
      <div className="export-options">
      {tab==='create'?<>
        <label>Source revision<select value={v} onChange={e=>{
          select(+e.target.value);options({study:undefined});check(checked.filter(s=>!['energy','shade','upperRoofs','elevations'].includes(s)));display(undefined);
        }}>{revs.map(r=><option key={r.version} value={r.version}>v{r.version} · {r.label||r.name} · {r.status}</option>)}</select></label>
        {format!=='review'&&v===version&&design.strings.length>0&&<VoltageInputs key={v} design={design} change={change} dirty={dirty} editable={write&&!saving}/>}
        {format!=='review'&&v!==version&&!!v&&<small>To change voltage inputs, select the latest drawing version.</small>}
        <label>Report type<select value={format} onChange={e=>{
          choose(e.target.value as Format);display(undefined);fail('');
          if(e.target.value==='dxf'&&drawing==='sld')pick('physical');
        }}>{keys(formats).map(f=><option key={f} value={f}>{formats[f]} · {extensions[f].toUpperCase()}</option>)}</select></label>
        <p>{summary(format)}</p>
        {one&&<label>Drawing sheet<select value={drawing} onChange={e=>pick(e.target.value as Section)}>
          {keys(layouts).map(s=><option key={s} value={s}>{layouts[s]}</option>)}
          {format!=='dxf'&&<option value="sld">Single-line diagram</option>}</select></label>}
        {(report||format==='pdf'||format==='xlsx')&&<><label>Saved production study<select value={run?.id??''} onChange={e=>{
          options({study:e.target.value||undefined});if(!e.target.value)check(checked.filter(s=>!['energy','shade'].includes(s)));
        }}><option value="">{runs.length?'No study selected':'No saved study on v'+v}</option>{runs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {run?<small>{run.inputs.source}</small>:<small>Save a study in Analysis to include production and shade results.</small>}</>}
        {format==='pdf'&&<>
          <h3>Export drawing PDF</h3>
          <div className="export-actions">
            <button className="export-submit" disabled={!view} onClick={()=>check(installation)}>Use installation set</button>
            <small>Main roof{upper.length?' + '+upper.length+' roof levels':''}{hasCases?', elevations':''}, cable routing, SLD and materials.</small>
            <button onClick={()=>replaceLayouts(keys(layouts))}>Select all layouts</button>
            <button onClick={()=>replaceLayouts([])}>Clear layouts</button><button onClick={()=>replaceLayouts([layout])}>Current layout only</button></div>
          <div className="export-checks">{keys(sections).map(s=><label key={s}>
            <input type="checkbox" checked={checked.includes(s)} disabled={unavailable(s)||!run&&(s==='energy'||s==='shade')}
              onChange={e=>check(e.target.checked?[...checked,s]:checked.filter(t=>t!==s))}/>{sections[s]}</label>)}</div></>}
        {paper&&<>
          <h3>Page setup</h3>
          <div className="export-pair">
            <label>Paper size<select value={settings.paper} onChange={e=>options({paper:e.target.value as Options['paper']})}>
              <option value="A3">A3 landscape</option><option value="A4">A4 landscape</option></select></label>
            <label>Layout scale<select value={settings.scale} onChange={e=>options({scale:+e.target.value})}>
              <option value={0}>Fit to sheet</option>{[20,25,50,75,100,150,200,250,500,1000].map(n=><option value={n} key={n}>1:{n}</option>)}</select></label>
          </div>
          <div className="export-checks">{(['grid','legend'] as const).map(k=><label key={k}><input type="checkbox" checked={settings[k]} onChange={e=>options({[k]:e.target.checked})}/>{k==='grid'?'Drawing grid':'Legend'}</label>)}</div>
          <div className="export-pair">{(['villa','plot'] as const).map(k=><label key={k}>{k==='villa'?'Villa number':'Plot number'}<input maxLength={100} placeholder="Optional" value={settings[k]} onChange={e=>options({[k]:e.target.value})}/></label>)}</div>
          {report&&<label>Project notes<textarea maxLength={800} value={settings.notes} onChange={e=>options({notes:e.target.value})}/></label>}
          <label>Organization logo<input type="file" accept="image/jpeg,image/png" onChange={e=>readLogo(e.target.files?.[0])}/></label>
          {logoName&&<button onClick={()=>{options({logo:undefined});logo('');}}>Remove logo</button>}
        </>}
        <label>Keep export for<select value={settings.retention} onChange={e=>options({retention:+e.target.value})}>
          {[1,7,30,90].map(n=><option key={n} value={n}>{n} days</option>)}</select></label>
        <p>Uses saved vector geometry. Third-party map tiles and external imagery are excluded.</p>
        <footer><button className="export-submit" disabled={disabled} onClick={queue}>{write?'Generate '+extensions[format].toUpperCase():'Read-only workspace'}</button></footer>
      </>:<>
        <h3>Import as a new draft</h3>
        <p>Check the archive and workspace references before creating a new drawing at the original site. Existing drawings will stay unchanged.</p>
        <label>Design archive<input type="file" accept="application/json,.json" disabled={busy} onChange={e=>readArchive(e.target.files?.[0])}/></label>
        {result&&<><h3>Import preview</h3><p>{result.panels} modules · {result.strings} strings · {result.dimensions} dimensions · {result.regions} site features · {result.attachments} linked files</p>
          {result.problems.map(p=><p key={p} role="alert">{p}</p>)}
          {!result.problems.length&&<p>Checksum and equipment references verified.</p>}
          <label>New drawing name<input value={newName} maxLength={80} onChange={e=>rename(e.target.value)}/></label>
          {result.id?<a href={'/designs/'+result.id+'/layout'}>Open imported drawing ↗</a>:
          <button className="export-submit" disabled={busy||!newName.trim()||!!result.problems.length} onClick={()=>void action(async()=>{
            inspect(await request<ImportResult>(path+'/import',{archive,name:newName.trim(),apply:true}));
          })}>Create imported draft</button>}</>}
      </>}
      </div>
      <div className="export-preview">
        {preview?<><header><strong>{preview.job.name}</strong><button onClick={()=>display(undefined)}>Close preview</button></header>
          {preview.job.name.endsWith('.pdf')?<Suspense fallback={<p>Opening preview…</p>}><PdfPages key={preview.url} url={preview.url}/></Suspense>:<img alt="Generated drawing" src={preview.url}/>}</>:
          view?.version===v&&<><header><strong>Source plan · v{v}</strong><span>{revision?.status}</span></header>
            <article><div><small>{listing?.organization}　/　SOLAR PV</small><h2>{view.name}</h2></div>
              {settings.logo&&paper&&<img src={settings.logo} alt="Selected logo"/>}
              <strong>{view.dc.toFixed(2)} kWp　 /　 {view.modules} {view.modules===1?'module':'modules'}　 /　 {view.strings} {view.strings===1?'string':'strings'}</strong>
            </article>
            {format==='review'?(issue?.version===v?<ReviewPackage info={issue} value={details}
              previous={list.find(j=>j.version===v&&j.manifest.format==='review'&&j.state==='ready')?.manifest.review}
              notes={notes} upper={upper.length} elevations={hasCases} change={updateDetails}
              checks={!dirty&&v===version?validate:undefined} locked={busy||!write}/>:<p>Checking saved revision…</p>):
              <Review key={v} start={start==='Installation set'||start==='Review package'?undefined:start} d={view.drawing} version={v} notes={notes} openChecks={!dirty&&v===version?validate:undefined}/>}</>}
      </div>
      <aside ref={focused}><header><h3>Export history</h3><button onClick={()=>void action(reload)}>Refresh</button></header>
        {!list.length&&<p>No exports yet. Generated files and progress will appear here.</p>}
        {list.map(j=><article key={j.id}>
          <small>{date(j.created)}　/　v{j.version}　/　{j.manifest.status}</small>
          <b>{formats[j.manifest.format]} · {extensions[j.manifest.format].toUpperCase()}</b>
          <span data-state={j.state}>{j.state}{running(j)?' · '+j.progress+'%':j.bytes?' · '+(j.bytes/1024).toFixed(1)+' KB':''}</span>
          {running(j)&&<progress max={100} value={j.progress}/>}
          {j.message&&<p>{j.message}</p>}
          <div className="export-actions">
            {j.state==='ready'&&<>
              {/\.(pdf|png|svg)$/.test(j.name)&&<button disabled={busy} onClick={()=>file(j,true)}>Preview</button>}
              <button disabled={busy} onClick={()=>file(j,false)}>Download</button>
              <button disabled={busy} onClick={()=>download(new Blob([JSON.stringify({job:j.id,source:j.manifest,sha256:j.sha,bytes:j.bytes},null,2)],{type:'application/json'}),j.name+'.manifest.json')}>Manifest</button>
            </>}
            {write&&(['failed','cancelled'].includes(j.state))&&<button disabled={busy} onClick={()=>manage(j,'retry')}>Retry</button>}
            {write&&(running(j)?<button disabled={busy} onClick={()=>manage(j,'cancel')}>Cancel</button>:<button disabled={busy} onClick={()=>manage(j,'delete')}>Delete</button>)}
          </div>
          <details><summary>File details</summary><p>{j.name} · Expires {date(j.expires)}</p>{j.sha&&<p>SHA-256　{j.sha}</p>}</details>
        </article>)}
      </aside>
    </div>
  </section>;
}
