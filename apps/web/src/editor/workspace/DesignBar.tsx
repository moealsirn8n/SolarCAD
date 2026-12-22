import {HelpButton} from '../../learn/HelpButton';
import {useRibbonWidth} from './useRibbonWidth';
import {useFrame} from '../cad/useFrame';
import {ThemeButton,ProductNav} from '../../workspace/Appearance';
import {StudioIcon} from './StudioIcon';
import {exportPlan} from '../exports/exportPlan';
import {Glyph} from './Glyph';
import {useState,useEffect,useLayoutEffect,useRef} from 'react';
import {call,scopedFetch} from '../../session';
import {cleanLabel} from '../../names';
import type {Drawing} from '../model';

type Entry={id:string;version:number;name:string;site?:string;primaryFor?:string;archived:boolean};
type Directory={sites:{id:string;project:string}[];projects:{id:string;data:{name:string}}[];designs:Entry[]};
import type {useEditing} from '../cad/useEditing';
export function DesignBar({planner,levels,advanced,workspace,compact,expand,editing,revisions,drawing,id,version,readOnly,archived,dirty,loading,disableSave,onSave,undo,redo,validate,canvas,only,toggle,commands,message,recent}:{
  planner?:()=>void;levels?:()=>void;advanced:boolean;workspace:(advanced:boolean)=>void;compact:boolean;expand:()=>void;
  editing:ReturnType<typeof useEditing>;revisions:()=>void;drawing:Drawing;id:string;version:number;readOnly:boolean;archived:boolean;dirty:boolean;loading:boolean;disableSave:boolean;
  onSave:(copy?:boolean)=>void;undo?:()=>void;redo?:()=>void;validate:()=>void;canvas:boolean;only:boolean;toggle:()=>void;commands:()=>void;message:(s:string)=>void;recent:string;
}){
  const narrow=useRibbonWidth()<920;
  const [files,showFiles]=useState(false);
  useEffect(()=>{
    if(!files)return;
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape')showFiles(false);};
    document.addEventListener('keydown',close);
    return ()=>document.removeEventListener('keydown',close);
  },[files]);
  const [directory,setDirectory]=useState<Directory>();
  const [manage,setManage]=useState(false),[include,setInclude]=useState(false),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    call<Directory>('projects').then(result=>{if(active)setDirectory(result);}).catch(()=>{if(active)message('Drawing list unavailable.');});
    return ()=>{active=false;};
  },[id,version]);
  const projectId=directory?.sites.find(s=>s.id===drawing.site)?.project;
  const project=directory?.projects.find(p=>p.id===projectId);
  const list=directory?.designs.filter(d=>projectId?directory?.sites.some(s=>s.id===d.site&&s.project===projectId):!d.site)??[];
  const current=list.find(d=>d.id===id);
  const fresh=drawing.site?'/locations/'+drawing.site:'/designer?blank';
  async function apply(action:'archive'|'restore'|'primary'){
    if(dirty||busy||!version)return;
    if(action==='archive'&&!confirm('Delete this drawing from the active list? It can be restored from archived drawings.'))return;
    setBusy(true);
    try{
      const response=await scopedFetch('/api/v1/drawings/'+id+'/manage',{method:'PUT',headers:{'Content-Type':'application/json',...editing.headers()},body:JSON.stringify({action,version})});
      if(!response.ok)throw Error((await response.json()).error?.message);
      if(action==='primary'){setDirectory(await call<Directory>('projects'));message('Project design updated.');}
      else location.reload();
    }catch(e){message((e as Error).message||'Could not update drawing');}finally{setBusy(false);}
  }
  async function fullscreen(){
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch{message('Fullscreen is unavailable in this browser.');}
  }
  return <>
    <header className={'design-mast'+(narrow?' narrow-mast':'')}>
      {compact?<ProductNav designer/>:<a className="brand-cad" href="/drawings"><Glyph name="sun" color="#ffcc64" size={23}/> SolarCAD</a>}
      <select className="workspace-choice" aria-label="Designer workspace" title="Switch workspace" value={advanced?'Advanced':'Classic'} onChange={e=>workspace(e.target.value==='Advanced')}>
        <option>Classic</option><option>Advanced</option>
      </select>
      <div className="design-identity"><small>{project?<a href={'/projects/'+project.id}>{project.data.name}</a>:compact?<a href="/drawings">Drawings</a>:'SolarCAD'}{compact?<StudioIcon name="chev" size={15}/>:' / Engineering workspace'}</small>
        <h1 title={drawing.name}>{drawing.name}</h1><small className={dirty?'modified':''}>{loading?'Loading…':archived?'Archived':dirty?'Unsaved changes':version?'Saved · v'+version:'Unsaved drawing'}</small></div>
      <div className="design-buttons">
        {planner&&<button type="button" onClick={planner}>Plan wiring</button>}
        {levels&&<button type="button" onClick={levels}>Roof levels</button>}
        <button type="button" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={()=>window.dispatchEvent(new Event('sc-shortcuts'))}>⌨</button><HelpButton designer/><ThemeButton/>
        {compact?<><button aria-label="File" title="File" onClick={()=>showFiles(!files)} aria-controls="file-strip" aria-expanded={files}><Glyph name="folder"/><span>File</span></button>
          {(!narrow||files)&&<button onClick={commands} aria-label="Commands · Ctrl+K" title="Commands · Ctrl+K"><StudioIcon name="adjust"/></button>}
          <button className="studio-canvas" aria-label={only?'Show workspace':'Canvas only'} onClick={toggle}><StudioIcon name="focus"/>{only?'Show workspace':'Canvas only'}</button>
          {(!narrow||files)&&<button onClick={()=>void exportPlan(drawing.name,'svg').catch(()=>message('Could not export SVG.'))}><StudioIcon name="download"/>Export SVG</button>}</>:<>
        <button onClick={()=>showFiles(!files)} aria-controls="file-strip" aria-expanded={files}><Glyph name="folder"/>File</button>
        {canvas&&<button className="compact-switch" onClick={expand}>Compact ribbon</button>}
        <button disabled={!undo} onClick={undo} title="Undo" aria-label="Undo"><Glyph name="undo"/></button><button disabled={!redo} onClick={redo} title="Redo" aria-label="Redo"><Glyph name="redo"/></button>
        <button onClick={validate}>Validate</button>
        <button disabled={!canvas} onClick={()=>window.print()} aria-label="Layout PDF" title="Print layout"><Glyph name="print"/></button>
        <button onClick={commands}>Commands · Ctrl+K</button>
        <button className="canvas-switch" disabled={!canvas} onClick={toggle}>{only?'Show workspace':'Canvas only'}</button>
        <button onClick={fullscreen}>Fullscreen / exit</button></>}
        {!readOnly&&(!compact||files)&&<a href={fresh} title="New drawing" aria-label="New drawing"><Glyph name="new"/></a>}
        <button disabled={disableSave} onClick={()=>onSave()} aria-label="Save drawing" title="Save draft · Ctrl+S"><Glyph name="save" color="#81caff"/>{compact&&<span>Save</span>}</button>
        {(!compact||projectId)&&(!narrow||files)&&<button className="use-design" disabled={busy||disableSave||dirty||!projectId||!drawing.panels.length||!version||!!current?.primaryFor}
          onClick={()=>apply('primary')}>{current?.primaryFor?'Project design':'Set as project design'}</button>}
      </div>
    </header>
    <div style={!files?{display:'none'}:undefined} className={'design-list'+(compact&&!files?' studio-hidden':'')} id="file-strip">
      <div><button onClick={()=>showFiles(false)} aria-label="Close file menu">×</button><label>Saved designs<select value={version?id:''} onChange={e=>location.assign(e.target.value?'/designs/'+e.target.value+'/layout':fresh)}>
        <option value="">New / unsaved drawing</option>
        {list.filter(d=>include||!d.archived||d.id===id).map(d=><option key={d.id} value={d.id}>{cleanLabel(d.name,project?.data.name??'Drawing')} · v{d.version}{d.primaryFor?' · Project design':d.archived?' · Archived':''}</option>)}
      </select></label>
      <label><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include archived</label>
      <button onClick={()=>setManage(!manage)} aria-expanded={manage} title="Manage saved drawings" aria-label="Manage saved drawings"><Glyph name="folder" color="#ffcb6a"/> Manage</button>
      <button className="review-shortcut" onClick={revisions} aria-label="Open revision history" title="Revisions, review and sharing">Revisions</button>
      {version>0&&!archived&&(!readOnly||editing.other)&&<button className="edit-lock" onClick={editing.toggle}
        disabled={editing.busy||!!editing.other&&!editing.held||readOnly} aria-pressed={editing.held}
        title={editing.remote?.lock?'Lock expires '+new Date(editing.remote.lock.expires).toLocaleTimeString():'Reserve this drawing for editing'}>
        {editing.held?'Release lock':editing.other?'Editing · '+editing.other:'Lock for editing'}</button>}</div>
      {readOnly&&!archived&&<strong>Read only</strong>}
      <nav>{drawing.site&&<a href={'/locations/'+drawing.site}>Location</a>}<a href="/workspace">Workspace</a>
        {recent&&recent!==id&&<a href={'/designs/'+recent+'/layout'}>Reopen last</a>}
        <a href="/overview">Overview</a></nav>
      {manage&&<div className="manage-design">
        <a href={project?'/projects/'+project.id+'/visual-designer':'/drawings'}>Browse drawings</a>
        {!readOnly&&<button disabled={disableSave} onClick={()=>onSave(true)}>Save as copy</button>}
        {!readOnly&&<button disabled={busy||!version||dirty||loading} onClick={()=>apply(archived?'restore':'archive')}>{archived?'Restore drawing':'Delete drawing'}</button>}
        {dirty&&<span>Save changes before managing this drawing.</span>}
      </div>}
    </div>
  </>;
}

export function Commands({close,items}:{close:()=>void;items:[string,()=>void][]}){
  const [search,setSearch]=useState('');
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=ref.current!;
    el.showModal();
    el.querySelector('input')?.focus();
    return ()=>el.close();
  },[]);
  const filtered=items.filter(([title])=>title.toLowerCase().includes(search.trim().toLowerCase()));
  function run(action:()=>void){close();action();}
  return <dialog className="design-commands" aria-label="Designer commands" ref={ref} onCancel={close}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
      const options=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input,button[data-command]'));
      const current=options.indexOf(document.activeElement as HTMLElement);
      if(current<0)return;
      e.preventDefault();
      options[(current+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();
    }}>
    <button onClick={close}>Close</button><h2>Commands</h2>
    <small id="command-help">↑ ↓ to navigate · Enter to run · Esc to close</small>
    <input aria-describedby="command-help" value={search} aria-label="Find command" placeholder="Search commands…" onChange={e=>setSearch(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&filtered.length){e.preventDefault();run(filtered[0][1]);}}}/>
    {filtered.map(([title,action])=><button data-command="" key={title} onClick={()=>run(action)}>{title}</button>)}
    {!filtered.length&&<p role="status">No matching commands</p>}
  </dialog>;
}
export function resizePanel(side:'left'|'right',width:number,persist=true){
  const value=Math.min(440,Math.max(190,width))+'px';
  document.querySelector<HTMLElement>('.editor')?.style.setProperty('--'+side,value);
  if(persist)localStorage.setItem('sc.panel.'+side,value);
}
export function Resize({side}:{side:'left'|'right'}){
  const paint=useFrame();
  const resize=(width:number,persist=true)=>resizePanel(side,width,persist);
  return <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label={'Resize '+side+' panel'} className="rail-resize"
    onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)){
      const rect=e.currentTarget.parentElement!.getBoundingClientRect();
      const width=side==='left'?e.clientX-rect.left:rect.right-e.clientX;
      paint.paint(()=>resize(width,false));
    }}}
    onPointerUp={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
      paint.clear();
      const rect=e.currentTarget.parentElement!.getBoundingClientRect();
      resize(side==='left'?e.clientX-rect.left:rect.right-e.clientX);
    }}
    onPointerCancel={paint.clear}
    onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.stopPropagation();e.preventDefault();
      resize(parseFloat(localStorage.getItem('sc.panel.'+side)??'250')+((e.key==='ArrowLeft')===(side==='left')?-10:10));
    }}}/>;
}
