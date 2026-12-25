import {buildScene} from '../../../../api/src/drawings/solar';
import {dimensions,uid,type Drawing,type Panel,type Structure} from '../model';
import {bounds,checkEdit} from '../cad/cad';
import {selectedPanels} from '../cad/panelMove';
import {frame} from './structures';
import {moduleAngles} from '../../../../api/src/drawings/inclination';

export function withFrameLock(d:Drawing,frames:Structure[],locked:boolean):Drawing{
  const ids=new Set(frames.map(f=>f.id));
  return {...d,structures:d.structures?.map(s=>ids.has(s.id)?{...s,positionLocked:locked||undefined}:s)};
}

export function reverseMounts(d:Drawing,frames:Structure[]):Drawing{
  const ids=new Map(frames.map(f=>[f.id,f]));
  return {...d,
    structures:d.structures?.map(s=>ids.has(s.id)&&s.plane?{...s,plane:s.plane==='front'?'back':'front'}:s),
    panels:d.panels.map(p=>{
      const frame=ids.get(p.structureId??'');
      if(!frame||frame.plane)return p;
      return {...p,inclination:{...p.inclination,reverse:!p.inclination?.reverse}};
    })
  };
}

export function insideFrame(s:Structure,p:Panel){
  const {w,h}=dimensions(p);
  return p.x>=s.x+s.edge-1e-6&&p.y>=s.y+s.edge-1e-6&&
    p.x+w<=s.x+s.w-s.edge+1e-6&&p.y+h<=s.y+s.h-s.edge+1e-6;
}

// Only new placements, changed footprints and newly drawn/locked frames capture
// free panels. Never infer membership on load, undo, detach or overlapping frames.
export function capturePanels(before:Drawing,next:Drawing){
  if(before.equipment?.module!==next.equipment?.module&&before.structures===next.structures&&before.footprint!==next.footprint)return next;
  if(!next.structures?.length||before.panels===next.panels&&before.structures===next.structures)return next;
  const frames=next.structures.filter(f=>f.panelsLocked);
  if(!frames.length)return next;
  const old=new Map(before.structures?.map(s=>[s.id,s]));
  const drawn=new Set(frames.filter(s=>!old.get(s.id)?.panelsLocked&&before.panels===next.panels).map(s=>s.id));
  const previous=new Map(before.panels.map(p=>[p.id,p]));
  let changed=false;
  const panels=next.panels.map(p=>{
    if(p.structureId||p.locked)return p;
    const prev=previous.get(p.id);
    const moved=!prev||prev.x!==p.x||prev.y!==p.y||prev.landscape!==p.landscape||prev.footprint!==p.footprint;
    if(prev?.structureId||!moved&&!drawn.size)return p;
    const matches=frames.filter(f=>insideFrame(f,p));
    if(matches.length!==1||!moved&&!drawn.has(matches[0].id))return p;
    changed=true;
    return {...p,structureId:matches[0].id};
  });
  return changed?{...next,panels}:next;
}

export function fitMembers(s:Structure,items:Panel[]){
  const b=bounds(items),e=s.edge;
  return {...s,x:b.x-e,y:b.y-e,w:b.w+2*e,h:b.h+2*e,
    columns:Math.min(100,new Set(items.map(p=>p.x)).size)};
}

// Attaching is explicit for panels outside the dashed outline. Expand only
// edges which need more room and keep the existing panel and circuit IDs.
export function attachToFrame(d:Drawing,s:Structure,items:Panel[]){
  if(items.some(p=>p.locked||p.structureId&&p.structureId!==s.id))throw Error('Choose free panels or merge the structures.');
  const ids=new Set(items.map(p=>p.id));
  const panels=d.panels.map(p=>ids.has(p.id)?{...p,structureId:s.id}:p);
  const fitted=fitMembers(s,panels.filter(p=>p.structureId===s.id));
  const x=Math.min(fitted.x,s.x),y=Math.min(fitted.y,s.y);
  const next={...d,panels,structures:d.structures?.map(f=>f.id===s.id?{...f,x,y,columns:fitted.columns,panelsLocked:true,
    w:Math.max(f.x+f.w,fitted.x+fitted.w)-x,h:Math.max(f.y+f.h,fitted.y+fitted.h)-y}:f)};
  checkEdit(d,next);
  return next;
}

// Apply the single-frame slope rule independently. A frame keeps its identity,
// footprint and facing even when its neighbours have different settings.
export function onePlanePerFrame(d:Drawing,frames:Structure[]){
  const ids=new Set(frames.map(f=>f.id));
  const first=new Map<string,Panel>();
  const panels=d.panels.map(p=>{
    if(!p.structureId||!ids.has(p.structureId))return p;
    if(p.locked)throw Error('Unlock the panels in the affected structures first.');
    if(!first.has(p.structureId))first.set(p.structureId,p);
    return p.inclination?{...p,inclination:undefined}:p;
  });
  const structures=d.structures?.map(s=>{
    const panel=first.get(s.id);
    if(!panel)return s;
    const plane=s.plane??(panel.inclination?.reverse?'back':'front');
    return {...s,panelsLocked:true,plane,tilt:moduleAngles(panel,s).tilt};
  });
  const next={...d,panels,structures};
  checkEdit(d,next);
  return next;
}

export function assemble(d:Drawing,selected:string[],mode:'plane'|'rows',tilt:number,back:boolean){
  const items=selectedPanels(d,selected);
  if(!items.length)throw Error('Select panels to mount.');
  if(!(tilt>=0&&tilt<=90))throw Error('Enter a tilt between 0 and 90 degrees.');
  const ids=new Set(items.map(p=>p.id));
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const sources=new Set(items.map(p=>p.structureId).filter(Boolean));
  const kept=new Map<string,Panel[]>();
  for(const p of d.panels)if(p.structureId&&sources.has(p.structureId)&&!ids.has(p.id)){
    if(!kept.has(p.structureId))kept.set(p.structureId,[]);
    kept.get(p.structureId)!.push(p);
  }
  if(items.some(p=>p.locked)||[...kept.values()].some(ps=>ps.some(p=>p.locked)))
    throw Error('Unlock the panels in the affected structures first.');
  const sets=new Map<string,Panel[]>();
  for(const p of items){
    const key=mode==='plane'?'plane':(p.structureId??'roof')+'/'+Math.round(p.y*1000);
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key)!.push(p);
  }
  const structures=(d.structures??[]).flatMap(s=>!sources.has(s.id)?[s]:kept.has(s.id)?[fitMembers(s,kept.get(s.id)!)]:[]);
  if(structures.length+sets.size>500)throw Error('This would exceed 500 structures. Select fewer rows.');
  const used=new Set(structures.map(s=>s.id));
  const assignments=new Map<string,Structure>();
  const names=new Set(d.structures?.map(s=>s.name));
  let number=1;
  for(const list of sets.values()){
    const first=list.find(p=>p.structureId);
    const source=first&&frames.get(first.structureId!);
    let s=source??{...frame(d,bounds(list)),landscape:list[0].landscape};
    if(!source||used.has(s.id)){
      while(names.has('Structure '+number))number++;
      s={...s,id:uid(),name:'Structure '+number++};
      names.add(s.name);
    }
    used.add(s.id);
    const whole=source?.id===s.id&&sets.size===1&&sources.size===1&&list.every(p=>p.structureId===s.id&&insideFrame(s,p));
    const fitted=whole?s:fitMembers(s,list);
    const shared=mode==='plane';
    const angle=moduleAngles(list[0],source);
    const uniform=list.every(p=>{
      const a=moduleAngles(p,source);
      return a.tilt===angle.tilt&&a.azimuth===angle.azimuth;
    });
    const result:Structure={...fitted,panelsLocked:true,plane:shared?(back?'back':'front'):undefined,
      tilt:shared?tilt:uniform?angle.tilt:s.tilt,azimuth:shared||!uniform?s.azimuth:angle.azimuth};
    structures.push(result);
    for(const p of list)assignments.set(p.id,result);
  }
  const panels=d.panels.map(p=>{
    const s=assignments.get(p.id);
    if(!s)return p;
    const a=moduleAngles(p,frames.get(p.structureId??''));
    const inclination=s.plane||a.tilt===s.tilt&&a.azimuth===s.azimuth?undefined:p.inclination;
    return {...p,structureId:s.id,inclination};
  });
  const next={...d,structures,panels};
  checkEdit(d,next);
  return next;
}

export function transferPanel(d:Drawing,p:Panel,target:string){
  const frame=d.structures?.find(f=>f.id===target);
  if(!frame||target===p.structureId)throw Error('Click a panel on a different frame.');
  const source=d.structures?.find(f=>f.id===p.structureId);
  if(p.group)throw Error('Ungroup this panel first.');
  if(frame.positionLocked||source?.positionLocked||p.locked||d.panels.some(q=>q.locked&&q.structureId===target))
    throw Error('Unlock the panel and frames first.');
  const members=d.panels.filter(q=>q.structureId===target);
  if(!members.length)throw Error('Choose a frame with panels.');
  const surfaces=new Map(buildScene(d).panels.map(q=>[q.id,q.surface]));
  if(members.some(q=>surfaces.get(q.id)!==surfaces.get(p.id)))
    throw Error('Choose a frame on the same roof level.');
  const remaining=source?d.panels.filter(q=>q.structureId===source.id&&q.id!==p.id):[];
  const released={...d,structures:d.structures?.flatMap(f=>f.id!==source?.id?[f]:remaining.length?[fitMembers(f,remaining)]:[])};
  const next=attachToFrame(released,frame,[{...p,structureId:undefined}]);
  if(buildScene(next).panels.some(q=>surfaces.get(q.id)!==q.surface))
    throw Error('This would move panels between roof levels.');
  return next;
}
