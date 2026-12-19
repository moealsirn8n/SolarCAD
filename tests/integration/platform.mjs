import {createHmac,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {mailCode} from './identity.mjs';

export async function platformTests(base,mail,db,secret){
  function client(){
    let jar=new Map();
    const cookies=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
    async function call(path,body,status,method=body?'POST':'GET',key){
      const r=await fetch(base+'/'+path,{method,headers:{'content-type':'application/json',
        ...key?{authorization:'Bearer '+key}:{cookie:cookies()}},body:body?JSON.stringify(body):undefined});
      if(r.status!==(status??(method==='POST'?201:200)))throw Error(path+' '+r.status+' '+await r.text());
      for(const cookie of r.headers.getSetCookie()){
        const [name,value]=cookie.split(';')[0].split('=');
        jar.set(name,value);
      }
      return r.json();
    }
    return {call,cookies};
  }
  async function register(){
    const c=client(),email=randomUUID()+'@example.test',password=randomUUID();
    await c.call('auth/register',{email,password,name:'Engineer',organization:'Studio',kind:'Company'});
    await c.call('auth/verify',{code:await mailCode(mail,email,'verify')});
    await c.call('auth/login',{email,password});
    return {...c,email,password,me:await c.call('auth/me')};
  }

  const a=await register(),b=await register();
  const update=data=>a.call('platform/manage',data);
  const admin=()=>a.call('platform');
  const billing=()=>b.call('subscriptions');
  const org=b.me.org;
  await a.call('platform',null,403);
  await b.call('platform/manage',{action:'flag',key:'reports',enabled:false},403);
  db("insert into platform_operators(account) values('"+a.me.id+"')");
  const before=await admin();
  for(const o of before.organizations){
    assert.ok(o.limits);
    for(const k of ['storage','designs','seats','projects','api'])assert.equal(typeof o.limits[k],'number');
  }
  const paid=before.plans.find(p=>p.terms.trial);
  assert.ok(paid);
  const terms={...paid.terms,name:'Meter '+randomUUID().slice(0,8),monthly:4500,annual:47500,trial:4,
    limits:{projects:1,designs:1,seats:1,storage:0,api:1},features:['api','catalog']};
  const {id}=await update({action:'plan',terms,version:0});
  const plan=(await admin()).plans.find(p=>p.plan===id);
  const path='drawings/'+randomUUID(),drawing={name:'Quota',panels:[],inverters:[],strings:[]};
  await b.call(path,{drawing,version:0},200,'PUT');
  // Operator capability is independent of drawing membership.
  await a.call(path,null,404);
  await a.call(path+'/engineering',null,404);
  await a.call(path+'/revisions/1',null,404);
  await a.call(path,{version:1,drawing},404,'PUT');
  assert.ok(!(await a.call('reviews')).items.some(i=>path==='drawings/'+i.id));
  const engineering=await b.call(path+'/engineering');
  const change=async(action,offer=plan.id,cycle='monthly')=>b.call('subscriptions/change',{action,cycle,offer,revision:(await billing()).state.revision});
  await change('trial');
  assert.equal((await billing()).state.status,'trialing');
  await b.call(path+'/exports',{format:'pdf',version:1},403,'PUT');
  await b.call('drawings/'+randomUUID(),{drawing,version:0},409,'PUT');
  await b.call(path,{drawing,version:1},200,'PUT');
  const roles=(await b.call('team')).roles;
  await b.call('team/invite',{email:a.email,role:roles.find(r=>r.name==='Viewer').id});
  await a.call('team/accept',{code:await mailCode(mail,a.email,'invite')},409);
  assert.equal((await billing()).usage.seats,1);
  const create=async n=>fetch(base+'/projects/'+randomUUID(),{method:'PUT',headers:{cookie:b.cookies(),'content-type':'application/json'},
    body:JSON.stringify({version:0,data:{name:'Slot '+n,reference:'P'+n,client:'',system:'Grid',brief:'',archived:false}})});
  const results=await Promise.all([create(1),create(2)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const project=(await results.find(r=>r.ok).json()).id;
  const site=randomUUID();
  await b.call('locations/'+site,{version:0,project,data:{name:'Roof',address:'',latitude:0,longitude:20,elevation:null,timezone:'',source:'Manual'}},200,'PUT');
  await b.call('files/'+randomUUID(),{name:'test.png',content:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',parent:{kind:'plan',site}},409,'PUT');
  const key=await b.call('team/key',{password:b.password,write:false,name:'Read'});
  await b.call('drawings',null,200,'GET',key.value);
  await b.call('drawings',null,429,'GET',key.value);
  await b.call('platform',null,403,'GET',key.value);
  assert.equal((await billing()).usage.api,1);
  await change('subscribe',plan.id,'annual');
  const active=await billing();
  assert.equal(active.invoices[0].total,47500);
  assert.equal((await a.call('subscriptions')).invoices.length,0);
  await update({action:'plan',id,version:1,terms:{...terms,annual:60000}});
  assert.equal((await billing()).state.terms.annual,47500);
  const webhook=async(data,expected=201)=>{
    const time=Math.floor(Date.now()/1000),body=JSON.stringify(data);
    const sig=createHmac('sha256',expected===403?'invalid':secret).update(time+'.'+body).digest('hex');
    const res=await fetch(base+'/billing/webhook',{method:'POST',headers:{'content-type':'application/json','x-solarcad-signature':'t='+time+',v1='+sig},body});
    const value=await res.json();
    assert.equal(res.status,expected,JSON.stringify(value));return value.outcome;
  };
  const receipt={id:randomUUID(),generation:active.state.generation,org,total:47500,sequence:4,type:'invoice.paid'};
  await webhook(receipt,403);
  assert.equal(await webhook(receipt),'applied');
  assert.equal(await webhook(receipt),'duplicate');
  assert.equal(await webhook({...receipt,id:randomUUID(),sequence:3,type:'invoice.payment_failed'}),'stale');
  assert.equal((await billing()).invoices.length,1);
  assert.equal((await billing()).state.status,'active');
  await change('cancel');
  assert.ok((await billing()).state.pending);
  await change('undo');
  await change('subscribe',paid.id);
  assert.equal((await billing()).state.offer,paid.id);
  await update({action:'flag',key:'reports',enabled:false});
  try{await b.call(path+'/exports',{format:'json',version:2},403,'PUT');}
  finally{await update({action:'flag',key:'reports',enabled:true});}
  const job=await b.call(path+'/exports',{format:'json',version:2},200,'PUT');
  assert.ok((await admin()).jobs.find(j=>j.id===job.id));
  for(let n=0;n<40;n++){
    if((await b.call(path+'/exports')).items.some(j=>j.id===job.id&&j.state==='ready'))break;
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  await update({action:'job',id:job.id,operation:'delete'});
  assert.ok(!(await admin()).jobs.some(j=>j.id===job.id));
  assert.equal((await change('subscribe',(await billing()).plans.find(p=>p.plan===id).id)).scheduled,true);
  db("update subscriptions set due=now()-interval '1 second' where org='"+org+"'");
  assert.equal((await billing()).state.terms.annual,60000);
  assert.deepEqual(await b.call(path+'/engineering'),{...engineering,version:2});
  const {id:note}=await update({action:'message',title:'Test',body:'Review',visible:true});
  assert.ok((await b.call('subscriptions/notices')).notices.some(n=>n.id===note));
  await update({action:'remove',id:note});
  const sample=(await b.call('catalog')).models[0];
  const datasheet={name:'reference.pdf',content:Buffer.from('%PDF-1.7\n'+' '.repeat(3300000)+'\n%%EOF').toString('base64')};
  const model=await update({action:'equipment',version:0,data:{...sample.data,model:'Operator model'},media:{datasheet}});
  assert.ok((await b.call('catalog')).models.some(m=>m.id===model.id&&m.global));
  const newOrg=await register();
  const lookup=async(c,id)=>(await c.call('catalog')).models.find(m=>m.id===id);
  assert.equal((await lookup(newOrg,model.id)).data.model,'Operator model');
  const media=(await lookup(newOrg,model.id)).media;
  const file=await fetch(base+'/catalog/media/'+media.datasheet.id,{headers:{cookie:newOrg.cookies()}});
  assert.equal(file.headers.get('content-type'),'application/pdf');
  assert.ok(Buffer.from(await file.arrayBuffer()).toString('base64')===datasheet.content);
  assert.ok(!JSON.stringify(await admin()).includes(datasheet.content.slice(0,128)));
  assert.ok((await admin()).catalog.some(m=>m.id===sample.id));
  assert.equal(typeof (await admin()).health.metrics.p95,'number');
  const availability='catalog/'+sample.id+'/availability';
  await newOrg.call(availability,{version:1,retired:true},200,'PUT');
  assert.equal((await lookup(newOrg,sample.id)).retired,true);
  assert.equal((await lookup(b,sample.id)).retired,false);
  await newOrg.call(availability,{version:1,retired:false},200,'PUT');
  await update({action:'retire',id:sample.id,retired:true,version:1});
  assert.ok((await lookup(newOrg,sample.id)).platformRetired);
  await newOrg.call(availability,{version:1,retired:false},409,'PUT');
  await update({action:'retire',id:sample.id,retired:false,version:1});
  assert.equal((await lookup(newOrg,sample.id)).retired,false);
  await update({action:'equipment',id:model.id,version:1,data:{...sample.data,model:'Revised shared panel'}});
  assert.equal((await lookup(newOrg,model.id)).version,2);
  assert.deepEqual((await lookup(newOrg,model.id)).media,media);
  await update({action:'retire',id:model.id,retired:true});
  assert.ok((await lookup(newOrg,model.id)).retired);
  const reference={name:'device.pdf',content:Buffer.from('%PDF-1.7\n%%EOF').toString('base64')};
  const picture={name:'device.png',content:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
  for(const kind of ['Combiner','Conductor','DC isolator','AC protection','Transformer','Battery','Optimizer','Mounting structure','Other']){
    const entry={version:0,data:{kind,model:kind,manufacturer:'Asset fixture',source:''},media:{thumbnail:picture,datasheet:reference}};
    const shared=await update({action:'equipment',...entry});
    const own=randomUUID();
    await newOrg.call('catalog/'+own,entry,200,'PUT');
    const visible=await lookup(newOrg,shared.id);
    assert.equal(visible.data.kind,kind);
    assert.equal(visible.media.thumbnail.name,picture.name);
    assert.equal(visible.media.datasheet.name,reference.name);
    assert.equal((await lookup(newOrg,own)).media.thumbnail.name,picture.name);
    assert.equal((await lookup(b,own)),undefined);
  }
  console.log('Default models, private visibility, shared lifecycle and new organization enrollment passed.');
  await update({action:'organization',id:org,suspended:true});
  await b.call('drawings',null,403);
  await update({action:'organization',id:org,suspended:false});
  await update({action:'account',id:b.me.id,disabled:true});
  await b.call('auth/me',null,401);
  await update({action:'account',id:b.me.id,disabled:false});
  assert.ok((await admin()).audit.some(l=>l.action==='operator.organization'&&l.org===org));
  await update({action:'availability',id,active:false});
  console.log('Operator isolation, plans, metering, parallel quota enforcement, signed event replay, lifecycle, unchanged calculations, catalog, notices and suspension passed.');
}
