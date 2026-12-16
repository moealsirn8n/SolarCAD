import {spawnSync} from 'node:child_process';
const email=process.argv[2]?.trim().toLowerCase();
if(!email||!/^\S+@\S+$/.test(email))throw Error('Specify a verified account email.');
// The local database operator must explicitly designate the first owner.
// Never attach historical records during account creation.
const address=Buffer.from(email).toString('hex');
const input=`
DO $$
DECLARE
  sandbox uuid := '00000000-0000-4000-8000-000000000001';
  person uuid;
BEGIN
  SELECT id INTO person FROM accounts WHERE email=convert_from(decode('${address}','hex'),'UTF8') AND verified;
  IF person IS NULL THEN RAISE EXCEPTION 'Verified account required'; END IF;
  IF EXISTS (SELECT FROM organization_profiles WHERE org_id=sandbox) THEN RAISE EXCEPTION 'Already assigned'; END IF;
  INSERT INTO organization_profiles(org_id,account,kind) VALUES(sandbox,person,'Local');
  INSERT INTO workspace_roles(org_id,name,can_write,can_manage)
    VALUES(sandbox,'Viewer',false,false),(sandbox,'Designer',true,false),(sandbox,'Manager',true,true);
  INSERT INTO identity_events(account,org_id,action) VALUES(person,sandbox,'sandbox.assigned');
END $$;`;
const run=spawnSync('docker',['compose','exec','-T','postgres','psql','-U','solarcad','-d','solarcad','-v','ON_ERROR_STOP=1'],
  {input,encoding:'utf8'});
if(run.status!==0)throw Error(run.stderr||'Database unavailable');
console.log('Local sandbox assigned. Refresh the workspace switcher.');