const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {apiVersion,releaseInfo,matchesPrefix}=require('../../apps/api/dist/operations/release.js');
const contract=require('../../apps/api/openapi.json');
const {entries}=require('../../apps/api/drizzle/meta/_journal.json');

function ledger(eol='\n'){
  return entries.map(({tag,when})=>{
    const sql=readFileSync(join(__dirname,'../../apps/api/drizzle',tag+'.sql'),'utf8');
    return {stamp:String(when),checksum:createHash('sha256').update(sql.replace(/\r?\n/g,eol)).digest('hex')};
  });
}

test('the generated probe contract requires the readiness header',()=>{
  expect(contract.info.version).toBe(apiVersion);
  expect(contract.components.securitySchemes.probe).toMatchObject({in:'header',name:'x-readiness-token'});
  for(const name of ['ready','release']){
    expect(contract.paths['/api/v1/health/'+name].get.security).toContainEqual({probe:[]});
  }
});

test('journal indexes and timestamps are strictly ordered',()=>{
  entries.forEach(({idx,when},i)=>{
    expect(idx).toBe(i);
    expect(when).toBeGreaterThan(entries[i-1]?.when??0);
  });
});

test('both checkout line endings verify without changing the ledger',()=>{
  for(const eol of ['\n','\r\n']){
    const report=releaseInfo(ledger(eol));
    expect(report).toMatchObject({compatible:true,applied:entries.length,expected:entries.length,schema:entries.at(-1).tag});
    expect(JSON.stringify(report)).not.toContain('checksum');
  }
});

test('a clean install or a historical prefix can migrate but cannot serve traffic',()=>{
  const rows=ledger();
  for(let i=0;i<rows.length;i++){
    expect(matchesPrefix(rows.slice(0,i))).toBe(true);
    expect(releaseInfo(rows.slice(0,i)).compatible).toBe(false);
  }
});

test('changed SQL, missing history, duplicate steps and unknown future versions are rejected',()=>{
  const rows=ledger();
  for(const bad of [[{...rows[0],checksum:'0'.repeat(64)},...rows.slice(1)],rows.slice(1),
    [rows[0],...rows],rows.concat({stamp:'9999999999999',checksum:'unknown'}),rows.toReversed()]){
    expect(matchesPrefix(bad)).toBe(false);
    expect(releaseInfo(bad).compatible).toBe(false);
  }
});
