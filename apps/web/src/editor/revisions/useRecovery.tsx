import {useEffect,useRef,useState} from 'react';
import type {Drawing} from '../model';

type Draft={version:number;drawing:Drawing;time:number};
export function useRecovery(key:string,drawing:Drawing,version:number,dirty:boolean,enabled:boolean,restore:(d:Drawing,stale:boolean)=>void){
  const [pending,set]=useState<Draft>();
  const [failed,fail]=useState(false);
  const [ready,mark]=useState('');
  const own=useRef<string>();
  // Undo/redo can return to the exact saved version. Only clear the draft
  // written by this editor, never another tab's recovery or a pending draft.
  function clearOwn(){
    if(!own.current||pending||ready!==key)return;
    try{if(localStorage.getItem(key)===own.current)localStorage.removeItem(key);}
    catch{fail(true);}
    own.current=undefined;
  }
  function discard(){
    own.current=undefined;
    try{localStorage.removeItem(key);}catch{fail(true)}
    set(undefined);
  }
  useEffect(()=>{
    if(!enabled)return;
    try{
      const raw=localStorage.getItem(key);
      const draft:Draft|undefined=raw?JSON.parse(raw):undefined;
      if(draft?.drawing?.roof&&Array.isArray(draft.drawing.panels))set(draft);
    }catch{fail(true)}
    mark(key);
  },[key,enabled]);
  useEffect(()=>{
    if(!enabled||pending||ready!==key||!dirty)return;
    try{
      const raw=JSON.stringify({time:Date.now(),version,drawing});
      localStorage.setItem(key,raw);own.current=raw;fail(false);
    }catch{fail(true)}
  },[dirty,drawing,version,pending,enabled,key,ready]);
  const stale=pending?.version!==version;
  const banner=enabled&&(pending?<div className="array-review draft-prompt">Editing paused · Local draft · {new Date(pending.time).toLocaleString()}
    {stale&&' · Server version changed. Restore as a copy.'}
    <button onClick={()=>{restore(pending.drawing,stale);set(undefined)}}>{stale?'Recover as copy':'Restore draft'}</button>
    <button onClick={discard}>Discard local draft</button></div>:failed?<div role="alert">Local recovery unavailable. Save your work to the workspace.</div>:null);
  return {banner,discard,pending,clearOwn};
}
