import {useRef,useState} from 'react';
import type {Scene,V} from '../../../../api/src/drawings/solar';
import {Annual,useAnnual} from './Annual';
import {Building} from './Building';
import type {Cut,Director,Status} from './director';
import type {StudyProps} from './SolarStudy';
import './studio3d.css';

const tabs=['Building','Views','Energy','Present'] as const;
export function useStudio({d,input}:StudyProps){
  const engine=useRef<Director>();
  const [tab,open]=useState<typeof tabs[number]>();
  const [cut,clip]=useState<Cut>({axis:'None',at:0,flip:false});
  const [walk,enter]=useState(false),[eye,height]=useState(1.65);
  const [status,report]=useState<Status>({mode:'idle',message:''});
  const annual=useAnnual(d,input);
  const busy=status.mode!=='idle';
  function close(){
    enter(false);open(undefined);
    if(cut.axis!=='None')clip({axis:'None',at:0,flip:false});
    annual.show(undefined);
  }
  return {engine,tab,open,close,walk,enter,eye,height,cut,clip,status,report,annual,busy};
}
export type StudioState=ReturnType<typeof useStudio>;
function ViewControls({studio:s,model,orient}:{studio:StudioState;model:Scene;orient:(v:string)=>void}){
  const {cut,clip,walk,eye,enter}=s;
  const points=[...model.solids,...model.panels].flatMap(o=>o.top);
  const range=(axis:Cut['axis'])=>{
    const values=points.map(p=>axis==='X'?p.x:axis==='Y'?-p.y:p.z);
    if(axis==='Z')values.push(model.solids[0].base,1.25);
    return [Math.min(...values),Math.max(...values)];
  };
  const [a,b]=range(cut.axis);
  return <>
    <h3>Orthographic elevations</h3>
    <div className="sun-pair">{['North','South','East','West'].map(k=>
      <button key={k} onClick={()=>{enter(false);orient(k+' elevation');}}>{k} elevation</button>)}</div>
    <h3>Section cut</h3>
    <label>Cut axis<select value={cut.axis} onChange={e=>{
      const axis=e.target.value as Cut['axis'],[min,max]=range(axis);
      clip({axis,at:+((min+max)/2).toFixed(3),flip:false});
    }}><option>None</option><option value="X">X · across roof</option><option value="Y">Y · along roof</option>
      <option value="Z">Z · horizontal</option></select></label>
    {cut.axis!=='None'&&<><label>Section position (m)<input type="number" min={a} max={b} step="any"
      value={cut.at} onChange={e=>clip({...cut,at:+e.target.value})}/></label>
      <input aria-label="Slide section" type="range" min={a} max={b} step=".005" value={cut.at} onChange={e=>clip({...cut,at:+e.target.value})}/>
      <div className="sun-actions"><button aria-pressed={cut.flip} onClick={()=>clip({...cut,flip:!cut.flip})}>Reverse cut</button>
      <button onClick={()=>clip({...cut,axis:'None'})}>Clear cut</button></div></>}
    <p>X and Y follow the plan. Z is measured from the main deck. Ground is {model.solids[0].base.toFixed(2)} m.</p>
    <h3>Walkthrough</h3>
    <button className="sun-primary" aria-pressed={walk} onClick={()=>enter(!walk)}>{walk?'Exit walkthrough':'Start walkthrough'}</button>
    {walk&&<>
      <label>Eye height · {eye.toFixed(2)} m<input type="range" min=".3" max="3" step=".05" value={eye} onChange={e=>s.height(+e.target.value)}/></label>
      <div className="sun-pair">{['Forward','Back','Left','Right'].map((k,i)=>
        <button key={k} onClick={()=>s.engine.current?.step([.5,-.5,0,0][i],[0,0,-.5,.5][i])}>{k}</button>)}</div>
      <p>Click the scene and use WASD or arrow keys. Drag to look around and scroll to move. Esc exits. The camera follows roof levels and passes through objects.</p>
    </>}
  </>;
}
function Present({studio:s,directions,pathReady,prepare}:{studio:StudioState;directions:V[];pathReady:boolean;prepare:()=>void}){
  const [style,set]=useState<'Orbit'|'Daylight'>('Orbit'),[duration,seconds]=useState(12),[width,size]=useState(1280);
  function play(record:boolean){
    prepare();
    requestAnimationFrame(()=>s.engine.current?.tour(record,duration,directions,style,width));
  }
  return <>
    <h3>Rendered image</h3>
    <p>Save the current camera and section without interface controls.</p>
    <div className="sun-pair">{[2048,3840].map(w=><button key={w} onClick={()=>s.engine.current?.still(w)}>PNG · {w} px</button>)}</div>
    <h3>Customer presentation</h3>
    <label>Camera sequence<select value={style} onChange={e=>set(e.target.value as typeof style)}>
      <option value="Orbit">Orbit · current sunlight</option>
      <option value="Daylight" disabled={!pathReady}>Orbit · sunrise to sunset</option>
    </select></label>
    {!pathReady&&<small>Set site time and location for a daylight tour.</small>}
    <div className="sun-pair">
      <label>Duration<select value={duration} onChange={e=>seconds(+e.target.value)}>
        {[6,12,20,30,60].map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label>
      <label>Video size<select value={width} onChange={e=>size(+e.target.value)}>
        <option value={1280}>HD · 720p</option><option value={1920}>Full HD · 1080p</option></select></label>
    </div>
    <p>Keep this tab visible during capture. Your browser saves WebM or MP4. Annual maps and section cuts stay visible.</p>
    <div className="sun-pair"><button onClick={()=>play(false)}>Play tour</button><button className="sun-primary" onClick={()=>play(true)}>Save video</button></div>
  </>;
}
export function Studio({studio:s,model,orient,directions,prepare,analysis,...p}:StudyProps&{studio:StudioState;model:Scene;orient:(v:string)=>void;
  directions:V[];prepare:()=>void;analysis:()=>void;selected:string[];change:(d:StudyProps['d'])=>boolean}){
  return <div className="study-studio">
    <fieldset disabled={s.busy}>
      <div className="studio-tabs">{tabs.map(t=><button key={t} aria-pressed={s.tab===t} onClick={()=>{if(t!=='Views')s.enter(false);s.open(t);}}>{t}</button>)}</div>
      {s.tab==='Building'&&<Building d={p.d} change={p.change} disabled={p.readOnly||p.saving}/>}
      {s.tab==='Views'&&<ViewControls studio={s} model={model} orient={orient}/>}
      {s.tab==='Energy'&&<Annual annual={s.annual} input={p.input} selected={p.selected} analysis={analysis}/>}
      {s.tab==='Present'&&<Present studio={s} directions={directions} pathReady={directions.length>0} prepare={prepare}/>}
    </fieldset>
    {s.status.message&&<p role="status">{s.status.message} {s.status.progress!=null?s.status.progress+'%':''}</p>}
    {s.busy&&<button onClick={()=>s.engine.current?.cancel()}>Stop presentation</button>}
    {!s.busy&&<button className="studio-back" onClick={s.close}>← Object properties</button>}
  </div>;
}
