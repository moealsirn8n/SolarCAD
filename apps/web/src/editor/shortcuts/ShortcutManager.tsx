import {useRef,useState,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {choices,defaults,keyOf,resolve,scopes,type Action,type Preferences,type Scope,type MapKeys} from './keys';
import './shortcuts.css';

export function ShortcutManager({chain,prefs,save,close,legacy}:{chain:Scope[];prefs:Preferences;save:(p:Preferences)=>boolean;close:()=>void;legacy:string[]}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [scope,choose]=useState<Scope|''>('');
  const [record,listen]=useState<{action:Action;old:string}>();
  const [query,search]=useState(''),[error,fail]=useState('');
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return()=>el.close()},[]);
  const group:MapKeys=scope?prefs[scope]??defaults[scope]:{};
  const list=scope?choices(scope).flatMap(action=>{
    const keys=Object.keys(group).filter(k=>group[k]===action);
    return (keys.length?keys:['']).map(key=>({scope,key,action}));
  }):[...resolve(chain,prefs)].map(([key,entry])=>({key,...entry}));
  function update(next:Preferences){
    if(!save(next)){fail('Could not save these shortcuts. Check browser storage.');return}
    listen(undefined);fail('');dialog.current?.focus();
  }
  return createPortal(<dialog className="sc-keys" aria-label="Shortcut manager" ref={dialog} onCancel={e=>{e.preventDefault();if(record)listen(undefined);else close()}}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();if(record)listen(undefined);else close();return}
      if(!scope||!record||['Shift','Alt','Control','Meta'].includes(e.key))return;
      e.preventDefault();
      const key=keyOf(e.nativeEvent);
      if(!/^(Shift\+)?[A-Z0-9]$/.test(key))return fail('Use a letter or number, optionally with Shift. System keys are reserved.');
      if(key!==record.old&&group[key])return fail(key+' already runs '+group[key]+' here. Remove it first.');
      if(legacy.includes(key)&&!['Move drag','Drawing cable','Panel array','3D','3D selection','Electrical Design'].includes(scope))return fail(key+' is assigned in Precision → Shortcuts. Clear it first.');
      const next={...group};delete next[record.old];next[key]=record.action;update({...prefs,[scope]:next});
    }} onKeyUp={e=>e.stopPropagation()}>
    <header><strong>Keyboard shortcuts</strong><button onClick={close}>Close ×</button></header>
    <p>Active now · {chain.join(' → ')}. Choose a context to edit its keys. Preferences are saved for this account on this browser.</p>
    <div className="sk-tools"><select aria-label="Shortcut context" value={scope} onChange={e=>{choose(e.target.value as Scope);listen(undefined);fail('');search('')}}>
      <option value="">Available now</option>{scopes.map(s=><option key={s}>{s}</option>)}
    </select><input type="search" placeholder="Find a command or key" aria-label="Search shortcuts" value={query} onChange={e=>search(e.target.value)}/></div>
    <div role="status">{error||(record?'Press a key for '+record.action+' · Esc cancels':'? shows available keys · Space + drag pans · Alt bypasses snapping')}</div>
    <section>{list.filter(r=>[r.key,r.scope,r.action].join(' ').toLowerCase().includes(query.toLowerCase())).map(({key,action,scope:context})=>
      <div className="sk-row" key={action+key}><span>{action}</span>{!scope?<><small>{context}</small><kbd>{key}</kbd></>:<>
        <button aria-label={'Set key for '+action+(key?' '+key:'')} onClick={()=>{listen({action,old:key});fail('')}}>{key||'Set key'}</button>
        <button aria-label={'Add key for '+action} onClick={()=>{listen({action,old:''});fail('')}}>+</button>
        <button disabled={!key} aria-label={'Remove binding '+key} onClick={()=>{const next={...group};delete next[key];update({...prefs,[context]:next})}}>×</button>
      </>}</div>)}</section>
    <footer>{scope&&<button onClick={()=>{const next={...prefs};delete next[scope];update(next)}}>Reset this context</button>}
      <button onClick={()=>{if(confirm('Restore all contextual shortcuts to their defaults?'))update({})}}>Reset all</button></footer>
  </dialog>,document.body);
}
