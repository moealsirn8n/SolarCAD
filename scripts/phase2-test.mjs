import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

const project='solarcad-foundation-'+randomUUID().slice(0,10);
const images=process.env.SOLARCAD_TEST_IMAGES;
const browser=process.argv.includes('--browser');
const benchmark=process.argv.includes('--benchmark');
const backup=process.argv.slice(2).find(arg=>arg!=='--browser'&&arg!=='--benchmark');
const secret=()=>randomBytes(32).toString('hex');
const env={...process.env,SOLARCAD_INVITE_ONLY:'0',PLATFORM_PASSWORD:secret(),BILLING_WEBHOOK_SECRET:secret(),EXPORT_PASSWORD:secret(),POSTGRES_PASSWORD:secret(),RUNTIME_PASSWORD:secret(),READINESS_TOKEN:secret(),IDENTITY_PASSWORD:secret(),AUTH_SECRET:secret(),MAIL_PORT:'0',WEB_PORT:'0',API_PORT:'0'};
if(images)Object.assign(env,{SOLARCAD_IMAGES:images,SOLARCAD_TAG:'latest'});
const files=['-f','compose.yaml',...(images?['-f','compose.release.yaml']:[])];
function compose(args,input){
  const run=spawnSync('docker',['compose','-p',project,...files,...args],{env,input,encoding:'utf8',maxBuffer:8000000});
  if(run.status!==0)throw Error((run.stderr+run.stdout).slice(-1800));
  return run.stdout.trim();
}
const db=sql=>compose(['exec','-T','postgres','psql','-U','solarcad','-d','solarcad','-At','-v','ON_ERROR_STOP=1'],sql);
const checksum=()=>db("select count(*),md5(string_agg(md5(drawing::text||version::text||id::text),'' order by id)) from local_designer_drawings; select count(*),md5(string_agg(md5(snapshot::text||version::text||drawing_id::text),'' order by drawing_id,version)) from local_sld_revisions;");
// Synchronous Compose and browser runs can outlast the API keep-alive timeout.
const request=(url,options={})=>fetch(url,{...options,headers:{...options.headers,connection:'close'}});
const probe=()=>request(base+'/health/ready',{headers:{'x-readiness-token':env.READINESS_TOKEN}});
let base;
try{
  if(!images)compose(['build','api','migrate','exporter']);
  compose(['up','-d','--wait','postgres','mail','redis']);
  let original;
  if(backup){
    compose(['cp',resolve(backup),'postgres:/tmp/source.dump']);
    db("CREATE ROLE sc_migrator NOLOGIN; CREATE ROLE sc_runtime LOGIN; CREATE ROLE sc_identity LOGIN; CREATE ROLE sc_exporter LOGIN; CREATE ROLE sc_platform LOGIN;");
    compose(['exec','-T','postgres','pg_restore','--exit-on-error','-U','solarcad','-d','solarcad','/tmp/source.dump']);
    original=checksum();
  }
  compose(['run','--rm','--no-deps','migrate']);
  compose(['run','--rm','--no-deps','migrate']);
  const journal=JSON.parse(readFileSync('apps/api/drizzle/meta/_journal.json','utf8')).entries;
  assert.equal(db('select count(*) from drizzle.__drizzle_migrations;'),String(journal.length));
  if(original)assert.equal(checksum(),original);
  console.log('Migration replay and ledger passed.',original?'Preserved '+original:'Empty database.');
  db(`insert into organizations(id,name) values('00000000-0000-4000-8000-000000000004','Test B');
      insert into workspaces(org_id,workspace_id,name) values
      ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','Test A2'),
      ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005','Test B1');`);
  db(`insert into accounts(id,name,email,password,verified) values
    ('00000000-0000-4000-8000-000000000006','Fixture','fixture@local.invalid','disabled',true),
    ('00000000-0000-4000-8000-000000000007','Other','other@local.invalid','disabled',true);
    insert into organization_profiles(org_id,account,kind) values
    ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000006','Company'),
    ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000007','Company');`);
  compose(['up','-d','--wait','--no-deps','api']);
  base='http://'+compose(['port','api','3000'])+'/api/v1';
  console.log(compose(['exec','-T','api','node'],readFileSync('tests/phase2-runtime.cjs')));
  console.log(compose(['exec','-T','api','node'],readFileSync('tests/phase13-runtime.cjs')));
  assert.equal((await probe()).status,200);
  assert.equal((await request(base+'/health/ready')).status,403);
  assert.equal((await request(base+'/health/release')).status,403);
  const release=await (await request(base+'/health/release',{headers:{'x-readiness-token':env.READINESS_TOKEN}})).json();
  assert.ok(release.data.compatible);
  assert.equal(release.data.schema,journal.at(-1).tag);
  // Inject drift only on a disposable stack. An altered ledger must fail both readiness and migration.
  const last=journal.at(-1).when;
  const originalHash=db('SELECT hash FROM drizzle.__drizzle_migrations WHERE created_at='+last);
  assert.match(originalHash,/^[a-f0-9]{64}$/);
  db("UPDATE drizzle.__drizzle_migrations SET hash='drift' WHERE created_at="+last);
  try{
    assert.equal((await probe()).status,503);
    assert.throws(()=>compose(['run','--rm','--no-deps','migrate']),/Migration history differs/);
  }finally{
    db("UPDATE drizzle.__drizzle_migrations SET hash='"+originalHash+"' WHERE created_at="+last);
  }
  assert.equal((await probe()).status,200);
  console.log('Schema checksum drift blocked migration and readiness. Matched ledger recovered.');
  const doc=await (await request(base+'/openapi.json')).json();
  assert.ok(doc.paths['/api/v1/drawings']);
  const id=randomUUID(),key=base+'/drawings/'+id;
  let mail='http://'+compose(['port','mail','8025']);
  const {identityTests}=await import('../tests/integration/identity.mjs');
  // Force a storage failure only in the disposable acceptance database.
  db("alter table project_files add constraint simulate_full_store check (name <> 'fault.png');");
  compose(['up','-d','--wait','--no-deps','exporter']);
  const cookie=await identityTests(base,mail);
  assert.equal(db("select count(*) from project_files where name='fault.png';"),'0');
  db("alter table project_files drop constraint simulate_full_store;");
  assert.equal(db("select count(*) from identity_events where action='owner.transferred';"),'1');
  await (await import('../tests/integration/collaboration.mjs')).checkCollaboration(base,mail,db);
  const save=body=>request(key,{method:'PUT',headers:{cookie,'content-type':'application/json','x-request-id':'phase2-test'},body:JSON.stringify(body)});
  const invalid=await save({version:-1,drawing:{}});
  assert.equal(invalid.status,400);
  const {error}=await invalid.json();
  assert.equal(error.requestId,'phase2-test');
  assert.equal(error.fields[0].path,'version');
  const payload={version:0,revision:true,drawing:{name:'Integration',strings:[],panels:[],inverters:[]}};
  assert.equal((await save(payload)).status,200);
  assert.equal((await save(payload)).status,409);
  assert.equal(db(`select count(*) from audit_events where drawing_id='${id}' and request_id='phase2-test';
    select count(*) from outbox where drawing_id='${id}';select count(*) from local_sld_revisions where drawing_id='${id}';`),'1\n1\n1');
  assert.equal((await request(base+'/drawings?limit=101',{headers:{cookie}})).status,400);
  assert.equal((await request(base+'/drawings?limit=1',{headers:{cookie}})).status,200);
  const another=await request(base+'/drawings/'+randomUUID(),{method:'PUT',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(payload)});
  assert.equal(another.status,200);
  const first=await (await request(base+'/drawings?limit=1&search=Integration',{headers:{cookie}})).json();
  assert.ok(first.next);
  const second=await (await request(base+'/drawings?limit=1&search=Integration&after='+first.next,{headers:{cookie}})).json();
  assert.equal(second.data[0].id,id);
  assert.notEqual(first.data[0].id,id);
  console.log('OpenAPI, DTO, request ID, version conflict and transactional events passed.');
  await (await import('../tests/integration/exports.mjs')).checkExports(base,cookie,compose);
  await (await import('../tests/integration/platform.mjs')).platformTests(base,mail,db,env.BILLING_WEBHOOK_SECRET);
  mail=await (await import('../tests/integration/recovery.mjs')).recoveryTests(base,mail,db,compose);
  const enroll=await (await import('../tests/integration/pilot.mjs')).prepareInvitation(base,mail);
  if(browser||benchmark){
    compose(['up','-d','--no-deps',images?'--no-build':'--build','--wait','web']);
    const url='http://'+compose(['port','web','80']);
    if(benchmark)await (await import('../tests/performance/scale.mjs')).scale(url,mail);
    if(browser){
      const result=spawnSync(process.execPath,['node_modules/@playwright/test/cli.js','test','--timeout=30000','--workers=3','--output=test-results/'+project],
        {env:{...process.env,SOLARCAD_WEB_URL:url,SOLARCAD_MAIL_URL:mail,TEST_STACK:project},stdio:'inherit'});
      assert.equal(result.status,0);
    }
  }
  env.SOLARCAD_INVITE_ONLY='1';
  compose(['up','-d','--no-deps','--no-build','--wait','--force-recreate','api']);
  base='http://'+compose(['port','api','3000'])+'/api/v1';
  await enroll(base);
  compose(['stop','postgres']);
  // Flush close events from pooled HTTP clients blocked by synchronous Compose calls.
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal((await request(base+'/health/live')).status,200);
  assert.equal((await probe()).status,503);
  console.log('Database offline: live 200, protected readiness 503.');
}finally{
  compose(['down','--volumes',...images?[]:['--rmi','local']]);
}
