import {straightDelta,screenAngle,type DragLine} from '../cad/straightDrag';
import {planMatrix} from '../cad/planView';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {dimensions} from '../model';
import {world} from '../../../../api/src/drawings/rotation';
import {cableInk} from './cableSpecs';
import {trayFor} from './trays';
import {cardBounds,cardLead,cardPort} from './inverterCard';
import {alignCable,axes,type Alignment,type Target} from './cableSnap';
import {longestSection,planRoute,slideSection,slideCorner} from './cablePaths';
import {wireColor} from './wireColors';
import {useRef,useState,type PointerEvent} from 'react';
import {useFrame} from '../cad/useFrame';
import {center} from '../cad/cad';
import {type Drawing,type Circuit,type Point} from '../model';
import {freeEnd,owner,lead,poles,port,sockets,symbol,terminal,type Pole} from './wiring';
import type {Wiring} from './useWiring';

const ink={negative:'#183862',positive:'#d23924'};
const coords=(pts:Point[])=>pts.map(p=>p.x+','+p.y).join(' ');
type Handle={lock:DragLine;start:Point;guides?:Alignment[];targets?:Target[];string:Circuit;link?:{from:string;to:string};pole:Pole;index:number;points:Point[];path?:Point[];at?:Point;offset?:Point;segment?:{a:Point;b:Point;origin:Point}};
export function StringPaths({scene,active,weight}:{scene:Drawing;active?:Circuit;weight:number}){
  const panels=new Map(scene.panels.map(p=>[p.id,p]));
  return <g pointerEvents="none"><defs><marker id="sc-flow" markerWidth="6" markerHeight="6" orient="auto"
    refX="5" refY="3"><path d="M0 0L6 3L0 6L1.8 3Z" fill="#ffe194"/></marker></defs>
    {scene.strings.map(s=><g key={s.id} opacity={!active||s.id===active.id?1:.32}>
      {s.panels.slice(1).map((to,i)=>{
        const a=panels.get(s.panels[i]),b=panels.get(to);
        return a&&b?<polyline key={a.id} points={coords(planRoute(scene,s,a,b,i))} markerEnd="url(#sc-flow)"
          stroke="#ffe194" strokeWidth={weight} strokeLinejoin="round" fill="none"/>:null;
      })}
    </g>)}</g>;
}

export function WiringLayer({compact,pixel,step,inView,scene:d,wire:w,snap,weight,labels,ends}:{compact?:boolean;pixel:number;step:number;inView:(p:Point)=>boolean;weight:number;labels:string;ends:boolean;scene:Drawing;wire:Wiring;snap:boolean}) {
  const render=useFrame();
  const [drag,setDrag]=useState<Handle>();
  const manual=w.tool==='Connect + / −', quick=w.tool==='Quick connect',adjust=w.tool==='Drag cables';
  const direct=w.tool==='Select'||adjust;
  const connection=useRef<{id:string;pole:Pole;origin:Point}>();
  const [rubber,line]=useState<Point[]>();
  const active=drag?.string??w.current;
  const editing=compact&&adjust;
  const filter=adjust?w.cablePart:'all';
  const pinned=filter==='jumpers'&&w.section?.pinned?w.link:undefined;
  const showLinks=filter==='all'||filter==='jumpers';
  const pathFor=compact?cardLead:lead;
  const at=(e:PointerEvent)=>({x:e.clientX,y:e.clientY});
  function targets(s:Circuit,pole:Pole,link?:Handle['link']){
    const routes=d.strings.flatMap(c=>poles.filter(p=>link||c.id!==s.id||p!==pole).map(p=>pathFor(d,c,p)));
    if(link)for(const c of d.strings)for(let j=1;j<c.panels.length;j++){
      const a=panels.get(c.panels[j-1]),b=panels.get(c.panels[j]);
      if(a&&b&&a.id!==link.from)routes.push(planRoute(d,c,a,b,j-1));
    }
    return axes(routes);
  }
  function segment(s:Circuit,path:Point[],index:number,pole:Pole,e:PointerEvent<SVGGraphicsElement>,link?:Handle['link']){
    if(e.button!==0||!e.isPrimary)return;
    // Duplicate the fixed endpoints to leave a perpendicular leg back to each terminal.
    const points=path.slice(1,-1);
    if(index===0)points.unshift(path[0]);
    if(index===path.length-2)points.push(path.at(-1)!);
    const slide=compact||path[index].x===path[index+1].x||path[index].y===path[index+1].y;
    setDrag({lock:{},start:position(e),string:s,pole,link,targets:targets(s,pole,link),path:slide?path:undefined,index:slide?index:Math.max(0,index-1),points,at:at(e),
      segment:{a:path[index],b:path[index+1],origin:position(e)}});
  }
  function corner(s:Circuit,path:Point[],index:number,pole:Pole,e:PointerEvent<SVGGraphicsElement>,link?:Handle['link']){
    if(e.button!==0||!e.isPrimary)return;
    const points=path.slice(1,-1),p=position(e);
    setDrag({lock:{},start:position(e),string:s,targets:targets(s,pole,link),path:compact&&!e.altKey?path:undefined,points,index,pole,link,at:at(e),offset:{x:points[index].x-p.x,y:points[index].y-p.y}});
  }
  // SVG hit areas overlap at normal zoom. Pick the closest visible route, independent
  // of paint order, keeping the current lead as a tie-breaker at a crossing.
  function nearest(e:PointerEvent<SVGGElement>){
    if(!editing||!e.isPrimary||e.button!==0||drag||(e.target as Element).closest('[data-grip]'))return;
    const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    let best=12*pixel,pick:{s:Circuit;path:Point[];pole:Pole;link?:Handle['link']}|undefined;
    function check(s:Circuit,path:Point[],pole:Pole,link?:Handle['link']){
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y;
        const t=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy||1)));
        const distance=Math.hypot(q.x-a.x-dx*t,q.y-a.y-dy*t);
        const score=distance-(active?.id===s.id ? .5*pixel : 0);
        if(score<best){best=score;pick={s,path,pole,link};}
      }
    }
    for(const s of d.strings){
      if(filter!=='all'&&active&&s.id!==active.id)continue;
      for(const pole of poles)if(filter==='all'||filter===pole)check(s,pathFor(d,s,pole),pole);
      if(showLinks)for(let i=1;i<s.panels.length;i++){
        const a=panels.get(s.panels[i-1]),b=panels.get(s.panels[i]);
        if(a&&b&&(!pinned||a.id===pinned))check(s,planRoute(d,s,a,b,i-1),'positive',{from:a.id,to:b.id});
      }
    }
    if(pick)bend(e,pick.s,pick.path,pick.pole,pick.link);
  }
  function bend(e:PointerEvent<SVGGraphicsElement>,s:Circuit,path:Point[],pole:Pole,link?:Handle['link']){
    if(!direct||e.button!==0)return;
    e.stopPropagation();
    const tray=trayFor(d,{stringId:s.id,pole,...link});
    if(tray){
      w.focus(s.id);w.pickLink(link?.from??'');w.selectPart(link?'jumpers':pole);
      w.selectSection({id:s.id,pole,from:link?.from,index:0,pinned:true});
      w.message('Drag '+tray.name+' to move all its cables. Remove a cable from the tray to edit it separately.');
      return;
    }
    const root=e.currentTarget.ownerSVGElement!;
    const pt=position(e);
    const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(planMatrix(root).inverse());
    let index=0,best=Infinity;
    path.slice(1).forEach((b,i)=>{
      const a=path[i],dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy||1)));
      const dist=Math.hypot(q.x-a.x-t*dx,q.y-a.y-t*dy);
      if(dist<best){best=dist;index=i;}
    });
    const points=path.slice(1,-1);
    points.splice(index,0,pt);
    const g=e.currentTarget.closest<SVGGElement>('[data-wiring]')!;
    g.setPointerCapture(e.pointerId);
    if(compact&&(!adjust||!w.insertBend)&&!e.altKey){
      segment(s,path,index,pole,e,link);
      return;
    }
    setDrag({lock:{},start:position(e),string:s,link,pole,index,points,at:{x:e.clientX,y:e.clientY}});
  }
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const preview=w.trace.filter(id=>panels.has(id)).map(id=>center(panels.get(id)!));
  function position(e:PointerEvent<SVGGraphicsElement>) {
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    const round=(n:number)=>quick?n:snap&&!e.altKey?Math.round(n/step)*step:Math.round(n);
    return {x:round(pt.x),y:round(pt.y)};
  }
  function begin(e:PointerEvent<SVGGElement>) {
    if(!e.isPrimary||e.button!==0||!w.enabled)return;
    e.stopPropagation();
    const pt=position(e);
    if(quick&&w.review&&w.trace.length)return;
    if(quick){e.currentTarget.ownerSVGElement?.focus({preventScroll:true});w.beginTrace(pt);}
    if(w.tool==='Route +'||w.tool==='Route −'){
      const pole=w.tool==='Route +'?'positive':'negative';
      const prev=active?.[pole]?.at(-1)??(active&&pathFor(d,active,pole)[0]);
      const axis=w.axis??(prev&&e.shiftKey?(Math.abs(pt.x-prev.x)>Math.abs(pt.y-prev.y)?'x':'y'):undefined);
      const next=prev&&axis&&!w.free&&!e.altKey?(axis==='x'?{...pt,y:prev.y}:{...pt,x:prev.x}):pt;
      w.route(pole,[...active?.[pole]??[],next]);
    }
    // A corner stays mounted while it moves. Capture it directly so two taps still target that corner.
    if(adjust&&e.target instanceof SVGRectElement&&e.target.hasAttribute('data-grip'))e.target.setPointerCapture(e.pointerId);
    else if(quick||adjust)e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<SVGGElement>,finish=false) {
    if(!e.currentTarget.hasPointerCapture(e.pointerId)&&!(e.target instanceof SVGRectElement&&e.target.hasPointerCapture(e.pointerId)))return;
    const pt=position(e);
    if(quick)w.visit(pt,finish);
    if(connection.current){
      const c=connection.current;
      if(!finish){render.paint(()=>line([c.origin,pt]));return;}
      render.clear();connection.current=undefined;line(undefined);
      const input=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-mppt]');
      const s=owner(d,c.id);
      if(!input){if(s)w.focus(s.id);return;}
      if(input.hasAttribute('data-pole')&&input.getAttribute('data-pole')!==c.pole)return w.message('Choose the matching inverter polarity.');
      w.assign(input.getAttribute('data-inverter')!,Number(input.getAttribute('data-mppt')),undefined,s,Number(input.getAttribute('data-slot')));
      return;
    }
    if(direct&&drag) {
      if(finish){
        w.pickLink(drag.link?.from??'');
        w.selectSection({id:drag.string.id,pole:drag.pole,from:drag.link?.from,index:drag.index,pinned:!!pinned});
      }
      if(drag.at&&Math.hypot(e.clientX-drag.at.x,e.clientY-drag.at.y)<4){
        if(finish){render.clear();setDrag(undefined);w.focus(drag.string.id);}
        return;
      }
      const by=straightDelta(drag.lock,{x:pt.x-drag.start.x,y:pt.y-drag.start.y},e.ctrlKey,undefined,screenAngle(e.currentTarget.getScreenCTM()!));
      if(e.ctrlKey){pt.x=drag.start.x+by.x;pt.y=drag.start.y+by.y;}
      const vertex=drag.offset?{x:pt.x+drag.offset.x,y:pt.y+drag.offset.y}:pt;
      const guides:Alignment[]=[],tolerance=w.free||e.altKey||e.ctrlKey?-1:Math.min(25,8*pixel);
      // Test the pointer before grid rounding so a cable between grid lines still snaps at high zoom.
      const raw=drag.at?{x:(e.clientX-drag.at.x)*pixel,y:(e.clientY-drag.at.y)*pixel}:undefined;
      let points=drag.points.map((p,i)=>i===drag.index?vertex:p);
      if(drag.path&&drag.segment){
        const {origin}=drag.segment;
        const by={x:pt.x-origin.x,y:pt.y-origin.y};
        const guide=alignCable(drag.path,drag.index,raw??by,drag.targets??[],tolerance,w.spacing.cm,by);
        if(guide)guides.push(guide);
        points=slideSection(drag.path,drag.index,by,guide?.level);
      }else if(drag.path&&drag.offset){
        const i=drag.index+1,path=drag.path;
        const by={x:vertex.x-path[i].x,y:vertex.y-path[i].y};
        for(const j of [i-1,i]){
          if(j===0||j===path.length-2)continue;
          if(path[j].x!==path[j+1].x&&path[j].y!==path[j+1].y)continue;
          const guide=alignCable(path,j,raw??by,drag.targets??[],tolerance,w.spacing.cm,by);
          if(guide&&!guides.some(g=>g.axis===guide.axis)){
            guides.push(guide);
            vertex[guide.axis]=guide.level;
          }
        }
        points=slideCorner(path,i,vertex);
      }else if(drag.segment){
        const {a,b,origin}=drag.segment;
        const shift=(p:Point)=>({x:p.x+(a.y===b.y?0:pt.x-origin.x),y:p.y+(a.x===b.x?0:pt.y-origin.y)});
        points=[...drag.points];
        points.splice(drag.index,2,shift(a),shift(b));
      }
      if(finish){
        render.clear();
        if(drag.link){
          w.jumperRoute(drag.string,drag.link.from,drag.link.to,points);
        }
        else w.route(drag.pole,points,drag.string);
        if(drag.path&&guides.length)w.spacing.remember({id:drag.string.id,pole:drag.pole,link:drag.link,
          path:drag.path,index:drag.index+(drag.offset?1:0),corner:drag.offset?vertex:undefined,
          targets:drag.targets??[],guides,points});
        setDrag(undefined);
      }
      else render.paint(()=>setDrag({...drag,points,guides}));
    }
  }
  function contact(label:string,pt:Point,pole:Pole,click:()=>void,chosen=false,id?:string,input?:{id:string;mppt:number;slot:number}){
    const circuit=id?owner(d,id):undefined;
    const usable=!!input||!!circuit&&freeEnd(d,{id:id!,pole});
    const interactive=manual||direct&&usable||!!input&&quick&&!w.trace.length;
    return <g key={label} aria-label={label} transform={`translate(${pt.x} ${pt.y})`}
      data-inverter={input?.id} data-mppt={input?.mppt} data-slot={input?.slot} data-pole={pole}
      pointerEvents={interactive?'all':'none'} onPointerDown={e=>{
        if(!interactive||e.button!==0)return;
        e.stopPropagation();
        if(direct&&id&&circuit){
          connection.current={id,pole,origin:pt};
          e.currentTarget.closest<SVGGElement>('[data-wiring]')!.setPointerCapture(e.pointerId);
        }
      }}
      onDragOver={e=>input&&e.preventDefault()} onDrop={e=>{
        if(!input)return;
        e.preventDefault();e.stopPropagation();
        const s=d.strings.find(s=>s.id===e.dataTransfer.getData('application/x-solarcad-string'));
        if(s)w.assign(input.id,input.mppt,undefined,s,input.slot);
      }}
      onClick={e=>{e.stopPropagation();if(manual||input&&interactive)click();}} style={{cursor:'crosshair'}}>
      <title>{label+(input?' · Connect both leads':' · Drag to the matching inverter terminal')}</title>
      {compact&&input?<circle aria-hidden="true" r="11" fill="transparent" className="port-target"/>:<>
      {compact&&<circle r="15" fill="transparent"/>}
      <circle r={compact?10:14} fill={compact?'#10202f':ink[pole]} stroke={chosen?'#ffc12a':compact?(circuit||input?pole==='positive'?'#ff795f':'#76b7ff':'#7995b0'):'white'} strokeWidth={chosen?5:1.7}/>
      <text fill={compact?(pole==='positive'?'#ff937e':'#9bcaff'):'white'} textAnchor="middle" y={compact?6:7} fontSize={compact?17:22} fontWeight="700">{symbol(pole)}</text></>}
    </g>;
  }
  const choice=w.section;
  const pole=filter==='positive'||filter==='negative'?filter:filter==='all'&&choice?.id===active?.id?choice?.pole:undefined;
  const linkIndex=w.link&&active?active.panels.indexOf(w.link):-1;
  const first=active&&panels.get(active.panels[linkIndex]),second=active&&panels.get(active.panels[linkIndex+1]);
  function visibleLead(s:Circuit,pole:Pole,path:Point[]){
    const t=trayFor(d,{stringId:s.id,pole});
    if(!t?.sleeveRadiusMm||!d.inverters.some(i=>i.id===s.inverter&&i.wallMount))return path;
    const m=t.members.find(v=>v.stringId===s.id&&v.pole===pole&&!v.from)!;
    return [...path.slice(0,m.at+3+(t.bends?.length??0)),m.reverse?t.a:t.b];
  }
  const selectedPath=active&&first&&second&&showLinks?planRoute(d,active,first,second,linkIndex):
    active&&pole&&!w.link?pathFor(d,active,pole):[];
  const selectedIndex=choice&&choice.id===active?.id&&choice.from===w.link&&(w.link||choice.pole===pole)?
    Math.min(choice.index,selectedPath.length-2):longestSection(selectedPath);
  return <g data-wiring="" onPointerDownCapture={nearest} onPointerDown={begin} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
    onPointerCancel={()=>{render.clear();if(quick)w.reset();}} onLostPointerCapture={()=>{if(quick&&w.tracing())w.reset();render.clear();setDrag(undefined);connection.current=undefined;line(undefined);}}>
    {w.enabled&&<rect x="-100000" y="-100000" width="200000" height="200000" fill="transparent" cursor="crosshair"/>}
    {adjust&&active&&(filter==='positive'||filter==='negative')&&<g pointerEvents="none" opacity=".3" aria-hidden="true">
      {d.strings.flatMap((s,i)=>poles.map(pole=>s===active&&pole===filter?null:
        <polyline key={s.id+pole} points={coords(visibleLead(s,pole,pathFor(d,s,pole)))} fill="none" stroke={cableInk(d,s.id+'/'+pole,compact?wireColor(i):ink[pole])}
          strokeWidth={weight} strokeDasharray={pole==='negative'?'10 5':undefined}/>))}
    </g>}
    {d.strings.map((s,i)=>({s,i})).sort((a,b)=>Number(a.s===active)-Number(b.s===active)).map(({s,i})=>filter!=='all'&&active&&active.id!==s.id?null:<g key={s.id} data-circuit={s.id} pointerEvents="none" opacity={active&&active.id!==s.id ? (editing ? .14 : .42) : 1}>
      {s.panels.map((id,j)=>{
        const p=panels.get(id)!,next=panels.get(s.panels[j+1]);

        return <g key={id}>
          {next&&showLinks&&(()=>{
            const path=planRoute(d,s,p,next,j,drag?.link?.from===id?drag.points:undefined);
            const inner=path.slice(1,-1);
            const chosen=active===s&&w.link===id;
            const canDrag=adjust&&!trayFor(d,{stringId:s.id,pole:'positive',from:id});
            return <g>
              {chosen&&<polyline points={coords(path)} fill="none" stroke="#112531" strokeWidth={weight+7} strokeLinejoin="round"/>}
              <polyline points={coords(path)} fill="none" stroke={chosen?'#7af6ff':cableInk(d,s.id+'/'+id+'/'+next.id,compact?wireColor(i):'#ffdf8b')} strokeWidth={chosen?weight+2:weight} strokeLinejoin="round"/>
              {direct&&(!pinned||chosen)&&<polyline className={editing?'cable-pick':''} vectorEffect={editing?'non-scaling-stroke':undefined} aria-label={s.name+' jumper '+(j+1)} points={coords(path)} fill="none" stroke="transparent"
                strokeWidth={editing?17:Math.max(12,weight+5)} cursor="move" pointerEvents="stroke" onPointerDown={e=>bend(e,s,path,'positive',{from:id,to:next.id})}/>}
              {canDrag&&chosen&&!drag&&path.slice(1).map((b,k)=>{
                const a=path[k];
                if((a.x!==b.x&&a.y!==b.y)||Math.hypot(b.x-a.x,b.y-a.y)<16)return null;
                const horizontal=a.y===b.y;
                return <circle data-grip="" key={'leg'+k} aria-label={'Jumper '+(j+1)+' segment '+(k+1)} pointerEvents="all"
                  cx={(a.x+b.x)/2} cy={(a.y+b.y)/2} r={compact?8*pixel:9} stroke="#05a8b5" strokeWidth={3} fill="white"
                  cursor={horizontal?'ns-resize':'ew-resize'} onPointerDown={e=>segment(s,path,k,'positive',e,{from:id,to:next.id})}><title>Move {horizontal?'vertically':'horizontally'}</title></circle>;
              })}
              {canDrag&&active===s&&(!w.link||chosen)&&inner.map((q,k)=><rect data-grip="" key={k} aria-label={'Jumper '+(j+1)+' bend '+(k+1)} x={q.x-(compact?7*pixel:7)} y={q.y-(compact?7*pixel:7)} width={compact?14*pixel:14} height={compact?14*pixel:14} fill="#e29f21" stroke="white" pointerEvents="all" cursor="move"
                onDoubleClick={()=>w.jumperRoute(s,id,next.id,inner.filter((_,i)=>i!==k))}
                onPointerDown={e=>corner(s,path,k,'positive',e,{from:id,to:next.id})}/>)}
            </g>;
          })()}
          {j===0&&labels!=='off'&&<text x={p.x+8} y={p.y+42} fill="#fff" fontSize="15" fontWeight="600">{labels==='short'?'S'+(i+1):s.name}</text>}
          {ends&&(!j||!next)&&<text x={p.x+8} y={p.y+61} fill="#fff5c7" fontSize="14" fontWeight="700">{!j?'START':'END'}</text>}
        </g>;
      })}
      {poles.map(pole=>{
        if(filter!=='all'&&filter!==pole)return null;
        const path=pathFor(d,s,pole);
        if(!path.length)return null;
        const interactive=direct;
        const moving=drag?.string.id===s.id&&!drag.link&&drag.pole===pole;
        const points=moving?[path[0],...drag.points,path[path.length-1]]:visibleLead(s,pole,path);
        return <g key={pole}>
          <polyline points={coords(points)} fill="none" stroke={compact?'#0b1723':'white'} strokeWidth={weight+3} strokeLinejoin="round"/>
          <polyline aria-label={s.name+' '+pole+' cable'} points={coords(points)} fill="none" stroke={cableInk(d,s.id+'/'+pole,compact?wireColor(i):ink[pole])} strokeDasharray={compact&&pole==='negative'?'10 5':undefined} strokeWidth={weight} strokeLinejoin="round" pointerEvents={interactive&&!compact?'stroke':'none'} cursor="move" onPointerDown={e=>bend(e,s,path,pole)}/>
          {compact&&interactive&&<polyline data-cable-hit={pole} className="cable-pick" points={coords(points)} fill="none" stroke="transparent"
            vectorEffect="non-scaling-stroke" strokeWidth={editing?18:12} strokeLinejoin="round" cursor="move" pointerEvents="stroke"
            onPointerDown={e=>bend(e,s,path,pole)}><title>{s.name} · {pole}</title></polyline>}
        </g>;
      })}
    </g>)}
    {d.panels.map((p,i)=>inView(p)&&<g key={p.id}>{poles.map(pole=>contact('Module '+(i+1)+' '+pole,world(terminal(p,pole),d.structures?.find(f=>f.id===p.structureId)??{...p,...dimensions(p)}),pole,
      ()=>w.touch({id:p.id,pole}),w.start?.id===p.id&&w.start.pole===pole,p.id))}</g>)}
    {d.inverters.map((v,i)=>{
      const inputs=sockets(d,v.id),box=cardBounds(v,inputs.length);
      return <g key={v.id}>
      {inputs.map(({mppt:n,slot,count},row)=>{
        const used=d.strings.filter(s=>s.inverter===v.id&&s.mppt===n&&(s.port??1)===slot);
        const connected=used.length>0;
        const y=v.y+43+row*32;
        const title=inverterName(d,i)+' MPPT '+n+(count>1?' PV '+slot:'');
        return <g key={n+'-'+slot}>
          <rect x={compact?box.x+11:v.x+33} y={compact?box.y+102+box.pitch*(row+.08):y-14}
            data-inverter={v.id} data-mppt={n} data-slot={slot}
            width={compact?158:34} height={compact?box.pitch*.84:28} rx={compact?7:4}
            className={compact?'port-target':''}
            fill={compact?'transparent':connected?'#124f4d':'#34475c'} stroke={used.some(s=>s===active)?'#ffd365':compact?'transparent':connected?'#4adbc2':'#657994'}
            pointerEvents={direct||quick&&!w.trace.length?'all':'none'} cursor="pointer" aria-label={title+' input'}
            onPointerDown={e=>{if(e.button===0)e.stopPropagation()}} onClick={()=>connected?w.focus(used[0].id):w.assign(v.id,n,undefined,undefined,slot)}
            onDragOver={e=>e.preventDefault()} onDrop={e=>{
              e.preventDefault();e.stopPropagation();
              const s=d.strings.find(s=>s.id===e.dataTransfer.getData('application/x-solarcad-string'));
              if(s)w.assign(v.id,n,undefined,s,slot);
            }}><title>{title} · {used.map(s=>s.name).join(', ')||'Free'}</title></rect>
          {!compact&&<><text x={v.x+50} y={y-1} textAnchor="middle" fontWeight="700" fontSize="12" fill="#edf7ff" pointerEvents="none">M{n}{count>1?'.'+slot:''}</text>
          <text x={v.x+50} y={y+10} textAnchor="middle" fontSize="9" fill={connected?'#88ffdf':'#c9dbed'} pointerEvents="none">{connected?'S'+(d.strings.indexOf(used[0])+1)+(used.length>1?'+':''):'FREE'}</text></>}
          {poles.map(pole=>contact(title+' '+pole,compact?cardPort(v,inputs.length,row,pole):port(v,row,pole),pole,()=>{
            if(direct&&connected&&!active)w.focus(used[0].id);
            else w.assign(v.id,n,pole,undefined,slot);
          },used.some(s=>s===active),undefined,{id:v.id,mppt:n,slot}))}
        </g>;
      })}
    </g>})}
    {adjust&&!drag&&selectedPath.length>1&&<polyline data-selected-section="" points={coords(selectedPath.slice(selectedIndex,selectedIndex+2))}
      vectorEffect="non-scaling-stroke" fill="none" stroke="#77e4ff" strokeWidth="5" strokeOpacity=".8" pointerEvents="none"/>}
    {adjust&&active&&!w.link&&poles.map(pole=>{
      if(filter!=='all'&&filter!==pole)return null;
      const path=pathFor(d,active,pole);
      if(trayFor(d,{stringId:active.id,pole}))return null;
      const bends=drag?.string.id===active.id&&!drag.link&&drag.pole===pole?drag.points:path.slice(1,-1);
      const full=path.length?[path[0],...bends,path[path.length-1]]:[];
      return <g key={pole}>
      {!drag&&full.slice(1).map((b,i)=>{
        const a=full[i];
        if(Math.hypot(a.x-b.x,a.y-b.y)<(compact?34*pixel:60))return null;
        const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
        return <circle data-grip="" key={i} aria-label={pole+' segment '+(i+1)} cx={x} cy={y} r={compact?8.5*pixel:11} stroke={compact?'#7dc6ff':ink[pole]}
          strokeWidth="3" fill={compact?'#226699':'white'} cursor={a.x===b.x?'ew-resize':a.y===b.y?'ns-resize':'move'}
          onPointerDown={e=>segment(active,path,i,pole,e)}><title>Drag to move this section</title></circle>;
      })}
      {bends.map((p,i)=><rect data-grip="" key={pole+i} aria-label={pole+' bend '+(i+1)} x={p.x-(compact?7*pixel:10)} y={p.y-(compact?7*pixel:10)}
        width={compact?14*pixel:20} height={compact?14*pixel:20} rx={compact?3*pixel:0} stroke="white" strokeWidth="3" fill={ink[pole]} cursor="move"
        onDoubleClick={()=>w.route(pole,bends.filter((_,j)=>i!==j))} onPointerDown={e=>corner(active,full,i,pole,e)}/>)}</g>;
    })}
    {drag?.guides?.map(guide=><g key={guide.axis} data-grip="" pointerEvents="none" aria-label={'Cable aligned on '+guide.axis.toUpperCase()}>
      <line x1={guide.a.x} y1={guide.a.y} x2={guide.b.x} y2={guide.b.y}
        stroke="#8eeeff" strokeDasharray="6 4" vectorEffect="non-scaling-stroke"/>
      <text x={(guide.a.x+guide.b.x)/2+pixel*9} y={(guide.a.y+guide.b.y)/2-pixel*9}
        fontSize={pixel*13} fill="#aaf6ff" stroke="#101927" strokeWidth={pixel*4} paintOrder="stroke">
        {guide.axis.toUpperCase()} {+(guide.level*10).toFixed(1)} mm · {guide.spacing} cm apart</text>
    </g>)}
    {rubber&&<polyline points={coords(rubber)} pointerEvents="none" stroke="#7ceaff" strokeWidth="5" strokeDasharray="10 5"/>}
    {quick&&<g pointerEvents="none" data-trace="">
      <polyline points={coords(preview)} stroke={compact?'#a3deff':'#ffbe30'} fill="none" strokeWidth={compact?4:8}/>
      {preview.map((p,i)=><g key={i}><circle cx={p.x} cy={p.y} r="18" stroke="white" fill={compact?'#b5dfff':'#ffdf8b'}/><text x={p.x} y={p.y+7} fill="#0b1d30" textAnchor="middle" fontSize="20">{i+1}</text></g>)}
    </g>}
  </g>;
}
