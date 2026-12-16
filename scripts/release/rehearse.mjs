import {stack} from './stack.mjs';
import {backup,verify} from './snapshot.mjs';
import {fingerprint,upgrade,validate} from './integrity.mjs';
import {populate,reopen} from './workflow.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';

const candidate=process.env.SOLARCAD_IMAGES||'sc14-candidate';
const previous=process.env.SOLARCAD_PREVIOUS_IMAGES;
assert.ok(previous&&previous!==candidate,'Set SOLARCAD_PREVIOUS_IMAGES to a distinct compatible build');
const source=stack({images:previous});
const target=stack({images:candidate,authSecret:source.authSecret});
const path='.local/drills/'+source.project+'.dump';
const services=['web','api','worker','exporter'];
async function start(images,fixture){
  target.use(images);
  target.up('api','worker','exporter');
  target.up('web');
  const sha=await reopen(target,fixture);
  validate(target);
  return sha;
}
try{
  console.log('Seeding a disposable prior release with a queued export and an open draft');
  source.up('postgres','redis','mail');
  source.migrate();
  source.up('api');
  const fixture=await populate(source);
  source.stop('api');
  const original=fingerprint(source);
  await backup(source,path);
  const startTime=Date.now();
  const snapshotStarted=await verify(path);
  console.log('Restoring into a new project and checking migration replay');
  target.up('postgres','redis','mail');
  target.restore(path);
  const counts=upgrade(target,original);
  const digest=await start(candidate,fixture);
  const recovered=Date.now();
  const release=async()=>{
    const result=await fetch(target.url('api',3000)+'/api/v1/health/release',{headers:{'x-readiness-token':target.token}});
    assert.equal(result.status,200);
    const {data}=await result.json();
    assert.equal(data.compatible,true);
    return data;
  };
  const diagnostics=await release();
  const history=fingerprint(target);
  console.log('Reverting application, export and queue workers without downgrading data');
  for(const images of [previous,candidate]){
    target.stop(...services);
    assert.equal(await start(images,fixture),digest);
    const current=fingerprint(target);
    // Logging in may change the account record.
    for(const name of Object.keys(history))if(name!=='accounts')assert.deepEqual(current[name],history[name],name);
  }
  assert.deepEqual(await release(),diagnostics);
  const evidence={completed:new Date().toISOString(),previous,candidate,diagnostics,counts,snapshotStarted,
    snapshotAgeAtRecoveryStartSeconds:(startTime-Date.parse(snapshotStarted))/1000,
    serviceRecoverySeconds:(recovered-startTime)/1000,queuedExportRecovered:true,rollbackAndForward:true};
  mkdirSync('.local',{recursive:true});
  writeFileSync('.local/release-evidence.json',JSON.stringify(evidence,null,2)+'\n');
  console.log(evidence);
}finally{
  try{target.close();}finally{source.close();}
}
