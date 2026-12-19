import {useState} from 'react';
import type {Equipment,Model} from '../../../api/src/catalog';
import './equipment.css';

import {equipmentKinds,typeLabel} from '../../../api/src/projects/equipment-types';
export {typeLabel};

export function currentModels(models:Model[]){
  const latest=new Map<string,Model>();
  for(const m of models)if((latest.get(m.id)?.version??0)<m.version)latest.set(m.id,m);
  return [...latest.values()];
}

export function useEquipmentFilters(){
  const [kind,type]=useState('');
  const [manufacturer,make]=useState('');
  const [deleted,show]=useState(false);
  function filter<T extends {data:Equipment;retired?:boolean}>(items:T[]){
    const active=items.filter(m=>!!m.retired===deleted);
    const labels=new Map<string,string>();
    for(const {data} of active)labels.set(data.manufacturer.toLowerCase(),data.manufacturer);
    const names=[...labels].sort((a,b)=>a[1].localeCompare(b[1]));
    const visible=active.filter(({data})=>(!kind||kind===data.kind||kind==='hybrid'&&data.kind==='inverter'&&data.hybrid||kind==='non-hybrid'&&data.kind==='inverter'&&data.hybrid===false)&&(!manufacturer||manufacturer===data.manufacturer.toLowerCase()))
      .sort((a,b)=>a.data.manufacturer.localeCompare(b.data.manufacturer)||a.data.kind.localeCompare(b.data.kind)||a.data.model.localeCompare(b.data.model));
    const controls=<div className="equipment-filters">
      <label>Filter by manufacturer<select value={manufacturer} onChange={e=>make(e.target.value)}>
        <option value="">All manufacturers</option>{names.map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Filter by type<select value={kind} onChange={e=>type(e.target.value)}>
        <option value="">All types</option><option value="inverter">All inverters</option><option value="hybrid">Hybrid inverter</option><option value="non-hybrid">Non-hybrid inverter</option>{equipmentKinds.filter(k=>k!=='inverter').map(k=><option key={k} value={k}>{typeLabel(k)}</option>)}
      </select></label>
      <label className="equipment-toggle"><input type="checkbox" checked={deleted} onChange={e=>{show(e.target.checked);make('');type('');}}/> Show deleted equipment</label>
      {(kind||manufacturer)&&<button type="button" onClick={()=>{make('');type('');}}>Clear filters</button>}
    </div>;
    return {controls,visible,deleted};
  }
  return filter;
}
