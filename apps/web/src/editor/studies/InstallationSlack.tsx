import {useMemo,useState} from 'react';
import type {Drawing} from '../model';
import {cableReport,jacketDefaults,cableSchedule,requiredLength,type CableRow} from './cableSchedule';
import './installationSlack.css';

type Props={d:Drawing;change:(d:Drawing)=>boolean};
const sum=(rows:CableRow[])=>rows.reduce((n,r)=>n+r.actual,0);
const inputNames={dc:'DC slack (%)',earth:'Earth slack (%)'};
const metres=(n:number)=>n.toFixed(3);

export function InstallationSlack(props:Props){
  const [open,toggle]=useState(false);
  const value=props.d.installationSlack;
  return <details onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Lengths &amp; installation slack</summary>
    {open&&<Schedule key={JSON.stringify(value)} {...props}/>}
  </details>;
}

function Schedule({d,change}:Props){
  const rows=useMemo(()=>cableSchedule(d),[d]);
  const [dc,earth]=[d.installationSlack?.dc??0,d.installationSlack?.earth??0];
  const [inputs,set]=useState({dc:String(dc),earth:String(earth)});
  const [error,fail]=useState(false);
  const [colors,setColors]=useState(jacketDefaults);
  const [busy,setBusy]=useState('');
  const [downloadError,setError]=useState('');
  const valid=Object.values(inputs).every(v=>v!==''&&+v>=0&&+v<=1000);
  const extra={dc:+inputs.dc,earth:+inputs.earth};
  const changed=dc!==extra.dc||earth!==extra.earth;
  const pv=sum(rows.leads)+sum(rows.jumpers)+sum(rows.outputs),pe=sum(rows.earth);
  const dcTotal=requiredLength(pv,extra.dc),earthTotal=requiredLength(pe,extra.earth);
  const canExport=valid&&!busy&&Object.values(colors).every(v=>v.trim())&&pv+pe>0;
  async function download(format:'xlsx'|'pdf'){
    setBusy(format);setError('');
    try{
      const jackets={...colors};
      for(const key of Object.keys(jackets) as (keyof typeof colors)[])jackets[key]=colors[key].trim();
      const {downloadCables}=await import('./cableExport');
      await downloadCables(d.name,cableReport(rows,extra,jackets),extra,format);
    }catch{setError('Could not generate the cable schedule. Please retry.');}
    finally{setBusy('');}
  }
  function row(label:string,actual:number,required:number,key:string,cable?:CableRow){
    return <tr key={key}><th scope="row">{label}{cable&&<small style={{display:'block'}}>{cable.area} mm² · {cable.color??colors[cable.kind]}</small>}</th><td>{metres(actual)}</td><td>{valid?metres(required):'—'}</td></tr>;
  }
  function group(label:string,list:CableRow[],percent:number){
    if(!list.length)return null;
    return <tbody><tr><th colSpan={3}>{label}</th></tr>
      {list.map((v,i)=>row(v.name,v.actual,requiredLength(v.actual,percent),String(i),v))}</tbody>;
  }
  return <div className="slack-report">
    <form onSubmit={e=>{
      e.preventDefault();
      if(valid&&changed)fail(!change({...d,installationSlack:extra}));
    }}>
      <fieldset>{(['dc','earth'] as const).map(k=><label key={k}>{inputNames[k]}
        <input type="number" min="0" max="1000" step="any" required value={inputs[k]}
          onChange={e=>{fail(false);set({...inputs,[k]:e.target.value});}}/></label>)}</fieldset>
      <button type="submit" disabled={!valid||!changed}>Apply slack</button>
      {!valid?<small role="alert">Enter 0 to 1000% for each cable type.</small>:
        error?<small role="alert">Could not apply slack. Check drawing access.</small>:
        <small>{changed?'Preview · ':''}Actual is the 3D route. Required includes slack. All lengths in metres.</small>}
    </form>
    <details>
      <summary>Export colours</summary>
      <fieldset>
        {(['positive','negative','link','earth'] as const).map((key,i)=><label key={key}>
          {['DC positive','DC negative','Panel links','Earth'][i]}
          <input type="text" maxLength={30} value={colors[key]} onChange={e=>setColors({...colors,[key]:e.target.value})}/>
        </label>)}
      </fieldset>
      <small>Export defaults only. Individual cable colours take priority.</small>
    </details>
    <div style={{display:'flex',gap:6}}>
      <button type="button" disabled={!canExport} onClick={()=>download('xlsx')}>{busy==='xlsx'?'Preparing…':'Export Excel'}</button>
      <button type="button" disabled={!canExport} onClick={()=>download('pdf')}>{busy==='pdf'?'Preparing…':'Export PDF'}</button>
    </div>
    {downloadError&&<small role="alert">{downloadError}</small>}
    <small>Grouped by size and colour. Uses assigned sizes or drawing defaults.{changed?' Includes preview slack.':''}</small>
    <table aria-label="Cable length totals"><thead><tr><th>Totals</th><th>Actual</th><th>Required</th></tr></thead>
      <tbody aria-live="polite">{row('DC',pv,dcTotal,'dc')}{row('Earth',pe,earthTotal,'earth')}
        {row('All',pv+pe,dcTotal+earthTotal,'all')}</tbody>
    </table>
    <div className="slack-scroll">
      <table aria-label="Individual cable lengths">
        <thead><tr><th>Cable</th><th>Actual</th><th>Required</th></tr></thead>
        {group('DC leads',rows.leads,extra.dc)}
        {group('Combiner outputs',rows.outputs,extra.dc)}
        {group('Earth sections',rows.earth,extra.earth)}
        {group('Panel links',rows.jumpers,extra.dc)}
      </table>
    </div>
    {pv+pe===0&&<small>No routed cables yet.</small>}
    {!!rows.outputs.length&&<small>Both combiner poles follow the same modelled route.</small>}
    {!!rows.jumpers.length&&<small>DC includes panel links, even if supplied with modules.</small>}
  </div>;
}
