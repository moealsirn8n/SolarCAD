import {FlowInputs,FlowResults} from './FlowStudy';
import {useEffect,useRef,useState} from 'react';
import {type Run,type Weather,type Inputs,months,scope} from '../../../../api/src/drawings/yield';
import {validZone} from './useStudy';
import {History} from './History';
import {CompareRuns} from './CompareRuns';
import {ReferenceStudy} from './ReferenceStudy';
import {Geo,type StudyProps} from './SolarStudy';
import {uid} from '../model';
import {call,scopedFetch} from '../../session';

const fmt=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const number=(n:number)=>Number.isFinite(n)?n:'';
async function put(path:string,body:unknown){
  const response=await scopedFetch('/api/v1/'+path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error?.message??data.message??'Could not save the run.');
  return data as Run;
}
function download(file:string,data:string){
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));
  link.href=url;link.download=file;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const fields:[keyof Pick<Inputs,'year'|'gamma'|'efficiency'|'loss'|'albedo'|'ac'>,string,number,number][]=[
  ['year','Year',1900,2100],['ac','AC limit (kW)',.001,1000000],['efficiency','Efficiency (%)',1,100],
  ['loss','Other loss (%)',0,100],['gamma','Power (%/°C)',-1,0],['albedo','Albedo',0,1]
];
const weatherKeys=['ghi','diffuse','cell'] as const;
function sameInputs(a:Inputs,b:Inputs){
  // JSONB may reorder property keys.
  const stable=(v:Inputs)=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
    Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
  return stable(a)===stable(b);
}
function weatherCSV(values:Weather[]){
  return ['month,ghi_kwh_m2_day,diffuse_percent,cell_c',...values.map((x,i)=>[i+1,x.ghi,x.diffuse,x.cell].join(','))].join('\n');
}
function parseCSV(text:string){
  const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(rows.length===13&&rows[0].toLowerCase().startsWith('month,'))rows.shift();
  if(rows.length!==12)throw Error('Use the 12 monthly rows from the CSV template.');
  return rows.map((line,i)=>{
    const parts=line.split(',');
    const [month,ghi,diffuse,cell]=parts.map(Number);
    if(parts.length!==4||parts.some(v=>!v.trim()||!Number.isFinite(+v))||month!==i+1||ghi<0||ghi>15||diffuse<0||diffuse>100||cell< -80||cell>120)
      throw Error('Check month, daily GHI, diffuse fraction and cell temperature for '+months[i]+'.');
    return {ghi,diffuse,cell};
  });
}
export function Analysis({input:i,update,zone,id,d,dirty,version,save,saving,readOnly,origin,switchView,maps,compareRuns}:StudyProps&{compareRuns:boolean;maps:()=>void;origin:string;switchView:(analysis:boolean)=>void}){
  const locationReady=origin!=='Loading site…'&&validZone(i.timezone);
  const [runs,list]=useState<Run[]>([]),[selected,select]=useState(''),[compare,against]=useState('');
  const [name,rename]=useState('Base case'),[busy,wait]=useState(false),[error,fail]=useState(''),[archived,show]=useState(false);
  const previous=useRef({body:'',job:''});
  const path='drawings/'+id+'/analysis';
  const current=runs.find(r=>r.id===selected)??runs.find(r=>!r.archived);
  const other=runs.find(r=>r.id===compare&&r!==current);
  const result=current?.result;
  const max=Math.max(1,...[...result?.monthly??[],...other?.result.monthly??[]].map(m=>m.ac));
  useEffect(()=>{
    if(!version)return;
    let live=true;
    call<Run[]>(path).then(items=>{
      if(!live)return;
      list(items);
      if(compareRuns)against(items.filter(r=>!r.archived)[1]?.id??'');
    }).catch(()=>{if(live)fail('Unable to open run history.');});
    return ()=>{live=false;};
  },[path,version]);
  async function run(){
    const body={name:name.trim(),inputs:i,version},key=JSON.stringify(body);
    if(previous.current.body!==key)previous.current={body:key,job:uid()};
    wait(true);fail('');
    try{
      const item=await put(path+'/'+previous.current.job,body);
      previous.current={body:'',job:''};
      list(old=>[item,...old.filter(r=>r.id!==item.id)]);select(item.id);
      if(current&&!current.archived)against(current.id);
    }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  async function manage(r:Run,archive:boolean){
    const next=archive?r.name:prompt('Run name',r.name)?.trim();
    if(!next)return;
    wait(true);
    try{
      const item=await put(path+'/'+r.id+'/manage',{name:next,archived:archive?!r.archived:r.archived});
      list(runs.map(x=>x.id===item.id?item:x));
      if(item.archived){select('');against('');}
    }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  function editWeather(m:number,k:keyof Weather,n:number){
    update({...i,source:i.source.startsWith('Synthetic')?'Edited example · verify source':i.source.startsWith('NASA POWER')?'Edited · '+i.source:i.source,weather:i.weather.map((row,index)=>index===m?{...row,[k]:n}:row)});
  }
  return <section className="study analysis">
    <div className="sun-bar"><b>Energy analysis</b><button onClick={()=>switchView(false)}>← 3D site</button>
      <span>{d.panels.length} modules · {version?'Drawing v'+version:'New drawing'}{dirty?' · Unsaved':''}</span>
      {readOnly?<span>Read only</span>:!version||dirty?<button className="sun-primary" disabled={saving} onClick={save}>Save drawing for analysis</button>:
      <button form="yield" className="sun-primary" disabled={busy||saving||!d.panels.length||!locationReady}>{busy?'Calculating…':previous.current.body?'Retry simulation':'Run simulation'}</button>}
    </div>
    <aside>
      <form id="yield" onSubmit={ev=>{ev.preventDefault();if(locationReady&&!readOnly&&!dirty&&version&&!busy&&d.panels.length)void run();}}>
        <fieldset disabled={busy}>
          <h3>Scenario</h3>
          <label>Run name<input required maxLength={120} value={name} onChange={e=>rename(e.target.value)}/></label>
          <FlowInputs input={i} update={update} d={d}/>
          <p>{origin}</p><Geo input={i} update={update} zone={zone}/>
          <div className="sun-pair">{fields.map(([k,label,min,max])=><label key={k}>{label}
            <input type="number" required min={min} max={max} step={k==='year'?1:'any'} value={number(i[k])} onChange={e=>update({...i,[k]:e.target.valueAsNumber})}/></label>)}</div>
          <label className="sun-check"><input type="checkbox" checked={i.obstacles} onChange={e=>update({...i,obstacles:e.target.checked})}/>Include obstacles and parapets</label>
          <History input={i} update={update} id={id} saved={!!version}/>
          <h3>Monthly weather</h3>
          <label>Weather source<input required maxLength={120} value={i.source} onChange={e=>update({...i,source:e.target.value})}/></label>
          <p>Daily horizontal irradiation in kWh/m², diffuse share and representative daytime cell temperature. Example data are synthetic.</p>
          <div className="sun-actions"><button type="button" onClick={()=>download('solarcad-weather.csv',weatherCSV(i.weather))}>CSV template</button>
            <label className="sun-upload">Import CSV<input type="file" accept=".csv" onChange={async e=>{
              const file=e.target.files?.[0];e.target.value='';
              if(!file)return;
              try{if(file.size>64000)throw Error('CSV exceeds 64 KB.');
                update({...i,weather:parseCSV(await file.text()),source:file.name.slice(0,120)});fail('');
              }catch(e){fail((e as Error).message);}
            }}/></label></div>
          <table><thead><tr><th></th><th>GHI</th><th>Dif. %</th><th>Cell °C</th></tr></thead>
            <tbody>{i.weather.map((row,m)=><tr key={m}><td>{months[m]}</td>{weatherKeys.map(k=><td key={k}><input type="number" step="any" required min={k==='cell'?-80:0} max={k==='ghi'?15:k==='cell'?120:100}
              aria-label={months[m]+' '+k} value={number(row[k])} onChange={e=>editWeather(m,k,e.target.valueAsNumber)}/></td>)}</tr>)}</tbody></table>
        </fieldset>
      </form>
    </aside>
    <div className="sun-report">
      {error&&<p role="alert">{error}</p>}
      {!d.panels.length&&<p>Place modules in 2D Layout to run a study.</p>}
      <div className="sun-actions">
        <label>Saved run<select value={current?.id??''} onChange={e=>select(e.target.value)}>{runs.filter(r=>archived||!r.archived).map(r=><option key={r.id} value={r.id}>{r.name} · v{r.version}{r.archived?' · Archived':''}</option>)}</select></label>
        {compareRuns&&runs.filter(r=>!r.archived).length<2&&<p>Save another simulation to compare layouts.</p>}
        <label>Compare with<select value={other?.id??''} onChange={e=>against(e.target.value)}><option value="">None</option>
          {runs.filter(x=>x!==current&&!x.archived).map(r=><option key={r.id} value={r.id}>{r.name} · v{r.version}</option>)}</select></label>
        <label className="sun-check"><input type="checkbox" checked={archived} onChange={e=>{show(e.target.checked);select('');}}/>Show archived</label>
      </div>
      {current&&result?<><h2>{current.name} <small>{result.method} · v{current.version} · {new Date(current.created).toLocaleString()}</small></h2>
        <p>{result.method==='SC-Y2'?'Production estimate for electrically connected strings.':'Preliminary potential for all installed panels, including any without a connection.'} Recalculate after design changes.</p>
        {(dirty||current.version!==version||!sameInputs(current.inputs,i))&&<p>Saved result. The current drawing or input form may differ. Use the saved assumptions below to reproduce the scenario.</p>}
        <div className="sun-stats">{[['Annual AC',fmt(result.ac)+' kWh'],['Specific yield',fmt(result.specific)+' kWh/kWp'],['Performance ratio',result.pr==null?'—':fmt(100*result.pr)+'%'],['Clipping',fmt(result.clipping)+' kWh'],['DC shade loss',fmt(result.shadeLoss)+' kWh']].map(([key,value])=><div key={key}>{key}<strong>{value}</strong></div>)}</div>
        {other&&<CompareRuns key={current.id+other.id} id={id} a={current} b={other} same={sameInputs(current.inputs,other.inputs)}/>}
        <ReferenceStudy key={current.id} run={current} download={download}/>
        <h3>Monthly AC energy · kWh</h3>
        {other&&<p>Gold · {other.name} · {fmt(other.result.ac)} kWh · Difference {fmt(result.ac-other.result.ac)} kWh
          {weatherCSV(current.inputs.weather)!==weatherCSV(other.inputs.weather)&&' · Different weather profiles'}</p>}
        <div className="sun-chart">{result.monthly.map((m,j)=><div key={m.month}>
          <b>{fmt(m.ac)}</b><div><i style={{height:100*m.ac/max+'%'}}/>{other&&<i style={{height:100*other.result.monthly[j].ac/max+'%'}}/>}</div>{m.month}</div>)}</div>
        <div className="sun-actions">
          <button disabled={dirty||current.version!==version||!result.panels} title="Requires the same saved drawing revision" onClick={()=>{
            update(current.inputs);maps();switchView(false);
          }}>View annual maps</button>
          <button onClick={()=>{update(current.inputs);rename(current.name.slice(0,110)+' copy');}}>Use saved inputs</button>
          <button onClick={()=>download('yield-'+current.id+'.json',JSON.stringify(current,null,2))}>Export JSON</button>
          <button onClick={()=>download('monthly-'+current.id+'.csv',['month,dc_kwh,ac_kwh,poa_kwh_m2,clipping_kwh,shade_dc_kwh',...result.monthly.map(m=>[m.month,m.dc,m.ac,m.poa,m.clipping,m.shadeLoss].join(','))].join('\n'))}>Monthly CSV</button>
          {!readOnly&&<><button disabled={busy} onClick={()=>manage(current,false)}>Rename run</button><button disabled={busy} onClick={()=>manage(current,true)}>{current.archived?'Restore run':'Archive run'}</button></>}
        </div>
        <FlowResults run={current} other={other}/>
        <details><summary>Saved assumptions · {current.inputs.source}</summary>
          <p>{current.inputs.latitude}, {current.inputs.longitude} · {current.inputs.timezone} · {current.inputs.year} · {result.panels} modules · {fmt(result.kw)} kWp</p>
          <p>{current.inputs.obstacles?'With':'Without'} obstacles and parapets · {fields.slice(1).map(([k,label])=>label+' '+current.inputs[k]).join(' · ')}</p>
          {current.inputs.flow&&<pre>{JSON.stringify(current.inputs.flow,null,2)}</pre>}
          <pre>{weatherCSV(current.inputs.weather)}</pre>
        </details>
        <details><summary>Monthly production and losses</summary>
          <table><thead><tr>{['Month','POA kWh/m²','DC kWh','AC kWh','Clipping kWh','Shade DC kWh'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{result.monthly.map(m=><tr key={m.month}><td>{m.month}</td>{[m.poa,m.dc,m.ac,m.clipping,m.shadeLoss].map((n,j)=><td key={j}>{fmt(n)}</td>)}</tr>)}</tbody></table>
        </details>
      </>:<><h2>Start a production study</h2>
        <p>Verify the coordinates, AC capacity and monthly weather in the left panel. Save the drawing, then choose Run simulation.</p>
        <p>For an obstruction comparison, run a second case with the same inputs and turn off obstacles and parapets. Both cases include shading between rows.</p></>}
      <p>{result?.scope??scope}</p>
    </div>
  </section>;
}
