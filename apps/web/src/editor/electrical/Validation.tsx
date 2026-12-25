import {inverterName} from '../../../../api/src/drawings/inverterName';
import {useState} from 'react';
import {ratingError,reference,type Ratings} from '../../../../api/src/drawings/ratings';
import type {Drawing} from '../model';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {CircuitReview,InverterReview,type ReviewActions} from './PathReview';
import {ConnectionTotals} from './Capacity';
import {shadeChecks} from './checks';
import {trackerCount} from '../../../../api/src/drawings/topology';
import {kw,severityOf,type Sizing} from '../sizing';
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
    for(const [key] of fields)if(form.has(key)&&form.get(key)!=='')ratings[key]=Number(form.get(key));
    const error=ratingError(ratings);
    if(error)return message(error);
    change({...d,equipment:undefined,ratings});
  }}>
    <h2>Electrical ratings</h2>{d.equipment&&<p>Applying manual ratings replaces the catalog selection with a custom profile.</p>}
    <p>One module and inverter profile applies to this drawing. Use datasheet values. Blank fields skip checks.</p>
    <h3>Module · STC</h3>
    {inputs(fields.slice(0,8))}
    {d.equipment?.dcInputs?<><h3>Optimizer inverter · {d.equipment.dcInputs} DC inputs</h3>
      <p>{d.equipment.dcMinV}–{d.equipment.dcOperatingMaxV} V operating · {d.equipment.dcTotalA} A total DC input</p>
      {inputs(fields.slice(8,11))}</>:<><h3>Inverter · {trackerCount(d)} MPPTs</h3>
    {d.equipment?.mpptImp||d.equipment?.mpptIsc?<small>Catalog limits by MPPT (A) · Imp {d.equipment.mpptImp?.join(' / ')??r.maxImp} · Isc {d.equipment.mpptIsc?.join(' / ')??r.maxIsc}. Manual ratings below use the lowest limit for all trackers.</small>:<small>Current limits apply to each tracker.</small>}
    {inputs(fields.slice(8))}</>}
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
export function Validation({preview,shade,locate,drawing:d,change,report,layout,open,showRatings,engineering,disabled,act,...actions}:Props&ReviewProps&ReviewActions&{
  preview:()=>void;shade?:Map<string,number>;locate:(ids:string[])=>void;engineering:()=>void;report:Sizing;open:(id:string)=>void;showRatings:()=>void
}) {
  const {r,rows,inverters,range}=report;
  const checks=electricalReport(d,report);
  const findings=[...checks.findings,...shadeChecks(report,shade)];
  const c=checks.capacity;
  if(c.free.length||c.loose.length)findings.push({level:'Review',severity:'Recommendation',
    text:'Preview compatible assignments for '+(c.free.length+c.loose.length)+' disconnected or unassigned panels.',
    fix:'Open Electrical → Strings & MPPTs. Review the preview before applying.'});
  const [filter,setFilter]=useState('All');
  const passed=rows.filter(row=>row.n&&row.inv>=0&&row.cold!=null&&row.hot!=null&&row.upper!=null&&range?.thermal&&r.systemV&&
    !row.issues.some(f=>f.unit==='V'||f.level==='Limit'||f.text.includes('system voltage'))&&
    !findings.some(f=>f.stringId===row.s.id&&f.unit==='V'));
  const ordered=findings.slice().sort((a,b)=>{
    const order=['Critical','Error','Warning','Recommendation','Not verified','Passed'];
    return order.indexOf(severityOf(a))-order.indexOf(severityOf(b));
  });
  const count=findings.filter(f=>f.level==='Limit').length;
  return <div className="report validation">
    <h2>Validation center</h2>
    <nav className="path-nav" aria-label="Electrical review">
      {(['Checks','Trace circuits','Find inverter'] as const).map(v=><button key={v} aria-pressed={actions.view===v} onClick={()=>actions.choose(v)}>{v}</button>)}
      <button className="apply" onClick={engineering}>Electrical engineering</button>
    </nav>
    {actions.view==='Trace circuits'?<CircuitReview {...actions} d={d} report={checks} change={change} open={open} locate={locate} disabled={disabled}/>:
      actions.view==='Find inverter'?<InverterReview d={d} disabled={disabled} previewInverter={actions.previewInverter}/>:<>
    <p>Design screening only. Missing inputs remain unchecked.</p>
    <LayoutReview drawing={d} change={change} layout={layout} disabled={disabled} act={act}/>
    <h3>Electrical findings · {count} limit violations</h3>
    <div className="check-filters">{['All','Critical','Error','Warning','Recommendation','Not verified','Passed'].map((key,i)=><button key={key} aria-pressed={filter===key}
      onClick={()=>setFilter(key)}>{['','🔴 ','🟠 ','🟡 ','🔵 ','⚪ ','🟢 '][i]}{key} ({key==='Passed'?passed.length:findings.filter(f=>!i||severityOf(f)===key).length})</button>)}</div>
    <div className="validation-heading"><h2>Electrical sizing</h2><button onClick={showRatings}>Edit ratings</button></div>
    <p>{!d.ratings?'Synthetic reference ratings':fields.every(([key])=>r[key]===example[key])?'Synthetic example ratings':'Drawing ratings'} · {r.watts} W modules · {r.acKw} kW inverters · {d.equipment?.dcInputs?d.equipment.dcInputs+' DC inputs':trackerCount(d)+' MPPTs'}</p>
    <div className="sizing-stats">
      <div>Installed DC<b>{number(kw(d.panels,d),3)} kWp</b></div>
      <div>Connected DC<b>{number(c.connectedDc,3)} kWp</b></div>
      <div>AC rating<b>{number(c.installedAc)} kW</b></div>
      <div>Connected DC/AC<b>{number(c.connectedRatio)}</b></div>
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
    <ConnectionTotals c={c}/>
    {filter==='Passed'&&passed.map(r=><p key={r.s.id}>🟢 Passed · {r.s.name} · STC and thermal voltage checks within the entered limits. Other checks remain separate.</p>)}
    {ordered.filter(f=>filter==='All'||filter===severityOf(f)).map((f,i)=><div className={'finding '+f.level} key={i}>
      <b data-grade={severityOf(f)}>{severityOf(f)}</b><span className="check-detail">{f.text}
        {(f.actual!=null||f.fix||f.source)&&<details><summary>{f.actual==null?'Details':'View calculation'}</summary>
          {f.actual!=null&&f.limit!=null&&<p>Actual {number(f.actual,3)} {f.unit} · Limit {number(f.limit,3)} {f.unit} · Difference {number(f.actual-f.limit,3)} {f.unit}</p>}
          {f.source&&<p>Source · {f.source}</p>}
          <p>{f.fix??(f.level==='Limit'?'Check the connected equipment and reduce the load before issue.':'Review operating current and possible clipping against manufacturer limits.')}</p>
        </details>}</span>{f.severity==='Recommendation'?<button disabled={disabled} onClick={preview}>Preview fix</button>:f.stringId?<button onClick={()=>open(f.stringId!)}>Inspect</button>:
        report.findings.includes(f)||f.text.includes('ratings')&&f.text.includes('datasheet')?
          <button onClick={showRatings}>View ratings</button>:<button onClick={engineering}>Review in engineering</button>}
      {(f.strings?.length||f.stringId)&&<button onClick={()=>locate(rows.filter(r=>f.strings?.includes(r.s.id)||f.stringId===r.s.id).flatMap(r=>r.s.panels))}>Highlight</button>}
    </div>)}
    {!findings.length&&<p>{rows.length?'No exceptions in the electrical checks performed.':'No strings to evaluate.'}</p>}
    <h3>String sizing · STC</h3>
    <div className="results"><table><thead><tr>{['String','Modules','kWp','Voc (V)','Vmp (V)','Imp (A)','Isc (A)','Input'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{rows.map(({s,n,power,voc,vmp,imp,isc,inv})=><tr key={s.id}>
        <td><button onClick={()=>open(s.id)}>{s.name}</button></td><td>{n}</td><td>{number(power,3)}</td>
        {[voc,vmp,imp,isc].map((v,i)=><td key={i}>{n?number(v):'—'}</td>)}
        <td>{inv<0?'Unassigned':inverterName(d,inv)+(d.equipment?.dcInputs?' / DC input ':' / MPPT '+s.mppt+' / P')+(s.port??1)}</td>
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
    <h3>{d.equipment?.dcInputs?'DC input allocation · Optimizer output unverified':'MPPT allocation and validation'}</h3>
    {inverters.map(v=><div key={v.id}><p><strong>{v.name}</strong> · {number(v.power,3)} kWp · DC/AC {number(v.ratio)}</p>
      <div className="results"><table><thead><tr><th>{d.equipment?.dcInputs?'DC bus':'MPPT'}</th><th>Inputs</th><th>Strings</th><th>Total Imp (A)</th><th>Total Isc (A)</th><th>Current checks</th></tr></thead>
      <tbody>{v.inputs.map(input=><tr key={input.mppt}><td>{input.mppt}</td><td>{input.limit.sockets.map(s=><div key={s.name}>{s.name} · {s.imp??'—'} / {s.isc??'—'} A</div>)}</td><td>{input.group.map(g=>g.s.name).join(', ')||'Free'}</td>
        <td>{number(input.imp)}</td><td>{number(input.isc)}</td><td>{!input.group.length?'—':input.issues.some(f=>f.unit==='A')?'Review':!input.limit.maxImp||!input.limit.maxIsc||
          input.limit.sockets.some(p=>(!p.imp||!p.isc)&&input.group.some(r=>(r.s.port??1)===p.port))?'Incomplete':'Within limits'}</td>
      </tr>)}</tbody></table></div></div>)}
    </>
    }
    <p>Screening only. Verify equipment data, local design factors, protection, cable sizing and site conditions separately.</p>
  </div>;
}
