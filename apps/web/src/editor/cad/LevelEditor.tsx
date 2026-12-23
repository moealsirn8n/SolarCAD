import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {world} from '../../../../api/src/drawings/rotation';
import {mainOutline,type Region} from '../../../../api/src/drawings/geometry';
import {uid,type Drawing,type Point} from '../model';
import {chosenFrames} from '../layout/spacing';
import {fillLevel,styleFrames,styles} from '../layout/levelLayout';
import {wallLevels} from './roofWalls';
import {PlanLayers} from './import/PlanLayers';
import {boundsOf,conflicts,corners,editLevel,heading,levelBox,moveToLevel,panelShapes,planOutlines,selectedOutline} from './levels';
import './levels.css';

type Props={start:LevelStart;d:Drawing;selected:string[];locks:string[];lock:(ids:string[])=>void;hidden:Set<string>;hide:(ids:Set<string>)=>void;
  change:(d:Drawing)=>boolean;close:(ids?:string[])=>void};
const actions=['Dimensions','Raise area','Move panels','Fill roof','Fit row','Structures'] as const;
type Action=typeof actions[number];
export type LevelStart={action:Exclude<Action,'Structures'>;tool?:never}|{action:'Structures';tool:'Preset'|'Match'|'Align'};
const coords=(points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');
const round=(n:number)=>+n.toFixed(4);
const instructions:Record<Action,string>={
  Dimensions:'Choose a level to review its outline and dimensions. Changes keep the first corner fixed.',
  'Raise area':'Pick panels, draw around an area or choose a closed outline from the imported plan.',
  'Move panels':'Pick panels and choose a destination. Attached frames move together. Offsets start at the centre of the destination.',
  'Fill roof':'Review the new rows in teal. The layout skips roof steps, equipment, obstacles and setbacks.',
  'Fit row':'Pick the start and end of the row centreline. The first point marks the end of the first panel.',
  Structures:'Pick framed panels to select structures. Review changes in the plan before applying.'
};
export function LevelEditor({start,d,selected,locks,lock,hidden,hide,change,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current!;node.showModal();return ()=>node.close();},[]);
  const levels=useMemo(()=>wallLevels(d.roof),[d]),shapes=useMemo(()=>panelShapes(d),[d]);
  const candidates=useMemo(()=>planOutlines(d),[d]);
  const [levelId,choose]=useState(levels.find(l=>selected.includes(l.id))?.id??
    shapes.find(s=>selected.includes(s.p.id)||s.frame&&selected.includes(s.frame.id))?.level??'deck');
  const level=levels.find(l=>l.id===levelId)!;
  const [ids,pick]=useState(selected);
  const [action,mode]=useState<Action>(start.action);
  const [tool,setTool]=useState<string>(start.tool??'Panels'),[points,draw]=useState<Point[]>([]);
  const [candidate,trace]=useState(0),[kind,feature]=useState<Region['kind']>('Roof face');
  const [newId]=useState(uid),[padding,pad]=useState(20),[rise,lift]=useState(4);
  const [name,rename]=useState('Top roof'),[height,setHeight]=useState<number>();
  const [width,setWidth]=useState<number>(),[depth,setDepth]=useState<number>();
  const [x,setX]=useState(0),[y,setY]=useState(0),[error,fail]=useState('');
  const [options,set]=useState({gap:10,landscape:false,style:0,posts:false,tilt:0,clearance:15});
  const [source,copy]=useState(''),[perp,perpendicular]=useState(false);
  const [paper,show]=useState(true);
  const raising=action==='Raise area',editing=action==='Dimensions',structure=action==='Structures';
  const filling=action==='Fill roof'||action==='Fit row',aligning=structure&&tool==='Align';
  const drawing=raising&&(tool==='Rectangle'||tool==='Trace')||action==='Fit row'||aligning;
  const frames=chosenFrames(d,ids),chosen=new Set([...ids,...frames.map(s=>s.id)]);
  const selectedCount=shapes.filter(({p})=>chosen.has(p.id)||chosen.has(p.structureId??'')).length;
  const host=d.roof.regions?.find(r=>r.id===levelId);
  const originalHeight=host?host.height/100:d.roof.buildingHeightM??.45;
  const preview=useMemo(()=>{
    let next:Drawing|undefined,outline:Point[]|undefined,box:ReturnType<typeof levelBox>|undefined,warning='';
    let hits=new Set<string>();
    try{
      if(raising||editing){
        if(raising&&host?.detached)throw Error('Choose the main roof or an attached level.');
        if(raising&&host?.tilt)throw Error('Choose a flat base for this raised area.');
        outline=editing?level.points:tool==='Panels'?selectedOutline(d,ids,padding):
          tool==='CAD'?candidates[candidate].points:tool==='Rectangle'&&points.length===2?corners(boundsOf(points)):points;
        if(outline.length<3)throw Error(tool==='Rectangle'?'Pick two opposite corners.':'Pick at least three corners.');
        box=levelBox(outline);
        if(width!==undefined||depth!==undefined){
          if((width??1)<=0||(depth??1)<=0)throw Error('Use positive dimensions.');
          outline=box.resize(width===undefined?box.w:width*100,depth===undefined?box.h:depth*100);
        }
        const cm=raising?rise*100+(kind==='Roof face'?level.z*100:0):(height??originalHeight)*100;
        if(raising&&rise<=0)throw Error('Enter a positive added height.');
        next=editLevel(d,raising?newId:levelId,outline,cm,raising?name:host?.name??'Main roof',raising?kind:'Roof face');
        hits=conflicts(d,next);
        if(hits.size)warning='Check '+hits.size+' highlighted panels. Keep each panel and frame on one level and clear of restricted areas.';
      }else if(filling){
        if(action==='Fit row'&&points.length<2)throw Error('Pick two points for the row.');
        next=fillLevel(d,levelId,points,options);
      }else if(structure){
        if(aligning&&points.length<2)throw Error('Pick the two ends of any roof edge or drawing line.');
        if(tool==='Match'&&!source)throw Error('Choose the source structure.');
        next=styleFrames(d,frames,options,tool==='Match'?d.structures?.find(s=>s.id===source):undefined,
          aligning?heading(points)+(perp?90:0):undefined);
      }else next=moveToLevel(d,ids,level.id,{x:x*100,y:y*100});
    }catch(e){warning=(e as Error).message;}
    return {next,outline,box,warning,hits};
  },[action,d,level,tool,ids,padding,points,height,width,depth,rise,kind,name,x,y,candidate,source,options,perp]);
  const {next,outline,box,warning,hits}=preview;
  const after=useMemo(()=>next?panelShapes(next):shapes,[next,shapes]);
  const count=after.filter(s=>s.level===(raising?newId:levelId)).length;
  const bounds=boundsOf([...mainOutline(d.roof),...levels.flatMap(l=>l.points)]);
  const margin=Math.max(bounds.w,bounds.h)*.06;
  function reset(){
    draw([]);setWidth(undefined);setDepth(undefined);setHeight(undefined);fail('');
  }
  function number(label:string,value:number,setValue:(v:number)=>void,min=0){
    return <label>{label}<input type="number" step="any" min={min} value={Number.isFinite(value)?value:''}
      onChange={e=>{setValue(e.target.value===''?NaN:e.target.valueAsNumber);fail('');}}/></label>;
  }
  function tools(names:string[]){
    return <div className="level-switch">{names.map(t=><button key={t} aria-pressed={tool===t} onClick={()=>{
      reset();setTool(t);feature(t==='CAD'?candidates[candidate].kind:'Roof face');
    }}>{t}</button>)}</div>;
  }
  const picked=(p:{id:string;structureId?:string})=>chosen.has(p.id)||!!p.structureId&&chosen.has(p.structureId);
  function pickPanel(id:string,frame?:string){
    const group=shapes.filter(s=>frame?s.p.structureId===frame:s.p.id===id).map(s=>s.p.id);
    const rest=ids.filter(k=>!group.includes(k)&&k!==frame);
    pick(chosen.has(id)||frame&&chosen.has(frame)?rest:[...rest,...group]);
    setWidth(undefined);setDepth(undefined);fail('');
  }
  const newFrames=next?.structures?.filter(s=>!d.structures?.some(f=>f.id===s.id)||structure&&chosen.has(s.id))??[];
  const columns=newFrames.flatMap(f=>f.postLayout?.posts.map(p=>world({x:f.x+p.x*f.w,y:f.y+p.y*f.h},f))??[]);
  const locked=locks.includes(levelId);
  return createPortal(<dialog ref={dialog} className="level-editor" aria-label="Roof levels and panels"
    onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();close();}
    }}>
    <header><strong>Roof levels and panels</strong><button aria-label="Close roof levels" onClick={()=>close()}>×</button></header>
    <nav>{actions.map(a=><button key={a} aria-pressed={action===a} onClick={()=>{
      reset();mode(a);setTool(a==='Structures'?'Preset':'Panels');feature('Roof face');
    }}>{a}</button>)}</nav>
    <div className="level-body">
      <section>
        <svg aria-label="Roof plan preview" viewBox={[bounds.x-margin,bounds.y-margin,bounds.w+margin*2,bounds.h+margin*2].join(' ')}
          style={{cursor:drawing?'crosshair':'default'}} onClick={event=>{
            if(!drawing)return;
            const svg=event.currentTarget,p=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
            const vertices=levels.flatMap(l=>l.points);
            if(aligning||tool==='Trace'){
              for(const layer of d.roofPlan?.layers??[])if(paper&&!layer.hidden)
                for(const path of layer.paths)if(!path.text)vertices.push(...path.points);
            }
            let distance=margin/6,near:Point|undefined;
            for(const q of vertices){
              const gap=Math.hypot(q.x-p.x,q.y-p.y);
              if(gap<distance){distance=gap;near=q;}
            }
            const point=near??{x:round(p.x),y:round(p.y)};
            if(points.length===1&&Math.hypot(points[0].x-point.x,points[0].y-point.y)<.1)return;
            draw([...(tool==='Trace'||points.length<2?points:[]),point]);setWidth(undefined);setDepth(undefined);fail('');
          }}>
          {paper&&d.roofPlan&&<PlanLayers plan={d.roofPlan}/>}
          {levels.map(l=><polygon key={l.id} points={coords(l.points)} fill={levelId===l.id?'#2ba99724':'#46769d1a'}
            stroke={levelId===l.id?'#68e6d4':'#879db1'} strokeWidth={margin/35}/>)}
          {d.roof.regions?.filter(r=>r.kind!=='Roof face').map(r=><polygon key={r.id} points={coords(r.points)} fill="#df975a88" stroke="#edb47a"/>)}
          {outline&&outline.length>=3&&<polygon points={coords(outline)} fill="#34d3a82a" stroke="#ffce74" strokeWidth={margin/24}/>}
          {after.map(({p,points,level},i)=>{
            const active=raising?level===newId||tool==='Panels'&&picked(p)&&!next:filling?i>=d.panels.length:editing?level===levelId:picked(p);
            const selectable=!drawing&&!editing&&!filling;
            return <polygon key={p.id} points={coords(points)} data-panel={i+1}
              fill={hits.has(p.id)?'#f36b55':active?'#26c8b1':'#416989'} stroke="#0c2137" strokeWidth={margin/45}
              style={{cursor:selectable?'pointer':undefined}} onClick={()=>{if(selectable)pickPanel(p.id,p.structureId);}}/>;
          })}
          {columns.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={margin/13} fill="#ffce74" stroke="#142838"/>)}
          {drawing&&<>{tool!=='Rectangle'&&<polyline points={coords(points)} stroke="#ffce74" strokeWidth={margin/26} fill="none"/>}
            {points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={margin/12} fill="#ffce74"/>)}</>}
        </svg>
        <div><span>{filling?after.length-shapes.length+' new panels':raising&&kind==='Roof face'?count+' raised · '+(after.length-count)+' unchanged':count+' on this level'} · {after.length} total</span>
          {d.roofPlan&&<button onClick={()=>show(!paper)}>{paper?'Hide':'Show'} drawing</button>}</div>
      </section>
      <aside>
        <label>{raising?'Raise from':action==='Move panels'?'Move to':'Roof level'}<select value={levelId} onChange={e=>{reset();choose(e.target.value);}}>
          {levels.map(l=><option key={l.id} value={l.id}>{l.label==='Top roof · Top roof'?'Top roof':l.label} · {shapes.filter(s=>s.level===l.id).length} panels</option>)}</select></label>
        <small>Ground 0 m · {round((d.roof.buildingHeightM??.45)+level.z)} m above ground</small>
        {editing&&<div className="level-switch">
          <button onClick={()=>{
            const set=new Set(hidden),members=[level.id,...shapes.filter(s=>s.level===levelId).flatMap(s=>[s.p.id,s.frame?.id??s.p.id]),
              ...d.roof.regions?.filter(r=>r.wallSupport===level.id).map(r=>r.id)??[]];
            for(const id of members)hidden.has(level.id)?set.delete(id):set.add(id);
            hide(set);
          }}>{hidden.has(levelId)?'Show level':'Hide level'}</button>
          <button onClick={()=>lock(locked?locks.filter(id=>id!==levelId):[...locks,levelId])}>{locked?'Unlock outline':'Lock outline'}</button>
        </div>}
        <p>{instructions[action]}</p>
        {raising&&tools(['Panels','Rectangle','Trace',...candidates.length?['CAD']:[]])}
        {structure&&tools(['Preset','Match','Align'])}
        {drawing&&<div className="level-switch"><button disabled={!points.length} onClick={()=>draw(points.slice(0,-1))}>Undo point</button><button onClick={reset}>Clear points</button></div>}
        {aligning&&<label><input type="checkbox" checked={perp} onChange={e=>perpendicular(e.target.checked)}/> Perpendicular to edge</label>}
        {raising&&tool==='CAD'&&<>
          <label>Closed CAD outline<select value={candidate} onChange={e=>{reset();trace(+e.target.value);feature(candidates[+e.target.value].kind);}}>
            {candidates.map((c,i)=><option key={i} value={i}>{i+1} · {c.label}</option>)}</select></label>
          <label>Use as<select value={kind} onChange={e=>feature(e.target.value as Region['kind'])}>
            <option>Roof face</option><option value="Parapet">Wall</option><option value="Obstacle">Stairs or obstacle</option></select></label>
        </>}
        {(raising&&tool==='Panels'||structure||action==='Move panels')&&<div className="level-switch"><span>{selectedCount} selected</span>
          <button onClick={()=>{reset();pick(shapes.map(s=>s.p.id));}}>All</button><button onClick={()=>{reset();pick([]);}}>Clear</button></div>}
        {raising&&tool==='Panels'&&number('Border around panels (cm)',padding,v=>{pad(v);setWidth(undefined);setDepth(undefined);})}
        {raising&&<label>Name<input maxLength={60} value={name} onChange={e=>rename(e.target.value)}/></label>}
        {box&&<div className="level-pair">{number('Width (m)',width??round(box.w/100),setWidth)}{number('Depth (m)',depth??round(box.h/100),setDepth)}</div>}
        {editing&&number(!host||host.detached?'Building height (m)':'Above main roof (m)',height??originalHeight,setHeight)}
        {raising&&number('Added height (m)',rise,lift)}
        {action==='Move panels'&&<div className="level-pair">{number('X offset (m)',x,setX,-100)}{number('Y offset (m)',y,setY,-100)}</div>}
        {structure&&tool==='Match'&&<label>Copy tilt, rotation and spacing from<select value={source} onChange={e=>copy(e.target.value)}>
          <option value="">Choose structure</option>{d.structures?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        {filling&&<div className="level-pair"><label>Orientation<select value={+options.landscape} onChange={e=>set({...options,landscape:!!+e.target.value})}>
          <option value="0">Portrait</option><option value="1">Landscape</option></select></label>
          {number('Spacing (cm)',options.gap,gap=>set({...options,gap}))}</div>}
        {(filling||structure&&tool==='Preset')&&<>
          <label>Mounting preset<select value={options.style} onChange={e=>{
            const style=+e.target.value;set({...options,style,tilt:styles[style].tilt,clearance:styles[style].clearanceCm});
          }}>{styles.map((s,i)=><option key={s.name} value={i}>{s.name}</option>)}</select></label>
          <div className="level-pair">{number('Tilt (°)',options.tilt,tilt=>set({...options,tilt}))}
            {number('Clearance (cm)',options.clearance,clearance=>set({...options,clearance}),5)}</div>
          <label><input type="checkbox" checked={options.posts} onChange={e=>set({...options,posts:e.target.checked})}/> Suggest column positions</label>
          {options.posts&&<small>{columns.length} proposed columns in gold. Review supports and loads with a structural engineer.</small>}
        </>}
        {(error||warning)&&<p role="status">{error||warning}</p>}
      </aside>
    </div>
    <footer><small>{editing?'Visibility and outline locks apply to this session.':raising?'Check the gold outline before applying.':'Review the teal panels before applying.'}</small>
      <button onClick={()=>close()}>Cancel</button>
      <button disabled={!!warning||!next||editing&&locked} onClick={()=>{
        if(next&&change(next))close(filling?next.panels.slice(d.panels.length).map(p=>p.id):raising?[newId]:ids);
        else fail('Check the level locks and equipment mounts before applying.');
      }}>{raising?kind==='Roof face'?'Raise area':'Add feature':filling?'Add '+(after.length-shapes.length)+' panels':editing?'Apply dimensions':'Apply changes'}</button>
    </footer>
  </dialog>,document.body);
}
