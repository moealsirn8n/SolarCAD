import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mailCode} from './identity.mjs';

const sample={workflow:'Project setup',title:'Practice roof',steps:'Choose sample',expected:'Project created',actual:'Sample missing'};

export async function checkPrivateReport(owner,other,account){
  const report=await owner('pilot',{action:'Report',severity:'High',...sample});
  assert.deepEqual((await other('pilot')).items,[]);
  await other('pilot/'+report.id,null,404);
  await other('pilot',{action:'Withdraw',...report,reason:'Cannot access'},404);
  await owner('pilot',{action:'Assign',...report,owner:account,severity:'High'},400);
  await owner('pilot',{action:'Withdraw',...report,reason:'Duplicate'});
}

export async function checkPilot(owner,viewer,account){
  const board=()=>owner('pilot');
  const decide=(checkpoint,decision='Recommend wider testing')=>({action:'Decide',decision,checkpoint,reason:'Test decision'});
  const initial=await board();
  assert.equal(initial.missing.length,6);
  await viewer('pilot',decide(initial.checkpoint,'Hold'),403);
  await owner('pilot',decide(initial.checkpoint),409);
  const hold=await owner('pilot',decide(initial.checkpoint,'Hold'));
  const report=await viewer('pilot',{action:'Report',severity:'Critical',...sample});
  await owner('pilot',decide(initial.checkpoint,'Hold'),409);
  const assignment={action:'Assign',...report,owner:account,severity:'Critical'};
  await viewer('pilot',assignment,403);
  const assigned=await owner('pilot',assignment);
  await owner('pilot',assignment,409);
  await viewer('pilot',{...assigned,action:'Retest',passed:true,retest:'Premature'},409);
  const fix=await viewer('pilot',{action:'Fix',...assigned,fix:'Initial fix'});
  const reopen=await viewer('pilot',{action:'Retest',...fix,passed:false,retest:'Still missing'});
  for(const workflow of initial.missing)
    await viewer('pilot',{action:'Pass',...sample,workflow,actual:'As expected'});
  const blocked=await board();
  assert.equal(blocked.blockers,1);
  assert.equal(blocked.missing.length,0);
  await owner('pilot',decide(blocked.checkpoint),409);
  const next=await viewer('pilot',{action:'Fix',...reopen,fix:'Second fix'});
  await viewer('pilot',{action:'Retest',...next,passed:true,retest:'Steps succeeded'});
  const history=await owner('pilot/'+report.id);
  assert.deepEqual(history.map(e=>e.data.state),['Verified','Retest','In progress','Retest','In progress','Reported']);
  const ready=await board();
  assert.equal(ready.blockers,0);
  await owner('pilot',decide(ready.checkpoint));
  assert.equal((await viewer('pilot/'+hold.id)).length,2);
  const pass=ready.items.find(i=>i.data.state==='Passed'&&i.data.workflow!==sample.workflow);
  await viewer('pilot',{action:'Withdraw',id:pass.id,version:pass.version,reason:'Incorrect evidence'});
  const changed=await board();
  assert.notEqual(changed.checkpoint,changed.decision.seq);
  assert.deepEqual(changed.missing,[pass.data.workflow]);
  console.log('Pilot isolation, role checks, concurrent edits, retests, withdrawal and decision criteria passed.');
}

export async function prepareInvitation(base,mail){
  let cookie='';
  async function api(path,body,status=body?201:200){
    const res=await fetch(base+'/'+path,{method:body?'POST':'GET',body:JSON.stringify(body),
      headers:{cookie,'Content-Type':'application/json',connection:'close'}});
    assert.equal(res.status,status,path);
    if(path==='auth/login')cookie=res.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
    return res.json();
  }
  const member=()=>({email:randomUUID()+'@example.test',password:randomUUID(),name:'Pilot',organization:'Practice',kind:'Individual'});
  const owner=member(),tester=member();
  assert.equal((await api('auth/enrollment')).inviteOnly,false);
  await api('auth/register',owner);
  await api('auth/verify',{code:await mailCode(mail,owner.email,'verify')});
  await api('auth/login',{email:owner.email,password:owner.password});
  const {roles}=await api('team');
  await api('team/invite',{email:tester.email,role:roles.find(r=>r.name==='Viewer').id});
  const invite=await mailCode(mail,tester.email,'invite');
  return async restrictedBase=>{
    base=restrictedBase;cookie='';
    assert.equal((await api('auth/enrollment')).inviteOnly,true);
    await api('auth/register',tester,403);
    await api('auth/register',{...member(),invite},403);
    await api('auth/register',{...tester,invite});
    await api('auth/verify',{code:await mailCode(mail,tester.email,'verify')});
    await api('auth/login',{email:tester.email,password:tester.password});
    await api('team/accept',{code:invite});
    await api('auth/register',{...tester,invite},403);
    const me=await api('auth/me');
    assert.equal(me.workspaces.find(w=>w.workspace===me.active).role,'Viewer');
    console.log('Invitation-only signup, email binding, verification, acceptance and replay checks passed.');
  };
}
