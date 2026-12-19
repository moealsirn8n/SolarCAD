import {useEffect,useMemo,useState} from 'react';
import type {Inputs,PanelEnergy} from '../../../../api/src/drawings/yield';
import type {Drawing} from '../model';
import {validZone} from './useStudy';

export type Heatmap='Annual shade'|'Panel production';
export type Tint={values:number[];max:number;min:number;kind:Heatmap};
export function useAnnual(d:Drawing,input:Inputs){
  const [kind,show]=useState<Heatmap>(),[rows,set]=useState<PanelEnergy[]>(),[error,fail]=useState(''),[month,step]=useState(0);
  const enabled=!!kind;
  useEffect(()=>{
    set(undefined);fail('');step(0);
    if(!enabled)return;
    if(!d.panels.length||!validZone(input.timezone)||!Number.isInteger(input.year)||input.year<1900||input.year>2100||
       ![input.latitude,input.longitude,input.gamma,input.loss,input.albedo,input.efficiency,input.ac,...input.weather.flatMap(w=>Object.values(w))].every(Number.isFinite)||
       Math.abs(input.latitude)>90||Math.abs(input.longitude)>180||input.loss<0||input.loss>100||
       input.weather.some(w=>w.ghi<0||w.ghi>15||w.diffuse<0||w.diffuse>100||w.cell< -80||w.cell>120)){
      fail('Place panels and check the site and weather inputs in Analysis.');return;
    }
    const worker=new Worker(new URL('./annual.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.month)step(data.month);
      else{if(data.error)fail(data.error);else set(data.panels);worker.terminate();}
    };
    worker.onerror=()=>{fail('Annual calculation failed. Check Analysis inputs.');worker.terminate();};
    worker.postMessage({drawing:{...d,models:undefined,roofPlan:undefined},input});
    return ()=>worker.terminate();
  },[d,input,enabled]);
  const tint=useMemo<Tint|undefined>(()=>{
    if(!rows||!kind||rows.length!==d.panels.length)return;
    const values=rows.map(r=>kind==='Annual shade'?100*r.lost/(r.lost+r.dc||1):r.dc);
    const peak=Math.max(0,...values);
    // Use one scale for the whole site even when only one panel is selected.
    const max=kind==='Annual shade'?(peak?Math.min(100,Math.ceil(peak)):100):Math.ceil(peak);
    const min=kind==='Annual shade'?0:Math.max(0,Math.min(Math.floor(Math.min(...values)),Math.floor(max*.95)));
    return {kind,values,min,max};
  },[kind,rows,d.panels]);
  return {kind,show,tint,rows,month,error};
}

export function Annual({annual:a,input,selected,analysis}:{annual:ReturnType<typeof useAnnual>;input:Inputs;selected:string[];analysis:()=>void}){
  const ids=new Set(selected);
  const picked=new Set(a.rows?.filter(r=>ids.has(r.id)).map(r=>r.id));
  const rows=a.rows?.map((r,i)=>({...r,n:i+1})).filter(r=>!picked.size||picked.has(r.id));
  return <>
    <h3>Annual performance</h3>
    <p>{input.year} · {input.source}</p>
    <div className="studio-stack">
      {(['Annual shade','Panel production'] as const).map(k=><button key={k} aria-pressed={k===a.kind} onClick={()=>a.show(k)}>{k}</button>)}
      <button onClick={()=>a.show(undefined)}>Clear annual map</button>
    </div>
    <p>Uses the current Analysis inputs and one representative day per month. Select a panel for its individual result.</p>
    {a.error?<p role="alert">{a.error}</p>:a.kind&&!rows?<p role="status">Computing month {Math.min(12,a.month+1)} of 12…</p>:null}
    {rows&&a.kind&&<>
      <strong>{rows.length} modules · {rows.reduce((s,r)=>s+r.dc,0).toFixed(1)} kWh DC</strong>
      <p>Shade is energy lost as a share of unshaded DC. Production is before string, inverter and storage effects.</p>
      <div className="energy-list"><table><thead><tr><th>Panel</th><th>Shade</th><th>DC kWh</th></tr></thead>
        <tbody>{rows.slice(0,200).map(r=><tr key={r.id}><td>{r.n}</td><td>{r.lost+r.dc?(100*r.lost/(r.lost+r.dc)).toFixed(2)+'%':'—'}</td><td>{r.dc.toFixed(2)}</td></tr>)}</tbody>
      </table></div>
      {rows.length>200&&<small>First 200 shown. Select panels on the map to narrow the list.</small>}
    </>}
    <button onClick={analysis}>Weather &amp; simulation →</button>
  </>;
}
