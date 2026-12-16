// Runs only inside the disposable API container against its isolated Redis.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {broker,rateStorage}=require('./apps/api/dist/operations/redis');
const {previews}=require('./apps/api/dist/drawings/layout/previews');

async function check(){
  assert.ok(broker);
  if(broker.status!=='ready')await once(broker,'ready');
  const scope={org:randomUUID(),workspace:randomUUID(),actor:randomUUID()};
  const id=randomUUID(),job=randomUUID();
  const owner=previews(scope,id,job);
  const j={input:{},version:1,results:[],modules:[],state:'running',until:Date.now()+600000};
  await owner.create(j);
  await assert.rejects(owner.create(j),e=>e.getStatus()===409);
  for(const key of ['org','workspace','actor']){
    await assert.rejects(previews({...scope,[key]:randomUUID()},id,job).find(),e=>e.getStatus()===404);
  }
  const reader=previews(scope,id,job);
  await reader.transition('running',{...j,state:'ready'});
  const race=await Promise.allSettled([reader.transition('ready',{...j,state:'applying'}),
    owner.transition('ready',{...j,state:'cancelled'})]);
  assert.equal(race.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(race.find(result=>result.status==='rejected').reason.getStatus(),409);
  const key=randomUUID();
  const hits=await Promise.all(Array.from({length:6},()=>rateStorage.increment(key,60000,4,60000)));
  assert.equal(hits.filter(hit=>!hit.isBlocked).length,4);
  assert.ok(hits.every(hit=>hit.timeToExpire>0&&hit.timeToExpire<=60));
  console.log('Scope-separated previews, atomic apply/cancel and shared request limits passed.');
}
check().catch(err=>{console.error(err.message);process.exitCode=1;}).finally(()=>broker?.disconnect());
