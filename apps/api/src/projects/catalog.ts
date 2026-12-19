import type {Media} from './equipment-types';
import {accessoryKinds,maxTrackers} from './equipment-types';
import {z} from 'zod';
import {eq,sql} from 'drizzle-orm';
import {BadRequestException} from '@nestjs/common';
import type {Tx} from '../database';
import {catalog,examples,hiddenModels} from '../drawings/schema';
import {ratingError,reference,type Ratings} from '../drawings/ratings';

const label=z.string().trim().min(1).max(100);
const value=z.number().min(.001).max(100000);
const coefficient=z.number().min(-1).max(0);
const mpptInputs=z.array(z.int().min(1).max(32)).min(1).max(maxTrackers).optional();
const dimension=value.max(10000);
const base={manufacturer:label,model:label,source:z.string().trim().max(240),
  widthMm:dimension.optional(),heightMm:dimension.optional(),depthMm:dimension.optional(),
  weightKg:value.optional(),efficiency:value.max(100).optional(),warrantyYears:value.max(100).optional(),
  sourcePages:z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,35}$/),z.int().min(1).max(40)).optional()};
const storage={batteryMinV:value.optional(),batteryMaxV:value.optional(),chargeA:value.optional(),dischargeA:value.optional()};
export const equipment=z.discriminatedUnion('kind',[
  z.strictObject({...base,kind:z.literal('module'),widthMm:value.min(100).max(10000),heightMm:value.min(100).max(10000),
    performanceYears:value.max(100).optional(),powerCoeff:coefficient.optional(),watts:value,voc:value,vmp:value,imp:value,isc:value,systemV:value,vocCoeff:coefficient,vmpCoeff:coefficient.optional(),iscCoeff:z.number().min(-1).max(1).optional()}),
  z.strictObject({...base,...storage,hybrid:z.boolean().optional(),kind:z.literal('inverter'),trackers:z.int().min(1).max(maxTrackers),mpptInputs,
    acKw:value,maxV:value,minMppt:value,maxMppt:value,maxImp:value,maxIsc:value,maxKw:value}),
  z.strictObject({...base,...storage,kind:z.enum(accessoryKinds),
    usableKwh:value.optional(),chemistry:label.optional(),cycles:z.int().positive().max(1000000).optional(),
    maxInputV:value.optional(),maxInputA:value.optional(),maxOutputV:value.optional(),
    circuit:z.enum(['AC','DC','AC/DC']).optional(),poles:z.int().min(1).max(16).optional(),
    interruptKa:value.optional(),surgeKa:value.optional(),protectionKv:value.optional(),deviceClass:label.optional(),
    cores:z.int().min(1).max(1000).optional(),insulation:label.optional(),maxTempC:value.max(1000).optional(),
    description:z.string().trim().max(400).optional(),
    volts:value.optional(),amps:value.optional(),capacity:value.optional(),inputs:z.int().min(1).max(32).optional(),
    area:value.optional(),material:z.enum(['Copper','Aluminium']).optional(),resistance:z.number().positive().max(100000).optional(),alpha:z.number().min(0).max(.01).optional()})
]).superRefine((spec,ctx)=>{
  if(spec.kind!=='module'&&spec.batteryMinV&&spec.batteryMaxV&&spec.batteryMinV>=spec.batteryMaxV)
    ctx.addIssue({code:'custom',message:'Check the battery voltage range.'});
  if(spec.kind==='Battery'&&spec.usableKwh&&spec.capacity&&spec.usableKwh>spec.capacity)
    ctx.addIssue({code:'custom',message:'Usable energy exceeds nominal energy.'});
  if(spec.kind!=='module'&&spec.kind!=='inverter')return;
  if(spec.kind==='inverter'&&spec.mpptInputs&&spec.mpptInputs.length!==spec.trackers)
    ctx.addIssue({code:'custom',message:'Enter the input count for every MPPT.',path:['mpptInputs']});
  const error=ratingError({...reference,...spec});
  if(error)ctx.addIssue({code:'custom',message:error});
});
export type Equipment=z.infer<typeof equipment>;
export type Model={media?:Media;platformRetired?:boolean;published?:boolean;retired?:boolean;id:string;version:number;global:boolean;data:Equipment};
export const legacyExample={module:'a0000000-0000-4000-8000-000000000001',inverter:'a0000000-0000-4000-8000-000000000002'};
export const pin=z.object({id:z.uuid(),version:z.int().positive(),label:z.string().max(210)});
export const selection=z.object({module:pin.optional(),inverter:pin.optional(),trackers:z.int().min(1).max(maxTrackers),mpptInputs})
  .refine(p=>!!(p.module||p.inverter),'Choose at least one catalog revision')
  // With no inverter revision the drawing uses the original two trackers and per-device profiles.
  .refine(p=>p.inverter!==undefined||(p.trackers===2&&!p.mpptInputs),'Choose an inverter revision to change physical inputs')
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
    if(spec.kind==='module'&&spec.vmpCoeff!==ratings?.vmpCoeff)
      throw new BadRequestException('Vmp temperature coefficient differs from the selected revision');
    if(spec.kind==='module'&&(spec.widthMm!==footprint?.widthMm||spec.heightMm!==footprint.heightMm))
      throw new BadRequestException('Module dimensions differ from catalog');
    p.label=spec.manufacturer+' '+spec.model;
    if(spec.kind==='inverter'&&spec.trackers!==pins.trackers)throw new BadRequestException('Tracker count differs from catalog');
    if(spec.kind==='inverter'&&(spec.mpptInputs||pins.mpptInputs)){
      if(!pins.mpptInputs||pins.mpptInputs.some((n,i)=>n!==(spec.mpptInputs?.[i]??1)))
        throw new BadRequestException('MPPT input counts differ from the selected inverter revision');
    }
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
