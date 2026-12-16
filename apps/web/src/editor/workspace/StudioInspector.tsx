import {CableSection} from '../electrical/CableSection';
import {CableSpacing} from '../electrical/CableSpacing';
import {StudioIcon,type StudioSymbol} from './StudioIcon';
import type {Drawing} from '../model';
import type {Wiring} from '../electrical/useWiring';
import type {Tool} from '../cad/Plan';
import {kw} from '../sizing';
import {sockets,type Pole} from '../electrical/wiring';
import {cardLead} from '../electrical/inverterCard';
import {longestSection,mainRun,slideSection,squarePath} from '../electrical/cablePaths';
import {useState} from 'react';

function CableMoves({d,w}:{d:Drawing;w:Wiring}){
  const [distance,setDistance]=useState(10);
  const s=w.current!;
  const leads: Pole[]=['positive','negative'];
  return <div className="cable-moves">
    <label>Move longest section<select value={distance} onChange={e=>setDistance(Number(e.target.value))}>
      {[1,5,10,20,50].map(cm=><option key={cm} value={cm}>{cm} cm</option>)}
    </select></label>
    {leads.map(pole=>{
      if(w.cablePart!=='all'&&w.cablePart!==pole)return null;
      const path=cardLead(d,s,pole);
      const across=mainRun(path,'x'),down=mainRun(path,'y');
      function shift(index:number,x:number,y:number){
        w.pickLink('');
        w.route(pole,slideSection(path,index,{x:x*distance,y:y*distance}));
      }
      const diagonal=path.some((p,i)=>i&&p.x!==path[i-1].x&&p.y!==path[i-1].y);
      return <div key={pole}>
        <div className="cable-step"><b>{pole==='positive'?'Positive +':'Negative −'}</b>
          <button title={'Move '+pole+' up'} disabled={across<0} onClick={()=>shift(across,0,-1)}>↑</button>
          <button title={'Move '+pole+' down'} disabled={across<0} onClick={()=>shift(across,0,1)}>↓</button>
          <button title={'Move '+pole+' left'} disabled={down<0} onClick={()=>shift(down,-1,0)}>←</button>
          <button title={'Move '+pole+' right'} disabled={down<0} onClick={()=>shift(down,1,0)}>→</button>
        </div>
        {diagonal&&<button onClick={()=>w.route(pole,squarePath(path))}>Square {pole} bends</button>}
      </div>;
    })}
  </div>;
}

type SelectionProps={
  tool:Tool;drawing:Drawing;panels:Drawing['panels'];canFlip:boolean;canReview:boolean;
  unassigned:number;review:()=>void;flip:()=>void;selectFree:()=>void;
};
export function StudioSelection({tool,drawing,panels,canFlip,canReview,unassigned,review,flip,selectFree}:SelectionProps){
  const brush=tool==='Brush select',pan=tool==='Pan';
  return <section className="studio-tool-info">
    <div className="studio-title"><StudioIcon name={pan?'pan':brush?'brush':'select'}/>
      <b>{pan?'Pan':brush?'Brush select':'Select'}</b><kbd>{pan?'H':brush?'P':'V'}</kbd></div>
    <p>{pan?'Drag the drawing to pan. Scroll to zoom.':brush?'Sweep over modules to select them. Shift adds and Ctrl removes.':'Click a module or drag a selection box. Hold Shift to add to the selection.'}</p>
    <div className="studio-fact">Selected <b>{panels.length} modules</b></div>
    <div className="studio-fact">DC capacity <b>{kw(panels,drawing).toFixed(2)} kWp</b></div>
    <button className="studio-action" disabled={!canReview} onClick={review}><StudioIcon name="string"/>Review as string</button>
    <button disabled={!canFlip} onClick={flip}><StudioIcon name="flip"/>Flip terminals</button>
    <button disabled={!unassigned} onClick={selectFree}><StudioIcon name="select"/>Select unassigned</button>
  </section>;
}

type Props={drawing:Drawing;wire:Wiring;tool:Tool;free:Drawing['panels'];readOnly:boolean;
  quick:()=>void;place:()=>void;editCable:()=>void;showInverter:boolean;exit:()=>void};

export function StudioInspector({drawing:d,wire:w,tool,free,readOnly,quick,place,editCable,showInverter,exit}:Props){
  const current=w.current;
  const fast=tool==='Quick connect',cable=tool==='Drag cables';
  const title=(icon:StudioSymbol,label:string,key:string)=><div className="studio-title">
    <StudioIcon name={icon}/><b>{label}</b><kbd>{key}</kbd></div>;
  const name=(id:string)=>'M'+String(d.panels.findIndex(p=>p.id===id)+1).padStart(2,'0');
  if(fast)return <section className="studio-tool-info">
    {title('string','Fast string','S')}
    <p>{w.review?'Check the order on the plan. Confirm to create this string.':free.length?'Drag across the blue modules in connection order. Release to review.':'All modules are assigned. Choose a string in the explorer to edit its wiring.'}</p>
    <div className="studio-fact"><span>{w.trace.length?'Sequence':'Available modules'}</span><b>{w.trace.length||free.length} modules</b></div>
    <div className="studio-meter">{Array.from({length:Math.min(18,free.length)},(_,i)=>
      <i key={i} className={i*Math.max(1,free.length/18)<w.trace.length?'filled':''}/>)}</div>
    {w.trace.length>0&&<>
      <div className="studio-fact">Start <b>{name(w.trace[0])}</b></div>
      <div className="studio-fact">End <b>{name(w.trace.at(-1)!)}</b></div>
      <div className="studio-fact">DC capacity <b>{kw(w.trace,d).toFixed(2)} kWp</b></div>
    </>}
    {w.review&&w.trace.length>0?<><button className="studio-action" disabled={readOnly} aria-label="Confirm reviewed string" onClick={w.confirm}><StudioIcon name="check"/>Confirm string</button>
      <button onClick={w.reset}>Cancel</button></>:free.length?<button className="studio-action" disabled={readOnly||!!w.trace.length} onClick={quick}><StudioIcon name="string"/>Preview next row</button>:<button onClick={exit}>Finish stringing</button>}
  </section>;
  const part=w.cablePart;
  const picked=w.section?.id===current?.id?w.section:undefined;
  const lead=part==='positive'||part==='negative'?part:part==='all'&&!w.link?picked?.pole:undefined;
  const path=current&&lead?cardLead(d,current,lead):[];
  const index=picked?.pole===lead&&picked?Math.min(picked.index,path.length-2):longestSection(path);
  const resetDisabled=part==='all'?!current?.positive?.length&&!current?.negative?.length&&!current?.jumpers?.length:!current?.[part]?.length;
  if(!cable&&!showInverter&&!current&&tool!=='Inverter')return null;
  const available=current&&!current.inverter&&d.inverters.flatMap(v=>sockets(d,v.id).map(p=>({...p,id:v.id})))
    .find(p=>!d.strings.some(s=>s.inverter===p.id&&s.mppt===p.mppt&&(s.port??1)===p.slot));
  return <section className="studio-tool-info">
    {cable?title('cable','Edit cable','C'):title('connect','Inverter','I')}
    <p>{cable?(w.insertBend?'Drag a cable to add a bend. Double-click a square to remove it.':'Drag beside another cable to snap parallel. Hold Alt while moving for free placement.'):tool==='Inverter'?'Click on the plan to place an inverter.':'Choose a string, then select an available MPPT input.'}</p>
    {cable&&!readOnly&&<CableSpacing spacing={w.spacing} only={current?.id}/>}
    {!!d.strings.length&&<label>Selected string<select value={current?.id??''} onChange={e=>w.focus(e.target.value)}>
      <option value="" disabled>Choose string</option>{d.strings.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {current&&<>
      {cable&&<>
        <label>Show cables<select value={part} onChange={e=>{w.pickLink('');w.selectPart(e.target.value as typeof part)}}>
          <option value="all">All cables</option><option value="positive">Positive + only</option>
          <option value="negative">Negative − only</option><option value="jumpers">Panel links only</option>
        </select></label>
        <div className="studio-actions"><button aria-pressed={!w.insertBend} onClick={()=>w.setInsertBend(false)}>Move section</button>
          <button aria-pressed={w.insertBend} onClick={()=>w.setInsertBend(true)}>Add bend</button></div>
        {!readOnly&&lead&&path.length>1&&<>
          <small>{current.name} · {lead==='positive'?'Positive +':'Negative −'}</small>
          <CableSection path={path} index={index} spacing={w.spacing.cm}
            neighbors={d.strings.flatMap(s=>(['positive','negative'] as const).filter(p=>s.id!==current.id||p!==lead).map(p=>cardLead(d,s,p)))} select={index=>w.selectSection({id:current.id,pole:lead,index})}
            apply={points=>w.route(lead,points,current)}/>
        </>}
        {!readOnly&&current.inverter&&part!=='jumpers'&&<CableMoves d={d} w={w}/>}
      </>}
      <div className="studio-fact">Modules <b>{current.panels.length}</b></div>
      <div className="studio-fact">DC capacity <b>{kw(current.panels,d).toFixed(2)} kWp</b></div>
      <div className="studio-fact">Connected to <b>{current.inverter?'INV-'+(1+d.inverters.findIndex(v=>v.id===current.inverter))+' · MPPT '+current.mppt+(current.port?' / P'+current.port:''):'Unassigned'}</b></div>
      {!readOnly&&available&&<button className="studio-action" onClick={()=>w.assign(available.id,available.mppt,undefined,current,available.slot)}><StudioIcon name="bolt"/>Connect to free MPPT</button>}
      {!readOnly&&cable&&<button disabled={resetDisabled}
        onClick={()=>{w.pickLink('');w.patch(current,part==='all'?{positive:undefined,negative:undefined,jumpers:undefined}:{[part]:undefined})}}>
        {part==='all'?'Reset all cables':part==='jumpers'?'Reset panel links':'Reset '+part+' cable'}</button>}
      {!readOnly&&current.inverter&&<div className="studio-actions">{!cable&&<button className="studio-action" onClick={editCable}>Edit path</button>}
        <button onClick={()=>w.assign('',1)}>Detach</button></div>}
    </>}
    {cable||tool==='Inverter'?<button onClick={exit}>Done</button>:!readOnly&&<button onClick={place}>+ Place inverter</button>}
  </section>;
}

export function StudioShortcuts(){
  return <section className="studio-tool-info studio-shortcuts"><b>Shortcuts</b>
    {[['Fast string','S'],['Brush select','P'],['Confirm sequence','Enter'],['Cancel','Esc'],['Commands','Ctrl+K']].map(([label,key])=>
      <div className="studio-fact" key={label}>{label}<kbd>{key}</kbd></div>)}
  </section>;
}
