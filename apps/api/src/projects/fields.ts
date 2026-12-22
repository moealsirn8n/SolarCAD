import {z} from 'zod';
export const name=z.string().trim().min(1).max(100);
const date=z.union([z.iso.date(),z.literal('')]).optional();
export const client=z.strictObject({name,email:z.union([z.email().max(200),z.literal('')]),phone:z.string().max(50),contact:z.string().max(100),address:z.string().max(400)});
export type ClientData=z.infer<typeof client>;
export const project=z.strictObject({name,reference:name.max(40).toUpperCase(),client:z.string().trim().max(100),
  assigned:z.array(z.strictObject({id:z.uuid(),role:name})).max(200).optional(),
  clientId:z.uuid().optional(),application:z.enum(['RESIDENTIAL','COMMERCIAL','INDUSTRIAL']).optional(),
  status:z.enum(['DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED']).optional(),startDate:date,targetDate:date,
  system:name,brief:z.string().trim().max(1500),archived:z.boolean()})
  .refine(d=>!d.startDate||!d.targetDate||d.startDate<=d.targetDate,'Target date must follow the start date');
export const site=z.strictObject({name,area:z.string().max(100).optional(),mapUrl:z.string().max(1600).optional(),address:z.string().trim().max(400),
  orientation:z.strictObject({bearing:z.number().min(0).lt(360),front:z.enum(['bottom','right','top','left']),
    method:z.enum(['satellite','boundary','plan','survey','manual'])}).optional(),
  latitude:z.number().min(-90).max(90).nullable(),longitude:z.number().min(-180).max(180).nullable(),
  elevation:z.number().min(-500).max(9000).nullable(),timezone:z.string().trim().max(80).refine(v=>{
    if(!v)return true;
    try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}
  },'Enter an IANA time zone'),source:z.string().trim().max(100)})
  .refine(s=>(s.latitude===null)===(s.longitude===null),'Enter both coordinates or leave both blank')
  .refine(s=>!!s.address||s.latitude!==null||!!s.orientation,'Enter an address, coordinates or a building bearing');
export type ProjectData=z.infer<typeof project>;
export type SiteData=z.infer<typeof site>;
