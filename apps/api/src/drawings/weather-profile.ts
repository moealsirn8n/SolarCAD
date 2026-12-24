import {z} from 'zod';

export const label=z.string().trim().min(1).max(120);
const range=(min:number,max:number)=>z.number().min(min).max(max);
export const profile=z.object({
  source:label,year:z.int().min(1900).max(2100),latitude:range(-90,90),longitude:range(-180,180),
  timezone:label.refine(t=>{try{new Intl.DateTimeFormat('en',{timeZone:t});return true;}catch{return false;}}),
  weather:z.array(z.object({ghi:range(0,15),diffuse:range(0,100),cell:range(-80,120)})).length(12),
  flow:z.strictObject({series:z.boolean(),cables:z.boolean(),feeder:z.boolean(),branches:z.boolean().optional(),
    demand:z.array(range(0,1000000)).length(24),gridLimit:range(0,1000000).optional(),
    storage:z.strictObject({usable:range(.01,100),power:range(.001,1000000),roundTrip:range(1,100)}).optional()
  }).refine(f=>!f.feeder||!f.branches,'Choose aggregate or circuit AC losses.').optional(),
  loss:range(0,100),efficiency:range(1,100),gamma:range(-1,0),ac:range(.001,1000000),albedo:range(0,1),obstacles:z.boolean()
});
