import {randomUUID as uuid,createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mailCode} from '../../tests/integration/identity.mjs';

const {example}=createRequire(import.meta.url)('../../apps/api/dist/drawings/yield.js');
const pixel='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function client(target){
  const base=target.url('api',3000)+'/api/v1/';
  const jar=new Map();
  const headers=()=>({cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),connection:'close'});
  async function api(path,body,method=body?'PUT':'GET'){
    const response=await fetch(base+path,{method,body:JSON.stringify(body),
      headers:{...headers(),'Content-Type':'application/json'}});
    for(const c of response.headers.getSetCookie()){
      const [k,v]=c.split(';')[0].split('=');jar.set(k,v);
    }
    const data=await response.json();
    assert.ok(response.ok,path+' '+response.status+' '+JSON.stringify(data.error));
    return data;
  }
  async function download(path){
    const url=new URL(path,base);
    assert.equal(url.origin,new URL(base).origin);
    const result=await fetch(url,{headers:headers(),redirect:'error'});
    assert.equal(result.status,200);
    return Buffer.from(await result.arrayBuffer());
  }
  return {api,download};
}

export async function populate(target){
  const {api}=client(target);
  const login={email:uuid()+'@example.test',password:uuid()};
  await api('auth/register',{...login,name:'Release test',organization:'Recovery drill',kind:'Company'},'POST');
  const code=await mailCode(target.url('mail',8025),login.email,'verify');
  await api('auth/verify',{code},'POST');
  await api('auth/login',login,'POST');
  const project=uuid(),site=uuid(),path='drawings/'+uuid(),study=uuid();
  await api('projects/'+project,{version:0,data:{name:'Recovery',reference:'QA',client:'',system:'Grid',brief:'',archived:false}});
  await api('locations/'+site,{version:0,project,data:{name:'Roof',address:'',latitude:25.2,longitude:55.27,elevation:null,timezone:'Asia/Dubai',source:'Manual'}});
  const file=await api('files/'+uuid(),{name:'survey.png',content:pixel,parent:{kind:'plan',site}});
  const {models}=await api('catalog');
  const module=models.find(m=>m.data.kind==='module'),inverter=models.find(m=>m.data.kind==='inverter');
  const pin=m=>({id:m.id,version:m.version,label:m.data.manufacturer+' '+m.data.model});
  const privateId=uuid();
  await api('catalog/'+privateId,{version:0,data:{...module.data,model:'Drill'},
    media:{thumbnail:{name:'panel.png',content:pixel}}});
  const privatePanel=(await api('catalog')).models.find(m=>m.id===privateId);
  const footprint={widthMm:module.data.widthMm,heightMm:module.data.heightMm};
  const panels=Array.from({length:12},(_,i)=>({id:uuid(),x:60+i%6*110,y:i<6?60:270,landscape:false,footprint}));
  const inv={id:uuid(),x:820,y:310};
  const drawing={name:'Approved roof',site,panels,footprint,inverters:[inv],
    strings:[{id:uuid(),name:'String 1',panels:[...panels.slice(0,6),...panels.slice(6).reverse()].map(p=>p.id),inverter:inv.id,mppt:1}],
    equipment:{module:pin(privatePanel),inverter:pin(inverter),trackers:inverter.data.trackers},
    ratings:{...module.data,...inverter.data}};
  await api(path,{version:0,revision:true,drawing});
  const saved=(await api(path)).drawing;
  for(const action of ['In review','Approved'])await api(path+'/revisions',{version:1,action},'POST');
  const run=await api(path+'/analysis/'+study,{name:'Restored yield',version:1,inputs:example(10)});
  assert.ok(run.result.ac>0);
  await api(path+'/exports',{version:1,format:'json',sheets:['physical'],study});
  await api(path,{version:1,drawing:{...saved,name:'Active draft'}});
  assert.equal((await api(path+'/exports')).items[0].state,'queued');
  return {login,path,saved,study,run,file,project,privateId};
}

export async function reopen(target,{login,path,saved,study,run,file,project,privateId}){
  const {api,download}=client(target);
  const web=target.url('web',80);
  assert.equal((await fetch(web+'/api/v1/health/live')).status,200);
  await api('auth/login',login,'POST');
  assert.ok((await api('projects')).projects.some(p=>p.id===project));
  const latest=await api(path);
  assert.equal(latest.version,2);
  assert.deepEqual(latest.drawing,{...saved,name:'Active draft'});
  const restored=await api(path+'/analysis/'+study);
  assert.deepEqual(restored.result,run.result);
  assert.deepEqual(restored.snapshot,saved);
  const media=await api('catalog/'+privateId+'/revisions/1/media');
  const thumbnail=await download('/api/v1/catalog/media/'+media.thumbnail.id);
  assert.equal(thumbnail.toString('base64'),pixel);
  let job;
  for(let attempt=0;attempt<60;attempt++){
    const {items}=await api(path+'/exports');
    assert.equal(items.length,1);
    job=items[0];
    if(!['queued','running'].includes(job.state))break;
    await wait(500);
  }
  assert.equal(job.state,'ready');
  assert.equal(job.version,1);
  assert.equal(job.manifest.status,'Approved');
  assert.ok(job.manifest.studyHash);
  const {url}=await api(path+'/exports/'+job.id+'/link',{},'POST');
  const data=await download(url);
  assert.equal(createHash('sha256').update(data).digest('hex'),job.sha);
  const archive=JSON.parse(data);
  assert.equal(archive.checksum,job.manifest.archiveHash);
  assert.deepEqual(archive.drawing,saved);
  assert.equal(archive.attachments[0].sha,file.sha);
  return job.sha;
}
