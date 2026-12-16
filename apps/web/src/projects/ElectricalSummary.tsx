import {useEffect,useState} from 'react';
import type {ElectricalReport} from '../../../api/src/drawings/engineering';
import {call} from '../session';

export function ElectricalSummary({rows}:{rows:{id:string;name:string}[]}){
  const [id,setId]=useState(rows[0].id);
  const [report,setReport]=useState<(ElectricalReport&{version:number})|null>();
  useEffect(()=>{
    let active=true;
    call<ElectricalReport&{version:number}>('drawings/'+id+'/engineering')
      .then(r=>{if(active)setReport(r);}).catch(()=>{if(active)setReport(null);});
    return ()=>{active=false;};
  },[id]);
  return <section className="card">
    <div className="bar"><h2>Electrical design</h2><a href={'/designs/'+id+'/layout?view=engineering'}>Open electrical engineering →</a></div>
    <p><a href={'/designs/'+id+'/3d'}>3D site and shading</a> · <a href={'/designs/'+id+'/analysis'}>Energy analysis</a> · <a href={'/designs/'+id+'/revisions'}>Revisions &amp; review</a> · <a href={'/designs/'+id+'/exports'}>Reports &amp; exports</a></p>
    <label>Drawing<select value={id} onChange={ev=>{setReport(undefined);setId(ev.target.value);}}>
      {rows.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    {report?<><p>Saved v{report.version} · {report.method} · {report.findings.length} findings · {report.bom.length} material lines</p>
      <h3>String configuration</h3>
      {report.trackers.map(t=><div key={t.id}><strong>{t.name} · {t.power.toFixed(2)} kWp</strong>
        {t.inputs.map(input=><p key={input.mppt}>MPPT {input.mppt} · {input.strings.map(key=>report.strings.find(row=>row.s.id===key)?.s.name).join(', ')||'Free'} · {input.imp.toFixed(2)} A operating · {input.isc.toFixed(2)} A short circuit</p>)}</div>)}
      <details><summary>Review findings</summary>{report.findings.map((f,i)=><p key={i}>{f.level} · {f.text}</p>)}</details>
      <p>{report.scope}</p></>:<p>{report===null?'Report unavailable':'Loading saved report…'}</p>}
  </section>;
}
