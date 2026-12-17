import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {mailCode} from './identity.mjs';

// Only the foundation runner passes its isolated Compose project and database here.
export async function recoveryTests(base,mail,db,compose){
  function client(){
    const email=randomUUID()+'@example.test',password=randomUUID(),jar=new Map();
    const call=async(path,body,status=body?201:200)=>{
      const r=await fetch(base+'/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',connection:'close',
        cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')},body:JSON.stringify(body)});
      assert.equal(r.status,status,path);
      for(const c of r.headers.getSetCookie()){
        const [k,v]=c.split(';')[0].split('=');jar.set(k,v);
      }
      return r.json();
    };
    return {email,password,call,register:()=>call('auth/register',{email,password,name:'Recovery',organization:'Mail test',kind:'Company'}),
      login:()=>call('auth/login',{email,password}),request:purpose=>call('auth/request-link',{email,purpose})};
  }
  const a=client(),b=client(),absent=client();
  await a.register();
  await a.call('auth/verify',{code:await mailCode(mail,a.email,'verify')});
  await a.login();
  const role=(await a.call('team')).roles.find(r=>r.name==='Viewer').id;
  const invite=()=>a.call('team/invite',{email:b.email,role});
  const key=(await a.call('team/key',{password:a.password,write:true,name:'Before reset'})).value;
  const tickets="account_tickets WHERE account IN (SELECT id FROM accounts WHERE email IN ('"+a.email+"','"+b.email+"'))";
  const invites="workspace_invites WHERE email='"+b.email+"'";
  const change=(where,set)=>db('UPDATE '+where.replace(' WHERE ',' SET '+set+' WHERE '));
  const count=condition=>Number(db('SELECT (SELECT count(*) FROM '+tickets+' AND '+condition+') + (SELECT count(*) FROM '+invites+' AND '+condition+')'));
  const waitFor=async(predicate,message)=>{
    for(let i=0;i<60;i++){
      if(predicate())return;
      await pause(400);
    }
    throw Error(message);
  };
  // Only the disposable Mailpit instance goes offline. No outgoing provider is used.
  compose(['stop','mail']);
  try{
    await b.register();
    await invite();
    assert.deepEqual(await a.request('reset'),await absent.request('reset'));
    // Park each failed job during backoff. DNS timeouts can otherwise let the
    // first job enter its next 60-second lease while another is still sending.
    await waitFor(()=>{
      for(const where of [tickets,invites])
        change(where+" AND mail_attempts>0 AND mail_accepted IS NULL AND mail_seed IS NOT NULL AND mail_due<now()+interval '40 seconds'",
          "mail_due=now()+interval '10 minutes'");
      return count("mail_attempts>0 AND mail_accepted IS NULL AND mail_due>now()+interval '5 minutes'")===3;
    },'Expected three recoverable delivery failures');
  }finally{compose(['start','mail']);}
  mail='http://'+compose(['port','mail','8025']);
  // If an in-flight retry completed while Mailpit started, leave its receipt intact.
  for(const where of [tickets,invites])change(where+' AND mail_accepted IS NULL AND mail_seed IS NOT NULL','mail_due=now()');
  await waitFor(()=>count('mail_attempts>=2 AND mail_accepted IS NOT NULL AND mail_seed IS NULL AND mail_due IS NULL')===3,
    'Mail delivery did not recover');
  const verify=[],reset=[],join=[];
  async function next(email,purpose,prior){
    const value=await mailCode(mail,email,purpose,prior);prior.push(value);return value;
  }
  const expired="expires=now()-interval '1 second'";
  await next(b.email,'verify',verify);await next(a.email,'reset',reset);await next(b.email,'invite',join);
  for(const where of [tickets,invites])change(where,expired);
  const verifyCode=(code,status)=>b.call('auth/verify',{code},status);
  const pass=randomUUID();
  const resetCode=(code,status)=>a.call('auth/reset',{code,password:pass},status);
  await verifyCode(verify[0],400);await resetCode(reset[0],400);
  await b.request('verify');await next(b.email,'verify',verify);
  await b.request('verify');await next(b.email,'verify',verify);
  await verifyCode(verify[1],400);await verifyCode(verify[2],201);await verifyCode(verify[2],400);
  await b.login();
  const accept=(code,status)=>b.call('team/accept',{code},status);
  await accept(join[0],403);
  await invite();await next(b.email,'invite',join);
  const {expires}= (await a.call('team')).invites.find(i=>i.email===b.email);
  const resend={email:b.email,role,expectedExpiry:expires};
  await a.call('team/invite',resend);
  await next(b.email,'invite',join);
  await a.call('team/invite',resend,409);
  await a.call('team/accept',{code:join[2]},403);
  await accept(join[1],403);await accept(join[2],201);await accept(join[2],403);
  await a.request('reset');await next(a.email,'reset',reset);
  await a.request('reset');await next(a.email,'reset',reset);
  await resetCode(reset[1],400);await resetCode(reset[2],201);await resetCode(reset[2],400);
  await a.call('auth/me',undefined,401);
  assert.equal((await fetch(base+'/drawings',{headers:{authorization:'Bearer '+key}})).status,401);
  await a.call('auth/login',{email:a.email,password:pass});
  assert.equal(count('true'),0);
  console.log('SMTP outage, automatic retries, expiry, address binding, replacement, single use and reset revocation passed.');
  return mail;
}
