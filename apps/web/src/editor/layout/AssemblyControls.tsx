import {useState} from 'react';
import {moduleAngles} from '../../../../api/src/drawings/inclination';
import type {Drawing,Structure} from '../model';
import {selectedPanels} from '../cad/panelMove';
import {assemble,attachToFrame,insideFrame,onePlanePerFrame} from './assembly';
import './assembly.css';

type Props={drawing:Drawing;selected:string[];select:(ids:string[])=>void;
  change:(d:Drawing)=>boolean;disabled:boolean;spatial?:boolean};

export function AssemblyControls({drawing:d,selected,select,change,disabled,spatial}:Props){
  const [error,fail]=useState('');
  const items=selectedPanels(d,selected);
  if(!items.length)return null;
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
  const shownTilt=single&&Number(single.tilt.toFixed(4));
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
  return <section className="assembly-controls" aria-label="Structure layout" data-plane={!!plane}>
    {spatial&&(d.structures?.length??0)>1&&<label>Structure<select aria-label="Select structure" value={whole?single.id:allSelected?'all':''}
      onChange={e=>{fail('');select(e.target.value==='all'?[...mounted]:[e.target.value]);}}>
      <option disabled value="">{multiple?frames.length+' frames selected':'Choose a whole frame'}</option>
      {mounted.size>1&&<option value="all">All {mounted.size} frames</option>}
      {d.structures?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>}
    <div className="assembly-caption"><b>{single?.name??(frames.length?frames.length+' frames':'Free panels')}</b>
      <span>{single?items.length+' of '+all.length:items.length} panels</span></div>
    <small>{plane?'One plane · tilt applies to the full structure.':single?'Row tilt · each row starts at the same low edge.':
      multiple?(allPlanes?'Each frame tilts as a unit.':'One structure sets one slope per frame and keeps the frames separate.'):
      frames.length?'Join the selection using '+base.name+' settings.':'Create a locked frame for the selection.'}</small>
    {multiple&&(members.has(undefined)||affected.length!==items.length)&&
      <small>Frame settings affect all {affected.length} mounted panels in these {frames.length} frames. Free panels stay separate.</small>}
    {multiple&&lockedFrame&&<small role="alert">Unlock the panels in the selected frames to edit their slopes and heights.</small>}
    {single&&<label className="assembly-lock"><input type="checkbox" checked={single.panelsLocked} disabled={disabled}
      onChange={e=>update({panelsLocked:e.target.checked})}/> Lock panels to structure</label>}
    {plane&&single&&<div className="assembly-angle">
      <label>Full tilt (°)<input type="number" aria-label="Full structure tilt (°)" name="planeTilt" min={0} max={90} step="any"
        key={single.id+'/'+single.tilt} defaultValue={shownTilt} disabled={disabled||all.some(p=>p.locked)}
        onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=String(shownTilt);e.currentTarget.blur();}}}
        onBlur={e=>{
          const field=e.currentTarget;
          if(!field.value||!field.validity.valid){field.value=String(shownTilt);return;}
          if(field.valueAsNumber!==shownTilt)update({tilt:field.valueAsNumber});
        }}/></label>
      <div>{(['front','back'] as const).map(dir=><button type="button" key={dir} disabled={disabled||all.some(p=>p.locked)}
        onClick={()=>{if(plane!==dir)update({plane:dir});}} aria-pressed={plane===dir}>{dir==='front'?'Front':'Back'}</button>)}</div>
    </div>}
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
