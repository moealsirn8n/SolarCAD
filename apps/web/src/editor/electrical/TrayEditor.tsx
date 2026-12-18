import {useMemo,useState} from 'react';
import type {Drawing,Point} from '../model';
import {candidates,minimumWidth,newTray,setTray,trayFor,trayKey,type RunId} from './trays';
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
  const min=minimumWidth(checked.size);
  const [width,setWidth]=useState(String(seed.widthMm));
  const available=options.filter(o=>{const owner=trayFor(d,o);return !owner||owner.id===current?.id;});
  if(!current&&!expanded)return <button type="button" className="share-tray" onClick={()=>toggle(true)}>Share cable tray</button>;
  return <form className="tray-editor" aria-label="Shared cable tray" onSubmit={e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const t={...seed,name:String(data.get('name')).trim()||seed.name,widthMm:+width,
      heightMm:Number(data.get('height')),baseCm:Number(data.get('base'))};
    try{
      const next=setTray(d,t,available.filter(o=>checked.has(trayKey(o))),{key:trayKey(run),index,path:sourcePath??path});
      const member=trayFor(next,run)?.members.find(m=>trayKey(m)===trayKey(run));
      if(change(next)){fail('');if(member)pick(member.at+1);}
    }catch(e){fail((e as Error).message);}
  }}>
    <b>{current?'Shared tray':'New shared tray'} · {checked.size} cables</b>
    <input aria-label="Tray name" name="name" defaultValue={seed.name} required maxLength={60}/>
    <div>
      <label>Width (mm)<input type="number" required min={min} max={2000} step="any" value={width} aria-label="Tray width (mm)" onChange={e=>setWidth(e.target.value)}/></label>
      <label>Height (mm)<input type="number" required name="height" min={40} max={1000} step="any" defaultValue={seed.heightMm} aria-label="Tray height (mm)"/></label>
    </div>
    <label>Base above roof (cm)<input type="number" required name="base" min={0} max={1000} step="any" defaultValue={seed.baseCm}/></label>
    <small>Shared length {+(Math.hypot(seed.b.x-seed.a.x,seed.b.y-seed.a.y)/100).toFixed(3)} m · Min. display width {min} mm</small>
    <fieldset><legend>Cables inside</legend>
      {available.map(o=>{
        const key=trayKey(o);
        return <label key={key}><input type="checkbox" disabled={!current&&key===trayKey(run)} checked={checked.has(key)} onChange={e=>{
          const next=new Set(checked);if(e.target.checked)next.add(key);else next.delete(key);
          check(next);setWidth(String(Math.max(+width,minimumWidth(next.size))));
        }}/>{o.name}</label>;
      })}
    </fieldset>
    {error&&<small role="alert">{error}</small>}
    <button type="submit" disabled={!checked.size||checked.size>32}>{current?'Update tray':'Create tray'}</button>
    {current?<><small>Drag the tray to move every cable. Remove a cable from this list to route it separately.</small>
      <button type="button" onClick={()=>change({...d,cableTrays:d.cableTrays?.filter(t=>t.id!==seed.id)})}>Remove tray · keep cables</button></>:
      <><small>Routes the checked cables through the selected section. Connections stay fixed.</small>
      <button type="button" onClick={()=>toggle(false)}>Cancel</button></>}
  </form>;
}
