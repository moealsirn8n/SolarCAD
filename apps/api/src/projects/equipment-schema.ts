import {accessoryKinds,maxTrackers} from './equipment-types';
import {z} from 'zod';
import {ratingError,reference} from '../drawings/ratings';

const label=z.string().trim().min(1).max(100);
export const modelBatch=z.array(z.strictObject({id:z.uuid(),version:z.int().positive()})).min(1).max(100)
  .refine(items=>new Set(items.map(m=>m.id.toLowerCase())).size===items.length,'Choose each model once.');
const value=z.number().min(.001).max(100000);
const coefficient=z.number().min(-1).max(0);
// Connector arrays run A1, A2, B1, ... . A single value applies to every input.
const contacts=z.array(value.nullable()).min(1).max(maxTrackers*32).optional();
export const pvLimits={
  dcInputs:z.int().min(1).max(32).optional(),dcMinV:value.optional(),dcOperatingMaxV:value.optional(),dcTotalA:value.optional(),
  startupV:value.optional(),inputImp:contacts,inputIsc:contacts,
  gridMode:z.enum(['On-grid','Off-grid','Grid and backup']).optional(),pvDesign:z.enum(['String','Optimizer']).optional(),minSeries:z.int().min(1).max(500).optional(),
  maxSeries:z.int().min(1).max(500).optional(),seriesKw:value.optional(),
  unequalAllowed:z.enum(['Yes','No']).optional(),ruleSource:label.optional(),
  maxRatio:value.optional(),parallelLimit:z.int().min(1).max(100).optional(),
  trackerKw:value.optional(),totalIsc:value.optional(),sameFacing:z.enum(['Required','Advisory']).optional(),
  acPhase:z.enum(['Single-phase','Three-phase']).optional(),acMinV:value.optional(),acMaxV:value.optional(),
  optimizerModel:z.string().trim().min(1).max(210).optional(),modulesPerOptimizer:z.int().min(1).max(32).optional(),
  optimizerInputV:value.optional(),optimizerInputW:value.optional(),optimizerInputIsc:value.optional()
};
export const trackerCurrents={
  ...pvLimits,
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
  z.strictObject({...base,kind:z.literal('module'),technology:label.optional(),widthMm:value.min(100).max(10000),heightMm:value.min(100).max(10000),
    performanceYears:value.max(100).optional(),powerCoeff:coefficient.optional(),watts:value,voc:value,vmp:value,imp:value,isc:value,systemV:value,vocCoeff:coefficient,vmpCoeff:coefficient.optional(),iscCoeff:z.number().min(-1).max(1).optional()}),
  z.strictObject({...base,...storage,...trackerCurrents,hybrid:z.boolean().optional(),kind:z.literal('inverter'),trackers:z.int().min(1).max(maxTrackers),mpptInputs,
    acKw:value,maxV:value,minMppt:value.optional(),maxMppt:value.optional(),maxImp:value.optional(),maxIsc:value.optional(),maxKw:value}),
  z.strictObject({...base,...storage,kind:z.enum(accessoryKinds),
    usableKwh:value.optional(),chemistry:label.optional(),cycles:z.int().positive().max(1000000).optional(),
    maxInputV:value.optional(),maxInputA:value.optional(),maxOutputV:value.optional(),standbyV:value.optional(),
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
    const bus=spec.pvDesign==='Optimizer'&&spec.dcInputs!=null;
    if(bus){
      if(spec.trackers!==1||spec.mpptInputs?.[0]!==spec.dcInputs||spec.mpptImp||spec.mpptIsc||
          spec.minMppt||spec.maxMppt||spec.maxImp||spec.maxIsc)
        ctx.addIssue({code:'custom',message:'Use one DC connection group with the documented physical inputs and no tracker ratings.',path:['dcInputs']});
      if(!spec.dcMinV||!spec.dcOperatingMaxV||spec.dcMinV>=spec.dcOperatingMaxV||spec.dcOperatingMaxV>spec.maxV)
        ctx.addIssue({code:'custom',message:'Check DC operating range against DC max.',path:['dcOperatingMaxV']});
      if(!spec.dcTotalA)ctx.addIssue({code:'custom',message:'Enter total DC input current.',path:['dcTotalA']});
    }else{
      if(spec.dcInputs||spec.dcTotalA||spec.dcMinV||spec.dcOperatingMaxV)
        ctx.addIssue({code:'custom',message:'Choose Optimizer and enter physical DC inputs.',path:['dcInputs']});
      for(const k of ['minMppt','maxMppt','maxImp','maxIsc'] as const)if(!spec[k])
        ctx.addIssue({code:'custom',message:'Enter the tracker rating.',path:[k]});
    }
    for(const key of ['inputImp','inputIsc'] as const){
      const a=spec[key],count=spec.mpptInputs?.reduce((n,v)=>n+v,0);
      if(a&&(!a.some(Boolean)||a.length!==1&&a.length!==count))
        ctx.addIssue({code:'custom',message:'Use one common limit or one per physical input in MPPT order.',path:[key]});
    }
    if(spec.acMinV&&spec.acMaxV&&spec.acMinV>spec.acMaxV)
      ctx.addIssue({code:'custom',message:'AC minimum exceeds AC maximum.',path:['acMaxV']});
    if((spec.optimizerModel||spec.modulesPerOptimizer||spec.optimizerInputV||spec.optimizerInputW||spec.optimizerInputIsc)&&(spec.pvDesign!=='Optimizer'||!spec.ruleSource||!spec.optimizerModel))
      ctx.addIssue({code:'custom',message:'Choose Optimizer and specify the required optimizer model and document.',path:['optimizerModel']});
    if(spec.minSeries&&spec.maxSeries&&spec.minSeries>spec.maxSeries)
      ctx.addIssue({code:'custom',message:'Minimum string length exceeds maximum.',path:['maxSeries']});
    if(spec.startupV&&spec.startupV>spec.maxV)ctx.addIssue({code:'custom',message:'Startup exceeds DC max.',path:['startupV']});
    if(spec.unequalAllowed==='Yes'&&(spec.pvDesign!=='Optimizer'||!spec.ruleSource||!spec.minSeries||!spec.maxSeries||!spec.seriesKw))
      ctx.addIssue({code:'custom',message:'Unequal strings require a documented optimizer profile with series and power limits.',path:['unequalAllowed']});
    for(const [values,limit,key] of [[spec.mpptImp,spec.maxImp,'maxImp'],[spec.mpptIsc,spec.maxIsc,'maxIsc']] as const){
      if(values&&(values.length!==spec.trackers||Math.min(...values)!==limit))
        ctx.addIssue({code:'custom',message:'Enter one limit for all MPPTs or one per tracker.',path:[key]});
    }
  }
  const error=ratingError({...reference,...spec});
  if(error)ctx.addIssue({code:'custom',message:error});
});
export type Equipment=z.infer<typeof equipment>;
