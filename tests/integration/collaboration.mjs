import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {checkPrivateReport,checkPilot} from './pilot.mjs';
import {mailCode} from './identity.mjs';

export async function checkCollaboration(base,mail,db){
  function client(){
    const jar=new Map();
    async function api(path,body,status=body?201:200,method=body?'POST':'GET',lock){
      const response=await fetch(base+'/'+path,{method,body:body?JSON.stringify(body):undefined,
        headers:{'Content-Type':'application/json',cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...(lock?{'x-design-lock':lock}:{})}});
      const data=await response.json();
      assert.equal(response.status,status,path+' '+(body?.action??method)+' '+JSON.stringify(data.error));
      for(const c of response.headers.getSetCookie()){
        const [k,v]=c.split(';')[0].split('=');jar.set(k,v);
      }
      return data;
    }
    return api;
  }
  async function member(name){
    const call=client(),email=randomUUID()+'@example.test',password=randomUUID();
    await call('auth/register',{email,password,name,organization:'Review',kind:'Company'});
    await call('auth/verify',{code:await mailCode(mail,email,'verify')});
    await call('auth/login',{email,password});
    const {id}=await call('auth/me');
    return {call,email,id};
  }
  const {call:owner}=await member('A'),{call:other,id:account,email}=await member('B');
  const guest=client(),id=randomUUID(),design='drawings/'+id,path=design+'/revisions',lock=design+'/lock';
  const drawing={name:'A',panels:[],strings:[],inverters:[]};
  await owner(design,{version:0,drawing},200,'PUT');
  const estimate=design+'/estimates/'+randomUUID();
  const quote={revision:0,version:1,action:'save',offer:{name:'Test',prices:[],extras:[{item:'Install',quantity:1,price:200}],markup:0,tax:0,notes:'',retail:0,credit:0,maintenance:0}};
  assert.equal((await owner(estimate,quote,200,'PUT')).data.total,200);
  assert.deepEqual(await other(design+'/estimates'),[]);
  assert.deepEqual(await other(estimate),[]);
  await other(estimate,quote,404,'PUT');
  assert.equal((await other('reviews')).items.length,0);
  assert.equal((await owner('reviews?state=Draft')).items[0].id,id);
  await other(path,null,404);
  await other(path+'/1',null,404);
  await other(path,{version:1,action:'Duplicate',name:'copy'},404);
  await other(lock,{version:1,action:'acquire'},404,'PUT');
  const {roles}=await owner('team'),role=name=>roles.find(r=>r.name===name).id;
  await checkPrivateReport(owner,other,account);
  await owner('team/invite',{email,role:role('Viewer')});
  await other('team/accept',{code:await mailCode(mail,email,'invite')});
  await checkPilot(owner,other,account);
  await other(path,{version:1,action:'Comment',body:'Should be denied'},403);
  await other(estimate,{version:1,revision:1,action:'delete'},403,'PUT');
  console.log('Commercial estimates are isolated across organizations and viewer edits are rejected.');
  await owner('team/role',{name:'Roster manager',write:false,manage:true,review:false});
  const roster=(await owner('team')).roles.find(r=>r.name==='Roster manager');
  await owner('team/member',{account,role:roster.id});
  const pending=randomUUID()+'@example.test';
  for(const name of ['Manager','Designer','Reviewer'])
    await other('team/invite',{email:pending,role:role(name)},403);
  await owner('team/invite',{email:pending,role:role('Reviewer')});
  await other('team/invite',{email:pending,role:null},403);
  await other('team/invite',{email:pending,role:role('Viewer')},403);
  await owner('team/invite',{email:pending,role:null});
  await other('team/invite',{email:pending,role:role('Viewer')});
  await other('team/invite',{email:pending,role:null});
  await owner('team/member',{account,role:role('Viewer')});
  await owner('team/role',{name:'Design verifier',write:false,manage:false,review:true});
  const verifier=(await owner('team')).roles.find(r=>r.name==='Design verifier');
  assert.equal(verifier.can_review,true);
  await owner('team/member',{account,role:verifier.id,expectedRole:role('Viewer')});
  await owner('team/member',{account,role:role('Designer'),expectedRole:role('Viewer')},409);
  await other('team/role',{name:'Unapproved',write:true,manage:true,review:true},403);
  await other('team/member',{account,role:role('Designer')},403);
  await other(design,{version:1,drawing},403,'PUT');
  await other(path,{version:1,action:'Restore',expected:1},403);
  await owner(path,{version:1,action:'Publish',days:2},409);
  await owner(path,{version:1,action:'In review'});
  const queue=await other('reviews?state=In%20review');
  assert.equal(queue.items[0].state,'In review');
  const round=(await other(path)).revisions[0].decisionId;
  assert.ok(round);
  await other(path,{version:1,action:'Changes requested',note:'Show the inverter',expectedEvent:round});
  await owner(path,{version:1,action:'In review'});
  await other(path,{version:1,action:'Approved',expectedEvent:round},409);
  await owner('team/member',{account,role:role('Reviewer'),expectedRole:verifier.id});
  await other(path,{version:1,action:'Comment',body:'Check coordinates'});
  assert.equal((await owner('reviews?open=1')).items[0].unresolved,1);
  const comment=(await owner(path+'/1')).comments[0];
  assert.equal(comment.author,'B');
  await owner(path,{version:1,action:'Edit',body:'No',id:comment.id},403);
  await other(path,{version:1,action:'Approved'},409);
  await other(path,{version:1,action:'Resolve',id:comment.id});
  await other(path,{version:1,action:'Approved'});
  await other(path,{version:1,action:'Approved'},409);
  const {key}=await owner(path,{version:1,action:'Publish',days:1});
  const exposed=await guest('presentations/open',{key});
  assert.equal(exposed.name,'A');
  assert.deepEqual(Object.keys(exposed).sort(),['ac','dc','exclusions','inverters','label','modules','name','north','outline','panels','saved','strings','version'].sort());
  const activeLink=(await owner(path)).links[0];
  await other(path,{version:1,action:'Revoke',id:activeLink.id},403);
  const org=(await owner('auth/me')).org;
  db("update subscriptions set suspended=true where org='"+org+"'");
  await guest('presentations/open',{key},404);
  db("update subscriptions set suspended=false where org='"+org+"'");
  assert.equal((await guest('presentations/open',{key})).version,1);
  await owner(path,{version:1,action:'Revoke',id:activeLink.id});
  await guest('presentations/open',{key},404);
  const next=await owner(path,{version:1,action:'Publish',days:1});
  db("update design_shares set expires=now()-interval '1 second' where drawing_id='"+id+"'");
  await guest('presentations/open',{key:next.key},404);
  await owner('team/member',{account,role:role('Designer')});
  const first=await owner(lock,{version:1,action:'acquire'},200,'PUT');
  const locked=await other('reviews?locked=1');
  assert.equal(locked.items[0].editor,'A');
  assert.ok(!JSON.stringify(locked).includes(first.key));
  await other(lock,{version:1,action:'acquire'},409,'PUT');
  await other(design,{version:1,drawing},409,'PUT',first.key);
  await other(design+'/manage',{action:'archive',version:1},409,'PUT');
  db("update design_leases set expires=now()-interval '1 second' where drawing_id='"+id+"'");
  await owner(design,{version:1,drawing},409,'PUT',first.key);
  const second=await other(lock,{version:1,action:'acquire'},200,'PUT');
  await owner(lock,{version:1,action:'release'},409,'PUT',first.key);
  await owner(design,{version:1,drawing},409,'PUT',first.key);
  await other(lock,{version:1,action:'renew'},200,'PUT',second.key);
  await other(design,{version:1,drawing:{...drawing,name:'B'}},200,'PUT',second.key);
  assert.equal((await owner(design)).drawing.name,'B');
  assert.equal((await owner(path+'/1')).drawing.name,'A');
  assert.equal((await other(path)).revisions[1].status,'Approved');
  await other(path,{version:2,action:'In review'});
  await other(path,{version:2,action:'Approved'},403);
  await other(lock,{version:2,action:'release'},200,'PUT',second.key);
  await owner(path,{version:1,expected:1,action:'Restore'},409);
  const restored=await owner(path,{version:1,expected:2,action:'Restore'});
  assert.equal(restored.version,3);
  assert.equal(restored.drawing.name,'A');
  assert.equal((await owner(path)).revisions[0].status,'Draft');
  console.log('Review roles, comments, published view expiry, fenced handoff and immutable restoration passed.');
}
