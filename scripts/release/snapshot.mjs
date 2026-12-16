import {createReadStream,statSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';

export async function checksum(file){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return {sha256:hash.digest('hex'),bytes:statSync(file).size};
}

export async function backup(source,file){
  mkdirSync(dirname(file),{mode:0o700,recursive:true});
  const snapshotStarted=new Date().toISOString();
  source.dump(file);
  const manifest={snapshotStarted,...await checksum(file)};
  assert.ok(manifest.bytes>0,'Empty backup');
  writeFileSync(file+'.json',JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return manifest;
}

export async function verify(file){
  const {snapshotStarted,...saved}=JSON.parse(readFileSync(file+'.json','utf8'));
  assert.ok(Number.isFinite(Date.parse(snapshotStarted)),'Invalid snapshot time');
  assert.deepEqual(await checksum(file),saved,'Backup differs from its manifest');
  return snapshotStarted;
}
