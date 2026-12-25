import {useEffect,useState} from 'react';
import {panelLabels} from '../../../../api/src/drawings/numbering';
import {scopedFetch} from '../../session';
import type {Model} from '../../../../api/src/catalog';
import type {ElectricalReport} from '../../../../api/src/drawings/engineering';
import {newEngineering,type Engineering} from '../../../../api/src/drawings/topology';
import {deviceSide} from '../../../../api/src/drawings/electrical-paths';
import {currentModels} from '../../projects/EquipmentFilters';
import {optimizerProfile,severityOf} from '../sizing';
import type {Drawing} from '../model';
import {evaluateInverter,compareCandidates,type Candidate} from './recommendations';
import './paths.css';

export type ReviewView='Checks'|'Trace circuits'|'Find inverter';
export type ReviewActions={
  view:ReviewView;choose:(v:ReviewView)=>void;initialString?:string;
  previewInverter:(key:string)=>void;editDevice:(id:string)=>void;editString:(id:string)=>void;
};
const kw=(n:number)=>+n.toFixed(3);

export function CircuitReview({d,report,disabled,change,open,locate,editDevice,editString,initialString}:ReviewActions&{
  d:Drawing;report:ElectricalReport;disabled:boolean;change:(d:Drawing)=>boolean;
  open:(id:string)=>void;locate:(ids:string[])=>void
}){
  const {network:g,capacity:c}=report,e=d.engineering??newEngineering();
  const optimizer=optimizerProfile(d);
  const optimizerItems=e.equipment.filter(a=>a.kind==='Optimizer');
  const labels=panelLabels(d.panels,d.numbering);
  const [selected,select]=useState(initialString);
  const [onlyGaps,filter]=useState(false);
  const paths=g.paths.filter(p=>!onlyGaps||!p.reached);
  const path=paths.find(p=>p.id===selected)??paths[0];
  const row=report.strings.find(r=>r.s.id===path?.id);
  const devices=e.equipment.filter(a=>deviceSide(a)||a.feed);
  const links=path?.legs.map(id=>g.legs.find(l=>l.id===id)!)??[];
  const related=path?report.findings.filter(f=>f.stringId===path.id||f.strings?.includes(path.id)):[];
  const update=(patch:Partial<Engineering>)=>change({...d,engineering:{...e,...patch,revision:e.revision+1}});
  return <section className="circuit-review">
    <div className="path-summary">
      <label>AC destination<select aria-label="AC destination" value={e.delivery??''} disabled={disabled} onChange={ev=>update({delivery:ev.target.value as Engineering['delivery']||undefined})}>
        <option value="">Review to Main DB</option>{['Solar DB','Meter DB','Main DB'].map(x=><option key={x}>{x}</option>)}
      </select></label>
      <div><small>At PV inputs</small><strong>{kw(c.connectedDc)} kWp</strong></div>
      <div><small>Traced to {g.boundary}</small><strong>{kw(g.atDestination)} kWp · {g.panels} / {d.panels.length} panels</strong></div>
      <div><small>Inverters reaching destination</small><strong>{g.outputs.filter(o=>o.reached).length} / {g.outputs.length}</strong></div>
    </div>
    <p>{g.declared?'An open path to the selected board blocks issue.':'Select the intended final board to require that connection.'} Traced power is the DC nameplate total along these links. Review ratings separately.</p>
    {optimizer.active&&<div className="optimizer-summary">
      <strong>Optimizers · {report.summary.optimizers} scheduled{optimizer.requiredUnits!=null?' / '+optimizer.requiredUnits+' required':' · quantity unverified'}</strong>
      <p>{d.equipment?.optimizerModel??'Model unverified'}{optimizer.perUnit?' · '+optimizer.perUnit+' module(s) per optimizer':''} · Verify physical wiring and string output with the manufacturer.</p>
      {optimizerItems.map(a=><button key={a.id} onClick={()=>editDevice(a.id)}>{a.name} × {a.quantity}</button>)}
      {!optimizerItems.length&&<button disabled={disabled} onClick={()=>editDevice('new-optimizer')}>Add to schedule</button>}
    </div>}
    <div className="path-actions">
      <label>Trace string<select aria-label="Trace string" disabled={!paths.length} onChange={ev=>select(ev.target.value)} value={path?.id??''}>
        {paths.map(p=><option value={p.id} key={p.id}>{p.name} · {p.modules} panels · {p.reached?'Linked':'Open'}</option>)}</select></label>
      <label><input type="checkbox" checked={onlyGaps} onChange={ev=>filter(ev.target.checked)}/> Open paths only</label>
      {path&&<><button onClick={()=>open(path.id)}>Show on drawing</button>
        <button disabled={disabled} onClick={()=>editString(path.id)}>Edit connection</button></>}
      {!!c.free.length&&<button onClick={()=>locate(c.free)}>Highlight {c.free.length} unassigned</button>}
    </div>
    {path&&row?<div className="path-grid">
      <div>
        <h3>{path.name} · {kw(path.kw)} kWp</h3>
        <ol className="electrical-legs">
          <li><b>{path.modules} modules{optimizer.active?' in string':' in series'}</b>
            <span>{optimizer.active?'Raw module sum · ':''}STC {row.voc.toFixed(2)} V · {row.isc.toFixed(2)} A Isc · Cold Voc {row.cold?.toFixed(2)??'unverified'}{row.cold!=null?' V':''}</span>
            <details><summary>Module order</summary><div className="module-order">{row.s.panels.map(id=>{
              return <button key={id} onClick={()=>locate([id])}>{labels.get(id)}</button>;
            })}</div></details></li>
          {row.s.optimizers&&<li><b>{row.s.optimizers.model} · Draft</b>
            <span>{row.s.optimizers.groups.flat().join('/')!==row.s.panels.join('/')?'Review changed panel order':
              row.s.optimizers.groups.length+' optimizers · '+(row.s.optimizers.standbyV?
              +(row.s.optimizers.groups.length*row.s.optimizers.standbyV).toFixed(3)+' V nominal standby only':'Standby voltage unverified')}</span>
          </li>}
          {optimizer.active&&<li><b>Optimizer output · Not verified</b>
            {optimizer.perUnit&&path.modules%optimizer.perUnit===0&&<span>{path.modules/optimizer.perUnit} required by the grouping rule</span>}
          </li>}
          {links.map(l=><li key={l.id}><b>{l.side} · {l.label}</b>
            {l.devices.map(id=><button key={id} onClick={()=>editDevice(id)}>{e.equipment.find(a=>a.id===id)?.name}</button>)}
            {l.strings.length>1&&<span> Shared by {l.strings.length} strings</span>}
          </li>)}
          <li className={path.reached?'linked':'missing'}><b>{path.reached?'Linked to '+g.boundary:'Open · '+path.stop}</b>
            {!path.reached&&<span>{path.input?'Connect the next board from Electrical Design.':'Select Edit connection to choose an available PV input.'}</span>}
          </li>
        </ol>
      </div>
      <div><h3>Checks on this path</h3>
        {!related.length&&<p>No string-specific findings. Check system-wide findings under Checks.</p>}
        {related.map((f,i)=><details className="path-issue" key={i}><summary>{severityOf(f)} · {f.text}</summary>
          {f.actual!=null&&f.limit!=null&&<p>Difference {+(f.actual-f.limit).toFixed(3)} {f.unit}</p>}
          <p>{f.fix??'Review the documented limits in Electrical engineering.'}</p>{f.source&&<small>{f.source}</small>}
        </details>)}
      </div>
    </div>:<p>{onlyGaps?'No open strings in this view.':'Create a string to trace its connections.'}</p>}
    <h3>AC paths</h3>
    <div className="results"><table><thead><tr><th>Inverter</th><th>Connected strings</th><th>Boards in order</th><th>Destination</th></tr></thead>
      <tbody>{g.outputs.map(o=><tr key={o.id}><td>{o.name}</td><td>{o.strings.map(id=><button key={id} onClick={()=>{filter(false);select(id);}}>
        {g.paths.find(p=>p.id===id)?.name}</button>)}</td><td>{o.boards.join(' → ')||'Unconnected'}</td><td>{o.reached?'Linked':'Open'}</td></tr>)}</tbody></table></div>
    <h3>Devices on circuits <button disabled={disabled} onClick={()=>editDevice('')}>Add device</button></h3>
    <p>Assign a scheduled device to one circuit. Unassigned ratings keep the plant-wide screening. Recheck a device if its circuit changes.</p>
    {devices.map(a=>{
      const side=deviceSide(a);
      const choices=g.legs.filter(l=>side===l.side||side==='AC/DC');
      return <div className="path-actions" key={a.id}>
        <button aria-label={'Edit '+a.name} onClick={()=>editDevice(a.id)}>{a.name}</button>
        <label>{a.kind}<select aria-label={'Circuit for '+a.name} value={a.feed??''} disabled={disabled} onChange={ev=>{
          update({equipment:e.equipment.map(item=>item===a?{...item,feed:ev.target.value||undefined}:item)});
        }}><option value="">Unassigned · plant screening</option>
          {a.feed&&!choices.some(l=>l.id===a.feed)&&<option value={a.feed}>Broken link · reassign</option>}
          {choices.map(l=><option key={l.id} value={l.id}>{l.side} · {l.label}</option>)}
        </select></label>
      </div>;
    })}
  </section>;
}

export function InverterReview({d,disabled,previewInverter}:{d:Drawing;disabled:boolean;previewInverter:(key:string)=>void}){
  const [data,set]=useState<Candidate[]>([]),[status,info]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    set([]);info('Checking active library revisions…');
    async function load(){
      const response=await scopedFetch('/api/v1/catalog',{signal:abort.signal});
      if(!response.ok)throw Error();
      const items=currentModels((await response.json()).models as Model[]).filter(m=>m.data.kind==='inverter'&&!m.retired&&!m.platformRetired);
      const results:Candidate[]=[];
      for(const m of items){
        if(abort.signal.aborted)return;
        results.push(evaluateInverter(d,m));
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(abort.signal.aborted)return;
      set(results.sort(compareCandidates));info(items.length?'':'No active inverters in this library.');
    }
    load().catch(()=>{if(!abort.signal.aborted)info('Library unavailable. Retry or check your connection.');});
    return ()=>abort.abort();
  },[attempt,d]);
  return <section className="circuit-review">
    <div className="validation-heading"><h3>Inverter comparison · {d.panels.length} panels</h3>
      <div><a href="/catalog" target="_blank" rel="noreferrer">Equipment library ↗</a> <button onClick={()=>retry(n=>n+1)}>Refresh</button></div></div>
    <p>{d.inverters.length?'Keeps installed inverter count and existing connections.':'Tests the minimum inverter count by PV power and up to three more.'} Ranked by limits, connectable watts, missing data and quantity. Preview replaces only the inverter profile. Review proposed wiring separately.</p>
    {status&&<p role="status">{status}</p>}
    {!status&&data.length>0&&!data.some(a=>a.complete)&&<p className="range">No full match found. Review the limiting checks or try another configuration.</p>}
    {data.map((a,i)=><article className="inverter-match" key={a.key}>
      <div className="validation-heading"><strong>{a.label}{a.current?' · Current':''}</strong>
        <span>{a.reasons.length?'Blocked':!a.complete?'Partial':a.unknown.length?'Check data':i===0?'Best coverage':'Full coverage'}</span></div>
      <p>{a.count} × {a.ac} kW AC · {a.trackers} MPPTs · {a.ports||'Unknown'} inputs per unit · <b>{a.connected} / {d.panels.length} panels · {kw(a.kw)} kWp</b></p>
      <p>{a.reasons[0]??(!a.complete?a.notes.find(n=>n.includes('No compatible'))??a.notes[0]:a.unknown[0])}</p>
      <div className="path-actions">
        {!a.current&&!a.reasons.length&&a.connected>0&&<button className="apply" disabled={disabled} onClick={()=>previewInverter(a.key)}>Preview {a.label}</button>}
        <details><summary>Checks and limits</summary>
          {[...a.reasons,...a.unknown,...a.notes].map((s,i)=><p key={i}>{s}</p>)}
          <p>Verify manufacturer requirements, grid or battery interface and actual installation before issue.</p>
        </details>
      </div>
    </article>)}
  </section>;
}
