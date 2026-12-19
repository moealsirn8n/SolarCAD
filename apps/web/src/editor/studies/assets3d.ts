import {equipmentName,type Drawing} from '../model';
import {cabinets} from '../../../../api/src/drawings/plan-geometry';

export function equipmentTargets(d:Drawing){
  const items:{key:string;name:string;ids:string[]}[]=[];
  if(d.inverters.length){
    const pin=d.equipment?.inverter;
    items.push({key:pin?'inv/'+pin.id+'/'+pin.version:'inv/'+equipmentName(d,'inverter'),
      name:equipmentName(d,'inverter'),ids:d.inverters.map(v=>v.id)});
  }
  for(const box of cabinets(d)){
    const pin=d.engineering?.combiners.find(c=>c.id===box.id)?.catalog;
    const key=pin?'box/'+pin.id+'/'+pin.version:'box/'+box.id;
    const ref=items.find(v=>v.key===key);
    if(ref)ref.ids.push(box.id);
    else items.push({key,name:pin?.label??box.name,ids:[box.id]});
  }
  return items;
}
