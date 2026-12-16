import {stack} from './stack.mjs';
import {backup,verify} from './snapshot.mjs';
import {upgrade} from './integrity.mjs';

const [, ,command,file]=process.argv;
if(command==='create'){
  const path=file||'.local/backups/'+new Date().toISOString().replaceAll(':','-')+'.dump';
  const manifest=await backup(stack({source:true}),path);
  console.log(JSON.stringify({path,...manifest},null,2));
}else if(['verify','restore'].includes(command)&&file){
  const durable=command==='restore';
  const start=Date.now();
  const snapshotStarted=await verify(file);
  const target=stack({durable,images:process.env.SOLARCAD_IMAGES});
  let passed=false;
  try{
    target.up('postgres');
    target.restore(file);
    const counts=upgrade(target);
    if(durable)target.preserve();
    passed=true;
    console.log(JSON.stringify({recoveryProject:durable?target.project:undefined,snapshotStarted,ageAtStartSeconds:(start-Date.parse(snapshotStarted))/1000,
      databaseRecoverySeconds:(Date.now()-start)/1000,counts},null,2));
  }finally{if(!passed||!durable)target.close();}
}else throw Error('Expected create [archive.dump] or verify|restore <archive.dump>');
