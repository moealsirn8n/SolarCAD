// Runs inside the disposable API container with the restricted runtime role.
const assert=require('node:assert/strict');
const {Database}=require('./apps/api/dist/database');
const {sql}=require('drizzle-orm');
const {Pool}=require('pg');
const {randomUUID}=require('node:crypto');

async function test(){
  const db=new Database();
  const a={org:'00000000-0000-4000-8000-000000000001',workspace:'00000000-0000-4000-8000-000000000002',actor:'00000000-0000-4000-8000-000000000006',write:true,requestId:'test-save'};
  const other={...a,workspace:'00000000-0000-4000-8000-000000000003'};
  const b={...a,actor:'00000000-0000-4000-8000-000000000007',org:'00000000-0000-4000-8000-000000000004',workspace:'00000000-0000-4000-8000-000000000005'};
  const id=randomUUID();
  const insert=(tx,s)=>tx.execute(sql`insert into local_designer_drawings(org_id,workspace_id,id,version,drawing)
    values(${s.org},${s.workspace},${id},1,'{}')`);
  const count=async s=>db.scoped(s,async tx=>(await tx.execute(sql`select id from local_designer_drawings where id=${id}`)).rowCount);
  try{
    await assert.rejects(db.scoped(undefined,()=>Promise.resolve()),/scope required/);
    await assert.rejects(db.scoped(a,async tx=>{await insert(tx,a);throw Error('rollback');}),/rollback/);
    assert.equal(await count(a),0);
    await db.scoped(a,tx=>insert(tx,a));
    assert.equal(await count(a),1);
    assert.equal(await count(other),0);
    assert.equal(await count(b),0);
    await assert.rejects(db.scoped(a,tx=>insert(tx,b)),e=>e.cause?.code==='42501');
    await db.scoped(b,tx=>insert(tx,b));
    assert.equal(await count(b),1);
    assert.equal(await count({...b,actor:a.actor}),0);
    await assert.rejects(db.scoped({...b,actor:a.actor},tx=>insert(tx,b)),e=>e.cause?.code==='42501');
    assert.equal(await count(a),1);
    await assert.rejects(db.scoped(other,tx=>tx.execute(sql`insert into local_sld_revisions(org_id,workspace_id,drawing_id,version,snapshot)
      values(${other.org},${other.workspace},${id},1,'{}')`)),e=>e.cause?.code==='23503');
    const pool=new Pool();
    try{
      const result=await pool.query("select current_user as role,has_schema_privilege('public','CREATE') as ddl,has_table_privilege('audit_events','UPDATE') as edit,(select count(*)::int from local_designer_drawings) as visible");
      assert.deepEqual(result.rows[0],{role:'sc_runtime',ddl:false,edit:false,visible:0});
    }finally{await pool.end();}
    console.log('Scoped transactions, rollback, workspace isolation, FK integrity and restricted role passed.');
  }finally{await db.onModuleDestroy();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
