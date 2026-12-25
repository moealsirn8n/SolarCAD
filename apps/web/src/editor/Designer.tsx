import {OptimizerDesk} from './electrical/OptimizerDesk';
import {inverterName} from '../../../api/src/drawings/inverterName';
import {Icon,Loading} from '../workspace/Appearance';
import {PanelSize,PanelToggles,usePanels} from './workspace/PanelControls';
import {QuickProperties} from './workspace/QuickProperties';
import {chosenFrames} from './layout/spacing';
import {useKeys} from './shortcuts/useKeys';
import {Exact,type Prompt} from './shortcuts/Exact';
import {transform,flipMount,type Result} from './shortcuts/transforms';
import type {Scope,Action as KeyAction} from './shortcuts/keys';
import {alignFrames} from './layout/spacing';
import {featureBox,setFeatures} from './cad/features';
import {groupPanels} from './cad/panelGroups';
import {assemble,onePlanePerFrame,withFrameLock,reverseMounts} from './layout/assembly';
import {SeriesTools} from './electrical/SeriesTools';
import {PanelLabels} from './cad/PanelLabels';
import {ModelReference,useModelMedia} from '../projects/EquipmentMedia';
import type {ReviewView} from './electrical/PathReview';
import {ProjectEquipment,EquipmentPicker,type PrimaryKind} from './electrical/ProjectEquipment';
import {active as membership,scopedFetch,type Account} from '../session';
import {InverterInspector} from './electrical/Inverter';
import {Exports,type ExportStart} from './exports/Exports';
import {Reviews} from './revisions/Reviews';
import {useEditing} from './cad/useEditing';
import {useStudy} from './studies/useStudy';
import {specKeys,earthLinks,earthIssue,passageIssue,passageOwners} from '../../../api/src/drawings/passages';
import {siteSolids} from '../../../api/src/drawings/solar';
import './phase8.css';
import {cabinetPaths as passageFeeds} from '../../../api/src/drawings/plan-geometry';
import {buildingIssue} from '../../../api/src/drawings/geometry';
import {mountIssue} from './installation/geometry';
import {SpacingTools} from './installation/SpacingTools';
import './installation/advanced.css';
import {WallMountEditor,anchoredDrawing} from './studies/WallMount';
import {PlanSun,SolarStudy,type StudyTarget} from './studies/SolarStudy';
import {WiringPlanner} from './electrical/WiringPlanner';
import {mountChecks,cableChecks} from './validation/siteChecks';
import type {ReviewAction} from './validation/LayoutReview';
import { SingleLine } from './sld/SingleLine';
import { reconcile } from '../../../api/src/drawings/sheet';
import { Validation,RatingEditor } from './electrical/Validation';
import { kw,sizing } from './sizing';
import {CableSpacing} from './electrical/CableSpacing';
import { useWiring } from './electrical/useWiring';
import { newCircuit } from './electrical/wiring';
import { ElectricalControls, InverterInputs, wireHint } from './electrical/ElectricalControls';
import {focusTilt,GroupPicker,SelectedTilt,FreeRowTilt} from './layout/RowTilt';
import {capturePanels} from './layout/assembly';
import {FrameSpacing} from './layout/FrameSpacing';
import {AssemblyControls} from './layout/AssemblyControls';
import { StructureControls } from './layout/StructureControls';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { checkEdit, equipment, expand, mergeSelection } from './cad/cad';
import {PrecisionPanel} from './cad/precision/PrecisionPanel';
import {CabinetInspector} from './electrical/CabinetInspector';
import {list as cabinetList,useCabinets} from './electrical/cabinets';
import {commands as precisionCommands,usePrecision} from './cad/precision/usePrecision';
import {invalidDistanceLock} from '../../../api/src/drawings/plan-geometry';
import { CadTools, AxisButtons } from './cad/CadTools';
import { Plan, type PlanControls, type Tool } from './cad/Plan';
import { defaultRoof, equipmentName, layoutChecks, type LayoutCheck, fixedFrame, movesFixedFrame, initialDrawing, moveObjects, removeObjects, uid, type Drawing } from './model';
import { RoofControls } from './cad/RoofControls';
import {alignBoards} from '../../../api/src/drawings/boardMount';
import {reconcileTrays} from './electrical/trays';
import {useFeatureEdits} from './cad/featureEdits';
import {FeatureControls,WallBuilder} from './cad/FeatureControls';
import {wallDefaults,isFeature} from './cad/features';
import { Site,measures,resolve } from './cad/Site';
import type { Anchor,Dimension } from './model';
import { simplePolygon,kinds,type Region } from '../../../api/src/drawings/geometry';
import './cad/editor.css';
import './electrical/validation.css';
import './workspace/studio.css';
import './cad/advanced.css';
import {recordEdit} from './revisions/records';
import {Ribbon,type RibbonCommands} from './workspace/Ribbon';
import {ribbonTabsWidth} from './workspace/useRibbonWidth';
import {Group} from './workspace/RibbonTools';
import {Glyph} from './workspace/Glyph';
import {LayerList,CommandLine,Inspector,ContextMenu} from './workspace/WorkspaceParts';
import {EngineeringDesk} from './electrical/EngineeringDesk';
import {electricalReport} from '../../../api/src/drawings/engineering';
import {connectionConflict} from './sizing';
import {trackerCount} from '../../../api/src/drawings/topology';
import {CapacityBar} from './electrical/Capacity';
import {exposure} from './electrical/checks';
import './electrical/reliability.css';
import {networkError,pruneNetwork} from '../../../api/src/drawings/topology';
import {Planner} from './layout/Planner';
import {useRecovery} from './revisions/useRecovery';
import {useArrays,reorient} from './layout/Arrays';
import {Commands,DesignBar,Resize} from './workspace/DesignBar';
import {exportPlan} from './exports/exportPlan';
import {cleanLabel} from '../names';

import {StudioToolbar} from './workspace/StudioToolbar';
import {PlanRoute} from './electrical/PlanRoute';
import {PanelOffset} from './cad/PanelOffset';
import {StudioInspector,StudioSelection,StudioShortcuts} from './workspace/StudioInspector';
import {StudioIcon} from './workspace/StudioIcon';
import {wireColor} from './electrical/wireColors';
import './workspace/workspace.css';
import './workspace/compact.css';
import './workspace/density.css';
import './workspace/interface.css';
const WallElevation=lazy(()=>import('./installation/Elevation').then(m=>({default:m.Elevation})));
const noHidden=new Set<string>();
const RoofPlanImport=lazy(()=>import('./cad/RoofPlanImport'));
const modes = ['2D Layout','Electrical Design','Single-line Diagram','Validation','3D','Analysis','Revisions','Exports'] as const;
type Mode = typeof modes[number];
import {LevelEditor,type LevelStart} from './cad/LevelEditor';
const drawingUrl = (id:string,mode?:Mode) => '/designs/'+id+'/'+(mode==='3D'?'3d':mode==='Analysis'?'analysis':mode==='Revisions'?'revisions':mode==='Exports'?'exports':'layout');

export default function Designer({existing,user}:{existing?:string;user:Account}) {
  const [wiringOpen,planWiring]=useState<'auto'|'strings'|'routes'>();
  const [studyTarget,targetStudy]=useState<StudyTarget>();
  const [reviewTarget,targetReview]=useState<ExportStart|'Compare'>();
  const [levels,showLevels]=useState<LevelStart>();
  const [levelHidden,setLevelHidden]=useState(new Set<string>());
  const [full,setFull]=useState(()=>{
    const saved=localStorage.getItem('sc.cad.ribbon');
    return saved===null?window.innerWidth>=ribbonTabsWidth:saved==='full';
  });
  const [commandLine,toggleLine]=useState(false);
  const [inputs,showInputs]=useState(false);
  const [search,showSearch]=useState(false);
  const inspector=useRef<HTMLElement>(null);
  function toggleRibbon(){
    setFull(!full);localStorage.setItem('sc.cad.ribbon',full?'compact':'full');
  }
  const [reviewView,setReviewView]=useState<ReviewView>('Checks');
  const [recommended,recommend]=useState<string>();
  const [deskFocus,focusDesk]=useState<{installation?:boolean;focusString?:string;focusDevice?:string}>({});
  const [equipmentKind,pickEquipment]=useState<PrimaryKind>();
  const [engineering,showEngineering]=useState(false);
  const [optimizerDesk,showOptimizers]=useState(false);
  const [planning,plan]=useState(false);
  const [importing,showImport]=useState(false),[editingLayers,setEditingLayers]=useState(false);
  const [archived,setArchived]=useState(false);
  const readOnly=!membership(user).write||archived;
  const [lineWeight,setWeight]=useState<number>(),[labelStyle,setLabels]=useState<string>(),[showEnds,setEnds]=useState<boolean>();
  const [commands,setCommands]=useState(false),[only,setOnly]=useState(false),[map,setMap]=useState(false);
  const [tab,setTab]=useState('Home'),[grid,setGrid]=useState(true),[ortho,setOrtho]=useState(false),[polar,setPolar]=useState(false);
  const [tracking,setTracking]=useState(true);
  const [layers,setLayers]=useState<string[]>([]);
  const [receipt,savedVersion]=useState<number>();
  useEffect(()=>{
    if(receipt===undefined)return;
    const timer=setTimeout(()=>savedVersion(undefined),2700);
    return ()=>clearTimeout(timer);
  },[receipt]);
  const [menu,setMenu]=useState<{x:number;y:number;blank:boolean}>();
  const coords=useRef<HTMLOutputElement>(null);
  const [step,setStep]=useState(5),[edges,setEdges]=useState(false),[auto,setAuto]=useState(false),[sequence,setSequence]=useState(true);
  const [directional,direction]=useState(()=>localStorage.getItem('sc.directional')==='1');
  const [display,setDisplay]=useState('physical'),[pole,setPole]=useState<'positive'|'negative'>('positive');
  const recentKey='solarcad.lastDrawing.'+user.id+'.'+user.active;
  const [drawing,setDrawing]=useState(()=>initialDrawing(location.search==='?blank'));
  const [documentId,setDocumentId]=useState(()=>existing??uid());
  const [version,setVersion]=useState(0);
  const [saved,setSaved]=useState<Drawing|null>(null);
  const [loading,setLoading]=useState(!!existing),[blocked,setBlocked]=useState(false),[saving,setSaving]=useState(false);
  const [message,setMessage]=useState(''),[conflict,setConflict]=useState(false);
  const [snapshot,setSnapshot]=useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [planElevation,setElevation]=useState(false),[largeElevation,maximise]=useState(false);
  const [elevationDraft,previewElevation]=useState<import('./installation/geometry').Draft>();
  function workspace(value:boolean){
    if(wire.trace.length||sketching||cabinet.pending){setMessage('Finish drawing, placement or wiring first.');return;}
    setAdvanced(value);
    if(value&&mode!=='3D')switchMode('3D');
  }
  const [localAxes,axes]=useState(false);
  const nav={hide:setLevelHidden,localAxes,axes,readOnly};
  const [viewTurns,setViewTurns]=useState<number>();
  const [mode,setMode]=useState<Mode>(()=>/\/3d\/?$/.test(location.pathname)?'3D':/\/analysis\/?$/.test(location.pathname)?'Analysis':/\/revisions\/?$/.test(location.pathname)?'Revisions':/\/exports\/?$/.test(location.pathname)?'Exports':'2D Layout'),[tool,setTool]=useState<Tool>('Select'),[snap,setSnap]=useState(true);
  const [exportVersion,requestExport]=useState<number>();
  const [selected,select]=useState<string[]>([]),[active,setActive]=useState(''),[query,setQuery]=useState('');
  const sides=usePanels();
  const {left,right,showLeft,showRight}=sides;
  useEffect(()=>setMenu(undefined),[mode,tool,drawing]);
  const [reviewRows,review]=useState<Drawing>();
  const [vertices,setVertices]=useState<Anchor[]>([]);
  const [wallSettings,configureWall]=useState(wallDefaults);
  function inspectFeature(ids:string[]){
    select(ids);setActive('');showRight(true);
    requestAnimationFrame(()=>{if(inspector.current)inspector.current.scrollTop=0;});
  }
  const measuring=measures.some(k=>k===tool);
  const feature=kinds.some(k=>k===tool);
  const sketching=tool==='Draw roof'||tool==='Exclusion zone'||measuring||feature;
  const required=tool==='Distance'?2:3;
  const arrays=useArrays(drawing,edit,chooseTool,select,focusCanvas,!full);
  function chooseTool(next: Tool) {
    precision.reset();cabinet.cancel();
    arrays.clear();review(undefined);showInputs(false);
    if(['Connect + / −','Quick connect','Route +','Route −','Drag cables'].includes(next))setLayers(prev=>prev.filter(l=>l!=='DC wiring'&&l!=='PV modules'));
    if(next==='Module'||next==='Place grid'||next==='Fill area')setLayers(prev=>prev.filter(l=>l!=='PV modules'));
    if(next==='Brush select')setLayers(prev=>prev.filter(l=>l!=='PV modules'));
    if(next==='Exclusion zone'&&(drawing.roof.exclusions?.length??0)>=20){setMessage('This drawing already has 20 exclusion zones.');return;}
    if(kinds.some(k=>k===next)&&(drawing.roof.regions?.length??0)>=60){setMessage('This drawing already has 60 site features.');return;}
    if(measures.some(k=>k===next)&&(drawing.dimensions?.length??0)>=100){setMessage('This drawing already has 100 dimensions.');return;}
    if(next==='Draw structure')setLayers(prev=>prev.filter(l=>l!=='Mounting frames'));
    setVertices([]);
    if(['Connect + / −','Quick connect','Route +','Route −','Drag cables'].includes(next))setDisplay('wiring');
    setTool(next);
    if(next==='Move / turn building')setMessage('Drag a roof to move it or drag its circular arrow to rotate. Esc cancels.');
    if(next==='Add text')setMessage('Click the plan to place text or click a label to edit it. Esc to finish.');
    if(next==='Wall'||next==='Box obstacle'){inspectFeature([]);setMessage('');}
    if (next==='Draw roof'||next==='Exclusion zone') {
      select([]);
      setActive('');
    }
  }
  function finishPolygon() {
    if(measuring){
      if(tool==='Area'&&!simplePolygon(vertices)){setMessage('Choose a simple area.');return;}
      if(vertices.some((p,i)=>i&&p.x===vertices[i-1].x&&p.y===vertices[i-1].y)){setMessage('Choose distinct measurement points.');return;}
      const next={id:uid(),kind:tool as Dimension['kind'],anchors:vertices};
      if(change({...drawing,dimensions:[...drawing.dimensions??[],next]})&&precision.page)precision.editDimension(next);
      chooseTool('Select');return;
    }
    if (!simplePolygon(vertices)) {
      setMessage('Use at least three distinct corners and avoid crossing edges.');
      return;
    }
    const roof=drawing.roof;
    if(feature){
      const regions=roof.regions??[];
      const r:Region={id:uid(),points:vertices.map(({x,y})=>({x,y})),name:tool+' '+(regions.length+1),kind:tool as Region['kind'],height:tool==='Obstacle'||tool==='Parapet'?100:0,margin:0,tilt:0,azimuth:roof.loosePanelAzimuth??180};
      if(change({...drawing,roof:{...roof,regions:[...regions,r]}})&&isFeature(r))inspectFeature([r.id]);
      chooseTool('Select');return;
    }
    const patch=tool==='Draw roof' ? {boundary:vertices} : {exclusions:[...roof.exclusions??[],vertices]};
    change({...drawing,roof:{...roof,...patch}});
    chooseTool('Select');
    setMessage('');
    showRight(true);
  }
  const controls=useRef<PlanControls>(null);
  const viewingRevision=mode==='Single-line Diagram'&&snapshot;
  const study=useStudy(drawing,'sc.studyZone.'+user.id+'.'+user.active+'.'+documentId,readOnly);
  const solar=mode==='3D'||mode==='Analysis';
  useEffect(()=>{
    if(version&&/^\/designs\//.test(location.pathname)&&(!location.search||mode!=='Revisions'&&/^\?version=\d+$/.test(location.search)))
      window.history.replaceState(null,'',drawingUrl(documentId,mode));
  },[mode,documentId,version]);
  const canvasMode=mode===modes[0]||mode===modes[1];
  const moduleMedia=useModelMedia(drawing.equipment?.module);
  const inverterMedia=useModelMedia(drawing.equipment?.inverter);
  const selectedIds=useMemo(()=>new Set(selected),[selected]);
  const selectedItems=useMemo(()=>selectedIds.size?equipment(drawing).filter(p=>selectedIds.has(p.id)):[],[drawing,selectedIds]);
  const compact=canvasMode&&!full;
  const weight=lineWeight??(compact?3:5),labels=labelStyle??(compact?'off':'full'),ends=showEnds??!compact;
  const locked=selectedItems.some(p=>p.locked);
  const selections=useRef(new WeakMap<Drawing,string[]>());
  const past=useRef<Drawing[]>([]),future=useRef<Drawing[]>([]);
  const dirty=saved!==drawing && (saved!==null || past.current.length>0);
  // Do not start an automatic lock between checking pending requests and submitting the save.
  const editing=useEditing(documentId,version,!readOnly&&!saving,dirty,setMessage);
  const panels=useMemo(()=>selectedIds.size?drawing.panels.filter(p=>selectedIds.has(p.id)):[],[drawing.panels,selectedIds]);
  const dcCapacity=useMemo(()=>kw(drawing.panels,drawing),[drawing]);
  const current=drawing.strings.find(s=>s.id===active);
  const recovery=useRecovery('sc.recover.'+user.id+'.'+user.active+'.'+(version?documentId:location.search==='?blank'?'blank':'sample'),drawing,version,dirty&&!conflict,!readOnly&&!loading&&!blocked,(draft,stale)=>{
    if(stale)setConflict(true);
    change(draft,true);if(stale)setMessage('Recovered an older draft. Save as a copy.');select([]);setActive('');
  });
  const wired=useMemo(()=>new Set(drawing.strings.flatMap(s=>s.panels)),[drawing.strings]);
  const available=useMemo(()=>drawing.panels.filter(p=>!wired.has(p.id)),[drawing.panels,wired]);
  const rows=useMemo(()=>{
    const rowSets=new Map<number,string[]>();
    for(const p of [...panels].sort((a,b)=>a.y-b.y||a.x-b.x)){
      if(wired.has(p.id))continue;
      if(!rowSets.has(p.y))rowSets.set(p.y,[]);
      rowSets.get(p.y)!.push(p.id);
    }
    return [...rowSets.values()];
  },[panels,wired]);
  function focusString(id:string) {
    if(compact&&tool==='Quick connect')chooseTool('Select');
    setActive(id);select(id?[id]:[]);showRight(true);setMessage('');
  }
  const wire=useWiring(drawing,tool,current,change,focusString,setMessage);
  useEffect(()=>{
    if(compact&&inspector.current)inspector.current.scrollTop=0;
  },[compact,tool,active,inputs,mode]);
  useEffect(()=>{
    if(inspector.current&&!inspector.current.contains(document.activeElement)&&mode==='2D Layout'&&panels.length)inspector.current.scrollTop=0;
  },[mode,selected]);
  const issues=useMemo(()=>{
    const all=[...layoutChecks(drawing),...mountChecks(drawing),...cableChecks(drawing)];
    drawing.dimensions?.forEach(m=>{if(resolve(drawing,m).broken)all.push({kind:'dimension',text:m.kind+' · Broken anchor',ids:m.anchors.flatMap(a=>a.target?[a.target]:[]),reference:m.id});});
    return all;
  },[drawing]);
  const report=useMemo(()=>sizing(drawing),[drawing]);
  const screening=useMemo(()=>electricalReport(drawing,report),[drawing,report]);
  const sunSample=useMemo(()=>mode==='Validation'||wiringOpen?
    exposure(drawing,{site:study.input,...study.clockRef.current}):undefined,[drawing,mode,wiringOpen,study.input]);
  function locatePanels(ids:string[]){
    if(!ids.length||wire.trace.length||sketching)return;
    switchMode('2D Layout');
    setLayers(l=>l.filter(k=>k!=='PV modules'));
    setLevelHidden(new Set());select(ids);
    requestAnimationFrame(()=>controls.current?.locate());
  }
  function inspectString(id:string){
    if(cabinetList(drawing).some(b=>b.id===id)){cabinet.pick(id);return;}
    setLayers(prev=>prev.filter(l=>l!=='DC wiring'&&l!=='PV modules'));
    focusString(id);chooseTool('Select');setMode('Electrical Design');setTab('Electrical');setDisplay('wiring');
  }
  useEffect(()=>{
    if(!existing)return;
    const abort=new AbortController();
    scopedFetch('/api/v1/drawings/'+existing,{signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error(r.status===404?'Drawing not found.':'Drawing could not be loaded.');
      const data=await r.json();if(abort.signal.aborted)return;
      setArchived(!!data.archived);
      const loaded={...data.drawing,name:cleanLabel(data.drawing.name,'Drawing '+data.id.slice(0,8)),roof:data.drawing.roof??{...defaultRoof}};setDrawing(loaded);setSaved(loaded);setVersion(data.version);setLoading(false);
      if(new URLSearchParams(location.search).get('view')==='engineering'&&!recovery.pending){
        setMode('Electrical Design');setTab('Electrical');setDisplay('wiring');showEngineering(true);
      }
    }).catch(e=>{if(!abort.signal.aborted){setMessage(e.message);setLoading(false);setBlocked(true);}});
    return ()=>abort.abort();
  },[existing]);
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  function edit(next:Drawing) {
    try { checkEdit(drawing,next); }
    catch (error) { setMessage((error as Error).message); return false; }
    return change(next);
  }
  function change(next:Drawing,restoring=false) {
    if(readOnly||next===drawing)return false;
    if(!restoring&&featureLocks.includes('deck')&&['width','height','boundary','buildingHeightM'].some(k=>
      JSON.stringify(drawing.roof[k as keyof Drawing['roof']])!==JSON.stringify(next.roof[k as keyof Drawing['roof']]))){
      setMessage('Unlock the main roof outline in Roof levels first.');return false;
    }
    if(!restoring&&featureLocks.some(id=>{const r=drawing.roof.regions?.find(x=>x.id===id);return r&&JSON.stringify(r)!==JSON.stringify(next.roof.regions?.find(x=>x.id===id))})){setMessage('Unlock the feature first.');return false;}
    if(!restoring&&(next.roof!==drawing.roof||next.inverters!==drawing.inverters)){
      const issue=buildingIssue(next.roof);
      if(issue){setMessage(issue);return false;}
      try{next=anchoredDrawing(drawing,next);}catch(e){setMessage((e as Error).message);return false;}
    }
    if(!restoring){
      const issue=mountIssue(drawing,next);
      if(issue){setMessage(issue);return false;}
    }
    if(!restoring&&movesFixedFrame(drawing,next)){setMessage('Unlock the structure position before moving it.');return false;}
    if(editing.other&&!dirty&&!restoring){setMessage(editing.other+' is editing. Save as a copy to work independently.');return false;}
    if(recovery.pending&&!restoring)return false;
    if(!restoring&&next.strings!==drawing.strings&&next.strings.some(s=>s.jumpers)){
      next={...next,strings:next.strings.map(s=>s.jumpers?{...s,jumpers:s.jumpers.filter(j=>s.panels[s.panels.indexOf(j.from)+1]===j.to&&s.panels.includes(j.from))}:s)};
    }
    if(!restoring&&next.cableTrays?.length){
      try{next=reconcileTrays(drawing,next);}catch(e){setMessage((e as Error).message);return false;}
    }
    if(!restoring&&next.strings!==drawing.strings){
      const issue=connectionConflict(drawing,next);
      if(issue){
        const ids=next.strings.filter(s=>issue.strings?.includes(s.id)||issue.stringId===s.id).flatMap(s=>s.panels);
        select(ids);setMessage(issue.text+' '+(issue.fix??'Review manufacturer limits.'));return false;
      }
    }
    if(!restoring&&next.engineering){
      try{
        const engineering=alignBoards(next.roof,next.engineering);
        if(engineering!==next.engineering)next={...next,engineering:{...engineering,revision:(drawing.engineering?.revision??0)+1}};
      }catch(e){setMessage((e as Error).message);return false;}
      next=pruneNetwork(next);
      const error=networkError(next);
      if(error){setMessage(error);return false;}
      if(next.engineering&&next.engineering.revision===drawing.engineering?.revision&&
         (drawing.ratings!==next.ratings||drawing.climate!==next.climate||next.engineering.routes.length!==drawing.engineering.routes.length||next.engineering.trackers.length!==drawing.engineering.trackers.length))
        next={...next,engineering:{...next.engineering,revision:next.engineering.revision+1}};
    }
    if(!restoring&&next.cableFit?.anchors?.length){
      const frames=new Set(next.structures?.map(s=>s.id));
      const anchors=next.cableFit.anchors.filter(a=>frames.has(a.structure));
      if(anchors.length!==next.cableFit.anchors.length)next={...next,cableFit:{...next.cableFit,anchors}};
    }
    if(!restoring&&next.cableFit?.routes?.length){
      const feeds=new Set(earthLinks(next).map(l=>l.feed));
      const routes=next.cableFit.routes.filter(r=>feeds.has(r.feed)&&(!r.trayId||next.cableTrays?.some(t=>t.id===r.trayId)));
      if(routes.length!==next.cableFit.routes.length)next={...next,cableFit:{...next.cableFit,routes}};
      const issue=earthIssue(next);
      if(issue){setMessage(issue);return false;}
    }
    if(!restoring&&next.cableSpecs?.length){
      const valid=specKeys(next,passageFeeds(next).map(c=>c.feed));
      const specs=next.cableSpecs.filter(s=>valid.has(s.key));
      if(specs.length!==next.cableSpecs.length)next={...next,cableSpecs:specs.length?specs:undefined};
    }
    if(!restoring&&next.wallPassages?.length){
      const owners=passageOwners(next,passageFeeds(next).map(c=>c.feed)),solids=siteSolids(next.roof);
      const passes=next.wallPassages.filter(p=>owners.has(p.owner)&&solids.some(s=>s.id===p.wallId));
      const problem=passageIssue(passes,solids,owners);
      if(problem){setMessage(problem);return false;}
      if(passes.length!==next.wallPassages.length)next={...next,wallPassages:passes.length?passes:undefined};
    }
    if(!restoring)next=recordEdit(drawing,capturePanels(drawing,next));
    if(!restoring&&next.dimensions?.some(m=>m.lockedCm!=null)){
      const ids=new Set([...next.panels,...next.structures??[],...next.linework??[],...next.roof.regions??[]].map(o=>o.id));
      const kept=next.dimensions.filter(m=>m.lockedCm==null||m.anchors.every(a=>!a.target||ids.has(a.target)));
      if(kept.length!==next.dimensions.length)next={...next,dimensions:kept};
      if(invalidDistanceLock(next)){setMessage('This edit would change a locked distance. Unlock it in Precision → Dimensions.');return false;}
    }
    if(!restoring&&next.sheet)next={...next,sheet:reconcile(next.sheet,next)};
    setMessage('');
    selections.current.set(drawing,selected);
    past.current=[...past.current.slice(-59),drawing];future.current=[];setDrawing(next);return true;
  }
  function history(back:boolean) {
    const from=back?past:future, to=back?future:past;const next=from.current.pop();if(!next)return;
    setMessage('');selections.current.set(drawing,selected);to.current.push(drawing);setDrawing(next);
    if(!conflict&&next===saved)recovery.clearOwn();
    const keepCable=tool==='Drag cables'&&next.strings.some(s=>s.id===active);
    select(keepCable?[active]:selections.current.get(next)??[]);setActive(keepCable?active:'');
  }
  async function save(copy=false,revision=false) {
    if(readOnly||saving||loading||blocked)return;
    if(conflict&&!copy){setMessage('Save as a copy to preserve the newer server version.');return;}
    if(recovery.pending){setMessage('Resolve the local draft before saving.');return;}
    if(wire.trace.length){setMessage('Confirm or cancel the string preview before saving.');return;}
    setSaving(true);setMessage('');savedVersion(undefined);
    const key=copy?uid():documentId;
    try{
      if(!copy)await editing.wait().catch(()=>{});
      const response=await scopedFetch('/api/v1/drawings/'+key,{method:'PUT',headers:{'Content-Type':'application/json',...copy?{}:editing.headers()},body:JSON.stringify({version:copy?0:version,drawing,revision})});
      if(!response.ok){if(response.status===401||response.status===403)throw Error('Session or workspace changed. Sign in to the original workspace before saving.');if(response.status===409){setConflict(true);throw Error((await response.json()).error?.message??'A newer version exists. Save a copy to preserve these edits.');}throw Error('Save failed. Your edits are still here.');}
      const result=await response.json();if(copy)await editing.leave();setDocumentId(key);setVersion(result.version);setSaved(drawing);setConflict(false);recovery.discard();savedVersion(result.version);
      window.history.replaceState(null,'',drawingUrl(key,mode));
      try{localStorage.setItem(recentKey,key);}catch{}
    }catch(e){setMessage(e instanceof Error?e.message:'Save failed');}finally{setSaving(false);}
  }
  function erase(){
    if(cabinet.selected){cabinet.focus(cabinet.selected.id);setMessage('Use Delete board or Delete box in Properties to review its connections.');return;}
    if(edit(removeObjects(drawing,selected))){select([]);setActive('');}
  }
  useLayoutEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('dialog[open]')||commands||engineering||planning||mode==='Revisions'||mode==='Exports')return;
      if(canvasMode&&!(e.target as Element)?.closest('input,textarea,select')&&['F3','F7','F8','F9','F10'].includes(e.key)&&!e.ctrlKey&&!e.altKey){
        e.preventDefault();
        if(e.key==='F3')setEdges(!edges);
        if(e.key==='F7')setGrid(!grid);
        if(e.key==='F8'){setOrtho(!ortho);setPolar(false)}
        if(e.key==='F9')setSnap(!snap);
        if(e.key==='F10'){setPolar(!polar);setOrtho(false)}
        return;
      }
      if(canvasMode&&e.key==='Escape'&&(wire.trace.length||wire.tracing())){
        if(e.defaultPrevented||e.isComposing||menu||equipmentKind)return;
        e.preventDefault();wire.reset();setMessage('');return;
      }
      if(e.key==='Escape'&&cabinet.pending){cabinet.cancel();return;}
      if(e.key==='Escape'&&reviewRows){review(undefined);return;}
      if(e.key==='Escape'&&arrays.area){chooseTool('Select');return;}
      if(e.key==='Escape'&&only){setOnly(false);return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setCommands(true);return;}
      if(loading||blocked||viewingRevision)return;
      if(sketching){
        if(e.key==='Escape') {chooseTool('Select');setMessage('');}
        if((e.target as Element)?.closest('input,select,textarea,button'))return;
        if(e.key==='Enter'&&vertices.length>=required)finishPolygon();
        if(e.key==='Backspace'){e.preventDefault();setVertices(vertices.slice(0,-1));}
        return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save();return;}
      if((e.target as Element)?.closest('input,select,textarea'))return;
      if(e.ctrlKey||e.metaKey){
        const letter=e.key.toLowerCase();
        if(letter==='z'||letter==='y'){e.preventDefault();if(wire.trace.length)return;history(letter==='z'&&!e.shiftKey);}
        return;
      }
      if(compact&&wire.enabled&&!wire.trace.length&&!e.altKey&&['v','h'].includes(e.key.toLowerCase())){
        e.preventDefault();chooseTool(e.key.toLowerCase()==='v'?'Select':'Pan');return;
      }
      if(compact&&!e.altKey&&e.key==='F2'){e.preventDefault();controls.current?.fit();return;}
      if(canvasMode&&(wire.review||arrays.area)&&e.key==='Enter'&&!e.altKey&&!e.shiftKey){
        if(e.defaultPrevented||e.repeat||e.isComposing||disabled||menu||equipmentKind||controls.current?.isDragging()||wire.tracing())return;
        if(e.target!==document.body&&!(e.target instanceof SVGSVGElement))return;
        e.preventDefault();
        if(wire.review)wire.confirm();
        else arrays.commit();
        return;
      }
      if(canvasMode&&(wire.trace.length||wire.tracing())){
        if(e.key==='Backspace'&&!e.isComposing&&!e.defaultPrevented){e.preventDefault();wire.backtrack();}
        return;
      }
      if(compact&&!e.altKey&&!readOnly&&['a','i','c'].includes(e.key.toLowerCase())){
        e.preventDefault();
        if(e.key.toLowerCase()==='a')startArray(false);
        else if(e.key.toLowerCase()==='i')openInverter();
        else editCable();
        return;
      }
      if(canvasMode&&!e.altKey&&['p','s'].includes(e.key.toLowerCase())){
        e.preventDefault();
        if(e.key.toLowerCase()==='p')chooseTool('Brush select');else if(!readOnly)fastString();
        focusCanvas();return;
      }
      if(canvasMode && e.key==='Delete' && selected.length){e.preventDefault();erase();}

      if(e.key==='Escape'){roofKeys(false);select([]);setActive('');setMessage('');chooseTool('Select');}
    };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  function assign(target:string) {
    const ids=selected.filter(id=>drawing.panels.some(p=>p.id===id));
    const without=drawing.strings.map(s=>({...s,panels:s.panels.filter(id=>!ids.includes(id))}));
    if(target==='new'){
      if(without.length>=100)return setMessage('Drawing limit reached (100 strings).');
      const circuit=newCircuit(without,ids);
      without.push(circuit);setActive(circuit.id);
    }
    else if(target){const s=without.find(s=>s.id===target)!;s.panels.push(...ids);setActive(target);}
    change({...drawing,strings:without});switchMode('Electrical Design');
  }
  function pick(id:string,add=false,toggle=false){
    select(mergeSelection(selected,expand(drawing,[id]),add,toggle));
    setActive('');
  }
  const inspectorObject=drawing.panels.find(p=>p.id===selected[0])??drawing.inverters.find(i=>i.id===selected[0]);
  let recent='';try{recent=localStorage.getItem(recentKey)??'';}catch{}
  const [modulePage,setModulePage]=useState(0);
  const matches=useMemo(()=>drawing.panels.map((p,i)=>({id:p.id,label:'Module '+(i+1)})).filter(p=>p.label.toLowerCase().includes(query.toLowerCase())),[drawing.panels,query]);
  const page=Math.min(modulePage,Math.max(0,Math.ceil(matches.length/200)-1));
  useEffect(()=>setModulePage(0),[query,documentId]);
  const frameCounts=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const p of drawing.panels)if(p.structureId)counts.set(p.structureId,(counts.get(p.structureId)??0)+1);
    return counts;
  },[drawing.panels]);
  const panelFrames=new Set(panels.map(p=>p.structureId));
  const selectedModules=useMemo(()=>drawing.structures?.some(s=>selectedIds.has(s.id))
    ? drawing.panels.filter(p=>selectedIds.has(p.id)||!!p.structureId&&selectedIds.has(p.structureId))
    : panels,[drawing.panels,drawing.structures,panels,selectedIds]);
  const treeRow=(id:string,label:string,action:(multi:boolean,toggle:boolean)=>void,chosen:boolean,mark?:string,count?:string)=>label.toLowerCase().includes(query.toLowerCase()) &&
    <button aria-label={label} onContextMenu={e=>{e.preventDefault();context(e.clientX,e.clientY,id);}} draggable={mode==='Electrical Design'&&drawing.strings.some(s=>s.id===id)}
      onDoubleClick={()=>{requestAnimationFrame(()=>controls.current?.locate());focusCanvas();}} onDragStart={e=>e.dataTransfer.setData('application/x-solarcad-string',id)} className={'tree-row '+(chosen?'chosen':'')} key={id} onClick={e=>action(e.shiftKey,e.ctrlKey||e.metaKey)}>{compact&&mark&&<i style={{color:mark}}/>}{label}{compact&&count&&<small>{count}</small>}</button>;
  useEffect(()=>{
    if(equipmentKind||engineering||planning||!auto||wire.trace.length||readOnly||!dirty||loading||saving||blocked||sketching||viewingRevision||conflict||message)return;
    const timer=setTimeout(()=>void save(),5000);
    return ()=>clearTimeout(timer);
  },[equipmentKind,engineering,planning,auto,wire.trace.length,drawing,dirty,saving,loading,blocked,sketching,viewingRevision,conflict,message,readOnly]);
  const disabled=readOnly||loading||blocked||saving||sketching||viewingRevision;
  const featureEdits=useFeatureEdits(drawing,selected,!disabled&&!planning&&!engineering&&!commands&&!arrays.area&&
    (mode==='3D'||mode==='2D Layout'&&tool==='Select'),change,inspectFeature,setMessage);
  const equipmentDisabled=disabled||conflict||editing.stale||!!editing.other||!!recovery.pending||!!wire.trace.length||!!wire.start;
  const cabinet=useCabinets({d:drawing,id:selected[0],compact,change:edit,message:setMessage,
    active:mode==='Electrical Design'&&tool==='Select',disabled:!!equipmentDisabled,
    focus:id=>{
      if(mode!=='Electrical Design')switchMode('Electrical Design');
      else chooseTool('Select');
      setDisplay('wiring');setLayers(prev=>prev.filter(k=>k!=='DC wiring'));
      select(id?[id]:[]);setActive('');showRight(true);setOnly(false);
      requestAnimationFrame(()=>{if(inspector.current)inspector.current.scrollTop=0;});
    }});
  const precision=usePrecision({d:drawing,ids:selected,scope:user.id+'.'+user.active,tool,choose:chooseTool,
    active:mode==='2D Layout'&&!commands&&!engineering&&!planning&&!importing&&!equipmentKind&&!arrays.area,
    enabled:mode==='2D Layout'&&!equipmentDisabled&&!engineering&&!planning&&!arrays.area,
    change:edit,select,message:setMessage,fit:()=>controls.current?.fit(),reveal:()=>{
      if(!precision.page)setEdges(true);
      showRight(true);setOnly(false);
      requestAnimationFrame(()=>{if(inspector.current)inspector.current.scrollTop=0;});
    }});
  function openPrecision(){
    precision.show(precision.page&&right?undefined:precision.page??'Geometry');
  }
  const names=['Physical geometry and roof layout','Strings, inverter inputs and wiring','Generate and edit saved electrical drawings','Engineering checks and allocation summaries','Site geometry and sun study','Weather, losses and yield','Compare, review and share saved versions','Reports and engineering exports'];
  const tools:Tool[]=mode==='2D Layout'?['Select','Box select','Draw structure','Pan','Module','Inverter','Draw roof','Exclusion zone']:['Select','Box select','Pan','Module','Inverter'];
  function switchMode(next:Mode,source?:number){
    targetStudy(undefined);targetReview(undefined);
    if(wire.trace.length&&wire.review){setMessage('Confirm or cancel the pending string first.');return;}
    if((next==='3D'||next==='Analysis'||next==='Revisions'||next==='Exports')&&(wire.trace.length||sketching)){setMessage('Confirm or cancel the pending drawing edit first.');return;}
    const linked=drawing.strings.find(s=>selected.includes(s.id)||s.panels.some(id=>selected.includes(id)));
    if(next==='Electrical Design'&&linked)setActive(linked.id);
    if(next==='Electrical Design')setLayers(prev=>prev.filter(l=>l!=='DC wiring'&&l!=='PV modules'));
    if(next==='Validation')setReviewView('Checks');
    if(next===modes[2]||next===modes[3])requestAnimationFrame(()=>window.scrollTo(0,0));
    setTab(next===modes[1]?'Electrical':'Home');setMode(next);chooseTool('Select');setOnly(false);
    if(next==='Exports')requestExport(source);
    else setDisplay(next==='Electrical Design'?'wiring':'physical');
  }
  function locateDiagram(ids:string[],in3D:boolean){
    setLevelHidden(new Set());setActive('');setMessage('');
    switchMode(in3D?'3D':'Electrical Design');
    select(ids);
    if(in3D)targetStudy('face');
    else requestAnimationFrame(()=>controls.current?.locate());
  }
  function resolveCheck(item:LayoutCheck,action:ReviewAction){
    const ids=action==='wall'&&item.reference?[item.reference]:item.ids;
    const circuit=drawing.strings.find(s=>s.id===ids[0]);
    setLevelHidden(new Set());setMessage('');setActive('');setOnly(false);
    if(action==='route'&&item.cable==='link'&&circuit){
      inspectString(circuit.id);wire.pickLink('');chooseTool('Drag cables');
      requestAnimationFrame(()=>controls.current?.locate());return;
    }
    if(action==='wiring'||action==='route'&&circuit?.inverter){
      select(circuit?[circuit.id,...circuit.panels]:ids);planWiring(action==='route'?'routes':'auto');return;
    }
    if(action==='route'){openEngineering();return;}
    if(action==='face'||action==='mount'){
      switchMode('3D');select(ids);targetStudy(action);return;
    }
    setLayers(prev=>prev.filter(l=>!['PV modules','DC wiring','Mounting frames','Dimensions','Setbacks','Roof boundary'].includes(l)));
    if(action==='inspect'||item.kind==='cable'&&circuit)inspectString(ids[0]);
    else{
      switchMode('2D Layout');
      inspectFeature(item.kind==='cable'&&item.reference?[item.reference]:ids);
      if(action==='place'&&!disabled)chooseTool('Module');
      if(action==='dimension')precision.show('Dimensions');
    }
    requestAnimationFrame(()=>controls.current?.locate());
  }
  function openEngineering(){
    if(wire.trace.length||sketching||recovery.pending||saving||loading||viewingRevision){
      setMessage('Finish the pending edit, review or save first.');return;
    }
    setMessage('');showEngineering(true);
  }
  function importRoof(){
    if(equipmentDisabled||mode!==modes[0]){setMessage('Finish the current edit and open an editable 2D layout first.');return;}
    if(drawing.roofPlan?.locked||drawing.roofPlan?.layers?.some(l=>l.locked)){setMessage('Unlock the plan and its source layers in Roof and array before replacing it.');return;}
    setEditingLayers(false);chooseTool('Select');setMessage('');showImport(true);
  }
  function openPlanner(){
    if(disabled||conflict||recovery.pending||wire.trace.length){setMessage('Resolve pending edits or save a copy before opening the planner.');return;}
    chooseTool('Select');setMessage('');plan(true);
  }
  function openTilt(){
    if(wire.trace.length||sketching)return;
    const frame=drawing.structures?.find(f=>selected.includes(f.id));
    const panel=panels[0]??drawing.panels.find(p=>p.structureId===frame?.id&&!!frame)??drawing.panels.find(p=>p.id===current?.panels[0])??drawing.panels[0];
    if(!panel)return;
    switchMode('2D Layout');
    showRight(true);setActive('');
    if(!panels.length&&!frame)select(expand(drawing,[panel.id]));
    focusTilt();
  }
  function roofSettings(){
    chooseTool('Select');roofKeys(true);select([]);setActive('');
    setOnly(false);showRight(true);
    requestAnimationFrame(()=>{
      const el=inspector.current?.querySelector<HTMLDetailsElement>('.roof-settings');
      if(el){el.open=true;el.scrollIntoView({block:'start'});}
    });
  }
  function focusSection(section:string){
    if(compact&&section==='arrays'){startArray(false);return;}
    if(section==='file'){document.querySelector<HTMLButtonElement>('[aria-controls=file-strip]')?.click();return;}
    if(section==='mppt'&&mode!==modes[1])switchMode(modes[1]);
    if(section==='frame'&&drawing.structures?.length&&!drawing.structures.some(s=>selected.includes(s.id)||panels.some(p=>p.structureId===s.id)))select([drawing.structures[0].id]);
    const selectors:Record<string,string>={arrays:'.array-card',site:'.site-card',structures:'.tree-frames',frame:'.structure-form',layers:'.layer-list',mppt:'.electrical-settings'};
    if(section==='frame'||section==='mppt')showRight(true);else showLeft(true);
    setOnly(false);
    requestAnimationFrame(()=>{
      const el=document.querySelector<HTMLElement>(selectors[section]);
      if(!el&&section==='structures'){setMessage('Draw a mounting frame or create a structure from selected panels.');return;}
      if(!el){setMessage(section==='frame'?'Select a structure to edit its rows.':'Select an object to inspect.');return;}
      const parent=el.closest<HTMLDetailsElement>('.explorer-tools');
      if(parent)parent.open=true;
      if(el instanceof HTMLDetailsElement)el.open=true;
      el.scrollIntoView({block:'nearest'});
    });
  }
  function flip(){
    if(locked||!panels.length)return;
    change({...drawing,panels:drawing.panels.map(p=>panels.includes(p)?{...p,flipped:!p.flipped}:p)});
  }
  function orient(l:boolean){
    if(!panels.length||locked)return;
    if(panels.some(p=>p.variant?.id!==panels[0].variant?.id||p.variant?.version!==panels[0].variant?.version))return setMessage('Select one module revision at a time to reflow panels.');
    edit(reorient(drawing,panels,l));
  }
  function selectFree(){
    if(wire.trace.length)return;
    chooseTool('Brush select');select(available.map(p=>p.id));setActive('');showRight(true);
  }
  function reviewSelection(){
    const freeIds=new Set(available.map(p=>p.id));
    const free=selected.filter(id=>freeIds.has(id));
    if(!free.length)return setMessage('Select unassigned panels to make a string.');
    wire.preview(free);fastString();
  }
  function fastString(){
    if(readOnly||wire.trace.length)return;
    switchMode('Electrical Design');chooseTool('Quick connect');showRight(true);focusCanvas();
  }
  function startArray(fill:boolean){
    if(readOnly||wire.trace.length)return;
    if(mode!==modes[0])switchMode(modes[0]);
    showRight(true);arrays.start(fill);
  }
  function openInverter(){
    if(wire.trace.length)return;
    switchMode('Electrical Design');
    if(!drawing.inverters.length&&!readOnly)chooseTool('Inverter');
    else if(!current&&drawing.strings.length)focusString((drawing.strings.find(s=>!s.inverter)??drawing.strings[0]).id);
    showInputs(true);showRight(true);
  }
  function editCable(){
    if(readOnly||wire.trace.length||!drawing.strings.length)return;
    switchMode('Electrical Design');
    wire.pickLink('');
    if(!current)focusString((drawing.strings.find(s=>s.inverter)??drawing.strings[0]).id);
    chooseTool('Drag cables');showRight(true);
  }
  function previewRow(){
    const next=[...available].sort((a,b)=>a.y-b.y||a.x-b.x);
    if(!next.length)return;
    wire.preview(next.filter(p=>Math.abs(p.y-next[0].y)<.01).map(p=>p.id));
    document.querySelector<SVGSVGElement>('svg.plan')?.focus({preventScroll:true});
  }
  function focusCanvas(){
    requestAnimationFrame(()=>document.querySelector('.planboard')?.scrollIntoView({block:'center',inline:'nearest'}));
  }
  // Ribbon and command search open the same tools, with the current selection.
  const idle=!loading&&!blocked&&!wire.trace.length&&!wire.start&&!sketching&&!arrays.area&&!cabinet.pending;
  const editCommand=(run:()=>void)=>idle&&!equipmentDisabled?run:undefined;
  const viewCommand=(run:()=>void)=>idle?run:undefined;
  function openStudy(target:StudyTarget){
    switchMode(target==='compare'?'Analysis':'3D');
    targetStudy(target);
  }
  function openReview(target:ExportStart|'Compare'){
    switchMode(target==='Compare'?'Revisions':'Exports');
    targetReview(target);
  }
  const ribbonCommands:RibbonCommands={
    'Roof levels':editCommand(()=>showLevels({action:'Dimensions'})),
    'Raise area':editCommand(()=>showLevels({action:'Raise area'})),
    'Roof walls':editCommand(()=>openStudy('roofWalls')),
    'Villa wall':editCommand(()=>openStudy('wall')),
    'Fill roof':editCommand(()=>showLevels({action:'Fill roof'})),
    'Fit row':editCommand(()=>showLevels({action:'Fit row'})),
    'Move panels':editCommand(()=>showLevels({action:'Move panels'})),
    'Mounting presets':editCommand(()=>showLevels({action:'Structures',tool:'Preset'})),
    'Match structure':editCommand(()=>showLevels({action:'Structures',tool:'Match'})),
    'Align to edge':editCommand(()=>showLevels({action:'Structures',tool:'Align'})),
    'Optimizers':editCommand(()=>showOptimizers(true)),
    'Cable sizing':viewCommand(()=>{focusDesk({installation:true});openEngineering();}),
    'Trace circuits':viewCommand(()=>{switchMode('Validation');setReviewView('Trace circuits');}),
    'Find inverter':viewCommand(()=>{switchMode('Validation');setReviewView('Find inverter');}),
    'Validation center':viewCommand(()=>switchMode('Validation')),
    'Strings & MPPTs':editCommand(()=>planWiring('strings')),
    'Routes & cables':editCommand(()=>planWiring('routes')),
    'Mount equipment':editCommand(()=>openStudy('assembly')),
    'Place AC board':editCommand(()=>cabinet.place('AC')),
    'Place DC box':editCommand(()=>cabinet.place('DC')),
    'Edit dimensions':mode==='2D Layout'?editCommand(()=>precision.show('Dimensions')):undefined,
    'Saved 2D views':viewCommand(()=>controls.current?.views()),
    'Straighten':viewCommand(()=>controls.current?.straighten()),
    '3D views':viewCommand(()=>openStudy('views')),
    'Shade map':viewCommand(()=>openStudy('shade')),
    'Compare runs':viewCommand(()=>openStudy('compare')),
    'Review & fix':viewCommand(()=>switchMode('Validation')),
    'Compare revisions':viewCommand(()=>openReview('Compare')),
    'Export readiness':viewCommand(()=>openReview('Review findings')),
    'Bill of quantities':viewCommand(()=>openReview('Bill of quantities')),
    'Review package':viewCommand(()=>openReview('Review package')),
    'Installation set':viewCommand(()=>openReview('Installation set')),
  };
  const palette:[string,()=>void][]=[
    ...modes.map((m):[string,()=>void]=>[m,()=>switchMode(m)]),
    ...(canvasMode?tools.map((t):[string,()=>void]=>[t,()=>{chooseTool(t);focusCanvas();}]):[]),
    [advanced?'Switch to Classic workspace':'Open Advanced workspace',()=>workspace(!advanced)],
    ['Toggle Explorer',()=>showLeft(!left)],['Toggle inspector',()=>showRight(!right)]
  ];
  if(canvasMode)for(const [name,run] of Object.entries(ribbonCommands))if(run)palette.push([name,run]);
  if(mode==='2D Layout'&&!equipmentDisabled){
    for(const command of precisionCommands)if(!palette.some(([label])=>label===command))
      palette.push([command,()=>precision.command(command)]);
  }
  if(canvasMode&&!equipmentDisabled)palette.push(['Place AC distribution board',()=>cabinet.place('AC')],['Place DC combiner box',()=>cabinet.place('DC')]);
  if(canvasMode&&!equipmentDisabled)palette.push(['Project Equipment',()=>pickEquipment('module')]);
  if(canvasMode)palette.push(['Panel numbering',()=>{showRight(true);requestAnimationFrame(()=>{
    const editor=document.querySelector<HTMLDetailsElement>('.cad-labels');if(editor){editor.open=true;editor.scrollIntoView({block:'nearest'});}
  });}],['Select unassigned modules',()=>{chooseTool('Select');setActive('');select(drawing.panels.filter(p=>!wired.has(p.id)).map(p=>p.id));}],
    ['Select wired modules',()=>{chooseTool('Select');setActive('');select([...wired]);}],
    ['Toggle directional selection',()=>{direction(!directional);localStorage.setItem('sc.directional',directional?'0':'1');}]);
  if(!viewingRevision)palette.push(['Electrical engineering',openEngineering]);
  if(mode===modes[0])palette.push(['Roof dimensions',roofSettings]);
  if(canvasMode)palette.push(['Fit drawing',()=>controls.current?.fit()],['Locate selection',()=>controls.current?.locate()],['Toggle canvas only',()=>setOnly(!only)],['Open layout planner',openPlanner]);
  if(canvasMode)palette.push(['Fit',()=>controls.current?.fit()],['Zoom in',()=>controls.current?.zoom(.8)],['Zoom out',()=>controls.current?.zoom(1.25)],['Grid',()=>setGrid(!grid)],['Snap',()=>setSnap(!snap)],['Ortho',()=>{setOrtho(!ortho);setPolar(false)}],['Fast string',fastString],['Flip sides',flip],['Brush select',()=>chooseTool('Brush select')],['Distance',()=>chooseTool('Distance')]);
  if(mode===modes[0]&&!readOnly)palette.push(['Import roof plan',importRoof],['Generate grid',()=>arrays.start()],['Fill area',()=>arrays.start(true)],['Optimize',openPlanner]);
  if(!disabled)palette.push(['Save draft',()=>void save()],['Save as copy',()=>void save(true)]);
  const undo=!disabled&&past.current.length?()=>history(true):undefined;
  const redo=!disabled&&future.current.length?()=>history(false):undefined;
  const canAct=canvasMode&&!wire.trace.length&&!wire.start&&!sketching&&!arrays.area;
  const frames=chosenFrames(drawing,selected);
  const positionFixed=frames.length>0&&frames.every(f=>f.positionLocked);
  const frameName=frames.length===1?frames[0].name:frames.length+' structures';
  const frameActions=!!frames.length&&mode==='2D Layout'&&frames.every(f=>selected.includes(f.id))&&frames.length===selected.length;
  const pickedFeature=featureEdits.active;
  const circuit=drawing.strings.find(s=>s.id===selected[0]);
  const inverter=drawing.inverters.find(i=>i.id===selected[0]);
  const canModify=!equipmentDisabled&&canAct;
  function properties(){
    showRight(true);
    requestAnimationFrame(()=>{
      const host=inspector.current;
      if(!host)return;
      host.scrollTop=0;
      const target=host.querySelector<HTMLElement>(frameActions?'.assembly-controls':pickedFeature?'.feature-panel':inverter?'.inverter-inspector':'.studio-tool-info');
      target?.scrollIntoView({block:'nearest'});
    });
  }
  function lockFrames(){
    if(canModify&&frames.length)edit(withFrameLock(drawing,frames,!positionFixed));
  }
  function reverseFrames(){
    if(canModify&&frameActions)edit(reverseMounts(drawing,frames));
  }
  function context(x:number,y:number,id?:string){
    if(!canAct)return;
    if(id&&!selected.includes(id)){
      if(drawing.strings.some(s=>s.id===id))focusString(id);
      else pick(id);
    }
    setMenu({x,y,blank:!id});
  }
  const actions:[string,()=>void][]=[];
  if(menu&&!menu.blank&&selected.length){
    actions.push(['Properties',properties],['Locate selection',()=>controls.current?.locate()]);
    if((panels.length||frameActions)&&selectedModules.length)actions.push(['Edit tilt',openTilt]);
    if(frameActions&&canModify)actions.push(['Reverse facing',reverseFrames]);
    if(frames.length&&canModify)actions.push([positionFixed?'Unlock position':'Lock position',lockFrames]);
    if(panels.length&&canModify&&!locked)actions.push(['Flip sides',flip],['Rotate and reflow',()=>orient(!panels[0].landscape)],['Make string',reviewSelection]);
    if(pickedFeature&&mode==='2D Layout'&&tool==='Select'&&canModify)actions.push(
      ['Copy '+pickedFeature.name,featureEdits.copy],['Duplicate',()=>featureEdits.insert(pickedFeature)],['Rotate 90°',()=>featureEdits.rotate(90)]);
    if(inverter)actions.push(['Inverter inputs',openInverter]);
    if(circuit){
      actions.push(['Inspect string',()=>inspectString(circuit.id)]);
      if(canModify)actions.push(['Edit cable',editCable]);
    }
    if(canModify&&!locked&&!fixedFrame(drawing,selectedIds))actions.push([frameActions?'Remove frame, keep panels':'Delete selection',erase]);
  }
  if(menu?.blank&&mode==='2D Layout'){
    actions.push(['Roof dimensions',roofSettings]);
    if(canModify)actions.push(['Import roof plan',importRoof],['Panel array',()=>startArray(false)]);
    if(canModify&&featureEdits.clipboard&&tool==='Select')actions.push(['Paste',()=>featureEdits.insert()]);
  }
  actions.push(['Select',()=>chooseTool('Select')],['Fit drawing',()=>controls.current?.fit()],['Pan',()=>chooseTool('Pan')],['Commands…',()=>setCommands(true)]);
  const [prompt,ask]=useState<Prompt>();
  const [ghost,paint]=useState<Result>();
  const [roofMode,roofKeys]=useState(false);
  const [featureLocks,setFeatureLocks]=useState<string[]>([]);
  useEffect(()=>{if(selected.length||tool!=='Select'||mode!=='2D Layout')roofKeys(false)},[selected,tool,mode]);
  const sceneKeys=useRef<((a:KeyAction)=>void)>();
  const routing=tool==='Route +'||tool==='Route −';
  const contexts:Scope[]=arrays.area?['Panel array']:routing?['Drawing cable']:[];
  if(!contexts.length){
    if(canvasMode){
      if(tool==='Drag cables'&&current)contexts.push('Cable');
      else if(circuit)contexts.push('String');
      else if(pickedFeature)contexts.push('Wall or obstacle');
      else if(frames.length&&frames.every(f=>selected.includes(f.id))&&frames.length===selected.length)contexts.push('Structures');
      else if(panels.length===selected.length&&panels.length)contexts.push('Panels');
      else if(inverter&&selected.length===1)contexts.push('Inverter');
      else if(!selected.length&&roofMode&&mode==='2D Layout')contexts.push('Roof');
      contexts.push(mode==='2D Layout'?'2D Layout':'Electrical Design');
    }else if(mode==='3D'){
      if(selectedModules.length)contexts.push('3D selection');
      contexts.push('3D');
    }
    contexts.push('Global');
  }
  const bindings=useKeys(user.id,contexts,precision,shortcut,!!(levels||wiringOpen||prompt||commands||engineering||planning||importing||equipmentKind||menu||loading||blocked||editingLayers||sketching||wire.trace.length||wire.tracing()||cabinet.pending||reviewRows),()=>!!controls.current?.moving());
  palette.push(['Keyboard shortcuts',bindings.launch]);
  function exact(action:KeyAction){
    ask({action,...transform(drawing,selected,action),commit(result){
      if(!edit(result.drawing))return false;
      if(result.ids)select(result.ids);
      return true;
    }});
  }
  function revealCable(action:KeyAction){
    showRight(true);setOnly(false);
    if(tool!=='Drag cables')editCable();
    if(!wire.link&&!wire.section&&wire.cablePart==='all'&&current?.inverter)wire.selectSection({id:current.id,pole:'positive',index:0});
    const find=(tries:number)=>{
      const host=inspector.current;
      const selector=action==='Cable tray'?'.share-tray,.tray-editor':action==='Cable lengths'?'.route-lengths':
        action==='Wall crossing'?'.wall-pass button[aria-expanded]':action==='Align cables'?'[data-key-action="align"]':
        action==='Insert bend'?'[data-key-action="break"]':action==='Remove bend'?'[data-key-action="remove"]':'';
      const target=selector?host?.querySelector<HTMLElement>(selector):Array.from(host?.querySelectorAll('summary,button')??[]).find(el=>
        el.textContent?.includes(action==='Earth points'?'Edit earth points':'Individual cable settings')) as HTMLElement|undefined;
      if(!target){if(tries>0)setTimeout(()=>find(tries-1),50);else setMessage('Select a compatible cable section in Edit cable first.');return}
      for(let p=target.parentElement;p;p=p.parentElement)if(p instanceof HTMLDetailsElement)p.open=true;
      target.scrollIntoView({block:'nearest'});
      if(target instanceof HTMLButtonElement){
        if(target.disabled)setMessage('This command is unavailable for this section.');
        else if(target.getAttribute('aria-expanded')!=='true')target.click();
      }
    };
    requestAnimationFrame(()=>find(10));
  }
  function shortcut(action:KeyAction){
    try{
      const view=modes.find(v=>v===action);
      if(view){switchMode(view);return}
      if(mode==='3D'){sceneKeys.current?.(action);return}
      if(action==='Fit drawing')return controls.current?.fit();
      if(action==='Locate selection')return controls.current?.locate();
      if(action==='Select'||action==='Pan'||action==='Box select'||action==='Brush select')return chooseTool(action);
      if(action==='Cancel placement'||action==='Finish cable'){chooseTool('Select');return}
      if(action==='Cancel move')return controls.current?.cancel();
      if(equipmentDisabled){setMessage('Finish the current edit or obtain edit access first.');return}
      if(action==='Constrain X'||action==='Constrain Y')return controls.current?.constrain(action==='Constrain X'?'x':'y');
      if(action==='Finish move')return controls.current?.finishMove();
      if(action==='Exact move'){controls.current?.cancel();return exact('Move')}
      if(action==='Move'&&!selected.length){chooseTool('Select');setMessage('Select objects to move, then press Move.');return}
      if(action==='Panel array')return startArray(false);
      if(action==='Inverter')return openInverter();
      if(action==='Edit cable')return editCable();
      if(action==='Fast string')return fastString();
      if(action==='Make string')return reviewSelection();
      if(action==='Place panels'){if(!controls.current?.isDragging())arrays.commit();return}
      if(action==='Flip array')return arrays.flip();
      if(action==='Rotate array')return arrays.rotate();
      if(action==='Next gap')return arrays.focusGap();
      if(['Add row','Remove row','Add column','Remove column'].includes(action))return arrays.adjust(action.endsWith('row')?'rows':'columns',action.startsWith('Add')?1:-1);
      if(action==='Lock selection'){
        const update=<T extends {id:string;locked?:boolean},>(p:T)=>selected.includes(p.id)?{...p,locked:!locked}:p;
        change({...drawing,panels:drawing.panels.map(update),inverters:drawing.inverters.map(update)});return
      }
      if(action==='Lock position')return lockFrames();
      if(action==='Lock feature'&&pickedFeature){
        const on=!featureLocks.includes(pickedFeature.id);
        setFeatureLocks(on?[...featureLocks,pickedFeature.id]:featureLocks.filter(id=>id!==pickedFeature.id));
        setMessage(pickedFeature.name+(on?' locked for this editing session.':' unlocked.'));return
      }
      if(locked&&action!=='Duplicate'&&action!=='Copy from base')throw Error('Unlock selected objects first.');
      if(action==='Delete selection')return erase();
      if(action==='Rotate 90°'||action==='Rotate −90°'){
        const result=transform(drawing,selected,'Rotate').preview([action==='Rotate 90°'?90:-90]);
        edit(result.drawing);return
      }
      if(action==='Flip polarity')return flip();
      if(action==='Orientation')return orient(!panels[0].landscape);
      if(action==='Group'||action==='Ungroup'){change(groupPanels(drawing,panels,action==='Group'));return}
      if(action==='Copy from base'||action==='Save block'||action==='Offset'){
        if(mode!=='2D Layout')switchMode('2D Layout');
        precision.command(action==='Save block'?'Create block':action);return
      }
      if(action==='Reverse facing'){edit(reverseMounts(drawing,frames));return}
      if(action==='One plane each'){edit(onePlanePerFrame(drawing,frames));return}
      if(action==='Separate rows'||action==='Merge structures'||action==='Create structure'){
        if(action==='Merge structures'&&frames.length<2)throw Error('Select at least two structures.');
        const ids=selectedModules.map(p=>p.id);
        const next=assemble(drawing,ids,action==='Separate rows'?'rows':'plane',frames[0]?.tilt??0,frames[0]?.plane==='back');
        if(edit(next))select([...new Set(next.panels.filter(p=>ids.includes(p.id)).map(p=>p.structureId!))]);
        return
      }
      if(action==='Align structures'||action==='Align row'||action==='Align column'){
        if(frames.length<2)throw Error('Select at least two structures.');
        if(action==='Align structures'){properties();setMessage('X aligns a row · Y aligns a column · S sets spacing');return}
        edit(alignFrames(drawing,frames[0],frames,action==='Align row'?'row':'column',0));return
      }
      if(action==='Flip mounting side'&&inverter){edit(flipMount(drawing,inverter.id));return}
      if(action==='Flip outline'&&pickedFeature){
        const {x,w}=featureBox(pickedFeature);
        edit(setFeatures(drawing,[{...pickedFeature,points:pickedFeature.points.map(p=>({...p,x:2*x+w-p.x})).reverse()}]));return
      }
      if(action==='Copy feature')return featureEdits.copy();
      if(action==='Edit corners'&&pickedFeature){
        const f=pickedFeature;
        ask({action,input:{labels:f.points.flatMap((_,i)=>['X'+(i+1)+' cm','Y'+(i+1)+' cm']),values:f.points.flatMap(p=>[p.x,p.y])},preview:v=>{
          if(!v.every(Number.isFinite))throw Error('Enter coordinates for each corner.');
          return {drawing:setFeatures(drawing,[{...f,points:f.points.map((_,i)=>({x:v[2*i],y:v[2*i+1]}))}])}
        },commit:r=>edit(r.drawing)});return
      }
      if(action==='Roof dimensions'||action==='Roof corners'){roofSettings();setMessage('Drag the roof handles or enter exact dimensions.');return}
      if(action==='Perimeter walls'){chooseTool('Wall');showRight(true);return}
      if(action==='Reverse string'&&current){
        if((current.positive?.length||current.negative?.length||current.jumpers?.length)&&!confirm('Reverse this string and reset its custom cable bends?'))return;
        wire.patch(current,{panels:[...current.panels].reverse(),positive:undefined,negative:undefined,jumpers:undefined});return
      }
      if(action==='Connect to MPPT'){openInverter();return}
      if(action==='Cable spacing'){
        ask({action,input:{labels:['Spacing mm'],values:[wire.spacing.cm*10]},preview:([n])=>{
          if(!(n>=50&&n<=1000))throw Error('Enter 50–1000 mm.');
          return {drawing};
        },commit:(_,values)=>{wire.spacing.update(values[0]/10);return true}});return
      }
      if(action==='Free routing'||action==='Horizontal route'||action==='Vertical route'||action==='Undo bend'||action==='Cancel cable'){
        wire.keyboard(action);if(action==='Cancel cable')chooseTool('Select');return
      }
      if(['Cable tray','Align cables','Earth points','Cable lengths','Wall crossing','Cable properties','Insert bend','Remove bend'].includes(action))return revealCable(action);
      exact(action);
    }catch(e){setMessage((e as Error).message)}
  }
  const title=frameActions?frameName:pickedFeature?.name??circuit?.name??(inverter?inverterName(drawing,inverter.id):
    panels.length===1?'Module '+(drawing.panels.indexOf(panels[0])+1):selected.length+(panels.length===selected.length?' modules':' objects'));
  const quick=canAct&&!only&&!cabinet.selected&&!cabinet.pending&&!precision.active&&tool==='Select'&&!!selected.length&&reviewRows!==drawing&&
    <QuickProperties name={title} ids={selected} more={(x,y)=>context(x,y,selected[0])}>
      {selectedModules.length>0?<button title="Edit tilt" aria-label="Adjust selection tilt" onClick={openTilt}>
        <Icon name="tilt"/>{frameActions&&frames.length===1&&(!selectedModules.some(p=>p.inclination?.tilt!==undefined)||frames[0].plane)?Number(frames[0].tilt.toFixed(2))+'°':'Tilt'}
      </button>:<button title="Properties" aria-label="Show selection properties" onClick={properties}><Icon name="sliders"/></button>}
      {!!frames.length&&<button disabled={!canModify} aria-label={positionFixed?'Unlock selected structures':'Lock selected structures'}
        title={(positionFixed?'Unlock ':'Lock ')+frameName} onClick={lockFrames}><Icon name={positionFixed?'lock':'unlock'}/></button>}
      {circuit&&canModify&&<button onClick={editCable} aria-label="Edit selected cable"><StudioIcon name="cable"/></button>}
    </QuickProperties>;
  const assigned=drawing.strings.reduce((n,s)=>n+s.panels.length,0);
  return <div className={'editor studio workbench'+(compact?' studio-compact':'')+(only?' canvas-only':'')+(canvasMode||solar||mode==='Revisions'||mode==='Exports'?' in-plan':'')} style={{'--left':localStorage.getItem('sc.panel.left')??(compact?'clamp(204px,16vw,265px)':'222px'),'--right':localStorage.getItem('sc.panel.right')??(compact?'clamp(270px,19.5vw,352px)':'262px')} as React.CSSProperties}>
    {optimizerDesk&&!equipmentDisabled&&<OptimizerDesk d={drawing} selected={selected} change={change} close={()=>showOptimizers(false)}/>}
    {bindings.dialog}{prompt&&<Exact prompt={prompt} paint={paint} close={()=>{ask(undefined);paint(undefined);focusCanvas()}}/>}
    {levels&&<LevelEditor start={levels} d={drawing} selected={selected} locks={featureLocks} lock={setFeatureLocks} hidden={levelHidden}
      hide={ids=>{setLevelHidden(ids);select([]);}} change={change} close={ids=>{showLevels(undefined);if(ids)select(ids);}}/>}
    {wiringOpen&&<WiringPlanner manual={()=>{planWiring(undefined);fastString();}} shade={sunSample} start={wiringOpen} d={drawing} selected={selected} close={()=>planWiring(undefined)}
      apply={next=>{if(change(next)){planWiring(undefined);switchMode('Electrical Design');}}}
      trace={id=>{planWiring(undefined);inspectString(id);}}/>}
    <DesignBar planner={canvasMode||mode==='3D'?editCommand(()=>planWiring('auto')):undefined}
      levels={canvasMode||mode==='3D'?ribbonCommands['Roof levels']:undefined} advanced={advanced} workspace={workspace} compact={compact} expand={toggleRibbon} editing={editing} revisions={()=>switchMode('Revisions')} drawing={drawing} id={documentId} version={version} readOnly={!membership(user).write} archived={archived}
      dirty={dirty} loading={loading} disableSave={disabled} onSave={copy=>void save(copy)}
      undo={undo} redo={redo}
      validate={()=>switchMode('Validation')} canvas={canvasMode} only={only} toggle={()=>setOnly(!only)}
      commands={()=>setCommands(true)} message={setMessage} recent={recent}/>
    {importing&&<Suspense fallback={<div className="notice">Opening roof plan tools…</div>}>
      <RoofPlanImport editingLayers={editingLayers} drawing={drawing} close={()=>showImport(false)} apply={next=>{
        if(equipmentDisabled||!change(next))return false;
        showImport(false);select([]);setActive('');showLeft(true);
        setLayers(current=>current.filter(name=>name!=='Roof boundary'&&name!=='Dimensions'));
        requestAnimationFrame(()=>{controls.current?.fit();focusCanvas();});
        return true;
      }}/>
    </Suspense>}
    {equipmentKind&&<EquipmentPicker preferred={recommended} drawing={drawing} editMessage={message} initial={equipmentKind} disabled={equipmentDisabled} spacing={arrays.o}
      change={next=>{
        if(!change(next))return false;
        if(next.roof!==drawing.roof)requestAnimationFrame(()=>controls.current?.fit());
        return true;
      }} close={()=>{pickEquipment(undefined);recommend(undefined);}}/>}
    {engineering&&<EngineeringDesk {...deskFocus} save={revision=>void save(false,revision)} saving={saving} message={message} d={drawing} report={screening} readOnly={readOnly}
      change={change} close={()=>{showEngineering(false);focusDesk({});
        if(location.search==='?view=engineering')window.history.replaceState(null,'',location.pathname);}} inspect={inspectString} id={documentId} version={version} dirty={dirty}/>}
    {planning&&<Planner origin={study.origin} headers={editing.headers} weather={study.input} d={drawing} version={version} dirty={dirty} saving={saving} id={documentId} save={()=>void save()} message={message} close={()=>plan(false)} accept={(next,v)=>{
      change(next,true);setVersion(v);setSaved(next);recovery.discard();plan(false);
      select(next.layout?.added??[]);setActive('');setConflict(false);
      window.history.replaceState(null,'',drawingUrl(documentId));
      try{localStorage.setItem(recentKey,documentId)}catch{}
      requestAnimationFrame(()=>controls.current?.fit());focusCanvas();
    }}/>}
    {recovery.banner}
    {commands&&<Commands close={()=>setCommands(false)} items={palette}/>}
    {editing.stale&&!conflict&&<div className="ed-alert">The server has {editing.remote?.archived?'an archived drawing':'v'+editing.remote?.version}. <button onClick={()=>{if(!dirty||confirm('Discard unsaved edits and open the server version?')){recovery.discard();location.reload();}}}>Open latest</button></div>}
    {receipt!==undefined&&!message&&!dirty&&<div className="cad-receipt" role="status">Drawing saved · Version {receipt}</div>}
    {message && <div role="alert" className="ed-alert">{message} {!conflict&&<button className="cad-dismiss" aria-label="Dismiss message" onClick={()=>setMessage('')}>×</button>} {conflict && <><button onClick={()=>void save(true)}>Save a copy</button><button onClick={()=>{if(confirm('Discard your local changes and open the saved drawing?')){recovery.discard();location.reload();}}}>Discard and reload</button></>}</div>}
    {loading||blocked? blocked?<p className="waiting"><a href="/drawings">Return to drawings</a> · <button onClick={()=>location.reload()}>Retry</button></p>:<Loading>Opening drawing…</Loading>:<>
    {!compact&&<nav className="modes" aria-label="Designer workspace">{modes.map((m,i)=>
      <button key={m} aria-label={m} aria-pressed={mode===m} onClick={()=>switchMode(m)}><em>0{i+1}</em>
        <span>{m}<small>{names[i]}</small></span></button>)}</nav>}
    <div className="design-stats">
      <b>●　{readOnly?'Read only':dirty?'Unsaved draft':version?'Saved draft':'New draft'}</b>
      <span>{drawing.panels.length} panels</span><span>{drawing.structures?.length??0} structures</span>
      <span>{drawing.inverters.length} inverters</span><span>{drawing.strings.length} strings ({drawing.strings.filter(s=>s.inverter).length} terminated)</span>
      <span>{drawing.panels.length-assigned} unassigned</span><span>{dcCapacity.toFixed(3)} kWp</span>
      <span>{screening.findings.filter(f=>f.level==='Limit').length} errors</span>
      <span>{issues.length+screening.findings.filter(f=>f.level==='Review').length} warnings</span>
    </div>
    {mode==='Exports'?<Exports start={reviewTarget==='Compare'?undefined:reviewTarget} validate={()=>switchMode('Validation')} design={drawing} change={change} key={documentId} id={documentId} version={version} dirty={dirty} write={!readOnly} saving={saving} save={()=>void save()} current={display} requested={exportVersion}/>:mode==='Revisions'?<Reviews compare={reviewTarget==='Compare'} key={documentId} editingState={editing} onExport={v=>switchMode('Exports',v)} id={documentId} user={user} version={version} archived={archived}
      blocked={dirty||saving||!!recovery.pending||conflict} headers={editing.headers} leave={editing.leave}
      restore={(next,v)=>{
        setDrawing(next);setSaved(next);setVersion(v);setActive('');select([]);setConflict(false);
        past.current=[];future.current=[];recovery.discard();setMessage('Restored as draft v'+v+'. Earlier revisions are preserved.');
      }}/>:solar?<SolarStudy optimizers={equipmentDisabled?undefined:()=>showOptimizers(true)} palette={palette} commands={()=>setCommands(true)} initialTarget={studyTarget} nav={nav} levelHidden={levelHidden} locks={featureLocks} setLocks={setFeatureLocks} advanced={advanced} {...study} sceneKeys={sceneKeys} featureEdits={featureEdits} spacing={wire.spacing} step={snap?step:0} message={setMessage} analysis={mode==='Analysis'} switchView={a=>switchMode(a?'Analysis':'3D')}
      id={documentId} version={version} dirty={dirty} d={drawing} selected={selected} select={select}
      readOnly={readOnly||!!recovery.pending||conflict} change={change} save={()=>void save()} saving={saving}/>:
    mode==='Single-line Diagram'?<>
      <div className="mode-summary"><div><strong>Single-line diagrams (SLD)</strong><small>{report.capacity.connectedDc.toFixed(2)} of {report.capacity.installedDc.toFixed(2)} kWp connected · Generate and edit equipment and cable labels.</small></div>
        <button onClick={()=>switchMode('2D Layout')}>Close single-line designer</button></div>
    <SingleLine locate={locateDiagram} selected={selected} sync={id=>{select(id?[id]:[]);setActive(drawing.strings.some(s=>s.id===id)?id:'');}} readOnly={readOnly} onSnapshot={setSnapshot} drawing={drawing} doc={documentId} version={version} dirty={dirty} saving={saving} change={change}
      save={()=>void save(false,true)} message={setMessage} inspect={inspectString} validate={()=>setMode('Validation')}/>
    </>:<>
    {compact&&!only&&<StudioToolbar shortcut={bindings.label} precision={openPrecision} precisionOpen={!!precision.page&&right&&mode==='2D Layout'} panels={<PanelToggles {...sides}/>} electrical={mode===modes[1]} placing={!!arrays.area} selection={panels.length} tool={tool} connecting={inputs} choose={next=>{if(next!=='Pan')setActive('');chooseTool(next)}} grid={startArray}
      tilt={drawing.panels.length&&!sketching?openTilt:undefined}
      rotate={()=>{if(arrays.area)arrays.rotate();else if(panels.length)orient(!panels[0].landscape);else{startArray(false);arrays.rotate()}}}
      flip={()=>{if(arrays.area)arrays.flip();else if(panels.length)flip();else{startArray(false);arrays.flip()}}}
      fast={fastString} inverter={openInverter} editCable={editCable} undo={undo} redo={redo}
      readOnly={readOnly} locked={readOnly||(!arrays.area&&locked)} hasStrings={!!drawing.strings.length}
      pending={!!wire.trace.length} fit={()=>controls.current?.fit()} toggle={toggleRibbon}/>}
    {canvasMode&&<Ribbon commands={ribbonCommands} importRoof={importRoof} engineering={openEngineering} tab={tab} setTab={setTab} electrical={mode===modes[1]} mode={v=>switchMode(modes[v?1:0])} tool={tool} choose={t=>{chooseTool(t);focusCanvas();}}
      wire={wire} locked={disabled} readOnly={readOnly} flip={flip} flipDisabled={readOnly||!panels.length||locked}
      flipOrientation={()=>orient(!panels[0]?.landscape)} fit={()=>controls.current?.fit()} locate={()=>controls.current?.locate()}
      sheet={()=>switchMode('Single-line Diagram')}
      grid={area=>{arrays.start(area);focusSection('arrays')}} planner={openPlanner} site={()=>focusSection('site')} roof={roofSettings}
      focus={focusSection} toggleMap={()=>setMap(!map)} map={map} user={user.name} workspace={membership(user).organization}
      cad={    <CadTools precision={mode===modes[0]&&!equipmentDisabled?openPrecision:undefined} features={featureEdits} enabled={!engineering&&!planning&&canvasMode&&!sketching&&!wire.enabled} drawing={drawing} selected={selected}
      select={select} change={change} edit={edit} message={setMessage} choose={chooseTool} controls={controls}/>
}
      extra={<Group name="Workspace">    <div className="studio-controls">
      <button onClick={()=>showLeft(!left)}>{left?'Hide':'Show'} Explorer</button>
      <button onClick={()=>showRight(!right)}>{right?'Hide':'Show'} inspector</button>
      <label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Snap movement</label>
      <label><input type="checkbox" checked={edges} onChange={e=>setEdges(e.target.checked)}/> Align/snap edges</label>
      <label>Snap step <input type="number" min="1" max="100" defaultValue={step} onChange={e=>{if(e.target.validity.valid&&e.target.value)setStep(Number(e.target.value));}}/></label>
      <label><input disabled={readOnly} type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Autosave draft (5 seconds)</label>
      <label><input type="checkbox" checked={sequence} onChange={e=>setSequence(e.target.checked)}/> String sequence</label>
      <label title="Left to right selects fully enclosed objects. Right to left also selects objects crossing the box."><input type="checkbox" checked={directional}
        onChange={e=>{direction(e.target.checked);localStorage.setItem('sc.directional',e.target.checked?'1':'0');}}/> Directional selection</label>
    </div>
</Group>}
      views={<Group name="Display">      <select aria-label="Drawing view" value={display} onChange={e=>{
        if(e.target.value==='wiring'&&mode==='2D Layout')switchMode('Electrical Design');
        setDisplay(e.target.value);
      }}>
        <option value="physical">Physical layout</option><option value="strings">String sequence / colors</option>
        <option value="mppt">MPPT color</option><option value="wiring">Wiring / polarity</option>
        <option value="clean">Clean installation layout</option><option value="number">Panel numbering</option>
      </select>
    <div className="studio-strip">
      <label>Active string<select value={active} onChange={e=>focusString(e.target.value)}>
        <option value="">Choose string</option>{drawing.strings.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button disabled={!current?.panels.length} onClick={()=>{select(current!.panels);requestAnimationFrame(()=>controls.current?.locate());focusCanvas();}}>Focus string</button>
      <label>Polarity<select value={pole} onChange={e=>setPole(e.target.value as 'positive'|'negative')}><option value="positive">Positive +</option><option value="negative">Negative −</option></select></label>
      <button disabled={!current?.[pole]?.length} onClick={()=>wire.route(pole,[])}>Reset selected cable</button>
      <label>Line weight<select value={weight} onChange={e=>setWeight(Number(e.target.value))}>
        <option value={3}>Thin</option><option value={5}>Medium</option><option value={8}>Thick</option></select></label>
      <label>String labels<select value={labels} onChange={e=>setLabels(e.target.value)}>
        <option value="full">Full name</option><option value="short">Short</option><option value="off">None</option></select></label>
      <label><input type="checkbox" checked={ends} onChange={e=>setEnds(e.target.checked)}/> START / END</label>
    </div>
</Group>}
      output={<Group name="Output"><button className="rb-big" onClick={()=>switchMode('Exports')}><Glyph name="print" color="#84ccff"/>Reports &amp; exports</button><div>      <button onClick={()=>void exportPlan(drawing.name).catch(()=>setMessage('Could not export PNG.'))}>PNG</button>
<button onClick={()=>window.print()}>Print layout</button></div></Group>}/>}
    {sketching && <div className="sketch-actions">
      <span>{measuring?tool+' · Snap to corners · Alt for free points':tool==='Obstacle'?'Click corners · Hold Ctrl for horizontal or vertical edges':'Click corners on the plan'} · {vertices.length} / {measuring&&tool!=='Area'?required:60}</span>
      <button disabled={!vertices.length} onClick={()=>setVertices(vertices.slice(0,-1))}>Undo point</button>
      <button disabled={vertices.length<required} onClick={finishPolygon}>{measuring?'Save dimension':'Finish polygon'}</button>
      <button onClick={()=>{chooseTool('Select');setMessage('');}}>Cancel</button>
    </div>}
    <div className="ed-body">
    {left&&canvasMode&&<aside className="ed-side"><div className="dark-panel objects"><h2>{compact?<><StudioIcon name="roof"/>Design explorer<button title="Search objects" aria-label="Find objects" onClick={()=>{showSearch(!search);setQuery('')}}><Glyph name="zoom"/></button></>:'Design Explorer'} <button aria-label="Collapse explorer" onClick={()=>showLeft(false)}>«</button></h2>{(!compact||search)&&<input aria-label="Search objects" placeholder="Search objects" value={query} onChange={e=>setQuery(e.target.value)}/>}
    <ProjectEquipment drawing={drawing} media={{module:moduleMedia,inverter:inverterMedia}} open={pickEquipment} disabled={equipmentDisabled}/>
    {(compact||mode===modes[0])&&<div className="studio-roof">
      {compact&&<><StudioIcon name="down" size={15}/>Main roof</>}
      <button type="button" onClick={roofSettings} title="Roof dimensions, plan alignment and setbacks">
        {!compact&&<StudioIcon name="roof" size={16}/>}Roof dimensions
      </button>
    </div>}
    <details key={String(compact)} open={!compact||!!query}><summary>{compact?<><StudioIcon name="panel" size={16}/>Panel array <small>{drawing.panels.length}</small></>:<>Roof 01 · <small>{drawing.panels.length} modules</small></>}</summary><div className="tree-scroll">{matches.slice(page*200,page*200+200).map(p=>treeRow(p.id,p.label,(multi,toggle)=>pick(p.id,multi,toggle),selectedIds.has(p.id)))}</div>
      {matches.length>200&&<div className="module-pages"><button aria-label="Previous modules" disabled={!page} onClick={()=>setModulePage(page-1)}>‹</button>
        <span>{page*200+1}–{Math.min(page*200+200,matches.length)} of {matches.length}</span>
        <button aria-label="Next modules" disabled={page*200+200>=matches.length} onClick={()=>setModulePage(page+1)}>›</button></div>}</details>
    {!!drawing.structures?.length&&<details className="tree-frames" open><summary>Structures</summary><div className="tree-scroll">{drawing.structures.map(s=>treeRow(s.id,s.name,(add,toggle)=>{pick(s.id,add,toggle);setActive('');chooseTool('Select');showRight(true);},selectedIds.has(s.id)||panelFrames.has(s.id),undefined,String(frameCounts.get(s.id)??0)))}</div></details>}
    <details className="studio-inverters" open><summary>Inverters</summary>{drawing.inverters.map((v,i)=>treeRow(v.id,inverterName(drawing,i),(multi,toggle)=>{chooseTool('Select');pick(v.id,multi,toggle);showRight(true)},selected.includes(v.id),'#a5bad1',new Set(drawing.strings.filter(s=>s.inverter===v.id).map(s=>s.mppt+'/'+(s.port??1))).size+'/'+report.inverters[i].inputs.reduce((total,t)=>total+t.limit.ports,0)))}</details>
    <details open><summary>Strings {compact&&<small>{drawing.strings.length}</small>}</summary>
      {drawing.strings.map((s,i)=>treeRow(s.id,s.name,()=>{if(wire.trace.length)return setMessage('Confirm or cancel the pending string first.');if(compact&&mode===modes[0])inspectString(s.id);else focusString(s.id)},active===s.id,wireColor(i),String(s.panels.length)))}
      {compact&&<button className={'tree-row'+(tool==='Quick connect'?' chosen':'')} onClick={selectFree}><i style={{color:'#75baff'}}/>Unassigned<small>{available.length}</small></button>}</details>
    <p>Click to select · Shift/Ctrl to multi-select · Double-click to locate</p></div>
    <LayerList d={drawing} layers={layers} toggle={name=>{setLayers(layers.includes(name)?layers.filter(l=>l!==name):[...layers,name]);select([])}}/>
    <details className="explorer-tools" key={compact?'more':'all'} open={!compact}><summary>More tools</summary>
    {mode===modes[0]&&!readOnly&&<><button className="plan-launch" disabled={disabled} onClick={openPlanner}>Auto layout &amp; optimize</button>{(!compact||!arrays.area)&&arrays.controls}<Site importRoof={importRoof} d={drawing} change={change} selected={selected} select={ids=>{if(drawing.roof.regions?.some(r=>r.id===ids[0]))inspectFeature(ids);else select(ids);}} message={setMessage} start={t=>{chooseTool(t);focusCanvas()}}/></>}    <details className="drawing-doc"><summary>Drawing documentation · equipment and string schedules</summary>
      <p>{drawing.name} · {equipmentName(drawing,'module')} · {report.r.watts} W · {equipmentName(drawing,'inverter')} · {report.r.acKw} kW</p>
      {drawing.strings.map(s=><p key={s.id}>{s.name} · {s.panels.length} panels · {kw(s.panels,drawing).toFixed(3)} kWp · {s.inverter?inverterName(drawing,s.inverter)+' / MPPT '+s.mppt:'Unconnected'}</p>)}
    </details>
    <details open={!compact}><summary>Components &amp; creation tools</summary>
      <button onClick={roofSettings}>Roof plan &amp; layout</button>
      <p>{equipmentName(drawing,'module')} · {report.r.watts} W</p>
      <p>{equipmentName(drawing,'inverter')} · {report.r.acKw} kW</p>
      <a href="/catalog" target="_blank" rel="noreferrer">Equipment library ↗</a>
    </details>
    </details>
    {compact&&<div className="studio-total"><span>DC capacity</span><div>{dcCapacity.toFixed(2)} <small>kWp</small></div>
      <small>{drawing.panels.length} modules · {drawing.panels.some(p=>p.variant)?'Mixed equipment':report.r.watts+' W each'}</small></div>}</aside>}
    {left&&canvasMode&&<Resize side="left"/>}
    <section className="ed-center">
    {advanced&&canvasMode&&!only&&<div className="advanced-plan">
      <button aria-pressed={planElevation} onClick={()=>setElevation(!planElevation)}>Wall elevation</button>
      <select aria-label="Find mounted equipment" value={selected[0]??''} onChange={e=>{
        if(!e.target.value)return;
        const id=e.target.value;
        if(drawing.inverters.some(i=>i.id===id)){chooseTool('Select');select([id]);showRight(true);}
        else cabinet.pick(id);
        setElevation(true);
      }}>
        <option value="">Find mounted equipment…</option>
        {drawing.inverters.map((i,n)=>i.wallMount&&<option key={i.id} value={i.id}>{inverterName(drawing,n)}</option>)}
        {drawing.engineering?.boards?.map(b=>b.mount&&<option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <button onClick={()=>switchMode('3D')}>3D view</button>
    </div>}
    {compact&&!only&&<div className="studio-views">
      {modes.slice(0,2).map((m,i)=><button key={m} aria-label={m} aria-pressed={mode===m} onClick={()=>switchMode(m)}>
        <StudioIcon name={i?'bolt':'roof'} size={15}/>{i?'Electrical':m}</button>)}
      <button className="touch-context" aria-label="Canvas menu" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();context(r.left,r.bottom)}}><Icon name="dots"/></button>
    </div>}
    {canvasMode&&(!compact||!right||only)&&arrays.review}
    {canvasMode&&!!panels.length&&!arrays.area&&!wire.enabled&&reviewRows!==drawing&&<div className="selection-actions"><b>{panels.length===1?'1 panel selected':panels.length+' panels selected'}</b>
      {!compact&&<button disabled={!panels.length||locked} onClick={flip}>Flip ±</button>}
      {(!compact||panels.some(p=>p.landscape!==panels[0]?.landscape))&&!!panels.length&&mode===modes[0]&&[false,true].map(l=><button key={String(l)} disabled={locked||readOnly||panels.every(p=>p.landscape===l)} onClick={()=>orient(l)}>{l?'Set landscape':'Set portrait'}</button>)}
      <button disabled={!panels.length||readOnly} onClick={reviewSelection}>Make string</button>
      {mode===modes[0]&&rows.length>1&&<button disabled={readOnly||rows.length+drawing.strings.length>100} onClick={()=>review(drawing)}>String by row</button>}
      </div>}
      {canvasMode&&reviewRows===drawing&&rows.length>0&&<div className="array-review">
        <b>{rows.length} new strings</b><span>{rows.map(r=>r.length).join(' / ')} panels · left to right · skips wired panels</span>
        <button disabled={rows.length+drawing.strings.length>100} onClick={()=>{
          const strings=[...drawing.strings];
          for(const ids of rows)strings.push(newCircuit(strings,ids));
          if(change({...drawing,strings}))inspectString(strings[drawing.strings.length].id);
        }}>Confirm row strings</button><button onClick={()=>review(undefined)}>Cancel rows</button>
      </div>}
    {(mode===modes[0]||mode===modes[1])?<Plan nav={nav} levelHidden={levelHidden} viewTurns={viewTurns} setViewTurns={setViewTurns} previewEquipment={advanced&&planElevation?previewElevation:undefined} shortcutPreview={ghost?.drawing??elevationDraft?.drawing} cabinet={cabinet} precision={precision} wallSettings={wallSettings} resizeRoof={!disabled&&!conflict&&!recovery.pending} message={setMessage} compact={compact} directional={directional} tracking={tracking} grid={grid} layers={layers} ortho={ortho} polar={polar} coords={coords} context={context} quick={quick} inspect={inspectString} arrays={arrays} weight={weight} labels={labels} ends={ends} map={map} step={step} display={display} edges={edges} sequence={sequence} wire={wire} controls={controls} vertices={vertices} addPoint={point=>{
      if(vertices.length>=(measuring&&tool!=='Area'?required:60) || Math.abs(point.x)>10000 || Math.abs(point.y)>10000){
        setMessage('Use up to 60 corners within 100 m of the origin.');return;
      }
      setVertices([...vertices,point]);setMessage('');
    }} drawing={drawing} selected={selected} select={ids=>{if(tool==='Wall'||tool==='Box obstacle'){chooseTool('Select');inspectFeature(ids);return;}if(drawing.roof.regions?.some(r=>isFeature(r)&&r.id===ids[0])){inspectFeature(ids);return;}select(ids);setActive('');if(tool==='Draw structure'){chooseTool('Select');showRight(true);}}} change={edit} tool={tool} snap={snap} electrical={mode===modes[1]}/>:
    <Validation view={reviewView} choose={setReviewView} initialString={drawing.strings.find(s=>selected.includes(s.id)||s.panels.some(id=>selected.includes(id)))?.id??active}
      previewInverter={key=>{recommend(key);pickEquipment('inverter');}} editDevice={id=>{focusDesk({focusDevice:id});openEngineering();}}
      editString={id=>{focusDesk({focusString:id});openEngineering();}} preview={()=>{select([]);switchMode('Electrical Design');planWiring('strings');}} shade={sunSample} locate={locatePanels} disabled={!!(disabled||conflict||recovery.pending||wire.trace.length)} act={resolveCheck} engineering={openEngineering} drawing={drawing} change={change} message={setMessage} layout={issues} report={report}
      open={id=>resolveCheck({kind:'string',text:'',ids:[id]},'inspect')} showRatings={()=>{showRight(true);requestAnimationFrame(()=>document.querySelector('.ratings input')?.scrollIntoView({block:'nearest'}));}}/>}
    {canvasMode&&advanced&&planElevation&&!only&&<div className="plan-elevation" data-large={largeElevation}>
      <Suspense fallback={null}><WallElevation drawing={drawing} selected={selected} select={ids=>{
        if(ids.length===1&&drawing.engineering?.boards?.some(b=>b.id===ids[0]))cabinet.pick(ids[0]);
        else{select(ids);showRight(true);}
      }} disabled={!!equipmentDisabled||!!cabinet.pending||tool!=='Select'} change={change} message={setMessage}
        draft={elevationDraft} preview={previewElevation} hidden={noHidden} wiring={!layers.includes('DC wiring')}
        cables={()=>switchMode('Electrical Design')} large={largeElevation} expand={()=>maximise(!largeElevation)}/>
      </Suspense></div>}
    {canvasMode&&(!compact||commandLine)&&<CommandLine items={palette} tool={tool} commands={()=>setCommands(true)} message={setMessage}/>}
    {menu&&canAct&&<ContextMenu at={menu} close={()=>setMenu(undefined)} items={actions}/>}
    {canvasMode&&<div className="hint">{compact&&<><StudioIcon name={arrays.area?'array':tool==='Quick connect'?'string':tool==='Pan'?'pan':tool==='Brush select'?'brush':tool==='Drag cables'?'cable':'select'}/><b>{tool==='Quick connect'?'Fast string':tool==='Place grid'?'Panel array':tool==='Drag cables'?'Edit cable':tool}</b></>}<span>{arrays.area?'Enter to place panels · Escape to cancel':tool==='Brush select'?'Sweep to select panels · Shift adds · Ctrl removes · Make string to review':tool==='Move / turn building'?'Drag a roof to move · Circular arrow to rotate':tool==='Add text'?'Click to add or edit text · Drag a label to move':tool==='Ruler'?'Click two points to measure · Escape to finish':compact&&tool==='Drag cables'?(wire.tray?'Double-click to split · Drag a section · Shift-drag the whole tray · Esc cancels':wire.insertBend?'Drag a line to add a bend · Double-click a square to remove it':'Drag near a cable to snap parallel · Hold Alt while moving to bypass · Alt-drag to add a bend'):wire.enabled?wireHint(wire):mode==='Electrical Design'&&tool==='Select'?'Click an MPPT to connect the active string · Drag a terminal to connect or drag any cable to bend it':tool==='Wall'?'Drag a wall or apply roof walls in Properties':tool==='Box obstacle'?'Drag opposite corners to draw an obstacle':tool==='Draw structure'?'Drag opposite corners to draw a mounting structure.':sketching?'Finish polygon closes the last edge · Escape cancels':tool==='Module'||tool==='Inverter'?'Click the plan to place equipment.':tool==='Pan'?'Drag to pan the drawing.':'Drag empty space to box select · Ctrl-click toggles · Ctrl-drag straight · Ctrl+Shift-drag copies'}</span></div>}</section>
    {right&&canvasMode&&<Resize side="right"/>}
    {right&&<aside ref={inspector} className="ed-side props">{mode==='Validation'?<RatingEditor drawing={drawing} change={change} message={setMessage}/>:<><div className="dark-panel"><h2>{compact?<><StudioIcon name="adjust"/>Properties</>:'Properties Inspector'} <button aria-label="Collapse inspector" onClick={()=>showRight(false)}>»</button></h2>
    <div className="selection-box"><small>{selected.length?'SELECTION':'DRAWING'}</small><b>{drawing.name}</b></div>
    <div className="summary-grid">Panels<b>{drawing.panels.length}</b>Structures<b>{drawing.structures?.length??0}</b>DC capacity<b>{dcCapacity.toFixed(3)} kWp</b></div></div>
    {canvasMode&&<SpacingTools d={drawing} ids={selected} disabled={readOnly||saving} change={change} message={setMessage}/>}
    {mode==='Electrical Design'&&<CabinetInspector c={cabinet} report={screening}/>}
    {mode==='2D Layout'&&!arrays.area&&<>
      {mode==='2D Layout'&&precision.page&&!readOnly&&<PrecisionPanel cad={precision} d={drawing} selection={selected} edges={edges} toggle={setEdges}/>}
      {compact&&frameActions&&tool==='Select'&&<div className="mount-selection">
        <small>Mounting structure{frames.length>1?'s':''}</small>
        <strong>{frameName}</strong>
        <div>Panels<b>{selectedModules.length}</b></div>
        <div>DC capacity<b>{Number(kw(selectedModules,drawing).toFixed(3))} kWp</b></div>
        <div>Mounting<b>{frames.every(f=>f.plane)?'One plane':frames.some(f=>f.plane)?'Mixed':'Separate rows'}</b></div>
      </div>}
      {tool==='Wall'?<WallBuilder d={drawing} select={inspectFeature} change={change} disabled={disabled} settings={wallSettings} set={configureWall}
        close={()=>chooseTool('Select')}/>:tool==='Box obstacle'?<section className="feature-panel"><b>Obstacle</b>
        Drag opposite corners for a rectangle. Set length, width and height after release.
        <small>For a free outline use Site → Obstacle. Hold Ctrl for straight edges.</small>
        <button onClick={()=>chooseTool('Select')}>Cancel</button></section>:
        <FeatureControls edits={featureEdits} d={drawing} selected={selected} select={inspectFeature} disabled={disabled} change={change}/>}
      {selected.length>0&&(drawing.structures?.some(s=>selected.includes(s.id))||drawing.panels.some(p=>p.structureId&&selected.includes(p.id)))&&<PlanSun study={study} north={drawing.roof.north??0}/>}
      <AssemblyControls drawing={drawing} selected={selected} select={select} change={edit} disabled={disabled}/>
      <FrameSpacing d={drawing} selected={selected} change={edit} disabled={disabled}/>
      <SelectedTilt plan d={drawing} selected={selected} select={select} readOnly={readOnly} change={change}/>
      {!disabled&&!locked&&panels.length>0&&panels.length===selected.length&&
        <PanelOffset key={selected.join('/')} drawing={drawing} ids={selected} change={change} message={setMessage}/>}
      <GroupPicker d={drawing} selected={selected} select={ids=>{select(ids);setActive('');}}/>
    </>}
    {!compact&&tool==='Drag cables'&&!readOnly&&<>
      <CableSpacing spacing={wire.spacing} only={current?.id}/>
      <PlanRoute drawing={drawing} wire={wire}/>
    </>}
    {compact&&<>
      {arrays.area&&arrays.controls}
      {!arrays.area&&!inputs&&(!current||mode===modes[0])&&!drawing.inverters.some(v=>selectedIds.has(v.id))&&['Select','Pan','Brush select'].includes(tool)&&
        <StudioSelection drawing={drawing} panels={selectedModules} tool={tool} unassigned={available.length} selectFree={selectFree}/>}

      {mode===modes[1]&&<>
        <StudioInspector drawing={drawing} wire={wire} tool={tool} free={available} readOnly={readOnly} showInverter={inputs}
          quick={previewRow} exit={()=>chooseTool('Select')} place={()=>chooseTool('Inverter')} editCable={editCable}/>
        <InverterInputs compact drawing={drawing} wire={wire} report={report} readOnly={readOnly}/>
        {tool==='Quick connect'&&<StudioShortcuts/>}
      </>}
    </>}
    <label>Drawing name<input key={drawing.name} defaultValue={drawing.name} maxLength={80} onBlur={e=>{const name=e.target.value.trim();if(name&&name!==drawing.name)change({...drawing,name});else e.target.value=drawing.name;}}/></label>
    <Inspector d={drawing} ids={selected}/>
    {inverter&&<WallMountEditor previewMount={cabinet.previewMount} id={inverter.id} d={drawing} change={change} disabled={readOnly||!!inverter.locked}/>}
    <InverterInspector d={drawing} ids={selected} report={report} select={ids=>{select(ids);setActive('');setDisplay('physical');}} focus={inspectString} configure={openEngineering}/>
    <h3>Selection</h3><p>{selected.length?selected.length+' selected':'Select equipment on the plan or in the explorer.'}</p>
    {panels[0]?.variant&&<p>{panels[0].variant.label} · {panels[0].variant.watts} W · R{panels[0].variant.version}</p>}
    {locked && <p className="lock-note">Position locked · Unlock to edit geometry</p>}
    {mode==='2D Layout'&&panels.length>0&&<>
      {(!panels[0].structureId||!panels.every(p=>p.structureId===panels[0].structureId))&&<FreeRowTilt
        d={drawing} panel={panels[0]} selected={selected} select={select} readOnly={readOnly} change={change}/>}
    </>}
    {mode==='2D Layout' && <StructureControls readOnly={readOnly} drawing={drawing} panels={panels} selected={selected} select={select} edit={edit} message={setMessage} fit={()=>controls.current?.fit()}/>}
    {canvasMode&&<PanelLabels key={JSON.stringify(drawing.numbering)} drawing={drawing} readOnly={disabled}
      apply={numbering=>{if(change({...drawing,numbering})){chooseTool('Select');setDisplay('number');}}}/>}
    {canvasMode && <AxisButtons drawing={drawing} selected={selected} select={select}/>}
    {inspectorObject && selected.length===1 && <div className="coords">{(['x','y'] as const).map(axis=><label key={axis}>{axis.toUpperCase()} (cm)<input disabled={locked||!!fixedFrame(drawing,new Set(selected))} type="number" key={inspectorObject.id+inspectorObject[axis]} defaultValue={inspectorObject[axis]} onBlur={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n)&&Math.abs(n)<=10000 && n!==inspectorObject[axis] && edit(moveObjects(drawing,selected,{x:0,y:0,[axis]:n-inspectorObject[axis]})))return;e.target.value=String(inspectorObject[axis]);}}/></label>)}</div>}
    {!!panels.length&&<><label>Assign selected modules<select value="" onChange={e=>assign(e.target.value==='none'?'':e.target.value)}><option value="" disabled>Choose string…</option><option value="new">New string</option>{drawing.strings.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}<option value="none">Disconnect modules</option></select></label></>}
    {!!selected.length&&<button disabled={locked} onClick={erase}>{selected.length===1&&selected[0]===current?.id?'Delete string':'Delete selected'}</button>}
    {current&&<><h3>{current.name}</h3>{mode!=='Electrical Design'&&<p>{current.panels.length} modules in series</p>}<label>Inverter input<select value={current.inverter?current.inverter+'/'+current.mppt+'/'+(current.port??1):''} onChange={e=>{const [inverter,mppt,port]=e.target.value.split('/');wire.assign(inverter,Number(mppt)||1,undefined,current,Number(port)||1);}}><option value="">Unconnected</option>{report.inverters.flatMap(v=>v.inputs.flatMap(t=>Array.from({length:t.limit.ports},(_,i)=><option key={v.id+'/'+t.mppt+'/'+i} value={v.id+'/'+t.mppt+'/'+(i+1)} disabled={t.group.some(row=>row.s.id!==current.id&&(row.s.port??1)===i+1)}>{v.name} / MPPT {t.mppt}{t.limit.ports>1?' / Port '+(i+1):''}</option>)))}</select></label></>}
    {mode==='Electrical Design'&&<button onClick={openEngineering}>Engineering &amp; BOM</button>}
    {mode==='Electrical Design'&&<SeriesTools drawing={drawing} wire={wire} readOnly={disabled} start={()=>{chooseTool('Drag cables');focusCanvas();}}/>}
    {mode==='Electrical Design'&&<ElectricalControls compact={compact} report={report} drawing={drawing} wire={wire} panels={panels} change={change}/>}
    <PanelSize/>
    <RoofControls editLayers={()=>{if(!equipmentDisabled){setEditingLayers(true);showImport(true);}}} importRoof={mode===modes[0]&&!readOnly?importRoof:undefined} drawing={drawing} change={change} message={setMessage} fit={()=>controls.current?.fit()}/>
    <h3>Equipment library</h3>{drawing.equipment?.module&&<ModelReference kind="module" pin={drawing.equipment.module} media={moduleMedia??{}}/>}{drawing.equipment?.inverter&&<ModelReference kind="inverter" pin={drawing.equipment.inverter} media={inverterMedia??{}}/>}<p>{drawing.ratings?'Module':'P500'} · {report.r.watts} W · {(drawing.footprint?.widthMm??1000)/1000} × {(drawing.footprint?.heightMm??2000)/1000} m<br/>{drawing.ratings?'Inverter':'I10'} · {report.r.acKw} kW · {trackerCount(drawing)} MPPT</p></>}</aside>}
    </div></>}{bindings.hints}<footer className="ed-status">
      {canvasMode&&<><output ref={coords}>0.00, 0.00, 0.00</output>
      {compact&&<nav aria-label="Designer workspace" className="studio-pages">{modes.slice(2).map((m,i)=>
        <button key={m} aria-label={m} title={names[i+2]} onClick={()=>switchMode(m)}>{m===modes[2]?'SLD':m}</button>)}</nav>}
      {compact?<button onClick={()=>toggleLine(!commandLine)} aria-pressed={commandLine}>Command</button>:<strong>MODEL</strong>}
      <button aria-pressed={grid} onClick={()=>setGrid(!grid)}><Glyph name="grid"/>Grid</button>
      <button aria-pressed={snap} onClick={()=>setSnap(!snap)}><Glyph name="cross"/>Snap</button>
      <button aria-pressed={ortho} onClick={()=>{setOrtho(!ortho);setPolar(false)}}><Glyph name="axis"/>Ortho</button>
      <button aria-pressed={polar} onClick={()=>{setPolar(!polar);setOrtho(false)}}><Glyph name="rotate"/>Polar</button>
      <button aria-pressed={edges} onClick={()=>setEdges(!edges)}><Glyph name="fit"/>Object snap</button>
      <button aria-pressed={tracking} onClick={()=>setTracking(!tracking)}><Glyph name="line"/>Tracking</button>
      <span>mm</span></>}<b>{drawing.panels.length} modules</b><CapacityBar c={report.capacity} locate={locatePanels} open={()=>switchMode('Validation')}/><span>{drawing.inverters.length} inverters</span><span>{drawing.strings.length} strings</span><button onClick={()=>switchMode('Validation')}>{screening.findings.some(f=>f.level==='Limit')?'Blocked':screening.findings.length||issues.length?'Review':'Checks'} · {issues.length+screening.findings.length} findings</button></footer></>}
  </div>;
}
