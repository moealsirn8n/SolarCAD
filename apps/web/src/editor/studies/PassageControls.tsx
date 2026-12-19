import {SleeveControls} from './SleeveRoute';
import {RoofTray} from './RoofTray';
import {useState} from 'react';
import {uid,type Drawing} from '../model';
import {buildScene} from '../../../../api/src/drawings/solar';
import {earthSlots,passageIssue,roundM,type WallPassage} from '../../../../api/src/drawings/passages';
import {discoverPassages,routeLength} from './siteWiring';
import {bounded,frame,shareOpening,sameOpening,sharedMembers,withPassage,type Crossing} from './passages';
import {requiredLength} from './cableSchedule';
import {CableProperties} from './CableProperties';
import {InstallationSlack} from './InstallationSlack';
import {CableSettings,FitPreview} from './CableFitControls';
import './passage.css';

const cache=new WeakMap<Drawing,Crossing[]>();
export function options(d:Drawing){
  let list=cache.get(d);
  if(!list){
    list=discoverPassages(d,buildScene(d));
    cache.set(d,list);
  }
  return list;
}

type Props={d:Drawing;active:string;select:(key:string)=>void;change:(d:Drawing)=>boolean;
  spacing:number;spatial?:boolean;only?:string;current?:{id:string;pole?:string;from?:string}};

export default function PassageControls({spacing,d,active,select,change,spatial,only,current}:Props){
  const [error,fail]=useState('');
  const [empty,show]=useState(false);
  function choices(){
    return options(d).filter(c=>!only||c.run.id===only||c.run.shared?.tray.members.some(m=>m.stringId===only));
  }
  function open(){
    fail('');
    const all=choices();
    const start=all.find(({run:r})=>current&&current.id===r.id&&
      (current.from?r.link?.from===current.from:!r.link&&(!current.pole||current.pole===r.pole)))??
      all.find(c=>c.run.id===current?.id)??all[0];
    show(!start);
    select(start?.key??'');
  }
  const all=active?choices():[],c=all.find(v=>v.key===active);
  function name({run:r,label,auto}:Crossing){
    const s=d.strings.find(s=>s.id===r.id);
    const cable=r.feedName??s?.name+' '+(r.link?'link '+((s?.panels.indexOf(r.link.from)??0)+1):r.pole==='positive'?'+':'−');
    return (auto.owner.startsWith('tray/')?'':cable+' · ')+label;
  }
  const sleeve=c?.value.sleeve;
  const members=c?sharedMembers(d,c):[];
  const eligible=c?options(d).filter(v=>sameOpening(c,v)&&v.key!==c.key&&
    (!v.value.sleeve||v.value.sleeve.id===sleeve?.id)):[];
  const cables=(p:WallPassage)=>{const t=d.cableTrays?.find(t=>'tray/'+t.id===p.owner);return t?t.members.length+earthSlots(d,t.id).length:/^feed\/(?!earth\/|ac\/)/.test(p.owner)?2:1;};
  const count=members.reduce((n,p)=>n+cables(p),0);
  const circuit=d.strings.find(s=>s.id===current?.id);
  const following=current?.from&&circuit?.panels[(circuit.panels.indexOf(current.from)+1)];
  const orphaned=d.wallPassages?.filter(p=>!options(d).some(v=>v.value===p))??[];
  return <section className="wall-pass" aria-label="Wall crossing controls">
    <button type="button" aria-expanded={!!c} onClick={()=>{if(c){select('');fail('');}else open();}}>
      {c?'Done editing wall':'Wall crossings'}</button>
    <CableProperties d={d} change={change} focus={active.startsWith('earth/')&&active!=='earth/points'?'feed/'+active:
      current?.id?current.id+'/'+(current.from?current.from+'/'+following:current.pole??'positive'):''}/>
    <InstallationSlack d={d} change={change}/>
    <SleeveControls d={d} active={active} select={select} change={change} spatial={spatial}/>
    <RoofTray d={d} spatial={!!spatial} change={change} inverter={circuit?.inverter??''} select={select}/>
    <CableSettings spacing={spacing} d={d} change={change} active={active} select={select}/>
    {!c&&empty&&<small>Route a cable across a roof edge or through a drawn wall to create a crossing.</small>}
    {!!orphaned.length&&<button type="button" onClick={()=>change({...d,wallPassages:d.wallPassages?.filter(p=>!orphaned.includes(p))})}>
      Clear {orphaned.length} unused crossings</button>}
    {c&&<>
      <label>Wall crossing<select aria-label="Wall crossing" value={active} onChange={e=>{fail('');select(e.target.value);}}>
        {all.map(p=><option key={p.key} value={p.key}>{name(p)}</option>)}
      </select></label>
      <small>{c.saved?'Custom':'Automatic'} · {c.auto.owner.startsWith('tray/')?'Shared tray · all cables':name(c)}</small>
      {sleeve&&<strong>{count} {count===1?'cable':'cables'} · Ø{ sleeve.holeMm } / Ø{ sleeve.sleeveMm } mm</strong>}
      <small>{spatial?'Drag Entry or Exit on the wall.':'Drag Entry or Exit along the wall.'} Drag ↕ for height above the wall base. Esc cancels.</small>
      <form key={c.key+JSON.stringify(c.value)+members.map(m=>m.owner).join(',')} onSubmit={e=>{
        e.preventDefault();fail('');
        const data=new FormData(e.currentTarget),next:WallPassage={...c.value};
        const shared=data.has('shared');
        if(shared){
          const holeMm=Number(data.get('hole')),sleeveMm=Number(data.get('sleeve'));
          if(sleeveMm>holeMm)return fail('The sleeve diameter cannot exceed the hole diameter.');
          next.sleeve={id:sleeve?.id??uid(),reverse:sleeve?.reverse??false,holeMm,sleeveMm};
        }else delete next.sleeve;
        for(const end of ['entry','exit'] as const){
          const a=Number(data.get(end+'Along')),h=Number(data.get(end+'Height'));
          const point=bounded(c,next[end],a,h,next.sleeve?.holeMm??0);
          const autoFit=shared&&a===c.value[end].alongM&&h===c.value[end].heightM;
          if(!autoFit&&(Math.abs(a-point.alongM)>.00051||Math.abs(h-point.heightM)>.00051))
            return fail('Check the distance and exposed wall height at this position.');
          next[end]=point;
        }
        const chosen=[c,...eligible.filter(v=>data.getAll('member').includes(v.key))];
        const updated=shared?shareOpening(d,c,chosen,next):withPassage(d,c,next);
        const list=updated.wallPassages??[];
        const issue=passageIssue(list,c.solids,new Set(list.map(p=>p.owner)));
        if(issue)return fail(issue);
        if(!change(updated))fail('Cannot update this drawing. Check the edit lock and wall dimensions.');
      }}>
        <label className="sleeve-check"><input type="checkbox" name="shared" defaultChecked={!!sleeve}/>Shared opening &amp; sleeve</label>
        <fieldset className="sleeve-size">
          <legend>Diameters · mm</legend>
          <label>Hole<input type="number" aria-label="Hole diameter (mm)" name="hole" required min="1" max="2000" step="any" defaultValue={sleeve?.holeMm??100}/></label>
          <label>Sleeve<input type="number" aria-label="Sleeve diameter (mm)" name="sleeve" required min="1" max="2000" step="any" defaultValue={sleeve?.sleeveMm??80}/></label>
          <small>Outside diameters. Centres move inward if needed to fit the wall. </small>
          <FitPreview d={d} c={c} eligible={eligible}/>
          <strong>Include cables</strong>
          <small>Current cable included. Unchecked members return to automatic routing.</small>
          <div className="sleeve-members">
            {eligible.map(v=><label key={v.key} className="sleeve-check">
              <input type="checkbox" name="member" value={v.key} defaultChecked={!!sleeve&&v.value.sleeve?.id===sleeve.id}/>
              {name(v)}{cables(v.auto)>1?' ('+cables(v.auto)+' cables)':''}
            </label>)}
            {!eligible.length&&<small>No other available cable crosses these wall faces.</small>}
          </div>
        </fieldset>
        {(['entry','exit'] as const).map(end=>{
          const o=c.value[end],side=c.sides[o.edge],f=frame(c,o),title=end==='entry'?'Entry':'Exit';
          return <fieldset key={end} className={'pass-'+end}>
            <legend>{title} · {side.direction}</legend>
            <label>Along (m)<input type="number" name={end+'Along'} aria-label={title+' along wall (m)'} min={0} max={side.length}
              step="any" required defaultValue={roundM(o.alongM)}/></label>
            <label>Height (m)<input type="number" name={end+'Height'} aria-label={title+' height (m)'} min={0}
              step="any" required defaultValue={roundM(o.heightM)}/></label>
            <small>Wall {roundM(side.length)} m · Height limit {roundM(f.maxHeight)} m</small>
          </fieldset>;
        })}
        <button className="sun-primary" type="submit">Apply crossing</button>
      </form>
      {error&&<small role="alert">{error}</small>}
      <small>3D cable length · {routeLength(c.run.points).toFixed(3)} m</small>
      {!c.run.feed?.startsWith('ac/')&&<small>Required · {requiredLength(routeLength(c.run.points),
        c.run.feed?.startsWith('earth/')?d.installationSlack?.earth:d.installationSlack?.dc).toFixed(3)} m</small>}
      {sleeve&&members.length>1&&<button type="button" onClick={()=>{
        fail('');change({...d,wallPassages:d.wallPassages?.filter(v=>v!==c.value)});
      }}>Detach this cable</button>}
      <button type="button" disabled={!c.saved} onClick={()=>{fail('');change(withPassage(d,c));}}>{sleeve?'Reset entire opening':'Reset crossing'}</button>
    </>}
  </section>;
}
