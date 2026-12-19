import {Key,Group,green} from '../workspace/RibbonTools';
import { duplicateFrame, turnFrame } from '../layout/structures';
import { useEffect, useState, type RefObject } from 'react';
import { placementIssue } from '../../../../api/src/drawings/geometry';
import { arrange, axisSelection, equipment, isPanel, paste, rotatePanels, units, type Arrangement, type Item } from './cad';
import {groupPanels} from './panelGroups';
import { dimensions, moveObjects, type Structure, type Drawing } from '../model';
import type { PlanControls, Tool } from './Plan';

type Props = {
  precision?:()=>void;
  features:ReturnType<typeof import('./featureEdits').useFeatureEdits>;
  drawing: Drawing;
  selected: string[];
  select: (ids:string[])=>void;
  change: (drawing:Drawing)=>boolean;
  edit: (drawing:Drawing)=>boolean;
  message: (value:string)=>void;
  choose: (tool:Tool)=>void;
  controls: RefObject<PlanControls>;
  enabled: boolean;
};

export function CadTools({precision,features,drawing,selected,select,change,edit,message,choose,controls,enabled}:Props) {
  const frame=selected.length===1?drawing.structures?.find(f=>f.id===selected[0]):undefined;
  const members=frame?drawing.panels.filter(p=>p.structureId===frame.id):[];
  type Clip={frame:Structure;members:typeof members}|Item[];
  const [clipboard,setClipboard]=useState<Clip>();
  const [help,setHelp]=useState(false);
  const items=equipment(drawing).filter(p=>selected.includes(p.id));
  const panels=items.filter(isPanel);
  const locked=items.some(p=>p.locked);
  const panelOnly=panels.length>0 && panels.length===items.length;
  const blocks=units(panels);
  const grouped=panels.some(p=>p.group);
  const canGroup=panelOnly&&!locked;
  const editable=panelOnly&&!locked&&!panels.some(p=>drawing.structures?.some(s=>s.id===p.structureId&&s.panelsLocked));
  function group(join:boolean) {
    if(!canGroup||(join?blocks.length<2:!grouped))return;
    change(groupPanels(drawing,panels,join));
  }
  function lock() {
    if(!items.length)return;
    const update=<T extends Item,>(p:T)=>selected.includes(p.id)?{...p,locked:!locked}:p;
    change({...drawing,panels:drawing.panels.map(update),inverters:drawing.inverters.map(update)});
  }
  const source:Clip=frame?{frame,members}:items;
  const canCopy=!!frame||!!items.length;
  function copy() {
    if(canCopy){features.clear();setClipboard(source);}
  }
  function insert(source?:Clip) {
    if(!source || (Array.isArray(source)&&!source.length))return;
    try {
      const next=Array.isArray(source)?paste(drawing,source):duplicateFrame(drawing,source.frame,source.members);
      if(!edit(next.drawing))return;
      choose('Select');
      select(next.ids);
      if (next.drawing.panels.some(p=>next.ids.includes(p.id) && placementIssue(drawing.roof,{...p,...dimensions(p)}))) {
        message('Copy placed outside the usable roof. Move the selected modules or undo the copy.');
      }
      requestAnimationFrame(()=>controls.current?.fit());
    } catch(error) { message((error as Error).message); }
  }
  function rotate(direction:1|-1) {
    if(frame)edit(turnFrame(drawing,frame,members,direction));
    else if(editable)edit(rotatePanels(drawing,panels,direction));
  }
  function align(action:Arrangement) {
    try { edit(arrange(drawing,panels,action)); }
    catch(error) { message((error as Error).message); }
  }
  useEffect(()=>{
    if(!enabled)return;
    function keydown(e:KeyboardEvent) {
      if(e.defaultPrevented || e.altKey || (e.target as Element)?.closest('input,textarea,select,[contenteditable]')) return;
      const key=e.key.toLowerCase();
      const plan=controls.current;
      if(e.ctrlKey||e.metaKey) {
        if(key==='c' && canCopy)copy();
        else if(key==='v' && clipboard)insert(clipboard);
        else if(key==='d' && canCopy)insert(source);
        else if(key==='g' && panelOnly)group(!e.shiftKey);
        else if(key==='a')select(drawing.panels.map(p=>p.id));
        else return;
      } else if(key==='v'||key==='m')choose('Select');
      else if(key==='b')choose('Box select');
      else if(key==='h')choose('Pan');
      else if(key==='f')plan?.fit();
      else if(key==='z')plan?.locate();
      else if(key==='+'||key==='=')plan?.zoom(.8);
      else if(key==='-')plan?.zoom(1.25);
      else if(key==='l')lock();
      else if(key==='r')rotate(e.shiftKey?-1:1);
      else if(key==='escape'){ plan?.cancel();setHelp(false); }
      else if(key.startsWith('arrow') && (items.length || drawing.structures?.some(s=>selected.includes(s.id)))) {
        const step=e.shiftKey?10:1;
        edit(moveObjects(drawing,selected,{
          x:key==='arrowleft'?-step:key==='arrowright'?step:0,
          y:key==='arrowup'?-step:key==='arrowdown'?step:0
        }));
      } else return;
      e.preventDefault();
    }
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  });
  if(!enabled)return null;
  return <>
    {precision&&<Group name="Precision"><Key large icon="dim" text="Precision" run={precision}/></Group>}
    <Group name="Modify">
      <Key large icon="move" text="Move" run={()=>choose('Select')}/>
      <div>
        <Key icon="copy" text="Copy" run={features.active?features.copy:copy} disabled={!canCopy&&!features.active}/>
        <Key icon="rotate" text="Rotate" label="Rotate 90°" color={green} run={()=>features.active?features.rotate(90):rotate(1)} disabled={features.active?false:frame?members.some(p=>p.locked):!editable}/>
        <Key icon="copy" text="Paste" run={()=>features.clipboard?features.insert():insert(clipboard)} disabled={!clipboard&&!features.clipboard}/>
      </div>
    </Group>
      <div className="cad-strip" role="group" aria-label="CAD editing tools">


      <button disabled={!canCopy&&!features.active} title="Duplicate (Ctrl+D)" onClick={()=>features.active?features.insert(features.active):insert(source)}>Duplicate</button>
      <span/>
      <button disabled={!canGroup || blocks.length<2} onClick={()=>group(true)}>Group</button>
      <button disabled={!canGroup || !grouped} onClick={()=>group(false)}>Ungroup</button>
      <button disabled={!items.length} onClick={lock}>{locked?'Unlock':'Lock'}</button>

      <span/>
      {(['Align X','Align Y','Space X','Space Y'] as const).map(action=>
        <button key={action} disabled={!editable||blocks.length<(action.startsWith('Space')?3:2)} onClick={()=>align(action)}>{action}</button>)}
      <button className="keys" aria-expanded={help} onClick={()=>setHelp(!help)}>Shortcuts</button>
    </div>
    {help && <div className="cad-help">
      <button type="button" onClick={()=>window.dispatchEvent(new Event('sc-shortcuts'))}>View and customize contextual shortcuts (?)</button>
      <span>Space + drag to pan · + / − Zoom</span>
      <span>Ctrl+A All modules · Shift Add · Ctrl Toggle · Arrows Move 1 cm · Shift+Arrows 10 cm</span>
      <span>Ctrl+C Copy · Ctrl+V Paste · Ctrl+D Duplicate · Ctrl+G Group · Ctrl+Shift+G Ungroup</span>
      <span>Esc Cancel</span>
      <span>Ctrl+Z Undo · Ctrl+Y / Ctrl+Shift+Z Redo · Ctrl+S Save</span>
    </div>}
  </>;
}

export function AxisButtons({drawing,selected,select}:Pick<Props,'drawing'|'selected'|'select'>) {
  const anchor=drawing.panels.find(p=>p.id===selected[0]);
  if(!anchor)return null;
  return <div className="axis-buttons">
    <button onClick={()=>select(axisSelection(drawing,anchor,'y'))}>Select row</button>
    <button onClick={()=>select(axisSelection(drawing,anchor,'x'))}>Select column</button>
  </div>;
}
