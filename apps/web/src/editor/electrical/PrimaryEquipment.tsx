import {useState} from 'react';
import type {Model} from '../../../../api/src/catalog';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {ModelReference} from '../../projects/EquipmentMedia';
import {useModulePreview} from '../layout/ModuleFitPreview';
import {equipmentName,type Drawing} from '../model';

import {primaryKeys} from './replacement';
export {primaryKeys,replacePrimary} from './replacement';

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
        {items.map(x=><option key={keyOf(x)} value={keyOf(x)}>{pinOf(x).label}{x.data.kind==='inverter'&&x.data.hybrid!=null?(x.data.hybrid?' · Hybrid':' · Non-hybrid'):''} · R{x.version}{x.retired?' · Retired':''}</option>)}
      </select></label>
      {m&&<><ModelReference kind={kind} pin={pinOf(m)} media={m.media}/>
        <small>{m.data.kind==='module'?m.data.watts+' W · '+m.data.widthMm+' × '+m.data.heightMm+' mm':
          m.data.kind==='inverter'&&m.data.dcInputs?m.data.acKw+' kW AC · '+m.data.dcInputs+' DC inputs':m.data.kind==='inverter'?m.data.acKw+' kW AC · '+m.data.trackers+' MPPTs'+(m.data.mpptInputs?' · Inputs '+m.data.mpptInputs.join(' / '):''):''}</small></>}
    </div>;
  })}{preview}</div>;
}
