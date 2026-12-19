import {historyUrl,powerMonths} from '../history';
import {BadRequestException,Query,Body,ConflictException,Controller,Get,NotFoundException,Param,ParseUUIDPipe,Put,ServiceUnavailableException,UseGuards} from '@nestjs/common';
import {ApiBody,ApiTags} from '@nestjs/swagger';
import {and,desc,eq} from 'drizzle-orm';
import {isDeepStrictEqual} from 'node:util';
import {setImmediate} from 'node:timers/promises';
import {z} from 'zod';
import {Database,type Scope} from '../../database';
import {AccessGuard,WorkspaceScope} from '../../identity/access';
import {DrawingRepository} from '../persistence/repository';
import {simulations as runs,drawings} from '../schema';
import {validateSave} from '../validation';
import {estimate,type Inputs} from '../yield';
import type {Doc} from '../layout/optimize';

const label=z.string().trim().min(1).max(120);
const range=(min:number,max:number)=>z.number().min(min).max(max);
export const profile=z.object({
  source:label,year:z.int().min(1900).max(2100),latitude:range(-90,90),longitude:range(-180,180),
  timezone:label.refine(t=>{try{new Intl.DateTimeFormat('en',{timeZone:t});return true;}catch{return false;}}),
  weather:z.array(z.object({ghi:range(0,15),diffuse:range(0,100),cell:range(-80,120)})).length(12),
  flow:z.strictObject({series:z.boolean(),cables:z.boolean(),feeder:z.boolean(),
    demand:z.array(range(0,1000000)).length(24),gridLimit:range(0,1000000).optional(),
    storage:z.strictObject({usable:range(.01,100),power:range(.001,1000000),roundTrip:range(1,100)}).optional()
  }).optional(),
  loss:range(0,100),efficiency:range(1,100),gamma:range(-1,0),ac:range(.001,1000000),albedo:range(0,1),obstacles:z.boolean()
});
const command=z.object({name:label,version:z.int().positive(),inputs:profile});
const {snapshot,...columns}={snapshot:runs.snapshot,id:runs.id,name:runs.name,version:runs.version,
  created:runs.created,archived:runs.archived,inputs:runs.inputs,result:runs.result};
const where=(s:Scope,id:string)=>and(eq(runs.org,s.org),eq(runs.workspace,s.workspace),eq(runs.drawingId,id));
let busy=0,weatherRequests=0;
export async function calculate(doc:Doc,inputs:Inputs){
  if(busy>=4)throw new ServiceUnavailableException('Simulation queue is busy. Retry shortly.');
  busy++;
  try{return await estimate(doc,inputs,()=>setImmediate());}
  catch(e){throw new BadRequestException(e instanceof Error?e.message:'Simulation failed.');}
  finally{busy--;}
}
function schema(data:z.ZodType){
  const {$schema,...shape}=z.toJSONSchema(data,{target:'openapi-3.0'});
  return shape as Record<string,unknown>;
}

@ApiTags('Analysis')
@UseGuards(AccessGuard)
@Controller('drawings/:id/analysis')
export class SimulationController {
  constructor(private db:Database,private repo:DrawingRepository){}
  @Get()
  async list(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    await this.repo.load(s,id);
    return this.db.scoped(s,tx=>tx.select(columns).from(runs).where(where(s,id)).orderBy(desc(runs.created)).limit(100));
  }
  @Get('weather/power')
  async history(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Query() query:unknown){
    const valid=z.object({year:z.coerce.number().int().min(1984).max(new Date().getUTCFullYear()-1),
      latitude:z.coerce.number().min(-90).max(90),longitude:z.coerce.number().min(-180).max(180),
      offset:z.coerce.number().min(0).max(60)}).safeParse(query);
    if(!valid.success)throw new BadRequestException('Select valid coordinates, a completed year and a temperature offset.');
    await this.repo.load(s,id);
    const params=valid.data;
    if(weatherRequests>=4)throw new ServiceUnavailableException('Weather service busy. Retry shortly.');
    weatherRequests++;
    try{
      const response=await fetch(historyUrl(params),{signal:AbortSignal.timeout(20000),redirect:'error'});
      if(!response.ok)throw Error();
      const data=await response.json();
      try{return {weather:powerMonths(params,data,params.offset)};}
      catch(e){throw new BadRequestException((e as Error).message);}
    }catch(e){
      if(e instanceof BadRequestException)throw e;
      throw new ServiceUnavailableException('POWER unavailable. Download the daily JSON and import it here.');
    }finally{weatherRequests--;}
  }
  @Get(':job')
  async detail(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string){
    const [row]=await this.db.scoped(s,tx=>tx.select({...columns,snapshot}).from(runs).where(and(where(s,id),eq(runs.id,job))));
    if(!row)throw new NotFoundException();
    return row;
  }
  @Put(':job')
  @ApiBody({schema:schema(command)})
  async publish(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const parsed=command.safeParse(raw);
    if(!parsed.success)throw new BadRequestException('Check the location, time zone, weather and model limits.');
    const {name,version,inputs}=parsed.data;
    const key=and(where(s,id),eq(runs.id,job));
    const previous=async()=>{
      const [row]=await this.db.scoped(s,tx=>tx.select(columns).from(runs).where(key));
      if(row&&(row.version!==version||!isDeepStrictEqual(row.inputs,inputs)))throw new ConflictException('Run ID already used for different inputs.');
      return row;
    };
    const prior=await previous();
    if(prior)return prior;
    const saved=await this.repo.load(s,id);
    const stale=()=>new ConflictException('Drawing changed or archived. Reload and review before running.');
    if(saved.archived||saved.version!==version)throw stale();
    const doc=validateSave(saved).drawing;
    const result=await calculate(doc,inputs);
    const [created]=await this.db.scoped(s,async tx=>{
      const [current]=await tx.select({version:drawings.version}).from(drawings).where(and(eq(drawings.org,s.org),
        eq(drawings.workspace,s.workspace),eq(drawings.id,id),eq(drawings.archived,false))).for('share');
      if(current?.version!==version)throw stale();
      return tx.insert(runs).values({org:s.org,workspace:s.workspace,drawingId:id,id:job,version,name,inputs,result,snapshot:doc})
        .onConflictDoNothing().returning(columns);
    });
    return created??await previous();
  }
  @Put(':job/manage')
  async manage(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const patch=z.object({name:label,archived:z.boolean()}).safeParse(raw);
    if(!patch.success)throw new BadRequestException('Check run name and archive status.');
    const [row]=await this.db.scoped(s,tx=>tx.update(runs).set(patch.data).where(and(where(s,id),eq(runs.id,job))).returning(columns));
    if(!row)throw new NotFoundException();
    return row;
  }
}
