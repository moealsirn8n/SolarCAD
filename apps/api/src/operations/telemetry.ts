import type {Request,Response,NextFunction} from 'express';
import {broker} from './redis';

// Bounded per-instance window. No addresses, parameters, accounts, IDs or bodies.
const windowMs=15*60_000;
type Sample={at:number;ms:number;status:number};
const samples:Sample[]=[];
const capacity=10000;
let cursor=0;
export function observe(req:Request,res:Response,next:NextFunction){
  const start=performance.now();
  res.once('finish',()=>{
    if(req.path.startsWith('/api/v1/health/'))return;
    const ms=Math.round(performance.now()-start),status=res.statusCode;
    samples[cursor]={at:Date.now(),ms,status};
    cursor=(cursor+1)%capacity;
    const level=status>=500?'error':ms>=1500||status===429?'warn':'info';
    const route=typeof req.route?.path==='string'?req.route.path:'unmatched';
    console[level](JSON.stringify({event:'http',time:new Date().toISOString(),level,method:req.method,
      route,requestId:res.getHeader('x-request-id'),status,ms}));
  });
  next();
}

export function snapshot(){
  const now=Date.now();
  const active=samples.filter(s=>s.at>now-windowMs).sort((a,b)=>a.ms-b.ms);
  const pct=(p:number)=>active[Math.ceil(active.length*p)-1]?.ms??0;
  const errors=active.filter(s=>s.status>=500).length;
  const denied=active.filter(s=>s.status===401||s.status===403).length;
  const throttled=active.filter(s=>s.status===429).length;
  const alerts:string[]=[];
  if(errors)alerts.push('Server errors recorded. Review API logs using the request ID.');
  if(pct(.95)>=1500)alerts.push('API response time reached 1.5 seconds at p95.');
  if(broker&&broker.status!=='ready')alerts.push('Shared cache unavailable.');
  return {requests:active.length,errors,denied,throttled,p50:pct(.5),p95:pct(.95),
    heapMb:Math.round(process.memoryUsage().heapUsed/1048576),cache:broker?broker.status:'local',alerts};
}
