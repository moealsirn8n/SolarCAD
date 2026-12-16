import {useEffect,useRef,useState} from 'react';
import type {Account} from '../session';

export function useWorkspaceChrome(user:Account,area:'admin'|'workspace'){
  const scope=['sc',area,user.id,user.org,user.active].join('.');
  const [dense,setDense]=useState(()=>localStorage.getItem(scope+'.density')==='compact');
  const [open,toggle]=useState(false);
  const rail=useRef<HTMLDivElement>(null);
  const page=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const content=page.current,menu=rail.current;
    if(!open||!content||!menu)return;
    const origin=content.querySelector<HTMLElement>('.sc-menu');
    const wide=window.matchMedia('(min-width:801px)');
    const close=()=>toggle(false);
    const keyboard=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      if(event.key!=='Tab')return;
      const links=Array.from(menu.querySelectorAll<HTMLElement>('a,button:enabled,input')).filter(el=>el.getClientRects().length);
      const first=links[0],last=links.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    };
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    content.inert=true;
    menu.querySelector<HTMLElement>('[aria-current="page"],.admin-find input')?.focus();
    if(!menu.contains(document.activeElement))menu.querySelector<HTMLElement>('a')?.focus();
    wide.addEventListener('change',close);
    window.addEventListener('keydown',keyboard);
    return ()=>{
      content.inert=false;
      document.body.style.overflow=oldOverflow;
      wide.removeEventListener('change',close);
      window.removeEventListener('keydown',keyboard);
      origin?.focus({preventScroll:true});
    };
  },[open]);

  const density=<button type="button" className="sc-density" title={dense?'Use comfortable spacing':'Use compact spacing'}
    aria-label="Compact spacing" aria-pressed={dense} onClick={()=>{
      localStorage.setItem(scope+'.density',dense?'comfortable':'compact');
      setDense(!dense);
    }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d={dense?'M4 4h16M4 9h16M4 15h16M4 20h16':'M4 5h16M4 12h16M4 19h16'}/>
    </svg></button>;
  const skip=<a className="sc-skip" href="#sc-content" onClick={e=>{
    e.preventDefault();
    const target=page.current?.querySelector<HTMLElement>('main,.billing,.workspace');
    if(target){target.tabIndex=-1;target.focus();}
  }}>Skip to content</a>;
  const closeMenu=<button className="sc-close-menu" type="button" onClick={()=>toggle(false)} aria-label="Dismiss menu">×</button>;
  return {scope,open,toggle,rail,page,density,skip,closeMenu,layout:(dense?' sc-dense':'')+(open?' nav-open':'')};
}
