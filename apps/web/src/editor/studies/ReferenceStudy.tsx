import {useState} from 'react';
import {benchmark,compare,readReference} from './benchmark';
import {months,type Run} from '../../../../api/src/drawings/yield';

type Row=ReturnType<typeof compare>[number];
function Differences({rows}:{rows:Row[]}){
  return <div className="study-deltas"><table><thead><tr><th>Period</th><th>SolarCAD kWh</th><th>Reference kWh</th><th>Δ kWh</th><th>Δ %</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.month}><td>{r.month}</td>{[r.actual,r.reference,r.delta,r.pct].map((n,j)=>
      <td key={j}>{n==null?'—':n.toFixed(3)}</td>)}</tr>)}</tbody></table></div>;
}
export function ReferenceStudy({run,download}:{run:Run;download:(name:string,s:string)=>void}){
  const [check,set]=useState<Awaited<ReturnType<typeof benchmark>>>();
  const [ref,accept]=useState<number[]>(),[error,fail]=useState('');
  const [source,label]=useState(''),[reviewer,sign]=useState(''),[matched,match]=useState(false);
  const rows=ref&&matched&&source.trim()&&reviewer.trim()?compare(run.result.monthly.map(m=>m.ac),ref):undefined;
  return <details className="study-card">
    <summary>Reference simulations · monthly and annual differences</summary>
    <h4>Solver check · pvlib 0.13.1</h4>
    <p>Fixed 2026 Dubai case · one 500 W panel · 25° south · synthetic weather · no obstructions. Separate from the selected design. Acceptance limits are 2.5% monthly and 1% annually.</p>
    <button onClick={async()=>set(await benchmark())}>Run pvlib comparison</button>
    {check&&<><p role="status">{check.pass?'Within reference limits':'Outside reference limits'} · fixed case only</p><Differences rows={check.rows}/></>}
    <h4>Compare {run.name} · drawing v{run.version}</h4>
    <p>Use monthly AC energy from an independently reviewed simulation. Its source and review are provided by you. SolarCAD cannot certify the external results.</p>
    <div className="sun-actions">
      <button onClick={()=>download('reference-kwh.csv',['month,ac_kwh',...months.map(m=>m+',')].join('\n'))}>Reference template</button>
      <label className="sun-upload">Import reference CSV<input type="file" accept=".csv" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        fail('');accept(undefined);match(false);
        try{if(file.size>64000)throw Error('CSV exceeds 64 KB.');accept(readReference(await file.text()));}
        catch(x){fail((x as Error).message);}
      }}/></label>
    </div>
    {error&&<p role="alert">{error}</p>}
    {ref&&<><div className="sun-pair">
      <label>Reference source and version<input value={source} onChange={e=>label(e.target.value)} maxLength={200}/></label>
      <label>Reviewer or verification record<input value={reviewer} onChange={e=>sign(e.target.value)} maxLength={200}/></label>
    </div>
    <label className="sun-check"><input type="checkbox" checked={matched} onChange={e=>match(e.target.checked)}/>I matched geometry, equipment, weather, period, losses and AC measurement point.</label></>}
    {rows&&<><Differences rows={rows}/>
      <button onClick={()=>download('comparison-'+run.id+'.json',JSON.stringify({source,reviewer,matched,run:run.id,
        version:run.version,method:run.result.method,inputs:run.inputs,units:'AC kWh',rows},null,2))}>Save comparison record</button></>}
  </details>;
}
