import {useState} from 'react';
import type {Model} from '../../../../api/src/catalog';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {moduleFit,type FitOptions} from '../layout/moduleFit';
import {ModelReference} from '../../projects/EquipmentMedia';
import {useModulePreview} from '../layout/ModuleFitPreview';
import {equipmentName,type Drawing} from '../model';
import {reference} from '../../../../api/src/drawings/ratings';

export function primaryKeys(d:Drawing){
  const pins=d.equipment;
  return {module:pins?.module?keyOf(pins.module):'',inverter:pins?.inverter?keyOf(pins.inverter):''};
}

function replaceModule(d:Drawing,mod:Model,options:FitOptions):Drawing{
  if(mod.data.kind!=='module')throw Error('Choose a PV module.');
  const {widthMm,heightMm,watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}=mod.data;
  const {proposed,problem}=moduleFit(d,{widthMm,heightMm},options);
  if(!proposed)throw Error(problem);
  return {...proposed,
    equipment:{trackers:2,...d.equipment,module:pinOf(mod)},
    ratings:{...(d.ratings??reference),watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}};
}

// A missing choice keeps that side's exact profile, including legacy ports and manual ratings.
export function replacePrimary(d:Drawing,mod:Model|undefined,inv:Model|undefined,options:FitOptions={}):Drawing{
  if(!mod&&!inv)throw Error('Choose a PV module or an inverter.');
  const current=primaryKeys(d);
  const next=mod&&keyOf(mod)!==current.module?replaceModule(d,mod,options):d;
  if(!inv||keyOf(inv)===current.inverter)return next;
  if(inv.data.kind!=='inverter')throw Error('Choose an inverter.');
  const {acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw,trackers}=inv.data;
  if(d.strings.some(s=>s.inverter&&s.mppt>trackers)||d.engineering?.trackers.some(t=>t.mppt>trackers))
    throw Error('Reassign affected strings and remove tracker profiles above MPPT '+trackers+' first.');
  return {...next,
    equipment:{...next.equipment,inverter:pinOf(inv),trackers,mpptInputs:inv.data.mpptInputs??Array<number>(trackers).fill(1)},
    strings:d.strings.map(s=>s.mppt>trackers?{...s,mppt:1}:s),
    ratings:{...(next.ratings??reference),acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw}};
}

export function PrimaryEquipment({d,catalog}:{d:Drawing;catalog:Model[]}){
  const current=primaryKeys(d);
  const [choice,set]=useState(current);
  const selected=choice.module!==current.module?catalog.find(m=>keyOf(m)===choice.module):undefined;
  const {preview}=useModulePreview(d,selected);
  return <div className="eng-primary">{(['module','inverter'] as const).map(kind=>{
    const items=catalog.filter(m=>m.data.kind===kind&&(!m.retired||keyOf(m)===current[kind]));
    const m=items.find(x=>keyOf(x)===choice[kind]);
    return <div key={kind}><label>{kind==='module'?'Primary PV module':'Primary inverter'}
      <select name={kind} value={choice[kind]} onChange={event=>set({...choice,[kind]:event.target.value})}>
        {!current[kind]&&<option value="">Keep {equipmentName(d,kind)}</option>}
        {items.map(x=><option key={keyOf(x)} value={keyOf(x)}>{pinOf(x).label} · R{x.version}{x.retired?' · Retired':''}</option>)}
      </select></label>
      {m&&<><ModelReference kind={kind} pin={pinOf(m)} media={m.media}/>
        <small>{m.data.kind==='module'?m.data.watts+' W · '+m.data.widthMm+' × '+m.data.heightMm+' mm':
          m.data.kind==='inverter'?m.data.acKw+' kW AC · '+m.data.trackers+' MPPTs'+(m.data.mpptInputs?' · Inputs '+m.data.mpptInputs.join(' / '):''):''}</small></>}
    </div>;
  })}{preview}</div>;
}
