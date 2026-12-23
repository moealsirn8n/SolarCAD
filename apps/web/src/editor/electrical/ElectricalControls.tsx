import {inverterName} from '../../../../api/src/drawings/inverterName';
import {equipmentName} from '../model';
import {wireColor} from './wireColors';
import {Key,green,gold,blue} from '../workspace/RibbonTools';
import { StringReadout } from './Validation';
import { adjusted,kw,type Sizing } from '../sizing';
import {useState} from 'react';
import type {Drawing,Panel} from '../model';
import {newCircuit,owner,snake,symbol,wireTools} from './wiring';
import type {Wiring} from './useWiring';
import type {Tool} from '../cad/Plan';

export function WireBar({wire:w,choose}:{wire:Wiring;choose:(tool:Tool)=>void}) {
  const s=w.current;
  const pole=w.tool==='Route +'?'positive':w.tool==='Route −'?'negative':undefined;
  return <div className="cad-strip wire-bar" role="group" aria-label="Electrical tools">
    <Key large icon="wire" text="Quick connect" color={green} active={w.tool==='Quick connect'} run={()=>choose('Quick connect')}/>
    <Key large icon="bolt" text="Connect + / −" color={gold} active={w.tool==='Connect + / −'} run={()=>choose('Connect + / −')}/>
    <div>{wireTools.slice(2).map((t,i)=><Key key={t} icon={i===2?'move':'line'} text={t} color={i===0?'#ff9884':blue} active={t===w.tool} run={()=>choose(t)}/>)}</div>
    {w.tool==='Quick connect'&&<>
      <b>{w.trace.length} modules</b>

      <button onClick={w.reset}>Clear preview</button>
    </>}
    {w.tool==='Connect + / −'&&w.start&&<b>Selected {symbol(w.start.pole)} terminal</b>}
    {pole&&s&&<button disabled={!s[pole]?.length} onClick={()=>w.route(pole,s[pole]!.slice(0,-1))}>Remove last bend</button>}
    {w.enabled&&<button onClick={()=>choose('Select')}>Done</button>}
  </div>;
}

export function wireHint(w:Wiring) {
  if(w.tool==='Quick connect')return w.review?'Enter to confirm string · Backspace to remove last panel · Escape to cancel':
    'Drag across free modules in order · Backtrack to remove · Release to review';
  if(w.tool==='Connect + / −')return 'Click opposite module terminals in sequence or match a free end to an inverter terminal.';
  if(w.tool==='Drag cables')return 'Drag a section grip to snap to X/Y · Hold Alt for free movement · Double-click a bend to remove it';
  if(!w.current?.inverter)return 'Choose a connected string in the explorer to edit its cables.';

  return 'Click to add bends from the string toward its inverter · Done exits routing';
}

export function InverterInputs({drawing:d,wire:w,report,compact=false,readOnly=false}:{drawing:Drawing;wire:Wiring;report:Sizing;compact?:boolean;readOnly?:boolean}){
  const s=w.current;
  return <div className={compact?'studio-inputs':''}>
    <h3>{compact?'Inverter inputs':'Live MPPT inputs'}</h3>
    {!d.inverters.length&&<p>Place an inverter to connect a string.</p>}
    {d.inverters.map((v,i)=><div key={v.id} className="inv-bank">
      <header><b>{inverterName(d,i)}</b><span>{report.r.acKw} kW AC</span></header>
      <small>{equipmentName(d,'inverter')} · {report.inverters[i].power.toFixed(2)} kWp DC</small>
      <div className="inv-load"><i style={{width:Math.min(100,report.inverters[i].ratio*100)+'%'}}/></div>
      {report.inverters[i].inputs.flatMap(({mppt:n,limit})=>Array.from({length:limit.ports},(_,index)=>{
        const used=d.strings.filter(c=>c.inverter===v.id&&c.mppt===n&&(c.port??1)===index+1);
        return <button key={n+'/'+index} disabled={!!w.trace.length||readOnly&&!used.length}
          style={{'--port-color':used.length?wireColor(d.strings.indexOf(used[0])):'#83bcff'} as React.CSSProperties}
          aria-label={'MPPT '+n+(limit.ports>1?' / P'+(index+1):'')+' · '+(used.map(c=>c.name).join(', ')||'Free')}
          className={'port-slot'+(used.length?' occupied':'')} aria-pressed={used.some(c=>c===s)}
          onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault();if(readOnly)return;
            const id=e.dataTransfer.getData('application/x-solarcad-string');
            const target=d.strings.find(c=>c.id===id);
            if(target)w.assign(v.id,n,undefined,target,index+1);
          }}
          onClick={()=>used.length?w.focus(used[0].id):w.assign(v.id,n,undefined,undefined,index+1)} ><span>MPPT {n}{limit.ports>1?' / P'+(index+1):''}</span>{!compact&&' · '}<span>{used.map(c=>c.name).join(', ')||(compact?'Available':'Free')}</span></button>;
      }))}
    </div>)}
    {compact&&<a href={d.equipment?.inverter?'/catalog/'+d.equipment.inverter.id:'/catalog'} target="_blank" rel="noreferrer">Inverter specifications ↗</a>}
    <small>Drag a string from the explorer onto a free input or select it and click a free input.</small>
  </div>;
}

export function ElectricalControls({compact,drawing:d,wire:w,panels,change,report}:{compact?:boolean;report:Sizing;drawing:Drawing;wire:Wiring;panels:Panel[];change:(d:Drawing)=>boolean}) {
  const [count,setCount]=useState(12);
  const [vertical,setVertical]=useState(false);
  const [previewC,setPreviewC]=useState<number>();
  const {range,r}=report;
  const previewValid=previewC!==undefined&&previewC>=-100&&previewC<=25;
  const coldPreview=previewValid?adjusted(r.voc*(w.current?.panels.length??0),r.vocCoeff,previewC):undefined;
  const s=w.current;
  const loose=(panels.length?panels:d.panels).filter(p=>!owner(d,p.id));
  function auto(){
    const ids=snake(loose,vertical);
    const strings=[...d.strings];
    if(strings.length+Math.ceil(ids.length/count)>100)return w.message('Drawing limit reached (100 strings).');
    while(ids.length)strings.push(newCircuit(strings,ids.splice(0,count)));
    if(change({...d,strings}))w.focus(strings[d.strings.length].id);
  }
  function align(){
    if(!s)return;
    const row=s.panels.map(id=>d.panels.find(p=>p.id===id)!);
    const flips=new Map<string,boolean>();
    row.forEach((p,i)=>{
      const along=p.landscape?'y':'x',across=p.landscape?'x':'y';
      const next=row[i+1],prev=row[i-1];
      if(next&&next[across]===p[across])flips.set(p.id,next[along]<p[along]);
      else if(prev&&prev[across]===p[across])flips.set(p.id,prev[along]>p[along]);
    });
    if(row.some(p=>p.locked||d.structures?.some(f=>f.id===p.structureId&&f.panelsLocked)))return w.message('Unlock the modules or frame before aligning terminals.');
    change({...d,panels:d.panels.map(p=>flips.has(p.id)?{...p,flipped:flips.get(p.id)}:p)});
  }
  return <section className="electrical-settings">
    {!s&&d.strings.some(s=>!s.inverter)&&<><h3>Connect a string</h3>
      {d.strings.filter(s=>!s.inverter).map(s=><button key={s.id} onClick={()=>w.focus(s.id)}>Select {s.name} · {s.panels.length} modules</button>)}</>}
    {s&&!s.inverter&&<p>Click a free M1 or M2 terminal on the inverter to connect both leads.</p>}
    {s&&<>
      <label>String name<input key={s.id+s.name} maxLength={60} defaultValue={s.name} onBlur={e=>{
        const name=e.target.value.trim();
        if(name&&name!==s.name)w.patch(s,{name});else e.target.value=s.name;
      }}/></label>
      <p>{s.panels.length} modules in series · {kw(s.panels,d).toFixed(3)} kWp</p>
      <StringReadout row={report.rows.find(row=>row.s.id===s.id)!}/>
      <details>
        <summary>Cold Voc preview</summary>
        <label>Trial cell temperature (°C)<input type="number" min="-100" max="25" step="any" onChange={e=>setPreviewC(e.target.valueAsNumber)}/></label>
        <small>Preview only. Set saved temperatures in Validation.</small>
        {!previewValid?<p>Enter −100 to 25 °C.</p>:coldPreview===undefined?<p>Enter a Voc coefficient in Validation.</p>:
          <p className={coldPreview>Math.min(s.inverter?r.maxV:Infinity,r.systemV??Infinity)?'rating-alert':''}>
            Estimated cold Voc {coldPreview.toFixed(2)} V
            {s.inverter&&coldPreview>r.maxV?' · Above inverter rating':''}
            {r.systemV&&coldPreview>r.systemV?' · Above module rating':''}
          </p>}
      </details>
      <div className="wire-sequence">{s.panels.map(id=>d.panels.findIndex(p=>p.id===id)+1).join(' → ')}</div>
      <button disabled={s.panels.length<2} onClick={align} title="Flip return-row modules so adjacent terminals face each other. Keeps the string order.">Align string terminals</button>
      <button disabled={s.panels.length<2} onClick={()=>w.patch(s,{panels:[...s.panels].reverse(),positive:undefined,negative:undefined})}>Reverse string</button>
      <button disabled={!s.positive?.length&&!s.negative?.length&&!s.jumpers?.length} onClick={()=>w.patch(s,{positive:undefined,negative:undefined,jumpers:undefined})}>Reset cable routes</button>
    </>}
    {!!panels.length&&<button onClick={()=>change({...d,panels:d.panels.map(p=>panels.includes(p)?{...p,flipped:!p.flipped}:p)})}>Flip panel terminals</button>}
{!compact&&<InverterInputs drawing={d} wire={w} report={report}/>}
    <h3>Manual string groups</h3>
    <small>Creates unconnected strings. For checked input assignments use Electrical → Strings &amp; MPPTs.</small>
    <p>{loose.length} unassigned modules {panels.length?'in selection':'in drawing'}</p>
    <label>Modules per string<input type="number" min="1" max="500" defaultValue="12" onChange={e=>setCount(e.target.valueAsNumber)}/></label>
    {range?<div className="string-readout">
      <b>{range.thermal?'Temperature-adjusted':'Preliminary'} voltage window</b>
      {range.min>range.max?<div className="rating-alert">No feasible string length.</div>:<>
        <div>{range.min}–{range.max} modules in series</div>
        {Number.isInteger(count)&&count>0&&loose.length>0&&<>
          {(Math.min(count,loose.length)<range.min||Math.min(count,loose.length)>range.max)&&<div className="rating-alert">Proposed count outside the voltage window.</div>}
          {loose.length>count&&loose.length%count>0&&loose.length%count<range.min&&<div className="rating-alert">Last string of {loose.length%count} modules falls below the voltage window.</div>}
        </>}
      </>}
      <small>Review current, power and missing inputs in Validation.</small>
    </div>:<small>Enter the MPPT voltage range in Validation to screen string lengths.</small>}
    <label>Serpentine order<select value={vertical?'column':'row'} onChange={e=>setVertical(e.target.value==='column')}><option value="row">Rows left to right</option><option value="column">Columns top to bottom</option></select></label>
    <button disabled={!loose.length||!Number.isInteger(count)||count<1||count>500} onClick={auto}>Create strings</button>
  </section>;
}
