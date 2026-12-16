import {BadRequestException,Body,ConflictException,Controller,Get,NotFoundException,Param,ParseUUIDPipe,Put,UseGuards} from '@nestjs/common';
import {ApiBody,ApiTags} from '@nestjs/swagger';
import {and,desc,eq} from 'drizzle-orm';
import {z} from 'zod';
import {Database,type Scope} from '../database';
import {WorkspaceScope,AccessGuard} from '../identity/access';
import {estimates as t,versions,simulations} from '../drawings/schema';
import {keyFor,lockDesign,record} from '../drawings/persistence/coordination';
import {validateSave} from '../drawings/validation';
import {electricalReport} from '../drawings/engineering';
import type {Result} from '../drawings/yield';
import {price,type Energy} from './pricing';

const money=z.number().min(0).max(100000000).multipleOf(.01);
const label=z.string().trim().min(1).max(100);
const rate=z.number().min(0).max(10000);
const offer=z.strictObject({
  name:label,prices:z.array(money).max(2000),notes:z.string().trim().max(1500),
  extras:z.array(z.strictObject({item:label,quantity:z.number().positive().max(1000000),price:money})).max(100),
  markup:z.number().min(0).max(1000),tax:z.number().min(0).max(100),study:z.uuid().optional(),
  retail:rate,credit:rate,maintenance:money
});
const command=z.strictObject({revision:z.int().nonnegative(),version:z.int().positive(),
  action:z.enum(['save','delete','restore']),offer:offer.optional()});
const {$schema,...api}=z.toJSONSchema(command,{target:'openapi-3.0'});
const fields={id:t.id,version:t.version,revision:t.revision,created:t.created,deleted:t.deleted,data:t.data};
const scope=(s:Scope,d:string)=>and(eq(t.org,s.org),eq(t.workspace,s.workspace),eq(t.drawingId,d));

@ApiTags('Reports')
@UseGuards(AccessGuard)
@Controller('drawings/:drawing/estimates')
export class EstimatesController{
  constructor(private db:Database){}
  @Get()
  list(@WorkspaceScope() s:Scope,@Param('drawing',ParseUUIDPipe) d:string){
    return this.db.scoped(s,tx=>tx.selectDistinctOn([t.id],fields).from(t).where(scope(s,d)).orderBy(t.id,desc(t.revision)));
  }
  @Get(':id')
  history(@WorkspaceScope() s:Scope,@Param('drawing',ParseUUIDPipe) d:string,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,tx=>tx.select(fields).from(t).where(and(scope(s,d),eq(t.id,id))).orderBy(desc(t.revision)).limit(100));
  }
  @Put(':id')
  @ApiBody({schema:api as Record<string,unknown>})
  async save(@WorkspaceScope() s:Scope,@Param('drawing',ParseUUIDPipe) d:string,@Param('id',ParseUUIDPipe) id:string,@Body() raw:unknown){
    const parsed=command.safeParse(raw);
    if(!parsed.success)throw new BadRequestException('Review the estimate name, quantities and AED prices. Use two decimals for money.');
    const {version,revision,action,offer}=parsed.data;
    return this.db.scoped(s,async tx=>{
      const drawing=await lockDesign(tx,d);
      const [old]=await tx.select(fields).from(t).where(and(scope(s,d),eq(t.id,id))).orderBy(desc(t.revision)).limit(1);
      if((old?.revision??0)!==revision||old&&old.version!==version)
        throw new ConflictException('Estimate changed. Reopen the latest revision.');
      let data=old?.data;
      if(action==='save'){
        if(!offer)throw new BadRequestException('Missing estimate details.');
        if(drawing.archived||drawing.version!==version||old?.deleted)
          throw new ConflictException('The drawing or estimate changed. Open the current design and create a new estimate.');
        const [source]=await tx.select({drawing:versions.snapshot}).from(versions)
          .where(and(eq(versions.drawingId,d),eq(versions.version,version)));
        if(!source)throw new NotFoundException('Saved drawing version unavailable.');
        const {bom}=electricalReport(validateSave({version,drawing:source.drawing}).drawing);
        let energy:Energy|undefined;
        if(offer.study){
          const [run]=await tx.select({name:simulations.name,inputs:simulations.inputs,result:simulations.result}).from(simulations)
            .where(and(eq(simulations.drawingId,d),eq(simulations.id,offer.study),eq(simulations.version,version),eq(simulations.archived,false)));
          const flow=(run?.result as Result|undefined)?.flow;
          if(!flow)throw new ConflictException('Select an active wired study for this drawing version.');
          energy={name:run.name,source:(run.inputs as {source:string}).source,onsite:flow.total.direct+flow.total.discharge,exported:flow.total.exported};
        }
        try{data=price(bom,offer,energy);}catch(err){throw new BadRequestException((err as Error).message);}
      }else if(!old||old.deleted!==(action==='restore'))throw new ConflictException('Reopen the estimate to check its status.');
      if(!data)throw new NotFoundException();
      const [row]=await tx.insert(t).values({...keyFor(s,d),id,version,revision:revision+1,actor:s.actor,data,deleted:action==='delete'}).returning(fields);
      await record(tx,s,d,version,'estimate.'+action,id+' R'+row.revision);
      return row;
    });
  }
}
