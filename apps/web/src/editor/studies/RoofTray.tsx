import {inverterName} from '../../../../api/src/drawings/inverterName';
import {useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {earthIssue,earthLinks} from '../../../../api/src/drawings/passages';
import type {Drawing,Point} from '../model';
import {candidates,minimumWidth,nearestRun,newTray,setTray,trayFor,trayKey} from '../electrical/trays';
import {defaults} from './cableFit';
import {incomingEarth,InverterSleeve,roofLeads} from './InverterSleeve';
import {drawingView} from './roofViews';
import '../electrical/tray.css';

type Props={d:Drawing;spatial:boolean;change:(d:Drawing)=>boolean;inverter:string;select:(key:string)=>void};
export function RoofTray(p:Props){
  const [open,toggle]=useState(false);
  const [id,choose]=useState('');
  const inverter=p.d.inverters.find(i=>i.id===id)?.id||p.inverter||p.d.inverters[0]?.id;
  if(!inverter)return null;
  return <details onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Roof tray to inverter</summary>
    {open&&<>
      <label>Destination inverter<select value={inverter} onChange={e=>choose(e.target.value)}>
        {p.d.inverters.map((v,i)=><option key={v.id} value={v.id}>{inverterName(p.d,i)}</option>)}
      </select></label>
      <Bundle {...p} key={inverter} inverter={inverter}/>
    </>}
  </details>
}

function Bundle({d,change,spatial,inverter,select}:Props){
  const runs=useMemo(()=>roofLeads(d,candidates(d)).filter(c=>!c.from&&d.strings.some(s=>s.id===c.stringId&&s.inverter===inverter&&!s.combiner)),[d,inverter]);
  const available=runs.filter(c=>!trayFor(d,c));
  const [keys,setKeys]=useState(()=>available.map(trayKey));
  const selected=available.filter(c=>keys.includes(trayKey(c)));
  const [earth,include]=useState(d.cableFit?.inverter===inverter);
  const allowEarth=!!d.structures?.length&&(!d.cableFit?.inverter||d.cableFit.inverter===inverter);
  const withEarth=allowEarth&&earth;
  const [points,mark]=useState<Point[]>([]),[hover,aim]=useState<Point>();
  const [drawing,draw]=useState(false),[message,report]=useState('');
  const [radius,reach]=useState(50);
  const minimum=minimumWidth(selected.length+(withEarth?2:0));
  const [sleeve,setSleeve]=useState(0);
  const mounted=d.inverters.find(v=>v.id===inverter)?.wallMount;
  const [width,size]=useState(0);
  const view=drawing?drawingView(spatial):undefined;
  const bounds=view?.target.getBoundingClientRect();
  function finish(){draw(false);aim(undefined)}
  useEffect(()=>{
    if(!drawing)return;
    function key(e:KeyboardEvent){
      if((e.target as HTMLElement)?.closest?.('input,select,textarea,button'))return;
      e.stopImmediatePropagation();e.preventDefault();
      if(e.key==='Escape'){mark([]);finish()}
      if(e.key==='Enter')finish();
      if(e.key==='Backspace')mark(old=>old.slice(0,-1));
    }
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[drawing]);
  function point(x:number,y:number){
    const p=view?.pick(x,y);
    if(!p)return;
    const q={x:Math.round(p.x),y:Math.round(p.y)},last=points.at(-1);
    if(last){
      if(Math.abs(q.x-last.x)>Math.abs(q.y-last.y))q.y=last.y;
      else q.x=last.x;
    }
    return q;
  }
  function create(){
    try{
      const base=newTray(d,points,0);
      const tray={...base,sleeveRadiusMm:mounted?sleeve||undefined:undefined,a:points[0],b:points.at(-1)!,bends:points.slice(1,-1),widthMm:Math.max(minimum,width)};
      let next=setTray(d,tray,selected,undefined,true);
      if(withEarth){
        next={...next,cableFit:{...d.cableFit??defaults,inverter}};
        const feed=earthLinks(next).at(-1)!.feed;
        next.cableFit={...next.cableFit!,routes:[...next.cableFit?.routes?.filter(r=>r.feed!==feed)??[],{feed,points:incomingEarth(d,feed,tray.a),trayId:tray.id,reverse:false}]};
      }
      const error=earthIssue(next);
      if(error)throw Error(error);
      if(!change(next))throw Error('Check the drawing constraints before creating this tray.');
      finish();mark([]);select('');report(tray.name+' created. Pick a member cable to edit the tray.');
    }catch(e){report((e as Error).message)}
  }
  const preview=hover?[...points,hover]:points;
  return <div className="tray-editor">
    <small>Pick the collection point, then corners. End at the sleeve start or above the inverter. Existing bends after collection are replaced.</small>
    <button type="button" onClick={e=>{e.currentTarget.blur();report('');if(drawing)finish();else draw(true)}}>
      {drawing?'Finish points':'Draw roof points'}</button>
    {drawing&&!view&&<small>Wait for the drawing to load and try again.</small>}
    {view&&bounds&&createPortal(<svg aria-label="Tray point picker" style={{position:'fixed',zIndex:90,left:bounds.left,top:bounds.top,width:bounds.width,height:bounds.height,cursor:'crosshair',touchAction:'none'}}
      onPointerMove={e=>aim(point(e.clientX,e.clientY))}
      onPointerDown={e=>{
        e.preventDefault();e.stopPropagation();
        const p=point(e.clientX,e.clientY);
        if(!p)return report('Pick a roof surface.');
        if(points.length>=62)return report('Maximum 60 bends.');
        if(points.at(-1)?.x===p.x&&points.at(-1)?.y===p.y)return;
        report('');mark([...points,p]);aim(undefined);
      }}>
      <polyline fill="none" stroke="#051a26" strokeWidth="9" points={preview.map(p=>{const q=view.project(p);return q.x+','+q.y}).join(' ')}/>
      <polyline fill="none" stroke="#55efdf" strokeWidth="4" points={preview.map(p=>{const q=view.project(p);return q.x+','+q.y}).join(' ')}/>
      {points.map((p,i)=>{const q=view.project(p);return <circle key={i} cx={q.x} cy={q.y} r="6" fill="#ffca64" stroke="#152431"/>})}
    </svg>,document.body)}
    <small>{points.length} points · Enter finishes · Backspace removes last · Esc clears</small>
    <button type="button" disabled={!points.length} onClick={()=>mark(points.slice(0,-1))}>Undo point</button>
    <button type="button" onClick={()=>setKeys(available.map(trayKey))}>All leads to inverter ({available.length})</button>
    <label>Pick radius (cm)<input type="number" min={1} max={1000} value={radius} onChange={e=>reach(+e.target.value)}/></label>
    <button type="button" disabled={!points.length} onClick={()=>setKeys(available.filter(c=>nearestRun(c.path,points[0]).distance<=radius).map(trayKey))}>Select near first point</button>
    <fieldset><legend>{selected.length} DC leads selected</legend>
      {available.map(c=><label key={trayKey(c)}><input type="checkbox" checked={keys.includes(trayKey(c))} onChange={e=>setKeys(e.target.checked?[...keys,trayKey(c)]:keys.filter(k=>k!==trayKey(c)))}/>{c.name}</label>)}
    </fieldset>
    {runs.length>available.length&&<small>{runs.length-available.length} leads already in trays. Remove them from those trays to reassign.</small>}
    {allowEarth&&<label><input type="checkbox" checked={earth} onChange={e=>include(e.target.checked)}/>Include final earth cable</label>}
    <label>Shared width (mm)<input type="number" min={minimum} max={2000} value={width||minimum} onChange={e=>size(+e.target.value)}/></label>
    <small>Applied width {Math.max(minimum,width)} mm · Includes space for the selected cables.</small>
    {mounted&&<InverterSleeve d={d} leads={selected} earth={withEarth} radius={sleeve} set={setSleeve}/>}
    <button type="button" disabled={!Number.isFinite(sleeve)||!selected.length||selected.length>32||points.length<2} onClick={create}>Create inverter tray</button>
    {message&&<small role="status">{message}</small>}
  </div>
}
