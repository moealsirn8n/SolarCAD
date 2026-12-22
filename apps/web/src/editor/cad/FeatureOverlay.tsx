import {planMatrix} from './planView';
import {villaGaps} from './villaWalls';
import {snapWall,joinWalls} from './wallTools';
import {useEffect,useRef,useState,type PointerEvent} from 'react';
import type {Region} from '../../../../api/src/drawings/geometry';
import type {Drawing,Point} from '../model';
import {mm} from '../layout/spacing';
import {hidden} from './Site';
import {turn} from '../../../../api/src/drawings/rotation';
import {rectangleInfo,rectangle,drawFeature,featureBox,featureGaps,isFeature,resizeFeature,setFeatures,type WallSettings} from './features';

type Props={hiddenIds:Set<string>;dragAngle:number;d:Drawing;viewAngle:number;selected:string[];select:(ids:string[])=>void;tool:string;pixel:number;step:number;
  change:(d:Drawing)=>boolean;message:(s:string)=>void;settings:WallSettings};
import {straightDelta,type DragLine} from './straightDrag';
type Gesture=DragLine&{matrix:DOMMatrix;id:number;start:Point;r?:Region;handle:string};
function point(e:PointerEvent,m:DOMMatrix){
  const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return {x,y};
}
const coords=(r:Region)=>r.points.map(p=>p.x+','+p.y).join(' ');
export function FeatureOverlay({hiddenIds,dragAngle,d,viewAngle,selected,select,tool,pixel,step,change,message,settings}:Props){
  const drag=useRef<Gesture|undefined>(undefined);
  const [draft,show]=useState<Region>();
  const creating=tool==='Wall'||tool==='Box obstacle';
  function cancel(){drag.current=undefined;show(undefined);}
  useEffect(()=>{
    function escape(e:KeyboardEvent){if(e.key==='Escape')cancel();}
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[]);
  function start(e:PointerEvent<SVGElement>,r?:Region,handle=''){
    if(e.button!==0||!e.isPrimary)return;
    e.stopPropagation();e.preventDefault();
    const svg=e.currentTarget.ownerSVGElement!,matrix=planMatrix(svg).inverse();
    svg.focus({preventScroll:true});
    if(r)select([r.id]);
    drag.current={matrix,start:point(e,matrix),r,handle,id:e.pointerId};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e:PointerEvent,finish=false){
    const g=drag.current;
    if(!g||e.pointerId!==g.id)return;
    e.stopPropagation();
    const {r,handle,start:a}=g,b=point(e,g.matrix);
    const grid=(n:number)=>step&&!e.altKey?Math.round(n/step)*step:Math.round(n*100)/100;
    const {x:dx,y:dy}=straightDelta(g,{x:b.x-a.x,y:b.y-a.y},e.ctrlKey&&!handle&&(!!r||tool==='Wall'),grid,dragAngle,2*pixel);
    let next:Region|undefined;
    if(!r){
      const origin={x:grid(a.x),y:grid(a.y)};
      next=drawFeature(origin,{x:origin.x+dx,y:origin.y+dy},tool==='Wall',settings,(d.roof.regions?.length??0)+1);
      if(next&&tool==='Wall'&&!e.altKey&&!e.ctrlKey)next=snapWall(next,d.roof.regions??[],Math.min(30,10*pixel));
    }else if(dx||dy){
      const info=rectangleInfo(r);
      if(handle&&info.exact&&r.kind==='Obstacle'&&Math.abs(Math.sin(info.angle*Math.PI/90))>1e-6){
        const {x,y}=turn({x:dx,y:dy},{x:0,y:0},-info.angle);
        const u=handle==='l'||handle==='r'?x:0,v=handle==='t'||handle==='b'?y:0;
        const w=info.w+(handle==='l'?-u:u),h=info.h+(handle==='t'?-v:v);
        const delta=turn({x:u/2,y:v/2},{x:0,y:0},info.angle);
        if(w>=1&&h>=1)next=rectangle(r,w,h,info.angle,{x:info.origin.x+delta.x,y:info.origin.y+delta.y});
      }else{
      const box=featureBox(r);
      if(!handle){box.x+=dx;box.y+=dy;}
      if(handle==='l'){box.x+=dx;box.w-=dx;}
      if(handle==='r')box.w+=dx;
      if(handle==='t'){box.y+=dy;box.h-=dy;}
      if(handle==='b')box.h+=dy;
      if(box.w>=1&&box.h>=1)next=resizeFeature(r,box);
      }
    }
    if(!finish){show(next);return;}
    cancel();
    if(!next){if(!r)message('Drag on the plan to set the size.');return;}
    if(!r&&tool==='Wall'&&(!(settings.height>=1)||!(settings.thickness>=1&&settings.thickness<=1000))){message('Check wall thickness and height.');return;}
    try{
      const drawing=setFeatures(d,[next]);
      if(!r&&tool==='Wall'&&settings.join&&!e.altKey){
        const run=next;
        const distance=(v:Region)=>Math.min(...v.points.flatMap(p=>run.points.map(q=>Math.hypot(q.x-p.x,q.y-p.y))));
        const near=d.roof.regions?.filter(v=>v.kind==='Parapet'&&!hidden(d,v)&&distance(v)<=Math.max(30,settings.thickness))
          .sort((a,b)=>distance(a)-distance(b))[0];
        if(near){
          if(change(joinWalls(drawing,near,run))){message('Joined to '+near.name);select([near.id]);}
          return;
        }
      }
      if(change(drawing)){message('');select([next.id]);}
    }
    catch(e){message((e as Error).message);}
  }
  const features=d.roof.regions?.filter(r=>!hiddenIds.has(r.id)&&isFeature(r)&&!hidden(d,r))??[];
  const r=draft??features.find(r=>selected.includes(r.id));
  const clearances=r?.kind==='Parapet'&&!creating?villaGaps(d,r):[];
  const box=r&&featureBox(r);
  const showGrips=!creating&&(!clearances.length||r&&box&&r.points.length===4&&
    r.points.every(p=>Math.min(Math.abs(p.x-box.x),Math.abs(p.x-box.x-box.w))<.0001));
  const ink='#6ce4e2';
  // Keep the live size label clear of the roof dimension and structure names.
  const labelY=box&&Math.abs(box.y)<16*pixel?-52*pixel:(box?.y??0)-31*pixel;
  const info=r&&r.kind==='Obstacle'?rectangleInfo(r):undefined;
  const angled=info?.exact&&Math.abs(Math.sin(info.angle*Math.PI/90))>1e-6;
  const grips=box?{l:[box.x,box.y+box.h/2],r:[box.x+box.w,box.y+box.h/2],t:[box.x+box.w/2,box.y],b:[box.x+box.w/2,box.y+box.h]}:{};
  if(angled&&info)for(const [k,pt] of Object.entries(grips)){
    const {origin,w,h,angle}=info;
    const p=turn({x:origin.x+(k==='l'?-w:k==='r'?w:0)/2,y:origin.y+(k==='t'?-h:k==='b'?h:0)/2},origin,angle);
    if(pt){pt[0]=p.x;pt[1]=p.y;}
  }
  return <g onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {creating?<rect x="-20000" y="-20000" width="40000" height="40000" fill="transparent" cursor="crosshair" onPointerDown={e=>start(e)}/>:
      features.map(f=><polygon data-object={f.id} key={f.id} aria-label={'Edit '+f.name} points={coords(f)} fill="transparent"
        stroke="transparent" strokeWidth={pixel*5} cursor="move" onPointerDown={e=>start(e,f)}/>)}
    {r&&box&&<g pointerEvents="none">
      <polygon fill={ink} fillOpacity=".15" stroke={ink} strokeWidth={2*pixel} points={coords(r)}/>
      {clearances.length>0?clearances.map(g=>{
        const x=(g.from.x+g.to.x)/2,y=(g.from.y+g.to.y)/2;
        return <g key={g.inner}>
          <path d={'M'+g.from.x+' '+g.from.y+'L'+g.to.x+' '+g.to.y} stroke="#c98217" strokeWidth={2*pixel}/>
          {[g.from,g.to].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={pixel*3} fill="#fabc53" stroke="#122133" strokeWidth={pixel}/>)}
          <text transform={'translate('+x+' '+y+') rotate('+(-viewAngle)+')'} y={-7*pixel} fontSize={12*pixel}
            textAnchor="middle" paintOrder="stroke" stroke="#122133" strokeWidth={pixel*4} fill="#ffdf80">
            Side {g.face+1} · {+g.gap.toFixed(2)} cm</text>
        </g>;
      }):<><text x={box.x+box.w/2} y={labelY} fontSize={pixel*12} textAnchor="middle" paintOrder="stroke" stroke="#122133" strokeWidth={pixel*4} fill="white">
        {mm(angled?info.w:box.w)} × {mm(angled?info.h:box.h)} mm · H {mm(r.height)} mm</text>
      {featureGaps(d,r).map(g=>{
        const x=(g.from.x+g.to.x)/2,y=(g.from.y+g.to.y)/2;
        return <g key={g.target+g.side} aria-label={g.name+' '+g.side+' clearance'}>
          <path d={'M'+g.from.x+' '+g.from.y+'L'+g.to.x+' '+g.to.y} stroke={ink} strokeWidth={pixel*1.5}/>
          {[g.from,g.to].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={pixel*2.5} fill={ink}/>)}
          <text x={x} y={y-7*pixel} fontSize={12*pixel} fill={ink} textAnchor="middle" stroke="#0c2033"
            paintOrder="stroke" strokeWidth={4*pixel}>{mm(g.distance)} mm</text>
        </g>;
      })}
      </>}
      {showGrips&&
        Object.entries(grips).map(([k,pt])=>pt&&<rect key={k} aria-label={'Resize '+r.name+' '+({l:'left',r:'right',t:'top',b:'bottom'}[k])} x={pt[0]-5*pixel} y={pt[1]-5*pixel}
        width={10*pixel} height={10*pixel} stroke="white" strokeWidth={pixel} fill="#1572a3" pointerEvents="all"
        cursor={k==='l'||k==='r'?'ew-resize':'ns-resize'} onPointerDown={e=>start(e,r,k)}/>)}
    </g>}
  </g>;
}
