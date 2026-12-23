import type {Engineering} from '../drawings/engineering-schema';
import type {Model} from './catalog';
import {modelKey,type Kind} from './equipment-types';

export type Revision={id:string;version:number;label:string};
export type Group='combiners'|'conductors'|'equipment';
export const groups=['combiners','conductors','equipment'] as const;
export const keyOf=(p:Pick<Revision,'id'|'version'>)=>p.id+'/'+p.version;
export const pinOf=(m:Model):Revision=>({id:m.id,version:m.version,label:m.data.manufacturer+' '+m.data.model});
export function scheduleGroup(kind:Kind):Group|undefined{
  if(kind==='Combiner')return 'combiners';
  if(kind==='Conductor')return 'conductors';
  if(kind!=='module'&&kind!=='inverter')return 'equipment';
}

// Use one mapping for browser previews, archive checks and the save transaction.
// A missing vendor value may be supplied as a project input.
export function ratingsFor(m:Model):Record<string,number|string|undefined>{
  const a=m.data;
  if(a.kind==='module'||a.kind==='inverter')return {};
  if(a.kind==='Combiner')return {inputs:a.inputs,maxV:a.volts,maxA:a.amps};
  if(a.kind==='Conductor')return {material:a.material,area:a.area,amps:a.amps,resistance:a.resistance,alpha:a.alpha};
  return {kind:a.kind,volts:a.volts,amps:a.amps,capacity:a.capacity};
}
export function checkSchedule(e:Engineering,models:Model[],requireActive=false){
  const index=new Map(models.map(m=>[keyOf(m),m]));
  for(const group of groups)for(const row of e[group]){
    if(!row.catalog)continue;
    const m=index.get(keyOf(row.catalog));
    if(!m||scheduleGroup(m.data.kind)!==group||requireActive&&m.retired)
      return 'Equipment revision unavailable. Choose an active model in this organization.';
    if('circuit' in m.data&&m.data.circuit&&'circuit' in row&&row.circuit&&row.circuit!==m.data.circuit)
      return 'Circuit differs from the pinned equipment revision.';
    for(const [key,v] of Object.entries(ratingsFor(m))){
      if(v!==undefined&&Reflect.get(row,key)!==v)return 'Ratings differ from '+pinOf(m).label+' R'+m.version+'. Change revision or unlink the equipment first.';
    }
    row.catalog=pinOf(m);
  }
  return '';
}
export function duplicateModel(data:Model['data'],id:string,records:Pick<Model,'id'|'version'|'data'>[]){
  const key=modelKey(data);
  const latest=new Map<string,typeof records[number]>();
  for(const m of records)if(m.id!==id&&(latest.get(m.id)?.version??0)<m.version)latest.set(m.id,m);
  return [...latest.values()].some(({data:v})=>modelKey(v)===key);
}
