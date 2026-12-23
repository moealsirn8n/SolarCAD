import {useState} from 'react';
import type {Model} from '../../../../api/src/catalog';
import type {Engineering} from '../../../../api/src/drawings/engineering-schema';
import {keyOf,pinOf,ratingsFor,scheduleGroup,type Group} from '../../../../api/src/projects/catalog-links';
import {accessoryKinds,protectionKinds} from '../../../../api/src/projects/equipment-types';
import {deviceSide} from '../../../../api/src/drawings/electrical-paths';
import {ModelReference} from '../../projects/EquipmentMedia';

type Entry=Engineering[Group][number];
type Numeric=[string,string,number?,number?,boolean?];
const deviceKinds=accessoryKinds.filter(k=>scheduleGroup(k)==='equipment');

export function ScheduleFields({group,entry,models,frames,legs,optimizer}:{optimizer?:{requiredUnits?:number};legs?:{id:string;side:string;label:string}[];group:Group;entry?:Entry;models:Model[];frames:number}){
  const [circuit,setCircuit]=useState(entry&&'circuit' in entry?entry.circuit:undefined);
  const [choice,select]=useState(entry?.catalog?keyOf(entry.catalog):'');
  const [manual,setManual]=useState(entry&&'kind' in entry?String(entry.kind):optimizer?'Optimizer':'DC isolator');
  const [detached,setDetached]=useState<FormData>();
  const options=models.filter(m=>scheduleGroup(m.data.kind)===group);
  const m=options.find(x=>keyOf(x)===choice);
  const values=m?ratingsFor(m):{};
  const original=choice===(entry?.catalog?keyOf(entry.catalog):'');
  const manualValue=(key:string)=>!choice?detached?.get(key)?.toString():undefined;
  const initial=(k:string)=>values[k]??manualValue(k)??(entry&&(original||!choice)?Reflect.get(entry,k) as string|number|undefined:undefined);
  const kind=group==='combiners'?'Combiner':group==='conductors'?'Conductor':String(values.kind??manual);
  function choose(value:string,form:HTMLFormElement|null){
    if(!value&&form){
      // Preserve project inputs and source fields as well as the supplied ratings.
      setDetached(new FormData(form));
      setManual(kind);
    }
    if(value){
      const data=options.find(x=>keyOf(x)===value)?.data;
      setCircuit(data&&'circuit' in data?data.circuit:undefined);
    }
    select(value);
  }
  function number([key,label,min=.000001,max=1000000,required=false]:Numeric){
    const integer=key==='inputs'||key==='quantity';
    return <label key={key}>{label}<input type="number" name={key} min={min} max={max} required={required} step={integer?1:'any'}
      defaultValue={initial(key)??(key==='inputs'?2:undefined)} readOnly={!!choice&&values[key]!==undefined} placeholder="Unknown"/></label>;
  }
  function menu(label:string,key:string,options:readonly string[],v:string,locked:boolean){
    return <label>{label}{locked?<input name={key} value={v} readOnly/>:
      <select name={key} defaultValue={v} onChange={e=>{if(key==='kind'){setManual(e.target.value);setCircuit(undefined);}
        if(key==='circuit')setCircuit(e.target.value as typeof circuit);}}>
        {options.map(a=><option key={a}>{a}</option>)}</select>}</label>;
  }
  const specs:Numeric[]=group==='combiners'?[['inputs','Inputs',1,32,true],['maxV','Max voltage (V)'],['maxA','Per output (A)']]:
    group==='conductors'?[['area','Section (mm²)',.001,1000000,true],['resistance','R20 (Ω/km)'],['alpha','Alpha (1/°C)',0,.01],['amps','Base ampacity (A)']]:
    ['Mounting structure','Other'].includes(kind)?[]:[['volts','Rated voltage (V)'],['amps','Rated current (A)'],
      ['capacity',kind==='Battery'?'Energy per unit (kWh)':kind==='Transformer'?'Rating (kVA)':'Power (kW)']];
  const source=manualValue('source')??(original&&entry?entry.source:(m?.data.source||m?.media?.datasheet?.name||''));
  const side=deviceSide({kind:kind as Engineering['equipment'][number]['kind'],circuit});
  const assigned=entry&&'feed' in entry?entry.feed:undefined;
  const choices=legs?.filter(l=>l.side===side||side==='AC/DC')??[];
  return <>
    <div className="eng-pick">
      <label>Equipment library<select name="catalog" value={choice} onChange={ev=>choose(ev.target.value,ev.currentTarget.form)}>
        <option value="">Manual entry</option>
        {choice&&!m&&entry?.catalog&&<option value={choice}>{entry.catalog.label} · R{entry.catalog.version}</option>}
        {options.filter(x=>!x.retired||entry?.catalog&&keyOf(entry.catalog)===keyOf(x)).map(x=>
          <option key={keyOf(x)} value={keyOf(x)}>{x.data.kind} · {pinOf(x).label} · R{x.version}{x.retired?' · Retired':''}</option>)}
      </select></label>
      {m?<><ModelReference pin={pinOf(m)} kind={m.data.kind} media={m.media}/>
        <button type="button" onClick={ev=>{choose('',ev.currentTarget.form);ev.currentTarget.form?.dispatchEvent(new Event('input',{bubbles:true}));}}>Unlink model</button>
        <small>Shaded ratings follow this revision. Unlink to customize.</small></>:<a href="/catalog" target="_blank" rel="noreferrer">Browse equipment ↗</a>}
    </div>
    <div className="eng-values" key={choice}>
      <label>Name<input name="name" required maxLength={60} pattern=".*\S.*" defaultValue={manualValue('name')??entry?.name??(m?pinOf(m).label.slice(0,60):'')} placeholder="Required"/></label>
      {group==='equipment'&&menu('Type','kind',deviceKinds,kind,!!choice)}
      {group==='conductors'&&menu('Material','material',['Copper','Aluminium'],String(initial('material')??'Copper'),!!choice&&!!values.material)}
      {group==='combiners'&&menu('Output mode','mode',['Combined','Separate'],manualValue('mode')??String(entry&&'mode' in entry?entry.mode:'Combined'),false)}
      {group==='equipment'&&<label>Quantity<input name="quantity" type="number" min={1} max={10000} required
        defaultValue={manualValue('quantity')??(entry&&'quantity' in entry?entry.quantity:kind==='Mounting structure'?Math.max(1,frames):kind==='Optimizer'&&optimizer?optimizer.requiredUnits??'':1)}/></label>}
      {protectionKinds.some(k=>k===kind)&&menu('Protective device circuit','circuit',['','AC','DC','AC/DC'],
        String(m?.data&&'circuit' in m.data?m.data.circuit??'':initial('circuit')??''),!!(m?.data&&'circuit' in m.data&&m.data.circuit))}
      {legs&&(side||assigned)&&<label>Assigned circuit<select name="feed" key={side} defaultValue={assigned??''}>
        <option value="">Unassigned · plant screening</option>
        {assigned&&!choices.some(l=>l.id===assigned)&&<option value={assigned}>Check previous circuit</option>}
        {choices.map(l=><option key={l.id} value={l.id}>{l.side} · {l.label}</option>)}
      </select></label>}
      {specs.map(number)}
      <label>Source / revision<input name="source" maxLength={160} defaultValue={source.slice(0,160)} placeholder="Document or reference"/></label>
    </div>
  </>;
}
