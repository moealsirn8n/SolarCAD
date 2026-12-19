import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {TOTP,Secret} from 'otpauth';

export async function mailCode(mail,email,purpose,previous=[]){
  for(let n=0;n<30;n++){
    const list=await (await fetch(mail+'/api/v1/messages?limit=100')).json();
    for(const header of list.messages.filter(m=>m.To.some(t=>t.Address===email))){
      const msg=await (await fetch(mail+'/api/v1/message/'+header.ID)).json();
      const code=msg.Text.match(new RegExp('#'+purpose+'=([a-f0-9]{64})'));
      if(code&&!previous.includes(code[1]))return code[1];
    }
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw Error('Missing local test message');
}
export async function identityTests(base,mail){
  function client(){
    let jar=new Map();
    const cookies=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
    async function call(path,body,status,method=body?'POST':'GET',key){
      const r=await fetch(base+'/'+path,{method,headers:{'content-type':'application/json',
        ...key?{authorization:'Bearer '+key}:{cookie:cookies()}},body:body?JSON.stringify(body):undefined});
      assert.equal(r.status,status??(method==='POST'?201:200),path);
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
  const a=await register(),b=await register(),initial=a.me.workspaces[0];
  const path='drawings/'+randomUUID();
  const doc={version:0,revision:true,drawing:{name:'Private',panels:[],strings:[],inverters:[]}};
  await client().call('drawings',null,401);
  await a.call(path,doc,200,'PUT');
  await b.call(path,null,404);
  await b.call(path+'/sheets/1',null,404);
  await b.call('team/switch',initial,403);
  const project=randomUUID(),site=randomUUID(),model=randomUUID();
  const entry={version:0,data:{name:'Project',reference:'pv',client:'',system:'Grid',brief:'',archived:false}};
  await a.call('projects/'+project,entry,200,'PUT');
  const siteBody={version:0,project,data:{name:'Roof',address:'',latitude:0,longitude:20,elevation:null,timezone:'',source:'Manual'}};
  await a.call('locations/'+site,siteBody,200,'PUT');
  await a.call('locations/'+randomUUID(),{...siteBody,data:{...siteBody.data,latitude:91}},400,'PUT');
  await b.call('locations/'+site,null,404);
  await b.call('projects/'+project+'/activity',null,404);
  const clientId=randomUUID();
  const contact={name:'Fixture client',phone:'',contact:'',email:'',address:''};
  await a.call('clients/'+clientId,{version:0,data:contact},200,'PUT');
  assert.equal((await b.call('projects')).clients.length,0);
  await b.call('projects/'+randomUUID(),{version:0,data:{...entry.data,clientId}},404,'PUT');
  await a.call('projects/'+randomUUID(),{...entry,newClient:contact},409,'PUT');
  assert.equal((await a.call('projects')).clients.length,1);
  const unused=randomUUID();
  await a.call('locations/'+unused,siteBody,200,'PUT');
  await a.call('locations/'+unused+'/remove',{version:1},200,'PUT');
  await a.call('locations/'+unused,null,404);
  await b.call('drawings/'+randomUUID(),{...doc,drawing:{...doc.drawing,site}},404,'PUT');
  const global=(await a.call('catalog')).models[0];
  const privateModule={version:0,data:{...global.data,model:'Private'}};
  const content='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const thumbnail={name:'device.png',content};
  const badMedia={thumbnail,datasheet:{name:'not-a-sheet.pdf',content}};
  await a.call('catalog/'+model,{...privateModule,media:badMedia},400,'PUT');
  assert.ok(!(await a.call('catalog')).models.some(m=>m.id===model));
  await a.call('catalog/'+model,{...privateModule,media:{thumbnail}},200,'PUT');
  assert.ok((await b.call('catalog')).models.every(m=>m.global));
  const media=await a.call('catalog/'+model+'/revisions/1/media');
  const fileUrl=base+'/catalog/media/'+media.thumbnail.id;
  assert.equal((await fetch(fileUrl)).status,401);
  assert.equal((await fetch(fileUrl,{headers:{cookie:b.cookies()}})).status,404);
  await b.call('catalog/'+model+'/revisions/1/media',null,404);
  const image=await fetch(fileUrl,{headers:{cookie:a.cookies()}});
  assert.equal(image.headers.get('content-type'),'image/png');
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'),content);
  assert.deepEqual(await a.call('catalog/'+model+'/usage'),[]);
  await a.call('catalog/'+model,{...privateModule,version:1,media:{thumbnail:null}},200,'PUT');
  assert.deepEqual(await a.call('catalog/'+model+'/revisions/2/media'),{});
  assert.deepEqual(await a.call('catalog/'+model+'/revisions/1/media'),media);
  const uploads=[];
  for(const parent of [{kind:'plan',site},{kind:'sheet',model,revision:1}]){
    const file='files/'+randomUUID();
    await a.call(file,{name:'test.pdf',content,parent},400,'PUT');
    await a.call(file,{name:'site/plan.png',content,parent},400,'PUT');
    const large=Buffer.from(content,'base64');large.writeUInt32BE(17000,16);
    await a.call(file,{name:'wide.png',content:large.toString('base64'),parent},400,'PUT');
    await a.call(file,{name:'fault.png',content,parent},500,'PUT');
    await a.call(file+'/link',null,404);
    const meta=await a.call(file,{name:'test.png',content,parent},200,'PUT');
    const {url}=await a.call(file+'/link');
    const link=new URL(url,base);
    uploads.push({file,link,parent});
    const bytes=await fetch(link,{headers:{cookie:a.cookies()}});
    assert.equal(bytes.status,200);
    const data=Buffer.from(await bytes.arrayBuffer());
    assert.equal(data.toString('base64'),content);
    assert.equal((await import('node:crypto')).createHash('sha256').update(data).digest('hex'),meta.sha);
    assert.equal((await fetch(link,{headers:{cookie:b.cookies()}})).status,403);
    await b.call(file+'/link',null,404);
  }
  await a.call('locations/'+site+'/remove',{version:1},409,'PUT');
  console.log('Project isolation, site validation, private equipment and signed file checks passed.');
  await a.call('team/workspace',{name:'Studio 2'});
  await a.call('locations/'+site,null,404);
  for(const {file,link,parent} of uploads){
    // Plans belong to one workspace. Equipment sheets are organization-wide.
    await a.call(file+'/link',null,parent.kind==='sheet'?200:404);
    assert.equal((await fetch(link,{headers:{cookie:a.cookies()}})).status,403);
  }
  assert.ok((await a.call('catalog')).models.some(m=>m.id===model));
  const second=(await a.call('auth/me')).workspaces.find(w=>w.workspace!==initial.workspace);
  await a.call(path,null,404);
  await a.call('team/switch',initial);
  const roles=(await a.call('team')).roles;
  await a.call('team/invite',{email:b.email,role:roles.find(r=>r.name==='Viewer').id});
  const code=await mailCode(mail,b.email,'invite');
  await b.call('team/accept',{code});
  await b.call('team/accept',{code},403);
  await b.call('team/switch',second,403);
  await b.call(path+'/sheets/1');
  for(const {file,link,parent} of uploads){
    const own=await b.call(file+'/link');
    assert.equal((await fetch(new URL(own.url,base),{headers:{cookie:b.cookies()}})).status,200);
    assert.equal((await fetch(link,{headers:{cookie:b.cookies()}})).status,403);
    await b.call(file+'/manage',{action:'delete'},403,'PUT');
    await b.call('files/'+randomUUID(),{name:'viewer.png',content,parent},403,'PUT');
  }
  await b.call('projects/'+randomUUID(),entry,403,'PUT');
  await b.call(path,{...doc,version:1},403,'PUT');
  await a.call('team/member',{account:b.me.id,role:roles.find(r=>r.name==='Designer').id});
  await b.call(path,{...doc,version:1},200,'PUT');
  await b.call('team/workspace',{name:'Other'},403);
  const key=await b.call('team/key',{password:b.password,write:false,name:'Read'});
  await b.call(path,null,200,'GET',key.value);
  await b.call(path,{...doc,version:2},403,'PUT',key.value);
  const before=a.cookies();
  await a.call('auth/refresh',{});
  assert.ok(before!==a.cookies());
  const {seed}=await a.call('auth/mfa',{action:'begin',password:a.password});
  const otp=new TOTP({secret:Secret.fromBase32(seed)});
  const {recovery}=await a.call('auth/mfa',{action:'enable',password:a.password,code:otp.generate()});
  const device=client();
  await device.call('auth/login',{email:a.email,password:a.password},401);
  await device.call('auth/login',{email:a.email,password:a.password,code:otp.generate()});
  const other=(await a.call('auth/devices')).find(d=>!d.current);
  await a.call('auth/revoke',{id:other.id});
  await device.call('auth/me',null,401);
  await a.call('auth/login',{email:a.email,password:a.password,code:recovery});
  assert.equal((await a.call('auth/me')).mfa,false);
  const results=await Promise.allSettled([1,2].map(()=>a.call('team/transfer',{account:b.me.id,password:a.password})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.ok(results.some(r=>r.status==='rejected'&&r.reason.actual===403));
  assert.equal((await b.call('auth/me')).workspaces.find(w=>w.org===initial.org&&w.workspace===initial.workspace).owner,true);
  await a.call('team/workspace',{name:'No longer owner'},403);
  await b.call('auth/request-link',{purpose:'reset',email:b.email});
  const reset=await mailCode(mail,b.email,'reset');
  await b.call('auth/reset',{code:reset,password:randomUUID()});
  await b.call('auth/me',null,401);
  console.log('Verified accounts, scoped grants, device lifecycle, MFA recovery, ownership and reset passed.');
  return (await register()).cookies();
}
