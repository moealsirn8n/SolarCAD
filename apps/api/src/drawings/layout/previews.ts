import {ConflictException,NotFoundException} from '@nestjs/common';
import {createHash} from 'node:crypto';
import type {Scope} from '../../database';
import {broker,shared} from '../../operations/redis';
import type {Proposal} from '../layout-types';
import type {Alternative,Doc} from './optimize';

type State='running'|'ready'|'failed'|'applying'|'cancelled'|'applied';
export type Preview={state:State;until:number;version:number;input:Doc;results:Proposal[];
  modules:(Alternative|undefined|null)[];error?:string;choice?:number};
const local=new Map<string,Preview>();
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const prefix='sc:{layout}:';
const missing=()=>new NotFoundException('Preview expired. Generate again.');
const changed=()=>new ConflictException('Preview changed. Review its current state.');
const cap=128,perOrg=16;

// Only the initiating member may retrieve the preview, even in a shared workspace.
// Redis TTL and compare-and-set transitions cover retries on different API replicas.
export function previews(s:Scope,id:string,job:string){
  const org=prefix+'org:'+digest(s.org);
  const key=org+':'+digest([s.workspace,s.actor,id,job].join('/'));
  async function read(){
    if(broker){
      const json=await shared(r=>r.hget(key,'data'));
      if(json)return JSON.parse(json) as Preview;
    }else{
      const j=local.get(key);
      if(j&&j.until>Date.now())return structuredClone(j);
      local.delete(key);
    }
    return undefined;
  }
  async function find(){const p=await read();if(!p)throw missing();return p;}
  async function create(p:Preview){
    let result:number;
    if(broker){
      result=Number(await shared(r=>r.eval(`
        local now=redis.call('TIME')
        local ms=now[1]*1000+math.floor(now[2]/1000)
        if redis.call('EXISTS',KEYS[1])==1 then return -1 end
        for i=2,3 do redis.call('ZREMRANGEBYSCORE',KEYS[i],'-inf',ms) end
        if redis.call('ZCARD',KEYS[2])>=tonumber(ARGV[1]) or redis.call('ZCARD',KEYS[3])>=tonumber(ARGV[2]) then return 0 end
        redis.call('HSET',KEYS[1],'state','running','data',ARGV[3])
        redis.call('PEXPIRE',KEYS[1],600000)
        for i=2,3 do
          redis.call('ZADD',KEYS[i],ms+600000,KEYS[1])
          redis.call('PEXPIRE',KEYS[i],601000)
        end
        return 1
      `,3,key,prefix+'all',org,cap,perOrg,JSON.stringify(p))));
    }else{
      for(const [k,j] of local)if(j.until<=Date.now())local.delete(k);
      const active=[...local].filter(([,j])=>j.state!=='cancelled'&&j.state!=='applied');
      result=local.has(key)?-1:active.length>=cap||active.filter(([k])=>k.startsWith(org+':')).length>=perOrg?0:1;
      if(result===1){
        if(local.size>=2*cap)for(const [k,j] of local)if(j.state==='applied'||j.state==='cancelled'){local.delete(k);break;}
        local.set(key,structuredClone(p));
      }
    }
    if(result===-1)throw new ConflictException('Use a new preview ID.');
    if(!result)throw new ConflictException('Preview queue full. Apply or cancel a preview first.');
  }
  async function transition(previous:State,p:Preview){
    const done=p.state==='cancelled'||p.state==='applied';
    const next=done?{...p,results:[],modules:[],input:undefined}:p;
    if(broker){
      const ok=await shared(r=>r.eval(`
        if redis.call('HGET',KEYS[1],'state')~=ARGV[1] then return 0 end
        redis.call('HSET',KEYS[1],'state',ARGV[2],'data',ARGV[3])
        if ARGV[4]=='1' then
          for i=2,3 do redis.call('ZREM',KEYS[i],KEYS[1]) end
          redis.call('PEXPIRE',KEYS[1],60000)
        end
        return 1
      `,3,key,prefix+'all',org,previous,p.state,JSON.stringify(next),done?'1':'0'));
      if(!ok)throw changed();
    }else{
      if(local.get(key)?.state!==previous||p.until<=Date.now())throw changed();
      local.set(key,done?{...p,results:[],modules:[],until:Date.now()+60000}:structuredClone(p));
    }
  }
  async function running(){
    return broker?(await shared(r=>r.hget(key,'state')))==='running':local.get(key)?.state==='running';
  }
  return {read,find,create,transition,running};
}
