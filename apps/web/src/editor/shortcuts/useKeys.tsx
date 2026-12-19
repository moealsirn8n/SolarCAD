import {useLayoutEffect,useState} from 'react';
import {keyOf,resolve,defaults,readPrefs,type Action,type Scope,type Preferences} from './keys';
import {ShortcutManager} from './ShortcutManager';
import type {Precision} from '../cad/precision/usePrecision';

export function useKeys(account:string,chain:Scope[],cad:Precision,run:(action:Action)=>void,blocked:boolean,drag:()=>boolean){
  const storage='sc.shortcuts.v1.'+account;
  const [prefs,set]=useState(()=>readPrefs(storage));
  const [show,open]=useState(false);
  const keys=resolve(chain,prefs);
  const legacy=Object.values(cad.bindings).filter((v):v is string=>!!v);
  function launch(){open(true)}
  function save(p:Preferences){
    try{localStorage.setItem(storage,JSON.stringify(p));set(p);return true}catch{return false}
  }
  useLayoutEffect(()=>{
    function handle(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||show||blocked||document.querySelector('dialog[open], [aria-label="Tray point picker"]')||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable],.precision-key,[role=textbox]'))return;
      if(e.ctrlKey||e.metaKey)return;
      const key=keyOf(e);
      if(!key)return;
      if(e.key==='?'&&!e.altKey){
        e.preventDefault();e.stopImmediatePropagation();launch();return;
      }
      const moving=drag();
      const operation=moving||chain[0]==='Panel array'||chain[0]==='Drawing cable';
      if(!operation&&chain.includes('2D Layout')&&legacy.includes(key))return;
      if(!operation&&cad.active)return;
      const hit=(moving?resolve(['Move drag'],prefs):keys).get(key);
      if(!hit){
        // Don't let an older single-key fallback revive a removed default.
        if(chain.some(s=>key in defaults[s])||operation&&/^[A-Z0-9]$/.test(key)){
          e.preventDefault();e.stopImmediatePropagation();
        }
        return;
      }
      if(e.key==='Enter'&&e.target instanceof HTMLButtonElement&&!moving)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat||key.startsWith('Arrow'))run(hit.action);
    }
    window.addEventListener('keydown',handle,true);
    window.addEventListener('sc-shortcuts',launch);
    return ()=>{window.removeEventListener('keydown',handle,true);window.removeEventListener('sc-shortcuts',launch)}
  });
  const label=(action:Action)=>[...keys].find(([k,v])=>v.action===action&&(!chain.includes('2D Layout')||!legacy.includes(k)))?.[0];
  const [moving,setMoving]=useState(false);
  useLayoutEffect(()=>{
    const start=()=>setMoving(drag()),end=()=>setMoving(false);
    window.addEventListener('pointerdown',start);
    window.addEventListener('pointerup',end,true);
    window.addEventListener('pointercancel',end,true);
    window.addEventListener('blur',end);
    return ()=>{window.removeEventListener('pointerdown',start);window.removeEventListener('pointerup',end,true);window.removeEventListener('pointercancel',end,true);window.removeEventListener('blur',end)}
  },[]);
  const scope=moving&&drag()?'Move drag':chain[0];
  const active=scope==='Move drag'?resolve([scope],prefs):keys;
  const hints=<div className="sk-hints" role="region" aria-label="Contextual shortcut bar">
    <button type="button" title="Customize shortcuts" onClick={launch}><kbd>?</kbd> {scope}</button>
    <div key={scope}>{[...active].filter(([k,v])=>v.scope===scope&&(scope==='Move drag'||label(v.action)===k)).map(([k,v])=>
      <button type="button" key={k} disabled={blocked||!!cad.active} onClick={()=>run(v.action)}><kbd>{k}</kbd> {v.action}</button>)}</div></div>;
  return {label,hints,launch,dialog:show&&<ShortcutManager chain={drag()?['Move drag']:chain} prefs={prefs} save={save} legacy={legacy} close={()=>open(false)}/>};
}
