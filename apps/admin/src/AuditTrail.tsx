import {useState} from 'react';
import {stamp} from '../../web/src/Billing';
import {downloadCsv} from '../../web/src/projects/downloadCsv';
import type {Organization} from './Editors';

export type Log={id:string;created:string;email:string;org?:string;org_id?:string;action:string;detail?:unknown;member?:string};
type Props={items:Log[];organizations:Organization[];accounts:{id:string;email:string}[];search:string;security:boolean};
export function AuditTrail({items,organizations,accounts,search,security}:Props){
  const [scope,setScope]=useState(new URLSearchParams(location.search).get('org')??'');
  const [action,select]=useState(''),[days,range]=useState(0);
  const organizationsById=new Map(organizations.map(o=>[o.id,o]));
  const accountById=new Map(accounts.map(a=>[a.id,a.email]));
  const actions=[...new Set(items.map(r=>r.action))].sort();
  const rows=items.flatMap(r=>{
    const id=r.org||r.org_id,org=id?organizationsById.get(id)?.name??id:'Platform';
    const member=r.member?accountById.get(r.member)??r.member:'';
    const actor=r.email||'System';
    const fields=[r.id,r.action,id,org,actor,member];
    if(scope&&(id??'platform')!==scope||action&&r.action!==action||days&&Date.parse(r.created)<Date.now()-days*86400000||
      !fields.join(' ').toLowerCase().includes(search.trim().toLowerCase()))return [];
    return [{r,id,org,actor,member}];
  });
  function download(){
    downloadCsv('SolarCAD-'+(security?'security':'audit'),[
      ['Time (UTC)','Action','Organization','Organization ID','Actor','Affected account','Event ID'],
      ...rows.map(({r,id,org,actor,member})=>[new Date(r.created).toISOString(),r.action,org,id,actor,member,r.id])
    ]);
  }
  return <section className="bill-box">
    <div className="op-form">
      <label>Organization<select value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="">All organizations</option><option value="platform">Platform only</option>
        {organizations.map(o=><option key={o.id} value={o.id}>{o.name} · {o.owner||o.id.slice(0,8)}</option>)}</select></label>
      <label>Event type<select value={action} onChange={e=>select(e.target.value)}>
        <option value="">All events</option>{actions.map(a=><option key={a}>{a}</option>)}</select></label>
      <label>Period<select value={days} onChange={e=>range(Number(e.target.value))}>
        <option value={0}>All recent</option><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label>
    </div>
    <div className="bill-row"><small role="status">{rows.length} matching · Latest {items.length} events across the platform (up to 250)</small>
      <button disabled={!rows.length} onClick={download}>Download filtered CSV</button></div>
    {rows.length?<div className="op-table op-events" role="region" tabIndex={0} aria-label="Recent events"><table>
      <thead><tr>{['When','Action','Organization','Actor','Affected account'].map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{rows.map(({r,id,org,actor,member})=><tr key={r.id}>
        <td data-label="When">{stamp(r.created)}</td><td data-label="Action"><details><summary>{r.action}</summary><small>Event {r.id}</small>
          {r.detail!=null&&<pre>{JSON.stringify(r.detail,null,2)}</pre>}</details></td>
        <td data-label="Organization">{org}{id&&<small>{id.slice(0,8)}</small>}</td><td data-label="Actor">{actor}</td><td data-label="Affected account">{member||'—'}</td>
      </tr>)}</tbody></table></div>:<p>No matching events in the recent history.</p>}
  </section>;
}
