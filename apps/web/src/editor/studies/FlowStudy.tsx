import {useState} from 'react';
import type {FlowSettings} from '../../../../api/src/drawings/energy-flow';
import {months,type Run} from '../../../../api/src/drawings/yield';
import {downloadCsv} from '../../projects/downloadCsv';
import type {StudyProps} from './SolarStudy';

const n=(v:number)=>Number.isFinite(v)?v:'';
const fmt=(v:number)=>v.toLocaleString('en',{maximumFractionDigits:1});
export function FlowInputs({input,update,d}:Pick<StudyProps,'d'|'input'|'update'>){
  const f=input.flow;
  const [flat,set]=useState(0);
  const patch=(p:Partial<FlowSettings>)=>{if(f)update({...input,flow:{...f,...p}});};
  const nominal=d.engineering?.equipment.filter(e=>e.kind==='Battery').reduce((s,e)=>s+e.quantity*(e.capacity??NaN),0);
  return <>
    <label>Simulation model<select value={f?'wired':'array'} onChange={e=>update({...input,flow:e.target.value==='wired'?
      {series:false,cables:false,feeder:false,demand:Array(24).fill(0)}:undefined})}>
      <option value="array">Whole array · SC-Y1</option><option value="wired">Wired simulation · SC-Y2</option>
    </select></label>
    {f&&<>
      <p>Uses connected strings, separate inverter limits and the plant AC limit. Exclude explicit losses from Other loss.</p>
      {([['series','Weakest module sensitivity'],['cables','DC route losses'],['feeder','AC feeder loss']] as const).map(([key,label])=>
        <label className="sun-check" key={key}><input type="checkbox" checked={f[key]} onChange={e=>patch({...(key==='feeder'?{branches:false}:{}),[key]:e.target.checked})}/>{label}</label>)}
      {(!!d.engineering?.installation?.branches?.length||f.branches)&&<label className="sun-check"><input type="checkbox" checked={!!f.branches}
        onChange={e=>patch({branches:e.target.checked,feeder:false})}/>AC circuit losses · replaces feeder</label>}
      {f.series&&<p>Applies the lowest normalized module output across each string. This is a sensitivity case without bypass diodes.</p>}
      <h3>Site demand and storage</h3>
      <label>Grid export limit (kW)<input type="number" min={0} max={1000000} step="any" value={f.gridLimit??''} placeholder="Unrestricted"
        onChange={e=>patch({gridLimit:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>
      <div className="sun-pair"><label>Constant load (kW)<input type="number" min={0} max={1000000} step="any" value={n(flat)} onChange={e=>set(e.target.valueAsNumber)}/></label>
        <button type="button" disabled={!(flat>=0&&flat<=1e6)} onClick={()=>patch({demand:Array(24).fill(flat)})}>Fill 24 hours</button></div>
      <details><summary>Hourly load · {fmt(f.demand.reduce((a,b)=>a+b,0))} kWh/day</summary>
        <div className="flow-hours">{f.demand.map((v,h)=><label key={h}>{String(h).padStart(2,'0')}:00
          <input type="number" min={0} max={1000000} step="any" required value={n(v)} onChange={e=>patch({demand:f.demand.map((p,j)=>h===j?e.target.valueAsNumber:p)})}/></label>)}</div>
      </details>
      <label className="sun-check"><input type="checkbox" checked={!!f.storage} onChange={e=>patch({storage:e.target.checked?
        {power:NaN,usable:NaN,roundTrip:NaN}:undefined})}/>Battery self-consumption</label>
      {f.storage&&<>
        <p>{nominal?fmt(nominal)+' kWh nominal in Equipment':'Add battery kWh in Engineering → Equipment.'} Starts empty. Solar charging only.</p>
        {([['power','Charge / discharge limit (kW)',.001,1000000],['usable','Usable capacity (%)',.01,100],['roundTrip','Round-trip efficiency (%)',1,100]] as const)
          .map(([k,label,min,max])=><label key={k}>{label}<input type="number" required min={min} max={max} step="any" value={n(f.storage![k])}
            onChange={e=>patch({storage:{...f.storage!,[k]:e.target.valueAsNumber}})}/></label>)}
      </>}
    </>}
  </>;
}

export function FlowResults({run,other}:{run:Run;other?:Run}){
  const [hour,pick]=useState(12);
  const f=run.result.flow;
  if(!f)return null;
  const t=f.total;
  const losses:[string,number][]=[['DC shade',run.result.shadeLoss],['Series sensitivity',t.mismatch],['DC cable',t.dcWire],['Conversion',t.conversion],
    ['Inverter clipping',t.clipping],['Plant AC cap',t.plantLimit],[run.inputs.flow?.branches?'AC circuits':'AC feeder',t.acWire],['Storage',t.storageLoss],['Curtailment',t.curtailed]];
  const peak=Math.max(.001,...losses.map(l=>l[1]));
  const keys=Object.keys(t) as (keyof typeof t)[];
  const days=run.result.monthly.reduce((s,m)=>s+m.days,0);
  const max=Math.max(.001,...f.profile.map(m=>Math.max(m.pv,m.load)));
  const chosen=f.profile[hour],compare=other?.result.flow?.total;
  return <section className="flow-study">
    <h3>Site energy balance · kWh</h3>
    <div className="sun-stats">{([['Load',t.load],['Direct solar',t.direct],['From storage',t.discharge],['Grid import',t.imported],
      ['Grid export',t.exported],['Curtailed',t.curtailed]] as const).map(([key,v])=><div key={key}>{key}<strong>{fmt(v)}</strong></div>)}</div>
    <p>{t.load?'Demand covered on site '+fmt(100*(t.direct+t.discharge)/t.load)+'%':'No site demand entered'} · {f.findings} electrical findings · {f.limits} limits. Review the saved design before relying on this scenario.</p>
    {f.capacity>0&&<p>Battery · {fmt(f.capacity)} kWh usable · {fmt(t.charge)} kWh charged · {fmt(f.stored)} kWh at year end</p>}
    {compare&&<p>Change from {other?.name} · Grid import {fmt(t.imported-compare.imported)} kWh · Grid export {fmt(t.exported-compare.exported)} kWh · Curtailment {fmt(t.curtailed-compare.curtailed)} kWh</p>}
    <details open><summary>Average day · solar and demand</summary>
      <div className="flow-chart">{f.profile.map((m,h)=><button key={h} type="button" aria-pressed={hour===h} aria-label={'Inspect hour '+h}
        title={h+':00 · PV '+fmt(m.pv/days)+' kWh · Load '+fmt(m.load/days)+' kWh'} onClick={()=>pick(h)}>
        <i style={{height:100*m.pv/max+'%'}}/><i style={{height:100*m.load/max+'%'}}/><span>{h%3===0?h:''}</span>
      </button>)}</div>
      <p>{hour}:00 · <b style={{color:'#5bdece'}}>Solar {fmt(chosen.pv/days)}</b> · <b style={{color:'#ffcc7b'}}>Demand {fmt(chosen.load/days)}</b> · Import {fmt(chosen.imported/days)} · Export {fmt(chosen.exported/days)} kWh</p>
    </details>
    <details open><summary>Loss breakdown · kWh</summary><div className="flow-loss">{losses.map(([name,v])=>
      <div key={name}><span>{name}</span><i><b style={{width:100*v/peak+'%'}}/></i><strong>{fmt(v)}</strong></div>)}</div></details>
    <details open><summary>Inverters · before plant limit</summary>
      <table><thead><tr>{['Unit','kWp','AC kW','DC kWh','AC kWh','Clip kWh'].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{f.inverters.map(v=><tr key={v.name}><td>{v.name}</td>{[v.kw,v.limit,v.dc,v.ac,v.clipping].map((a,i)=><td key={i}>{fmt(a)}</td>)}</tr>)}</tbody></table>
    </details>
    <details><summary>Energy by month · kWh</summary>
      <table><thead><tr>{['Month','AC','Load','Charge','Discharge','Import','Export'].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{f.monthly.map((v,i)=><tr key={i}><td>{months[i]}</td>{[v.pv,v.load,v.charge,v.discharge,v.imported,v.exported].map((a,j)=><td key={j}>{fmt(a)}</td>)}</tr>)}</tbody></table>
    </details>
    <div className="sun-actions">
      <button onClick={()=>downloadCsv('SolarCAD-energy-balance',[['Month',...keys],...f.monthly.map((m,i)=>[months[i],...keys.map(k=>m[k])])])}>Energy balance CSV</button>
      <button onClick={()=>downloadCsv('SolarCAD-hourly-averages',[['Local hour',...keys],...f.profile.map((m,h)=>[h,...keys.map(k=>m[k]/days)])])}>Average day CSV</button>
    </div>
  </section>;
}
