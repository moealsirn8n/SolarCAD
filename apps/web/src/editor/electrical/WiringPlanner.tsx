import {useMemo,useState} from 'react';
import {scopedFetch} from '../../session';
import type {Model} from '../../../../api/src/catalog';
import {currentModels} from '../../projects/EquipmentFilters';
import {evaluateInverter,compareCandidates} from './recommendations';
import {ConnectionTotals} from './Capacity';
import {shadeChecks} from './checks';
import {jacketPalette} from '../../../../api/src/drawings/passages';
import {mainOutline} from '../../../../api/src/drawings/geometry';
import {Workflow} from '../Workflow';
import type {Drawing} from '../model';
import {panelShapes} from '../cad/levels';
import {sizing,severityOf} from '../sizing';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {propose,circuitPath} from './proposal';
import {batchCables,routeChoices} from './routeChoices';

export function WiringPlanner({d,selected,close,apply,trace,start,manual,shade}:{shade?:Map<string,number>;manual:()=>void;d:Drawing;selected:string[];close:()=>void;start:'auto'|'strings'|'routes';
  apply:(next:Drawing)=>void;trace:(id:string)=>void}){
  const picked=d.panels.filter(p=>selected.includes(p.id)||selected.includes(p.structureId??'')).map(p=>p.id);
  const connected=d.strings.filter(s=>s.inverter&&s.panels.length);
  const chosen=connected.filter(s=>selected.includes(s.id)||s.panels.some(id=>picked.includes(id)));
  const [route,show]=useState(()=>start==='auto'
    ?!!chosen.length||!!connected.length&&d.strings.reduce((a,s)=>a+s.panels.length,0)===d.panels.length
    :start==='routes');
  const shapes=useMemo(()=>panelShapes(d),[d]);
  const [scope,only]=useState(!!picked.length),[cap,limit]=useState('');
  const [ids,check]=useState((chosen.length?chosen:connected).map(s=>s.id));
  const [replace,overwrite]=useState(false),[choice,pick]=useState('Keep routes');
  const [area,size]=useState(''),[color,paint]=useState(''),[ack,accept]=useState(false);
  const [assisted,assist]=useState(false),[inverter,target]=useState(''),[rebalance,allow]=useState(false);
  const [alternates,suggest]=useState<string[]>([]),[busy,wait]=useState(false);
  const plan=useMemo(()=>propose(d,scope?picked:[],+cap||500,{inverter,rebalance,shade}),[d,scope,selected,cap,inverter,rebalance,shade]);
  async function alternatives(){
    wait(true);
    try{
      const response=await scopedFetch('/api/v1/catalog');
      if(!response.ok)throw Error();
      const models:Model[]=(await response.json()).models;
      const candidates=[];
      for(const m of currentModels(models)){
        if(m.retired||m.data.kind!=='inverter'||m.id===d.equipment?.inverter?.id&&m.version===d.equipment.inverter.version)continue;
        const item=evaluateInverter(d,m,{selected:scope?picked:[],cap:+cap||500,options:{rebalance,inverter,shade}});
        if(!item.reasons.length&&item.connected>plan.review.capacity.connectedCount)candidates.push(item);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      const found=candidates.sort(compareCandidates).slice(0,5).map(item=>item.label+' · '+item.connected+' connected'+(item.unknown.length?' · Check '+item.unknown[0]:''));
      suggest(found.length?found:['No active inverter improved the connected count with the current constraints.']);
    }catch{suggest(['Equipment library unavailable. Check connectivity and try again.']);}
    finally{wait(false);}
  }
  const [buffer,setBuffer]=useState('10');
  const comparison=useMemo(()=>route?routeChoices(d,ids,replace,+buffer):undefined,[route,d,ids,replace,buffer]);
  const option=comparison?.options.find(o=>o.label===choice)??comparison?.options[0];
  const zones=comparison?.zones??[];
  const baseline=comparison?.options[0];
  const shortest=comparison?.options.filter(x=>x.count&&!x.obstacles.length&&!x.conflicts.length&&!x.outside)
    .sort((a,b)=>a.metres-b.metres||a.crossings-b.crossings||a.bends-b.bends)[0];
  const suggestion=shortest!==baseline?shortest:undefined;
  const review=useMemo(()=>route?sizing(d):plan.review,[route,d,plan]);
  const checks=useMemo(()=>{
    const fs=electricalReport(route?d:plan.next,review).findings;
    return [...fs,...shadeChecks(review,shade)].sort((a,b)=>Number(b.level==='Limit')-Number(a.level==='Limit'));
  },[route,d,plan,review,shade]);
  const outline=mainOutline(d.roof),points=[...outline,...zones.flatMap(z=>[{x:z.left,y:z.top},{x:z.right,y:z.bottom}]),...d.roof.regions?.flatMap(r=>r.points)??[],...option?.paths.flat()??[]];
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const lowX=Math.min(...xs)-50,lowY=Math.min(...ys)-50;
  const rows=review.rows.filter(r=>route?ids.includes(r.s.id):plan.changed.has(r.s.id));
  const invalid=route?!ids.length||!option||option.next===d&&!area&&!color||!!area&&!(+area>=.01&&+area<=2500):
    !rows.length||!!plan.error||!!cap&&(!Number.isInteger(+cap)||+cap<1||+cap>500)||
    checks.some(f=>f.level==='Limit'&&(f.strings??[f.stringId??'']).some(id=>plan.changed.has(id)));
  const edit=()=>{accept(false);suggest([]);};
  const {r}=review;
  return <Workflow title="Plan wiring" close={close} footer={<button className="primary" disabled={invalid||!ack}
    onClick={()=>apply(route?batchCables(option!.next,ids,+area,color):plan.next)}>
    {route?'Apply to '+ids.length+(ids.length===1?' circuit':' circuits'):'Apply '+rows.length+(rows.length===1?' string':' strings')}</button>}>
    <div className="row">{['Strings & MPPTs','Routes & cables'].map((label,i)=>
      <button key={label} aria-pressed={route===!!i} onClick={()=>{show(!!i);edit();}}>{label}</button>)}</div>
    {!route?<><div className="row" aria-label="Stringing mode">
      <button aria-pressed={!assisted} onClick={()=>{assist(false);target('');limit('');allow(false);edit();}}>Automatic</button>
      <button aria-pressed={assisted} onClick={()=>{assist(true);edit();}}>Assisted</button>
      <button onClick={manual}>Manual</button>
      {assisted&&<label>Target inverter<select value={inverter} onChange={e=>{target(e.target.value);allow(false);edit();}}>
        <option value="">All inverters</option>{plan.review.inverters.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
    </div><div className="row">
      <label>Maximum panels per string<input style={{width:92}} type="number" min={1} max={500} placeholder="Auto" value={cap} onChange={e=>{assist(true);limit(e.target.value);edit();}}/></label>
      {!!picked.length&&<label><input type="checkbox" checked={scope} onChange={()=>{only(!scope);edit();}}/>Only selected panels</label>}</div>
      {assisted&&!!connected.length&&!inverter&&<label><input type="checkbox" checked={rebalance} onChange={e=>{allow(e.target.checked);edit();}}/>Preview reassignment of existing direct strings. Keep routed circuits and combiners locked.</label>}
      <p className="flow-hint">Groups by module and orientation. {rebalance&&!inverter?'Review every changed input before applying.':'Existing connections stay fixed.'} Parallel strings share tracker limits.</p>
      <ConnectionTotals c={plan.review.capacity}/>
      {plan.review.capacity.connectedCount<d.panels.length&&!!d.inverters.length&&<div>
        <button disabled={busy} onClick={alternatives}>{busy?'Checking library…':'Check library alternatives'}</button>
        {!!alternates.length&&<p>Preliminary replacements for the current inverter fleet. Verify ratings in Project Equipment. {alternates.join(' · ')}</p>}</div>}
      {!rows.length&&<p>No new strings or assignments available.</p>}
      {!!rows.length&&<div className="scroll"><table><thead><tr><th>String</th><th>Level</th><th>Panels</th><th>Cold Voc / hot Vmp</th><th>Input</th></tr></thead>
        <tbody>{rows.map(({s,n,cold,hot})=><tr key={s.id}><td>{s.name}{rebalance&&d.strings.find(x=>x.id===s.id)?.inverter&&<small> · was {circuitPath(d,d.strings.find(x=>x.id===s.id)!)[1]?.name}</small>}</td><td>{plan.labels.get(s.panels[0])}</td><td>{n}</td>
          <td>{cold?.toFixed(1)??'—'} / {hot?.toFixed(1)??'—'} V</td>
          <td className={s.inverter?'ok':'warn'}>{circuitPath(plan.next,s)[1]?.name??'Unassigned'}</td></tr>)}</tbody></table></div>}
      {!!plan.notes.length&&<div className="warn">{plan.notes.map(n=><p key={n}>{n}</p>)}</div>}
      {plan.error&&<p role="alert">{plan.error}</p>}</>:<>
      {!connected.length?<p>Connect a string to an inverter first.</p>:<>
        <div className="row"><strong>{ids.length} {ids.length===1?'circuit':'circuits'}</strong>
          <button onClick={()=>{check(connected.map(s=>s.id));edit();}}>Select all</button><button onClick={()=>{check([]);edit();}}>Clear</button>
          <label><input type="checkbox" checked={replace} onChange={()=>{overwrite(!replace);edit();}}/>Replace manual lead bends</label>
          {!!zones.length&&<label>Extra buffer (cm)<input type="number" min={0} max={1000} value={buffer} onChange={e=>{
            setBuffer(e.target.value===''?'':String(Math.max(0,Math.min(1000,+e.target.value))));edit();
          }}/></label>}</div>
        <div className="scroll">{connected.map(s=>{
          const path=circuitPath(d,s);
          return <div className="row" key={s.id}><label><input type="checkbox" checked={ids.includes(s.id)} onChange={()=>{
            check(ids.includes(s.id)?ids.filter(x=>x!==s.id):[...ids,s.id]);edit();
          }}/>{path.map(p=>p.name).join(' → ')}</label>
            <button className="order" onClick={()=>trace(s.id)}>Trace</button></div>;
        })}</div>
        <div className="scroll"><table><thead><tr><th>Compare leads</th><th>Length</th><th>Bends</th><th>Drops</th><th>With slack</th><th>Route checks</th></tr></thead>
          <tbody>{comparison?.options.map(o=><tr key={o.label}><td><label><input type="radio" name="routes" checked={option===o} onChange={()=>{pick(o.label);edit();}}/>{o.label}</label></td>
            <td>{o.metres.toFixed(1)} m</td><td>{o.bends}</td><td>{o.drops}</td><td>{o.material.toFixed(1)} m</td><td className={o.obstacles.length||o.conflicts.length||o.outside?'warn':'ok'}>
              {o.count?[...new Set([...o.obstacles,...o.conflicts,...o.outside?['Outside roof']:[]])].join(', ')||'No hits':'No leads'}</td></tr>)}</tbody></table></div>
        {suggestion&&<div className="row"><span>Shortest clear option{baseline&&baseline.metres-suggestion.metres>.05?' · saves '+(baseline.metres-suggestion.metres).toFixed(1)+' m':''}</span>
          <button onClick={()=>{pick(suggestion.label);edit();}}>Preview {suggestion.label}</button></div>}
        {!!zones.length&&<small>Orange boxes include equipment margins and the extra planning buffer around obstacles, walkways and exclusions.</small>}
        {!!option?.conflicts.length&&<p className="warn">Check clearances at {[...new Set(option.conflicts)].join(', ')}.</p>}
        {!!option?.obstacles.length&&<p className="warn">Selected leads intersect modeled obstacles. Review the route before applying. Manual bends stay in place unless you allow replacement.</p>}
        {option&&!!ids.length&&<svg height={158} viewBox={[lowX,lowY,Math.max(...xs)-lowX+50,Math.max(...ys)-lowY+50].join(' ')} aria-label="Cable preview">
          <polygon points={outline.map(p=>p.x+','+p.y).join(' ')} stroke="#8aaac4" vectorEffect="non-scaling-stroke" fill="#203849"/>
          {d.roof.regions?.filter(r=>r.kind==='Parapet').map(r=><polygon key={r.id}
            points={r.points.map(p=>p.x+','+p.y).join(' ')} fill="#aa937d" stroke="#c5a875" vectorEffect="non-scaling-stroke"/>)}
          {zones.map((z,i)=><rect key={i} x={z.left} y={z.top} width={z.right-z.left} height={z.bottom-z.top}
            fill="#bd6c37" fillOpacity=".7" stroke="#ffc56a" vectorEffect="non-scaling-stroke"><title>{z.name}</title></rect>)}
          {shapes.map(({p,points})=><polygon key={p.id} points={points.map(q=>q.x+','+q.y).join(' ')}
            fill="#36618a" stroke="#7c9dbe" vectorEffect="non-scaling-stroke"/>)}
          {option.paths.map((pts,i)=><polyline key={i} points={pts.map(p=>p.x+','+p.y).join(' ')}
            stroke={i%2?'#ffd588':'#48e6cc'} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>)}</svg>}
        <p className="flow-hint">{option?.count} DC leads · {d.installationSlack?.dc??0}% slack · {option?.crossings} wall crossings to check.
          {option?.label==='Along wall'?'Uses the mounting wall or nearest wall. ':''}Plan buffers are checked in 2D. Length includes 3D drops. Keeps combiner and shared tray routes. Check obstacles, tray capacity and bend clearances on site.</p>
        {comparison?.warnings.map(w=><p className="warn" key={w}>{w}</p>)}
        <div className="row"><strong>Both leads</strong><label>Area (mm²)<input type="number" min=".01" max="2500" placeholder="Keep" value={area}
          onChange={e=>{size(e.target.value);edit();}}/></label>
          <label>Jacket<select value={color} onChange={e=>{paint(e.target.value);edit();}}><option value="">Keep</option>
            {Object.keys(jacketPalette).map(v=><option key={v}>{v}</option>)}</select></label></div>
        <small>Schedule overrides only. Verify conductor sizing separately.</small>
      </>}</>}
    <div className="checks"><strong>Checks before applying</strong>
      <p>{d.ratings?'Drawing ratings':'Reference ratings'} · {r.watts} W · {d.equipment?.gridMode&&d.equipment.gridMode+' · '}{r.maxV} V max · {d.equipment?.inverter?d.equipment.trackers:d.engineering?.trackerCount??'2 reference'} MPPTs per inverter · {d.climate?d.climate.coldC+' to '+d.climate.hotC+' °C':'STC only'}</p>
      <div className="scroll">{checks.map((f,i)=><p className="warn" key={i}>{severityOf(f)} · {f.text}</p>)}
      {!checks.length&&<p className="ok">No findings in the available rating checks.</p>}</div>
    </div>
    <label><input type="checkbox" checked={ack} onChange={()=>accept(!ack)}/>I reviewed the assumptions, missing data and checks. This is a design draft.</label>
  </Workflow>;
}
