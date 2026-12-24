import {z} from 'zod';

// Installation evidence lives in the versioned drawing, including incomplete surveys.
// An absent value is unknown. Zero is permitted only for explicit measurements/allowances.
const n=z.number().positive().max(1e7).optional();
const zero=z.number().nonnegative().max(1e7).optional();
const count=z.int().positive().max(1000).optional();
const source=z.string().trim().max(160).optional();
const factor=z.number().min(.001).max(1).optional();
const drop=z.number().positive().max(100).optional();
const id=z.string().uuid(),feed=z.string().trim().min(1).max(120);
export const corrections=z.object({ambient:factor,grouping:factor,other:factor}).optional();
const branch=z.object({feed,length:n,method:source,temperature:z.number().min(-50).max(120).optional(),
  factor,corrections,reactance:zero,reactive:z.enum(['add','subtract']).optional(),maxDrop:drop,
  designA:n,protection:n,override:id.optional(),reason:source,source});
const device=z.object({id,source,feed:feed.optional(),poles:count,requiredPoles:count,faultKA:n,breakingKA:n,
  maxFuse:n,reverseLimit:n,externalA:zero,category:source,requiredCategory:source,uc:n,minUc:n,up:n,withstand:n,
  coordination:source});
const part=z.object({name:source,rail:count,quantity:count,width:n,height:n,depth:n});
const assembly=z.object({id,parts:z.array(part).max(60),source,entry:z.enum(['side','top','bottom']).optional(),
  gap:zero,duct:zero,bend:zero,terminals:zero,door:zero,reserve:z.number().min(0).max(200).optional(),
  width:n,height:n,depth:n,heat:n,dissipation:n,faultKA:n,duration:n,shortKA:n,seconds:n,environment:source});
const earth=z.object({feed,source,faultA:n,seconds:n,k:n,area:n,minimum:n,bond:n,minBond:n,continuity:zero,
  continuityLimit:n,resistance:zero,limit:n,system:source});
const dewa=z.object({load:n,excluded:zero,existing:zero,existingUnits:z.int().min(0).max(10000).optional(),
  cap:zero,source,register:source,checked:z.iso.date().optional(),protection:z.enum(['integrated','external']).optional(),
  scope:z.literal('LV grid').optional()});
function records<T extends z.ZodType<{id?:string;feed?:string}>>(schema:T,max:number){
  return z.array(schema).max(max).refine(rows=>{
    const keys=rows.map(row=>row.id??row.feed);
    return keys.length===new Set(keys).size;
  },'Duplicate installation record').optional();
}
export const installation=z.object({maxOutputA:n,maxOutputKw:n,source,reference:z.string().max(600).optional(),
  acLimit:drop,dcLimit:drop,branches:records(branch,200),devices:records(device,100),
  assemblies:records(assembly,50),earth:records(earth,400),dewa:dewa.optional()});
export type Installation=z.infer<typeof installation>;
