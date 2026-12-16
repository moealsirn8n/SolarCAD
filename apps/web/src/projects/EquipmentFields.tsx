import {useState} from 'react';
import type {Equipment} from '../../../api/src/catalog';
import type {Media} from '../../../api/src/projects/equipment-types';
import {equipmentKinds,maxTrackers,typeLabel,type Kind} from '../../../api/src/projects/equipment-types';
import {FileFields,type useMediaDraft} from './EquipmentMedia';

const labels:Record<string,string>={
  watts:'Power (W)',widthMm:'Width (mm)',heightMm:'Height (mm)',voc:'Voc (V)',vmp:'Vmp (V)',imp:'Imp (A)',isc:'Isc (A)',
  systemV:'Max system voltage (V DC)',vocCoeff:'Voc (%/°C)',vmpCoeff:'Vmp (%/°C)',iscCoeff:'Isc (%/°C)',
  acKw:'AC rating (kW)',maxV:'DC max (V)',minMppt:'MPPT min (V)',maxMppt:'MPPT max (V)',
  maxImp:'MPPT Imp (A)',maxIsc:'MPPT Isc (A)',maxKw:'PV max (kWp)',trackers:'MPPT trackers',
  volts:'Rated voltage (V)',amps:'Rated current (A)',inputs:'Inputs',area:'Area (mm²)',material:'Material',
  resistance:'Resistance (Ω/km)',alpha:'Alpha (/°C)',description:'Specification notes'
};
export function specifications(kind:Kind){
  const keys=kind==='module'?'widthMm heightMm watts voc vmp imp isc systemV vocCoeff vmpCoeff iscCoeff':
    kind==='inverter'?'trackers acKw maxV minMppt maxMppt maxImp maxIsc maxKw':
    kind==='Combiner'?'inputs volts amps description':
    kind==='Conductor'?'material area resistance alpha amps description':
    kind==='Mounting structure'||kind==='Other'?'description':'volts amps capacity description';
  return keys.split(' ').map(key=>({key,label:labels[key]??('Capacity ('+(kind==='Battery'?'kWh':kind==='Transformer'?'kVA':'kW')+')')}));
}

export function specValue(data:Equipment|undefined,key:string){
  if(key==='mpptInputs'&&data?.kind==='inverter')return (data.mpptInputs??Array(data.trackers).fill(1)).join(' / ');
  return data?Reflect.get(data,key) as string|number|undefined:undefined;}
export function rating(data:Equipment){
  if(data.kind==='module')return data.watts+' W';
  if(data.kind==='inverter')return data.acKw+' kW';
  return [data.area&&data.area+' mm²',data.volts&&data.volts+' V',data.amps&&data.amps+' A',
    data.capacity&&data.capacity+(data.kind==='Battery'?' kWh':data.kind==='Transformer'?' kVA':' kW')].filter(Boolean).join(' · ')||'—';
}

export function equipmentValues(f:FormData,kind:Kind){
  const str=(k:string)=>String(f.get(k)??'').trim();
  const specs=specifications(kind).filter(({key})=>str(key)).map(({key})=>[key,['description','material'].includes(key)?str(key):Number(str(key))]);
  return {kind,model:str('model'),manufacturer:str('manufacturer'),source:str('source'),...Object.fromEntries(specs),
    ...(kind==='inverter'?{mpptInputs:f.getAll('mpptInputs').map(Number)}:{})};
}
export function EquipmentFields({model,kind,change,files,shared=false}:{model?:{data:Equipment;media?:Media};kind:Kind;
  change:(kind:Kind)=>void;files:ReturnType<typeof useMediaDraft>;shared?:boolean}){
  const inverter=model?.data.kind==='inverter'?model.data:undefined;
  const [trackers,setTrackers]=useState(inverter?.trackers??2);
  const [counts,setCounts]=useState(()=>Array.from({length:maxTrackers},(_,i)=>String(inverter?.mpptInputs?.[i]??1)));
  const standard=kind==='module'||kind==='inverter';
  return <div className="equipment-fields">
    <div className="eq-identity">
      <label>{shared?'Equipment type':'Category'}<select value={kind} disabled={!!model} onChange={e=>change(e.target.value as Kind)}>
        {equipmentKinds.map(k=><option value={k} key={k}>{typeLabel(k)}</option>)}</select></label>
      <label>Manufacturer<input name="manufacturer" defaultValue={model?.data.manufacturer} required maxLength={100} placeholder="Manufacturer"/></label>
      <label>Model<input name="model" defaultValue={model?.data.model} required maxLength={100} placeholder="Model number"/></label>
    </div>
    <section><div className="eq-section"><strong>Equipment files</strong><small>Optional · drop or browse</small></div>
      <FileFields draft={files} previous={model?.media} kind={kind}/>
      <label>Specification source<input name="source" defaultValue={model?.data.source} maxLength={240} placeholder="Manufacturer link, document number or revision"/></label>
    </section>
    <section><div className="eq-section"><strong>Specifications</strong>{!standard&&<small>Optional reference values</small>}</div>
      <div className="eq-specs" key={kind} onChange={e=>{
        const el=e.target;
        if((el instanceof HTMLInputElement||el instanceof HTMLSelectElement)&&el.name==='trackers')
          setTrackers(Math.min(maxTrackers,Math.max(0,Math.floor(Number(el.value)))));
      }}>
        {specifications(kind).map(({key:k,label})=>{
          const v=specValue(model?.data,k);
          if(k==='description')return <label className="eq-wide" key={k}>{label}<textarea name={k} defaultValue={v} rows={2} maxLength={400}/></label>;
          if(k==='material'||k==='trackers'&&!shared)return <label key={k}>{label}<select name={k} defaultValue={k==='trackers'?trackers:v??''}>
            {k==='material'?<><option value="">Unspecified</option><option>Copper</option><option>Aluminium</option></>:Array.from({length:maxTrackers},(_,i)=><option key={i}>{i+1}</option>)}</select></label>;
          const optional=k==='vmpCoeff'||k==='iscCoeff';
          const integer=k==='trackers'||k==='inputs',coeff=k.endsWith('Coeff'),dimension=k.endsWith('Mm');
          return <label key={k}>{label}<input name={k} type="number" required={standard&&!optional} placeholder={optional?'Optional':undefined} defaultValue={k==='trackers'?trackers:v} step={integer?1:'any'}
            min={integer?1:coeff?-1:k==='alpha'?0:dimension?100:k==='resistance'?.000001:.001}
            onInput={e=>{if(k==='vmpCoeff')e.currentTarget.setCustomValidity(e.currentTarget.valueAsNumber>0?'Check the coefficient label on the datasheet. Enter Isc in its own field. Leave Vmp blank if unknown.':'');}}
            max={k==='trackers'?maxTrackers:k==='inputs'?32:k==='iscCoeff'?1:coeff?0:k==='alpha'?.01:dimension?10000:100000}/></label>;
        })}
      </div>
      {kind==='module'&&<div className="eq-datasheet-help">
        <small><b>Max system voltage</b> · Use the module’s “Maximum System Voltage” rating from the operating limits section of its datasheet.</small>
        <small><b>Vmp coefficient</b> · Leave blank if the manufacturer only provides Isc, Voc or Pmax coefficients. Hot and cold Vmp checks will be marked incomplete.</small>
        <small><b>Isc coefficient</b> · Stored for reference only. It does not affect voltage calculations.</small>
      </div>}
    </section>
    {kind==='inverter'&&<section>
      <div className="eq-section"><strong>String inputs per MPPT</strong>
        {trackers>1&&<button type="button" disabled={!counts[0]} onClick={()=>setCounts(counts.map((n,i)=>i<trackers?counts[0]:n))}>Use MPPT 1 for all</button>}</div>
      <small>Enter physical string inputs from the datasheet. Each input accepts one string.</small>
      <div className="eq-specs">
        {counts.slice(0,trackers).map((value,i)=><label key={i}>MPPT {i+1} inputs
          <input name="mpptInputs" type="number" min={1} max={32} step={1} required value={value}
            onChange={e=>setCounts(counts.map((n,j)=>i===j?e.target.value:n))}/></label>)}
      </div>
    </section>}
  </div>;
}
