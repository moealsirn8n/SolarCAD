import {useState} from 'react';
import {Workflow} from '../Workflow';
import type {Drawing,PlanCamera,SiteCamera} from '../model';
import {isolate} from './navigation';

export type Navigation={hide:(ids:Set<string>)=>void;localAxes:boolean;axes:(value:boolean)=>void;readOnly:boolean};
type Camera=PlanCamera|SiteCamera;
export function Views({nav,d,selected,change,mode,capture,restore,close,children}:{
  nav:Navigation;d:Drawing;selected:string[];change:(next:Drawing)=>boolean;mode:Camera['mode'];
  capture:()=>Camera|undefined;restore:(v:Camera)=>void;close:()=>void;children:React.ReactNode}){
  const [name,set]=useState(''),[notice,say]=useState('');
  const views=d.views??[],matches=views.filter(v=>v.mode===mode);
  function show(kind:string){
    nav.hide(kind?isolate(d,kind,selected):new Set());close();
  }
  return <Workflow title={mode+' views'} close={close} footer={<button className="primary" onClick={()=>show('')}>Show all levels and objects</button>}>
    {children}
    <label><input type="checkbox" checked={nav.localAxes} onChange={e=>nav.axes(e.target.checked)}/>Ctrl-drag along the selected building’s axes</label>
    <h3>Isolate temporarily</h3>
    <div className="row">{['Selection','Panels','Structures','Walls','Equipment'].map(k=>
      <button key={k} disabled={k==='Selection'&&!selected.length} onClick={()=>show(k)}>{k}</button>)}</div>
    <div className="row"><button onClick={()=>show('level/deck')}>Main roof only</button>
      {d.roof.regions?.filter(r=>r.kind==='Roof face').map(r=><button key={r.id} onClick={()=>show('level/'+r.id)}>{r.name} only</button>)}</div>
    <h3>Saved {mode} views</h3>
    {matches.map(v=><div className="row" key={v.name}>
      <button onClick={()=>{restore(v);close();}}>{v.name}</button>
      {!nav.readOnly&&<button onClick={()=>change({...d,views:views.filter(x=>x!==v)})}>Remove</button>}</div>)}
    {!nav.readOnly&&<div className="row"><input value={name} aria-label="View name" maxLength={48} placeholder="View name" onChange={e=>set(e.target.value)}/>
      <button disabled={!name.trim()||views.length>=30||matches.some(v=>v.name===name.trim())} onClick={()=>{
        const camera=capture();
        if(camera&&change({...d,views:[...views,{...camera,name:name.trim()}]})){say('View added. Save the drawing to keep it.');set('');}
      }}>Save view</button><span role="status">{notice}</span></div>}
  </Workflow>;
}
