import {useFavorites} from './Shortlist';
import type {Account} from '../session';
import {useMemo,useState} from 'react';
import type {Index,Project,Design} from './Projects';
import {downloadCsv} from './downloadCsv';

const clean=(s:string)=>s.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase());
const value=(n?:number)=>n==null?'—':n.toLocaleString(undefined,{maximumFractionDigits:3});
const labels={q:'Search',status:'Status',application:'Application',system:'System type',location:'Location',client:'Client',
  module:'PV model',inverter:'Inverter',dcMin:'Min kWp',dcMax:'Max kWp',acMin:'Min kW',acMax:'Max kW'};
type Filter=keyof typeof labels;
const keys=Object.keys(labels) as Filter[];
const empty=Object.fromEntries(keys.map(k=>[k,''])) as Record<Filter,string>;
const includes=(s:string,q:string)=>s.toLowerCase().includes(q.toLowerCase());
const fits=(n:number|undefined,min:string,max:string)=>(!min&&!max)||n!==undefined&&(!min||n>=Number(min))&&(!max||n<=Number(max));

function collect(index:Index){
  const clients=new Map(index.clients.map(c=>[c.id,c.data.name]));
  const bySite=new Map(index.sites.map(s=>[s.id,s.project]));
  const leads=new Map<string,Design>();
  // Designs arrive newest first. An explicit project design wins over a newer draft.
  for(const d of index.designs){
    const project=d.site&&bySite.get(d.site);
    if(project&&!d.archived&&(!leads.has(project)||d.primaryFor===project))leads.set(project,d);
  }
  const sites=new Map<string,Index['sites']>();
  for(const s of index.sites){
    if(!sites.has(s.project))sites.set(s.project,[]);
    sites.get(s.project)!.push(s);
  }
  return index.projects.map(p=>{
    const d=leads.get(p.id),places=sites.get(p.id)??[];
    const client=clients.get(p.data.clientId??'')||p.data.client||'';
    const dc=d?d.modules*d.watts/1000:undefined,ac=d?.acKw==null?undefined:d.acKw*d.inverters;
    return {p,d,client,places,dc,ac,status:p.data.archived?'ARCHIVED':p.data.status??'DRAFT'};
  });
}
export function Portfolio({index,dashboard,create,user}:{user:Account;index:Index;dashboard?:boolean;create?:()=>void}){
  const rows=useMemo(()=>collect(index),[index]);
  const favorites=useFavorites(user,'projects');
  const initial=dashboard?5:25;
  const [limit,setLimit]=useState(initial);
  const [filters,apply]=useState({...empty,status:new URLSearchParams(location.search).get('status')??''});
  const [typed,set]=useState(filters),[error,fail]=useState(''),[advanced,expand]=useState(false);
  const [cards,show]=useState(()=>localStorage.getItem('sc.projects.view')==='cards');
  const f=filters,applied=keys.filter(k=>f[k]);
  const matches=rows.filter(({p,d,client,places,dc,ac,status})=>
    favorites.include(p.id)&&(f.status?status===f.status:!p.data.archived)&&(!f.application||p.data.application===f.application)&&(!f.system||p.data.system===f.system)
    &&includes([p.data.reference,p.data.name,client].join(' '),f.q)&&includes(client,f.client)
    &&(!f.location||places.some(s=>includes([s.data.name,s.data.area,s.data.address].join(' '),f.location)))
    &&includes(d?.panelLabel??'',f.module)&&includes(d?.inverterLabel??'',f.inverter)
    &&fits(dc,f.dcMin,f.dcMax)&&fits(ac,f.acMin,f.acMax));
  const list=matches.slice(0,limit);
  function commit(next:typeof filters){
    if(['dc','ac'].some(k=>{const a=next[(k+'Min') as Filter],b=next[(k+'Max') as Filter];return a&&b&&Number(a)>Number(b);})){
      fail('Minimum capacity cannot exceed maximum capacity.');return;
    }
    fail('');apply(next);set(next);setLimit(initial);
    if(location.search)window.history.replaceState(null,'',location.pathname);
  }
  const control=(k:Filter)=>({value:typed[k],onChange:(e:{target:{value:string}})=>set({...typed,[k]:e.target.value})});
  const menu=(k:Filter,data:string[],all:string)=><select aria-label={labels[k]} {...control(k)}><option value="">{all}</option>
    {[...new Set(data)].map(s=><option value={s} key={s}>{clean(s)}</option>)}</select>;
  function exportRows(){
    downloadCsv('SolarCAD-projects',[['Reference','Project','Client','Status','Application','System','Locations','Target','Drawing','Revision','PV model','Inverter','DC (kWp)','AC (kW)'],
      ...list.map(({p,d,client,places,status,dc,ac})=>[p.data.reference,p.data.name,client,status,p.data.application,p.data.system,places.map(s=>s.data.name).join(' / '),
        p.data.targetDate,d?.name,d?.version,d?.panelLabel,d?.inverterLabel,dc,ac])]);
  }
  const link=(p:Project)=>'/projects/'+p.id;
  const active=rows.filter(r=>!r.p.data.archived);
  const pinned=active.filter(r=>r.d?.primaryFor);
  const chip=(s:string)=><span className={'badge '+s}>{clean(s)}</span>;
  return <>
    {dashboard&&<section className="portfolio-hero"><div><span>Workspace portfolio</span><h2>Design overview</h2>
      <p>{active.length?<>Designated designs for {pinned.length} of {active.length} {active.length===1?'project':'projects'}</>:'Create a project to start tracking design capacity.'}</p></div>
      <div className="portfolio-total"><small>Designated DC capacity</small>
        <strong>{pinned.length?value(pinned.reduce((n,r)=>n+(r.dc??0),0)):'—'} <small>kWp</small></strong></div>
      {create&&<button onClick={create}>+ New project</button>}</section>}
    {dashboard&&<div className="metrics portfolio-metrics">{[
      ['Projects',active.length,'/projects'],['Active projects',active.filter(p=>p.status==='ACTIVE').length,'/projects?status=ACTIVE'],
      ['Locations',index.sites.length,'/locations'],['Drawings',index.designs.filter(d=>!d.archived).length,'/drawings']
    ].map(([name,n,url])=><a key={name} href={String(url)}><small>{name}</small><strong>{n}</strong><span aria-hidden="true">↗</span></a>)}</div>}
    <section className="card portfolio"><div className="bar">
      <div><h2>{dashboard?'Recent projects':'Project directory'}</h2><small role="status">{list.length} of {matches.length} {matches.length===1?'project':'projects'}</small></div>
      <div className="actions">{dashboard?<a href="/projects">All projects →</a>:create&&<button className="solid" onClick={create}>+ New project</button>}
        {favorites.button}
        <button onClick={exportRows} disabled={!list.length} title="Export loaded projects">Export CSV</button>
        <div className="view-pair">{['Table','Cards'].map((name,i)=><button key={name} aria-pressed={cards===!!i} onClick={()=>{
          localStorage.setItem('sc.projects.view',name.toLowerCase());show(!!i);
        }}>{name}</button>)}</div></div></div>
      <form className="filters" onSubmit={e=>{e.preventDefault();commit(Object.fromEntries(keys.map(k=>[k,typed[k].trim()])) as typeof filters);}}>
        <input aria-label="Search" placeholder="Project, reference or client" {...control('q')}/>
        {menu('status',['DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED','ARCHIVED'],'All statuses')}
        {menu('application',['RESIDENTIAL','COMMERCIAL','INDUSTRIAL'],'All applications')}
        {menu('system',['ON_GRID','OFF_GRID','HYBRID',...index.projects.map(p=>p.data.system)],'All system types')}
        <button type="button" aria-expanded={advanced} onClick={()=>expand(!advanced)}>More filters {advanced?'−':'+'}</button>
        <button className="solid">Filter</button>
        {advanced&&<div className="portfolio-advanced">{keys.slice(4).map((k,i)=><label key={k}>{labels[k]}
          <input {...control(k)} type={i<4?'text':'number'} min={i<4?undefined:0} step="any" placeholder={i<4?'Contains…':'Any'}/></label>)}</div>}
      </form>
      {error&&<p role="alert">{error}</p>}
      {!!applied.length&&<div className="actions filter-chips">{applied.map(k=><button key={k} onClick={()=>commit({...filters,[k]:''})}
        aria-label={'Remove '+labels[k]+' filter'}>{labels[k]} · {f[k].replaceAll('_',' ')} ×</button>)}<button onClick={()=>commit(empty)}>Clear filters</button></div>}
      {!matches.length?<div className="portfolio-empty">{favorites.only?'No favorites match. Turn off Favorites to see all projects.':applied.length?'No matching projects. Try removing a filter.':'Create your first project to organize sites and drawings.'}</div>:
        cards?<div className="tiles">{list.map(({p,d,client,places,dc,ac,status})=><article key={p.id}>
          <div className="bar"><small>{p.data.reference}</small>{favorites.mark(p.id,p.data.name)}{chip(status)}</div><h3>{p.data.name}</h3><p>{client||'Client not recorded'} · {clean(p.data.system)}</p>
          <div className="project-facts"><span>{places.length} {places.length===1?'site':'sites'}</span><span>{value(dc)} kWp DC</span><span>{value(ac)} kW AC</span></div>
          {d&&<p>{d.panelLabel||'Manual module'} · {d.inverterLabel||'Manual inverter'}</p>}
          <div className="actions"><a href={link(p)}>Open project →</a><a href={link(p)+'/visual-designer'}>Visual Designer</a></div></article>)}</div>:
        <div className="scroll"><table><thead><tr>{['Project / Client','Status','Site / System','PV / Inverter','DC / AC','Target',''].map(k=><th key={k}>{k}</th>)}</tr></thead>
          <tbody>{list.map(({p,d,client,places,dc,ac,status})=><tr key={p.id}>
            <td><small>{p.data.reference}</small><a href={link(p)}><b>{p.data.name}</b></a><small>{client||'—'}</small></td><td>{chip(status)}</td>
            <td>{places[0]?.data.address||places[0]?.data.name||'—'}{places.length>1?' +'+(places.length-1):''}<small>{clean(p.data.system)}</small></td>
            <td>{d?.panelLabel||'—'}<small>{d?.inverterLabel||'—'}</small></td>
            <td>{value(dc)} kWp<small>{value(ac)} kW</small></td><td>{p.data.targetDate||'—'}</td>
            <td>{favorites.mark(p.id,p.data.name)} <a href={link(p)}>Open</a></td></tr>)}</tbody></table></div>}
      {matches.length>limit&&<button onClick={()=>setLimit(limit+25)}>Load more</button>}
      {!!list.length&&<small>Equipment and capacity use the project design, or the latest active drawing when none is designated.</small>}
    </section>
  </>;
}
