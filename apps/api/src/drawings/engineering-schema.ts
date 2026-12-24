import {devices,maxTrackers} from '../projects/equipment-types';
import {installation,corrections} from './installation-schema';
import {z} from 'zod';

const id=z.string().uuid();
const catalog=z.object({id,version:z.int().positive(),label:z.string().max(210)}).optional();
const text=z.string().trim().max(160);
const name=z.string().trim().min(1).max(60);
const rating=z.number().min(.000001).max(1000000);
const opt=rating.optional();
const percent=z.number().min(0).max(100).optional();
const cable=z.object({area:opt,entry:percent,exit:percent,entryDepth:percent,exitDepth:percent,containment:z.enum(['Conduit','Underground sleeve']).optional(),diameter:z.number().positive().max(2000).optional(),depthCm:z.number().positive().max(10000).optional()}).optional();
const count=z.int().min(1).max(32);
const position=z.object({x:z.number().min(-10000).max(10000),y:z.number().min(-10000).max(10000)});
const coefficient=z.number().min(-1).max(0).optional();
export const terminal=z.object({id,input:count});
const cm=z.number().min(.1).max(10000);
const boardSize=z.object({height:cm,width:cm,depth:cm,top:cm,gap:z.number().min(0).max(10000),flush:z.boolean()});
const boardMount=boardSize.extend({wallId:z.union([id,z.literal('deck')]),edge:z.int().nonnegative(),along:cm});
export const engineering=z.object({
  installation:installation.optional(),schema:z.literal(1), revision:z.int().positive(), basis:text.optional(),
  acV:opt, phases:z.union([z.literal(1),z.literal(3)]).optional(), pf:z.number().min(.01).max(1).optional(),
  feeder:z.object({conductor:id,length:rating,temperature:z.number().min(-50).max(120),factor:z.number().min(.001).max(1),
    reactance:z.number().min(0).max(1000),maxDrop:z.number().min(.001).max(100),protection:rating,source:text.min(1)}).optional(),
  // An explicit design boundary is optional for legacy and preliminary drawings.
  delivery:z.enum(['Solar DB','Meter DB','Main DB']).optional(),
  trackerCount:z.int().min(1).max(maxTrackers).optional(),
  trackers:z.array(z.object({inverter:id,mppt:z.int().min(1).max(maxTrackers),ports:count.optional(),source:text,
    inputImp:z.array(rating.nullable()).max(32).optional(),inputIsc:z.array(rating.nullable()).max(32).optional(),
    maxImp:opt,maxIsc:opt,minMppt:opt,maxMppt:opt,maxV:opt})).max(100),
  // Optional for existing engineering snapshots and drawings without placed cabinets.
  boardDefaults:boardSize.optional(),
  boards:z.array(z.object({id,name,position,locked:z.boolean().optional(),mount:boardMount.optional(),ways:count,volts:opt,amps:opt,source:text,
    role:z.enum(['Solar DB','Meter DB','Main DB']).optional(),upstream:id.optional(),solarBreaker:opt,cable,earth:cable,
    inlets:z.array(z.object({inverter:id,way:count,cable,earth:cable})).max(32)})).max(50).optional(),
  runs:z.array(z.object({feed:z.string().min(1).max(120),points:z.array(position).min(1).max(60)})).max(150).optional(),
  thermal:z.array(z.object({model:text.min(1),source:text.min(1),vocCoeff:coefficient,vmpCoeff:coefficient})
    .refine(t=>t.vocCoeff!=null||t.vmpCoeff!=null)).max(100).optional(),
  combiners:z.array(z.object({id,name,catalog,position:position.optional(),mode:z.enum(['Combined','Separate']),inputs:count,source:text,maxV:opt,maxA:opt})).max(50),
  equipment:z.array(z.object({id,name,catalog,feed:z.string().trim().min(1).max(120).optional(),kind:z.enum([...devices,'Mounting structure','Other']),
    circuit:z.enum(['AC','DC','AC/DC']).optional(),quantity:z.int().min(1).max(10000),volts:opt,amps:opt,capacity:opt,source:text})).max(100),
  conductors:z.array(z.object({id,name,catalog,material:z.enum(['Copper','Aluminium']),area:rating,
    resistance:opt,alpha:z.number().min(0).max(.01).optional(),amps:opt,source:text})).max(100),
  routes:z.array(z.object({corrections,feed:z.string().min(1).max(120),method:text,source:text,length:opt,
    temperature:z.number().min(-50).max(120).optional(),factor:z.number().min(.001).max(1).optional(),
    maxDrop:z.number().min(.001).max(100).optional(),designA:opt,protection:opt,override:id.optional(),reason:text})).max(200)
});
export type Engineering=z.infer<typeof engineering>;
