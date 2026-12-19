import {useSyncExternalStore} from 'react';
import './appearance.css';

const key='sc.appearance';
const root=document.documentElement;
const fallback=/^\/(?:designer|designs\/|$)/.test(location.pathname)?'dark':'light';
function restore(){
  let stored:string|null=null;
  try{stored=localStorage.getItem(key);}catch{/* The current tab still supports switching. */}
  root.dataset.appearance=stored==='dark'||stored==='light'?stored:fallback;
}
restore();
function subscribe(update:()=>void){
  function sync(e:StorageEvent){if(e.key===key||e.key===null){restore();update();}}
  window.addEventListener('storage',sync);
  window.addEventListener('sc-appearance',update);
  return ()=>{window.removeEventListener('storage',sync);window.removeEventListener('sc-appearance',update);};
}

const icons={
  sun:'M12 6a6 6 0 1 1 0 12a6 6 0 0 1 0-12M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5l1.5 1.5M4 20l1.5-1.5M18.5 5.5L20 4',
  moon:'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
  dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  plan:'M4 5h8m7 8v7H4V5m5 10 1-4 9-9 3 3-9 9z',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7z',
  pin:'M20 10Q20 15 12 22Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  folder:'M2 5h8l2 3h10v12H2zM2 11h20',
  panel:'M3 3h18v18H3zM10 3v18M6 8h1M6 12h1',
  sliders:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10M6 4h4v4H6zM14 10h4v4h-4zM7 16h4v4H7z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  unlock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0M12 14v3',
  dots:'M4 12h1m6 0h1m6 0h1',
  tilt:'M2 20h20M3 16L19 4l3 4L6 20M9 12l3 4m2-8 3 4m1 7v-5'
};
export function Icon({name,size=18}:{name:keyof typeof icons;size?:number}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name==='dots'?3:1.75} strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}

export function ThemeButton(){
  const dark=useSyncExternalStore(subscribe,()=>root.dataset.appearance)==='dark';
  const label=dark?'Light mode':'Dark mode';
  return <button className="sc-theme" type="button" aria-label={label} title={label} onClick={()=>{
    const mode=dark?'light':'dark';
    root.dataset.appearance=mode;
    try{localStorage.setItem(key,mode);}catch{/* In-memory preference only. */}
    window.dispatchEvent(new Event('sc-appearance'));
  }}><Icon name={dark?'sun':'moon'}/><span>{label}</span></button>;
}

export function ProductNav({designer=false,href='/designer?blank'}:{designer?:boolean;href?:string}){
  return <nav className="sc-product-nav" aria-label="SolarCAD">
    <a className="sc-wordmark" href={designer?'/drawings':'/dashboard'} aria-label={designer?'Drawings':'SolarCAD home'}>
      <Icon name="sun" size={35}/><b>SolarCAD</b></a>
    <a href="/dashboard" aria-current={!designer?'page':undefined} aria-label="Dashboard"><Icon name="dashboard"/><span>Dashboard</span></a>
    {designer?<span aria-current="page"><Icon name="plan"/><span>Designer</span></span>:
      <a href={href} aria-label="Designer"><Icon name="plan"/><span>Designer</span></a>}
  </nav>;
}

export function Loading({children}:{children:string}){
  return <div role="status" className="sc-loading"><i aria-hidden="true"/>{children}</div>;
}
