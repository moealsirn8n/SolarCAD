import {useRef,useState} from 'react';
import {moduleAngles} from '../../../../api/src/drawings/inclination';
import type {Drawing,Structure} from '../model';
import {selectedPanels} from '../cad/panelMove';
import {withFrameLock,assemble,attachToFrame,insideFrame,onePlanePerFrame} from './assembly';
import {FrameRotation} from './FrameRotation';
import {PlaneEditor} from './PlaneEditor';
import './assembly.css';

type Props={drawing:Drawing;selected:string[];select:(ids:string[])=>void;
  change:(d:Drawing)=>boolean;disabled:boolean;spatial?:boolean;columnControls?:React.ReactNode};

type FrameProps=Pick<Props,'change'|'disabled'>&{d:Drawing;frames:Structure[]};

function PositionLock({d,frames,change,disabled}:FrameProps){
  const count=frames.filter(s=>s.positionLocked).length;
  const all=count===frames.length;
  return <button type="button" className="position-lock" disabled={disabled}
    aria-pressed={all||!!count&&'mixed'} title="Fix the frame and its panels in place. Tilt and height stay editable."
    onClick={()=>change(withFrameLock(d,frames,!all))}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="5" y="10" width="14" height="11" rx="2"/><path d={all?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 8 0'}/><path d="M12 14v3"/>
    </svg>
    {all?'Unlock position':'Lock position'}{!!count&&!all&&' · '+count+'/'+frames.length+' locked'}
  </button>;
}

function FrameTilt({d,frames,change,disabled}:FrameProps){
  const input=useRef<HTMLInputElement>(null);
  const targets=new Map(frames.map(s=>[s.id,s]));
  const angles=new Set<number>(),faces=new Set<string>();
  for(const p of d.panels){
    const frame=targets.get(p.structureId??'');
    if(!frame)continue;
    angles.add(+moduleAngles(p,frame).tilt.toFixed(4));
    faces.add(frame.plane??(p.inclination?.reverse?'back':'front'));
  }
  const rowsOnly=frames.every(s=>!s.plane);
  const shown=angles.size===1?[...angles][0]:'';
  function apply(face?:'front'|'back'){
    const field=input.current;
    if(!field||disabled)return;
    if(!field.validity.valid){field.value=String(shown);return;}
    const tilt=field.value!==''&&field.valueAsNumber!==shown?field.valueAsNumber:undefined;
    if(field.value==='')field.value=String(shown);
    if(tilt===undefined&&(!face||faces.size===1&&faces.has(face)))return;
    const structures=d.structures?.map(s=>targets.has(s.id)?
      {...s,tilt:tilt??s.tilt,plane:s.plane?face??s.plane:undefined}:s);
    // Row-mounted frames keep their separate rows. Change only the requested axes.
    const panels=frames.every(f=>f.plane)?d.panels:d.panels.map(p=>{
      const s=targets.get(p.structureId??'');
      if(!s||s.plane)return p;
      const reverse=face?face==='back':!!p.inclination?.reverse;
      return {...p,inclination:{reverse,tilt:tilt===undefined?p.inclination?.tilt:undefined}};
    });
    if(!change({...d,structures,panels}))field.value=String(shown);
  }
  return <div className="assembly-angle" onBlur={e=>{
    if(!e.currentTarget.contains(e.relatedTarget))apply();
  }}>
    <label>{rowsOnly?'Row tilt (°)':'Full tilt (°)'}<input type="number"
      aria-label={rowsOnly?'Row tilt across frames (°)':'Full structure tilt (°)'} name="planeTilt" min={0} max={90} step="any"
      key={frames.map(f=>f.id).join('/')+'/'+shown} ref={input} placeholder="Mixed" defaultValue={shown} disabled={disabled}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
        if(e.key==='Escape'){e.currentTarget.value=String(shown);e.currentTarget.blur();}
      }}/></label>
    {!frames.some(s=>s.plane&&s.postLayout)&&<div>{(['front','back'] as const).map(dir=><button type="button" key={dir} disabled={disabled}
      onClick={()=>apply(dir)} aria-pressed={faces.size===1&&faces.has(dir)}>{dir==='front'?'Front':'Back'}</button>)}</div>}
  </div>;
}

export function AssemblyControls({drawing:d,selected,select,change,disabled,spatial,columnControls}:Props){
  const [error,fail]=useState('');
  const items=selectedPanels(d,selected);
  if(!items.length){
    const frames=d.structures?.filter(f=>selected.includes(f.id));
    return frames?.length?<section className="assembly-controls" aria-label="Structure layout">
      <PositionLock d={d} frames={frames} change={change} disabled={disabled}/>
    </section>:null;
  }
  const members=new Set(items.map(p=>p.structureId));
  const frames=d.structures?.filter(s=>members.has(s.id))??[];
  const single=frames.length===1&&members.size===1?frames[0]:undefined;
  const all=single?d.panels.filter(p=>p.structureId===single.id):[];
  const whole=single&&all.length===items.length;
  const plane=single?.plane;
  const multiple=frames.length>1;
  const allPlanes=multiple&&frames.every(f=>f.plane);
  const mounted=new Set(d.panels.flatMap(p=>p.structureId?[p.structureId]:[]));
  const affected=multiple?d.panels.filter(p=>p.structureId&&members.has(p.structureId)):all;
  const allSelected=multiple&&!members.has(undefined)&&frames.length===mounted.size&&items.length===affected.length;
  const lockedFrame=affected.some(p=>p.locked);
  function convertFrames(){
    try{
      fail('');
      if(change(onePlanePerFrame(d,frames)))select(affected.map(p=>p.id));
    }catch(e){fail((e as Error).message);}
  }
  const showAngle=!!plane||!!single&&selected.includes(single.id)||multiple&&(frames.some(f=>f.plane)||frames.every(f=>selected.includes(f.id))||!members.has(undefined)&&affected.length===items.length);
  const locked=disabled||items.some(p=>p.locked);
  const outside=single&&all.some(p=>!insideFrame(single,p));
  const first=items.find(p=>p.structureId===frames[0]?.id)??items[0];
  const base=frames[0];
  const initial=moduleAngles(first,base);
  const rows=new Set(items.map(p=>(p.structureId??'')+'/'+Math.round(p.y*1000))).size;
  function commit(next:Drawing){
    fail('');
    if(change(next))select(items.map(p=>p.id));
  }
  function make(mode:'plane'|'rows',entire=false){
    const ids=(entire?all:items).map(p=>p.id);
    try{
      fail('');
      const next=assemble(d,ids,mode,initial.tilt,base?.plane?base.plane==='back':!!first.inclination?.reverse);
      if(change(next))select(ids);
    }
    catch(e){fail((e as Error).message);}
  }
  function update(fields:Partial<Structure>){
    if(!single)return;
    fail('');
    change({...d,structures:d.structures?.map(s=>s.id===single.id?{...s,...fields}:s)});
  }
  const angleControls=<>
    {single&&<FrameRotation key={single.id} d={d} frame={single} change={change} disabled={disabled||lockedFrame}/>}
    {showAngle&&<FrameTilt d={d} frames={frames} change={change} disabled={disabled||lockedFrame}/>}
    {(plane||allPlanes)&&!members.has(undefined)&&<PlaneEditor d={d} frames={frames} change={change} disabled={disabled||lockedFrame} spatial={spatial}/>}
  </>;
  return <section className="assembly-controls" aria-label="Structure layout" data-plane={showAngle}>
    {spatial&&(d.structures?.length??0)>1&&<label>Structure<select aria-label="Select structure" value={whole?single.id:allSelected?'all':''}
      onChange={e=>{fail('');select(e.target.value==='all'?[...mounted]:[e.target.value]);}}>
      <option disabled value="">{multiple?frames.length+' frames selected':'Choose a whole frame'}</option>
      {mounted.size>1&&<option value="all">All {mounted.size} frames</option>}
      {d.structures?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>}
    <div className="assembly-caption"><b>{single?.name??(frames.length?frames.length+' frames':'Free panels')}</b>
      <span>{single?items.length+' of '+all.length:items.length} {items.length===1&&!single?'panel':'panels'}</span></div>
    {single&&!whole&&items.length===1&&<button type="button" disabled={locked||single.positionLocked}
      title="Release this panel from its supports. Keep the panel and its string in place."
      onClick={()=>commit({...d,panels:d.panels.map(p=>p.id===items[0].id?{...p,structureId:undefined}:p)})}>
      Detach panel from frame</button>}
    {columnControls}
    {!!frames.length&&<PositionLock d={d} frames={frames} change={change} disabled={disabled}/>}
    <small>{plane?'One plane · tilt applies to the full structure.':single?'Row tilt · each row starts at the same low edge.':
      multiple?(allPlanes?'Each frame tilts as a unit.':'One structure sets one slope per frame and keeps the frames separate.'):
      frames.length?'Join the selection using '+base.name+' settings.':'Create a locked frame for the selection.'}</small>
    {multiple&&(members.has(undefined)||affected.length!==items.length)&&
      <small>Frame settings affect all {affected.length} mounted panels in these {frames.length} frames. Free panels stay separate.</small>}
    {multiple&&lockedFrame&&<small role="alert">Unlock the panels in the selected frames to edit their slopes and heights.</small>}
    {single&&<label className="assembly-lock"><input type="checkbox" checked={single.panelsLocked} disabled={disabled}
      onChange={e=>update({panelsLocked:e.target.checked})}/> Lock panels to structure</label>}
    {spatial&&single&&!whole?<details><summary>Rotation, tilt &amp; alignment</summary>{angleControls}</details>:angleControls}
    <div className="assembly-actions">
      {multiple?<button type="button" disabled={disabled||allPlanes||lockedFrame} aria-pressed={allPlanes}
        onClick={convertFrames} title="Use one slope per frame. Keep frames separate.">
          {allPlanes&&<span aria-hidden="true">✓ </span>}One structure</button>:
        !plane&&<button type="button" disabled={locked} onClick={()=>make('plane',!!single)}
          title="Mount the full frame on one continuous slope. This replaces individual tilt settings.">One structure</button>}
      {single&&!whole&&<button type="button" disabled={locked} title="Put just the highlighted panels on their own continuous frame"
        onClick={()=>make('plane')}>Split selection</button>}
      {whole&&plane&&<button type="button" disabled={locked} onClick={()=>{
        const panels=d.panels.map(p=>p.structureId===single.id?{...p,inclination:plane==='back'?{reverse:true}:undefined}:p);
        commit({...d,panels,structures:d.structures?.map(s=>s.id===single.id?{...s,plane:undefined}:s)});
      }}>Row tilt</button>}
      {rows>1&&<button type="button" disabled={locked} title="Create independent locked structures for the selected rows"
        onClick={()=>make('rows')}>Separate rows</button>}
      {multiple&&<button type="button" disabled={locked} onClick={()=>make('plane')}
        title={'Combine the selected panels into one frame using '+base.name+' settings.'}>Merge frames</button>}
      {single&&!whole&&!spatial&&<button type="button" onClick={()=>select(all.map(p=>p.id))}>Select all {all.length}</button>}
      {outside&&<button type="button" disabled={disabled||all.some(p=>p.locked)} onClick={()=>{
        try{commit(attachToFrame(d,single,all));}catch(e){fail((e as Error).message);}
      }}>Expand to fit panels</button>}
    </div>
    {single&&!whole&&<small>{plane?'Tilt applies to':'One structure uses'} all {all.length} panels. Split selection creates a new frame for the {items.length} selected.</small>}
    {!single&&frames.length===1&&<button type="button" disabled={locked} onClick={()=>{
      try{commit(attachToFrame(d,base,items));}catch(e){fail((e as Error).message);}
    }}>Attach free panels to {base.name}</button>}
    {!frames.length&&spatial&&!!d.structures?.length&&<label>Attach and expand<select disabled={locked} value="" onChange={e=>{
      const target=d.structures?.find(s=>s.id===e.target.value);
      if(target)try{commit(attachToFrame(d,target,items));}catch(e){fail((e as Error).message);}
    }}><option value="" disabled>Choose structure…</option>{d.structures.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {error&&<small role="alert">{error}</small>}
  </section>;
}
