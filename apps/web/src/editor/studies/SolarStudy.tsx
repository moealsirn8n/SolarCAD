import {equipmentName} from '../model';
import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {buildScene,shade,solarPosition,type Location} from '../../../../api/src/drawings/solar';
import {example,type Inputs} from '../../../../api/src/drawings/yield';
import {call} from '../../session';
import type {CableChoice} from '../electrical/CableSection';
import type {Spacing} from '../electrical/CableSpacing';
import {FrameHeight,type HeightPreview} from './FrameHeight';
import {FeatureControls} from '../cad/FeatureControls';
import {isFeature} from '../cad/features';
import {AssemblyControls} from '../layout/AssemblyControls';
import {mountingKinds} from '../layout/structures';
import {measureFramePosts,measurePosts} from './columnHeights';
import {ColumnEditor} from './ColumnEditor';
import {mountBays,type MountView} from './mountGeometry';
import {PanelOffset} from '../cad/PanelOffset';
import {expand} from '../cad/cad';
import type {Drawing} from '../model';
import {RowTilt,GroupPicker,SelectedTilt,focusTilt} from '../layout/RowTilt';
import './study.css';

const Analysis=lazy(()=>import('./Analysis').then(m=>({default:m.Analysis})));
const SiteCableInspector=lazy(()=>import('./SiteCableInspector'));
const ThreeSite=lazy(()=>import('./ThreeSite'));
export type StudyProps={
  d:Drawing;id:string;version:number;dirty:boolean;readOnly:boolean;saving:boolean;save:()=>void;
  input:Inputs;update:(i:Inputs)=>void;
};
type Props=StudyProps&{featureEdits:ReturnType<typeof import('../cad/featureEdits').useFeatureEdits>;analysis:boolean;spacing:Spacing;step:number;message:(text:string)=>void;selected:string[];select:(ids:string[])=>void;change:(d:Drawing)=>boolean;switchView:(analysis:boolean)=>void};
export function useStudy(d:Drawing){
  const [input,update]=useState(()=>example());
  const [origin,mark]=useState('Example coordinates');
  useEffect(()=>{
    const ac=d.inverters.length*(d.ratings?.acKw??10);
    update(p=>({...p,ac:ac||10}));
  },[d.inverters.length,d.ratings?.acKw]);
  useEffect(()=>{
    if(!d.site)return;
    let active=true;
    mark('Loading site…');
    call<{site:{data:Location}}>('locations/'+d.site).then(({site:{data}})=>{
      if(!active)return;
      if(data.latitude==null||data.longitude==null){mark('No site coordinates · example');return;}
      const {latitude,longitude,timezone}=data;
      update(p=>({...p,latitude,longitude,timezone:timezone??''}));mark('Project location');
    }).catch(()=>{if(active)mark('Site unavailable · example');});
    return ()=>{active=false;};
  },[d.site]);
  return {input,origin,update:(p:Inputs)=>{
    if(p.latitude!==input.latitude||p.longitude!==input.longitude||p.timezone!==input.timezone)mark('Custom coordinates');
    update(p);
  }};
}
export function validZone(value:string){
  if(!value?.trim())return false;
  try{new Intl.DateTimeFormat('en',{timeZone:value.trim()});return true;}catch{return false;}
}
export function Geo({input:i,update}:Pick<StudyProps,'input'|'update'>){
  const valid=validZone(i.timezone);
  return <div className="sun-pair">
    <label>Latitude<input type="number" step="any" min="-90" max="90" value={Number.isFinite(i.latitude)?i.latitude:''} onChange={e=>update({...i,latitude:e.target.valueAsNumber})}/></label>
    <label>Longitude<input type="number" step="any" min="-180" max="180" value={Number.isFinite(i.longitude)?i.longitude:''} onChange={e=>update({...i,longitude:e.target.valueAsNumber})}/></label>
    <label className="wide">Time zone<input list="study-zones" required aria-invalid={!valid}
      aria-describedby={valid?undefined:'study-zone-help'} placeholder="e.g. Asia/Dubai"
      value={i.timezone} onChange={e=>update({...i,timezone:e.target.value})}/></label>
    {!valid&&<small className="wide" role="alert" id="study-zone-help">Choose the site time zone to calculate sun position and energy.</small>}
    <datalist id="study-zones">{['UTC',...Intl.supportedValuesOf('timeZone')].map(t=><option key={t} value={t}/>)}</datalist>
  </div>;
}
function usePosition(i:Inputs,date:string,time:number,north:number){
  return useMemo(()=>{
    if(!date||!validZone(i.timezone)||!(Math.abs(i.latitude)<=90&&Math.abs(i.longitude)<=180))return;
    try{const s=solarPosition({...i,timezone:i.timezone.trim()},date,time,north);if(s.valid)return s;}catch{return;}
  },[i.latitude,i.longitude,i.timezone,date,time,north]);
}
export function SolarStudy(props:Props&{origin:string}){
  const {input,update,d,selected,select,readOnly,change}=props;
  const [perspective,project]=useState(true),[pose,orient]=useState('Iso'),[reset,fit]=useState(0);
  const heightPreview:HeightPreview=useRef(undefined);
  const [mountView,showMount]=useState<MountView>('Solid');
  const [focus,focusPanels]=useState(0);
  const inspector=useRef<HTMLElement>(null);
  const [choice,pick]=useState<CableChoice>();
  const [filter,setFilter]=useState('');
  const circuit=d.strings.some(s=>s.id===filter)?filter:'';
  const [mode,setMode]=useState<'orbit'|'box'|'cable'>('orbit');
  const boxSelect=mode==='box',editCables=mode==='cable'&&!readOnly&&!!d.strings.length;
  useEffect(()=>{
    if(inspector.current)inspector.current.scrollTop=0;
  },[mode,choice,props.analysis,props.featureEdits.active?.id]);
  const [wiring,showWiring]=useState(true);
  const [heat,map]=useState(false),[time,hour]=useState(900),[playing,play]=useState(false);
  const [date,day]=useState(()=>new Date().toLocaleDateString('sv-SE'));
  const model=useMemo(()=>{
    const m=buildScene(d);
    if(!input.obstacles)m.solids=m.solids.filter(s=>s.kind!=='Obstacle'&&s.kind!=='Parapet');
    return m;
  },[d,input.obstacles]);
  const bays=useMemo(()=>mountBays(model,new Map(d.structures?.map(f=>[f.id,f.kind]))),[model,d.structures]);
  const sun=usePosition(input,date,time,model.north);
  const fractions=useMemo(()=>sun?shade(model,sun.direction,true,5):model.panels.map(()=>0),[sun,model]);
  const [pathVisible,setPathVisible]=useState(false);
  const path=useMemo(()=>{
    const samples=[];
    if(!date||!validZone(input.timezone)||!(Math.abs(input.latitude)<=90&&Math.abs(input.longitude)<=180))return [];
    const location={...input,timezone:input.timezone.trim()};
    for(let t=0;t<1440;t+=10){
      const sample=solarPosition(location,date,t,model.north);
      if(sample.valid&&sample.elevation>0)samples.push({time:t,direction:sample.direction});
    }
    return samples;
  },[date,input.latitude,input.longitude,input.timezone,model.north]);
  const directions=useMemo(()=>path.map(v=>v.direction),[path]);
  const zoneMissing=!validZone(input.timezone);
  const nearDubai=input.latitude>=24.6&&input.latitude<=25.5&&input.longitude>=54.8&&input.longitude<=55.8;
  const canPlay=!!sun&&!!path.length;
  useEffect(()=>{
    if(!canPlay||props.analysis){play(false);return;}
    if(playing){
      const timer=setInterval(()=>hour(n=>path.find(v=>v.time>n)?.time??path[0].time),210);
      return ()=>clearInterval(timer);
    }
  },[playing,props.analysis,path,canPlay]);
  if(props.analysis)return <Suspense fallback={<p>Opening analysis…</p>}><Analysis {...props}/></Suspense>;
  const mounts=new Set(selected);
  const mounted=d.panels.filter(p=>p.structureId&&mounts.has(p.structureId)).map(p=>p.id);
  const grouped=expand(d,mounted.length?[...selected.filter(id=>!d.structures?.some(s=>s.id===id)),...mounted]:selected);
  const selectedIds=new Set(grouped);
  const choose=(ids:string[])=>{
    if(editCables)setMode('orbit');
    select(expand(d,ids));
  };
  const index=model.panels.findIndex(p=>selectedIds.has(p.id));
  const panel=model.panels[index];
  const solid=model.solids.find(r=>r.id===selected[0]);
  const reference=panel??(!selected.length||d.strings.some(s=>s.id===selected[0])?model.panels[0]:undefined);
  const mount=d.structures?.find(f=>f.id===(reference?.mount??selected[0]));
  const rowMembers=mount?d.panels.filter(p=>p.structureId===mount.id):
    reference?d.panels.filter((p,i)=>!p.structureId&&model.panels[i].surface===reference.surface):[];
  const region=d.roof.regions?.find(r=>r.id===(panel?.surface??solid?.id));
  const daylight=sun&&sun.elevation>0;
  const members=new Set(rowMembers.map(p=>p.id));
  const visiblePanels=model.panels.filter(p=>panel?selectedIds.has(p.id):members.has(p.id));
  const fixedSelection=new Set(d.structures?.filter(f=>f.positionLocked).map(f=>f.id));
  const positionLocked=visiblePanels.some(p=>p.mount&&fixedSelection.has(p.mount));
  const singleFrame=mount&&visiblePanels.every(p=>p.mount===mount.id)?mount:undefined;
  const activeFrames=new Set(visiblePanels.map(p=>p.mount));
  const heightFrames=d.structures?.filter(f=>activeFrames.has(f.id))??[];
  const supported=heightFrames.length?model.panels.filter(p=>p.mount&&activeFrames.has(p.mount)):visiblePanels;
  const elevations=supported.flatMap(p=>p.top.map((v,i)=>v.z-p.feet[i].z));
  const targets=heightFrames.length?measureFramePosts(model,heightFrames,bays):[];
  const posts=targets.length?targets.reduce((sum,{posts})=>({rails:sum.rails+posts.rails,count:sum.count+posts.count}),
    {rails:0,count:0}):measurePosts(model,supported,new Map(),bays);
  const immutable=readOnly||props.saving||d.panels.some(p=>p.locked&&p.structureId&&activeFrames.has(p.structureId));
  const columns=!editCables&&!!targets.length&&<ColumnEditor
    key={targets.map(({frame,posts})=>[frame.id,frame.plane,posts.low,posts.high,posts.count].join('/')).join(',')}
    drawing={d} targets={targets} disabled={immutable} change={change}/>;
  const n=panel?.normal??solid?.normal;
  const clock=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
  function edit(obj:{id:string;tilt:number;azimuth:number;height?:number},k:'tilt'|'azimuth'|'height',label:string,max:number){
    return <label>{label}<input type="number" step="any" min="0" max={max} key={obj.id+k+obj[k]} defaultValue={obj[k]} disabled={readOnly} onBlur={ev=>{
      const el=ev.target;
      if(!el.validity.valid||!el.value){el.value=String(obj[k]);return;}
      const val=el.valueAsNumber;
      if(val===obj[k])return;
      if(obj===mount)change({...d,structures:d.structures?.map(f=>f.id===obj.id?{...f,[k]:val}:f)});
      else change({...d,roof:{...d.roof,regions:d.roof.regions?.map(r=>r.id===obj.id?{...r,[k]:val}:r)}});
    }} onKeyDown={ev=>{if(ev.key==='Enter')ev.currentTarget.blur();}}/></label>;
  }
  const cabinet=model.inverters.find(i=>i.id===selected[0]);
  const parts=[...model.panels,...model.inverters,...model.solids.filter(s=>s.kind!=='Deck'),...d.structures??[]];
  return <section className="study spatial">
    <div className="sun-bar">
      <button aria-pressed={!boxSelect&&!editCables} onClick={()=>setMode('orbit')}>Orbit</button>
      <button aria-pressed={boxSelect} onClick={()=>setMode('box')}>Box select</button>
      <button disabled={!d.panels.length} onClick={()=>{if(editCables)setMode('orbit');if(!rowMembers.length)choose([d.panels[0].id]);focusTilt();}}>Tilt</button>
      {!!d.strings.length&&<button aria-pressed={editCables} disabled={readOnly} title="Drag a wire section to align with nearby cables. Hold Alt to bypass alignment."
        onClick={()=>{setMode(editCables?'orbit':'cable');showWiring(true);if(!editCables)select([]);}}>Edit cables</button>}
      {['Iso','Top','South','East'].map(p=><button key={p} aria-pressed={pose===p} onClick={()=>{orient(p);fit(x=>x+1);}}>{p}</button>)}
      <button onClick={()=>project(!perspective)}>{perspective?'Perspective':'Orthographic'}</button>
      <button onClick={()=>{focusPanels(0);fit(x=>x+1);}}>Fit site</button>
      {!!panel&&<button onClick={()=>focusPanels(n=>n+1)}>Fit selection</button>}
      <select aria-label="Mounting view" title="Inspect panels and mounting hardware" className="mount-view" value={mountView} onChange={e=>showMount(e.target.value as MountView)}>
        {['Solid','Transparent','Supports only','Panels only'].map(view=><option key={view}>{view}</option>)}
      </select>
      <button aria-pressed={wiring} onClick={()=>{if(editCables)setMode('orbit');showWiring(!wiring);}} title="Show DC cables through panels and structures">DC wiring</button>
      {!!d.strings.length&&<select disabled={!wiring} className="sun-circuit" aria-label="3D cable visibility" value={circuit} onChange={e=>{pick(undefined);setFilter(e.target.value);}}>
        <option value="">All strings</option>
        {d.strings.map(s=><option key={s.id} value={s.id}>{s.name}{s.inverter?' · M'+s.mppt+' / P'+(s.port??1):''}</option>)}
      </select>}
      <button aria-pressed={heat} onClick={()=>map(!heat)}>Shade map</button>
      <button className="sun-primary" onClick={()=>props.switchView(true)}>Energy analysis →</button>
    </div>
    <div className="sun-board">
      <Suspense fallback={<p>Opening 3D scene…</p>}><ThreeSite heightPreview={heightPreview} mountView={mountView} focus={focus} choice={choice} pick={pick} spacing={props.spacing} editCables={editCables} circuit={circuit} boxSelect={boxSelect} drawing={d} wiring={wiring} model={model} selected={grouped} select={choose}
        readOnly={readOnly||props.saving} change={change} message={props.message} step={props.step} heat={heat} fractions={fractions}
        path={pathVisible||playing?directions:undefined} sun={sun?.direction??{x:0,y:0,z:-1}} perspective={perspective} pose={pose} reset={reset}/></Suspense>
      <div className="sun-hud" data-playing={playing&&canPlay}>{!sun?<span role="alert">
        {zoneMissing?'Set the site time zone to show sunlight and shadows.':'Check the date, coordinates and local time.'}
        {zoneMissing&&nearDubai&&<button onClick={()=>{update({...input,timezone:'Asia/Dubai'});setPathVisible(true);}}>Use Asia/Dubai</button>}
        <button onClick={()=>{
          const field=inspector.current?.querySelector<HTMLInputElement>(zoneMissing?'input[list=study-zones]':'.sun-pair input');
          field?.scrollIntoView({block:'center'});field?.focus();
        }}>Sun settings</button>
      </span>:!daylight?'Sun below horizon':<>
        <b>☀ {sun.elevation.toFixed(1)}°</b> elevation　{sun.azimuth.toFixed(1)}° azimuth　{fractions.filter(n=>n>0).length} / {model.panels.length} shaded</>}</div>
      <div className="sun-help">{heat?'Teal 0% · Red 100% beam shade · ':''}{editCables?'Double-click to break · Drag to route · Alt bypasses snap · Esc cancels':positionLocked?'Position locked · Unlock in Structure layout to move':!boxSelect&&!readOnly&&singleFrame?'Drag a structure or gap · Alt bypasses snap · Esc cancels':panel&&!readOnly?'Drag selection to move · Ctrl-click toggles · Esc cancels':boxSelect?'Drag over panel centres · Ctrl-drag adds · Ctrl-click toggles':'Drag to orbit · Ctrl-drag to select'} · Middle-drag to pan · Scroll to zoom</div>
    </div>
    <aside ref={inspector}>
      {editCables&&<Suspense fallback={null}><SiteCableInspector choice={choice} pick={pick} spacing={props.spacing} circuit={circuit}
        drawing={d} model={model} change={change} message={props.message}/></Suspense>}
      {!editCables&&<FeatureControls edits={props.featureEdits} d={d} selected={selected} select={choose} change={change} disabled={readOnly||props.saving}/>}
      {!editCables&&<AssemblyControls spatial drawing={d} selected={panel?grouped:mount?[mount.id]:[]} select={choose}
        change={change} disabled={readOnly||props.saving}/>}
      {targets.length>1&&columns}
      {!editCables&&!!heightFrames.length&&<FrameHeight
        key={heightFrames.map(s=>s.id+'/'+s.kind+'/'+s.clearanceCm).join(',')}
        drawing={d} frames={heightFrames} disabled={immutable} preview={heightPreview} change={change}/>}
      {targets.length===1&&columns}
      {!editCables&&!!elevations.length&&<details className="mount-inspect" open={mountView==='Supports only'||mountView==='Transparent'}>
        <summary>Mounting geometry · {supported.length} {supported.length===1?'module':'modules'}</summary>
        {singleFrame&&<label>{singleFrame.name} · Mount type
          <select aria-label="Mount type" value={singleFrame.kind} disabled={immutable}
            onChange={e=>change({...d,structures:d.structures?.map(f=>f.id===singleFrame.id?{...f,kind:e.target.value}:f)})}>
            {[...new Set([...mountingKinds,singleFrame.kind])].map(kind=><option key={kind}>{kind}</option>)}
          </select>
        </label>}
        <div className="mount-height" aria-label="Panel top above roof" aria-live="polite">
          <span>Low edge<b>{+(Math.min(...elevations)*100).toFixed(2)} cm</b></span>
          <span>High edge<b>{+(Math.max(...elevations)*100).toFixed(2)} cm</b></span>
        </div>
        <p>{singleFrame?'Frame · ':''}{posts.rails} rails · {posts.count} posts · {supported.length*4} clamps</p>
        <small>{singleFrame?'Changing the type affects the whole frame. ':''}Supports illustrate placement only. Verify hardware separately.</small>
      </details>}
      {!editCables&&<SelectedTilt d={d} model={model} selected={grouped} select={choose} readOnly={readOnly} change={change}/>}
      {!editCables&&!readOnly&&!props.saving&&panel&&!d.panels.some(p=>selectedIds.has(p.id)&&p.locked)&&
        <PanelOffset key={grouped.join('/')} drawing={d} ids={grouped} change={change} message={props.message}/>}
      <GroupPicker d={d} selected={grouped} select={choose}/>
      {!editCables&&!mount?.plane&&<RowTilt d={d} select={choose} members={rowMembers} base={mount??d.roof.regions?.find(r=>r.id===reference?.surface)}
        selected={grouped} readOnly={readOnly} change={change}/>}
      <h3>Sun position</h3>
      <p>{props.origin} · NOAA approximation</p>
      <Geo input={input} update={update}/>
      <label className="sun-check"><input type="checkbox" checked={input.obstacles} onChange={e=>update({...input,obstacles:e.target.checked})}/>Include obstacles and parapets</label>
      <p>North {model.north}° · {sun?'UTC'+(sun.offset>=0?'+':'')+sun.offset/60:'Invalid time'}</p>
      <h3>Inspect geometry</h3>
      <label>Site object<select value={panel?.id??selected[0]??''} onChange={e=>choose(e.target.value?[e.target.value]:[])}>
        <option value="">Select an object</option>{parts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {cabinet&&<p><b>{cabinet.name} · {d.ratings?.acKw??10} kW AC</b><br/>{equipmentName(d,'inverter')}<br/>{d.strings.filter(s=>s.inverter===cabinet.id).length} strings connected · illustrative cabinet</p>}
      {panel&&<p><b>{panel.watts} W · {panel.tilt}° / {panel.azimuth}°</b><br/>Center height {panel.center.z.toFixed(3)} m<br/>Beam shade {daylight?Math.round(fractions[index]*100)+'%':'—'}</p>}
      {mount&&<><h3>{mount.name}</h3><div className="sun-pair">{!mount.plane&&edit(mount,'tilt','Frame tilt (°)',90)}{edit(mount,'azimuth','Frame azimuth (°)',360)}</div></>}

      {region&&!isFeature(region)&&<><h3>{region.name}</h3><div className="sun-pair">
        {region.kind==='Roof face'&&<>{edit(region,'tilt','Slope (°)',89)}{edit(region,'azimuth','Azimuth (°)',360)}</>}
        {!['Walkway','Mounting area'].includes(region.kind)&&edit(region,'height','Height (cm)',10000)}
      </div></>}
      {n&&<details open><summary>Coordinates · metres</summary><code>{selected[0]}</code>
        <p>Normal　{[n.x,n.y,n.z].map(n=>n.toFixed(3)).join('　')}</p>
        {(panel??solid)!.top.map((q,j)=><code key={j}>{j+1}　{[q.x,q.y,q.z].map(n=>n.toFixed(3)).join('　')}</code>)}</details>}
      <p>5 × 5 samples per module. Roof faces, enabled obstacles, parapets and modules cast shadows. No terrain data.</p>
    </aside>
    <div className="sun-clock">
      <input aria-label="Sun date" type="date" value={date} onChange={e=>day(e.target.value)}/>
      <button disabled={!canPlay} title={!canPlay?'Check the date, time zone and coordinates for daylight.':'Animate daylight and shadows'}
        onClick={()=>{if(!playing){setPathVisible(true);if(!daylight)hour(path[0].time);}play(!playing);}}>{playing?'Pause':'Play day'}</button>
      <button aria-pressed={pathVisible||playing} disabled={!path.length||playing} onClick={()=>setPathVisible(!pathVisible)}>Sun path</button>
      <strong>{clock}</strong>
      <input aria-label="Local solar study time" type="range" min="0" max="1435" step="5" value={time} onChange={e=>{play(false);hour(+e.target.value)}}/>
      <span>{zoneMissing?'Time zone required':input.timezone}</span>
    </div>
  </section>;
}
