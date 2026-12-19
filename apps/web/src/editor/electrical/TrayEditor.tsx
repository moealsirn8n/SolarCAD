import {InverterSleeve,roofLeads} from '../studies/InverterSleeve';
import {earthSlots} from '../../../../api/src/drawings/passages';
import {useMemo,useState} from 'react';
import type {Drawing,Point} from '../model';
import {candidates,minimumWidth,newTray,setTray,trayFor,trayKey,trayPoints,type RunId} from './trays';
import {bypassTray,laneStart,memberStart,removeTrayBend,sectionCount,sectionLength,sectionOf,splitTray,trayLength} from './traySections';
import './tray.css';

type Props={d:Drawing;run:RunId;path:Point[];sourcePath?:Point[];index:number;change:(next:Drawing)=>boolean;pick:(i:number)=>void};
export function TrayEditor(p:Props){
  const options=useMemo(()=>candidates(p.d),[p.d]);
  const current=trayFor(p.d,p.run);
  const key=trayKey(p.run);
  if(!options.some(r=>trayKey(r)===key))return null;
  return <TrayForm {...p} options={options} key={(current?JSON.stringify(current):key+'/'+p.index)}/>;
}

function TrayForm({d,run,path,sourcePath,index,change,options,pick}:Props&{options:ReturnType<typeof candidates>}){
  const current=trayFor(d,run);
  const [expanded,toggle]=useState(false);
  const [checked,check]=useState(()=>new Set(current?.members.map(trayKey)??[trayKey(run)]));
  const [error,fail]=useState('');
  const [seed]=useState(()=>current??newTray(d,path,index));
  const earth=earthSlots(d,seed.id).length;
  const min=minimumWidth(checked.size+2*Math.ceil(earth/2));
  const [radius,setRadius]=useState(seed.sleeveRadiusMm??0);
  const selected=options.filter(o=>checked.has(trayKey(o)));
  const target=d.strings.find(s=>s.id===run.stringId)?.inverter;
  const wall=target&&d.inverters.find(i=>i.id===target)?.wallMount&&selected.every(o=>!o.from&&d.strings.some(s=>s.id===o.stringId&&!s.combiner&&s.inverter===target));
  const [width,setWidth]=useState(String(seed.widthMm));
  const available=options.filter(o=>{const owner=trayFor(d,o);return !owner||owner.id===current?.id;});
  const points=trayPoints(seed);
  const previous=points.at(-2)!;
  const axis=previous.x===seed.b.x?'y':'x';
  const slot=seed.members.findIndex(m=>trayKey(m)===trayKey(run));
  const start=current?laneStart(current,slot,path):-1;
  const active=current&&start>=0&&index>=start&&index<start+sectionCount(current)?sectionOf(current,slot,index-start):0;
  function choose(t:typeof seed,section:number,drawing=d){
    const i=t.members.findIndex(m=>trayKey(m)===trayKey(run));
    if(i<0)return;
    const first=t===current&&start>=0?start:memberStart(drawing,t,i);
    pick(first+sectionOf(t,i,section));
  }
  function edit(action:typeof bypassTray){
    try{
      const {next,tray,section}=action(d,seed,active);
      if(change(next)){fail('');choose(tray,section,next);}
    }catch(e){fail((e as Error).message);}
  }
  if(!current&&!expanded)return <button type="button" className="share-tray" onClick={()=>toggle(true)}>Share cable tray</button>;
  return <form className="tray-editor" aria-label="Shared cable tray" onSubmit={e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const t={...seed,sleeveRadiusMm:wall?radius||undefined:undefined,name:String(data.get('name')).trim()||seed.name,widthMm:+width,
      heightMm:Number(data.get('height')),baseCm:Number(data.get('base'))};
    try{
      if(wall&&radius){
        t.b={...seed.b,[axis]:Number(data.get('exit'))};
        if((seed.b[axis]-previous[axis])*(t.b[axis]-previous[axis])<=0)throw Error('Keep the exit on the last tray section.');
      }
      const next=setTray(d,t,wall?roofLeads(d,selected):selected,wall?undefined:{key:trayKey(run),index,path:sourcePath??path},!!wall);
      const tray=trayFor(next,run);
      if(change(next)){fail('');if(tray)choose(tray,active,next);}
    }catch(e){fail((e as Error).message);}
  }}>
    <b>{current?'Shared tray':'New shared tray'} · {checked.size+earth} cables</b>
    {!!earth&&<small>Includes {earth} earth section(s). Manage them under Earth section.</small>}
    {current&&<>
      <label>Tray section
        <select aria-label="Tray section" value={active} onChange={e=>choose(current,+e.target.value)}>
          {points.slice(1).map((b,i)=><option key={i} value={i}>
            {i+1} · {points[i].x===b.x?'Vertical':'Horizontal'} · {(sectionLength(points[i],b)/100).toFixed(3)} m
          </option>)}
        </select>
      </label>
      <div className="tray-actions">
        <button type="button" data-key-action="break" onClick={()=>edit(splitTray)}>Add bend</button>
        <button type="button" onClick={()=>edit(bypassTray)}>Add bypass</button>
      </div>
      <button type="button" disabled={!seed.bends?.length} data-key-action="remove" onClick={()=>edit(removeTrayBend)}>Remove bend</button>
      <small>Double-click a section to split it, then drag either part. Shift-drag moves the whole tray. Esc cancels.</small>
    </>}
    <input aria-label="Tray name" name="name" defaultValue={seed.name} required maxLength={60}/>
    <div>
      <label>Width (mm)<input type="number" required min={min} max={2000} step="any" value={width} aria-label="Tray width (mm)" onChange={e=>setWidth(e.target.value)}/></label>
      <label>Height (mm)<input type="number" required name="height" min={40} max={1000} step="any" defaultValue={seed.heightMm} aria-label="Tray height (mm)"/></label>
    </div>
    <label>Base above roof (cm)<input type="number" required name="base" min={0} max={1000} step="any" defaultValue={seed.baseCm}/></label>
    <small>Shared length {+(trayLength(points)/100).toFixed(3)} m · Min. display width {min} mm</small>
    <fieldset><legend>Cables inside</legend>
      {available.map(o=>{
        const key=trayKey(o);
        return <label key={key}><input type="checkbox" disabled={!current&&key===trayKey(run)} checked={checked.has(key)} onChange={e=>{
          const next=new Set(checked);if(e.target.checked)next.add(key);else next.delete(key);
          check(next);setWidth(String(Math.max(+width,minimumWidth(next.size))));
        }}/>{o.name}</label>;
      })}
    </fieldset>
    {wall&&<InverterSleeve d={d} leads={selected} earth={!!earth} radius={radius} set={setRadius}/>}
    {wall&&!!radius&&<label>Sleeve start {axis.toUpperCase()} (cm)
      <input type="number" name="exit" min={-10000} max={10000} step="any" required defaultValue={seed.b[axis]}/>
    </label>}
    {error&&<small role="alert">{error}</small>}
    <button type="submit" disabled={!checked.size||checked.size>32}>{current?'Update tray':'Create tray'}</button>
    {current?<><small>Uncheck a cable and update the tray to edit that cable separately.</small>
      <button type="button" onClick={()=>change({...d,cableTrays:d.cableTrays?.filter(t=>t.id!==seed.id)})}>Remove tray · keep cables</button></>:
      <><small>Routes the checked cables through the selected section. Connections stay fixed.</small>
      <button type="button" onClick={()=>toggle(false)}>Cancel</button></>}
  </form>;
}
