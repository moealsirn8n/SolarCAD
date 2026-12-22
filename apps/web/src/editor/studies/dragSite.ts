import {isFeature,setFeatures} from '../cad/features';
import {buildingAngle} from '../cad/navigation';
import {sheetAngle} from '../cad/planView';
import {straightDelta,type DragLine} from '../cad/straightDrag';
import * as T from 'three';
import {fixedFrame,prepareObjectMove,type Drawing,type Point} from '../model';
import {checkEdit} from '../cad/cad';
import {frameDrag,type FramePreview,type Grip} from '../layout/frameDrag';
import {deckPoint} from './deckPoint';
import type {Scene} from '../../../../api/src/drawings/solar';
import {preparePanelMove} from '../cad/panelMove';
import type {Spacing} from '../electrical/CableSpacing';
import type {Alignment} from '../electrical/cableSnap';
import {siteRuns,type Run} from './siteWiring';
import type {CableChoice} from '../electrical/CableSection';
import {breakAt,breakTrayAt,sectionPath,matches,pickCable,prepareCableMove,projectPoint} from './cableDrag';

export type DragProps={localAxes?:boolean;
  choice?:CableChoice;pick:(choice?:CableChoice)=>void;
  drawing:Drawing;model:Scene;selected:string[];select:(ids:string[])=>void;boxSelect:boolean;editCables:boolean;wiring:boolean;circuit:string;
  readOnly:boolean;spacing:Spacing;step:number;change:(d:Drawing)=>boolean;message:(text:string)=>void;
};

const mm=(cm:number)=>+(cm*10).toFixed(1)+' mm';

// Intersect at the picked height so the grabbed point tracks the pointer while orbiting or zoomed.
// At grazing angles a horizontal plane is nearly edge-on. Use plan-relative screen axes there.
function projector(camera:T.Camera,b:DOMRect,point:T.Vector3,e:MouseEvent){
  const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,1),-point.z);
  function onPlane(x:number,y:number){
    ray.setFromCamera(new T.Vector2(2*(x-b.left)/b.width-1,1-2*(y-b.top)/b.height),camera);
    return ray.ray.intersectPlane(plane,new T.Vector3());
  }
  const origin=onPlane(e.clientX,e.clientY);
  const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  const size=Math.abs(projectPoint(point.clone().add(right),camera,b).x-projectPoint(point,camera,b).x);
  const unit=100/Math.max(.001,size);
  const flat=!origin||Math.abs(ray.ray.direction.z)<.15;
  function delta(x:number,y:number):Point{
    if(!flat&&origin){
      const p=onPlane(x,y);
      if(!p)throw Error('Move closer to the site or switch to Top view.');
      return {x:(p.x-origin.x)*100,y:(origin.y-p.y)*100};
    }
    const dx=x-e.clientX,dy=y-e.clientY;
    return {x:unit*(dx*right.x+dy*right.y),y:unit*(dy*right.x-dx*right.y)};
  }
  return {delta,unit};
}

export function dragSite(canvas:HTMLCanvasElement,host:HTMLElement,get:()=>DragProps,view:()=>T.Camera,routes:()=>Run[],
  hit:(e:MouseEvent)=>{id?:string;point?:T.Vector3},preview:(d:Drawing,panels:boolean,feature?:string)=>void,suppress:()=>void,
  dimensions:(d:Drawing,preview?:FramePreview)=>void){
  const stop=new AbortController(),options={capture:true,signal:stop.signal};
  const hud=document.createElement('div'),line=document.createElement('div');
  hud.className='sun-drag';line.className='sun-snap';
  hud.hidden=line.hidden=true;host.append(line,hud);
  const focus=document.createElement('div');
  focus.hidden=true;host.append(focus);
  function segment(el:HTMLElement,a:T.Vector3,b:T.Vector3){
    const dx=b.x-a.x,dy=b.y-a.y;
    Object.assign(el.style,{left:a.x+'px',top:a.y+'px',width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'});
  }
  const selected=document.createElement('div');
  function wire(el:HTMLElement,run:Run,index:number,camera:T.Camera,b:DOMRect){
    const path=sectionPath(run,index).map(p=>projectPoint(p,camera,b));
    while(el.childElementCount>path.length-1)el.lastElementChild!.remove();
    for(let j=1;j<path.length;j++){
      const part=(el.children[j-1]??el.appendChild(document.createElement('div'))) as HTMLElement;
      part.className=el===focus?'sun-wire-hover':'sun-picked';
      part.hidden=Math.abs(path[j-1].z)>1||Math.abs(path[j].z)>1;
      if(el===focus)part.style.backgroundColor=run.color;
      segment(part,path[j-1],path[j]);
    }
    el.hidden=false;
  }
  selected.hidden=true;host.append(selected);
  const knots=document.createElement('div');
  knots.className='sun-tray-knots';host.append(knots);
  function highlight(){
    knots.hidden=true;
    const {choice,editCables}=get();
    const run=editCables&&choice&&routes().find(r=>matches(r,choice));
    selected.hidden=true;
    if(!choice||!run||active?.moving)return;
    const i=Math.min(choice.index,run.path.length-(run.link?2:3));
    if(i<0)return;
    const camera=view(),b=canvas.getBoundingClientRect();
    wire(selected,run,i,camera,b);
    if(run.shared&&run.shared.center.length>2){
      const path=run.shared.center;
      while(knots.childElementCount<path.length-2)knots.append(document.createElement('span'));
      while(knots.childElementCount>path.length-2)knots.lastElementChild!.remove();
      for(let k=1;k<path.length-1;k++){
        const q=projectPoint(path[k],camera,b),dot=knots.children[k-1] as HTMLElement;
        dot.hidden=Math.abs(q.z)>1;
        dot.style.transform='translate('+q.x+'px,'+q.y+'px)';
      }
      knots.hidden=false;
    }
  }
  let hoverFrame=0;
  function hide(){
    cancelAnimationFrame(hoverFrame);hoverFrame=0;
    focus.hidden=true;
  }
  function hover(e:PointerEvent){
    const p=get();
    if(active||!p.editCables||!p.wiring||p.readOnly||e.buttons)return hide();
    cancelAnimationFrame(hoverFrame);
    hoverFrame=requestAnimationFrame(()=>{
      const camera=view(),b=canvas.getBoundingClientRect();
      const pick=pickCable(routes(),camera,b,e,p.choice);
      if(!pick)return hide();
      const {run,index}=pick;
      wire(focus,run,index,camera,b);
    });
  }
  canvas.addEventListener('dblclick',e=>{
    const p=get();
    if(active||!p.editCables||!p.wiring||p.readOnly||e.button!==0)return;
    const hit=pickCable(routes(),view(),canvas.getBoundingClientRect(),e,p.choice);
    if(!hit)return;
    e.stopImmediatePropagation();
    const {run,index,t}=hit;
    if(t<=.001||t>=.999){p.message('Double-click between the two ends to break the section.');return;}
    try{
      const result=run.shared?breakTrayAt(p.drawing,run,index,t):{next:breakAt(p.drawing,run,index,t),index:index+1};
      if(p.change(result.next))
        p.pick({id:run.id,pole:run.pole,from:run.link?.from,index:result.index,pinned:p.choice?.pinned});
    }catch(error){fail(error);}
  },options);
  canvas.addEventListener('pointerleave',hide,options);
  canvas.addEventListener('pointermove',hover,options);
  canvas.addEventListener('wheel',hide,options);
  function start(e:PointerEvent,grip?:Grip){
    const p=get(),d=p.drawing;
    if(p.readOnly||p.boxSelect||!e.isPrimary||e.button!==0||(e.shiftKey&&!p.editCables)||e.metaKey)return;
    const b=canvas.getBoundingClientRect(),camera=view();
    camera.updateMatrixWorld();
    let point:T.Vector3,move:ReturnType<typeof preparePanelMove>|undefined,cable:ReturnType<typeof prepareCableMove>|undefined;
    let owner=grip?.frame;
    let feature:NonNullable<Drawing['roof']['regions']>[number]|undefined;
    if(p.editCables&&p.wiring){
      const runs=routes();
      const pick=pickCable(runs,camera,b,e,p.choice);
      if(!pick){
        e.stopImmediatePropagation();
        if(!p.choice?.pinned)p.pick(undefined);
        return;
      }
      p.pick({id:pick.run.id,pole:pick.run.pole,from:pick.run.link?.from,index:pick.index,pinned:p.choice?.pinned});
      if(e.shiftKey&&!pick.run.shared)return;
      point=pick.point;
      cable=prepareCableMove(d,p.circuit?siteRuns(d,p.model):runs,pick.run,pick.index,e.shiftKey);
    }else{
      if(grip){
        const {from,to}=grip.gap;
        point=deckPoint({x:(from.x+to.x)/2,y:(from.y+to.y)/2},p.model.solids);
      }else{
        const target=hit(e);
        if(!target.point||!target.id)return;
        const panel=p.model.panels.find(q=>q.id===target.id);
        feature=d.roof.regions?.find(r=>r.id===target.id&&isFeature(r));
        point=target.point;
        const selected=p.selected.includes(target.id);
        if(feature){
          if(!selected&&!e.ctrlKey)return;
          owner=feature.id;
        }else if(!panel)return;
        else if(fixedFrame(d,new Set(selected?p.selected:[target.id]))){
          // Consume the drag before orbit controls, while leaving click selection enabled.
          e.stopImmediatePropagation();
          return;
        }
        else if(selected)move=preparePanelMove(d,p.selected);
        else if(e.ctrlKey)move=preparePanelMove(d,[target.id]);
        else owner=d.structures?.find(s=>s.panelsLocked&&s.id===panel.mount)?.id;
      }
      if(owner&&!feature){
        const frame=owner;
        const items=d.panels.filter(q=>q.structureId===frame);
        if(items.some(q=>q.locked))throw Error('Unlock the panels before moving this structure.');
        const {at,fixed}=prepareObjectMove(d,[frame]);
        if(fixed)return;
        move={ids:new Set(items.map(q=>q.id)),frames:new Set([frame]),at,finish(by){
          const next=at(by);
          checkEdit(d,next);
          return next;
        }};
      }
      if(!move&&!feature)return;
    }
    const frames=move&&frameDrag(d,new Set([...move.frames,...move.ids]),grip);
    const lock:DragLine={},angle=p.localAxes?-buildingAngle(d,p.selected):-sheetAngle(d);
    const {delta,unit}=projector(camera,b,point,e);
    function showGuide(g?:Alignment){
      line.hidden=!g;
      if(!g)return;
      const pos=(q:Point)=>projectPoint(new T.Vector3(q.x/100,-q.y/100,point.z),camera,b);
      segment(line,pos(g.a),pos(g.b));
      line.setAttribute('aria-label','Cable aligned on '+g.axis.toUpperCase());
    }
    function apply(event:PointerEvent,finish:boolean){
      const live=get();
      if(live.drawing!==d||live.readOnly||live.boxSelect||live.circuit!==p.circuit||live.editCables!==p.editCables||live.model!==p.model||view()!==camera)return false;
      const raw=delta(event.clientX,event.clientY);
      const step=event.altKey||cable||!p.step?0.1:p.step;
      const round=(n:number)=>+(Math.round(n/step)*step).toFixed(4);
      const by=straightDelta(lock,raw,event.ctrlKey,round,angle);
      let next:Drawing,moved:CableChoice|undefined;
      if(feature){
        next=setFeatures(d,[{...feature,points:feature.points.map(q=>({x:q.x+by.x,y:q.y+by.y}))}]);
        if(!finish)dimensions(next);
        hud.textContent=feature.name+'  ·  ΔX '+mm(by.x)+'  ΔY '+mm(by.y);
      }else if(cable){
        const {guide,next:route,level,snap,choice}=cable.at(by,event.altKey||event.ctrlKey?-1:Math.min(25,8*unit),live.spacing.cm);
        if(finish&&snap&&route!==d)live.spacing.remember(snap);
        showGuide(guide);
        hud.classList.remove('blocked');
        hud.textContent=cable.tray&&cable.whole?cable.name+' · ΔX '+mm(by.x)+' · ΔY '+mm(by.y):cable.name+'  ·  '+cable.axis.toUpperCase()+' '+mm(level)+(guide?'  ·  '+guide.spacing+' cm apart':'');
        next=route;moved=choice;
      }else{
        const guides=event.ctrlKey?[]:frames?.align(by,event.altKey?0:Math.min(20,8*unit))??[];
        next=finish?move!.finish(by):move!.at(by);
        const feedback=frames?.preview(next,guides);
        if(finish&&feedback?.issue)throw Error(feedback.issue);
        if(!finish&&feedback)dimensions(next,feedback);
        const status=feedback?.caption||move!.ids.size+' moving';
        hud.classList.toggle('blocked',!!feedback?.issue);
        hud.textContent=feedback?.issue||status+'  ·  ΔX '+mm(by.x)+'  ΔY '+mm(by.y);
      }
      if(finish){
        if(feature)preview(d,false,feature.id);
        const applied=next!==d&&live.change(next);
        if(applied&&owner)live.select([owner]);
        if(applied&&moved)live.pick({...moved,pinned:live.choice?.pinned});
        return applied;
      }
      hud.hidden=false;
      preview(next,!!move,feature?.id);
      return true;
    }
    return {tray:cable?.tray,id:e.pointerId,grip,x:e.clientX,y:e.clientY,moving:false,apply,restore(){
      if(get().drawing===d&&get().model===p.model&&get().circuit===p.circuit)preview(d,!!move,feature?.id);
    }};
  }

  let active:ReturnType<typeof start>,frame=0;
  function clear(restore=true){
    const drag=active;
    if(!drag)return;
    active=undefined;
    cancelAnimationFrame(frame);frame=0;
    hud.hidden=line.hidden=true;hud.classList.remove('blocked');canvas.style.cursor='';
    if(drag.moving&&!get().editCables)dimensions(get().drawing);
    if(drag.moving&&restore){drag.restore();highlight();}
    if(canvas.hasPointerCapture(drag.id))canvas.releasePointerCapture(drag.id);
  }
  function fail(error:unknown){
    clear();
    get().message(error instanceof Error?error.message:'Unable to move selection.');
  }
  function begin(e:PointerEvent,grip?:Grip){
    hide();
    if(active){e.stopImmediatePropagation();return;}
    try{active=start(e,grip);}catch(error){suppress();fail(error);e.stopImmediatePropagation();return;}
    if(!active)return;
    e.stopImmediatePropagation();
    canvas.focus({preventScroll:true});
    if(!grip)canvas.setPointerCapture(e.pointerId);
  }
  canvas.addEventListener('pointerdown',e=>begin(e),options);
  function update(e:PointerEvent){
    if(!active||e.pointerId!==active.id)return;
    e.stopImmediatePropagation();
    const finish=e.type==='pointerup';
    if(!active.moving&&Math.hypot(e.clientX-active.x,e.clientY-active.y)<4){if(finish)clear();return;}
    if(!finish&&active.grip&&!active.moving)canvas.setPointerCapture(e.pointerId);
    active.moving=true;knots.hidden=selected.hidden=true;suppress();canvas.style.cursor='grabbing';
    cancelAnimationFrame(frame);
    function paint(){
      try{
        const ok=active?.apply(e,finish);
        if(finish||!ok)clear(!ok);
      }catch(error){
        if(!finish&&active?.tray&&error instanceof Error){
          hud.textContent=error.message;hud.hidden=false;hud.classList.add('blocked');
        }else fail(error);
      }
    }
    if(finish)paint();else frame=requestAnimationFrame(paint);
  }
  host.addEventListener('pointermove',update,options);
  host.addEventListener('pointerup',update,options);
  canvas.addEventListener('wheel',e=>{if(active){e.stopImmediatePropagation();e.preventDefault();}},{...options,passive:false});
  for(const type of ['pointercancel','lostpointercapture'] as const)
    host.addEventListener(type,e=>{if(e.pointerId===active?.id&&(type==='pointercancel'||!canvas.hasPointerCapture(e.pointerId)))clear();},options);
  window.addEventListener('blur',()=>clear(),{signal:stop.signal});
  window.addEventListener('keydown',e=>{
    if(!active)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();suppress();clear();}
    else if(e.ctrlKey&&e.key!=='Control'||e.metaKey||e.key==='Delete')clear();
  },options);
  return {hide,highlight,begin,dispose(){knots.remove();selected.remove();stop.abort();hide();clear(false);hud.remove();line.remove();focus.remove();}};
}
