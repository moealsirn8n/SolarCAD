import {ServiceUnavailableException} from '@nestjs/common';
import Redis from 'ioredis';

// The standalone development server can run without a broker. A configured
// deployment never falls back to divergent local counters or previews.
export const broker=process.env.REDIS_URL&&!process.argv.includes('--openapi')
  ?new Redis(process.env.REDIS_URL,{connectTimeout:1500,commandTimeout:2000,maxRetriesPerRequest:1,enableOfflineQueue:false})
  :undefined;
broker?.on('error',()=>{}); // State changes, never connection strings, go to the log.
broker?.on('close',()=>console.warn(JSON.stringify({event:'redis.disconnected'})));
broker?.on('ready',()=>console.info(JSON.stringify({event:'redis.ready'})));

export async function shared<T>(work:(client:Redis)=>Promise<T>):Promise<T>{
  if(broker?.status==='ready'){
    try{return await work(broker);}catch{/* Do not expose Redis command arguments. */}
  }
  throw new ServiceUnavailableException('Shared service unavailable');
}

// One atomic window and block per hashed Nest handler/tracker key across replicas.
export const rateStorage=broker?{
  async increment(key:string,ttl:number,limit:number,blockDuration:number){
    const [totalHits,left,blocked]=await shared(r=>r.eval(`
      local wait=redis.call('PTTL',KEYS[2])
      if wait>0 then return {tonumber(ARGV[2])+1,wait,wait} end
      local hits=redis.call('INCR',KEYS[1])
      if hits==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end
      local remaining=redis.call('PTTL',KEYS[1])
      if hits>tonumber(ARGV[2]) then
        redis.call('SET',KEYS[2],'1','PX',ARGV[3])
        redis.call('DEL',KEYS[1])
        return {hits,remaining,tonumber(ARGV[3])}
      end
      return {hits,remaining,0}
    `,2,'sc:rate:{'+key+'}','sc:block:{'+key+'}',ttl,limit,blockDuration)) as number[];
    return {totalHits,timeToExpire:Math.ceil(left/1000),isBlocked:blocked>0,timeToBlockExpire:Math.ceil(blocked/1000)};
  },
  onModuleDestroy(){broker?.disconnect();}
}:undefined;
