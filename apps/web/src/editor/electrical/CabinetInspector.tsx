import {inverterName} from '../../../../api/src/drawings/inverterName';
import type {ElectricalReport} from '../../../../api/src/drawings/engineering';
import {useState} from 'react';
import {sockets} from './wiring';
import {disconnect,isBoard,list,put,removeCabinet,revise,routes,splitRun,useCabinets,type Cabinet,type Cabinets} from './cabinets';
import {acFeed,earthFeed} from '../../../../api/src/drawings/topology';
import {BoardMount} from './BoardMount';
import './cabinets.css';

const options=(n:number)=>Array.from({length:n},(_,i)=>i+1);
function Connections({c,b}:{c:Cabinets;b:Cabinet}){
  const {d}=c,ac=isBoard(b);
  const strings=d.strings.filter(s=>s.combiner?.id===b.id);
  const used=ac?b.inlets.map(a=>a.way):strings.map(s=>s.combiner!.input);
  const free=options(ac?b.ways:b.inputs).filter(i=>!used.includes(i));
  const inverters=d.inverters.map((v,i)=>({id:v.id,name:inverterName(d,i)}));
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

export function CabinetRoutes({c,b}:{c:Cabinets;b:Cabinet}){
  const ac=isBoard(b);
  const paths=routes(c.d,c.compact).filter(r=>r.cabinet===b.id);
  return <>
    {!!paths.length&&<><strong>Cable routes</strong><small>Plan length excludes vertical runs and slack. Drag a bend or double-click a section to split it.</small>
    {paths.map(r=><div className="cab-route" key={r.feed}><span>{r.label}</span>
      <b>{r.metres.toFixed(2)} m</b>
      {ac&&<form key={JSON.stringify(r.spec)} onSubmit={event=>{
        event.preventDefault();
        const f=new FormData(event.currentTarget);
        const containment=f.get('method')==='Underground sleeve'?'Underground sleeve' as const:'Conduit' as const;
        const spec={entry:Number(f.get('entry')),entryDepth:Number(f.get('entryDepth')),
          exit:b.upstream?Number(f.get('exit')):undefined,exitDepth:b.upstream?Number(f.get('exitDepth')):undefined,area:Number(f.get('area'))||undefined,containment,diameter:Number(f.get('diameter'))||undefined,depthCm:containment==='Underground sleeve'?Number(f.get('depth'))||undefined:undefined};
        c.apply(put(c.d,b.upstream?{...b,[r.earth?'earth':'cable']:spec}:{...b,inlets:b.inlets.map(a=>
          acFeed(b.id,a.inverter)===r.feed?{...a,cable:spec}:earthFeed(b.id,a.inverter)===r.feed?{...a,earth:spec}:a)}));
      }}>
        <small>Underside of DB · 50% is centre. Width runs left to right, depth back to front.</small>
        {(['exit','entry'] as const).map(end=>end==='exit'&&!b.upstream?null:<div key={end}>
          <strong>{end==='entry'?'Into '+b.name:'From '+c.d.engineering?.boards?.find(v=>v.id===b.upstream)?.name}</strong>
          <div className="cab-pair">
            <label>Width (%)<input required name={end} min="0" max="100" type="number" step="any" defaultValue={r.spec?.[end]??(r.earth?65:50)}/></label>
            <label>Depth (%)<input required name={end+'Depth'} min="0" max="100" type="number" step="any" defaultValue={(end==='entry'?r.spec?.entryDepth:r.spec?.exitDepth)??(r.earth?75:50)}/></label>
          </div>
        </div>)}
        <label>Containment<select name="method" defaultValue={r.spec?.containment}><option>Conduit</option><option>Underground sleeve</option></select></label>
        <div className="cab-pair"><label>{r.earth?'Earth':'AC'} (mm²)<input name="area" type="number" step="any" min=".000001" max="1000000" defaultValue={r.spec?.area}/></label>
        <label>Ø (mm)<input name="diameter" type="number" step="any" min=".000001" max="2000" defaultValue={r.spec?.diameter}/></label></div>
        <label>Underground depth (cm)<input type="number" name="depth" step="any" min=".01" max="10000" placeholder="Optional · below grade" defaultValue={r.spec?.depthCm}/></label>
        <small>Without a depth the underground route is shown at grade.</small>
        <button>Update cable</button>
      </form>}<div className="cab-pair">
      <button onClick={()=>c.route(r.feed,splitRun(r.points))}>Add bend</button>
      <button disabled={!c.d.engineering?.runs?.some(t=>t.feed===r.feed)} onClick={()=>c.route(r.feed,[])}>Reset route</button>
    </div>
    <details><summary>Edit bends · {r.points.length-2}</summary>
      {r.points.slice(1,-1).map((pt,i)=>{
        const bends=r.points.slice(1,-1);
        return <form key={i+'-'+pt.x+'-'+pt.y} onSubmit={event=>{
          event.preventDefault();
          const f=new FormData(event.currentTarget);
          bends[i]={x:Number(f.get('x')),y:Number(f.get('y'))};
          c.route(r.feed,bends);
        }}>
          <strong>Bend {i+1} · cm</strong>
          <div className="cab-pair">{(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()}<input name={k} type="number" required min="-10000" max="10000" step="any" defaultValue={pt[k]}/></label>)}</div>
          <div className="cab-pair"><button>Move bend</button><button type="button" onClick={()=>c.route(r.feed,bends.filter((_,j)=>j!==i))}>Remove bend</button></div>
          <button type="button" onClick={()=>c.route(r.feed,splitRun(r.points,i+1))}>Insert after</button>
        </form>;
      })}
    </details>
    </div>)}</>}
  </>;
}

export function DBRoutes({d,change,message}:{d:Cabinets['d'];change:Cabinets['change'];message:Cabinets['message']}){
  const [id,select]=useState('');
  const boards=d.engineering?.boards?.filter(v=>v.upstream||v.inlets.length)??[];
  const b=boards.find(v=>v.id===id)??boards[0];
  const c=useCabinets({d,change,message,focus:select,id:b?.id,active:true,disabled:false,compact:false});
  if(!b)return null;
  return <details className="cab-panel"><summary>DB cables · AC &amp; earth</summary>
    <label>Receiving DB<select value={b.id} onChange={e=>select(e.target.value)}>{boards.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    {c.error&&<small role="alert">{c.error}</small>}
    <CabinetRoutes key={b.id} c={c} b={b}/>
  </details>;
}

function Properties({c,b,report,general}:{c:Cabinets;b:Cabinet;report:ElectricalReport;general?:boolean}){
  const ac=isBoard(b),pin=!ac&&!!b.catalog;
  const [deleting,confirm]=useState(false);

  const wanted=ac&&b.role==='Main DB'?'Meter DB':ac&&b.role==='Meter DB'?'Solar DB':undefined;
  const board=report.boards.find(v=>v.id===b.id);
  const box=report.combiners.find(v=>v.id===b.id);
  return <>
    {board&&<small>{board.kw.toFixed(2)} kW AC · {board.current==null?'Set AC inputs in Engineering':board.current.toFixed(2)+' A'}</small>}
    {box&&<small>Output Isc {box.isc.toFixed(2)} A · {box.cold==null?'Cold Voc unavailable':'Cold Voc '+box.cold.toFixed(2)+' V'}</small>}
    {report.findings.filter(f=>f.level==='Limit'&&f.text.startsWith(b.name+' · ')).map(f=><p role="alert" key={f.text}>{f.text}</p>)}
    {ac&&!general&&!c.spatial&&<BoardMount key={JSON.stringify(b.mount)} b={b} c={c}/>}
    <form key={JSON.stringify(b)} onSubmit={event=>{
      event.preventDefault();
      const f=new FormData(event.currentTarget);
      const val=(k:string)=>String(f.get(k)??'').trim(),num=(k:string)=>Number(f.get(k))||undefined;
      const name=val('name'),source=val('source');
      if(!name||list(c.d).some(v=>v.id!==b.id&&v.name.toLowerCase()===name.toLowerCase()))return c.fail('Enter a unique equipment tag.');
      const position=ac&&b.mount?b.position:b.position?{x:Number(f.get('x'))/10,y:Number(f.get('y'))/10}:undefined;
      const next=ac?{...b,name,source,position:position!,ways:num('count')!,volts:num('volts'),amps:num('amps')}:
        {...b,name,source,position,inputs:num('count')!,maxV:num('volts'),maxA:num('amps'),mode:val('mode') as 'Separate'|'Combined'};
      if(isBoard(next)){
        if(wanted)next.upstream=val('upstream')||undefined;
        if(next.role==='Solar DB'||next.role==='Main DB')next.solarBreaker=num('breaker');
      }
      c.apply(put(c.d,next));
    }}>
      <label>Equipment tag<input name="name" defaultValue={b.name} required maxLength={60}/></label>
      {ac&&wanted&&<label>Feed from {wanted}<select name="upstream" defaultValue={b.upstream??''}>
        <option value="">Disconnected</option>
        {c.d.engineering?.boards?.filter(v=>v.role===wanted&&!c.d.engineering?.boards?.some(t=>t.id!==b.id&&t.upstream===v.id))
          .map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
      </select></label>}
      {ac&&(b.role==='Solar DB'||b.role==='Main DB')&&<label>{b.role==='Main DB'?'Dedicated solar breaker (A)':'Solar DB breaker (A)'}
        <input type="number" name="breaker" min=".000001" max="1000000" step="any" defaultValue={b.solarBreaker}/></label>}
      {!ac&&<label>Output arrangement<select name="mode" defaultValue={b.mode}><option>Separate</option><option>Combined</option></select></label>}
      <label>{ac?'Board ways':'String inputs'}<input name="count" type="number" required min="1" max="32" readOnly={pin} defaultValue={ac?b.ways:b.inputs}/></label>
      <div className="cab-pair">{(['volts','amps'] as const).map(k=><label key={k}>Rating ({k==='volts'?'V':'A'})
        <input type="number" name={k} min=".000001" max="1000000" step="any" readOnly={pin}
          defaultValue={ac?b[k]:k==='volts'?b.maxV:b.maxA}/></label>)}</div>
      <label>Rating source<input name="source" maxLength={160} defaultValue={b.source}/></label>
      {pin&&<small>Catalog ratings · change model in Engineering → Combiners.</small>}
      {b.position?<div className="cab-pair">{(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()} (mm)
        <input type="number" name={k} readOnly={ac&&!!b.mount} required min="-100000" max="100000" step="any" defaultValue={+(b.position![k]*10).toFixed(4)}/></label>)}</div>:
        <button type="button" onClick={()=>c.place(b)}>Place on plan</button>}
      <button className="cab-primary">{ac?'Update board':'Update box'}</button>
    </form>
    {!wanted&&<Connections c={c} b={b}/>}
    {!general&&<CabinetRoutes c={c} b={b}/>}
    {deleting?<><small>Remove {b.name}, its connections and cable routes? The strings and inverters will remain.</small>
      <div className="cab-pair"><button onClick={()=>confirm(false)}>Cancel</button>
        <button onClick={()=>c.apply(removeCabinet(c.d,b),'')}>Confirm delete</button></div></>:
      <button onClick={()=>confirm(true)}>{ac?'Delete board':'Delete box'}</button>}
  </>;
}
export function CabinetInspector({c,report,general,children}:{c:Cabinets;report:ElectricalReport;general?:boolean;children?:React.ReactNode}){
  const entries=list(c.d);
  const b=c.selected;
  return <section className="cab-panel" aria-label="Boards and combiners">
    {c.spatial&&!general&&!c.pending&&b&&isBoard(b)&&<fieldset disabled={c.disabled||!!b.locked}>
      <strong>{b.name}</strong>
      <BoardMount key={b.id+JSON.stringify(b.mount)} b={b} c={c} expanded/>
    </fieldset>}
    {children}
    {!c.pending&&<>
    <strong>Boards &amp; combiners</strong>
    <div className="cab-pair">
      <button disabled={c.disabled} onClick={()=>c.place('AC')}>+ AC board</button>
      <button disabled={c.disabled} onClick={()=>c.place('DC')}>+ DC combiner</button>
    </div>
    <div className="cab-pair">
      {(['Solar DB','Meter DB','Main DB'] as const).map(role=><button key={role} disabled={c.disabled} onClick={()=>c.place(role)}>+ {role}</button>)}
    </div>
    {!b&&<small>Connect an inverter to Solar DB, then place Meter DB and Main DB. Check each incoming feed. Cable and breaker entries are manual.</small>}
    {!!entries.length&&<label>Placed &amp; scheduled<select value={b?.id??''} onChange={e=>c.pick(e.target.value)}>
      <option value="">Select equipment</option>
      {entries.map(e=><option key={e.id} value={e.id}>{isBoard(e)?'AC':'DC'} · {e.name}{!e.position?' · unplaced':''}</option>)}
    </select></label>}
    </>}
    {c.error&&<p role="alert">{c.error}</p>}
    {c.pending?<>{c.spatial&&isBoard(c.pending)?
      c.wallStart?<fieldset disabled={c.disabled}><strong>{c.pending.name}</strong>
        <BoardMount key={c.pending.id} b={c.pending} c={c} expanded/>
      </fieldset>:<small>Click a wall to mount {c.pending.name}, or click the site to place it freely.</small>
      :<small>Click on the drawing to place {c.pending.name}.</small>}
      <button onClick={c.cancel}>Cancel placement</button></>:
      b&&<fieldset disabled={c.disabled} key={b.id}><Properties general={general} c={c} b={b} report={report}/></fieldset>}
  </section>;
}
