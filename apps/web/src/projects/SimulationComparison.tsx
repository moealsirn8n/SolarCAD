import {useState} from 'react';
import {saveExcel} from '../reports/export';
import type {Design} from './Projects';
import {reportLink,snapshotOf,studiesOf,useResource,versionsOf} from './snapshots';
import {annualTable,column,differentInputs,monthlyChoices,monthlyTable,type Metric} from './comparison';

async function getHistory(key:string){
  return Object.fromEntries(await Promise.all(key.split(',').map(async pair=>{
    const id=pair.split('/')[0];
    const [revisions,runs]=await Promise.all([versionsOf(id).catch(()=>null),studiesOf(id).catch(()=>null)]);
    return [id,{revisions,runs}] as const;
  })));
}
async function getSnapshots(key:string){
  return Object.fromEntries(await Promise.all(key.split(',').map(async pair=>{
    const [id,v]=pair.split('/');
    return [id,await snapshotOf(id,Number(v)).catch(()=>null)] as const;
  })));
}
const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:3});
const note='Preliminary results. Dashes indicate unavailable values. Losses are reported individually and may use different energy bases.';
export default function Comparison({designs}:{designs:Design[]}){
  const [versions,select]=useState<Record<string,number>>({});
  const [chosen,pick]=useState<Record<string,string>>({});
  const [metric,plot]=useState<Metric>('ac');
  const selected=(d:Design)=>versions[d.id]??d.version;
  const history=useResource(designs.map(d=>d.id+'/'+d.version).sort().join(','),getHistory);
  const docs=useResource(designs.map(d=>d.id+'/'+selected(d)).sort().join(','),getSnapshots);
  const cols=designs.map(d=>column(d,selected(d),docs?.[d.id],history?.[d.id].runs,chosen[d.id+'/'+selected(d)]));
  const differences=differentInputs(cols.flatMap(c=>c.run?[c.run]:[]));
  const caution=differences.length?'Simulation inputs or methods differ · '+differences.join(', ')+'.':'';
  const annual=annualTable(cols),monthly=monthlyTable(cols,metric);
  const maximum=Math.max(0,...monthly.rows.flatMap(r=>r.filter((x):x is number=>typeof x==='number')));
  const ready=cols.every(c=>docs?.[c.design.id]&&history?.[c.design.id].runs);
  function download(){
    saveExcel({title:'Design comparison',subtitle:'Baseline · '+cols[0].label,note:[caution,note].join(' '),
      sections:[annual,...(Object.keys(monthlyChoices) as Metric[]).map(k=>monthlyTable(cols,k)),
        {title:'Source revisions',heads:['Drawing','Version','Run','Saved','Method','Scope'],rows:cols.map(c=>
          [c.design.id,c.version,c.run?.id,c.run?.created,c.run?.result.method,c.run?.result.scope])}]});
  }
  return <section className="card simulation-comparison">
    <div className="bar"><h2>Compare alternatives</h2><button onClick={download} disabled={!ready}>Download comparison</button></div>
    <p>Baseline · <b>{cols[0].label}</b>. Select a saved revision and its simulation for each design.</p>
    {cols.some(c=>history?.[c.design.id].runs?.length===100)&&<p role="status">Only the 100 most recent simulations per drawing are listed. Earlier results may be absent.</p>}
    {caution&&<p className="study-warning" role="status">{caution}</p>}
    <div className="scroll"><table className="option-metrics">
      <thead><tr><th>Design</th>{cols.map(({design:d,label,version})=>{
        const revisions=history?.[d.id].revisions;
        return <th key={d.id}>{label}
          <select aria-label={'Revision for '+d.name} value={version} onChange={e=>select({...versions,[d.id]:Number(e.target.value)})}>
            {revisions?.length?revisions.map(r=><option key={r.version} value={r.version}>v{r.version} · {r.label||r.name}{r.version===d.version?' · Latest':''}</option>):
              <option value={version}>v{version}</option>}
          </select>
          {revisions===null&&<small>History unavailable</small>}
          {docs?.[d.id]===null&&<small>Drawing unavailable</small>}
        </th>;
      })}</tr></thead>
      <tbody>{annual.rows.map(([k,...values],i)=><tr key={String(k)}><th>{k}</th>{cols.map(({design:d,version,run,valid},idx)=>{
        const n=values[idx];
        return <td key={d.id}>{i===1?<>{run?<select aria-label={'Simulation for '+d.name} value={run.id}
          onChange={e=>pick({...chosen,[d.id+'/'+version]:e.target.value})}>
          {valid.map(r=><option key={r.id} value={r.id}>{r.name} · {new Date(r.created).toLocaleDateString()}</option>)}</select>:<span>{n}</span>}
          <a href={'/designs/'+d.id+'/analysis'}>Open analysis</a>
          <a href={reportLink(d.id,version,run?.id)}>{run?'Energy report':'Technical report'} · v{version}</a></>:
          typeof n==='number'?((i===0||i===2)&&n>0?'+':'')+fmt(n):n??'—'}</td>;
      })}</tr>)}</tbody>
    </table></div>
    {!!monthly.rows.length&&<>
      <div className="bar"><h3>Monthly comparison · kWh</h3><select aria-label="Monthly metric" value={metric} onChange={e=>plot(e.target.value as Metric)}>
        {Object.entries(monthlyChoices).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
      <div className="scroll"><table className="study-months" aria-label={monthly.title}>
        <thead><tr>{monthly.heads.map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
        <tbody>{monthly.rows.map(([month,...values])=><tr key={String(month)}><th>{month}</th>
          {values.map((v,i)=><td key={i}>{typeof v==='number'?<><i style={{width:(maximum?v/maximum*100:0)+'%'}}/>{fmt(v)}</>:'—'}</td>)}</tr>)}</tbody>
      </table></div></>}
    <small>{note}</small>
  </section>;
}
