import {InstallationDesk} from './InstallationDesk';
import {correction} from '../../../../api/src/drawings/installation-calculations';
import {ConnectionTotals} from './Capacity';
import {connectionConflict,optimizerProfile,severityOf} from '../sizing';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {PrimaryEquipment,replacePrimary} from './PrimaryEquipment';
import {ScheduleFields} from './ScheduleFields';
import {keyOf,pinOf,type Group} from '../../../../api/src/projects/catalog-links';
import {ModelReference} from '../../projects/EquipmentMedia';
import {currentModels,typeLabel} from '../../projects/EquipmentFilters';
import {useState,useRef,useEffect,type ReactNode} from 'react';
import {call,scopedFetch} from '../../session';
import type {Model} from '../../../../api/src/catalog';
import {newEngineering,networkError,pruneNetwork,type Engineering} from '../../../../api/src/drawings/topology';
import {electricalReport,type ElectricalReport} from '../../../../api/src/drawings/engineering';
import {uid,type Drawing} from '../model';
import './engineering.css';

const tabs=['Strings & MPPT','Combiners','Conductors','DC routes','Equipment','Review & BOM','Power flow','Cable sizing'];
type Props={installation?:boolean;focusDevice?:string;focusString?:string;save:(revision:boolean)=>void;saving:boolean;message:string;d:Drawing;report:ElectricalReport;readOnly:boolean;change:(d:Drawing)=>boolean;close:()=>void;inspect:(id:string)=>void;id:string;version:number;dirty:boolean};
const value=(f:FormData,k:string)=>String(f.get(k)??'').trim();
const num=(f:FormData,k:string)=>value(f,k)?Number(value(f,k)):undefined;
const show=(v?:number,unit='')=>v===undefined?'—':v.toFixed(2)+unit;
function field(title:string,k:string,v?:number,min=.000001,max=1000000,required=false,step='any'){
  return <label>{title}<input type="number" name={k} min={min} max={max} required={required} step={step} defaultValue={v} placeholder="Unknown"/></label>;
}
function line(title:string,k:string,v?:string,required=false){
  return <label>{title}<input name={k} maxLength={k==='name'?60:160} defaultValue={v} placeholder={required?'Required':'Unknown'} required={required} pattern={required?'.*\\S.*':undefined}/></label>;
}
function select(title:string,k:string,v:string|number,items:[string|number,string][]){
  return <label>{title}<select name={k} defaultValue={v}>{items.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>;
}
function InverterChoice({models,pin}:{models:Model[];pin:{id:string;version:number;label:string}}){
  const key=(m:{id:string;version:number})=>m.id+'/'+m.version;
  const [value,pick]=useState(key(pin));
  const selected=models.find(m=>key(m)===value);
  return <>
    <label>Catalog inverter<select name="model" value={value} onChange={ev=>pick(ev.target.value)}>
      {!models.some(m=>key(m)===key(pin))&&<option value={key(pin)} disabled>{pin.label} · Retired</option>}
      {models.map(m=><option key={key(m)} value={key(m)}>{m.data.manufacturer} {m.data.model} R{m.version}</option>)}
    </select></label>
    {selected?.data.kind==='inverter'&&selected.data.mpptInputs&&<small>Inputs per MPPT · {selected.data.mpptInputs.join(' / ')}</small>}
    {selected&&<ModelReference kind="inverter" media={selected.media} pin={{id:selected.id,version:selected.version,label:selected.data.manufacturer+' '+selected.data.model}}/>}
  </>;
}
const choices=(items:string[]):[string,string][]=>items.map(x=>[x,x]);
function table(cols:string[],rows:ReactNode[][]){
  return <div className="eng-table"><table><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>
    {!rows.length&&<p>No records yet</p>}</div>;
}
const replace=<T extends {id:string},>(rows:T[],row:T)=>rows.some(c=>c.id===row.id)?rows.map(c=>c.id===row.id?row:c):[...rows,row];
const name=(s?:string)=>line('Name','name',s,true);
const source=(s?:string)=>line('Source / revision','source',s);
function download(data:unknown){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='SolarCAD-engineering.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function EngineeringDesk(props:Props){
  const {id,change,close,inspect,saving,save}=props;
  const [pending,draft]=useState(false);
  const [revisions,list]=useState<{version:number}[]>([]);
  const [past,view]=useState<{version:number;snapshot:Drawing}>();
  const [loading,wait]=useState(false);
  const history='drawings/'+id+'/sheets';
  const d=past?.snapshot??props.d;
  const r=past?electricalReport(d):props.report;
  const readOnly=props.readOnly||!!past||loading||saving;
  const version=past?.version??props.version;
  const dirty=!past&&props.dirty;
  const ref=useRef<HTMLDialogElement>(null);
  const [tab,go]=useState(props.installation?7:props.focusDevice!==undefined?4:0),[selected,pick]=useState(props.focusDevice??props.focusString??''),[error,fail]=useState(''),[notice,info]=useState('');
  const [catalog,setModels]=useState<Model[]>([]),[libraryError,setLibraryError]=useState(false);
  const [reference,chooseReference]=useState('');
  const active=catalog.filter(m=>!m.retired);
  const models=active.filter(m=>m.data.kind==='inverter');
  const chosen=catalog.find(m=>m.id===reference);
  const e=d.engineering??newEngineering();
  useEffect(()=>{
    const dialog=ref.current!;dialog.showModal();
    scopedFetch('/api/v1/catalog').then(async resp=>{
      if(!resp.ok)throw Error();
      setModels((await resp.json()).models.sort((a:Model,b:Model)=>a.data.manufacturer.localeCompare(b.data.manufacturer)||a.data.model.localeCompare(b.data.model)||b.version-a.version));
    }).catch(()=>setLibraryError(true));
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{
    if(!props.version)return;
    let active=true;
    call<{version:number}[]>(history).then(items=>{if(active)list(items);}).catch(()=>{if(active)fail('Revision history unavailable.');});
    return ()=>{active=false;};
  },[props.version,history]);
  async function openRevision(v:string){
    choose('');
    if(!v)return view(undefined);
    wait(true);
    try{view(await call<{version:number;snapshot:Drawing}>(history+'/'+v));}
    catch{fail('Could not load the saved revision.');}
    finally{wait(false);}
  }
  function choose(k:string){draft(false);pick(k);fail('');info('');}
  function apply(patch:Partial<Engineering>,drawing=d,key=selected){
    if(readOnly)return;
    const doc=pruneNetwork({...drawing,engineering:{...e,...patch,revision:(d.engineering?.revision??0)+1}});
    const issue=networkError(doc);
    if(issue)return fail(issue);
    if(doc.engineering.equipment.length>100||doc.engineering.combiners.length>50||doc.engineering.conductors.length>100)
      return fail('Equipment limit reached.');
    const conflict=connectionConflict(d,doc);
    if(conflict)return fail(conflict.text+' '+(conflict.fix??'Check the manufacturer restrictions.'));
    if(!change(doc))return fail('Resolve pending drawing edits first.');
    choose(key);info('Applied to drawing · Save to retain this revision');
  }
  function form(key:string,action:string,submit:(f:FormData)=>void,body:ReactNode,remove?:()=>void){
    return <form onInput={()=>{draft(true);info('Apply form changes before saving or switching tabs.');}} key={key+':'+e.revision+':'+(past?.version??'live')} onSubmit={ev=>{ev.preventDefault();fail('');info('');submit(new FormData(ev.currentTarget));}}>
      <fieldset disabled={readOnly}>{body}<div className="eng-actions"><button className="eng-apply">{action}</button>
      {remove&&<button type="button" onClick={remove}>Delete</button>}</div></fieldset></form>;
  }
  function edit(key:string,label='Edit'){return <button aria-pressed={selected===key} onClick={()=>choose(key)}>{label}</button>;}
  function strings(){
    const slots=r.trackers.flatMap(v=>v.inputs.map(t=>({...t,name:v.name+' / MPPT '+t.mppt,key:v.id+'/'+t.mppt,inverter:v.id})));
    const s=d.strings.find(s=>s.id===selected)??d.strings[0];
    const t=slots.find(t=>t.key===selected);
    const track=e.trackers.find(x=>x.inverter===t?.inverter&&x.mppt===t?.mppt);
    return <>
      <h3>String configuration</h3>
      {table(['String','Modules','Connection','Imp / Isc (A)','Cold Voc (V)','Cold / hot Vmp (V)','Review'],r.strings.map(({s,n,imp,isc,cold,upper,hot,inv,issues})=>[
        edit(s.id,s.name),n,inv<0?'Unassigned':(s.combiner?(e.combiners.find(b=>b.id===s.combiner!.id)?.name+' · IN '+s.combiner.input+' → '):'')+inverterName(d,inv)+' / MPPT '+s.mppt+' · P'+(s.port??1),
        show(imp)+' / '+show(isc),show(cold),show(upper)+' / '+show(hot),past?issues.length:<button onClick={()=>{close();inspect(s.id);}}>{issues.length?issues.length+' findings':'Inspect'}</button>
      ]))}
      {!s&&<p>Create strings on the plan to assign inverter inputs.</p>}
      {s&&!t&&form('connect'+s.id,'Apply connection',f=>{
        const [inverter,mppt,port]=value(f,'target').split('/');
        const [box,input]=value(f,'box').split('/');
        if(box&&!inverter)return fail('Choose an inverter input for this combiner.');
        const next={...s,inverter:inverter||null,mppt:Number(mppt)||1,port:Number(port)>1?Number(port):undefined,
          combiner:box?{id:box,input:Number(input)}:undefined};
        if(next.inverter!==s.inverter||next.mppt!==s.mppt){next.positive=undefined;next.negative=undefined;}
        apply({},{...d,strings:d.strings.map(c=>c===s?next:c)},s.id);
      },<><strong>{s.name}</strong>{select('Inverter / MPPT / port','target',s.inverter?s.inverter+'/'+s.mppt+'/'+(s.port??1):'',
        [['','Unconnected'],...slots.flatMap(t=>Array.from({length:t.limit.ports},(_,i):[string,string]=>[t.key+'/'+(i+1),t.name+' · P'+(i+1)]))])}
        {select('Combiner input','box',s.combiner?s.combiner.id+'/'+s.combiner.input:'',[['','Direct'],...e.combiners.flatMap(b=>Array.from({length:b.inputs},(_,i):[string,string]=>[b.id+'/'+(i+1),b.name+' · IN '+(i+1)]))])}</>)}
      <h3>MPPT configurations</h3>
      {!d.equipment?.inverter&&form('manual-profile','Set MPPT count',f=>{
        const n=num(f,'trackerCount')!;
        if(d.strings.some(s=>s.mppt>n)||e.trackers.some(t=>t.mppt>n))return fail('Remove unused profiles and reassign affected strings first.');
        apply({trackerCount:n});
      },<>{field('Independent MPPTs per inverter','trackerCount',e.trackerCount,1,16,true,'1')}
        <small>{e.trackerCount?'Manual profile':'Reference layout only. Confirm the manufacturer count.'}</small></>)}
      {table(['Tracker','Ports','Strings','Imp / limit (A)','Isc / limit (A)','MPPT window (V)','DC max (V)'],slots.map(t=>[
        edit(t.key,t.name),t.limit.ports,t.strings.map(id=>d.strings.find(s=>s.id===id)?.name).join(', ')||'Free',
        show(t.imp)+' / '+show(t.limit.maxImp),show(t.isc)+' / '+show(t.limit.maxIsc),show(t.limit.minMppt)+' – '+show(t.limit.maxMppt),show(t.limit.maxV)
      ]))}
      {t&&form(t.key,'Apply tracker',f=>{
        const contacts=(k:string)=>value(f,k)?value(f,k).split(/\s*[/,;]\s*/).map(n=>n==='?'?null:+n):undefined;
        const inputImp=contacts('socketImp'),inputIsc=contacts('socketIsc');
        if([inputImp,inputIsc].some(a=>a?.some(v=>v!==null&&!(v>0&&v<=100000))))return fail('Check the input current limits.');
        const row={inverter:t.inverter,mppt:t.mppt,ports:num(f,'ports')??track?.ports,inputImp,inputIsc,maxV:num(f,'maxV'),minMppt:num(f,'minMppt'),maxMppt:num(f,'maxMppt'),
          maxImp:num(f,'maxImp'),maxIsc:num(f,'maxIsc'),source:value(f,'source')};
        apply({trackers:[...e.trackers.filter(x=>x!==track),row]});
      },<><strong>{t.name}</strong>{d.equipment?.mpptInputs?<small>{t.limit.ports} physical input{t.limit.ports===1?'':'s'} · Inverter specification</small>:field('Physical inputs','ports',track?.ports,1,32,false,'1')}
        {line('Input Imp (A)','socketImp',track?.inputImp?.map(x=>x??'?').join(' / '))}
        {line('Input Isc (A)','socketIsc',track?.inputIsc?.map(x=>x??'?').join(' / '))}
        <small>One value or one per socket separated by / · ? for unknown. Catalog limits still apply.</small>{field('DC max (V)','maxV',track?.maxV)}
        {field('MPPT min (V)','minMppt',track?.minMppt)}{field('MPPT max (V)','maxMppt',track?.maxMppt)}
        {field('Operating limit (A)','maxImp',track?.maxImp)}{field('Short circuit limit (A)','maxIsc',track?.maxIsc)}{source(track?.source)}</>,
        track?()=>apply({trackers:e.trackers.filter(x=>x!==track)}):undefined)}
      <p>Select a string or tracker to edit. Blank tracker limits inherit the inverter ratings. The stricter value applies. Rewiring retires disconnected cable routes.</p>
      {d.equipment?.inverter&&<><h3>Inverter revision · {d.equipment.inverter.label} R{d.equipment.inverter.version}</h3>
      {libraryError?<p>Catalog unavailable</p>:!!models.length&&form('revision','Apply inverter',f=>{
        const m=models.find(m=>m.id+'/'+m.version===value(f,'model'));
        if(!m||m.data.kind!=='inverter')return fail('Select a catalog revision.');
        try{apply({},replacePrimary(d,undefined,m));}
        catch(error){fail((error as Error).message);}
      },<InverterChoice pin={d.equipment.inverter} models={models}/>)}</>}
    </>;
  }
  function link(f:FormData,c?:Engineering[Group][number]){
    const key=value(f,'catalog');
    const m=catalog.find(m=>keyOf(m)===key);
    return m?pinOf(m):c?.catalog&&keyOf(c.catalog)===key?c.catalog:undefined;
  }
  function boxes(){
    const c=e.combiners.find(b=>b.id===selected);
    return <><h3>DC combiners {edit('','New combiner')}</h3>
      <p>Combined inputs share one output port. Separate outputs each use a distinct port on the same inverter. Assign strings in Strings &amp; MPPT.</p>
      {table(['Combiner','Output','Used / inputs','Peak Isc (A)','Max (A)','Cold Voc (V)','Max (V)','Source'],r.combiners.map(b=>[
        <>{edit(b.id,b.name)}{b.catalog&&<small> R{b.catalog.version}</small>}</>,b.mode,b.used+' / '+b.inputs,show(b.isc),show(b.maxA),show(b.cold),show(b.maxV),b.source||'—']))}
      {form(selected,c?'Update combiner':'Add combiner',f=>{
        const id=c?.id??uid();
        apply({combiners:replace(e.combiners,{id,position:c?.position,catalog:link(f,c),name:value(f,'name'),mode:value(f,'mode') as 'Combined'|'Separate',
          inputs:num(f,'inputs')!,maxV:num(f,'maxV'),maxA:num(f,'maxA'),source:value(f,'source')})},d,id);
      },<ScheduleFields group="combiners" entry={c} models={catalog} frames={0}/>,
        c?()=>apply({combiners:e.combiners.filter(b=>b!==c)},d,''):undefined)}</>;
  }
  function conductors(){
    const c=e.conductors.find(c=>c.id===selected);
    return <><h3>Conductor library {edit('','New conductor')}</h3>
      <p>Enter manufacturer DC resistance at 20 °C and base ampacity for the intended installation. Only fully sourced entries are candidates.</p>
      {table(['Conductor','Material','mm²','Ω/km at 20 °C','α / °C','Rated A','Source'],e.conductors.map(c=>[
        <>{edit(c.id,c.name)}{c.catalog&&<small> R{c.catalog.version}</small>}</>,c.material,c.area,c.resistance??'—',c.alpha??'—',show(c.amps),c.source||'—']))}
      {form(selected,c?'Update conductor':'Add conductor',f=>{
        const id=c?.id??uid();
        apply({conductors:replace(e.conductors,{id,catalog:link(f,c),name:value(f,'name'),material:value(f,'material') as 'Copper'|'Aluminium',area:num(f,'area')!,
          resistance:num(f,'resistance'),alpha:num(f,'alpha'),amps:num(f,'amps'),source:value(f,'source')})},d,id);
      },<ScheduleFields group="conductors" entry={c} models={catalog} frames={0}/>,
      c?()=>apply({conductors:e.conductors.filter(x=>x!==c)},d,''):undefined)}</>;
  }
  function routes(){
    const feed=r.routes.find(c=>c.id===selected)??r.routes[0];
    const c=feed?.route;
    return <><h3>DC cable schedule</h3>
      {table(['Circuit','Imp / Isc (A)','Length (m)','Proposed','Applied','Drop (V)','Drop (%)','Ampacity (A)'],r.routes.map(f=>[
        edit(f.id,f.label),show(f.imp)+' / '+show(f.isc),f.route?.length??'—',f.proposed?f.proposed.area+' mm²':'—',
        (f.route?.override?'Override · ':'')+(e.conductors.find(c=>c.id===f.applied?.conductor)?.name??'—'),show(f.applied?.drop),show(f.applied?.percent),show(f.applied?.ampacity)
      ]))}
      <p>The smallest entered section meeting all route limits is proposed. Each segment uses its own drop limit. Confirm installation conditions and protection separately.</p>
      {!e.conductors.length&&<p>Add sourced conductors to compare sections.</p>}
      {feed&&<><h3>{feed.label} · {show(feed.vmp,' V')} at STC</h3>
      {form(feed.id,'Apply route',f=>{
        const row={feed:feed.id,length:num(f,'length'),method:value(f,'method'),temperature:num(f,'temperature'),
          corrections:c?.corrections,factor:c?.corrections?undefined:num(f,'factor'),maxDrop:num(f,'maxDrop'),designA:num(f,'designA'),protection:num(f,'protection'),source:value(f,'source'),
          override:value(f,'override')||undefined,reason:value(f,'reason')};
        apply({routes:[...e.routes.filter(x=>x!==c),row]},d,feed.id);
      },<>{field('One-way length (m)','length',c?.length)}{line('Installation method','method',c?.method)}
        {field('Conductor temp (°C)','temperature',c?.temperature,-50,120)}{c?.corrections?<span>Split factor · {show(correction(c))} · Edit in Cable sizing</span>:field('Correction factor','factor',c?.factor,.001,1)}
        {field('Drop limit (%)','maxDrop',c?.maxDrop,.001,100)}{field('Design current (A)','designA',c?.designA)}
        {field('Protection (A)','protection',c?.protection)}{source(c?.source)}
        {select('Conductor override','override',c?.override??'',[['','Use proposal'],...e.conductors.map((x):[string,string]=>[x.id,x.name])])}
        {line('Override reason','reason',c?.reason)}</>,c?()=>apply({routes:e.routes.filter(x=>x!==c)}):undefined)}
      {!!feed.candidates.length?table(['Candidate','Ω/km at T','Corrected A','Drop (V)','Drop (%)','Screening'],feed.candidates.map(v=>[
        e.conductors.find(x=>x.id===v.conductor)?.name,v.resistance.toFixed(4),show(v.ampacity),v.drop.toFixed(4),v.percent.toFixed(4),v.errors.join(' · ')||'Within entered limits'
      ])):<p>Unknown cable sizing · Complete all route and conductor inputs with sources.</p>}</>}
    </>;
  }
  function equipment(){
    const c=e.equipment.find(x=>x.id===selected);
    return <><h3>Design assumptions · {show(r.ac.acKw,' kW')} / {show(r.ac.kva,' kVA')} / {show(r.ac.acA,' A')}</h3>
      {form('ac','Apply basis',f=>{
        const coldC=num(f,'coldC'),hotC=num(f,'hotC');
        if((coldC===undefined)!==(hotC===undefined))return fail('Enter both module temperatures or leave both empty.');
        apply({basis:value(f,'basis'),acV:num(f,'acV'),phases:num(f,'phases') as 1|3|undefined,pf:num(f,'pf')},
          {...d,climate:coldC!==undefined&&hotC!==undefined?{coldC,hotC}:undefined});
      },
        <>{line('Design basis / references','basis',e.basis)}{field('Cold module (°C)','coldC',d.climate?.coldC,-100,25)}
        {field('Hot module (°C)','hotC',d.climate?.hotC,25,120)}{field('AC line voltage (V)','acV',e.acV)}
        {select('Phases','phases',e.phases??'',[['','Unknown'],[1,'Single phase'],[3,'Three phase']])}{field('Power factor','pf',e.pf,.01,1)}</>)}
      <details className="eng-pair"><summary>Primary module and inverter</summary>
        <p>Choose a module, an inverter or both. Check the layout and engineering findings before saving.</p>
        {libraryError?<p>Equipment library unavailable.</p>:form('primary','Apply equipment',f=>{
          try{
            const selected=(k:string)=>catalog.find(m=>keyOf(m)===value(f,k));
            apply({},replacePrimary(d,selected('module'),selected('inverter'),{arrange:f.has('arrange'),expand:f.has('expand')}));
          }catch(error){fail((error as Error).message);}
        },<PrimaryEquipment catalog={catalog} d={d}/>)}
      </details>
      <h3>Equipment references</h3>
      <label>Catalog model<select value={reference} onChange={event=>chooseReference(event.target.value)}>
        <option value="">Choose a model to inspect…</option>
        {currentModels(active).map(m=><option key={m.id} value={m.id}>{typeLabel(m.data.kind)} · {m.data.manufacturer} {m.data.model} · R{m.version}</option>)}
      </select></label>
      {chosen&&<ModelReference kind={chosen.data.kind} media={chosen.media} pin={{id:chosen.id,version:chosen.version,label:chosen.data.manufacturer+' '+chosen.data.model}}/>}
      <div className="eng-stats"><span>Storage <b>{r.summary.batteryUnits} · {show(r.summary.nominalKwh," kWh nominal")}</b></span><span>Optimizers <b>{r.summary.optimizers}</b></span><span>Mounting units <b>{r.summary.mountingUnits} · {r.summary.drawnFrames} drawn frames</b></span></div>
      <h3>Equipment schedule {edit('','New device')}</h3>
      <p>Assign a device to one circuit to check that branch. Leave it unassigned for plant screening. Use a separate row for each circuit.</p>
      {table(['Equipment','Type','Qty','Voltage (V)','Current (A)','Capacity','Source'],e.equipment.map(x=>[
        <>{edit(x.id,x.name)}{x.catalog&&<small> R{x.catalog.version}</small>}</>,x.kind,x.quantity,show(x.volts),show(x.amps),show(x.capacity,x.kind==='Transformer'?' kVA':x.kind==='Battery'?' kWh':' kW'),x.source||'—'
      ]))}
      {form(selected,c?'Update device':'Add device',f=>{
        const id=c?.id??uid();
        apply({equipment:replace(e.equipment,{id,feed:value(f,'feed')||undefined,circuit:value(f,'circuit') as 'AC'|'DC'|'AC/DC'||undefined,catalog:link(f,c),name:value(f,'name'),kind:value(f,'kind') as Engineering['equipment'][number]['kind'],
          quantity:num(f,'quantity')!,volts:num(f,'volts'),amps:num(f,'amps'),capacity:num(f,'capacity'),source:value(f,'source')})},d,id);
      },<ScheduleFields group="equipment" optimizer={selected==='new-optimizer'?optimizerProfile(d):undefined} legs={r.network.legs} entry={c} models={catalog} frames={d.structures?.length??0}/>,
      c?()=>apply({equipment:e.equipment.filter(x=>x!==c)},d,''):undefined)}</>;
  }
  function powerFlow(){
    const f=e.feeder;
    const margin=(v?:number)=><span style={{color:v===undefined?'#dab173':v<0?'#ff9489':'#82e3c0'}}>{show(v)}</span>;
    return <>
      <h3>MPPT headroom · connected inputs</h3>
      <p>Smallest margin at each input. Negative values exceed the entered limit. A dash means the temperature or rating is missing.</p>
      {table(['Inverter','MPPT','Strings','DC kWp','Cold Voc · V','Hot Vmp min · V','Cold Vmp max · V','Imp · A','Isc · A'],
        r.margins.map(m=>[m.name,m.mppt,m.strings,show(m.kw),...[m.cold,m.hot,m.upper,m.imp,m.isc].map(margin)]))}
      <h3>DC loop losses at rated operating current</h3>
      {table(['Circuit','Cable','Loop Ω','Drop %','Heat W'],r.routes.map(a=>[a.label,
        e.conductors.find(c=>c.id===a.applied?.conductor)?.name??'Incomplete',
        a.applied&&a.route?.length?(2*a.route.length*a.applied.resistance/1000).toFixed(4):'—',
        show(a.applied?.percent),show(a.applied?a.imp*a.applied.drop:undefined)]))}
      {r.boards.length>0&&<>
        <h3>AC distribution boards</h3>
        <p>Each board includes its assigned inverter outputs. Connect and edit ways in Electrical Design.</p>
        {table(['Board','Used / ways','Supply','Solar CB (A)','AC kW','Load A','Rating A','Rating V','Source'],r.boards.map(b=>[
          b.name,b.used+' / '+b.ways,r.boards.find(v=>v.id===b.upstream)?.name||b.inlets.map(a=>'Way '+a.way+' · '+inverterName(d,a.inverter)).join(', ')||'—',
          show(b.solarBreaker),show(b.kw),show(b.current),show(b.amps),show(b.volts),b.source||'—'
        ]))}
      </>}
      {!!e.installation?.branches?.length&&<p>AC branches are recorded under Cable sizing. Use AC circuit losses in Wired simulation to include each run once. The combined feeder below is a separate scenario.</p>}
      <h3>AC feeder · combined inverter output</h3>
      <p>{show(r.ac.acKw,' kW')} · {show(r.ac.acA,' A')} · {e.phases??'—'} phase · {show(e.acV,' V')} · PF {show(e.pf)}. Set the supply in Equipment and cable data in Conductors. Balanced full load, lagging power factor.</p>
      {e.conductors.length?form('feeder',f?'Update feeder':'Add feeder',data=>apply({feeder:{
        conductor:value(data,'conductor'),length:num(data,'length')!,temperature:num(data,'temperature')!,factor:num(data,'factor')!,
        protection:num(data,'protection')!,reactance:num(data,'reactance')!,maxDrop:num(data,'maxDrop')!,source:value(data,'source')
      }}),<>
        {select('Feeder conductor','conductor',f?.conductor??e.conductors[0].id,e.conductors.map(c=>[c.id,c.name]))}
        {field('One-way length (m)','length',f?.length,.000001,1000000,true)}
        {field('Conductor temp (°C)','temperature',f?.temperature,-50,120,true)}
        {field('Ampacity factor','factor',f?.factor,.001,1,true)}
        {field('Reactance (Ω/km)','reactance',f?.reactance,0,1000,true)}
        {field('Protection (A)','protection',f?.protection,.000001,1000000,true)}
        {field('Voltage change limit (%)','maxDrop',f?.maxDrop,.001,100,true)}
        {line('Feeder reference','source',f?.source,true)}
      </>,f?()=>apply({feeder:undefined}):undefined):<button onClick={()=>{go(2);choose('');}}>Add a conductor first</button>}
      {r.feeder&&<div className="eng-stats"><span>Corrected ampacity<b>{show(r.feeder.ampacity,' A')}</b></span>
        <span>Voltage change<b>{show(r.feeder.drop,' V')} · {show(r.feeder.percent,' %')}</b></span>
        <span>AC feeder loss<b>{show(r.feeder.lossKw*1000,' W')}</b></span></div>}
      {r.findings.filter(a=>a.text.startsWith('AC feeder')).map(a=><p key={a.text} role="alert">{a.text}</p>)}
      <p>Loss estimates are screening values. Enable the corresponding loss terms in Energy analysis → Wired simulation. Avoid counting the same loss under Other loss.</p>
    </>;
  }
  function review(){
    return <><ConnectionTotals c={r.capacity}/><h3>Bill of materials <button onClick={()=>download({id,version,dirty,name:d.name,...r})}>Export report · JSON</button></h3>
      {table(['Item','Quantity','Unit','Reference'],r.bom.map(b=>[b.item,Number(b.quantity.toFixed(5)),b.unit,b.source||'Unknown']))}
      <h3>Approval checks <button onClick={()=>fail('Approval blocked · '+r.approval.reasons[0]+(r.findings.length?' Independent review required.':''))}>Request approval</button></h3>
      <p>{r.scope}</p><p>Design basis · {e.basis||'Unknown'} · {d.equipment?.module&&d.equipment.inverter?'Pinned catalog revisions':d.equipment?'One catalog revision · Check remaining ratings':d.ratings?'Manual ratings':'Reference data'}</p>
      {r.findings.map((f,i)=><div className="eng-issue" key={i}><b data-kind={f.level}>{severityOf(f)}</b><span>{f.text}</span>
        {!past&&f.stringId&&<button onClick={()=>{close();inspect(f.stringId!);}}>Inspect</button>}</div>)}
    </>;
  }
  function leave(){
    return tab!==7||!pending||window.confirm('Discard unapplied cable sizing changes?');
  }
  return <dialog ref={ref} className="eng" onCancel={ev=>{ev.preventDefault();if(leave())close();}} aria-label="Electrical engineering">
    <header><div><small>SOLARCAD &nbsp; / &nbsp; ELECTRICAL DESIGN &nbsp; · &nbsp; SC-E1</small><h2>Electrical engineering</h2></div>
      <div className="eng-metrics">{r.strings.length} strings &nbsp; · &nbsp; {show(r.ac.acKw,' kW AC')} &nbsp; · &nbsp; {r.findings.length} findings</div>
      {!!revisions.length&&<select aria-label="Engineering revisions" disabled={saving||loading||tab===7&&pending} value={past?.version??''} onChange={ev=>void openRevision(ev.target.value)}>
        <option value="">Live drawing</option>{revisions.map(x=><option key={x.version} value={x.version}>Saved v{x.version}</option>)}</select>}
      {!props.readOnly&&!past&&<button className="eng-apply" disabled={readOnly||pending} title="Save drawing and SLD snapshot" onClick={()=>{choose(selected);save(true);}}>Save revision</button>}
      <button onClick={()=>{if(leave())close();}}>Close</button></header>
    <nav>{tabs.map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>{if(i!==tab&&leave()){go(i);choose('');}}}>{t}</button>)}</nav>
    <div className="eng-body" key={tab}>{tab===7?<InstallationDesk key={(past?.version??'live')+':'+(d.engineering?.revision??0)} d={d} e={e} report={r} readOnly={readOnly} apply={apply} dirty={draft} jump={n=>{if(leave()){go(n);choose('');}}}/>:[strings,boxes,conductors,routes,equipment,review,powerFlow][tab]()}</div>
    <footer><span>{loading?'Loading…':saving?'Saving…':readOnly?'Read only · v'+version:dirty?'Unsaved changes':version?'Saved · v'+version:'Working draft'} · Basis R{d.engineering?.revision??0}</span>
      {error||props.message?<strong role="alert">{error||props.message}</strong>:<span role="status">{notice||'Screening only · Independent review required'}</span>}
      <button onClick={()=>{if(leave()){go(5);choose('');}}}>Review findings</button></footer>
  </dialog>;
}
