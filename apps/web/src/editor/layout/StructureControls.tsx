import {useState} from 'react';
import {minMountHeight,maxMountHeight,mountHeight} from '../../../../api/src/drawings/mounting';
import {attachToFrame} from './assembly';
import {RowTilt} from './RowTilt';
import {grid,defaults} from './Arrays';
import { bounds } from '../cad/cad';
import { dimensions,uid, moveObjects, removeObjects, type Drawing, type Panel, type Structure } from '../model';
import { mountingKinds, duplicateFrame, fitFrame, frame, layoutFrame, mount, turnFrame, updateFrame } from './structures';

function MountFields({s}:{s:Structure}){
  const [kind,set]=useState(s.kind);
  return <>
    <label>Structure type<input list="mount-presets" required maxLength={60} name="kind" value={kind} onChange={e=>set(e.target.value)}/></label>
    <datalist id="mount-presets">{mountingKinds.map(k=><option key={k} value={k}/>)}</datalist>
    <label>Low-edge height (cm)
      <input type="number" name="clearanceCm" step="any" min={minMountHeight} max={maxMountHeight}
        defaultValue={s.clearanceCm??''} placeholder={String(mountHeight(kind.trim()))}/>
    </label>
    <small>Above the roof. Leave blank for the {mountHeight(kind.trim())} cm type default.</small>
  </>;
}

type Props={readOnly:boolean;drawing:Drawing;selected:string[];panels:Panel[];select:(ids:string[])=>void;
  edit:(d:Drawing)=>boolean;message:(value:string)=>void;fit:()=>void};

export function StructureControls({readOnly,drawing:d,selected,panels,select,edit,message,fit}:Props) {
  if((d.structures?.filter(f=>selected.includes(f.id)).length??0)>1)return null;
  const s=d.structures?.find(f=>selected.includes(f.id) || (panels.length && panels.every(p=>p.structureId===f.id)));
  if(!s) {
    if(!panels.length || panels.some(p=>p.structureId)) return null;
    return <>{!!d.structures?.length&&<label>Mount on structure<select value="" disabled={panels.some(p=>p.locked)} onChange={e=>{
      const structureId=e.target.value;
      const target=d.structures?.find(f=>f.id===structureId);
      if(!target)return;
      try{if(edit(attachToFrame(d,target,panels)))select([structureId]);}
      catch(e){message((e as Error).message);}
    }}><option disabled value="">Choose structure…</option>{d.structures.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
    <button disabled={panels.some(p=>p.locked)} onClick={()=>{
      const f=frame(d,bounds(panels));
      f.landscape=panels[0].landscape;
      f.columns=Math.min(100,new Set(panels.map(p=>p.x)).size);
      if(edit(mount(d,f,panels)))select([f.id]);
    }}>Create structure from selection</button></>;
  }
  const members=d.panels.filter(p=>p.structureId===s.id);
  const has=members.length>0;
  const locked=members.some(p=>p.locked);
  function edge(axis:'row'|'column',add:boolean){
    if(!s||!has||locked)return;
    const row=axis==='row',k=row?'y':'x';
    const last=Math.max(...members.map(p=>p[k]));
    const end=members.filter(p=>Math.abs(p[k]-last)<.001);
    const ids=end.map(p=>p.id);
    if(!add&&d.strings.some(c=>c.panels.some(id=>ids.includes(id)))&&!confirm('Remove this '+axis+' and disconnect its panels from their strings?'))return;
    const copies=add?end.map(p=>{
      const {w,h}=dimensions(p);
      return {...p,id:uid(),[k]:p[k]+(row?h+s.gapY:w+s.gapX)};
    }):[];
    const next=add?{...d,panels:[...d.panels,...copies]}:removeObjects(d,ids);
    const remaining=next.panels.filter(p=>p.structureId===s.id);
    const columns=new Set(remaining.map(p=>p.x)).size;
    if(columns>100)return message('Maximum 100 columns per structure.');
    const result=remaining.length?fitFrame(next,{...s,columns},remaining):next;
    if(edit(result))select([s.id]);
  }
  function field(label:string,key:keyof Structure,min:number,max:number,step='any') {
    return <label>{label}<input type="number" name={key} readOnly={s?.positionLocked&&(key==='x'||key==='y')} min={min} max={max} step={step} required defaultValue={Number(s![key])}/></label>;
  }
  return <form className="structure-form" key={JSON.stringify({...s,panelsLocked:undefined})} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    const num=(key:string)=>Number(data.get(key));
    const f={...s,clearanceCm:data.get('clearanceCm')?num('clearanceCm'):undefined,name:String(data.get('name')).trim(),kind:String(data.get('kind')).trim(),
      x:num('x'),y:num('y'),w:num('w'),h:num('h'),gapX:num('gapX'),gapY:num('gapY'),edge:num('edge'),
      columns:num('columns'),tilt:num('tilt'),azimuth:num('azimuth'),landscape:data.get('orientation')==='landscape'};
    if(!f.name||!f.kind)return message('Enter a structure name and type.');
    const moved=f.x!==s.x||f.y!==s.y?moveObjects(d,[s.id],{x:f.x-s.x,y:f.y-s.y}):d;
    let next=updateFrame(moved,f);
    const items=next.panels.filter(p=>p.structureId===f.id);
    try {
      if(action==='fill'){
        const variant=items[0]?.variant,footprint=items[0]?.footprint??d.footprint;
        if(items.some(p=>p.variant?.id!==variant?.id||p.variant?.version!==variant?.version))return message('Fill one module revision at a time.');
        const slots=grid({...next,footprint},{...defaults,...f,mount:false},{x:f.x+f.edge,y:f.y+f.edge,w:f.w-2*f.edge,h:f.h-2*f.edge},true);
        if(!slots.length)return message('No free positions remain inside this structure and the roof setbacks.');
        const additions=slots.map(({x,y,landscape})=>({id:uid(),x,y,landscape,structureId:f.id,footprint,variant}));
        const columns=new Set([...items,...additions].map(p=>p.x)).size;
        if(columns>100)return message('Maximum 100 columns per structure.');
        next=updateFrame({...next,panels:[...next.panels,...additions]},{...f,columns});
      }
      if(action==='add'||action==='arrange'||action==='turn') {
        if(action==='turn')f.landscape=!f.landscape;
        next=layoutFrame(next,f,items,action==='add'?num('rows'):0);
      }
      if(action==='fit')next=fitFrame(next,f,items);
      if(action==='rotate')next=turnFrame(next,f,items);
      if(action==='copy') {
        const copy=duplicateFrame(next,f,items);
        if(edit(copy.drawing)) {
          select(copy.ids);requestAnimationFrame(fit);
        }
        return;
      }
      if(edit(next))select([f.id]);
    } catch(error){message((error as Error).message);}
  }}>
    <h3>Mounting structure</h3>
    {!s.plane&&<RowTilt d={d} select={select} members={members} base={s} selected={selected} readOnly={readOnly} change={edit}/>}
    <small>{s.positionLocked?'Position locked. Unlock above to move.':s.panelsLocked?'Drag a member to move this frame and its panels together.':'Unlocked · members can move individually.'} Free panels fully inside a new locked frame attach automatically.</small>
    {has&&<><b>{new Set(members.map(p=>p.y)).size} rows · {new Set(members.map(p=>p.x)).size} columns</b>
      {(['row','column'] as const).map(axis=><div key={axis} className="pair">
        <button disabled={locked} type="button" onClick={()=>edge(axis,true)}>+ {axis}</button>
        <button disabled={locked} type="button" onClick={()=>edge(axis,false)}>− Last {axis}</button></div>)}
      <button disabled={locked} type="button" onClick={()=>edit({...d,panels:d.panels.map(p=>members.includes(p)?{...p,flipped:!p.flipped}:p)})}>Flip structure ±</button>
      <select aria-label="Structure row" value="" onChange={e=>select(members.filter(p=>p.y===Number(e.target.value)).sort((a,b)=>a.x-b.x).map(p=>p.id))}>
        <option value="" disabled>Select row…</option>{[...new Set(members.map(p=>p.y))].sort((a,b)=>a-b).map((y,i)=><option key={y} value={y}>Row {i+1}</option>)}</select>
    </>}
    <p>{members.length} modules · {+(s.w/100).toFixed(3)} × {+(s.h/100).toFixed(3)} m</p>
    <label>Structure name<input required maxLength={60} name="name" defaultValue={s.name}/></label>
    <MountFields s={s}/>
    <div className="coords">{field('Tilt (°)','tilt',0,90)}{field('Azimuth (°)','azimuth',0,360)}</div>
    <div className="coords">{field('Frame X (cm)','x',-10000,10000)}{field('Frame Y (cm)','y',-10000,10000)}</div>
    <div className="coords">{field('Width (cm)','w',1,20000)}{field('Height (cm)','h',1,20000)}</div>
    {!has&&<label className="frame-lock"><input type="checkbox" checked={s.panelsLocked} onChange={e=>edit(updateFrame(d,{...s,panelsLocked:e.target.checked}))}/> Lock panels to structure</label>}
    <button value="apply">Apply properties</button>
    <h3>Panel layout</h3>
    <label>Panel orientation<select name="orientation" defaultValue={s.landscape?'landscape':'portrait'}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
    <div className="coords">{field('Columns','columns',1,100,'1')}<label>Rows to add<input type="number" min="1" max="500" name="rows" required defaultValue="1"/></label></div>
    <div className="coords">{field('Gap X (cm)','gapX',0,10000)}{field('Gap Y (cm)','gapY',0,10000)}</div>
    {field('Edge allowance (cm)','edge',0,10000)}
    <small>Adding rows arranges all panels and expands the frame as needed.</small>
    <button disabled={locked} value="fill">Fill structure area</button>
    <button disabled={locked} value="add">Add panel rows</button>
    <button disabled={!has||locked} value="arrange">Arrange all panels</button>
    <button disabled={!has||locked} value="turn">Turn panels 90° &amp; reflow</button>
    <button disabled={!has} value="fit">Fit structure to panels</button>
    <button disabled={locked} value="rotate">Rotate structure 90°</button>
    <button value="copy">Duplicate structure</button>
    <button type="button" disabled={!has} onClick={()=>select(members.map(p=>p.id))}>Select structure panels</button>
    {!!panels.length&&<button type="button" disabled={locked} onClick={()=>edit({...d,panels:d.panels.map(p=>panels.includes(p)?{...p,structureId:undefined}:p)})}>Detach selected panels</button>}
    <button type="button" disabled={locked} onClick={()=>{if(edit(removeObjects(d,[s.id])))select([]);}}>Remove frame, keep panels</button>
  </form>;
}
