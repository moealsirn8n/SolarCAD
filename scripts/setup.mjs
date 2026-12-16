import { randomBytes } from 'node:crypto';
import { readFile, writeFile, appendFile } from 'node:fs/promises';

const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const config = example.replace(/^(POSTGRES_PASSWORD|RUNTIME_PASSWORD|READINESS_TOKEN|IDENTITY_PASSWORD|PLATFORM_PASSWORD|BILLING_WEBHOOK_SECRET|EXPORT_PASSWORD|AUTH_SECRET)=$/gm, (_,key) => key+'=' + randomBytes(32).toString('hex'));
try {
  await writeFile(new URL('../.env', import.meta.url), config, { flag: 'wx', mode: 0o600 });
  console.log('Created SolarCAD local configuration in .env');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  const path=new URL('../.env',import.meta.url);
  const current=await readFile(path,'utf8');
  for(const key of ['RUNTIME_PASSWORD','READINESS_TOKEN','IDENTITY_PASSWORD','PLATFORM_PASSWORD','BILLING_WEBHOOK_SECRET','EXPORT_PASSWORD','AUTH_SECRET']){
    if(!current.split(/\r?\n/).some(line=>line.startsWith(key+'=')))
      await appendFile(path,'\n'+key+'='+randomBytes(32).toString('hex')+'\n');
  }
  console.log('Using the existing SolarCAD .env');
}
