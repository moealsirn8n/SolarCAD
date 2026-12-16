import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {scopedFetch} from '../../session';

type State={version:number;archived?:boolean;lock:{mine:boolean;name:string;expires:string}|null;key?:string};
export function useEditing(id:string,version:number,write:boolean,dirty:boolean,notify:(text:string)=>void){
  const [remote,set]=useState<State>(),[busy,setBusy]=useState(false);
  const key=useRef(''),manual=useRef(false);
  const pending=useRef<Promise<void>>();
  const path='/api/v1/drawings/'+id+'/lock';
  const headers=():Record<string,string>=>key.current?{'X-Design-Lock':key.current}:{};
  async function update(action?:'acquire'|'release'|'renew',keepalive=false){
    const before=key.current;
    const r=await scopedFetch(path,{method:action?'PUT':'GET',keepalive,
      headers:{'Content-Type':'application/json',...headers()},body:action?JSON.stringify({action,version}):undefined});
    const next=await r.json();
    if(!r.ok)throw Error(next.error?.message??'Cannot check the edit lock.');
    if(key.current!==before)return;
    if(action==='acquire')key.current=next.key;
    if(action==='release'){key.current='';manual.current=false;}
    set(next);
  }
  function run(action:'acquire'|'release'|'renew'){
    if(pending.current)return pending.current;
    setBusy(true);
    const p=update(action).finally(()=>{pending.current=undefined;setBusy(false);});
    pending.current=p;
    return p;
  }
  const failed=(e:Error)=>notify(e.message);
  useEffect(()=>{
    if(!version)return;
    const poll=()=>{if(!pending.current)void update().catch(()=>{});};
    const timer=setInterval(poll,8000);poll();
    const heartbeat=setInterval(()=>{if(key.current&&!pending.current)void run('renew').catch(failed);},30000);
    const leave=()=>{if(key.current)void update('release',true).catch(()=>{});};
    window.addEventListener('pagehide',leave);
    return ()=>{clearInterval(timer);clearInterval(heartbeat);window.removeEventListener('pagehide',leave);};
  },[id,version]);
  useLayoutEffect(()=>{
    if(!version||!write||manual.current)return;
    const t=setTimeout(()=>{
      // A manual lock may have been acquired after this timer was scheduled.
      if(!pending.current&&!manual.current){
        if(dirty&&!key.current)void run('acquire').catch(failed);
        if(!dirty&&key.current)void run('release').catch(failed);
      }
    },dirty?350:80);
    return ()=>clearTimeout(t);
  },[dirty,id,version,write]);
  async function toggle(){
    if(key.current){
      if(dirty&&!confirm('Release your lock with local changes still unsaved?'))return;
      try{await run('release');}catch(e){
        if(!remote?.lock?.mine){key.current='';manual.current=false;void update().catch(failed);}
        failed(e as Error);
      }
    }else{
      try{await run('acquire');manual.current=true;}catch(e){failed(e as Error);}
    }
  }
  async function leave(){
    try{await pending.current;if(key.current)await run('release');}catch{}
    manual.current=false;key.current='';set(undefined);
  }
  return {busy:busy||!write,headers,leave,toggle,wait:async()=>pending.current,remote,
    held:!!key.current,other:remote?.lock&&!remote.lock.mine?remote.lock.name:undefined,
    stale:!!remote&&(remote.version>version||!!remote.archived)};
}
