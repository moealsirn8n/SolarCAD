import {HelpButton} from './learn/HelpButton';
import {ProductNav,ThemeButton} from './workspace/Appearance';
import {Notices,OperatorContext} from './account/Billing';
import {useEffect,useState,type ReactNode} from 'react';
import {active,call,logout,type Account} from './session';
import './shell.css';
import './projects/dashboard.css';
import {useWorkspaceChrome} from './workspace/WorkspaceChrome';

const icons={
  start:'M4 3v18m0-17h14l-3 5 3 5H4',
  feedback:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
  dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  projects:'M3 6a1 1 0 011-1h6l2 2h8a1 1 0 011 1v11H3zM3 10h18',
  locations:'M12 22Q4 14 4 10a8 8 0 1116 0q0 4-8 12zM15 10a3 3 0 11-6 0 3 3 0 016 0',
  reviews:'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 14l3 3 5-6',
  reports:'M4 3h11l5 5v13H4zM14 3v6h6M8 17v-4m4 4v-7m4 7v-5',
  drawings:'M4 3h13v5M4 3v18h16v-6M9 17l1-4L20 3l3 3-10 10z',
  search:'M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6',
  catalog:'M3 4h18v13H3zM9 4v13m6-13v13M3 10h18M12 17v4M8 21h8',
  clients:'M3 21V4h12v17M15 10h6v11H2M7 8h4M7 12h4M7 16h4',
  team:'M13 8a4 4 0 11-8 0 4 4 0 018 0M2 21v-2a7 5 0 0114 0v2M16 4a4 4 0 010 8M18 15q4 1 4 6',
  billing:'M3 5h18v14H3zM3 10h18M7 15h4',
  account:'M16 7a4 4 0 11-8 0 4 4 0 018 0M4 21a8 7 0 0116 0z',
  menu:'M3 6h18M3 12h18M3 18h18',exit:'M11 3H4v18h7M9 12h12m-5-5 5 5-5 5',
  collapse:'M3 4h18v16H3zM9 4v16M16 9l-3 3 3 3',sun:'M17 12a5 5 0 11-10 0 5 5 0 0110 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2'
};
type Icon=keyof typeof icons;
function Glyph({name}:{name:Icon}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}
const groups:[string,[Icon,string][]][]=[
  ['Workspace',[['dashboard','Dashboard'],['projects','Projects'],['locations','Locations'],['drawings','Drawings'],['reviews','Reviews'],['reports','Reports'],['search','Search']]],
  ['Resources',[['catalog','Equipment'],['clients','Clients'],['start','Get started'],['feedback','Beta feedback']]],
  ['Company settings',[['team','Team'],['billing','Billing'],['account','Profile']]]
];
export function Shell({user,children}:{user:Account;children:ReactNode}){
  const [operator,setOperator]=useState(false);
  const w=active(user),path=location.pathname.split('/')[1];
  const chrome=useWorkspaceChrome(user,'workspace');
  const {open,toggle:setOpen}=chrome;
  const [compact,setCompact]=useState(()=>(localStorage.getItem(chrome.scope+'.sidebar')??localStorage.getItem('sc.compact'))==='1');
  const title=groups.flatMap(([,items])=>items).find(([key])=>key===path)?.[1]??'Dashboard';
  const dashboard=title==='Dashboard';
  const last=localStorage.getItem('solarcad.lastDrawing.'+user.id+'.'+user.active);
  const [issue,report]=useState('');
  useEffect(()=>{
    document.title=title+' · SolarCAD';
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape')setOpen(false);
      if(!e.defaultPrevented&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!e.shiftKey&&
          !document.querySelector('dialog[open]')&&!(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable=true]'))){
        e.preventDefault();
        setOpen(false);
        const search=document.querySelector<HTMLInputElement>('input[aria-label="Search workspace"]');
        if(search){search.focus();search.select();}
        else location.assign('/search');
      }
    };
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[title]);
  async function switchTo(i:number){
    const target=user.workspaces[i];
    try{await call('team/switch',{org:target.org,workspace:target.workspace});location.assign('/workspace');}
    catch(e){report(e instanceof Error?e.message:'Workspace switch failed. Please try again.');}
  }
  return <div className={'sc-shell'+(dashboard?' sc-dashboard':compact?' narrow':'')+chrome.layout}>
    {chrome.skip}
    {open&&<button className="sc-mask" tabIndex={-1} aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <div ref={chrome.rail} id="sc-navigation" aria-hidden={dashboard&&!open||undefined} className="sc-rail">{chrome.closeMenu}
      <a href="/dashboard" className="sc-logo" aria-label="SolarCAD dashboard"><Glyph name="sun"/><b>SolarCAD<small>Project management</small></b></a>
      <div className="sc-company" title={w.organization}><Glyph name="clients"/><b><small>Active workspace</small>{w.organization}</b></div>
      <nav aria-label="Workspace navigation">{groups.map(([group,items])=><section key={group}><small>{group}</small>
        {items.map(([key,label])=><a key={key} title={label} aria-label={label} aria-current={label===title?'page':undefined}
          href={'/'+key}><Glyph name={key}/><span>{label}</span></a>)}</section>)}</nav>
      <footer><span>SolarCAD · {w.role}</span>
        <button aria-label={compact?'Expand sidebar':'Collapse sidebar'} aria-expanded={!compact} onClick={()=>{
          localStorage.setItem(chrome.scope+'.sidebar',compact?'0':'1');setCompact(!compact);
        }}><Glyph name="collapse"/></button></footer>
    </div>
    <div className="sc-page" ref={chrome.page}>
      <header className="sc-top">
        <button className="sc-menu" aria-expanded={open} aria-controls="sc-navigation" aria-label="Open navigation" onClick={()=>setOpen(true)}><Glyph name="menu"/></button>
        {dashboard?<ProductNav href={last?'/designs/'+encodeURIComponent(last)+'/layout':undefined}/>:<div className="page-title"><small>{groups.find(([,items])=>items.some(([,label])=>label===title))?.[0]??'Workspace'}</small><h1>{title}</h1></div>}
        <a href="/search" aria-label="Open workspace search" aria-keyshortcuts="Control+k Meta+k" title="Search workspace (Ctrl or ⌘ + K)"><Glyph name="search"/><span>Search workspace</span><kbd>Ctrl K</kbd></a>
        <select aria-label="Active workspace" value={user.workspaces.indexOf(w)} onChange={e=>switchTo(Number(e.target.value))}>
          {user.workspaces.map((m,i)=><option value={i} key={i}>{m.organization} / {m.name} · {m.role}</option>)}
        </select>
        {chrome.density}
        <HelpButton/><ThemeButton/>
        <a className="sc-person" aria-label={'Profile for '+user.name} href="/account" title={user.email}><b>{user.name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()}</b><span>{user.name}</span></a>
        <button aria-label="Sign out" onClick={logout}><Glyph name="exit"/><span>Sign out</span></button>
      </header>
      {issue&&<div className="sc-issue" role="alert">{issue}<button onClick={()=>report('')} aria-label="Dismiss notification">×</button></div>}
      <Notices onOperator={setOperator}/>
      <div id="sc-content" className="sc-content-start"/>
      <OperatorContext.Provider value={operator}>{children}</OperatorContext.Provider>
    </div>
  </div>;
}
