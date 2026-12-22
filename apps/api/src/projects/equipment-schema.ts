import {accessoryKinds,maxTrackers} from './equipment-types';
import {z} from 'zod';
import {ratingError,reference} from '../drawings/ratings';

const label=z.string().trim().min(1).max(100);
export const modelBatch=z.array(z.strictObject({id:z.uuid(),version:z.int().positive()})).min(1).max(100)
  .refine(items=>new Set(items.map(m=>m.id.toLowerCase())).size===items.length,'Choose each model once.');
const value=z.number().min(.001).max(100000);
const coefficient=z.number().min(-1).max(0);
export const trackerCurrents={
  mpptImp:z.array(value).min(1).max(maxTrackers).optional(),
  mpptIsc:z.array(value).min(1).max(maxTrackers).optional()
};
export const mpptInputs=z.array(z.int().min(1).max(32)).min(1).max(maxTrackers).optional();
const dimension=value.max(10000);
const base={manufacturer:label,model:label,source:z.string().trim().max(240),
  widthMm:dimension.optional(),heightMm:dimension.optional(),depthMm:dimension.optional(),
  weightKg:value.optional(),efficiency:value.max(100).optional(),warrantyYears:value.max(100).optional(),
  sourcePages:z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,35}$/),z.int().min(1).max(40)).optional()};
const storage={batteryMinV:value.optional(),batteryMaxV:value.optional(),chargeA:value.optional(),dischargeA:value.optional()};
export const equipment=z.discriminatedUnion('kind',[
  z.strictObject({...base,kind:z.literal('module'),widthMm:value.min(100).max(10000),heightMm:value.min(100).max(10000),
    performanceYears:value.max(100).optional(),powerCoeff:coefficient.optional(),watts:value,voc:value,vmp:value,imp:value,isc:value,systemV:value,vocCoeff:coefficient,vmpCoeff:coefficient.optional(),iscCoeff:z.number().min(-1).max(1).optional()}),
  z.strictObject({...base,...storage,...trackerCurrents,hybrid:z.boolean().optional(),kind:z.literal('inverter'),trackers:z.int().min(1).max(maxTrackers),mpptInputs,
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
  // Legacy clients and manual profiles use a single conservative limit.
  if(spec.kind==='inverter'){
    for(const [values,limit,key] of [[spec.mpptImp,spec.maxImp,'maxImp'],[spec.mpptIsc,spec.maxIsc,'maxIsc']] as const){
      if(values&&(values.length!==spec.trackers||Math.min(...values)!==limit))
        ctx.addIssue({code:'custom',message:'Enter one limit for all MPPTs or one per tracker.',path:[key]});
    }
  }
  const error=ratingError({...reference,...spec});
  if(error)ctx.addIssue({code:'custom',message:error});
});
export type Equipment=z.infer<typeof equipment>;
