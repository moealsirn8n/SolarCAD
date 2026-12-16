import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openSync,closeSync} from 'node:fs';

const credentialNames=['POSTGRES_PASSWORD','RUNTIME_PASSWORD','IDENTITY_PASSWORD','PLATFORM_PASSWORD',
  'EXPORT_PASSWORD','READINESS_TOKEN','BILLING_WEBHOOK_SECRET','AUTH_SECRET'];

export function stack({source=false,durable=false,images='sc14-candidate',authSecret}={}){
  // Only a read-only pg_dump is exposed for the operator's source environment.
  const project=source?(process.env.COMPOSE_PROJECT_NAME||'solarcad'):(durable?'solarcad-recovery-':'solarcad-drill-')+randomUUID();
  const args=['compose','-p',project,'-f','compose.yaml'];
  const env={...process.env};
  if(!source){
    args.push('-f','compose.release.yaml','--profile','queue');
    if(!durable)for(const key of credentialNames)env[key]=randomBytes(32).toString('hex');
    if(authSecret)env.AUTH_SECRET=authSecret;
    Object.assign(env,{API_PORT:'0',MAIL_PORT:'0',WEB_PORT:'0',SOLARCAD_IMAGES:images,SOLARCAD_TAG:'latest',
      SOLARCAD_WEB_ORIGIN:'',SOLARCAD_TRUSTED_PROXY:''});
  }
  function compose(command,{input,stdin='pipe',stdout='pipe'}={}){
    const result=spawnSync('docker',[...args,...command],{env,input,encoding:'utf8',stdio:[stdin,stdout,'pipe']});
    if(result.status!==0)throw Error(result.error?.message||result.stderr?.slice(-1800)||'Compose failed');
    return result.stdout?.trim();
  }
  const pg=['exec','-T','postgres'];
  const connection=['-U','solarcad','-d','solarcad'];
  function db(input){
    return compose([...pg,'psql','-X','-qAt','-v','ON_ERROR_STOP=1',...connection],{input});
  }
  function dump(path){
    const stdout=openSync(path,'wx',0o600);
    try{compose([...pg,'pg_dump','-Fc',...connection],{stdout});}
    finally{closeSync(stdout);}
  }
  if(source)return {dump};
  return {
    project,dump,db,authSecret:env.AUTH_SECRET,token:env.READINESS_TOKEN,
    use(prefix){env.SOLARCAD_IMAGES=prefix;},
    up(...names){compose(['up','-d','--wait','--wait-timeout','160','--no-deps','--no-build','--pull','never',...names]);},
    stop(...names){compose(['stop',...names]);},
    url(service,port){return 'http://'+compose(['port',service,String(port)]);},
    migrate(){return compose(['run','--no-deps','--rm','--pull','never','migrate']);},
    restore(path){
      if(db("select count(*) from pg_tables where schemaname in ('public','drizzle')")!=='0')throw Error('Restore target must be empty');
      db('CREATE ROLE sc_migrator NOLOGIN; CREATE ROLE sc_runtime LOGIN; CREATE ROLE sc_identity LOGIN; CREATE ROLE sc_exporter LOGIN; CREATE ROLE sc_platform LOGIN;');
      const stdin=openSync(path,'r');
      try{compose([...pg,'pg_restore','--exit-on-error','--single-transaction',...connection],{stdin});}
      finally{closeSync(stdin);}
    },
    preserve(){compose(['down']);},
    close(){compose(['down','--volumes','--remove-orphans']);}
  };
}
