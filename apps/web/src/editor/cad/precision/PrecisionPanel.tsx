import {useState} from 'react';
import {resolve} from '../../../../../api/src/drawings/plan-geometry';
import {type Dimension,type Drawing} from '../../model';
import {snapNames} from './geometry';
import {commands,keyName,type Precision,type Page,type Command} from './usePrecision';
import {saveDimension,setLength,toggleDistance} from './dimensions';
import './tools.css';

function Keys({cad}:{cad:Precision}){
  const [listening,listen]=useState<Command>();
  return <>
    <p>Choose a command, then press the new key. Shortcuts apply in 2D Layout on this browser.</p>
    {commands.map(c=><div key={c} className="pc-key">
      <span>{c}</span>
      <button className="precision-key" aria-label={'Shortcut for '+c}
        onClick={()=>{listen(c);cad.fail('');}} onBlur={()=>listen(undefined)} onKeyDown={e=>{
          if(!listening||e.key==='Tab')return;
          e.preventDefault();e.stopPropagation();
          if(e.key==='Escape'){listen(undefined);return;}
          if(['Control','Shift','Alt','Meta'].includes(e.key))return;
          const key=keyName(e);
          if(!/^[a-z0-9]$/i.test(e.key)||e.altKey||e.metaKey||e.ctrlKey){
            cad.fail('Choose a letter or number, optionally with Shift. System shortcuts stay reserved.');return;
          }
          if(commands.some(v=>v!==c&&cad.bindings[v]===key)){cad.fail(key+' is already assigned. Clear it first.');return;}
          cad.bind({...cad.bindings,[c]:key});listen(undefined);e.currentTarget.blur();
        }}>{listening===c?'Press key':cad.bindings[c]??'Set'}</button>
      {cad.bindings[c]&&<button aria-label={'Clear shortcut for '+c} onClick={()=>cad.bind({...cad.bindings,[c]:undefined})}>×</button>}
    </div>)}
    <button onClick={()=>cad.bind({})}>Restore default shortcuts</button>
  </>;
}

function Editor({d,m,cad}:{d:Drawing;m:Dimension;cad:Precision}){
  const {pts,label,dist,broken}=resolve(d,m);
  const i=Math.min(cad.index,pts.length-1),anchor=m.anchors[i];
  const locked=m.lockedCm!=null;
  const [x,X]=useState(String(+(pts[i].x*10).toFixed(3))),[y,Y]=useState(String(+(pts[i].y*10).toFixed(3)));
  const [size,set]=useState(String(+(dist*10).toFixed(3)));
  return <>
    <label>Permanent dimension<select value={m.id} onChange={e=>cad.editDimension(d.dimensions!.find(v=>v.id===e.target.value)!)}>
      {d.dimensions?.map((v,k)=><option key={v.id} value={v.id}>{k+1} · {v.kind} · {resolve(d,v).label}{v.lockedCm!=null?' · Locked':''}</option>)}
    </select></label>
    <div className="pc-result">{locked?'Locked · ':''}{label}</div>
    {locked?<button onClick={()=>cad.apply(()=>toggleDistance(d,m))}>Unlock distance</button>:<>
      {m.kind==='Distance'&&!broken&&<>
        <label>Length (mm)<input type="number" step="any" value={size} onChange={e=>set(e.target.value)}/></label>
        <div className="pc-pair">
          <button disabled={!size} onClick={()=>cad.apply(()=>setLength(d,m,Number(size)/10))}>Set length</button>
          <button onClick={()=>cad.apply(()=>toggleDistance(d,m))}>Lock distance</button>
        </div>
        <p>Setting length moves the end object. Snap both ends to different objects to lock their distance.</p>
      </>}
      <label>Point<select value={i} onChange={e=>{cad.reset();cad.mark(Number(e.target.value));}}>
        {pts.map((_,k)=><option key={k} value={k}>Point {k+1}{m.anchors[k].vertex!=null?' · Anchored':''}</option>)}
      </select></label>
      <div className="pc-pair">
        <label>X (mm)<input type="number" step="any" value={x} onChange={e=>X(e.target.value)}/></label>
        <label>Y (mm)<input type="number" step="any" value={y} onChange={e=>Y(e.target.value)}/></label>
      </div>
      <div className="pc-pair"><button disabled={!x||!y} onClick={()=>cad.apply(()=>saveDimension(d,{...m,
        anchors:m.anchors.map((p,k)=>i===k?{x:Number(x)/10,y:Number(y)/10}:p)}))}>Set point</button>
        <button onClick={()=>cad.start('Pick anchor')}>Pick on plan</button></div>
      {anchor.vertex!=null&&<p>Set point detaches this anchor. Pick on plan can attach it to a different object.</p>}
    </>}
    <button onClick={()=>cad.apply(()=>({...d,dimensions:d.dimensions?.filter(v=>v!==m)}),()=>cad.mark(0))}>Remove dimension</button>
  </>;
}

type Props={cad:Precision;d:Drawing;edges:boolean;toggle:(value:boolean)=>void;selection:string[]};
export function PrecisionPanel({cad,d,edges,toggle,selection}:Props){
  const m=cad.dimension;
  const [confirm,ask]=useState(''),[renaming,edit]=useState('');
  const pages:Page[]=['Geometry','Blocks','Dimensions','Snaps','Shortcuts'];
  return <section className="pc-panel" aria-label="Precision tools">
    <div className="pc-head"><strong>Precision</strong><button aria-label="Close precision tools" onClick={()=>cad.show()}>×</button></div>
    <div className="pc-tabs">{pages.map(tab=><button key={tab} aria-pressed={cad.page===tab} onClick={()=>cad.show(tab)}>{tab}</button>)}</div>
    {cad.active&&<div className="pc-status"><strong>{cad.active}</strong><p>{cad.prompt}</p>
      <button onClick={cad.reset}>Cancel · Esc</button></div>}
    {cad.error&&<p className="pc-error" role="alert">{cad.error}</p>}
    {cad.page==='Geometry'&&<>
      <div className="pc-pair">{(['Line','Copy from base','Trim','Extend','Offset','Fillet'] as const).map(op=>
        <button key={op} aria-pressed={cad.active===op} onClick={()=>cad.start(op)}>{op}</button>)}</div>
      {cad.active==='Line'&&<div className="pc-pair">
        <button disabled={cad.points.length<2} onClick={()=>cad.finish()}>Finish line</button>
        <button disabled={cad.points.length<3} onClick={()=>cad.finish(true)}>Close outline</button></div>}
      <label>Offset / radius (mm)<input type="number" step="any" value={cad.value} onChange={e=>cad.amount(e.target.value)}/></label>
      <p>Trim or extend to a boundary. Fillet rounds a corner on a connected outline. Offset makes a parallel path. Use negative values for an inset or the other side.</p>
      <p>Use roof edges, site shapes, linework or unlocked CAD layers. Hold Alt to bypass snapping.</p>
      {!!d.linework?.length&&<details><summary>Linework · {d.linework.length}</summary>
        {d.linework.map((l,i)=><div key={l.id} className="pc-key"><span>{l.closed?'Outline':'Path'} {i+1}</span>
          <button onClick={()=>cad.apply(()=>({...d,linework:d.linework?.filter(p=>p.id!==l.id)}))}>Remove</button></div>)}</details>}
    </>}
    {cad.page==='Blocks'&&<>
      <p>{selection.length?selection.length+' selected · choose a base point on the plan.':'Select objects on the plan or in the explorer to make a block.'}</p>
      <button disabled={!selection.length} onClick={()=>cad.start('Copy from base')}>Copy from base</button>
      <label>Block name<input maxLength={60} value={cad.name} onChange={e=>cad.rename(e.target.value)} placeholder="e.g. East roof table"/></label>
      <button disabled={!selection.length||!cad.name.trim()} onClick={()=>cad.start('Create block')}>Create block</button>
      <p>Available in this workspace on this browser. Copies keep geometry and internal dimensions. Assign wiring after placement.</p>
      {cad.blocks.map(b=><div className="pc-block" key={b.id}>
        {renaming===b.id?<form onSubmit={e=>{
          e.preventDefault();const name=String(new FormData(e.currentTarget).get('name')).trim();
          if(!name||cad.blocks.some(v=>v!==b&&v.name.toLowerCase()===name.toLowerCase()))return cad.fail('Enter a unique block name.');
          if(cad.library(cad.blocks.map(v=>v===b?{...v,name}:v)))edit('');
        }}><input name="name" aria-label="Rename block" maxLength={60} defaultValue={b.name}/><button>Save</button>
          <button type="button" onClick={()=>edit('')}>Cancel</button></form>:
        <><strong>{b.name}</strong>
          {confirm===b.id?<><button onClick={()=>{cad.library(cad.blocks.filter(v=>v!==b));ask('');}}>Confirm removal</button>
            <button onClick={()=>ask('')}>Cancel</button></>:<div>
            <button onClick={()=>cad.start('Insert',b)}>Insert</button>
            <button onClick={()=>edit(b.id)}>Rename</button><button onClick={()=>ask(b.id)}>Remove</button>
          </div>}</>}
      </div>)}
    </>}
    {cad.page==='Dimensions'&&<>
      <div className="pc-tabs">{(['Distance','Area','Angle'] as const).map(c=><button key={c} onClick={()=>cad.command(c)}>{c}</button>)}</div>
      {m?<Editor key={JSON.stringify([m,cad.index,resolve(d,m).pts])} d={d} cad={cad} m={m}/>:<p>Draw a measurement, then double-click its label to edit.</p>}
    </>}
    {cad.page==='Snaps'&&<>
      <label className="pc-check"><input type="checkbox" checked={edges} onChange={e=>toggle(e.target.checked)}/>Object snap · F3</label>
      {snapNames.map(s=><label className="pc-check" key={s}><input type="checkbox" checked={cad.snapModes.includes(s)}
        onChange={e=>{if(e.target.checked)toggle(true);cad.snaps(e.target.checked?[...cad.snapModes,s]:cad.snapModes.filter(n=>n!==s));}}/>{s}</label>)}
      <p>Perpendicular uses the previous point. Move within 10 screen pixels of the target. Alt allows free placement.</p>
    </>}
    {cad.page==='Shortcuts'&&<Keys cad={cad}/>}
  </section>;
}
