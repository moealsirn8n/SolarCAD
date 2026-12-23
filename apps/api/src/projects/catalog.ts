import type {Media} from './equipment-types';
import {maxTrackers,pvKeys} from './equipment-types';
import {z} from 'zod';
import {eq,sql} from 'drizzle-orm';
import {BadRequestException} from '@nestjs/common';
import type {Tx} from '../database';
import {catalog,examples,hiddenModels} from '../drawings/schema';
import type {Ratings} from '../drawings/ratings';

import {equipment,mpptInputs,trackerCurrents,type Equipment} from './equipment-schema';
export {equipment,type Equipment};
export type Model={media?:Media;platformRetired?:boolean;published?:boolean;retired?:boolean;id:string;version:number;global:boolean;data:Equipment};
export const legacyExample={module:'a0000000-0000-4000-8000-000000000001',inverter:'a0000000-0000-4000-8000-000000000002'};
export const pin=z.object({id:z.uuid(),version:z.int().positive(),label:z.string().max(210)});
const caseSize=z.number().positive().max(10000).optional();
export const selection=z.object({...trackerCurrents,technology:z.string().trim().max(100).optional(),cabinet:z.object({widthMm:caseSize,heightMm:caseSize,depthMm:caseSize}).optional(),module:pin.optional(),inverter:pin.optional(),trackers:z.int().min(1).max(maxTrackers),mpptInputs})
  .refine(p=>!!(p.module||p.inverter),'Choose at least one catalog revision')
  // With no inverter revision the drawing uses the original two trackers and per-device profiles.
  .refine(p=>p.inverter!==undefined||(!p.cabinet&&p.trackers===2&&!p.mpptInputs&&!p.mpptImp&&!p.mpptIsc&&!pvKeys.some(k=>p[k]!=null)),'Choose an inverter revision to change physical inputs')
  .refine(p=>!p.mpptInputs||p.mpptInputs.length===p.trackers,'Expected one input count per MPPT');
export type EquipmentSelection=z.infer<typeof selection>;
export async function models(tx:Tx,org:string):Promise<Model[]>{
  const records=await tx.select().from(catalog).where(eq(catalog.org,org));
  const ids=await tx.select().from(examples);
  const hidden=new Set((await tx.select().from(hiddenModels).where(eq(hiddenModels.org,org))).map(r=>r.model));
  const shared=(await tx.execute(sql`SELECT id,version,data,retired,media FROM shared_equipment ORDER BY version DESC,created,id`)).rows;
  const module=ids.find(row=>row.key==='module')?.id;
  const rank=(id:string)=>id===module?0:ids.some(row=>row.id===id)?1:2;
  const published=shared.map(m=>({id:String(m.id),version:Number(m.version),global:true,published:rank(String(m.id))===2||Number(m.version)>1,
    media:m.media as Media,platformRetired:!!m.retired,retired:!!m.retired||hidden.has(String(m.id)),data:equipment.parse(m.data)})).sort((a,b)=>rank(a.id)-rank(b.id));
  return [...published,...records.map(r=>({media:r.media,retired:r.retired,id:r.id,version:r.version,global:false,data:equipment.parse(r.data)}))];
}
export async function checkSelection(tx:Tx,org:string,pins:EquipmentSelection,ratings?:Ratings,footprint?:{widthMm:number;heightMm:number},requireActive=false){
  const entries=await models(tx,org);
  for(const kind of ['module','inverter'] as const){
    const p=pins[kind];
    if(!p)continue;
    // Resolve pins stored by the initial local release without rewriting original snapshots.
    if(p.id===legacyExample[kind])p.id=entries.find(m=>m.global&&m.data.kind===kind)!.id;
    const selected=entries.find(e=>e.id===p.id&&e.version===p.version&&e.data.kind===kind);
    if(requireActive&&selected?.retired)throw new BadRequestException('Choose active equipment for a new drawing.');
    const spec=selected?.data;
    if(!spec)throw new BadRequestException('Unknown equipment revision');
    if(spec.kind==='inverter'&&pins.cabinet&&(['widthMm','heightMm','depthMm'] as const).some(k=>pins.cabinet![k]!==spec[k]))
      throw new BadRequestException('Cabinet dimensions differ from the selected inverter revision');
    if(spec.kind==='module'&&spec.technology!==pins.technology)throw new BadRequestException('Module technology differs from catalog');
    if(spec.kind==='module'&&spec.vmpCoeff!==ratings?.vmpCoeff)
      throw new BadRequestException('Vmp temperature coefficient differs from the selected revision');
    if(spec.kind==='inverter'&&pins.cabinet&&(['widthMm','heightMm','depthMm'] as const).some(k=>pins.cabinet![k]!==spec[k]))
      throw new BadRequestException('Cabinet dimensions differ from the selected inverter revision');
    if(spec.kind==='module'&&(spec.widthMm!==footprint?.widthMm||spec.heightMm!==footprint.heightMm))
      throw new BadRequestException('Module dimensions differ from catalog');
    p.label=spec.manufacturer+' '+spec.model;
    if(spec.kind==='inverter'&&spec.trackers!==pins.trackers)throw new BadRequestException('Tracker count differs from catalog');
    if(spec.kind==='inverter'&&(spec.mpptInputs||pins.mpptInputs)){
      if(!pins.mpptInputs||pins.mpptInputs.some((n,i)=>n!==(spec.mpptInputs?.[i]??1)))
        throw new BadRequestException('MPPT input counts differ from the selected inverter revision');
    }
    if(spec.kind==='inverter'&&(['mpptImp','mpptIsc',...pvKeys] as const).some(k=>JSON.stringify(spec[k])!==JSON.stringify(pins[k])))
      throw new BadRequestException('MPPT current limits differ from the selected inverter revision');
    // Compare only engineering inputs pinned to the drawing. Catalog metadata stays on the revision.
    const pinned=spec.kind==='module'?['watts','voc','isc','imp','vmp','vocCoeff','vmpCoeff','systemV']:
      ['acKw','maxV','minMppt','maxMppt','maxImp','maxIsc','maxKw'];
    for(const key of pinned){
      const v=Reflect.get(spec,key);
      if(typeof v==='number'&&ratings?.[key as keyof Ratings]!==v)
        throw new BadRequestException('Ratings differ from the selected revision');
    }
  }
}
