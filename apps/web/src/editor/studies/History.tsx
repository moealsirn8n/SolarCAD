import {useState} from 'react';
import {historyUrl,powerMonths} from '../../../../api/src/drawings/history';
import {months,type Inputs,type Weather} from '../../../../api/src/drawings/yield';
import {call} from '../../session';

export function History({input:i,update,id,saved}:{input:Inputs;update:(v:Inputs)=>void;id:string;saved:boolean}){
  const [year,Y]=useState(new Date().getUTCFullYear()-2),[offset,O]=useState('');
  const [pending,start]=useState(false),[error,fail]=useState('');
  const [draft,set]=useState<{key:string;weather:Weather[]}>();
  const max=new Date().getUTCFullYear()-1;
  const {latitude,longitude}=i;
  const q={latitude,longitude,year,offset:+offset};
  const key=JSON.stringify(q);
  const valid=Number.isInteger(year)&&year>=1984&&year<=max&&offset!==''&&+offset>=0&&+offset<=60&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180;
  const rows=valid&&draft?.key===key?draft.weather:undefined;
  async function load(file?:File){
    start(true);fail('');set(undefined);
    try{
      if(file&&file.size>1000000)throw Error('Use daily JSON under 1 MB.');
      const weather=file?powerMonths(q,JSON.parse(await file.text()),q.offset):
        (await call<{weather:Weather[]}>('drawings/'+id+'/analysis/weather/power?'+new URLSearchParams({
          latitude:String(latitude),longitude:String(longitude),year:String(year),offset
        }))).weather;
      set({key,weather});
    }catch(e){fail(e instanceof SyntaxError?'Invalid JSON. Use a NASA POWER daily file.':(e as Error).message);}
    finally{start(false);}
  }
  return <details className="study-card">
    <summary>Historical weather · NASA POWER</summary>
    <p>Load sends the displayed site coordinates and year to NASA POWER. Daily data are aggregated by month. You can also import a downloaded JSON file locally.</p>
    <div className="sun-pair">
      <label>History year<input type="number" value={year||''} onChange={e=>Y(+e.target.value)}/></label>
      <label>Cell offset (°C)<input type="number" step="any" value={offset} onChange={e=>O(e.target.value)}/></label>
    </div>
    <p>Enter the assumed rise above mean daily maximum air temperature, 0–60 °C. This estimates daytime cell temperature. Use a complete year from 1984 to {max}.</p>
    <div className="sun-actions">
      <button type="button" disabled={!saved||!valid||pending} onClick={()=>load()}>{pending?'Reading…':'Load weather'}</button>
      {valid&&<><a href={historyUrl(q)} target="_blank" rel="noreferrer">Daily JSON ↗</a>
      <label className="sun-upload">Import JSON<input type="file" accept=".json" disabled={pending} onChange={e=>{
        const f=e.target.files?.[0];e.target.value='';if(f)void load(f);
      }}/></label></>}
    </div>
    {!saved&&<small>Save the drawing to enable online loading.</small>}
    {error&&<p role="alert">{error}</p>}
    {rows&&<><table><thead><tr><th>Month</th><th>GHI</th><th>Diffuse %</th><th>Cell °C</th></tr></thead>
      <tbody>{rows.map((r,j)=><tr key={j}><td>{months[j]}</td><td>{r.ghi}</td><td>{r.diffuse}</td><td>{r.cell}</td></tr>)}</tbody></table>
      <button type="button" className="sun-primary" onClick={()=>{
        update({...i,year,weather:rows,source:'NASA POWER RE · '+year+' · '+latitude.toFixed(4)+', '+longitude.toFixed(4)+' · Tmax + '+q.offset+' °C'});
        set(undefined);
      }}>Apply historical weather</button></>}
  </details>;
}
