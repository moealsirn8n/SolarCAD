import {transferPanel} from '../layout/assembly';
import {CommandLine} from '../workspace/WorkspaceParts';
import {leavePanelGroup} from '../cad/panelGroups';
import {circuitPath} from '../electrical/proposal';
import {Views,type Navigation} from '../cad/Views';
import {Assembly} from '../installation/AssemblyDialog';
import type {WallPick} from '../electrical/cabinets';
import {Studio,useStudio} from './Studio';
import {equipmentName} from '../model';
import {useRoofWalls,RoofWallForm} from './RoofWalls';
import {useWallPlan,VillaWallForm} from './VillaWall';
import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {ShadeSources} from './ShadeSources';
import {buildScene,shade,solarPosition} from '../../../../api/src/drawings/solar';
import type {Inputs} from '../../../../api/src/drawings/yield';
import {validZone,type useStudy} from './useStudy';
import type {CableChoice} from '../electrical/CableSection';
import type {Spacing} from '../electrical/CableSpacing';
import {FrameHeight,type HeightPreview} from './FrameHeight';
import {FeatureControls} from '../cad/FeatureControls';
import {isFeature} from '../cad/features';
import {compass} from '../layout/FrameRotation';
import {AssemblyControls} from '../layout/AssemblyControls';
import {mountingKinds} from '../layout/structures';
import {columnSides,measureFramePosts,measurePosts} from './columnHeights';
import {ColumnEditor} from './ColumnEditor';
import {mountBays,type MountView} from './mountGeometry';
import {PanelOffset} from '../cad/PanelOffset';
import {expand} from '../cad/cad';
import type {Drawing} from '../model';
import {Icon} from '../../workspace/Appearance';
import {ContextMenu} from '../workspace/WorkspaceParts';
import {withFrameLock} from '../layout/assembly';
import {RowTilt,GroupPicker,SelectedTilt,focusTilt} from '../layout/RowTilt';
import './study.css';

const Analysis=lazy(()=>import('./Analysis').then(m=>({default:m.Analysis})));
const SiteCableInspector=lazy(()=>import('./SiteCableInspector'));
const ThreeSite=lazy(()=>import('./ThreeSite'));
import {WallMountEditor} from './WallMount';
export type StudyProps={
  d:Drawing;id:string;version:number;dirty:boolean;readOnly:boolean;saving:boolean;save:()=>void;
  input:Inputs;update:(i:Inputs)=>void;zone:ReturnType<typeof useStudy>['zone'];
};
import {Explorer,type CameraTools} from '../installation/Explorer';
const Elevation=lazy(()=>import('../installation/Elevation').then(m=>({default:m.Elevation})));
import {SpacingTools} from '../installation/SpacingTools';
import {installation,type Draft} from '../installation/geometry';
import {BoardMount} from '../electrical/BoardMount';
import {CabinetRoutes} from '../electrical/CabinetInspector';
import {isBoard} from '../electrical/cabinets';
export type StudyTarget='face'|'mount'|'assembly'|'wall'|'roofWalls'|'views'|'shade'|'compare';
type Props=StudyProps&{optimizers?:()=>void;palette?:[string,()=>void][];commands?:()=>void;initialTarget?:StudyTarget;nav:Navigation;levelHidden:Set<string>;advanced:boolean;locks:string[];setLocks:(ids:string[])=>void;clockRef:ReturnType<typeof useStudy>['clockRef'];sceneKeys:React.MutableRefObject<((action:import('../shortcuts/keys').Action)=>void)|undefined>;featureEdits:ReturnType<typeof import('../cad/featureEdits').useFeatureEdits>;analysis:boolean;spacing:Spacing;step:number;message:(text:string)=>void;selected:string[];select:(ids:string[])=>void;change:(d:Drawing)=>boolean;switchView:(analysis:boolean)=>void};
export function Geo({input:i,update,zone}:Pick<StudyProps,'input'|'update'|'zone'>){
  const valid=validZone(i.timezone);
  return <div className="sun-pair">
    <label>Latitude<input type="number" step="any" min="-90" max="90" value={Number.isFinite(i.latitude)?i.latitude:''} onChange={e=>update({...i,latitude:e.target.valueAsNumber})}/></label>
    <label>Longitude<input type="number" step="any" min="-180" max="180" value={Number.isFinite(i.longitude)?i.longitude:''} onChange={e=>update({...i,longitude:e.target.valueAsNumber})}/></label>
    <label className="wide">Time zone<input list="study-zones" required aria-invalid={!valid}
      aria-describedby={valid?undefined:'study-zone-help'} placeholder="e.g. Asia/Dubai"
      disabled={zone.loading} value={i.timezone} onChange={e=>zone.set(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/></label>
    {valid&&zone.status&&<small className="wide" role="status">{zone.status}</small>}
    {zone.error&&<small className="wide" role="alert">{zone.error} <button type="button" onClick={()=>zone.set(i.timezone)}>Retry</button></small>}
    {!valid&&<small className="wide" role="alert" id="study-zone-help">Choose the site time zone to calculate sun position and energy.</small>}
    <datalist id="study-zones">{['UTC',...Intl.supportedValuesOf('timeZone')].map(t=><option key={t} value={t}/>)}</datalist>
  </div>;
}
export function PlanSun({study,north}:{study:ReturnType<typeof useStudy>;north:number}){
  const {time,date}=study.clockRef.current;
  const sun=usePosition(study.input,date,time,north);
  const clock=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
  return <div className="assembly-controls" aria-label="Plan sun direction">
    <b>{!sun?'Set location and time zone in 3D':sun.elevation<=0?'Sun below horizon':'☀ Sun '+compass(sun.azimuth)+' true · '+sun.elevation.toFixed(1)+'° high'}</b>
    <small>{study.origin} · {date} · {clock} {study.input.timezone} · Adjust in 3D</small>
  </div>;
}
function usePosition(i:Inputs,date:string,time:number,north:number){
  return useMemo(()=>{
    if(!date||!validZone(i.timezone)||!(Math.abs(i.latitude)<=90&&Math.abs(i.longitude)<=180))return;
    try{const s=solarPosition({...i,timezone:i.timezone.trim()},date,time,north);if(s.valid)return s;}catch{return;}
  },[i.latitude,i.longitude,i.timezone,date,time,north]);
}
import {useCabinets,put,list} from '../electrical/cabinets';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {CabinetInspector,DBRoutes} from '../electrical/CabinetInspector';
import {BuildingRotation} from '../BuildingRotation';
export function SolarStudy(props:Props&{origin:string}){
  const {input,update,d,selected,select,readOnly,change}=props;
  const studio=useStudio(props);
  const [tree,openTree]=useState(()=>window.innerWidth>850),[elevation,openElevation]=useState(true),[large,enlarge]=useState(false);
  const [section,tab]=useState<'General'|'Mounting'|'Cables'>('Mounting');
  const [rail,width]=useState<{left?:number;right?:number}>({});
  const resizeRail=(side:'left'|'right')=><div className={'advanced-divider '+side} role="separator"
    aria-label={'Resize '+side+' pane'} aria-orientation="vertical" tabIndex={0}
    onDoubleClick={()=>width(r=>({...r,[side]:undefined}))}
    onKeyDown={event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
      const pane=event.currentTarget.parentElement!.querySelector(side==='left'?'.project-tree':'aside');
      if(!pane)return;
      event.preventDefault();
      const next=pane.clientWidth+(side==='left'?1:-1)*(event.key==='ArrowLeft'?-10:10);
      width(r=>({...r,[side]:next}));
    }}
    onPointerDown={event=>event.currentTarget.setPointerCapture(event.pointerId)}
    onPointerMove={event=>{
      if(!event.currentTarget.hasPointerCapture(event.pointerId))return;
      const box=event.currentTarget.parentElement!.getBoundingClientRect();
      width(r=>({...r,[side]:side==='left'?event.clientX-box.left:box.right-event.clientX}));
    }}/>;
  const [draft,preview]=useState<Draft>();
  const [slide,slidePreview]=useState<Draft>();
  const cameraTools=useRef<CameraTools>();
  const previewModel=useMemo(()=>draft&&buildScene(draft.drawing),[draft]);
  const {advanced}=props;
  useEffect(()=>{if(!advanced){setHidden(new Set());preview(undefined);}},[advanced]);
  useEffect(()=>{tab('Mounting');preview(undefined);},[selected[0]]);
  const {walk,busy,annual,cut}=studio;
  const [views,openViews]=useState(props.initialTarget==='views'),[transparent,seeThrough]=useState(false);
  const [restoreView,restore]=useState<import('../model').SiteCamera>();
  const [perspective,project]=useState(true),[pose,orient]=useState('Iso'),[reset,fit]=useState(0);
  const heightPreview:HeightPreview=useRef(undefined);
  const [mountView,showMount]=useState<MountView>('Solid');
  const [folded,fold]=useState(false);
  const [menu,setMenu]=useState<{x:number;y:number}>();
  const [focus,focusPanels]=useState(props.initialTarget==='face'||props.initialTarget==='mount'?1:0);
  useEffect(()=>{
    if(advanced&&focus>0&&selected.length===1&&(d.inverters.some(i=>i.id===selected[0]&&i.wallMount)||
      d.engineering?.boards?.some(b=>b.id===selected[0]&&b.mount)))focusPanels(n=>n+1);
  },[selected[0]]);
  const inspector=useRef<HTMLElement>(null);
  const [passage,editPassage]=useState('');
  const [choice,pick]=useState<CableChoice>();
  const [filter,setFilter]=useState('');
  const circuit=d.strings.some(s=>s.id===filter)?filter:'';
  const [attachError,warnAttach]=useState("");
  const toolbar=useRef<HTMLDivElement>(null);
  const [mode,setMode]=useState<'attach'|'turn'|'text'|'orbit'|'box'|'cable'|'boards'|'wall'|'roofWalls'|'assembly'>(()=>
    !readOnly&&(props.initialTarget==='assembly'||props.initialTarget==='wall')?props.initialTarget:'orbit');
  const [wallHit,pickWall]=useState<WallPick|undefined>(()=>{
    if(props.initialTarget!=='mount'||readOnly)return;
    const {items,walls}=installation(d);
    const slot=items.find(x=>selected.includes(x.id));
    if(slot&&walls.some(w=>w.id===slot.wallId&&slot.edge>=0&&slot.edge<w.top.length))
      return {id:slot.wallId,edge:slot.edge,along:slot.along};
  });
  useEffect(()=>{
    if(mode!=='assembly'&&mode!=='attach')return;
    const cancel=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(mode==='attach')e.stopImmediatePropagation();setMode('orbit');}};
    window.addEventListener('keydown',cancel,true);
    return ()=>window.removeEventListener('keydown',cancel,true);
  },[mode]);
  const wallDraft=useWallPlan(d,mode==='wall'&&!readOnly);
  const roofWalls=useRoofWalls(d,mode==='roofWalls'&&!readOnly);
  const wallDisabled=props.saving||walk||busy||!!annual.kind||cut.axis!=='None';
  const startRoofWalls=(wall?:import('../../../../api/src/drawings/geometry').Region)=>{
    if(readOnly||wallDisabled)return;
    const surface=d.roof.regions?.find(r=>r.id===selected[0]&&r.kind==='Roof face');
    roofWalls.open(surface?.id??'deck',wall);
    studio.close();fold(false);select([]);setMode('roofWalls');
    if(mountView==='Wiring only')showMount('Solid');
  };
  useEffect(()=>{
    if(props.initialTarget==='roofWalls'){
      const wall=d.roof.regions?.find(r=>r.id===selected[0]&&r.kind==='Parapet'&&r.points.length===4);
      startRoofWalls(wall);
    }
  },[]);
  const finishWall=(id?:string)=>{
    if(id&&!input.obstacles)update({...input,obstacles:true});
    select(id?[id]:[]);setMode('orbit');
  };
  const [gapFocus,focusGap]=useState<{edge:number;face:number}>();
  const editGap=(edge:number,face:number)=>{
    fold(false);studio.close();
    focusGap({edge,face});
  };
  useEffect(()=>focusGap(undefined),[selected[0]]);
  useEffect(()=>editPassage(''),[mode,circuit,choice?.id,choice?.pole,choice?.from]);
  const hasWiring=!!d.strings.length||!!d.engineering?.boards?.some(b=>b.upstream||b.inlets.length);
  const boxSelect=mode==='box',editCables=mode==='cable'&&!readOnly&&hasWiring;
  useEffect(()=>{
    if(inspector.current)inspector.current.scrollTop=0;
  },[mode,choice,props.analysis,props.featureEdits.active?.id,studio.tab]);
  useEffect(()=>{if(mode!=='orbit')studio.close();},[mode]);
  useEffect(()=>{if(annual.kind)map(false);},[annual.kind]);
  useEffect(()=>{if(props.analysis){studio.enter(false);studio.engine.current?.cancel();}},[props.analysis]);
  const [wiring,showWiring]=useState(true);
  const db=useCabinets({spatial:true,d,id:selected[0],change,compact:false,active:mode==='boards',
    disabled:readOnly||props.saving||walk||busy||!!annual.kind,message:props.message,
    focus:id=>{select(id?[id]:[]);fold(false);setMode('boards');}});
  const dbReport=useMemo(()=>mode==='boards'||advanced&&db.selected?electricalReport(d):undefined,[d,mode,advanced,db.selected]);
  useEffect(()=>{if(mode!=='boards')db.cancel();},[mode]);
  const [heat,map]=useState(props.initialTarget==='shade'),[time,hour]=useState(props.clockRef.current.time),[playing,play]=useState(false);
  useEffect(()=>{if(heat)annual.show(undefined);},[heat]);
  const [date,day]=useState(props.clockRef.current.date);
  useEffect(()=>{props.clockRef.current={date,time};},[props.clockRef,date,time]);
  const model=useMemo(()=>{
    const m=buildScene(d);
    if(!input.obstacles)m.solids=m.solids.filter(s=>s.kind!=='Obstacle'&&(s.kind!=='Parapet'||d.inverters.some(inv=>inv.wallMount?.wallId===s.id)||d.wallPassages?.some(p=>p.wallId===s.id)));
    return m;
  },[d,input.obstacles]);
  const bays=useMemo(()=>mountBays(model,new Map(d.structures?.map(f=>[f.id,f.kind]))),[model,d.structures]);
  const sun=usePosition(input,date,time,model.north);
  const {fractions,casters}=useMemo(()=>{
    const casters=new Map<string,Map<string,number>>();
    const trace=(id:string,source:string)=>{
      const row=casters.get(id)??new Map<string,number>();
      row.set(source,(row.get(source)??0)+1);
      casters.set(id,row);
    };
    const fractions=sun?shade(model,sun.direction,input.obstacles,5,heat?trace:undefined):model.panels.map(()=>0);
    return {fractions,casters};
  },[sun,model,heat,input.obstacles]);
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

  const mounts=new Set(selected);
  const mounted=d.panels.filter(p=>p.structureId&&mounts.has(p.structureId)).map(p=>p.id);
  const links=d.strings.filter(s=>selected.includes(s.id)).flatMap(s=>[...s.panels,...circuitPath(d,s).map(x=>x.id)]);
  const grouped=expand(d,links.length?[...new Set([...links,...selected])]:mounted.length?[...selected.filter(id=>!d.structures?.some(s=>s.id===id)),...mounted]:selected);
  const [localHidden,setHidden]=useState(new Set<string>());
  const hidden=useMemo(()=>new Set([...localHidden,...props.levelHidden]),[localHidden,props.levelHidden]);
  const [shadows,toggleShadows]=useState(true);
  useEffect(()=>{
    props.sceneKeys.current=action=>{
      if(props.analysis||busy||annual.kind)return;
      if(action==='Walkthrough'){studio.enter(!walk);return}
      if(walk)return;
      if(menu)return;
      if(action==='Flip polarity'){flipPolarity();return}
      if(action==='Focus selection'){focusPanels(x=>x+1);return}
      if(action==='Shadows'){toggleShadows(v=>!v);props.message(shadows?'Shadows off':'Shadows on');return}
      if(action==='Show hidden'){setHidden(new Set());return}
      if(action==='Hide selection'){
        const panels=model.panels.filter(p=>grouped.includes(p.id));
        if(!panels.length)return props.message('Select panels or structures to hide.');
        setHidden(new Set([...hidden,...panels.map(p=>p.id)]));select([]);return
      }
      if(action==='Top view'||action==='Isometric')orient(action==='Top view'?'Top':'Iso');
      focusPanels(0);fit(x=>x+1);
    };
    return ()=>{props.sceneKeys.current=undefined};
  });
  if(props.analysis)return <Suspense fallback={<p>Opening analysis…</p>}><Analysis {...props} compareRuns={props.initialTarget==='compare'} maps={()=>{fold(false);setMode('orbit');studio.open('Energy');annual.show('Panel production');}}/></Suspense>;
  const selectedIds=new Set(grouped);
  const choose=(ids:string[])=>{
    if(mode==='roofWalls'||mode==='wall'&&!ids.length)return;
    if(mode==='wall'||ids.length===1&&d.roof.regions?.some(r=>r.kind==='Parapet'&&r.id===ids[0])){
      studio.close();fold(false);setMode('orbit');
      if(inspector.current)inspector.current.scrollTop=0;
    }
    if(advanced&&ids.length){studio.close();fold(false);if(inspector.current)inspector.current.scrollTop=0;}
    if(!annual.kind&&!readOnly&&ids.length===1&&list(d).some(b=>b.id===ids[0])){
      fold(false);studio.close();setMode('boards');
      if(inspector.current)inspector.current.scrollTop=0;
    }else if(editCables||mode==='boards'&&ids.length)setMode('orbit');
    select(annual.kind||heat?ids:expand(d,ids));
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
    key={targets.map(({frame,posts})=>[frame.id,frame.plane,frame.azimuth,frame.tilt,posts.low,posts.high,posts.count].join('/')).join(',')}
    drawing={d} targets={targets} disabled={immutable} change={change}/>;
  const support=targets.length===1&&selected.length&&targets[0].frame.plane&&!targets[0].posts.issue&&!immutable&&
    !editCables&&!heat&&!walk&&!busy&&!annual.kind&&mode==='orbit'?targets[0]:undefined;
  function editPost(name:string){
    fold(false);
    requestAnimationFrame(()=>{
      const section=inspector.current?.querySelector<HTMLDetailsElement>('.column-editor');
      if(!section)return;
      section.open=true;
      const mode=section.querySelector('select');
      if(mode&&mode.value!=='heights'){mode.value='heights';mode.dispatchEvent(new Event('change',{bubbles:true}));}
      requestAnimationFrame(()=>{
        const field=section.querySelector<HTMLInputElement>('input[name="'+name+'"]');
        field?.scrollIntoView({block:'center'});field?.focus();field?.select();
      });
    });
  }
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
  function editTilt(){
    fold(false);
    if(editCables)setMode('orbit');
    if(!rowMembers.length)choose([d.panels[0].id]);
    focusTilt();
  }
  function flipPolarity(){
    if(immutable||!panel||editCables)return;
    const items=d.panels.filter(p=>selectedIds.has(p.id));
    if(items.some(p=>p.locked))return props.message('Unlock the selected panels first.');
    if(change({...d,panels:d.panels.map(p=>selectedIds.has(p.id)?{...p,flipped:!p.flipped}:p)})){
      showWiring(true);
      props.message('Flipped polarity on '+items.length+' panel(s).');
    }
  }
  const actions:[string,()=>void][]=[];
  if(!editCables&&(cabinet||db.selected)){
    actions.push(['Equipment properties',()=>{studio.close();fold(false);tab('General');}],
      ['Face device in 3D',()=>focusPanels(n=>n+1)]);
    if(advanced)actions.push(['Wall mounting',()=>{studio.close();fold(false);tab('Mounting');openElevation(true);}]);
  }
  if(panel&&!editCables){
    actions.push(['Fit selection',()=>focusPanels(n=>n+1)],['Adjust tilt',editTilt]);
    if(!immutable)actions.push(['Flip polarity',flipPolarity]);
    if(!immutable&&heightFrames.length){
      const locked=heightFrames.every(s=>s.positionLocked);
      actions.push([locked?'Unlock position':'Lock position',()=>change(withFrameLock(d,heightFrames,!locked))]);
    }
  }
  if(!readOnly&&hasWiring&&!editCables)actions.push(['Edit cables',()=>{fold(false);setMode('cable');showWiring(true);select([]);}]);
  actions.push(['Orbit',()=>setMode('orbit')],['Box select',()=>setMode('box')],
    ['Fit site',()=>{focusPanels(0);fit(n=>n+1);}],
    [wiring?'Hide DC wiring':'Show DC wiring',()=>{if(editCables)setMode('orbit');showWiring(!wiring);}],
    [heat?'Hide shade map':'Show shade map',()=>map(!heat)]);
  const canFit=region?.kind==='Parapet'&&region.points.length===4&&!readOnly&&!wallDisabled;
  const picked=d.panels.find(p=>p.id===selected[0]);
  const canAttach=picked&&!picked.group&&visiblePanels.length===1&&!immutable&&!walk&&!busy&&!annual.kind&&cut.axis==='None'&&
    d.structures?.some(f=>f.id!==picked.structureId);
  const attaching=mode==='attach'&&canAttach;
  const startAttach=()=>{warnAttach('');setMode('attach');};
  if(canAttach)actions.push(['Attach to frame',startAttach]);
  function attachPick(id?:string){
    if(!picked||!attaching)return;
    const target=d.panels.find(p=>p.id===id)?.structureId??id;
    try{
      const next=transferPanel(d,picked,target??'');
      if(change(next)){
        setMode('orbit');select(next.panels.filter(p=>p.structureId===target).map(p=>p.id));
        props.message('Panel attached · Wiring unchanged');
      }
    }catch(e){warnAttach((e as Error).message);}
  }
  const quick=!walk&&!busy&&!annual.kind&&cut.axis==='None'&&grouped.length>0&&!boxSelect&&!editCables&&<>
    <strong>{panel?visiblePanels.length+(visiblePanels.length===1?' panel':' panels'):cabinet?'Inverter':'Site object'}</strong>
    {canAttach&&<button onClick={attaching?()=>setMode('orbit'):startAttach}>{attaching?'Cancel attach':'Attach to frame'}</button>}
    {picked?.group&&!immutable&&!d.panels.some(p=>p.group===picked.group&&p.locked)&&
      <button title="Keep all other panels grouped. Mounting and wiring stay unchanged." onClick={()=>{
        if(change(leavePanelGroup(d,picked)))select([picked.id]);
      }}>Ungroup P{d.panels.indexOf(picked)+1} only</button>}
    {canFit&&<button onClick={()=>startRoofWalls(region)}>Fit edge</button>}
    {panel&&!immutable&&<button aria-label="Flip polarity" onClick={flipPolarity}>Flip ±</button>}
    {panel&&<button aria-label="Adjust selection tilt" onClick={editTilt}><Icon name="tilt"/>Tilt</button>}
    <button aria-haspopup="menu" aria-label="3D selection menu" onClick={e=>{
      const b=e.currentTarget.getBoundingClientRect();setMenu({x:b.left,y:b.bottom+5});
    }}><Icon name="dots"/></button>
  </>;
  const board=db.selected&&isBoard(db.selected)?db.selected:undefined;
  const inv=d.inverters.find(i=>i.id===selected[0]);
  const details=advanced&&!studio.tab&&!db.pending&&!editCables&&!!(inv||board);
  const spacingTools=!editCables&&!studio.tab&&!db.pending&&(!details||section==='Mounting')&&
    <SpacingTools d={d} ids={selected} disabled={db.disabled} change={change} message={props.message}/>;
  const openRoutes=()=>{fold(false);studio.close();showWiring(true);setMode('cable');};
  const split=advanced&&elevation&&!busy&&!walk;
  return <section className={'study spatial'+(advanced?' advanced':'')} data-folded={folded}
    data-tree={tree&&!busy&&!walk} data-split={split} data-large={large}
    style={{'--adv-left':rail.left==null?undefined:rail.left+'px','--adv-right':rail.right==null?undefined:rail.right+'px'} as React.CSSProperties}>
    {advanced&&tree&&!busy&&!walk&&resizeRail('left')}
    {advanced&&!folded&&resizeRail('right')}
    {menu&&<ContextMenu at={menu} close={()=>setMenu(undefined)} items={actions}/>}
    {advanced&&tree&&!busy&&!walk&&<Explorer d={d} ids={selected} select={ids=>{studio.close();fold(false);choose(ids);}}
      disabled={db.disabled} change={change} hidden={hidden} hide={setHidden} locks={props.locks} setLocks={props.setLocks}
      close={()=>openTree(false)} camera={cameraTools} wiring={wiring} toggle={()=>showWiring(!wiring)} routes={openRoutes}/>}
    {split&&<Suspense fallback={null}><Elevation drawing={d} selected={selected} select={ids=>{studio.close();fold(false);choose(ids);}}
      disabled={db.disabled} change={change} message={props.message} draft={draft??slide} preview={preview} hidden={hidden} wiring={wiring}
      cables={openRoutes} large={large} expand={()=>enlarge(!large)}/></Suspense>}
    <div ref={toolbar} className="sun-bar">
      {props.optimizers&&<button onClick={props.optimizers}>Optimizers</button>}
      {advanced&&<>{!tree&&<button onClick={()=>openTree(true)}>Explorer</button>}
        <button aria-pressed={elevation} onClick={()=>openElevation(!elevation)}>Elevation</button></>}
      <button className="studio-launch" aria-pressed={!!studio.tab&&!folded} onClick={()=>{
        if(studio.tab&&!folded&&!busy)studio.close();
        else{fold(false);setMode('orbit');studio.open(studio.tab??'Building');}
      }}>3D Studio</button>
      <button aria-label="3D properties" aria-expanded={!folded} onClick={()=>fold(!folded)}>{folded?'Show properties':'Hide properties'}</button>
      <button aria-pressed={mode==='orbit'} onClick={()=>{studio.enter(false);setMode('orbit');}}>Orbit</button>
      {!readOnly&&<button aria-pressed={mode==='text'} disabled={props.saving||walk||busy||cut.axis!=='None'||!!annual.kind}
        onClick={()=>setMode(mode==='text'?'orbit':'text')}>Add text</button>}
      {!readOnly&&<button aria-pressed={mode==='boards'} disabled={walk||busy||!!annual.kind||props.saving} onClick={()=>{
        fold(false);studio.close();showWiring(true);setFilter('');
        if(details){select([]);setMode('boards');}
        else setMode(mode==='boards'?'orbit':'boards');
      }}>DBs</button>}
      {!readOnly&&<button aria-pressed={mode==='assembly'} disabled={walk||busy||!!annual.kind||props.saving}
        onClick={()=>setMode(mode==='assembly'?'orbit':'assembly')}>Mount equipment</button>}
      {wallHit&&<Assembly d={d} hit={wallHit} selected={selected} close={()=>pickWall(undefined)}
        apply={(next,ids)=>{if(change(next)){select(ids);pickWall(undefined);showWiring(true);focusPanels(n=>n+1);}}}/>}
      {!readOnly&&<button aria-pressed={mode==='wall'} disabled={wallDisabled} onClick={()=>{
        if(mode==='wall'){setMode('orbit');return;}
        studio.close();fold(false);select([]);setMode('wall');
        if(mountView==='Wiring only')showMount('Solid');
      }}>Add wall</button>}
      {!readOnly&&<button aria-pressed={mode==='roofWalls'} disabled={wallDisabled}
        onClick={()=>mode==='roofWalls'?setMode('orbit'):startRoofWalls()}>Roof walls</button>}
      {!readOnly&&<button aria-pressed={mode==='turn'} disabled={props.saving||walk||busy||!!annual.kind||cut.axis!=='None'} onClick={()=>setMode(mode==='turn'?'orbit':'turn')}>Move / turn building</button>}
      {!readOnly&&<BuildingRotation d={d} change={change} disabled={props.saving||walk||busy||!!annual.kind||cut.axis!=='None'}/>}
      <button aria-pressed={boxSelect} onClick={()=>setMode('box')}>Box select</button>
      <button disabled={!d.panels.length} onClick={()=>{studio.close();editTilt();}}>Tilt</button>
      {hasWiring&&<button aria-pressed={editCables} disabled={readOnly} title="Drag a wire section to align with nearby cables. Hold Alt to bypass alignment."
        onClick={()=>{fold(false);setMode(editCables?'orbit':'cable');showWiring(true);if(!editCables)select([]);}}>Edit cables</button>}
      {['Iso','Top','South','East'].map(p=><button key={p} aria-pressed={pose===p} onClick={()=>{orient(p);fit(x=>x+1);}}>{p}</button>)}
      <button onClick={()=>openViews(true)}>3D views</button>
      {[...props.levelHidden].some(id=>id.startsWith('isolate:'))&&<button onClick={()=>props.nav.hide(new Set())}>Show all</button>}
      {views&&<Views d={d} selected={selected} change={change} mode="3D" close={()=>openViews(false)}
        nav={{...props.nav,hide:ids=>{setHidden(new Set());props.nav.hide(ids);}}} capture={()=>cameraTools.current?.capture()}
        restore={v=>{if(v.mode==='3D'){project(v.perspective);focusPanels(0);restore({...v});}}}>
        <div className="row"><button disabled={!selected.length} onClick={()=>{openViews(false);focusPanels(n=>n+1);}}>Face selection</button>
          <label><input type="checkbox" checked={transparent} onChange={()=>seeThrough(!transparent)}/>Transparent buildings</label></div>
        <small>Double-click a wall to face that side or double-click equipment to zoom in.</small>
      </Views>}
      <button onClick={()=>project(!perspective)}>{perspective?'Perspective':'Orthographic'}</button>
      <button onClick={()=>{focusPanels(0);fit(x=>x+1);}}>Fit site</button>
      {(!!panel||!!board?.mount||!!inv?.wallMount)&&<button onClick={()=>focusPanels(n=>n+1)}>Fit selection</button>}
      <button aria-pressed={mountView==='Wiring only'} onClick={()=>{if(mountView==='Wiring only')showMount('Solid');else{showMount('Wiring only');showWiring(true);setFilter('');pick(undefined);select([]);}}}>Wiring only</button>
      <select aria-label="Mounting view" title="Inspect panels and mounting hardware" className="mount-view" value={mountView} onChange={e=>{showMount(e.target.value as MountView);if(e.target.value==='Wiring only')showWiring(true)}}>
        {['Solid','Transparent','Supports only','Panels only','Wiring only'].map(view=><option key={view}>{view}</option>)}
      </select>
      <button aria-pressed={wiring} onClick={()=>{if(editCables)setMode('orbit');showWiring(!wiring);}} title="Show DC cables through panels and structures">DC wiring</button>
      {!!d.strings.length&&<select disabled={!wiring} className="sun-circuit" aria-label="3D cable visibility" value={circuit} onChange={e=>{pick(undefined);setFilter(e.target.value);}}>
        <option value="">All strings</option>
        {d.strings.map(s=><option key={s.id} value={s.id}>{s.name}{s.inverter?' · M'+s.mppt+' / P'+(s.port??1):''}</option>)}
      </select>}
      <button aria-pressed={heat} onClick={()=>{if(!heat){fold(false);if(inspector.current)inspector.current.scrollTop=0;}map(!heat);}}>Shade map</button>
      <button className="sun-primary" onClick={()=>props.switchView(true)}>Energy analysis →</button>
    </div>
    <div className="sun-board">
      <Suspense fallback={<p>Opening 3D scene…</p>}><ThreeSite attachError={attachError} attachPick={attaching?attachPick:undefined} postLabels={support&&['low','high'].map((name,i)=>{
        const p=i?support.posts.back:support.posts.front;
        return p&&<button type="button" className="post-dimension" key={name}
          data-x={p.x} data-y={p.y} data-z={p.z} onPointerDown={e=>e.stopPropagation()} onClick={()=>editPost(name)}>
          {columnSides(d,support.frame)[i]} {+(i?support.posts.high:support.posts.low).toFixed(2)} cm
        </button>;
      })} transparent={transparent} restoreView={restoreView} focusObject={()=>focusPanels(n=>n+1)} localAxes={props.nav.localAxes} measure={db.measure} assembly={mode==='assembly'} mountPick={mode==='assembly'?{choose:hit=>{pickWall(hit);setMode('orbit');}}:db.disabled||board?.locked?undefined:db.mountPick} roofDraft={roofWalls.draft} wallDraft={wallDraft} editGap={editGap} slidePreview={split?slidePreview:undefined} cameraTools={cameraTools} mountPreview={db.mountPreview}
        startWall={db.pending&&isBoard(db.pending)&&!d.engineering?.boards?.some(b=>b.id===db.pending?.id)&&!db.disabled?db.startWall:undefined}
        placeDB={db.pending&&!db.wallStart&&!db.disabled?(x,y)=>{
        const b=db.pending!;
        const w=148,h=Math.max(98,52+('ways' in b?b.ways:b.inputs)*16);
        db.apply(put(d,{...b,position:{x:x-w/2,y:y-h/2}}),b.id);
      }:undefined} turning={mode==='turn'} placingText={mode==='text'} finishText={()=>setMode('orbit')} shadows={shadows} hiddenPanels={hidden} passage={passage} studio={studio} quick={quick} context={(x,y)=>setMenu({x,y})} heightPreview={heightPreview} mountView={mountView} focus={focus} choice={choice} pick={pick} spacing={props.spacing} editCables={editCables} circuit={circuit} boxSelect={boxSelect} drawing={draft?.drawing??d} wiring={wiring} model={previewModel??model} selected={annual.kind||heat?selected:grouped} select={choose}
        readOnly={readOnly||props.saving||walk||busy||cut.axis!=='None'||!!annual.kind} change={change} message={props.message} step={props.step} heat={heat} fractions={fractions}
        path={pathVisible||playing?directions:undefined} sun={sun?.direction??{x:0,y:0,z:-1}} perspective={perspective} pose={pose} reset={reset}/></Suspense>
      {annual.tint&&!busy&&<div className="map-key" data-production={annual.kind==='Panel production'}>
        <b>{annual.kind} · {input.year}</b><i/><span>{annual.tint.min.toFixed(1)}</span><span>{annual.tint.max.toFixed(1)} {annual.kind==='Annual shade'?'%':'kWh DC'}</span>
      </div>}
      {walk&&<button className="exit-walk" onClick={()=>studio.enter(false)}>Exit walkthrough</button>}
      {busy&&<button className="exit-walk" onClick={()=>studio.engine.current?.cancel()}>Stop tour</button>}
      {!busy&&<div className="sun-hud" data-playing={playing&&canPlay}>{!sun?<span role="alert">
        {zoneMissing?'Set the site time zone to show sunlight and shadows.':'Check the date, coordinates and local time.'}
        {zoneMissing&&nearDubai&&!props.zone.loading&&<button onClick={()=>{props.zone.set('Asia/Dubai');setPathVisible(true);}}>Use Asia/Dubai</button>}
        <button onClick={()=>{
          fold(false);studio.close();
          requestAnimationFrame(()=>{
            const field=inspector.current?.querySelector<HTMLInputElement>(zoneMissing?'input[list=study-zones]':'.sun-pair input');
            field?.scrollIntoView({block:'center'});field?.focus();
          });
        }}>Sun settings</button>
      </span>:!daylight?'Sun below horizon':<>
        <b>☀ {sun.elevation.toFixed(1)}°</b> elevation　{sun.azimuth.toFixed(1)}° azimuth　{fractions.filter(n=>n>0).length} / {model.panels.length} shaded
        {mount&&<div>{props.origin==='Example coordinates'?'Example · ':''}True north · <span style={{color:'#ffce74'}}>Sun {compass(sun.azimuth)}</span> · <span style={{color:'#7ce6cb'}}>Panels {[...new Set(model.panels.filter(p=>p.mount===mount.id&&p.tilt>0).map(p=>compass(p.azimuth)))].join(' / ')||'Flat'}</span></div>}</>}</div>}
      {cut.axis!=='None'&&!busy&&<span className="cut-readout">Section {cut.axis} · {cut.at.toFixed(3)} m · inspection only</span>}
      {walk?<div className="sun-help">WASD to walk · Drag to look · Esc to exit</div>:<div className="sun-help">{heat?'Teal 0% · Red 100% beam shade · ':''}{annual.kind?'Select a panel to inspect its output':cut.axis!=='None'?'Drag to orbit the section':mode==='roofWalls'?'Click a gold edge or number · Drag to orbit':mode==='turn'?'Drag a roof to move · Circular arrow to rotate · Esc cancels':editCables?'Double-click to break · Drag to route · Alt bypasses snap · Esc cancels':positionLocked?'Position locked · Unlock in Structure layout to move':!boxSelect&&!readOnly&&singleFrame?'Drag a structure or gap · Ctrl moves straight · Alt skips snapping':panel&&!readOnly?'Drag selection to move · Ctrl-click toggles · Esc cancels':boxSelect?'Drag over panel centres · Ctrl-drag adds · Ctrl-click toggles':(board?.mount||inv?.wallMount)?'Drag along wall · Ctrl-drag up or down for height · Alt skips snapping':'Drag to orbit · Ctrl-drag objects straight · Ctrl-drag empty space to select'} · Middle-drag to pan · Scroll to zoom</div>}
    </div>
    <aside ref={inspector}>
      {heat&&!annual.kind&&<ShadeSources model={model} d={d} casters={casters} selected={selected}
        daylight={!!daylight} obstacles={input.obstacles} focus={ids=>{play(false);orient('Top');setHidden(new Set());props.nav.hide(new Set());select(ids);focusPanels(n=>n+1);}}/>}
      {advanced&&<div className="advanced-properties"><strong>Properties</strong><span>{board?.name??cabinet?.name??mount?.name??solid?.name??'Site'}</span></div>}
      {roofWalls.draft?<RoofWallForm draft={roofWalls.draft} disabled={wallDisabled} change={change} finish={finishWall}/>:
        wallDraft?<VillaWallForm d={d} draft={wallDraft} disabled={props.saving} change={change} finish={finishWall}/>:<>
      {details&&(board?.mount||inv?.wallMount)&&<button className="focus-wall" onClick={()=>focusPanels(n=>n+1)}>Face device in 3D</button>}
      {details&&<div className="property-tabs">{(['General','Mounting','Cables'] as const).map(t=>
        <button key={t} aria-pressed={section===t} onClick={()=>tab(t)}>{t}</button>)}</div>}
      {details&&section==='Mounting'&&board&&<section className="cab-panel">
        <fieldset disabled={db.disabled||!!board.locked}><BoardMount key={board.id+JSON.stringify(board.mount)} b={board} c={db} expanded/></fieldset>
      </section>}
      {(details||!dbReport)&&spacingTools}
      {details&&section==='Cables'&&<section className="cab-panel">
        <button onClick={openRoutes} disabled={!hasWiring||db.disabled}>Edit cable routes in 3D</button>
        <small>Double-click a cable for a bend. Drag a segment to adjust its route.</small>
        <fieldset disabled={db.disabled}>
          {board&&<CabinetRoutes c={db} b={board}/>}
          {inv&&d.engineering?.boards?.filter(b=>b.inlets.some(i=>i.inverter===inv.id)).map(b=>
            <CabinetRoutes key={b.id} c={db} b={b}/>)}
        </fieldset>
      </section>}
      {studio.tab?<Studio {...props} previewMount={db.previewMount} studio={studio} model={model} date={date}
        prepare={()=>{play(false);select([]);}} analysis={()=>props.switchView(true)}
        orient={v=>{project(false);orient(v);focusPanels(0);fit(x=>x+1);}}/>:<>
      {dbReport&&(!details||section==='General')&&<><CabinetInspector general={details} c={db} report={dbReport}>{!details&&spacingTools}</CabinetInspector>
      {db.selected?.position&&!('mount' in db.selected&&db.selected.mount)&&!db.pending&&
        <button disabled={db.disabled} onClick={()=>db.place(db.selected!)}>Move cabinet on site</button>}</>}
      {editCables&&!readOnly&&!props.saving&&<DBRoutes d={d} change={change} message={props.message}/>}
      {editCables&&<Suspense fallback={null}><SiteCableInspector passage={passage} editPassage={editPassage} choice={choice} pick={pick} spacing={props.spacing} circuit={circuit}
        drawing={d} model={model} change={change} message={props.message}/></Suspense>}
      {!editCables&&cabinet&&(!details||section!=='Cables')&&<WallMountEditor picker={db} section={details&&section!=='Cables'?section:undefined} previewMount={db.previewMount} d={d} id={cabinet.id} change={change} disabled={readOnly||props.saving||!!d.inverters.find(i=>i.id===cabinet.id)?.locked}/>}
      {!details&&<>
      {!editCables&&<FeatureControls fitRoof={canFit?startRoofWalls:undefined} gapFocus={gapFocus} edits={props.featureEdits} d={d} selected={selected} select={choose} change={change} disabled={readOnly||props.saving}/>}
      {!editCables&&<AssemblyControls spatial columnControls={columns} drawing={d} selected={panel?grouped:mount?[mount.id]:[]} select={choose}
        change={change} disabled={readOnly||props.saving}/>}
      {!editCables&&!!heightFrames.length&&<FrameHeight
        key={heightFrames.map(s=>s.id+'/'+s.kind+'/'+s.clearanceCm).join(',')}
        drawing={d} frames={heightFrames} disabled={immutable} preview={heightPreview} change={change}/>}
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
      <details open={!panel}><summary>Sun position</summary>
      <p>{props.origin} · NOAA approximation</p>
      <Geo input={input} update={update} zone={props.zone}/>
      <label className="sun-check"><input type="checkbox" checked={input.obstacles} onChange={e=>update({...input,obstacles:e.target.checked})}/>Include obstacles and parapets</label>
      <p>North {model.north}° · {sun?'UTC'+(sun.offset>=0?'+':'')+sun.offset/60:'Invalid time'}</p>
      </details><details open={!panel}><summary>Inspect geometry</summary>
      <label>Site object<select value={panel?.id??selected[0]??''} onChange={e=>choose(e.target.value?[e.target.value]:[])}>
        <option value="">Select an object</option>{parts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {cabinet&&<p><b>{cabinet.name} · {d.ratings?.acKw??10} kW AC</b><br/>{equipmentName(d,'inverter')}<br/>{d.strings.filter(s=>s.inverter===cabinet.id).length} strings connected · illustrative cabinet</p>}
      {panel&&<p><b>{panel.watts} W · {panel.tilt}° / {panel.azimuth}°</b><br/>Center height {panel.center.z.toFixed(3)} m<br/>Beam shade {daylight?Math.round(fractions[index]*100)+'%':'—'}</p>}
      {mount&&<><h3>{mount.name}</h3><div className="sun-pair">{!mount.plane&&edit(mount,'tilt','Frame tilt (°)',90)}{edit(mount,'azimuth','Frame azimuth (°)',360)}</div></>}

      {region&&!isFeature(region)&&<><h3>{region.name}</h3><div className="sun-pair">
        {region.kind==='Roof face'&&<>{edit(region,'tilt','Slope (°)',89)}{edit(region,'azimuth','Azimuth (°)',360)}</>}
        {!['Walkway','Mounting area'].includes(region.kind)&&edit(region,'height','Height (cm)',10000)}
      </div></>}
      {n&&<details><summary>Coordinates · metres</summary><code>{selected[0]}</code>
        <p>Normal　{[n.x,n.y,n.z].map(n=>n.toFixed(3)).join('　')}</p>
        {(panel??solid)!.top.map((q,j)=><code key={j}>{j+1}　{[q.x,q.y,q.z].map(n=>n.toFixed(3)).join('　')}</code>)}</details>}
      <p>5 × 5 samples per module. Roof faces, enabled obstacles, parapets and modules cast shadows. No terrain data.</p></details></>}</>}
      </>}
    </aside>
    <div className="sun-clock">
      {props.commands&&<CommandLine tool="3D" commands={props.commands} message={props.message}
        toolbar={toolbar} items={[...actions,...props.palette??[]]}/>}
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
