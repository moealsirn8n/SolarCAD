import {pvProfile} from '../../../api/src/projects/equipment-types';
import {casePin} from '../../../api/src/drawings/inverterCase';
import {Loading} from '../workspace/Appearance';
import {CopyProject,Alternatives} from './DesignOptions';
import {useShortlist} from './Shortlist';
import {Portfolio} from './Portfolio';
import {EquipmentCard,useEquipmentView} from './EquipmentCard';
import {useModelSelection} from './EquipmentActions';
import {EquipmentFields,equipmentValues,rating,specifications,specValue} from './EquipmentFields';
import {Thumbnail,Datasheet,useMediaDraft,ModelReference} from './EquipmentMedia';
import {EquipmentUsage,UsageMatrix,exportCatalog} from './EquipmentUsage';
import {currentModels,typeLabel,useEquipmentFilters} from './EquipmentFilters';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import type {ProjectData,SiteData,ClientData} from '../../../api/src/project-fields';
import type {Model,Equipment} from '../../../api/src/catalog';
import {cleanLabel,siteLabel,isLink} from '../names';
import GettingStarted,{StartHint} from '../pilot/GettingStarted';
import {Workspace} from '../workspace/Workspace';
import {SiteFields,PinMap} from './SiteFields';
import {rotateSite} from '../editor/siteRotation';
import {directions,label,methods} from './orientation';
import {useRef} from 'react';
import {active,call,scopedFetch,type Account} from '../session';
import {ElectricalSummary} from './ElectricalSummary';
import {initialDrawing,uid} from '../editor/model';
import './projects.css';

type Row<T>={id:string;version:number;data:T};
export type Project=Row<ProjectData>&{created?:string};
type Site=Row<SiteData>&{project:string};
type Asset={id:string;site:string|null;model:string|null;revision:number|null;name:string;sha:string};
type Library={models:Model[];files:Asset[]};
type Detail={drawings:{name:string;id:string;version:number}[];files:Asset[]};
type Client=Row<ClientData>&{retired:boolean};
export type Design={panelLabel?:string|null;inverterLabel?:string|null;acKw?:number|null;archived:boolean;primaryFor:string|null;id:string;site:string|null;version:number;name:string;updated:string;modules:number;watts:number;inverters:number;strings:number};
export type Index={projects:Project[];sites:Site[];clients:Client[];designs:Design[]};
type Activity={history:{version:number;created:string;status:string;reason:string}[];plans:Asset[]};
type Status=NonNullable<ProjectData['status']>;
type Modal={type:'project'|'client'|'site';client?:Client;site?:Site};
const systems=['ON_GRID','OFF_GRID','HYBRID'];
const applications=['RESIDENTIAL','COMMERCIAL','INDUSTRIAL'];
const statuses:Status[]=['DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED'];
const pretty=(value:string)=>value.replaceAll('_',' ').toLowerCase().replace(/^./,s=>s.toUpperCase());
const status=(p:Project)=>p.data.archived?'ARCHIVED':p.data.status??'DRAFT';
const projectUrl=(p:Project,part='overview')=>'/projects/'+p.id+(part==='overview'?'':'/'+part);
const options=(values:string[])=>values.map(v=><option key={v} value={v}>{v.replaceAll('_',' ')}</option>);
const clientName=(p:Project,clients:Client[])=>clients.find(c=>c.id===p.data.clientId)?.data.name||p.data.client;
const capacity=(d:Design)=>(d.modules*d.watts/1000).toLocaleString(undefined,{maximumFractionDigits:3})+' kWp';
type Submit=(e:FormEvent<HTMLFormElement>,work:(data:FormData)=>Promise<void>)=>void;
const path=location.pathname.split('/'),section=path[1],id=path[2];
const key=(m:Model)=>m.id+'/'+m.version;
const title=(m:Model)=>m.data.manufacturer+' '+m.data.model+' · R'+m.version;
const text=(f:FormData,name:string)=>String(f.get(name)??'').trim();
const optional=(f:FormData,name:string)=>text(f,name)===''?null:Number(text(f,name));
const match=(q:string,...parts:string[])=>parts.join(' ').toLowerCase().includes(q.trim().toLowerCase());
export function normalize(index:Index){
  for(const p of index.projects)p.data.client=cleanLabel(p.data.client,'');
  for(const site of index.sites){
    const project=index.projects.find(p=>p.id===site.project)?.data.name??'Installation';
    if(isLink(site.data.name)&&!site.data.mapUrl)site.data.mapUrl=site.data.name;
    site.data.name=siteLabel(site.data.name,project);
  }
  for(const d of index.designs)d.name=cleanLabel(d.name,index.sites.find(s=>s.id===d.site)?.data.name??'Drawing '+d.id.slice(0,8));
  return index;
}
async function put(url:string,data:unknown){
  const r=await scopedFetch('/api/v1/'+url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok)throw Error((await r.json()).error?.message??'Save failed');
}
function field(name:string,label:string,value:string|number|null='',required=false,min?:number,max?:number){
  return <label key={name}>{label}<input name={name} defaultValue={value??''} required={required}
    type={min===undefined?'text':'number'} step={min===undefined?undefined:'any'} min={min} max={max} maxLength={100}/></label>;
}
function Assets({files,parent,write,submit}:{files:Asset[];parent:object;write:boolean;submit:Submit}){
  const plan='site' in parent;
  const [error,setError]=useState('');
  async function download(file:Asset){
    try{
      const {url}=await call('files/'+file.id+'/link');
      location.assign(url);
    }catch(e){setError((e as Error).message);}
  }
  return <section className="card"><h2>{plan?'Site plans':'Datasheets'}</h2>
    {files.map(file=><div key={file.id} className="team-row"><button onClick={()=>download(file)}>↓ {file.name}</button>
      <small>SHA-256 {file.sha}</small>
      {write&&<div className="actions">{(['rename','delete'] as const).map(action=><button key={action} onClick={()=>{
        const name=action==='rename'?prompt('File name',file.name):undefined;
        if(action==='rename'?!name:!confirm('Delete '+file.name+' permanently?'))return;
        put('files/'+file.id+'/manage',{action,name}).then(()=>location.reload()).catch(e=>setError(e.message));
      }}>{action==='rename'?'Rename file':'Delete file'}</button>)}</div>}</div>)}
    {error&&<p role="alert">{error}</p>}
    {write&&<form onSubmit={e=>submit(e,async f=>{
      const file=f.get('file') as File;
      if(file.size>720000)throw Error('Choose a file up to 720 KB');
      const bytes=new Uint8Array(await file.arrayBuffer());
      let raw='';
      for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
      await put('files/'+uid(),{name:file.name,parent,content:btoa(raw)});
      location.reload();
    })}>
      <label>PDF, PNG or JPEG · up to 720 KB<input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg"/></label>
      <button>Upload {plan?'plan':'datasheet'}</button>
    </form>}
  </section>;
}
const mapProvider={
  name:'OpenStreetMap',
  url:(lat:number,lon:number)=>'https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lon+'#map=18/'+lat+'/'+lon
};
function Address({data:d}:{data:SiteData}){
  return <><p>{d.address}</p>{d.latitude!==null&&d.longitude!==null?
    <p>WGS84 · {d.latitude}, {d.longitude} · {d.source}<br/>
      <a target="_blank" rel="noreferrer" href={mapProvider.url(d.latitude,d.longitude)}>View on {mapProvider.name} ↗</a> · © OpenStreetMap contributors</p>:
    <p>No coordinates recorded</p>}
      <p>{[d.elevation!==null?d.elevation+' m':'',d.timezone].filter(Boolean).join(' · ')}</p>
      {d.orientation&&<p>Building bearing {label(d.orientation.bearing)} · Front {label(d.orientation.bearing+directions[d.orientation.front])} · {methods[d.orientation.method]}</p>}</>;
}
function pin(m:Model){return {id:m.id,version:m.version,label:m.data.manufacturer+' '+m.data.model};}
function NewDrawing({site,models,submit}:{site:Site;models:Model[];submit:Submit}){
  const available=currentModels(models).filter(m=>!m.retired);
  const [choice,setChoice]=useState<Record<string,string>>({});
  const missing=['module','inverter'].filter(kind=>!available.some(m=>m.data.kind===kind));
  if(missing.length)return <section className="card"><h2>New drawing</h2><p>Add or restore {missing.length===2?'a PV module and an inverter':missing[0]==='module'?'a PV module':'an inverter'} before creating a drawing.</p><a href="/catalog">Open equipment library</a></section>;
  return <form className="card" onSubmit={e=>submit(e,async f=>{
    const mod=models.find(m=>key(m)===f.get('module'))!,inv=models.find(m=>key(m)===f.get('inverter'))!;
    const a=mod.data,b=inv.data;
    if(a.kind!=='module'||b.kind!=='inverter')return;
    const footprint={widthMm:a.widthMm,heightMm:a.heightMm};
    if(f.has('sample')&&(a.widthMm!==1000||a.heightMm!==2000))throw Error('The example layout requires 1000 × 2000 mm modules. Clear the example checkbox to start blank.');
    const blank=initialDrawing(!f.has('sample'));
    const drawing=site.data.orientation&&f.has('useOrientation')?rotateSite(blank,site.data.orientation.bearing):blank;
    drawing.footprint=footprint;
    drawing.panels=drawing.panels.map(p=>({...p,footprint}));
    if(b.trackers===1&&drawing.strings.length>1){
      const parallel=(b.mpptInputs?.[0]??1)>1;
      drawing.strings[1]={...drawing.strings[1],mppt:1,...(parallel?{port:2}:{inverter:null})};
    }
    const url=uid();
    const {watts,voc,vmp,imp,isc,systemV,vocCoeff,vmpCoeff}=a;
    const {acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw}=b;
    await put('drawings/'+url,{version:0,drawing:{...drawing,name:text(f,'name'),site:site.id,
      equipment:{...pvProfile(b),technology:a.technology,module:pin(mod),inverter:pin(inv),cabinet:casePin(b),trackers:b.trackers,mpptImp:b.mpptImp,mpptIsc:b.mpptIsc,mpptInputs:b.mpptInputs},
      ratings:{watts,voc,vmp,imp,isc,systemV,vocCoeff,vmpCoeff,acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw}}});
    location.assign('/designs/'+url+'/layout');
  })}>
    <h2>New drawing</h2>{field('name','Drawing name',site.data.name.slice(0,80),true)}
    {site.data.orientation&&<label className="inline"><input key={site.id} type="checkbox" name="useOrientation" defaultChecked/> Use site bearing {label(site.data.orientation.bearing)}</label>}
    {(['module','inverter'] as const).map(kind=><label key={kind}>{kind==='module'?'PV module':'Inverter'}
      <select name={kind} required onChange={e=>setChoice({...choice,[kind]:e.target.value})}>{[...new Set(available.filter(m=>m.data.kind===kind).map(m=>m.data.manufacturer))].map(maker=><optgroup label={maker} key={maker}>{available.filter(m=>m.data.kind===kind&&m.data.manufacturer===maker).map(m=><option key={key(m)} value={key(m)}>{title(m)}{m.data.kind==='inverter'&&m.data.hybrid!=null?' · '+typeLabel('inverter',m.data.hybrid):''} · {m.published?'Shared':m.global?'Example':'Private'}</option>)}</optgroup>)}</select></label>)}
    <div className="drawing-refs eq-choices">{(['module','inverter'] as const).map(kind=>{
      const item=available.find(m=>key(m)===choice[kind])??available.find(m=>m.data.kind===kind)!;
      return <ModelReference key={kind} kind={kind} pin={pin(item)} media={item.media}/>;
    })}</div>
    <p>Pins module dimensions and electrical ratings to these revisions.</p>
    <label className="inline"><input name="sample" type="checkbox"/> Start with the example layout (1 × 2 m modules)</label>
    <button className="primary">Open designer</button>
  </form>;
}

function Catalog({library,submit,write,search,q,user}:{user:Account;q:string;library:Library;submit:Submit;write:boolean;search:ReactNode}){
  const {models,files}=library;
  const query=new URLSearchParams(location.search);
  useEffect(()=>{
    const old=['a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002'].indexOf(id);
    if(old>=0){
      const target=models.find(m=>m.global&&m.data.kind===(old?'inverter':'module'));
      if(target)location.replace('/catalog/'+target.id+location.search);
    }
  },[models]);
  const filterEquipment=useEquipmentFilters();
  const view=useEquipmentView('workspace');
  const selection=useModelSelection();
  const draft=useMediaDraft();
  const [differences,onlyChanges]=useState(false);
  const current=currentModels(models);
  const shortlist=useShortlist(current,user);
  const {controls,visible,deleted}=filterEquipment(current);
  const versions=models.filter(m=>m.id===id).sort((a,b)=>b.version-a.version);
  const model=versions.find(m=>String(m.version)===query.get('revision'))??versions[0];
  const [compare,setCompare]=useState(versions.find(m=>m!==model)?.version);
  const other=versions.find(m=>m.version===compare);
  const [kind,setKind]=useState<Equipment['kind']>(model?.data.kind??'module');
  if(id&&!model)return <p>Equipment unavailable</p>;
  const data=model?.data;
  const fields=specifications(kind);
  if(kind==='inverter')fields.push({key:'hybrid',label:'Inverter type'},{key:'mpptInputs',label:'String inputs per MPPT'});
  const shown=visible.filter(m=>(deleted||shortlist.favorites.include(m.id))&&match(q,m.data.manufacturer,m.data.model,m.data.kind,typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid)));
  const availability=(m:Model)=>write&&!m.platformRetired?<form onSubmit={e=>submit(e,async()=>{
    if(!m.retired&&!confirm('Remove '+title(m)+' from new drawings in this organization? Saved revisions will remain available.'))return;
    await put('catalog/'+m.id+'/availability',{version:m.version,retired:!m.retired});location.assign('/catalog');
  })}><button className={m.retired?'':'danger'}>{m.retired?'Restore model':'Delete model'}</button></form>:m.platformRetired?<small>Removed by platform admin</small>:null;
  const form=<form onSubmit={e=>submit(e,async f=>{
    const url='catalog/'+(model?.id??uid());
    if(draft.blocked)return;
    await put(url,{version:model?.version??0,data:equipmentValues(f,kind),media:draft.changes});
    location.assign('/'+url);
  })}>
    <h2>{model?'Publish revision':'New private model'}</h2>
    <EquipmentFields records={current} model={model} kind={kind} change={setKind} files={draft} publishNew={(id,body)=>put('catalog/'+id,body)}/>
    <button className="primary" disabled={draft.blocked}>{model?'Publish revision '+(model.version+1):'Publish model'}</button>
  </form>;
  return <div className="project-grid"><section className="card">
    {model&&data?<><div className="eq-detail"><Thumbnail file={model.media?.thumbnail} kind={kind}/><div><p className="kicker">{model.published?'Shared':model.global?'Global example':'Private'} · {typeLabel(kind,data.kind==='inverter'&&data.hybrid)}</p><h2>{title(model)}</h2><p>{data.source}</p><Datasheet file={model.media?.datasheet}/></div></div>
      {versions.length>1&&<div className="pair">
        <label>Revision<select aria-label="Revision" value={model.version} onChange={e=>location.assign('?revision='+e.target.value)}>
          {versions.map(m=><option key={m.version}>{m.version}</option>)}</select></label>
        <label>Compare with<select value={compare} onChange={e=>setCompare(Number(e.target.value))}>
          {versions.filter(m=>m!==model).map(m=><option key={m.version}>{m.version}</option>)}</select></label>
      </div>}
      {other&&<label className="inline"><input type="checkbox" checked={differences} onChange={e=>onlyChanges(e.target.checked)}/> Only show differences</label>}
      <table><thead><tr><th>Specification</th><th>R{model.version}</th>{other&&<th>R{compare}</th>}</tr></thead>
        <tbody>{fields.map(({key:k,label})=>{
          const old=specValue(other?.data,k),v=specValue(data,k);
          if(other&&differences&&old===v)return null;
          return <tr key={k} className={other&&old!==v?'changed':''}><td>{label}</td><td>{v??'—'}{data.sourcePages?.[k]&&<small> · p. {data.sourcePages[k]}</small>}</td>{other&&<td>{old??'—'}</td>}</tr>;
        })}</tbody></table>
      {versions.length>1&&<details><summary>Revision files</summary>{versions.map(m=><div className="eq-name" key={m.version}><Thumbnail kind={kind} file={m.media?.thumbnail}/><a href={'?revision='+m.version}>{title(m)}</a><Datasheet file={m.media?.datasheet}/>{!m.media?.thumbnail&&!m.media?.datasheet&&<small>No files</small>}</div>)}</details>}
      <EquipmentUsage id={id}/>
      {kind==='inverter'&&<p>{data.kind==='inverter'&&data.dcInputs?data.dcInputs+' DC inputs · '+data.dcTotalA+' A total':data.kind==='inverter'&&Array.from({length:data.trackers},(_,i)=>'MPPT '+(i+1)+(data.mpptInputs?' / Port 1'+(data.mpptInputs[i]>1?'–'+data.mpptInputs[i]:''):' / Inputs not verified')).join(' · ')}</p>}
    </>:<><div className="bar"><h2>{deleted?'Deleted equipment':'Equipment catalog'}</h2>{view.switcher}</div>{search}{controls}
      <div className="bar"><small role="status">{shown.length} {shown.length===1?'model':'models'}</small><div className="actions">
        {!deleted&&shortlist.favorites.button}<UsageMatrix/><button type="button" disabled={!shown.length} onClick={()=>exportCatalog(shown)}>Export CSV</button></div></div>
      {write&&selection.bar(shown,deleted,active(user).manage,current)}
      {!deleted&&shortlist.comparison}
      {!shown.length&&<p>No matching models.</p>}
      {view.cards?<div className="eq-gallery">{shown.map(m=><EquipmentCard key={m.id} model={m}
        scope={m.published?'Shared':m.global?'Global example':'Private'}>{write&&selection.checkbox(m)}{shortlist.actions(m)}{availability(m)}</EquipmentCard>)}</div>:
        shown.map((m,i)=><div key={m.id}>
        {(i===0||shown[i-1].data.manufacturer!==m.data.manufacturer||shown[i-1].data.kind!==m.data.kind)&&<h3 className="catalog-group">{m.data.manufacturer} · {typeLabel(m.data.kind)}</h3>}
        <div className="catalog-row"><Thumbnail file={m.media?.thumbnail} kind={m.data.kind}/><a className="record-link" href={'/catalog/'+m.id}><b>{title(m)}</b>
        <span>{m.data.kind==='inverter'?typeLabel('inverter',m.data.hybrid)+' · ':''}{rating(m.data)} · {m.published?'Shared':m.global?'Global example':'Private'}</span></a><Datasheet file={m.media?.datasheet}/>{write&&selection.checkbox(m)}{shortlist.actions(m)}{availability(m)}</div></div>)}</>}
    </section>
    <div className="stack">{model&&!model.global&&<Assets files={files.filter(f=>f.model===id&&f.revision===model.version)}
      parent={{kind:'sheet',model:id,revision:model.version}} write={write} submit={submit}/>}
    {write&&model&&model===versions[0]&&<section className="card">{model.global&&<p>Changes here affect your organization only. Platform administrators manage shared revisions.</p>}{availability(model)}{selection.bar([model],!!model.retired,active(user).manage,current,true)}</section>}
    {write&&(!model||!model.retired&&!model.global&&model===versions[0])&&<section className="card">{form}</section>}</div>
  </div>;
}


function clientData(f:FormData):ClientData{
  return {name:text(f,'clientName'),contact:text(f,'contact'),phone:text(f,'phone'),email:text(f,'email'),address:text(f,'clientAddress')};
}
function siteData(f:FormData):SiteData{
  const orientation=text(f,'orientation');
  return {name:text(f,'siteName')||text(f,'name'),address:text(f,'address'),area:text(f,'area'),mapUrl:text(f,'mapUrl'),
    orientation:orientation?JSON.parse(orientation):undefined,
    latitude:optional(f,'latitude'),longitude:optional(f,'longitude'),elevation:optional(f,'elevation'),timezone:text(f,'timezone'),source:text(f,'source')};
}
function ClientFields({record}:{record?:Client}){
  const d=record?.data;
  return <>{field('clientName','Client name',d?.name,true)}
    <div className="pair">{field('phone','Client phone',d?.phone)}
      <label>Client email<input type="email" name="email" defaultValue={d?.email}/></label></div>
    {field('contact','Contact person',d?.contact)}{field('clientAddress','Client address',d?.address)}</>;
}
function Drawer({modal,project,clients,close,error,busy,submit}:{modal:Modal;project?:Project;clients:Client[];close:()=>void;error:string;busy:boolean;submit:Submit}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();return ()=>el.close();
  },[]);
  const d=project?.data,creating=modal.type==='project'&&!project;
  const [manual,setManual]=useState(!!d);
  const [method,setMethod]=useState(d&&!d.clientId?'legacy':clients.length?'existing':'new');
  const heading=modal.type==='client'?modal.client?'Edit client':'Create client':
    modal.type==='site'?modal.site?'Edit site':'Add site':creating?'Create project':'Edit project details';
  const save=async(f:FormData)=>{
    if(modal.type==='client'){
      await put('clients/'+(modal.client?.id??uid()),{version:modal.client?.version??0,data:clientData(f)});
      location.reload();return;
    }
    if(modal.type==='site'){
      const site=modal.site?.id??uid();
      const data=siteData(f);
      if(isLink(data.name)){data.mapUrl=data.mapUrl||data.name;data.name=siteLabel(data.name,project!.data.name);}
      await put('locations/'+site,{project:project!.id,version:modal.site?.version??0,data});
      location.assign(section==='locations'?'/locations/'+site:projectUrl(project!,'sites'));return;
    }
    const pid=project?.id??uid();
    const data={...d,name:text(f,'name'),brief:text(f,'brief'),startDate:text(f,'startDate'),targetDate:text(f,'targetDate'),
      reference:manual?text(f,'reference'):'PV-'+pid.slice(0,8).toUpperCase(),client:method==='legacy'?text(f,'legacy'):'',
      clientId:method==='existing'?text(f,'clientId'):undefined,application:text(f,'application'),system:text(f,'system'),archived:d?.archived??false};
    const site=siteData(f);
    if(isLink(site.name)){
      site.mapUrl=site.mapUrl||site.name;
      site.name=siteLabel(site.name,data.name);
    }
    await put('projects/'+pid,{data,version:project?.version??0,newClient:method==='new'?clientData(f):undefined,
      initialSite:creating&&(site.address||site.latitude!==null||site.longitude!==null||text(f,'siteName')||site.area||site.mapUrl||site.orientation)?site:undefined});
    location.assign('/projects/'+pid);
  };
  return <dialog className="drawer" ref={dialog} aria-label={heading} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><div><h2>{heading}</h2>
      {creating&&<p>Start with basic details. Engineering and equipment can be added later.</p>}
      {modal.type==='site'&&<p>Enter the address and optionally select a map pin.</p>}</div>
      <button type="button" aria-label="Close form" disabled={busy} onClick={close}>×</button></header>
    <form onSubmit={e=>submit(e,save)}><fieldset disabled={busy}>
      {modal.type==='site'?<SiteFields site={modal.site?.data}/>:modal.type==='client'?
        <section><h3>Client details</h3><ClientFields record={modal.client}/></section>:<>
        <section><h3>Project identity</h3>
          {creating&&<label>Reference method<select value={manual?'manual':'auto'} onChange={e=>setManual(e.target.value==='manual')}>
            <option value="auto">Automatically generate reference</option><option value="manual">Enter custom reference</option></select></label>}
          {manual?<label>Project reference<input name="reference" required maxLength={40} defaultValue={d?.reference}/></label>:<p>A unique project code will be assigned when saved.</p>}
          {field('name','Project name',d?.name,true)}
        </section>
        <section><h3>Client</h3><label>Client method<select value={method} onChange={e=>setMethod(e.target.value)}>
          {d&&!d.clientId&&<option value="legacy">Keep existing label</option>}
          <option value="existing" disabled={!clients.length}>Select existing client</option>
          <option value="new">Create new client</option></select></label>
          {method==='new'?<ClientFields/>:method==='legacy'?field('legacy','Client',d?.client):
            <label>Client<select name="clientId" required defaultValue={d?.clientId??''}><option value="">Choose client</option>
              {clients.map(c=><option key={c.id} value={c.id}>{c.data.name} {c.data.email}</option>)}</select></label>}
        </section>
        <section><h3>System configuration</h3><div className="pair">
          <label>Application<select name="application" defaultValue={d?.application}>{options(applications)}</select></label>
          <label>System type<select name="system" defaultValue={d?.system}>{options(d&&!systems.includes(d.system)?[d.system,...systems]:systems)}</select></label>
        </div></section>
        {creating&&<SiteFields initial/>}
        <section><details open={!creating}><summary>Optional dates and notes</summary>
          <label>Description<textarea name="brief" maxLength={1500} defaultValue={d?.brief}/></label>
          <div className="pair"><label>Start date<input type="date" name="startDate" defaultValue={d?.startDate}/></label>
            <label>Target date<input type="date" name="targetDate" defaultValue={d?.targetDate}/></label></div>
        </details></section>
      </>}
      <footer>{error&&<p role="alert">{error}</p>}
        <button className="solid">{modal.type==='project'?(creating?'Create project':'Save details'):modal.type==='site'?(modal.site?'Save site':'Add site'):'Save client'}</button>
        {creating&&<small>Equipment and drawings can be added after saving.</small>}</footer>
    </fieldset></form>
  </dialog>;
}
function Badge({value}:{value:string}){return <span className={'badge '+value}>{pretty(value)}</span>;}
type Common={index:Index;write:boolean;open:(modal:Modal)=>void};
function Clients({index,write,open}:Common){
  const [q,setQ]=useState(''),[deleted,setDeleted]=useState(false),[limit,setLimit]=useState(25),[failure,setFailure]=useState('');
  const contacts=index.clients.filter(c=>!!c.retired===deleted&&match(q,c.data.name,c.data.email,c.data.phone,c.data.contact));
  return <section className="card"><div className="bar"><h2>Clients</h2>
    {write&&<button className="solid" onClick={()=>open({type:'client'})}>+ New client</button>}</div>
    <div className="filters"><input aria-label="Search" value={q} onChange={e=>{setLimit(25);setQ(e.target.value);}} placeholder="Search by name, email or phone"/>
      <label className="inline"><input type="checkbox" checked={deleted} onChange={e=>{setDeleted(e.target.checked);setLimit(25);}}/> Show deleted clients</label>
      {(q||deleted)&&<button onClick={()=>{setDeleted(false);setQ('');}}>Clear filters</button>}</div>
    {failure&&<p role="alert">{failure}</p>}
    <small role="status">{contacts.length} clients</small>
    <div className="scroll"><table><thead><tr>{['Client','Email','Phone','Projects',''].map(col=><th key={col}>{col}</th>)}</tr></thead>
      <tbody>{contacts.slice(0,limit).map(c=><tr key={c.id}><td><b>{c.data.name}</b><small>{c.data.contact}</small></td>
        <td>{c.data.email||'—'}</td><td>{c.data.phone||'—'}</td><td>{index.projects.filter(p=>p.data.clientId===c.id).length}</td>
        <td>{write&&<div className="actions">{!c.retired&&<button onClick={()=>open({type:'client',client:c})}>Edit client</button>}
          <button className="danger" onClick={()=>{if(c.retired||confirm('Remove this client from new projects? Existing projects retain their client.'))
            put('clients/'+c.id+'/availability',{retired:!c.retired,version:c.version}).then(()=>location.reload()).catch(e=>setFailure(e.message));}}>{c.retired?'Restore client':'Delete client'}</button></div>}</td></tr>)}</tbody>
    </table></div>
    {contacts.length>limit&&<button onClick={()=>setLimit(limit+25)}>Load more</button>}
  </section>;
}
function DesignLinks({rows}:{rows:Design[]}){
  const [include,setInclude]=useState(false);
  return <section className="card"><h2>Drawings</h2>
    {rows.some(d=>d.archived)&&<label className="inline"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include archived</label>}
    {!rows.length&&<p>No drawings yet.</p>}
    {rows.filter(d=>include||!d.archived).map(d=><a className="record-link" href={'/designs/'+d.id+'/layout'} key={d.id}><b>{d.name}</b>
      <span>{d.primaryFor?'Project design · ':d.archived?'Archived · ':''}Version {d.version} · {capacity(d)} · {new Date(d.updated).toLocaleDateString()} · Open designer ↗</span></a>)}
  </section>;
}
function SitesMap({sites,index}:{sites:Site[];index:Index}){
  const pins=sites.flatMap(s=>s.data.latitude!==null&&s.data.longitude!==null?[{lat:s.data.latitude,lon:s.data.longitude,label:s.data.name,url:'/locations/'+s.id}]:[]);
  return sites.length?<section className="card site-directory"><div className="bar"><h2>Project locations</h2><small>{pins.length} mapped · {sites.length} total</small></div>
    {!!pins.length&&<PinMap key={pins.map(p=>p.url).join()} points={pins}/>}
    <div className="tiles">{sites.map(s=>{
      const p=index.projects.find(p=>p.id===s.project)!;
      const n=pins.findIndex(pin=>pin.url==='/locations/'+s.id);
      const designs=index.designs.filter(d=>d.site===s.id&&!d.archived);
      const lead=designs.find(d=>d.primaryFor)??designs[0];
      return <article key={s.id}><div className="bar"><small>{n<0?'Unmapped':'Pin '+(n+1)} · {p.data.reference}</small>
        <Badge value={status(p)}/></div><h3><a href={projectUrl(p)}>{p.data.name}</a></h3>
        <p>{s.data.name} {s.data.address&&' · '+s.data.address}</p>
        <p>{designs.length} drawings {lead&&' · '+capacity(lead)}</p>
        <div className="actions"><a className="outline" href={'/locations/'+s.id}>Open site</a>
          <a href={lead?'/designs/'+lead.id+'/layout':projectUrl(p,'visual-designer')}>Visual Designer →</a></div></article>;
    })}</div></section>:null;
}
function Browse({index}:{index:Index}){
  const [q,setQ]=useState('');
  const [catalog,setCatalog]=useState<Model[]>();
  useEffect(()=>{if(section==='search')call<Library>('catalog').then(r=>setCatalog(currentModels(r.models).filter(m=>!m.retired))).catch(()=>setCatalog([]));},[]);
  const sites=index.sites.filter(s=>match(q,s.data.name,s.data.address,s.data.area??'',index.projects.find(p=>p.id===s.project)?.data.name??''));
  return <div className="stack"><section className="card">
    <input type="search" autoFocus={section==='search'} aria-label="Search workspace" placeholder={section==='search'?'Search projects, sites, clients, drawings and equipment':'Search sites and addresses'} value={q} onChange={e=>setQ(e.target.value)}/>
    {section==='search'&&<>{index.projects.filter(p=>match(q,p.data.name,p.data.reference,clientName(p,index.clients))).map(p=>
      <a className="record-link" key={p.id} href={projectUrl(p)}><b>{p.data.name}</b><span>Project · {p.data.reference} · {clientName(p,index.clients)}</span></a>)}
      {index.clients.filter(c=>match(q,c.data.name,c.data.contact,c.data.email)).map(c=><a className="record-link" key={c.id} href="/clients"><b>{c.data.name}</b><span>Client · {c.data.email}</span></a>)}</>}
    {section==='search'&&sites.map(s=><a className="record-link" key={s.id} href={'/locations/'+s.id}><b>{s.data.name}</b>
      <span>{index.projects.find(p=>p.id===s.project)?.data.name} · {s.data.address||'No address recorded'}</span></a>)}
    {section==='search'&&q.trim()&&catalog?.filter(m=>match(q,m.data.manufacturer,m.data.model,typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid))).map(m=>
      <a key={m.id} className="record-link" href={'/catalog/'+m.id}><b>{title(m)}</b><span>Equipment · {typeLabel(m.data.kind,m.data.kind==='inverter'&&m.data.hybrid)} · {rating(m.data)}</span></a>)}
    {!sites.length&&section==='locations'&&<p>No locations found. <a href="/projects">Open projects</a></p>}
  </section>
    {section==='search'?<DesignLinks rows={index.designs.filter(d=>match(q,d.name))}/>:<SitesMap index={index} sites={sites}/>}</div>;
}
function Dashboard({index,user,open,write}:Common&{user:Account}){
  return <div className="stack">
    {!index.projects.some(p=>!p.data.archived)&&<StartHint user={user}/>}
    <Portfolio user={user} dashboard index={index} create={write?()=>open({type:'project'}):undefined}/>
    <Workspace user={user}/>
    <SitesMap index={index} sites={index.sites}/>
  </div>;
}
const groups=[
  ['Project',['Overview']],['Engineering',['Engineering','Visual Designer','Design alternatives']],
  ['Documents',['Project Library']],['Management',['Sites','Team','History']]
] as const;
const slug=(name:string)=>name.toLowerCase().replaceAll(' ','-');
function ProjectTeam({project,user,submit}:{project:Project;user:Account;submit:Submit}){
  const [roster,setRoster]=useState<{id:string;name:string}[]>([]);
  const [error,setError]=useState('');
  const permission=active(user);
  const assigned=project.data.assigned??[];
  useEffect(()=>{
    if(permission.manage)call<typeof roster>('project-roster').then(setRoster).catch(()=>setError('Member list unavailable.'));
  },[permission.manage]);
  const available=roster.filter(m=>!assigned.some(a=>a.id===m.id));
  async function save(list:typeof assigned){
    await put('projects/'+project.id,{data:{...project.data,assigned:list},version:project.version});
    location.reload();
  }
  const manage=permission.manage&&permission.write&&!project.data.archived;
  return <section className="card"><h2>Assigned team</h2>
    <p>Project roles describe responsibilities. Workspace permissions control access.</p>
    {error&&<p role="alert">{error}</p>}
    {!assigned.length&&<p>No assignments yet.</p>}
    {assigned.map((a,i)=><div className="bar" key={a.id}>
      <span>{a.id===user.id?user.name:roster.find(m=>m.id===a.id)?.name??'Member '+(i+1)} · {a.role}</span>
      {manage&&<form onSubmit={e=>submit(e,()=>save(assigned.filter(row=>row.id!==a.id)))}><button>Remove assignment</button></form>}
    </div>)}
    {manage&&available.length>0&&<form onSubmit={e=>submit(e,f=>save([...assigned,{id:text(f,'member'),role:text(f,'role')}]))}>
      <div className="pair"><label>Member<select name="member">{available.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        {field('role','Project role','Designer',true)}</div><button className="solid">Assign member</button>
    </form>}
    <p><a href="/team">Workspace members →</a></p>
  </section>;
}
function ProjectView({index,write,open,p,site,library,detail,submit,run,user}:Common&{
  p:Project;site?:Site;library?:Library;detail?:Detail;submit:Submit;run:(fn:()=>Promise<void>)=>void;user:Account;
}){
  const part=site?'sites':path[3]||'overview';
  const sites=index.sites.filter(s=>s.project===p.id);
  const rows=index.designs.filter(d=>sites.some(s=>s.id===d.site)).sort((a,b)=>Number(a.archived)-Number(b.archived)||Number(!!b.primaryFor)-Number(!!a.primaryFor));
  const [activity,setActivity]=useState<Activity>();
  const [message,setMessage]=useState('');
  const [chosen,setChosen]=useState(sites[0]?.id);
  const current=site??sites.find(s=>s.id===chosen);
  const data=p.data,state=status(p);
  const mutable=write&&['DRAFT','ACTIVE','ON_HOLD'].includes(state);
  const to=(label:string)=>projectUrl(p,slug(label));
  const sections=groups.flatMap(([,links])=>[...links]);
  const title=sections.find(label=>slug(label)===part);
  useEffect(()=>{
    call<Activity>('projects/'+p.id+'/activity').then(setActivity).catch(()=>setMessage('Could not load project activity.'));
  },[p.id]);
  function change(next:Status,archived=false){
    const required=!archived&&!data.archived&&(next==='ON_HOLD'||next==='CANCELLED'||state==='ON_HOLD'&&next==='ACTIVE');
    const reason=required?prompt('Reason')?.trim():'';
    if(required&&!reason)return;
    run(async()=>{
      await put('projects/'+p.id,{version:p.version,data:{...data,status:next,archived},reason});
      location.assign(archived?'/projects':projectUrl(p));
    });
  }
  const designForm=current&&mutable&&library?<div>
    {!site&&<label>Installation site<select value={chosen} onChange={e=>setChosen(e.target.value)}>
      {sites.map(s=><option key={s.id} value={s.id}>{s.data.name}</option>)}</select></label>}
    <NewDrawing key={current.id} site={current} models={library.models} submit={submit}/></div>:null;
  const technical=<section className="card"><div className="bar"><h2>Engineering details</h2><a href={to('Visual Designer')}>Open Designer →</a></div>
    {rows.length?<><p>{rows[0].archived?'Archived':rows[0].primaryFor?'Project design':'Latest drawing'} · {rows[0].name} · v{rows[0].version}</p><div className="metrics">
      {['DC capacity','Modules','Inverters','Strings'].map((label,i)=><div key={label}><small>{label}</small>
        <strong>{[capacity(rows[0]),rows[0].modules,rows[0].inverters,rows[0].strings][i]}</strong></div>)}</div>
      <div className="design-summary"><span>{rows[0].panelLabel||'Manual module'} · {rows[0].inverterLabel||'Manual inverter'}</span>
        <a className="outline" href={'/designs/'+rows[0].id+'/layout'}>Open drawing v{rows[0].version} →</a></div></>:
      <p>{sites.length?'Open the designer to start a drawing.':'Add an installation site before starting a drawing.'}</p>}</section>;
  return <>
    <div className="actions project-path"><a href="/projects">← All projects</a><a href="/dashboard">← Dashboard</a></div>
    <header className="project-banner"><div><small>Project / {data.reference}</small><h2>{data.name}</h2>
      <div>{clientName(p,index.clients)||'Client not recorded'} · {pretty(data.application??'Unspecified')} · {pretty(data.system)}</div></div>
      <Badge value={state}/></header>
    <div className="actions trail">
      {index.projects.length>1&&<select aria-label="Switch project" value={p.id} onChange={ev=>location.assign('/projects/'+ev.target.value+'/'+part)}>
        {index.projects.map(other=><option key={other.id} value={other.id}>{other.data.reference} · {other.data.name}</option>)}</select>}
      <span className="project-crumb"><a href={projectUrl(p)}>{data.name}</a>　/　{title}{site&&<>　/　{site.data.name}</>}</span>
      <a href={'/reports?project='+p.id}>Generate project reports</a>
      <button onClick={()=>navigator.clipboard.writeText(location.href).then(()=>setMessage('Project link copied'),()=>setMessage('Copy the address from your browser.'))}>Copy project link</button>
      {message&&<span role="status">{message}</span>}</div>
    <div className="project-body">
      <nav className="local-nav" aria-label="Project sections"><b>Project workspace</b>
        <select aria-label="Project section" value={part} onChange={e=>location.assign(projectUrl(p,e.target.value))}>
          {sections.map(n=><option key={n} value={slug(n)}>{n}</option>)}</select>
        {groups.map(([label,links])=><div key={label}><small>{label}</small>
          {links.map(n=><a aria-current={n===title?'page':undefined} key={n} href={to(n)}>{n}</a>)}</div>)}
      </nav>
      <div className="stack">
      {part==='overview'?<>
        <section className="card"><small className="eyeline">Project workspace</small><h2>Quick actions</h2>
          <div className="shortcuts">{[['Visual Designer','Open Designer'],['Engineering','Engineering details'],['Sites','Manage sites'],['Project Library','Project library']].map(([route,label],i)=>
            <a key={route} href={to(route)}><span>0{i+1}</span>{label} →</a>)}</div></section>
        {write&&!data.archived&&<CopyProject projects={index.projects} plans={activity?.plans} project={p} sites={sites} rows={rows} put={put} run={run}/>}
        {technical}
        <section className="card"><div className="bar"><h2>Project details</h2>{mutable&&<button onClick={()=>open({type:'project'})}>Edit project details</button>}</div>
          <p>{data.brief||'No description'}</p><p>Start · {data.startDate||'Not set'}　 Target · {data.targetDate||'Not set'}</p>
          <p><a href={to('Sites')}>{sites.length} locations</a> · <a href={to('Visual Designer')}>{rows.length} drawings</a></p>
          {write&&<div className="actions">
            {state==='DRAFT'&&<button className="solid" onClick={()=>change('ACTIVE')}>Start project</button>}
            {state==='ACTIVE'&&<><button onClick={()=>change('ON_HOLD')}>Put on hold</button>
              <button onClick={()=>confirm('Close this project?')&&change('COMPLETED')}>Close project</button></>}
            {state==='ON_HOLD'&&<button onClick={()=>change('ACTIVE')}>Resume</button>}
            {mutable&&<button onClick={()=>change('CANCELLED')}>Cancel project</button>}
            <button onClick={()=>{if(data.archived||confirm('Archive this project and keep its records?'))change(data.status??'DRAFT',!data.archived);}}>
              {data.archived?'Restore project':'Delete project · archive'}</button>
          </div>}
        </section></>:part==='sites'&&site?<><section className="card"><div className="bar"><h2>{site.data.name}</h2>
          <a href={to('Sites')}>All sites</a></div><Address data={site.data}/>
          {mutable&&<button onClick={()=>open({type:'site',site})}>Edit site</button>}</section>
          <DesignLinks rows={rows.filter(d=>d.site===site.id)}/>{designForm}
          {detail&&<Assets files={detail.files} parent={{kind:'plan',site:site.id}} submit={submit} write={mutable}/>}</>:
        part==='sites'?<>
          <section className="card"><div className="bar"><div><h2>Locations</h2><p>Manage installation sites and map pins. Only unused sites can be deleted.</p></div>
            {mutable&&<button className="solid" onClick={()=>open({type:'site'})}>+ Add site</button>}</div>
            {!sites.length&&<p>No locations yet. Add a site to get started.</p>}
            <div className="tiles">{sites.map(s=><article key={s.id}>
              <h3><a href={'/locations/'+s.id}>{s.data.name}</a></h3><p>{s.data.area}</p><Address data={s.data}/>
              {mutable&&<div className="actions"><button onClick={()=>open({type:'site',site:s})}>Edit site</button>
                <button className="danger" onClick={()=>{if(confirm('Delete unused site '+s.data.name+'?'))run(async()=>{
                  await put('locations/'+s.id+'/remove',{version:s.version});location.reload();
                });}}>Delete site</button></div>}
            </article>)}</div>
          </section><SitesMap index={index} sites={sites}/></>:
        part==='design-alternatives'?<Alternatives project={p} sites={sites} rows={rows} put={put} run={run} write={mutable}/>:
        part==='engineering'?<>{technical}{!!rows.length&&<ElectricalSummary rows={rows}/>}<DesignLinks rows={rows}/></>:
        part==='visual-designer'?<><DesignLinks rows={rows}/>{!sites.length&&<section className="card"><a href={to('Sites')}>Add a site to start designing →</a></section>}{designForm}</>:
        part==='project-library'?<><section className="card"><h2>Project library</h2><p>Site plans and supporting files</p>{!sites.length&&<a href={to('Sites')}>Manage sites</a>}</section>
          {activity&&sites.map(s=><div key={s.id}><h3>{s.data.name}</h3><Assets files={activity.plans.filter(a=>a.site===s.id)} parent={{kind:'plan',site:s.id}} write={mutable} submit={submit}/></div>)}</>:
        part==='history'?<section className="card"><h2>Status history</h2>
          {activity?.history.map(h=><p key={h.version}>{new Date(h.created).toLocaleString()} · <Badge value={h.status}/> {h.reason}</p>)}
          {!activity?.history.length&&<p>No recorded changes.</p>}</section>:
        part==='team'?<ProjectTeam project={p} user={user} submit={submit}/>:<p>Unknown project section</p>}
      </div>
    </div>
  </>;
}

export default function Projects({user}:{user:Account}){
  const write=active(user).write;
  const [index,setIndex]=useState<Index>(),[detail,setDetail]=useState<Detail>(),[library,setLibrary]=useState<Library>();
  const [q,setQ]=useState(''),[modal,setModal]=useState<Modal>();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const fail=(e:Error)=>{setError(e.message);if(!modal)window.scrollTo(0,0);};
  useEffect(()=>{
    if(section!=='catalog')call<Index>('projects').then(normalize).then(setIndex).catch(fail);
    if(section==='locations'&&id)call<Detail>('locations/'+encodeURIComponent(id)).then(setDetail).catch(fail);
    if(section==='catalog'||section==='locations'&&id||path[3]==='visual-designer')call<Library>('catalog').then(setLibrary).catch(fail);
  },[]);
  async function run(work:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setError('');
    try{await work();}catch(e){fail(e as Error);}finally{setBusy(false);}
  }
  const submit:Submit=(e,work)=>{
    e.preventDefault();const data=new FormData(e.currentTarget);void run(()=>work(data));
  };
  const site=section==='locations'?index?.sites.find(r=>r.id===id):undefined;
  const project=index?.projects.find(p=>p.id===(section==='locations'?site?.project:id));
  const open=(m:Modal)=>{setError('');setModal(m);};
  const common={write,open};
  const search=<label>Search<input type="search" placeholder="Manufacturer, model or category" value={q} onChange={e=>setQ(e.target.value)}/></label>;
  return <main className="settings projects">
    {!modal&&error&&<p role="alert">{error}</p>}
    <fieldset disabled={busy}>
    {section==='catalog'?library?<>{id&&<p><a href="/catalog">← Equipment library</a></p>}<Catalog user={user} library={library} q={q}
      search={search} submit={submit} write={write}/></>:!error&&<Loading>Loading equipment…</Loading>:!index?!error&&<Loading>Loading workspace…</Loading>:
      id?project?<ProjectView {...common} index={index} p={project} site={site} detail={detail} user={user} library={library} submit={submit} run={run}/>:<p>Project or site unavailable in this workspace.</p>:
      section==='start'?<GettingStarted index={index} user={user} create={()=>open({type:'project'})} practice={async name=>{
        const pid=uid();
        await put('projects/'+pid,{version:0,data:{name,reference:'PV-'+pid.slice(0,8).toUpperCase(),client:'',application:'RESIDENTIAL',
          system:'ON_GRID',brief:'Practice project with fictional site data.',archived:false},
          initialSite:{name:'Practice roof',address:'1 Sample Lane',latitude:null,longitude:null,elevation:null,timezone:'',source:'Manual'}});
        location.assign('/projects/'+pid+'/visual-designer');
      }}/>:section==='projects'?<Portfolio user={user} index={index} create={write?()=>open({type:'project'}):undefined}/>:section==='clients'?<Clients index={index} {...common}/>:
      section==='search'||section==='locations'?<Browse index={index}/>:
      <Dashboard index={index} {...common} user={user}/>}
    </fieldset>
    {modal&&index&&<Drawer modal={modal} project={project} clients={index.clients.filter(c=>!c.retired||c.id===project?.data.clientId)} error={error} busy={busy} submit={submit}
      close={()=>{setModal(undefined);setError('');}}/>}
  </main>;
}
