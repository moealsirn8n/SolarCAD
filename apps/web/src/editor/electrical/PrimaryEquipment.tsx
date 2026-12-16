import {useState} from 'react';
import type {Model} from '../../../../api/src/catalog';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {placementIssue} from '../../../../api/src/drawings/geometry';
import {ModelReference} from '../../projects/EquipmentMedia';
import {checkEdit} from '../cad/cad';
import {dimensions,equipmentName,type Drawing} from '../model';
import {reference} from '../../../../api/src/drawings/ratings';

export function primaryKeys(d:Drawing){
  const pins=d.equipment;
  return {module:pins?.module?keyOf(pins.module):'',inverter:pins?.inverter?keyOf(pins.inverter):''};
}

function replaceModule(d:Drawing,mod:Model):Drawing{
  if(mod.data.kind!=='module')throw Error('Choose a PV module.');
  const {widthMm,heightMm,watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}=mod.data;
  const footprint={widthMm,heightMm};
  const resize=widthMm!==(d.footprint?.widthMm??1000)||heightMm!==(d.footprint?.heightMm??2000);
  if(resize&&!d.roof.boundary){
    const {width,height,setback}=d.roof;
    const usable=(width-2*setback)*(height-2*setback)/10000;
    const count=d.panels.filter(p=>!p.variant).length;
    const needed=count*widthMm*heightMm/1000000;
    if(needed>usable+1e-8)
      throw Error(count+' panels need '+needed.toFixed(2)+' m² before gaps. The roof has '+usable.toFixed(2)+' m² inside the setback. Use fewer panels or resize the roof and adjust spacing.');
  }
  const panels=d.panels.map(p=>{
    if(p.variant)return p;
    const next={...p,footprint};
    if(resize){
      const {w,h}=dimensions(next);
      const frame=d.structures?.find(s=>s.id===p.structureId);
      if(frame&&(p.x<frame.x+frame.edge||p.y<frame.y+frame.edge||p.x+w>frame.x+frame.w-frame.edge||p.y+h>frame.y+frame.h-frame.edge))
        throw Error('The new module exceeds its mounting frame. Adjust the structure first.');
      if(placementIssue(d.roof,{...p,w,h}))throw Error('The new footprint conflicts with the roof or an exclusion. Adjust the layout first.');
    }
    return next;
  });
  const next={...d,footprint,panels,
    equipment:{trackers:2,...d.equipment,module:pinOf(mod)},
    ratings:{...(d.ratings??reference),watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}};
  if(resize)checkEdit(d,next);
  return next;
}

// A missing choice keeps that side's exact profile, including legacy ports and manual ratings.
export function replacePrimary(d:Drawing,mod:Model|undefined,inv:Model|undefined):Drawing{
  if(!mod&&!inv)throw Error('Choose a PV module or an inverter.');
  const current=primaryKeys(d);
  const next=mod&&keyOf(mod)!==current.module?replaceModule(d,mod):d;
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
  })}</div>;
}
