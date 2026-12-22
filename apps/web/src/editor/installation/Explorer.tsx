import {useState} from 'react';
import type {Drawing} from '../model';
import {list} from '../electrical/cabinets';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {lockEquipment} from './geometry';

type Entry={id:string;name:string;members?:string[];locked?:boolean;lock?:(value:boolean)=>void};
export type CameraTools={capture:()=>import('../model').SiteCamera;restore:(camera:import('../model').SiteCamera)=>void;save:()=>()=>void};
type Props={d:Drawing;ids:string[];select:(ids:string[])=>void;disabled:boolean;change:(d:Drawing)=>boolean;
  hidden:Set<string>;hide:(ids:Set<string>)=>void;locks:string[];setLocks:(ids:string[])=>void;
  camera:React.MutableRefObject<CameraTools|undefined>;wiring:boolean;toggle:()=>void;routes:()=>void;close:()=>void};

export function Explorer({d,ids,select,change,disabled,hidden,hide,locks,setLocks,camera,wiring,toggle,routes,close}:Props){
  const [query,search]=useState('');
  const [views,store]=useState<{label:string;restore:()=>void}[]>([]);
  const [favorites,star]=useState<string[]>([]);
  const regions=(d.roof.regions??[]).map(r=>({...r,locked:locks.includes(r.id),
    lock:(value:boolean)=>setLocks(value?[...locks,r.id]:locks.filter(id=>id!==r.id))}));
  const frames=(d.structures??[]).map(f=>({id:f.id,name:f.name,locked:f.positionLocked,
    members:d.panels.filter(m=>m.structureId===f.id).map(m=>m.id),
    lock:(value:boolean)=>change({...d,structures:d.structures?.map(t=>t===f?{...t,positionLocked:value}:t)})}));
  const equipment:Entry[]=[...d.inverters.map(i=>({...i,name:inverterName(d,i.id)})),...list(d)].map(a=>({
    id:a.id,name:a.name,...('ways' in a||'wallMount' in a||d.inverters.some(i=>i.id===a.id)?
      {locked:'locked' in a&&!!a.locked,lock:(value:boolean)=>change(lockEquipment(d,[a.id],value))}:{})}));
  const groups:[string,string,Entry[]][]=[
    ['Buildings','▱',[{name:'Main building',id:'deck'},...regions.filter(r=>r.kind==='Roof face')]],
    ['Structures','▦',frames],
    ['Walls & obstacles','▤',regions.filter(r=>r.kind!=='Roof face')],
    ['Equipment','▣',equipment],
  ];
  const entries=groups.flatMap(g=>g[2]);
  const saved=entries.filter(t=>favorites.includes(t.id));
  if(saved.length)groups.unshift(['Favourites','★',saved]);
  function row(a:Entry,icon:string){
    const members=a.members?.length?a.members:[a.id];
    const off=members.every(k=>hidden.has(k)),active=members.every(k=>ids.includes(k))||ids.includes(a.id);
    const favorite=favorites.includes(a.id);
    return <div key={a.id} className="project-row" data-active={active} data-off={off}>
      <button title={favorite?'Remove from favourites':'Add to favourites'} onClick={()=>star(favorite?favorites.filter(k=>k!==a.id):[...favorites,a.id])}>{favorite?'★':icon}</button>
      <button title={a.name} aria-pressed={active} onClick={e=>{
        const group=e.ctrlKey||e.shiftKey;
        select(group?ids.includes(a.id)?ids.filter(k=>k!==a.id):[a.id,...ids]:[a.id]);
      }}>{a.name}</button>
      <button aria-label={(off?'Show ':'Hide ')+a.name} title={off?'Show':'Hide'} onClick={()=>{
        const next=new Set(hidden);members.forEach(id=>off?next.delete(id):next.add(id));hide(next);
      }}><svg viewBox="0 0 20 18" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M1 9Q10 -3 19 9Q10 21 1 9Z"/><circle cx="10" cy="9" r="2.7"/>{off&&<path d="M2 1L18 17"/>}</svg></button>
      {a.lock&&<button disabled={disabled} aria-label={(a.locked?'Unlock ':'Lock ')+a.name} title={a.locked?'Unlock':'Lock'} onClick={()=>a.lock?.(!a.locked)}>
        <svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke={a.locked?'#ffbf56':'currentColor'} strokeWidth="1.5">
          <rect x="4" y="8" width="10" height="8" rx="1"/><path d={a.locked?'M6 8V5a3 3 0 116 0v3':'M6 8V5a3 3 0 016 0'}/></svg></button>}
    </div>;
  }
  return <div className="project-tree" aria-label="Project explorer">
    <header><strong>Project explorer</strong><button aria-label="Collapse project explorer" onClick={close}>«</button></header>
    <input type="search" placeholder="Find in project…" aria-label="Find in project" value={query} onChange={e=>search(e.target.value)}/>
    <div className="tree-actions"><button disabled={!ids.length} onClick={()=>{
      const keep=new Set(entries.filter(a=>ids.includes(a.id)).flatMap(a=>a.members??[a.id]));
      hide(new Set([...entries.flatMap(a=>a.members??[a.id]),...d.panels.map(a=>a.id)].filter(k=>!ids.includes(k)&&!keep.has(k))));
    }}>Isolate</button><button disabled={!hidden.size} onClick={()=>hide(new Set())}>Show all</button></div>
    {groups.map(([label,icon,all])=>{
      const found=all.filter(a=>(label+' '+a.name).toLowerCase().includes(query.toLowerCase()));
      return found.length>0&&<details key={label+!!query} open>
        <summary>{label}<span>{found.length}</span></summary>
        {found.map(a=>row(a,icon))}</details>;
    })}
    <div className="tree-actions"><button onClick={routes}>Cable routes</button>
      <button aria-pressed={wiring} onClick={toggle}>{wiring?'Visible':'Hidden'}</button></div>
    <details open><summary>Saved views</summary>
      {views.map((v,i)=><div className="tree-actions" key={i}><button onClick={v.restore}>{v.label}</button>
        <button aria-label={'Remove '+v.label} onClick={()=>store(views.filter(t=>t!==v))}>×</button></div>)}
      <button title="Save the camera for this 3D session" onClick={()=>{
        if(camera.current)store([...views,{label:'View '+(views.length+1),restore:camera.current.save()}]);
      }}>+ Save view</button>
    </details>
  </div>;
}
