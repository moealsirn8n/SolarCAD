import {useEffect,useMemo,useRef,useState,type PointerEvent,type KeyboardEvent} from 'react';
import {slideSection,splitSection} from '../electrical/cablePaths';
import {SleeveHandles} from './SleeveRoute';
import {setEarth} from './CableFitControls';
import {deckPoint} from './deckPoint';
import {Raycaster,Vector2,Plane,Vector3,type Camera} from 'three';
import type {WallPassage} from '../../../../api/src/drawings/passages';
import type {Drawing,Point} from '../model';
import {projectPoint} from './cableDrag';
import {earthFrames} from '../../../../api/src/drawings/passages';
import {setEarthPoint} from './earthPoints';
import {siteRuns,earthRuns,routeLength} from './siteWiring';
import {buildScene} from '../../../../api/src/drawings/solar';
import {options} from './PassageControls';
import {bounded,frame,pin,through,withPassage,type Crossing,type End} from './passages';

type Props={d:Drawing;active:string;change:(d:Drawing)=>boolean;pixel?:number;
  view?:{camera:Camera;bounds:DOMRect};preview?:(d:Drawing)=>void};
type Drag={id:number;end:End;rise:boolean;x:number;y:number;along:Point;up:Point;value:WallPassage;
  target:SVGGElement;raf?:number};
const ends=['entry','exit'] as const;
const delta=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const length=(v:Point)=>Math.hypot(v.x,v.y);

function SleevePlan({d,pixel=1}:Props){
  const runs=useMemo(()=>siteRuns(d,buildScene(d)),[d]);
  const shown=new Set<string>();
  return <g pointerEvents="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
    {runs.map(r=>{
      const pipe=r.conduit;
      if(!pipe||shown.has(pipe.id))return null;
      shown.add(pipe.id);
      const thickness=Math.max(3*pixel,pipe.radius*200);
      const points=r.points.slice(r.points.indexOf(pipe.start)).map(p=>p.x*100+','+(-p.y*100)).join(' ');
      return <g key={pipe.id} aria-label={'Round sleeve Ø '+pipe.radius*2000+' mm'}>
        <polyline points={points} stroke="#122538" strokeWidth={thickness+2*pixel}/>
        <polyline points={points} stroke="#b0c6d4" strokeWidth={thickness}/>
        <circle cx={pipe.start.x*100} cy={-pipe.start.y*100} r={thickness*.8} fill="#183743" stroke="#72ebde" strokeWidth={pixel}/>
      </g>
    })}
  </g>
}

export default function PassageHandles(props:Props){
  const all=props.active.startsWith('earth/')||(!props.active&&!props.d.wallPassages?.length)?[]:options(props.d),c=all.find(o=>o.key===props.active);
  return <>
    {props.d.cableFit?.inverter&&(!props.view||props.active.startsWith('earth/'))&&<EarthHandles key={props.active} {...props}/>}
    {!props.view&&props.d.cableTrays?.some(t=>t.sleeveRadiusMm)&&<SleevePlan {...props}/>}
    {!props.view&&<g pointerEvents="none" aria-label="Custom wall openings">
      {all.filter(v=>v.saved&&v!==c&&(!c?.value.sleeve||v.value.sleeve?.id!==c.value.sleeve.id)).map(v=><g key={v.key}>
        <polyline points={through(v,v.value).map(q=>q.x*100+','+(-q.y*100)).join(' ')}
          stroke={v.run.color} strokeWidth={3*(props.pixel??1)} fill="none" strokeLinejoin="round"/>
        {ends.map(end=>{
          const p=pin(v,v.value[end]);
          const sleeve=v.value.sleeve;
          if(sleeve)return <g key={end} transform={'translate('+p.x*100+' '+(-p.y*100)+')'}>
            <circle r={sleeve.holeMm/20} stroke="#fff" strokeWidth={props.pixel} fill="#091827"/>
            <circle r={sleeve.sleeveMm/20} stroke="#55decd" strokeWidth={props.pixel} fill="#25435b"/>
          </g>;
          return <circle key={end} cx={p.x*100} cy={-p.y*100} r={4*(props.pixel??1)}
            stroke="#102537" strokeWidth={props.pixel} fill={end==='entry'?'#64edd5':'#ffc061'}/>;
        })}
      </g>)}
    </g>}
    {props.active.startsWith('pipe/')&&<SleeveHandles key={props.active} {...props}/>}
    {c&&<Handles key={c.key} {...props} c={c}/>}
  </>;
}

function EarthHandles({d,view,change,active,pixel=1,preview}:Props){
  const [draft,show]=useState<Drawing>();
  const drawing=draft??d;
  const scene=useMemo(()=>buildScene(d),[d]);
  const runs=useMemo(()=>earthRuns(drawing,scene),[drawing,scene]);
  const editing=active==='earth/points';
  const frames=earthFrames(d);
  const chosen=runs.find(r=>r.id===active);
  const drag=useRef<{id:number;segment?:boolean;index:number;path:Point[];z:number;origin:Point;client:Point;raf?:number}>();
  const project=(p:Vector3)=>view?projectPoint(p,view.camera,view.bounds):{x:p.x*100/pixel,y:-p.y*100/pixel};
  const restore=useRef(preview);restore.current=preview;
  function cancel(){
    if(!drag.current)return;
    cancelAnimationFrame(drag.current.raf??0);drag.current=undefined;
    show(undefined);restore.current?.(d);
  }
  useEffect(()=>{
    const key=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape'&&drag.current){e.stopImmediatePropagation();cancel();}};
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);cancel();};
  },[d]);
  function move(e:PointerEvent<SVGGElement>,done=false){
    const s=drag.current;if(!s||s.id!==e.pointerId)return;
    e.stopPropagation();
    function at(x:number,y:number){
      if(!view)return {x:x*pixel,y:y*pixel};
      const ray=new Raycaster(),b=view.bounds;
      ray.setFromCamera(new Vector2(2*(x-b.left)/b.width-1,1-2*(y-b.top)/b.height),view.camera);
      const hit=ray.ray.intersectPlane(new Plane(new Vector3(0,0,1),-s!.z),new Vector3());
      return hit&&{x:hit.x*100,y:-hit.y*100};
    }
    const start=at(s.client.x,s.client.y),end=at(e.clientX,e.clientY);
    if(!start||!end||Math.hypot(s.client.x-e.clientX,s.client.y-e.clientY)<2){if(done)cancel();return;}
    const p={x:Math.round(s.origin.x+end.x-start.x),y:Math.round(s.origin.y+end.y-start.y)};
    if(Math.max(Math.abs(p.x),Math.abs(p.y))>10000){if(done)cancel();return;}
    if(s.segment){
      const points=slideSection(original!.path,s.index,{x:p.x-s.origin.x,y:p.y-s.origin.y});
      if(points.length>64){if(done)cancel();return}
      s.path=points;
    }else s.path[s.index]=p;
    const next=editing?setEarthPoint(d,frames[s.index],p):setEarth(d,{feed:active,points:[...s.path]});
    cancelAnimationFrame(s.raf??0);
    if(done){
      drag.current=undefined;show(undefined);
      if(!change(next))preview?.(d);
    }else s.raf=requestAnimationFrame(()=>{show(next);preview?.(next);});
  }
  // Keep handle identities fixed while a midpoint becomes a new bend.
  const original=useMemo(()=>active.startsWith('earth/')?earthRuns(d,scene).find(r=>r.id===active):undefined,[d,scene,active]);
  const path=original?.path??[];
  const grips=path.flatMap((p,i)=>{
    if(!i)return [];
    const a=path[i-1],mid={p:{x:(p.x+a.x)/2,y:(p.y+a.y)/2},insert:true,i:i-1};
    return [...(path.length<66?[mid]:[]),...(i<path.length-1?[{p,insert:false,i:i-1}]:[])];
  });
  const last=runs.at(-1)?.points.at(-1),terminal=last&&project(last);
  return <g className="wall-handles" transform={'scale('+pixel+')'} pointerEvents="none"
    onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {runs.filter(r=>editing||!view||r===chosen).map(r=>{
      const points=r.points.map(q=>{const v=project(q);return v.x+','+v.y;}).join(' ');
      return <g key={r.id} fill="none" strokeLinejoin="round">
        <polyline points={points} stroke={r.color} strokeWidth={r===chosen?6:4}/>
        <polyline points={points} stroke={r.stripeColor??'none'} strokeDasharray="8 7" strokeWidth={r===chosen?4:2.5}/>
      </g>;
    })}
    {terminal&&<g transform={'translate('+terminal.x+' '+terminal.y+')'} aria-label="Inverter earth terminal">
      <circle r="9" fill="#006b38" stroke="#ffe620" strokeWidth="2"/>
      <path d="M0 -6V0M-6 0H6M-4 3H4M-2 6H2" stroke="#fff158" strokeWidth="1.6"/>
    </g>}
    {editing&&runs.map((r,i)=>{
      const pos=r.points[0],q=project(pos),frame=frames[i];
      const moving=draft&&drag.current?.index===i;
      const adjacent=runs.slice(Math.max(0,i-1),i+1);
      const x=view?Math.min(0,Math.max(160-q.x,view.bounds.width-q.x-160)):0;
      return <g key={frame.id} transform={'translate('+q.x+' '+q.y+')'}>
        <g role="button" aria-label={'Drag earth point '+frame.name} onPointerDown={e=>{
          if(e.button||drag.current)return;
          e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={path:[],origin:r.path[0],index:i,z:pos.z,id:e.pointerId,client:{x:e.clientX,y:e.clientY}};
        }}>
          <title>{frame.name} · {routeLength(r.points).toFixed(3)} m to next connection</title>
          <circle r={13} stroke="#ffec35" fill="#08603b" strokeWidth={2}/>
          <text y="4" textAnchor="middle">{i+1}</text>
        </g>
        {moving&&<g transform={'translate('+x+' '+(q.y<100?22:-95)+')'}>
          <rect x="-150" width="300" height="73" rx="6" fill="#102537" stroke="#fbe744"/>
          {adjacent.map((leg,j)=><text key={leg.id} x="-140" y={18+20*j}>
            {leg.feedName?.slice(8,38)} · {routeLength(leg.points).toFixed(3)} m</text>)}
          <text x="-140" y="61">Total earth cable · {runs.reduce((sum,v)=>sum+routeLength(v.points),0).toFixed(3)} m</text>
        </g>}
      </g>;
    })}
    {chosen&&!chosen.shared&&path.slice(1).map((b,i)=>{
      const a=path[i],p=deckPoint(a,scene.solids),q=deckPoint(b,scene.solids);
      p.z+=.055;q.z+=.055;
      const start=project(p),end=project(q);
      return <line key={'leg'+i} x1={start.x} y1={start.y} x2={end.x} y2={end.y} pointerEvents="stroke"
        stroke="transparent" strokeWidth={14} style={{cursor:'move'}} aria-label={'Slide earth segment '+(i+1)}
        onDoubleClick={e=>{
          e.stopPropagation();
          if(path.length>=66)return;
          const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
          const dx=end.x-start.x,dy=end.y-start.y;
          const t=((local.x-start.x)*dx+(local.y-start.y)*dy)/(dx*dx+dy*dy);
          change(setEarth(d,{feed:active,points:splitSection(path,i,[t>0&&t<1?t:.5],path)}));
        }}
        onPointerDown={e=>{
          if(e.button||drag.current)return;
          e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={segment:true,path:[],origin:a,index:i,z:p.z,id:e.pointerId,client:{x:e.clientX,y:e.clientY}};
        }}/>;
    })}
    {chosen&&!chosen.shared&&grips.map(({p,i,insert})=>{
      const world=deckPoint(p,scene.solids);world.z+=.055;
      const q=project(world);
      const moved=drag.current;
      if(moved&&!moved.segment&&moved.origin.x===p.x&&moved.origin.y===p.y){
        const v=deckPoint(moved.path[moved.index],scene.solids);v.z+=.055;
        Object.assign(q,project(v));
      }
      return <circle key={i+String(insert)} role="button" aria-label={'Drag earth '+(insert?'midpoint ':'bend ')+(i+1)}
        cx={q.x} cy={q.y} r={insert?6:8} stroke="#102537" strokeWidth="2" fill={insert?'#28e690':'#ffea12'}
        onDoubleClick={e=>{e.stopPropagation();if(!insert)change(setEarth(d,{feed:active,points:path.slice(1,-1).filter((_,j)=>j!==i)}));}}
        onPointerDown={e=>{
          if(e.button||drag.current)return;
          e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
          const points=path.slice(1,-1);
          if(insert)points.splice(i,0,p);
          drag.current={path:points,origin:p,index:i,z:world.z,id:e.pointerId,client:{x:e.clientX,y:e.clientY}};
        }}/>;
    })}
  </g>;
}

function Handles({d,change,c,pixel=1,view,preview}:Props&{c:Crossing}){
  const drag=useRef<Drag>();
  const [draft,show]=useState<WallPassage>();
  const pass=draft??c.value;
  const project=(q:Vector3):Point=>view?projectPoint(q,view.camera,view.bounds):{x:q.x*100/pixel,y:-q.y*100/pixel};
  const line=(points:Vector3[])=>points.map(q=>{const p=project(q);return p.x+','+p.y;}).join(' ');
  const update=useRef(preview);update.current=preview;
  function clear(restore:boolean){
    const s=drag.current;if(!s)return;
    drag.current=undefined;
    if(s.raf)cancelAnimationFrame(s.raf);
    if(s.target.hasPointerCapture(s.id))s.target.releasePointerCapture(s.id);
    if(restore)update.current?.(d);
    show(undefined);
  }
  useEffect(()=>{
    const cancel=()=>clear(true);
    const key=(e:globalThis.KeyboardEvent)=>{
      if(drag.current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}
    };
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancel);
      if(drag.current)clear(false);
    };
  },[d,c.key]);
  function start(e:PointerEvent<SVGGElement>,end:End,rise:boolean){
    if(!e.isPrimary||e.button!==0||drag.current)return;
    e.preventDefault();e.stopPropagation();
    const o=c.value[end],side=c.sides[o.edge];
    const q=pin(c,o),origin=project(q);
    const unit=new Vector3(side.b.x-side.a.x,side.b.y-side.a.y,0).normalize();
    const along=delta(project(q.clone().add(unit)),origin),up=delta(project(q.clone().add(new Vector3(0,0,1))),origin);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,end,rise,x:e.clientX,y:e.clientY,along,up,target:e.currentTarget,value:c.value};
  }
  function move(e:PointerEvent<SVGGElement>,done=false){
    const s=drag.current;
    if(!s||e.pointerId!==s.id)return;
    e.stopPropagation();e.preventDefault();
    const {end,rise,along:a,up:b}=s,dx=e.clientX-s.x,dy=e.clientY-s.y;
    const o=c.value[end],det=a.x*b.y-b.x*a.y;
    let u=0,h=0;
    if(rise)h=-dy/Math.max(45,Math.min(140,length(b)));
    else if(view&&Math.abs(det)>Math.max(1,length(a)*length(b)*.12)){
      u=(dx*b.y-b.x*dy)/det;h=(a.x*dy-dx*a.y)/det;
    }else u=length(a)>3?(dx*a.x+dy*a.y)/length(a)**2:dx/60;
    const fine=e.shiftKey ? .1:1;
    s.value={...c.value,[end]:bounded(c,o,o.alongM+u*fine,o.heightM+h*fine)};
    if(done){
      if(Math.hypot(dx,dy)<2){clear(true);return;}
      clear(false);
      if(!change(withPassage(d,c,s.value)))update.current?.(d);
      return;
    }
    if(!s.raf)s.raf=requestAnimationFrame(()=>{
      s.raf=undefined;show(s.value);
      update.current?.(withPassage(d,c,s.value));
    });
  }
  function key(e:KeyboardEvent,end:End){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    const o=c.value[end],step=e.shiftKey ? .001:.01;
    const along=o.alongM+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0);
    const height=o.heightM+(e.key==='ArrowDown'?-step:e.key==='ArrowUp'?step:0);
    change(withPassage(d,c,{...c.value,[end]:bounded(c,o,along,height)}));
  }
  const positions=ends.map(end=>project(pin(c,pass[end])));
  // Keep the grabbed label on the same side until the pointer is released.
  const upper=project(pin(c,c.value.entry)).y<=project(pin(c,c.value.exit)).y;
  const route=line(through(c,pass));
  const sleeve=pass.sleeve;
  const peers=sleeve&&!view?options(d).filter(v=>v.key!==c.key&&v.value.sleeve?.id===sleeve.id):[];
  return <g className="wall-handles" transform={'scale('+pixel+')'} pointerEvents="none"
      onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
      onPointerCancel={()=>clear(true)} onLostPointerCapture={()=>clear(true)}>
    {peers.map(v=>{
      const reverse=v.value.sleeve?.reverse!==sleeve?.reverse;
      const peer=reverse?{...pass,entry:pass.exit,exit:pass.entry}:pass;
      return <polyline key={v.key} points={line(through(v,peer))} stroke={v.run.color} strokeWidth="3" fill="none"/>;
    })}
    <polyline points={route} fill="none" stroke="#031a27" strokeWidth="6" strokeLinejoin="round"/>
    <polyline points={route} fill="none" stroke="#81eaff" strokeWidth="3" strokeLinejoin="round"/>
    {ends.map((end,i)=>{
      const p=positions[i],o=pass[end],title=i?'Exit':'Entry',color=i?'#ffc061':'#64edd5';
      const f=frame(c,o),s=c.sides[o.edge];
      const side=line([new Vector3(s.a.x,s.a.y,f.base+o.heightM),new Vector3(s.b.x,s.b.y,f.base+o.heightM)]);
      const y=(upper?1:-1)*(i?34:-34);
      const x=view?Math.max(81-p.x,Math.min(0,view.bounds.width-81-p.x)):0;
      const h=o.heightM.toFixed(2)+' m';
      return <g key={end}>
        <polyline fill="none" points={side} stroke={color} strokeWidth="1.5" strokeDasharray="5 5" opacity=".8"/>
        <g transform={'translate('+p.x+' '+p.y+')'}>
          {sleeve&&<g aria-label="Sleeve diameter preview">
            <circle r={Math.max(11,sleeve.holeMm/(20*pixel))} fill="#102537" stroke="#fff"/>
            <circle r={Math.max(11,sleeve.holeMm/(20*pixel))*sleeve.sleeveMm/sleeve.holeMm} stroke={color} fill="#294255"/>
          </g>}
          <path d={'M0 0L'+x+' '+y} stroke={color} strokeWidth="1.5"/>
          <g role="button" tabIndex={0} aria-label={'Drag '+end+' point'} onPointerDown={e=>start(e,end,false)} onKeyDown={e=>key(e,end)}>
            <circle r="7" fill={color} stroke="#0b2133" strokeWidth="2"/>
            <rect x={x-75} y={y-13} width="117" height="26" rx="5" fill="#102537" stroke={color}/>
            <text x={x-17} y={y+4} textAnchor="middle">{title} · {h}</text>
          </g>
          <g role="button" tabIndex={0} data-rise="" aria-label={'Drag '+end+' height'} onPointerDown={e=>start(e,end,true)} onKeyDown={e=>key(e,end)}>
            <rect x={x+44} y={y-13} width="31" height="26" rx="5" fill="#22435b" stroke={color}/>
            <path d={`M${x+59} ${y-8}v16m-5 -5l5 5 5-5m-10-6l5-5 5 5`} stroke={color} strokeWidth="1.8" fill="none"/>
          </g>
          {drag.current?.end===end&&<g transform={'translate('+x+' '+(y+(y>0?28:-28))+')'}>
            <rect x="-103" y="-12" width="206" height="24" rx="4" fill="#0b1d2d"/>
            <text textAnchor="middle" y="4">Along {o.alongM.toFixed(3)} m · Height {o.heightM.toFixed(3)} m</text>
          </g>}
        </g>
      </g>;
    })}
  </g>;
}
