// Local operator provisioning runs under Docker host control. There is no
// elevation endpoint in the customer app and no role assigned by default.
import {spawnSync} from 'node:child_process';
const [action,raw]=process.argv.slice(2);
const email=raw?.toLowerCase().trim();
if(!['grant','revoke'].includes(action)||!email||email.length>254||!/^\S+@\S+\.\S+$/.test(email)){
  console.error('Use npm run platform:operator -- grant EMAIL or npm run platform:operator -- revoke EMAIL');
  process.exit(1);
}
const write=action==='grant'?
  'INSERT INTO platform_operators(account) SELECT id FROM chosen WHERE verified AND NOT disabled ON CONFLICT DO NOTHING RETURNING account':
  'DELETE FROM platform_operators WHERE account IN (SELECT id FROM chosen) RETURNING account';
const sql=`WITH chosen AS (SELECT id,verified,disabled FROM accounts WHERE lower(email)=:'email'),
 updated AS (${write})
 INSERT INTO platform_log(action,detail)
 SELECT 'operator.${action}',jsonb_build_object('account',account,'via','Local console') FROM updated RETURNING id;`;
const result=spawnSync('docker',['compose','exec','-T','postgres','psql','-X','-qAt','-U','solarcad','-d','solarcad',
  '-v','ON_ERROR_STOP=1','-v','email='+email],{input:sql,encoding:'utf8'});
if(result.status!==0){console.error(result.stderr||'Database unavailable.');process.exit(1);}
if(!result.stdout.trim()){
  console.error('No change. Check the account email, verification, activation and current operator status.');
  process.exit(1);
}
console.log(action==='grant'?'Operator access granted. Open /admin/ with the verified account.':'Operator access revoked.');
