import {groupPanels,panelGroups} from '../cad/panelGroups';
import {expand} from '../cad/cad';
import {useMemo,useRef} from 'react';
import {buildScene} from '../../../../api/src/drawings/solar';
import {moduleAngles,type Inclination} from '../../../../api/src/drawings/inclination';
import type {Drawing,Panel} from '../model';
import './row-tilt.css';

type Props={
  d:Drawing;members:Panel[];base?:{tilt:number;azimuth:number};selected:string[];
  select?:(ids:string[])=>void;readOnly:boolean;change:(next:Drawing)=>boolean;
};

export function focusTilt(){
  requestAnimationFrame(()=>{
    const batch=document.querySelector<HTMLInputElement>('.batch-tilt[data-many=true] input[name=angle]');
    const plane=document.querySelector<HTMLInputElement>('.assembly-controls[data-plane=true] input[name=planeTilt]');
    if(plane){const section=plane.closest("details");if(section)section.open=true;plane.scrollIntoView({block:'nearest'});plane.select();return;}
    if(batch){batch.scrollIntoView({block:'nearest'});batch.select();return;}
    const section=document.querySelector<HTMLElement>('.row-tilt');
    section?.scrollIntoView({block:'center'});
    const input=section?.querySelector<HTMLInputElement>('.tilt-selected input')??section?.querySelector<HTMLInputElement>('.tilt-rows input');
    input?.scrollIntoView({block:'nearest'});
    input?.select();
  });
}

export function GroupPicker({d,select,selected}:Pick<Props,'d'|'select'|'selected'>){
  const groups=panelGroups(d);
  if(!groups.length||!select)return null;
  const ids=new Set(expand(d,selected));
  const active=groups.find(g=>g.ids.length===ids.size&&g.ids.every(id=>ids.has(id)));
  const more=groups.filter(g=>!g.ids.every(id=>ids.has(id)));
  return <div className="panel-group-picker">
    <label>Panel groups<select aria-label="Panel groups" value={active?.id??''} onChange={e=>select(groups.find(g=>g.id===e.target.value)?.ids??[])}>
      <option value="">Choose a group</option>
      {groups.map(g=><option key={g.id} value={g.id}>{g.name} · {g.ids.length} panels</option>)}
    </select></label>
    {!!more.length&&d.panels.some(p=>ids.has(p.id))&&<label>Add to selection<select aria-label="Add to selection" value="" onChange={e=>{
      const group=more.find(g=>g.id===e.target.value);
      if(group)select([...new Set([...ids,...group.ids])]);
    }}>
      <option value="">Add another group…</option>
      {more.map(g=><option key={g.id} value={g.id}>{g.name} · {g.ids.length} panels</option>)}
    </select></label>}
  </div>;
}

export function SelectedTilt({d,selected,select,change,readOnly,plan,model}:Omit<Props,'members'>&{plan?:boolean;model?:ReturnType<typeof buildScene>}){
  const input=useRef<HTMLInputElement>(null);
  const ids=new Set(expand(d,selected)),items=d.panels.filter(p=>ids.has(p.id));
  const scene=useMemo(()=>model??(d.roof.regions?.some(r=>r.kind==='Roof face')?buildScene(d):undefined),[model,d]);
  if(!items.length)return null;
  const groups=panelGroups(d);
  const active=groups.find(g=>g.ids.length===items.length&&g.ids.every(id=>ids.has(id)));
  const grouped=items.some(p=>p.group);
  const mounts=new Set(items.map(p=>p.structureId).filter(Boolean));
  const partial=!plan&&d.panels.some(p=>p.structureId&&mounts.has(p.structureId)&&!ids.has(p.id));
  const rows=new Set(items.map(p=>(p.structureId??'roof')+'/'+Math.round(p.y*1000))).size;
  const base=new Map(d.structures?.map(s=>[s.id,s]));
  const values=new Set(scene?scene.panels.filter(p=>ids.has(p.id)).map(p=>p.tilt):
    items.map(p=>moduleAngles(p,base.get(p.structureId??'')).tilt));
  const angle=values.size===1?[...values][0]:'';
  const front=items.every(p=>!p.inclination?.reverse),back=items.every(p=>p.inclination?.reverse);
  const rigid=items.some(p=>base.get(p.structureId??'')?.plane);
  const wholeFrames=mounts.size>1&&items.every(p=>p.structureId)&&
    d.panels.every(p=>!p.structureId||!mounts.has(p.structureId)||ids.has(p.id));
  const pinned=items.some(p=>base.get(p.structureId??'')?.positionLocked);
  const linked=items.some(p=>base.get(p.structureId??'')?.panelsLocked);
  const locked=items.some(p=>p.locked);
  function apply(direction?:'front'|'back'|'flip'){
    const field=input.current!;
    if(readOnly||locked||!field.reportValidity())return;
    const tilt=field.valueAsNumber;
    if(!direction&&!Number.isFinite(tilt)){field.focus();return;}
    let changed=false;
    const panels=d.panels.map(p=>{
      if(!ids.has(p.id))return p;
      const reverse=direction==='flip'?!p.inclination?.reverse:direction?direction==='back':!!p.inclination?.reverse;
      const value=Number.isFinite(tilt)?tilt:p.inclination?.tilt;
      if(p.inclination?.reverse===reverse&&p.inclination.tilt===value)return p;
      changed=true;
      return {...p,inclination:{reverse,tilt:value}};
    });
    if(changed)change({...d,panels});
  }
  function group(join:boolean){
    if(change(groupPanels(d,items,join))){
      select?.(items.map(p=>p.id));
      requestAnimationFrame(()=>input.current?.closest('.batch-tilt')?.scrollIntoView({block:'nearest'}));
    }
  }
  return <div className="batch-tilt" data-many={items.length>1}>
    <div><b>{plan?'Selection tilt':items.length+(items.length===1?' panel':' panels')+' selected'}</b>
      {select&&<button type="button" onClick={()=>select([])}>Clear selection</button>}</div>
    <fieldset disabled={readOnly||locked}>
      {!rigid&&!wholeFrames&&<><small>{active?active.name+' · ':''}{rows} {rows===1?'row':'rows'} · {angle===''?'Mixed tilt':angle+'°'} · {front?'Front':back?'Back':'Mixed facing'}</small>
      <form onSubmit={e=>{e.preventDefault();apply();}}>
        <input ref={input} key={items.map(p=>p.id).join()+':'+angle} type="number" name="angle" aria-label="Selected panels tilt (°)" defaultValue={angle}
          placeholder="Mixed (°)" min={0} max={90} step="any"/>
        <button type="submit">Apply tilt</button>
      </form>
      <div className="panel-set-buttons facing">
        <button type="button" aria-label="Front" aria-pressed={front} onClick={()=>apply('front')} title="Face the frame or roof direction">╱ Front</button>
        <button type="button" aria-label="Back" aria-pressed={back} onClick={()=>apply('back')} title="Face opposite the frame or roof direction">╲ Back</button>
        <button type="button" aria-label="Reverse selected" title="Flip each panel’s current facing" onClick={()=>apply('flip')}>Flip</button>
      </div>
      </>}
      {!rigid&&wholeFrames&&<button type="button" aria-label="Reverse selected" onClick={()=>{
        const panels=d.panels.map(p=>ids.has(p.id)?{...p,inclination:{...p.inclination,reverse:!p.inclination?.reverse}}:p);
        change({...d,panels});
      }}>Flip row directions</button>}
      {items.length>1&&!active&&<button type="button" className="panel-group-action" onClick={()=>group(true)}>{grouped?'Merge groups':'Group panels'}</button>}
      {active&&<div className="panel-set-buttons">
        <input aria-label="Panel group name" maxLength={60} key={active.id+active.name} defaultValue={active.name}
          onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=active.name;e.currentTarget.blur();}}}
          onBlur={e=>{
            const name=e.currentTarget.value.trim();
            if(!name||name===active.name||!change({...d,groupNames:{...d.groupNames,[active.id]:name}}))e.currentTarget.value=active.name;
          }}/>
        <button type="button" onClick={()=>group(false)}>Ungroup panels</button>
      </div>}
    </fieldset>
    {locked&&<small>Unlock the selected panels to edit this selection.</small>}
    {partial&&select&&<div className="partial-frame">
      <small>{pinned?'Position locked · unlock the frame to move.':linked?'Attached · dragging moves the whole frame.':'Moving these panels splits off their supports.'}</small>
      <button type="button" onClick={()=>select(d.panels.filter(p=>ids.has(p.id)||p.structureId&&mounts.has(p.structureId)).map(p=>p.id))}>Select whole frame</button>
    </div>}
  </div>;
}

export function FreeRowTilt({d,panel,...props}:Omit<Props,'members'>&{panel:Panel}){
  const {members,base}=useMemo(()=>{
    const frame=d.structures?.find(f=>f.id===panel.structureId);
    if(frame?.plane)return {base:frame,members:[]};
    if(frame)return {base:frame,members:d.panels.filter(p=>p.structureId===frame.id)};
    const faces=d.roof.regions?.filter(r=>r.kind==='Roof face');
    const scene=faces?.length?buildScene(d):undefined;
    const surface=scene?.panels.find(p=>p.id===panel.id)?.surface;
    return {base:faces?.find(r=>r.id===surface),
      members:d.panels.filter((p,i)=>!p.structureId&&scene?.panels[i].surface===surface)};
  },[d,panel]);
  return <RowTilt {...props} d={d} members={members} base={base}/>;
}

export function RowTilt({d,members,base,selected,select,readOnly,change}:Props){
  const anchor=useRef<string>();
  if(!members.length)return null;
  const groups=new Map<number,Panel[]>();
  const rows=new Map<string,number>();
  const selectedIds=new Set(selected);
  for(const panel of members){
    const y=Math.round(panel.y*1000);
    if(!groups.has(y))groups.set(y,[]);
    groups.get(y)!.push(panel);
  }
  const ordered=[...groups.entries()].sort(([a],[b])=>a-b).map(([,list],index)=>{
    for(const p of list)rows.set(p.id,index);
    return list;
  });
  function selectRow(index:number,add:boolean,range:boolean){
    if(!select)return;
    const from=range&&anchor.current?(rows.get(anchor.current)??index):index;
    const ids=expand(d,ordered.slice(Math.min(index,from),Math.max(index,from)+1).flatMap(row=>row.map(p=>p.id)));
    const next=new Set(add?selected:[]);
    if(add&&ids.every(id=>next.has(id)))ids.forEach(id=>next.delete(id));
    else ids.forEach(id=>next.add(id));
    if(!range)anchor.current=ordered[index][0].id;
    select([...next]);
  }
  const locked=readOnly||members.some(p=>p.locked);
  const modified=members.some(p=>p.inclination);
  function apply(value:(p:Panel,index:number)=>Inclination|undefined){
    if(locked)return;
    const panels=d.panels.map(p=>{
      const index=rows.get(p.id);
      if(index===undefined)return p;
      const inclination=value(p,index);
      if(!inclination&&!p.inclination)return p;
      if(inclination&&inclination.reverse===p.inclination?.reverse&&inclination.tilt===p.inclination?.tilt)return p;
      return {...p,inclination};
    });
    if(panels.some((p,i)=>p!==d.panels[i]))change({...d,panels});
  }
  return <section className="row-tilt" aria-label="Row tilt">
    <strong>Row tilt</strong>
    <small>Rows run from top to bottom on the plan. Reverse changes the facing by 180°.</small>
    <div className="tilt-actions">
      <button type="button" disabled={locked||ordered.length<2} onClick={()=>apply((p,i)=>({...p.inclination,reverse:i%2===1}))}>Alternate rows</button>
      <button type="button" disabled={locked||!modified} onClick={()=>apply(()=>undefined)}>Reset rows</button>
    </div>
    {select&&<small>Click a row to select it. Ctrl toggles rows. Shift selects a range.</small>}
    <div className="tilt-rows">
    {ordered.map((group,i)=>{
      const p=group[0],a=moduleAngles(p,base),reverse=!!p.inclination?.reverse;
      const mixed=group.some(item=>moduleAngles(item,base).tilt!==a.tilt||!!item.inclination?.reverse!==reverse);
      const name='Row '+(i+1);
      return <div key={p.id} className={group.some(item=>selectedIds.has(item.id))?'tilt-selected':''}>
        {select?<button type="button" className="tilt-row-choice" aria-label={'Select '+name.toLowerCase()} aria-pressed={group.every(item=>selectedIds.has(item.id))}
          onClick={e=>selectRow(i,e.ctrlKey||e.metaKey,e.shiftKey)}>{name}<small>{mixed?'Mixed':a.azimuth+'°'}</small></button>:
          <span>{name}<small>{mixed?'Mixed':a.azimuth+'° az.'}</small></span>}
        <label><input type="number" min="0" max="90" step="any" disabled={locked} aria-label={name+' tilt (°)'}
          key={mixed?'mixed':a.tilt} defaultValue={mixed?'':a.tilt} placeholder="—"
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}
          onBlur={e=>{
            const el=e.currentTarget,tilt=el.valueAsNumber;
            if(!el.validity.valid||!Number.isFinite(tilt)){el.value=mixed?'':String(a.tilt);return;}
            if(!mixed&&tilt===a.tilt)return;
            apply((m,k)=>i===k?{reverse:!!m.inclination?.reverse,tilt:tilt===(base?.tilt??0)?undefined:tilt}:m.inclination);
          }}/>°</label>
        <button type="button" disabled={locked} aria-pressed={reverse} aria-label={'Reverse '+name.toLowerCase()}
          title={'Reverse '+name.toLowerCase()} onClick={()=>apply((m,k)=>i===k?{...m.inclination,reverse:!reverse}:m.inclination)}>
          <svg aria-hidden="true" width="23" height="15" viewBox="0 0 24 16">
            <path d="M1 14H23" stroke="currentColor" opacity=".35"/>
            <path d={a.tilt===0?'M2 10H22':reverse?'M2 3L22 12':'M2 12L22 3'} stroke="currentColor" strokeWidth="2.5"/>
          </svg>{reverse?'Back':'Front'}
        </button>
      </div>;
    })}
    </div>
    {modified&&<small>Reset rows restores the shared tilt and direction.</small>}
  </section>;
}
