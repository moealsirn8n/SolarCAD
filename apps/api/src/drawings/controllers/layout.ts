import {BadRequestException,Body,ConflictException,Controller,Get,NotFoundException,Param,ParseUUIDPipe,Put,UseGuards} from '@nestjs/common';
import {ApiBody,ApiTags} from '@nestjs/swagger';
import {z} from 'zod';
import type {Scope} from '../../database';
import {AccessGuard,WorkspaceScope} from '../../identity/access';
import {DrawingRepository} from '../persistence/repository';
import {calculate} from './simulations';
import {profile} from '../weather-profile';
import {settings,validateSave} from '../validation';
import {applyProposal,optimize,type Alternative,type Doc} from '../layout/optimize';
import {previews,type Preview} from '../layout/previews';

const sun=profile.pick({latitude:true,longitude:true,timezone:true,year:true});
const request=z.object({sun:sun.optional(),version:z.int().nonnegative(),options:z.array(settings).min(1).max(2)});
const stale=()=>new ConflictException('Drawing changed. Reopen the latest saved version and regenerate.');
const commandBody={type:'object',properties:{sun:{type:'object',properties:{latitude:{type:'number'},longitude:{type:'number'},timezone:{type:'string'},year:{type:'integer'}},required:['latitude','longitude','timezone','year']},version:{type:'integer'},drawing:{$ref:'#/components/schemas/Drawing'},options:{type:'array',items:{$ref:'#/components/schemas/LayoutOptions'}}}};
@ApiTags('Layout')
@Controller('drawings/:id/layout/:job')
@UseGuards(AccessGuard)
export class LayoutController{
  constructor(private repo:DrawingRepository){}
  @Put()
  @ApiBody({schema:commandBody})
  async propose(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const parsed=request.safeParse(raw);
    if(!parsed.success)throw new BadRequestException('Check layout spacing, orientation and mounting options.');
    const {version,options,sun:site}=parsed.data;
    if(!site&&options.some(o=>o.objective==='Shade-aware'))throw new BadRequestException('Confirm site coordinates and time zone before comparing shade.');
    let input:Doc;
    if(version){
      const current=await this.repo.load(scope,id);
      if(current.version!==version||current.archived)throw stale();
      input=validateSave(current).drawing;
    }else input=validateSave(raw).drawing;
    const modules=await Promise.all(options.map(o=>o.secondary?this.repo.module(scope,o.secondary):undefined));
    const store=previews(scope,id,job);
    const j:Preview={state:'running',until:Date.now()+600000,input,version,results:[],modules};
    await store.create(j);
    setImmediate(async()=>{
      let cancelled=false;
      const check=setInterval(()=>void store.running().then(ok=>{if(!ok)cancelled=true;},()=>{cancelled=true;}),250);
      try{
        for(const [i,o] of options.entries()){
          if(cancelled)return;
          const result=await optimize(input,o,modules[i],()=>cancelled,site);
          if(cancelled)return;
          j.results.push(result);
        }
        j.state='ready';
      }catch(e){if(j.state==='running'){j.state='failed';j.error=e instanceof BadRequestException?e.message:'Layout generation failed.';}}
      finally{clearInterval(check);}
      if(!cancelled)await store.transition('running',j).catch(e=>{
        if(!(e instanceof ConflictException))console.error(JSON.stringify({event:'layout.publish_failed'}));
      });
    });
    return {job,state:j.state};
  }
  @Get()
  async compare(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string){
    const {state,results,error,version}=await previews(scope,id,job).find();
    return {state,version,error,results:state==='ready'?results:[]};
  }
  @Put('energy')
  async energy(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const j=await previews(scope,id,job).find(),input=profile.safeParse(raw);
    if(!input.success||j.state!=='ready')throw new BadRequestException('Review the preview and weather profile.');
    const scores=[];
    for(const [i,p] of j.results.entries()){
      const d=p.slots.length?applyProposal(j.input,p,j.version,job,i,j.modules[i]??undefined):j.input;
      scores.push(d.panels.length?(await calculate(d,input.data)).ac:0);
    }
    return {scores};
  }
  @Put('cancel')
  async cancel(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string){
    const j=await previews(scope,id,job).find();
    if(j.state==='applying'||j.state==='applied')throw new ConflictException('Already applying.');
    if(j.state!=='cancelled')await previews(scope,id,job).transition(j.state,{...j,state:'cancelled'});
    j.state='cancelled';
    return {state:j.state};
  }
  @Put('apply')
  @ApiBody({schema:{type:'object',properties:{option:{type:'integer',minimum:0,maximum:1}}}})
  async apply(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('job',ParseUUIDPipe) job:string,@Body() raw:unknown){
    const selected=z.object({option:z.int().min(0).max(1)}).safeParse(raw);
    if(!selected.success)throw new BadRequestException('Choose a proposal.');
    const {option}=selected.data;
    const store=previews(scope,id,job);
    const j=await store.read();
    if(!j||j.state==='applied'||j.until<Date.now()){
      const current=await this.repo.load(scope,id);
      const layout=(current.drawing as Doc).layout;
      if(layout?.id===job&&layout.option===option)return current;
      throw stale();
    }
    const p=j.results[option];
    if(j.state!=='ready'||!p?.slots.length)throw new ConflictException('Generate a valid preview first.');
    await store.transition('ready',{...j,state:'applying'});
    try{
      const drawing=applyProposal(j.input,p,j.version,job,option,j.modules[option]??undefined);
      const result=await this.repo.save(scope,id,validateSave({version:j.version,drawing}));
      await store.transition('applying',{...j,state:'applied',choice:option}).catch(()=>console.warn(JSON.stringify({event:'layout.receipt_failed'})));
      return result;
    }catch(e){await store.transition('applying',j).catch(()=>undefined);throw e;}
  }
}
