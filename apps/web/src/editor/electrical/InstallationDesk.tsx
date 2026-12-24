import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {electricalReport,type ElectricalReport} from '../../../../api/src/drawings/engineering';
import {engineering,type Engineering} from '../../../../api/src/drawings/engineering-schema';
import {equipmentReference} from '../../../../api/src/drawings/installation';
import {correction} from '../../../../api/src/drawings/installation-calculations';
import type {Installation} from '../../../../api/src/drawings/installation-schema';
import type {Drawing} from '../model';
import './installation.css';

const sections=['Basis','Cables','Protection','Boards','Earthing','DEWA'] as const;
type Section=typeof sections[number];
type Props={e:Engineering;d:Drawing;report:ElectricalReport;readOnly:boolean;apply:(patch:Partial<Engineering>)=>void;
  dirty:(value:boolean)=>void;jump:(tab:number)=>void};
type Branch=NonNullable<Installation['branches']>[number];
type Option=[string,string];
type Controls<T>=[keyof T,string,('text'|'date'|Option[])?][];
const shown=(n?:number,unit='')=>n==null?'Not verified':Number(n.toFixed(3))+' '+unit;
function fields<T extends object>(data:T,update:(changes:Partial<T>)=>void,...rows:Controls<T>){
  return rows.map(([k,label,kind])=>{
    const change=(v:string)=>update({[k]:v===''?undefined:kind?v:Number(v)} as Partial<T>);
    const value=String(data[k]??'');
    return <label key={String(k)}>{label}{Array.isArray(kind)?
      <select value={value} onChange={ev=>change(ev.target.value)}>
        <option value="">{k==='override'?'Automatic':'Choose…'}</option>{kind.map(([id,text])=><option key={id} value={id}>{text}</option>)}
      </select>:
      <input type={kind??'number'} step="any" maxLength={160} value={value} onChange={ev=>change(ev.target.value)} />}</label>;
  });
}
function replace<T extends {id?:string;feed?:string}>(list:T[]|undefined,next:T){
  return [...(list??[]).filter(x=>(x.id??x.feed)!==(next.id??next.feed)),next];
}
function metric(label:string,value:ReactNode){
  return <div className="inst-metric"><span>{label}</span><b>{value}</b></div>;
}
export function InstallationDesk({d,e,report,readOnly,apply,dirty,jump}:Props){
  const [section,open]=useState<Section>('Basis');
  const [key,pick]=useState('');
  const [working,set]=useState<Engineering>();
  const [lengths,measure]=useState<Map<string,number>>();
  const measuring=section==='Cables';
  useEffect(()=>{
    if(!measuring)return;
    let live=true;
    void Promise.all([import('../studies/siteWiring'),import('../../../../api/src/drawings/solar')]).then(([w,s])=>{
      if(!live)return;
      const measured=new Map<string,number>();
      for(const run of w.trunks(d,s.buildScene(d),'')){
        const m=w.routeLength(run.points);
        if(run.feed&&m>0)measured.set(run.feed,Math.ceil(m*100)/100);
      }
      measure(measured);
    }).catch(()=>{if(live)measure(undefined);});
    return ()=>{live=false;};
  },[d,measuring]);
  const current=working??e;
  const i=current.installation??{};
  const trial=useMemo(()=>{
    if(!working)return {result:report};
    const parsed=engineering.safeParse(working);
    if(!parsed.success){
      const issue=parsed.error.issues[0];
      return {problem:issue.path.join(' / ')+' · '+issue.message};
    }
    return {result:electricalReport({...d,engineering:parsed.data}),parsed:parsed.data};
  },[working,d,report]);
  const r=trial.result??report,t=r.installation;
  function edit(changes:Partial<Installation>,patch:Partial<Engineering>={}){
    set({...current,...patch,installation:{...i,...changes}});dirty(true);
  }
  const identify=()=>equipmentReference(d);
  const legs=r.network.legs;
  const devices=e.equipment.filter(a=>t.devices.some(v=>v.id===a.id));
  const choices=section==='Boards'?(e.boards??[]).map(b=>({id:b.id,label:b.name})):
    section==='Protection'?devices.map(a=>({id:a.id,label:a.name+' · '+legs.find(l=>l.id===a.feed)?.label})):
    section==='Cables'||section==='Earthing'?legs:[];
  const selected=choices.find(c=>c.id===key)??choices[0];
  const id=selected?.id??'';
  const ac=t.branches.find(b=>b.id===id);
  const dc=r.routes.find(b=>b.id===id);
  const paths=t.paths.filter(p=>p.ids.includes(id));
  const leg=legs.find(l=>l.id===id);
  let preview:ReactNode,inputs:ReactNode;
  function setup(){
    return <div className="inst-row"><button onClick={()=>jump(4)}>Equipment & AC supply</button>
      <button onClick={()=>jump(2)}>Conductors</button></div>;
  }
  if(section==='Basis'){
    inputs=<>
      <h3>Supply and inverter</h3>
      <p>{d.equipment?.inverter?.label??'Drawing inverter'} · {d.inverters.length} units. Use the maximum deliverable AC ratings per inverter from the current revision.</p>
      <fieldset disabled={readOnly}>
        {fields(current,patch=>edit({},patch),['acV','Supply voltage (V)'],['pf','Power factor'])}
        <label>Phases<select value={current.phases??''} onChange={ev=>edit({},{phases:Number(ev.target.value) as 1|3||undefined})}>
          <option value="">Choose…</option><option value="1">Single phase</option><option value="3">Three phase</option></select></label>
        {fields(i,changes=>edit({...changes,reference:t.stale?i.reference:identify()}),
          ['maxOutputA','Max output per unit (A)'],['maxOutputKw','Max output per unit (kW)'],['source','Source / revision','text'])}
        {t.stale&&<button onClick={()=>edit({reference:identify(),dewa:i.dewa&&{...i.dewa,checked:undefined,register:undefined}})}>Confirm revised ratings</button>}
      </fieldset>
      <h3>Total voltage budgets</h3>
      <fieldset disabled={readOnly}>{fields(i,edit,['acLimit','AC rise or drop (%)'],['dcLimit','DC drop (%)'])}</fieldset>
      <p>Use project limits. Each cable also has a segment limit. Add sourced conductor options before comparing sizes.</p>
      {setup()}</>;
    preview=<>{metric('Rated total',shown(r.ac.acKw,'kW'))}{metric('Rated current · all units',shown(r.ac.acA,'A'))}
      {metric('Sizing current per unit',shown(t.perUnit,'A'))}{metric('AC segments',t.branches.length)}{metric('DC segments',r.routes.length)}
      <p>Only explicit connections count. The larger of rated and maximum current is used. Missing ratings prevent automatic AC selection.</p>
      {t.stale&&<strong>Equipment changed. Recheck the ratings and source before confirming.</strong>}
      <button onClick={()=>open('Cables')}>Review circuits →</button></>;
  }
  if(section==='Cables'&&leg){
    const b:Branch=ac?.route??dc?.route??{feed:id};
    const update=(changes:Partial<Branch>)=>{
      const next={...b,...changes};
      if(ac)edit({branches:replace(i.branches,next)});
      else edit({},{routes:replace(current.routes,{...next,method:next.method??'',reason:next.reason??'',source:next.source??''})});
    };
    const result=ac?.applied??dc?.applied;
    const c=e.conductors.find(c=>c.id===result?.conductor);
    const metres=lengths?.get(id);
    const options:Option[]=e.conductors.map(x=>[x.id,x.name+' · '+x.area+' mm²']);
    if(!ac&&!dc)inputs=<p>Check the manufacturer’s optimizer circuit rules before sizing DC cables.</p>;
    else inputs=<><h3>{leg.side} segment {metres!=null&&<button disabled={readOnly} onClick={()=>update({length:metres})}>Use drawn length · {metres} m</button>}</h3><fieldset disabled={readOnly}>
      {fields(b,update,['length','One-way length (m)'],['temperature','Conductor temp (°C)'],['method','Installation method','text'],
        ['protection','Protection (A)'],['maxDrop','Segment limit (%)'],['designA',ac?'Higher design load (A)':'Design load (A)'])}
      {ac&&fields(b,update,['reactance','Cable X (Ω/km)'])}
      {ac&&current.pf!==1&&b.reactance!==0&&fields(b,update,['reactive','Reactive export',[['add','Inject · +X'],['subtract','Absorb · −X']]])}
      {fields(b,update,['source','Cable basis / source','text'])}
      <label>Correction<select value={b.corrections?'split':'combined'} onChange={ev=>update({factor:undefined,corrections:ev.target.value==='split'?{}:undefined})}>
        <option value="combined">Combined factor</option><option value="split">Separate factors</option></select></label>
      {b.corrections?fields(b.corrections,x=>update({corrections:{...b.corrections,...x}}),['ambient','Ambient factor'],['grouping','Grouping factor'],['other','Other factor']):
        fields(b,update,['factor','Combined factor'])}
      {fields(b,update,['override','Conductor override',options])}
      {b.override&&fields(b,update,['reason','Reason','text'])}
    </fieldset>
    <p>Leave override blank for the smallest documented size meeting segment limits. Use 1 only for a verified neutral factor. Check total budgets separately.</p>
    {setup()}</>;
    preview=<>{metric(ac?'Design current':'Total Isc',shown(ac?.current??dc?.isc,'A'))}
      {metric('Effective factor',shown(correction(b)))}{metric(b.override?'Override':'Proposed section',c?c.name+' · '+c.area+' mm²':'Not verified')}
      {metric('Corrected ampacity',shown(result?.ampacity,'A'))}
      {metric(ac?'Rise (+) / drop (−)':'Voltage drop',shown(ac?.applied?.rise??dc?.applied?.drop,'V'))}
      {metric('Segment change',shown(result?.percent,'%'))}{ac&&metric('Conductor loss',shown(ac.applied?.lossW,'W'))}
      <h3>Complete paths</h3>{paths.map((p,j)=><div key={j}>{metric(p.label,shown(p.percent,'%')+' / '+(p.max??'—')+'%')}{p.percent!=null&&p.max&&Math.abs(p.percent)>p.max+1e-8&&<strong>Above path budget</strong>}{p.terminal!=null&&metric('Estimated inverter voltage',shown(p.terminal,'V'))}</div>)}
      {!e.conductors.length&&<p>Add a conductor with resistance, temperature coefficient, current rating and source.</p>}
      {(ac?.candidates??dc?.candidates??[]).map(x=><div key={x.conductor}>{metric(e.conductors.find(c=>c.id===x.conductor)?.name??'Cable',
        x.errors.join(' · ')||('complete' in x&&!x.complete?'Not verified':shown(x.percent,'%')))}</div>)}</>;
  }
  if(section==='Protection'){
    const calc=t.devices.find(a=>a.id===id);
    const a=devices.find(a=>a.id===id);
    if(calc&&a){
      const p=i.devices?.find(x=>x.id===id&&x.feed===calc.feed)??{id,feed:calc.feed};
      const dc=legs.some(x=>x.side==='DC'&&x.id===calc.feed);
      const form=(...rows:Controls<typeof p>)=>fields(p,x=>edit({devices:replace(i.devices,{...p,...x})}),...rows);
      inputs=<><h3>{a.kind} · {a.name}</h3><fieldset disabled={readOnly}>
        {form(['category',calc.spd?'SPD type':'Utilization category','text'],['requiredCategory','Required type','text'])}
        {calc.spd?form(['uc','Uc / Ucpv (V)'],['minUc','Required Uc (V)'],['up','Up (kV)'],['withstand','Impulse withstand (kV)']):
          form(['poles','Poles'],['requiredPoles','Required poles'])}
        {calc.breaker&&form(['faultKA','Fault level (kA)'],['breakingKA','Breaking capacity (kA)'])}
        {calc.breaker&&dc&&form(['maxFuse','Max series fuse (A)'],['externalA','Other backfeed (A)'],['reverseLimit','Reverse limit (A)'])}
        {form(['coordination','Coordination study','text'],['source','Source / revision','text'])}
      </fieldset><p>Use ratings for the assigned circuit, voltage and pole arrangement. Confirm coordination and any integrated devices separately.</p>{setup()}</>;
      preview=<>{metric('Device voltage',shown(a.volts,'V'))}{!calc.spd&&<>{metric('Device current',shown(a.amps,'A'))}{metric('Circuit load',shown(calc.load,'A'))}
        {metric('Cable ampacity',shown(calc.ampacity,'A'))}</>}{calc.breaker&&dc&&<>{metric('Other parallel strings',shown(calc.reverse,'A'))}{metric('Total reverse current',shown(calc.reverseA,'A'))}</>}
        <p>{a.source}</p></>;
    }
  }
  if(section==='Boards'&&selected){
    const b=i.assemblies?.find(x=>x.id===id)??{id,parts:[]};
    const update=(x:Partial<typeof b>)=>edit({assemblies:replace(i.assemblies,{...b,...x})});
    const size=t.boards.find(x=>x.id===id)?.size;
    const board=r.boards.find(x=>x.id===id);
    inputs=<><h3>Rail components · mm</h3>
      <fieldset disabled={readOnly}>
        {b.parts.map((p,j)=><div key={j} className="inst-part">
          {fields(p,x=>update({parts:b.parts.map((v,k)=>k===j?{...v,...x}:v)}),['name','Part','text'],['rail','Rail'],['quantity','Qty'],['width','Width'],['height','Height'],['depth','Depth'])}
          <button aria-label={'Remove part '+(j+1)} onClick={()=>update({parts:b.parts.filter((_,k)=>k!==j)})}>×</button>
        </div>)}
        <button disabled={b.parts.length>=60} onClick={()=>update({parts:[...b.parts,{rail:1,quantity:1}]})}>Add component</button>
        <select aria-label="Add from equipment" value="" disabled={b.parts.length>=60} onChange={ev=>{
          const a=e.equipment.find(x=>x.id===ev.target.value);
          if(a)update({parts:[...b.parts,{rail:1,quantity:1,name:a.name}]});
        }}><option value="">Add from equipment…</option>{e.equipment.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select>
      </fieldset>
      <h3>Clearances and internal size · mm</h3><fieldset disabled={readOnly}>
        {fields(b,update,['entry','Cable entry',[['top','Top'],['bottom','Bottom'],['side','Side']]],['gap','Between rails'],['duct','Duct each side'],
          ['bend','Bend allowance'],['terminals','Terminal space'],['door','Door clearance'],['reserve','Spare rail (%)'],
          ['width','Usable width'],['height','Usable height'],['depth','Usable depth'],['source','Assembly source','text'])}
      </fieldset>
      <details><summary>Heat, environment and fault duty</summary><fieldset disabled={readOnly}>
        {fields(b,update,['heat','Loss (W)'],['dissipation','Dissipation (W)'],['environment','IP / site conditions','text'],
          ['faultKA','Prospective (kA)'],['duration','Clearing time (s)'],['shortKA','Withstand (kA)'],['seconds','Rated duration (s)'])}
      </fieldset></details></>;
    preview=<>{metric('Connected load',shown(board?.current,'A'))}{metric('Busbar',shown(board?.amps,'A'))}{metric('Ways in use',board?.used+' / '+board?.ways)}
      {metric('Occupied rails',size?.rails??'—')}{metric('Minimum internal W × H × D',size?[size.width,size.height,size.depth].join(' × ')+' mm':'Not verified')}
      <p>Enter each fitted part once with its actual dimensions. Reserve increases each rail’s width. Entry space includes bends and terminals. This is a preliminary envelope. Verify mounting, access, thermal and fault duty with the assembly supplier.</p></>;
  }
  if(section==='Earthing'&&selected){
    const p=i.earth?.find(x=>x.feed===id)??{feed:id};
    const form=(...rows:Controls<typeof p>)=>fields(p,x=>edit({earth:replace(i.earth,{...p,...x})}),...rows);
    const area=t.earth.find(x=>x.feed===id)?.thermal;
    inputs=<><h3>Protective conductor and bonding</h3><fieldset disabled={readOnly}>
      {form(['system','Earthing system','text'],['faultA','PE fault current (A)'],['seconds','Clearing time (s)'],['k','Material k'],
        ['minimum','Minimum PE (mm²)'],['area','Selected PE (mm²)'],['minBond','Min. bond (mm²)'],['bond','Selected bond (mm²)'])}
      </fieldset><h3>Test record</h3><fieldset disabled={readOnly}>
      {form(['continuity','Continuity (Ω)'],['continuityLimit','Continuity limit (Ω)'],['resistance','Earth resistance (Ω)'],['limit','Earth limit (Ω)'],['source','Design / test source','text'])}
      </fieldset></>;
    preview=<>{metric('Thermal area',shown(area,'mm²'))}
      {metric('Required PE',area&&p.minimum?shown(Math.max(area,p.minimum),'mm²'):'Not verified')}
      <p>Thermal area = I √t / k, for clearing times up to 5 seconds. Confirm material, insulation, installation minimum and the applicable test criteria independently.</p></>;
  }
  if(section==='DEWA'){
    const x=i.dewa;
    inputs=<><h3>Shams Dubai · preliminary LV screen</h3>
      <p>For a grid-connected low-voltage plot only. Use maximum deliverable AC power, approved plot loads and the current connection conditions.</p>
      <button disabled={readOnly} onClick={()=>edit({dewa:x?undefined:{scope:'LV grid'}})}>{x?'Remove DEWA screen':'Enable LV screen'}</button>
      {x&&<><h3>Plot totals · kW</h3><fieldset disabled={readOnly}>
        {fields(x,changes=>edit({dewa:{...x,...changes}}),['load','Approved TCL'],['excluded','Excluded load'],['cap','Connection point cap'],
          ['existing','Existing generation'],['existingUnits','Existing inverters'],['protection','Interface protection',[['integrated','Integrated'],['external','External']]],
          ['source','Approval reference','text'],['register','Register evidence','text'],['checked','Date checked','date'])}
      </fieldset><p>Exclude applicable public EV charging loads. Enter zero for confirmed exclusions or existing quantities of zero. Include all generation on the plot. Confirm the protection scheme at the actual plant boundary.</p></>}
      <a href="https://www.dewa.gov.ae/en/builder/shams-dubai-guides-tools/drrg/eligible-equipment-list" target="_blank" rel="noreferrer">Check eligible equipment ↗</a></>;
    preview=<>{x&&<>{metric('Eligible TCL',shown(t.dewa?.eligible,'kW'))}{metric('Plot allowance',shown(t.dewa?.allowance,'kW'))}
      {metric('Stricter limit',shown(t.dewa?.cap,'kW'))}{metric('Existing + proposed',shown(t.dewa?.total,'kW'))}
      {metric('Interface protection',t.dewa?.protection??'Not verified')}</>}
      <p>Connection Conditions v4.1 §2.2 · Standards v3.0 §2.2.1.2 and Appendix D. Confirm ambiguous thresholds and all current requirements with DEWA. No certification or approval.</p></>;
  }
  // Keep unrelated warnings (e.g. every circuit mentioning this DB) in Review & BOM.
  const relevant=r.findings.filter(f=>{
    if(section==='Basis')return f.text.startsWith('Installation · ');
    if(section==='DEWA')return f.text.startsWith('Shams Dubai · ');
    if(!selected)return false;
    if(section==='Protection')return f.text.startsWith((devices.find(a=>a.id===id)?.name??'')+' · ');
    if(section==='Earthing')return f.text.startsWith(selected.label+' · Earthing · ');
    if(section==='Cables'&&dc&&f.text.startsWith(dc.label+' · '))return true;
    return f.text.startsWith(selected.label+' · ')&&!f.text.includes(' · Earthing · ');
  });
  return <section className="inst">
    <div className="inst-row inst-switch">{sections.map(s=><button key={s} aria-pressed={section===s} onClick={()=>{open(s);if(![section,s].every(v=>v==='Cables'||v==='Earthing'))pick('');}}>{s}</button>)}
      <span style={{flex:1}}/>
      {working&&<button onClick={()=>{set(undefined);dirty(false);}}>Discard</button>}
      <button className="eng-apply" disabled={readOnly||!trial.parsed} onClick={()=>{if(trial.parsed)apply(trial.parsed);}}>Apply to drawing</button>
    </div>
    {trial.problem&&<p role="alert">{trial.problem}</p>}
    <div className="inst-grid"><div>
      {selected&&<label>{section==='Protection'?'Assigned device':section==='Boards'?'Distribution board':'Circuit'}
        <select value={id} onChange={ev=>pick(ev.target.value)}>{choices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>}
      {inputs??<><h3>{section==='Protection'?'Assign a protection device':'No connected circuit'}</h3>
        <p>{section==='Protection'?'Add a breaker, isolator, fuse or SPD in Equipment and assign it to a circuit.':'Connect strings and place boards in Electrical Design. Trace circuits shows the available paths.'}</p>{setup()}</>}
    </div><div className="inst-preview">
      <h3>{working?'Live preview':'Drawing values'}</h3>
      {trial.problem?<p>Fix the input above to refresh the preview.</p>:<>{preview}
        {relevant.map((f,j)=><div className="eng-issue" key={j}><b data-kind={f.level}>{f.level==='Missing'?'Not verified':f.level}</b><span>{f.text}</span></div>)}</>}
    </div></div>
  </section>;
}
