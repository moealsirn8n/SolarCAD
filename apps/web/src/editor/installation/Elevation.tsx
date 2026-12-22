import {faceDirection} from './endGaps';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {buildScene,wallEdges} from '../../../../api/src/drawings/solar';
import {cabinetPaths} from '../../../../api/src/drawings/plan-geometry';
import {siteRuns,trunks,earthRuns,routeLength} from '../studies/siteWiring';
import {caseFront} from './cases';
import {dragEquipment} from './drag';
import {clearGap,installation,reposition,round,type Slot,type Draft} from './geometry';
import type {Drawing} from '../model';

function Front({a}:{a:Slot}){
  const parts:React.ReactNode[]=[];
  caseFront(a.role,(x,z,w,h,r,fill)=>parts.push(<rect key={parts.length} fill={fill}
    x={50+100*x-50*w} y={100-100*z-50*h} width={100*w} height={100*h} rx={r<=.008?2:.4}/>));
  return <svg x="0" y="0" width="100" height="100" viewBox="0 0 100 100">
    <rect fill="#587084" width="100" height="100" rx="2"/>{parts}
  </svg>;
}

type Props={drawing:Drawing;selected:string[];select:(ids:string[])=>void;
  disabled:boolean;change:(d:Drawing)=>boolean;message:(s:string)=>void;
  draft?:Draft;preview:(draft?:Draft)=>void;hidden:Set<string>;wiring:boolean;
  cables:()=>void;large:boolean;expand:()=>void};
export function Elevation(p:Props){
  const {drawing:d,selected,draft}=p;
  const svg=useRef<SVGSVGElement>(null);
  const [{w,h},resize]=useState({w:860,h:250});
  const [full,fit]=useState(false);
  const [focus,zoom]=useState(false);
  const {walls,grade,items}=useMemo(()=>installation(d),[d]);
  const intent=items.find(a=>a.id===selected[0])??items[0];
  const [wallId,wallChoice]=useState(intent?.wallId??walls.find(w=>w.id===selected[0])?.id??walls[0].id);
  const [edge,side]=useState(intent?.edge??0);
  const [edit,dimension]=useState<{a:Slot;b?:Slot;value:string}>();
  useEffect(()=>{
    const a=items.find(t=>t.id===selected[0]);
    if(a){wallChoice(a.wallId);side(a.edge);}
    else if(walls.some(w=>w.id===selected[0])){wallChoice(selected[0]);side(0);}
    dimension(undefined);
  },[d,selected[0]]);
  useEffect(()=>{
    const observer=new ResizeObserver(([e])=>resize({w:e.contentRect.width,h:e.contentRect.height}));
    observer.observe(svg.current!);return ()=>observer.disconnect();
  },[]);
  const wall=walls.find(v=>v.id===wallId)??walls[0],edges=wallEdges(wall);
  const face=edges[edge]??edges[0],length=face.length*100;
  const u=(face.b.x-face.a.x)/face.length,v=(face.b.y-face.a.y)/face.length;
  const sign=faceDirection(face);
  const visible=(a:Slot)=>a.wallId===wall.id&&a.edge===face.edge&&!p.hidden.has(a.id);
  const group=items.filter(visible);
  const show=(draft?.items??items).filter(visible).sort((a,b)=>sign*(a.along-b.along));
  const activeItems=group.filter(t=>selected.includes(t.id));
  const windowItems=focus&&activeItems.length?activeItems:group;
  const start=Math.min(...windowItems.map(a=>a.along-a.width/2)),end=Math.max(...windowItems.map(a=>a.along+a.width/2));
  const low=(wall.base-grade)*100,yA=(face.a.z-grade)*100,yB=(face.b.z-grade)*100;
  const centre=full||!group.length?length/2:(start+end)/2;
  const bottom=focus&&activeItems.length?Math.max(low,Math.min(...activeItems.map(a=>a.bottom))-32):low;
  const top=full||!group.length?Math.max(yA,yB):Math.max(...windowItems.map(a=>a.bottom+a.height))+15;
  const scale=Math.max(.001,Math.min((w-120)/(full||!group.length?length:end-start+120),(h-58)/Math.max(1,top-bottom)));
  const X=(a:number)=>w/2+sign*(a-centre)*scale;
  const Y=(a:number)=>h-26-(a-bottom)*scale;
  const view=draft?.drawing??d;
  const {routes,links}=useMemo(()=>{
    const links=new Map<string,{target:Slot;wall:string;lengths:string[]}>();
    if(!p.wiring||!group.length)return {routes:[],links};
    const scene=buildScene(view);
    const feeds=cabinetPaths(view).filter(r=>group.some(t=>t.id===r.cabinet||t.id===r.inverter));
    const mains=trunks(view,scene,'').filter(r=>feeds.some(f=>f.feed===r.feed));
    for(const run of mains){
      const f=feeds.find(f=>f.feed===run.feed)!;
      const target=items.find(a=>(a.id===f.cabinet||a.id===f.inverter)&&!visible(a)&&!p.hidden.has(a.id));
      if(!target)continue;
      const name=walls.find(w=>w.id===target.wallId)?.name??'Wall';
      const link=links.get(target.id)??{target,wall:name+' · face '+(target.edge+1),lengths:[] as string[]};
      link.lengths.push((f.earth?'Earth':f.ac?'AC':'DC')+' '+routeLength(run.points).toFixed(2)+' m');
      links.set(target.id,link);
    }
    const dc=group.some(t=>t.role==='Inverter')?siteRuns(view,scene).filter(r=>!r.link&&
      view.strings.some(s=>s.id===r.id&&group.some(a=>a.id===s.inverter))):[];
    const earth=group.some(t=>t.id===view.cableFit?.inverter)?earthRuns(view,scene):[];
    return {links,routes:[...dc,...mains,...earth]};
  },[view,p.wiring,wall.id,face.edge,p.hidden]);
  // Clip the projection at the face plane. A run across the yard belongs in the
  // site view and its actual length is shown in the link to the other elevation.
  const wallDepth=(x:number,y:number)=>(x-face.a.x)*face.normal.x+(y-face.a.y)*face.normal.y;
  const bandwidth=Math.max(.52,...group.map(a=>a.depth/100+.04));
  const paths=routes.map(r=>{
    let path='';
    for(let i=1;i<r.points.length;i++){
      const a=r.points[i-1],b=r.points[i];
      const da=wallDepth(a.x,a.y),db=wallDepth(b.x,b.y);
      if(Math.min(da,db)>bandwidth||Math.max(da,db)<-bandwidth)continue;
      const coord=(t:number)=>{
        const q=a.clone().lerp(b,Math.max(0,Math.min(t,1)));
        return X(((q.x-face.a.x)*u+(q.y-face.a.y)*v)*100)+' '+Y((q.z-grade)*100);
      };
      const start=Math.abs(da)<=bandwidth?0:(Math.sign(da)*bandwidth-da)/(db-da);
      const end=Math.abs(db)<=bandwidth?1:(Math.sign(db)*bandwidth-da)/(db-da);
      path+='M'+coord(start)+'L'+coord(end);
    }
    return path;
  });
  function output(){
    const node=svg.current!.cloneNode(true) as SVGSVGElement;
    node.setAttribute('width',String(w));node.setAttribute('height',String(h));
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(node)],{type:'image/svg+xml'}));
    const link=document.createElement('a');link.href=url;link.download=wall.name+'-face-'+(face.edge+1)+'.svg';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function measure(a:Slot,b?:Slot){
    if(a.locked||p.disabled)return p.message('Unlock the equipment to edit its dimensions.');
    dimension({a,b,value:String(round(b?clearGap(a,b):a.bottom+a.height))});
  }
  const pen='#ffce68',active='#42e7d5';
  return <section className="wall-view" aria-label="Wall elevation">
    <div className="elevation-bar">
      <strong>Wall elevation</strong>
      <select aria-label="Elevation wall" value={wall.id} onChange={e=>{
        const id=e.target.value;wallChoice(id);side(items.find(a=>a.wallId===id)?.edge??0);dimension(undefined);
      }}>{walls.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <select aria-label="Elevation face" value={face.edge} onChange={e=>{side(+e.target.value);dimension(undefined);}}>
        {edges.map(a=><option key={a.edge} value={a.edge}>{a.direction} · {a.edge+1} {items.some(t=>t.wallId===wall.id&&t.edge===a.edge)?'●':''}</option>)}
      </select>
      <button disabled={!activeItems.length} aria-pressed={focus&&!!activeItems.length} onClick={()=>{fit(false);zoom(!focus);}}>Focus device</button>
      <button onClick={()=>{zoom(false);fit(!full)}} aria-pressed={full}>{full?'Fit equipment':'Full wall'}</button>
      <button onClick={output} title="Download the visible wall elevation as an SVG drawing">Export SVG</button>
      <button onClick={p.expand}>{p.large?'Split view':'Enlarge'}</button>
    </div>
    <svg ref={svg} viewBox={'0 0 '+w+' '+h} style={{font:'12px Segoe UI, sans-serif',touchAction:'none'}} aria-label="Equipment on wall">
      <defs><pattern id="elevation-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 22V0H22" stroke="#294058" fill="none"/></pattern></defs>
      <rect width={w} height={h} fill="#0e1b29"/>
      <polygon points={[[X(0),Y(low)],[X(0),Y(yA)],[X(length),Y(yB)],[X(length),Y(low)]].join(' ')} fill="#172b40" stroke="#69859a"/>
      <rect width={w} height={h} fill="url(#elevation-grid)"/>
      <text x="12" y="18" fill="#a9c0d3">{wall.name} · {face.direction} {face.edge+1} · {round(length/100)} m</text>
      {routes.map((r,i)=><path key={i} d={paths[i]} data-feed={r.feed}
        fill="none" stroke={r.stripeColor?'#59f0a4':r.color} strokeWidth={r.feed?2.5:1.4}
        strokeDasharray={r.stripeColor?'6 3':undefined} onDoubleClick={p.cables}>
        <title>{r.feedName??'DC'} · {routeLength(r.points).toFixed(2)} m · Double-click for cable tools</title></path>)}
      {show.map((a,i)=>{
        const x=X(a.along),y=Y(a.bottom+a.height),width=a.width*scale,height=a.height*scale;
        const b=show[i-1],gap=b&&clearGap(a,b),left=x-width/2,right=x+width/2;
        const previous=b&&X(b.along)+b.width*scale/2;
        const line=i===0?left-16:right+16;
        const chosen=selected.includes(a.id),ink=draft?.error?'#ff637b':chosen?active:'#8aa9c0';
        return <g key={a.id}>
          {b&&previous>0&&left<w&&<g cursor="pointer" role="button" aria-label={'Edit gap to '+a.name} onClick={()=>measure(a,b)}>
            <path d={'M'+previous+' '+(y+2)+'v13m0 -6.5H'+left+'m0 -6.5v13'} stroke={pen} fill="none"/>
            <text x={(previous+left)/2} y={y+27} fill={gap<0?'#ff637b':pen} textAnchor="middle" stroke="#112132" strokeWidth="3" paintOrder="stroke">{round(gap)} cm</text>
          </g>}
          {(chosen||i===0||i===show.length-1)&&<g cursor="pointer" onClick={()=>measure(a)} role="button" aria-label={'Edit top of '+a.name}>
            <path d={'M'+(line-4)+' '+y+'h8m-4 0V'+Y(low)+'m-4 0h8'} fill="none" stroke={pen}/>
            <text transform={'translate('+(line-4)+' '+((y+Y(bottom))/2)+') rotate(-90)'} fill={pen} textAnchor="middle" stroke="#112132" strokeWidth="3" paintOrder="stroke">{round(a.bottom+a.height)} cm</text>
          </g>}
          <g aria-label={a.name+' on wall'} data-installation={a.id} cursor={a.locked?'pointer':'move'} onPointerDown={e=>{
            if(p.disabled)return;
            e.preventDefault();dimension(undefined);
            dragEquipment(e.nativeEvent,a.id,{...p,vertical:true,project:()=>({x:sign*scale,y:0})});
          }}>
            <rect x={left-2} y={y-2} width={width+4} height={height+4} fill="#0a1424" stroke={ink} strokeWidth={chosen?2:1} rx="2"/>
            <g transform={'translate('+left+' '+y+') scale('+width/100+' '+height/100+')'}><Front a={a}/></g>
            <text textAnchor="middle" x={x} y={y-10} fontWeight="600" fill={chosen?active:'#f1f7ff'}>{a.name}{a.locked?' · locked':''}</text>
          </g>
        </g>;
      })}
      <line x1="0" x2={w} y1={Y(low)} y2={Y(low)} stroke="#7591a8" strokeDasharray="8 5"/>
      <text x="12" y={h-8} fill="#9cb7cd">{bottom===low?"Base":"View from"} +{round(bottom)} cm</text>
      <text x={w-12} y={h-8} fill="#9cb7cd" textAnchor="end">Top above ground · Clear gaps · cm</text>
      {!show.length&&<text x={w/2} y={h/2} fill="#d5e7f6" textAnchor="middle">Select mounted equipment or attach a device in Properties.</text>}
    </svg>
    {!!links.size&&<div className="route-links" aria-label="Connections to other faces">
      <strong>Other faces</strong>
      {[...links.values()].map(({target,wall,lengths})=><button key={target.id}
        title={'Go to '+wall+' · 3D route lengths before slack'} onClick={()=>{fit(false);wallChoice(target.wallId);side(target.edge);p.select([target.id]);}}>
        ↗ {target.name} · {wall} <span>{lengths.join(' · ')}</span>
      </button>)}
    </div>}
    {edit&&<form onSubmit={e=>{
      e.preventDefault();
      const {a,b,value}=edit;
      const draft=reposition(d,new Map([[a.id,b?{along:b.along+sign*((b.width+a.width)/2+Number(value))-a.along,up:0}:{along:0,up:Number(value)-a.height-a.bottom}]]));
      if(draft.error)return p.message(draft.error);
      if(p.change(draft.drawing))dimension(undefined);
    }}><label>{edit.b?'Gap':'Top'} (cm)<input autoFocus required type="number" step="any" min="0" max="10000" value={edit.value} onChange={e=>dimension({...edit,value:e.target.value})}/></label>
      <button>Apply</button><button type="button" onClick={()=>dimension(undefined)}>Cancel</button></form>}
  </section>;
}
