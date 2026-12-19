import type {ElectricalReport} from '../../../../api/src/drawings/engineering';
import {useState} from 'react';
import {sockets} from './wiring';
import {disconnect,isBoard,list,put,removeCabinet,revise,routes,splitRun,type Cabinet,type Cabinets} from './cabinets';
import './cabinets.css';

const options=(n:number)=>Array.from({length:n},(_,i)=>i+1);
function Connections({c,b}:{c:Cabinets;b:Cabinet}){
  const {d}=c,ac=isBoard(b);
  const strings=d.strings.filter(s=>s.combiner?.id===b.id);
  const used=ac?b.inlets.map(a=>a.way):strings.map(s=>s.combiner!.input);
  const free=options(ac?b.ways:b.inputs).filter(i=>!used.includes(i));
  const inverters=d.inverters.map((v,i)=>({id:v.id,name:'INV-'+(i+1)}));
  const available=inverters.filter(v=>!d.engineering?.boards?.some(t=>t.inlets.some(a=>a.inverter===v.id)));
  const inlet=d.strings.filter(s=>!s.combiner&&s.panels.length);
  const target=(s:typeof strings[number])=>s.inverter+'/'+s.mppt+'/'+(s.port??1);
  const fixed=!ac&&b.mode==='Combined'&&strings[0];
  const [stringId,choose]=useState('');
  const circuit=inlet.find(s=>s.id===stringId)??inlet[0];
  const targets=inverters.flatMap(v=>sockets(d,v.id).flatMap(t=>{
    const value=v.id+'/'+t.mppt+'/'+t.slot;
    if(fixed?target(fixed)!==value:strings[0]&&v.id!==strings[0].inverter||
      d.strings.some(s=>s!==circuit&&target(s)===value))return [];
    return [{value,label:v.name+' · MPPT '+t.mppt+' / P'+t.slot}];
  }));
  const ready=ac?!!available.length:!!circuit&&!!targets.length;
  return <>
    <strong>{ac?'Inverter outputs':'String inputs'} · {used.length}/{ac?b.ways:b.inputs}</strong>
    {used.sort((a,b)=>a-b).map(i=>{
      const s=strings.find(s=>s.combiner!.input===i);
      const inv=inverters.find(v=>v.id===(ac?b.inlets.find(t=>t.way===i)?.inverter:s?.inverter));
      return <div key={i} className="cab-link"><span>{ac?'Way '+i+' · '+inv?.name:
        'IN '+i+' · '+s?.name+' → '+inv?.name+' / MPPT '+s?.mppt+' P'+(s?.port??1)}</span>
        <button type="button" aria-label={'Disconnect '+(ac?'way ':'input ')+i}
          onClick={()=>{if(ac||window.confirm('Disconnect this string from the combiner and inverter? Its panels stay in the string.'))c.apply(disconnect(d,b,i));}}>Disconnect</button></div>;
    })}
    {!free.length?<small>All inputs are in use.</small>:<form onSubmit={e=>{
      e.preventDefault();
      const f=new FormData(e.currentTarget),way=Number(f.get('way'));
      if(ac)c.apply(put(d,{...b,inlets:[...b.inlets,{way,inverter:String(f.get('inv'))}]}));
      else{
        const [inverter,m,p]=String(f.get('slot')).split('/');
        const next={...circuit,inverter,mppt:Number(m),port:Number(p)>1?Number(p):undefined,combiner:{id:b.id,input:way}};
        c.apply(revise({...d,strings:d.strings.map(s=>s===circuit?next:s)},{}));
      }
    }}>
      {ac?<label>AC inverter<select name="inv" required disabled={!available.length}>{!available.length&&<option value="">No free outputs</option>}{available.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>:
      <><label>PV string<select disabled={!inlet.length} value={circuit?.id??''} onChange={e=>choose(e.target.value)} required>
        {!inlet.length&&<option value="">No free strings</option>}{inlet.map(s=><option key={s.id} value={s.id}>{s.name}{s.inverter?' · direct':''}</option>)}</select></label>
        <label>Output to inverter<select name="slot" key={circuit?.id} defaultValue={circuit&&target(circuit)} required>
          {targets.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        <small>{b.mode==='Combined'?'Combined inputs share one MPPT port.':'Separate outputs use distinct ports on one inverter.'}</small></>}
      <div className="cab-pair"><label>{ac?'Board way':'Box input'}<select name="way" required>{free.map(i=><option key={i}>{i}</option>)}</select></label>
        <button className="cab-primary" disabled={!ready}>{ac?'Connect inverter':'Connect string'}</button></div>
      {!ready&&<small>{ac?'Add an inverter or free an AC output.':!circuit?'Create a string or free a combiner input.':'Free a compatible MPPT port or use another string.'}</small>}
    </form>}
  </>;
}

function Properties({c,b,report}:{c:Cabinets;b:Cabinet;report:ElectricalReport}){
  const ac=isBoard(b),pin=!ac&&!!b.catalog;
  const [deleting,confirm]=useState(false);
  const paths=routes(c.d,c.compact).filter(r=>r.cabinet===b.id);
  const board=report.boards.find(v=>v.id===b.id);
  const box=report.combiners.find(v=>v.id===b.id);
  return <>
    {board&&<small>{board.kw.toFixed(2)} kW AC · {board.current==null?'Set AC inputs in Engineering':board.current.toFixed(2)+' A'}</small>}
    {box&&<small>Output Isc {box.isc.toFixed(2)} A · {box.cold==null?'Cold Voc unavailable':'Cold Voc '+box.cold.toFixed(2)+' V'}</small>}
    {report.findings.filter(f=>f.level==='Limit'&&f.text.startsWith(b.name+' · ')).map(f=><p role="alert" key={f.text}>{f.text}</p>)}
    <form key={JSON.stringify(b)} onSubmit={event=>{
      event.preventDefault();
      const f=new FormData(event.currentTarget);
      const val=(k:string)=>String(f.get(k)??'').trim(),num=(k:string)=>Number(f.get(k))||undefined;
      const name=val('name'),source=val('source');
      if(!name||list(c.d).some(v=>v.id!==b.id&&v.name.toLowerCase()===name.toLowerCase()))return c.fail('Enter a unique equipment tag.');
      const position=b.position?{x:Number(f.get('x'))/10,y:Number(f.get('y'))/10}:undefined;
      const next=ac?{...b,name,source,position:position!,ways:num('count')!,volts:num('volts'),amps:num('amps')}:
        {...b,name,source,position,inputs:num('count')!,maxV:num('volts'),maxA:num('amps'),mode:val('mode') as 'Separate'|'Combined'};
      c.apply(put(c.d,next));
    }}>
      <label>Equipment tag<input name="name" defaultValue={b.name} required maxLength={60}/></label>
      {!ac&&<label>Output arrangement<select name="mode" defaultValue={b.mode}><option>Separate</option><option>Combined</option></select></label>}
      <label>{ac?'Board ways':'String inputs'}<input name="count" type="number" required min="1" max="32" readOnly={pin} defaultValue={ac?b.ways:b.inputs}/></label>
      <div className="cab-pair">{(['volts','amps'] as const).map(k=><label key={k}>Rating ({k==='volts'?'V':'A'})
        <input type="number" name={k} min=".000001" max="1000000" step="any" readOnly={pin}
          defaultValue={ac?b[k]:k==='volts'?b.maxV:b.maxA}/></label>)}</div>
      <label>Rating source<input name="source" maxLength={160} defaultValue={b.source}/></label>
      {pin&&<small>Catalog ratings · change model in Engineering → Combiners.</small>}
      {b.position?<div className="cab-pair">{(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()} (mm)
        <input type="number" name={k} required min="-100000" max="100000" step="any" defaultValue={+(b.position![k]*10).toFixed(4)}/></label>)}</div>:
        <button type="button" onClick={()=>c.place(b)}>Place on plan</button>}
      <button className="cab-primary">{ac?'Update board':'Update box'}</button>
    </form>
    <Connections c={c} b={b}/>
    {!!paths.length&&<><strong>Cable routes</strong><small>Plan length excludes vertical runs and slack. Drag a bend or double-click a section to split it.</small>
    {paths.map(r=><div className="cab-route" key={r.feed}><span>{r.label}</span>
      <b>{r.metres.toFixed(2)} m</b><div className="cab-pair">
      <button onClick={()=>c.route(r.feed,splitRun(r.points))}>Add bend</button>
      <button disabled={!c.d.engineering?.runs?.some(t=>t.feed===r.feed)} onClick={()=>c.route(r.feed,[])}>Reset route</button>
    </div></div>)}</>}
    {deleting?<><small>Remove {b.name}, its connections and cable routes? The strings and inverters will remain.</small>
      <div className="cab-pair"><button onClick={()=>confirm(false)}>Cancel</button>
        <button onClick={()=>c.apply(removeCabinet(c.d,b),'')}>Confirm delete</button></div></>:
      <button onClick={()=>confirm(true)}>{ac?'Delete board':'Delete box'}</button>}
  </>;
}
export function CabinetInspector({c,report}:{c:Cabinets;report:ElectricalReport}){
  const entries=list(c.d);
  const b=c.selected;
  return <section className="cab-panel" aria-label="Boards and combiners">
    <strong>Boards &amp; combiners</strong>
    <div className="cab-pair">
      <button disabled={c.disabled} onClick={()=>c.place('AC')}>+ AC board</button>
      <button disabled={c.disabled} onClick={()=>c.place('DC')}>+ DC combiner</button>
    </div>
    {!!entries.length&&<label>Placed &amp; scheduled<select value={b?.id??''} onChange={e=>c.pick(e.target.value)}>
      <option value="">Select equipment</option>
      {entries.map(e=><option key={e.id} value={e.id}>{isBoard(e)?'AC':'DC'} · {e.name}{!e.position?' · unplaced':''}</option>)}
    </select></label>}
    {c.error&&<p role="alert">{c.error}</p>}
    {c.pending?<><small>Click on the drawing to place {c.pending.name}.</small><button onClick={c.cancel}>Cancel placement</button></>:
      b&&<fieldset disabled={c.disabled} key={b.id}><Properties c={c} b={b} report={report}/></fieldset>}
  </section>;
}
