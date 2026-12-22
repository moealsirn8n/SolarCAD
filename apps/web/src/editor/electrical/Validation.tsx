import {inverterName} from '../../../../api/src/drawings/inverterName';
import {useState} from 'react';
import {ratingError,reference,type Ratings} from '../../../../api/src/drawings/ratings';
import type {Drawing} from '../model';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {kw,type Sizing} from '../sizing';
import {LayoutReview,type ReviewProps} from '../validation/LayoutReview';

type Props={drawing:Drawing;change:(next:Drawing)=>boolean;message:(value:string)=>void};
const example:Ratings={...reference,imp:12.195,systemV:1000,vocCoeff:-.28,vmpCoeff:-.35,
  minMppt:200,maxMppt:850,maxImp:16,maxIsc:20,maxKw:15};
const number=(n?:number,digits=2)=>n===undefined?'—':n.toFixed(digits);
const fields:[keyof Ratings,string][]=[
  ['watts','Rated power (W)'],['voc','Voc (V)'],['vmp','Vmp (V)'],['imp','Imp (A)'],['isc','Isc (A)'],
  ['vocCoeff','Voc (%/°C)'],['vmpCoeff','Vmp (%/°C)'],['systemV','Max system voltage (V DC)'],
  ['acKw','AC rating (kW)'],['maxKw','PV max (kWp)'],['maxV','DC max (V)'],
  ['minMppt','MPPT min (V)'],['maxMppt','MPPT max (V)'],['maxImp','MPPT Imp (A)'],['maxIsc','MPPT Isc (A)']
];
export function RatingEditor({drawing:d,change,message}:Props) {
  const r=d.ratings??reference;
  function inputs(entries:typeof fields){
    return <div className="rating-grid">{entries.map(([key,label])=>{
      const coeff=key.endsWith('Coeff');
      return <label key={key}>{label}<input name={key} type="number" step="any" min={coeff?-1:.001} max={coeff?0:100000}
        required={key in reference} defaultValue={r[key]} placeholder="Unknown"/></label>;
    })}</div>;
  }
  return <form className="ratings" key={JSON.stringify(r)} onSubmit={e=>{
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const ratings={...reference};
    for(const [key] of fields)if(form.get(key)!=='')ratings[key]=Number(form.get(key));
    const error=ratingError(ratings);
    if(error)return message(error);
    change({...d,equipment:undefined,ratings});
  }}>
    <h2>Electrical ratings</h2>{d.equipment&&<p>Applying manual ratings replaces the catalog selection with a custom profile.</p>}
    <p>One module and inverter profile applies to this drawing. Use datasheet values. Blank fields skip checks.</p>
    <h3>Module · STC</h3>
    {inputs(fields.slice(0,8))}
    <h3>Inverter · {d.equipment?.trackers??2} MPPTs</h3>
    {d.equipment?.mpptImp||d.equipment?.mpptIsc?<small>Catalog limits by MPPT (A) · Imp {d.equipment.mpptImp?.join(' / ')??r.maxImp} · Isc {d.equipment.mpptIsc?.join(' / ')??r.maxIsc}. Manual ratings below use the lowest limit for all trackers.</small>:<small>Current limits apply to each tracker.</small>}
    {inputs(fields.slice(8))}
    <button className="apply">Apply ratings</button>
    <button type="button" onClick={()=>change({...d,equipment:undefined,ratings:undefined})}>Restore reference</button>
    <p>For testing only, load synthetic ratings and cell temperatures of −10 and 70 °C.</p>
    <button type="button" onClick={()=>change({...d,equipment:undefined,ratings:example,climate:{coldC:-10,hotC:70}})}>Load example values</button>
  </form>;
}
export function StringReadout({row}:{row:Sizing['rows'][number]}) {
  return <div className="string-readout">
    <b>Voc {number(row.voc)} V · Vmp {number(row.vmp)} V</b>
    <div>Imp {number(row.imp)} A · Isc {number(row.isc)} A</div>
    <div>Cold Voc {number(row.cold)} V</div>
    <div>Hot Vmp {number(row.hot)} V · Cold Vmp {number(row.upper)} V</div>
    {row.issues.map(issue=><div className="rating-alert" key={issue.text}>{issue.text}</div>)}
  </div>;
}
export function Validation({drawing:d,change,report,layout,open,showRatings,engineering,disabled,act}:Props&ReviewProps&{
  engineering:()=>void;report:Sizing;open:(id:string)=>void;showRatings:()=>void
}) {
  const {r,rows,inverters,range}=report;
  const {findings}=electricalReport(d,report);
  const [filter,setFilter]=useState('All');
  const connected=inverters.reduce((total,i)=>total+i.power,0);
  const ac=d.inverters.length*r.acKw;
  const count=findings.filter(f=>f.level==='Limit').length;
  return <div className="report validation">
    <h2>Validation center</h2>
    <button className="apply" onClick={engineering}>Electrical engineering</button>
    <p>Design screening only. Missing inputs remain unchecked.</p>
    <LayoutReview drawing={d} change={change} layout={layout} disabled={disabled} act={act}/>
    <h3>Electrical findings · {count} limit violations</h3>
    <div className="check-filters">{['All','Limit','Review','Missing'].map((key,i)=><button key={key} aria-pressed={filter===key}
      onClick={()=>setFilter(key)}>{['All','Error','Warning','Unknown'][i]} ({findings.filter(f=>!i||f.level===key).length})</button>)}</div>
    <div className="validation-heading"><h2>Electrical sizing</h2><button onClick={showRatings}>Edit ratings</button></div>
    <p>{!d.ratings?'Synthetic reference ratings':fields.every(([key])=>r[key]===example[key])?'Synthetic example ratings':'Drawing ratings'} · {r.watts} W modules · {r.acKw} kW inverters · {d.equipment?.trackers??2} MPPTs</p>
    <div className="sizing-stats">
      <div>Installed DC<b>{number(kw(d.panels,d),3)} kWp</b></div>
      <div>Connected DC<b>{number(connected,3)} kWp</b></div>
      <div>AC rating<b>{number(ac)} kW</b></div>
      <div>Connected DC/AC<b>{ac?number(connected/ac):'—'}</b></div>
    </div>
    <h3>Design temperatures</h3>
    <form key={JSON.stringify(d.climate)} className="climate" onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      change({...d,climate:{coldC:Number(data.get('cold')),hotC:Number(data.get('hot'))}});
    }}>
      <label>Cold module temperature (°C)<input name="cold" type="number" min="-100" max="25" required step="any" defaultValue={d.climate?.coldC}/></label>
      <label>Hot module temperature (°C)<input name="hot" type="number" min="25" max="120" required step="any" defaultValue={d.climate?.hotC}/></label>
      <button className="apply">Set design temperatures</button>
      {d.climate&&<button type="button" onClick={()=>change({...d,climate:undefined})}>Remove temperature assumptions</button>}
    </form>
    <p>Use cell temperatures. Voltage estimates use linear coefficients relative to 25 °C. A dash means a result is unavailable.</p>
    {range&&<p className="range"><strong>Voltage window · {range.min<=range.max?range.min+'–'+range.max+' modules in series':'No feasible string length'}</strong><br/>
      {range.thermal?'Includes temperature adjustments.':'Preliminary only. Missing thermal inputs use STC voltages.'} {r.systemV?'':'Module system limit unchecked.'} Current and power limits are checked separately.</p>}
    {findings.filter(f=>filter==='All'||filter===f.level).map((f,i)=><div className={'finding '+f.level} key={i}>
      <b>{f.level}</b><span>{f.text}</span>{f.stringId?<button onClick={()=>open(f.stringId!)}>Inspect</button>:
        report.findings.includes(f)||f.text.includes('ratings')&&f.text.includes('datasheet')?
          <button onClick={showRatings}>View ratings</button>:<button onClick={engineering}>Review in engineering</button>}
    </div>)}
    {!findings.length&&<p>{rows.length?'No exceptions in the electrical checks performed.':'No strings to evaluate.'}</p>}
    <h3>String sizing · STC</h3>
    <div className="results"><table><thead><tr>{['String','Modules','kWp','Voc (V)','Vmp (V)','Imp (A)','Isc (A)','Input'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{rows.map(({s,n,power,voc,vmp,imp,isc,inv})=><tr key={s.id}>
        <td><button onClick={()=>open(s.id)}>{s.name}</button></td><td>{n}</td><td>{number(power,3)}</td>
        {[voc,vmp,imp,isc].map((v,i)=><td key={i}>{n?number(v):'—'}</td>)}
        <td>{inv<0?'Unassigned':inverterName(d,inv)+' / MPPT '+s.mppt+' / P'+(s.port??1)}</td>
      </tr>)}</tbody></table></div>
    <h3>Temperature-adjusted string voltages</h3>
    <div className="results"><table><thead><tr><th>String</th><th>Cold Voc (V)</th><th>Hot Vmp (V)</th><th>Cold Vmp (V)</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.s.id}><td>{row.s.name}</td>{[row.cold,row.hot,row.upper].map((v,i)=><td key={i}>{number(v,3)}</td>)}</tr>)}</tbody>
    </table></div>
    <h3>Structure panel allocation</h3>
    <div className="results"><table><thead><tr><th>Structure</th><th>Panels</th><th>Assigned</th><th>Unassigned</th><th>DC kWp</th></tr></thead>
      <tbody>{d.structures?.map(s=>{
        const panels=d.panels.filter(p=>p.structureId===s.id),assigned=panels.filter(p=>d.strings.some(row=>row.panels.includes(p.id))).length;
        return <tr key={s.id}><td>{s.name}</td><td>{panels.length}</td><td>{assigned}</td><td>{panels.length-assigned}</td><td>{kw(panels,d).toFixed(3)}</td></tr>;
      })}</tbody></table></div>
    <h3>MPPT allocation and validation</h3>
    {inverters.map(v=><div key={v.id}><p><strong>{v.name}</strong> · {number(v.power,3)} kWp · DC/AC {number(v.ratio)}</p>
      <div className="results"><table><thead><tr><th>MPPT</th><th>Inputs</th><th>Strings</th><th>Total Imp (A)</th><th>Total Isc (A)</th><th>Current checks</th></tr></thead>
      <tbody>{v.inputs.map(input=><tr key={input.mppt}><td>{input.mppt}</td><td>{input.limit.ports}</td><td>{input.group.map(g=>g.s.name).join(', ')||'Free'}</td>
        <td>{number(input.imp)}</td><td>{number(input.isc)}</td><td>{!input.group.length?'—':input.issues.length?'Review':!input.limit.maxImp||!input.limit.maxIsc?'Incomplete':'Within limits'}</td>
      </tr>)}</tbody></table></div></div>)}
    <p>Screening only. Verify equipment data, local design factors, protection, cable sizing and site conditions separately.</p>
  </div>;
}
