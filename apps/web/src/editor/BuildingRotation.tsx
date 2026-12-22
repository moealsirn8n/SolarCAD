import {overlappingFrames,repairPanelGrid} from './layout/panelOverlap';
import {WallRepair} from './WallRepair';
import {PlanAlignment} from './cad/PlanAlignment';
import {useMemo,useRef,useState,type PointerEvent} from 'react';
import {dimensions,type Drawing,type Point} from './model';

import {wrap,rotateSite,wallBearing} from './siteRotation';
import {buildings,pivot,turnBuilding} from './buildingTurn';
import {checkEdit} from './cad/cad';
import {OrientationDialog} from '../projects/OrientationDialog';
import {directions,label} from '../projects/orientation';
import type {SiteData} from '../../../api/src/project-fields';
import {call} from '../session';
export {rotateSite};

export function BuildingRotation({d,change,disabled}:{d:Drawing;change:(d:Drawing)=>boolean;disabled?:boolean}){
  const clashes=useMemo(()=>overlappingFrames(d),[d.panels]);
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,set]=useState('0'),[error,fail]=useState('');
  const [measuring,measure]=useState(false),[site,loaded]=useState<SiteData>();
  const [target,select]=useState(''),[edge,choose]=useState(0);
  const {width:w,height:h,boundary,regions,north}=d.roof;
  const options=buildings(d),building=options.find(b=>b.id===target);
  const points=building?.points??[];
  const origin=building?pivot(building):{x:0,y:0};
  const radius=Math.max(1,...points.map(p=>Math.hypot(p.x-origin.x,p.y-origin.y)));
  const current=building?wallBearing(points,edge,north):wrap(-(north??0));
  function focus(id:string,i:number){
    const item=options.find(b=>b.id===id);
    select(id);choose(i);fail('');
    set(String(item?wallBearing(item.points,i,north):wrap(-(north??0))));
  }
  const angle=wrap(Number(value)||0);
  const path=(points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const offset=useRef(0);
  function bearing(e:PointerEvent<SVGSVGElement>){
    const b=e.currentTarget.getBoundingClientRect();
    return Math.atan2(e.clientX-b.left-b.width/2,b.top+b.height/2-e.clientY)*180/Math.PI;
  }
  return <>
    {!!clashes.size&&<button style={{color:'#ffcf79'}} disabled={disabled} onClick={()=>{
      try{
        const next=repairPanelGrid(d,clashes);
        const sizes=next.structures?.filter(s=>clashes.has(s.id)).map(s=>s.name+' · '+Math.round(s.w*10)+' × '+Math.round(s.h*10)+' mm');
        if(window.confirm('Resize frames and space panels to fit the actual module dimensions? Frame centres, site bearing, string assignments and cable bends stay fixed. Check the new clearances before saving.\n\n'+sizes?.join('\n')))change(next);
      }catch(e){window.alert((e as Error).message);}
    }}>Fix panel overlap ({clashes.size})</button>}
    <button disabled={disabled} onClick={()=>{
      focus('',0);dialog.current?.showModal();
      loaded(undefined);
      if(d.site)void call<{site:{data:SiteData}}>('locations/'+d.site).then(r=>loaded(r.site.data)).catch(()=>{});
    }}>Rotate whole site</button>
    <PlanAlignment d={d} change={change} disabled={disabled}/>
    <WallRepair d={d} change={change} disabled={disabled}/>
    <dialog ref={dialog} aria-label="Rotate building" style={{background:'#102334',color:'#e5f7ff',padding:20,border:'1px solid #43647a',borderRadius:14,maxWidth:'min(420px,94vw)'}}>
      <form style={{display:'grid',gap:12,whiteSpace:'normal'}} onSubmit={e=>{
        e.preventDefault();
        try{
          const next=building?turnBuilding(d,building,angle-current):rotateSite(d,angle);
          if(building)checkEdit(d,next);
          if(next===d||change(next))dialog.current?.close();else fail('Rotation blocked. Check locked features and drawing warnings.');
        }catch(e){fail((e as Error).message);}
      }}>
        <label>Rotate<select aria-label="Rotation target" value={target} onChange={e=>focus(e.target.value,0)}>
          <option value="">Whole site</option>
          {options.map(b=><option key={b.id} value={b.id}>{b.name} only</option>)}
        </select></label>
        {building?<label>Front wall<select value={edge} onChange={e=>focus(target,+e.target.value)}>
          {points.map((_,i)=><option key={i} value={i}>Edge {i+1} · {label(wallBearing(points,i,north))}</option>)}
        </select></label>:<span>Drag the plan or enter the bearing of its top direction clockwise from true north. All buildings, equipment and wiring turn together.</span>}
        <svg viewBox="-150 -150 300 300" aria-label="North-up building preview"
          style={{width:'100%',height:'min(36vh,320px)',cursor:'grab',touchAction:'none',background:'#0b1826',borderRadius:8}}
          onPointerDown={e=>{offset.current=angle-bearing(e);e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))set(String(wrap(+(bearing(e)+offset.current).toFixed(1))));}}>
          <circle r={120} fill="none" stroke="#4e697a" strokeDasharray="4 5"/>
          {['N','E','S','W'].map((c,i)=><text key={c} x={[0,136,0,-136][i]} y={[-136,0,136,0][i]} textAnchor="middle" dominantBaseline="middle" fill="#dff7ff">{c}</text>)}
          <g transform={'rotate('+angle+')'}>
            <path d="M0 -124 L-7 -108 H7Z" fill="#40efd1"/>
            {building?<g transform={'rotate('+(-current-(north??0))+') scale('+100/radius+') translate('+(-origin.x)+' '+(-origin.y)+')'}>
              <polygon points={path(points)} fill="#536d82" stroke="#cfe3ef" vectorEffect="non-scaling-stroke"/>
              <polyline points={path([points[edge],points[(edge+1)%points.length]])} stroke="#ffb84e" strokeWidth="5" vectorEffect="non-scaling-stroke"/>
            </g>:<g transform={'scale('+204/Math.hypot(w,h)+') translate('+(-w/2)+' '+(-h/2)+')'}>
              <polygon points={boundary?path(boundary):'0,0 '+w+',0 '+w+','+h+' 0,'+h} fill="#536d82" stroke="#cfe3ef" vectorEffect="non-scaling-stroke"/>
              {regions?.map(r=><polygon key={r.id} points={path(r.points)} fill="#e49b5a" opacity=".78"/>)}
              {d.panels.map(p=>{
                const f=frames.get(p.structureId??''),size=dimensions(p);
                return <rect key={p.id} x={p.x} y={p.y} width={size.w} height={size.h} fill="#15477a" stroke="#8ad7ff" strokeWidth=".6" vectorEffect="non-scaling-stroke"
                  transform={f?'rotate('+(f.rotationDeg??0)+' '+(f.x+f.w/2)+' '+(f.y+f.h/2)+')':p.rotationDeg?'rotate('+p.rotationDeg+' '+(p.x+size.w/2)+' '+(p.y+size.h/2)+')':undefined}/>;
              })}
            </g>}
          </g>
        </svg>
        <label>{building?'Front facing (°)':'Building bearing (°)'} <input required type="number" min="-360" max="360" step="any" value={value} onChange={e=>set(e.target.value)}/></label>
        <small>{building?'The highlighted wall will face '+label(angle)+'. Other buildings stay in place.'+(building.id==='deck'&&d.roofPlan?' The imported plan turns with the main building.':''):'Plan north '+wrap(-angle)+'° · The 2D grid stays aligned with the building. Check Top in 3D for north up.'}</small>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          <button type="button" onClick={()=>measure(true)}>Set villa orientation</button>
          {site?.orientation&&<button type="button" onClick={()=>set(String(wrap(site.orientation!.bearing+(building?directions[site.orientation!.front]:0))))}>Use site {building?'front':'bearing'}</button>}
        </div>
        {error&&<span role="alert">{error}</span>}
        <div style={{display:'flex',gap:8,justifyContent:'end'}}>
          <button type="button" onClick={()=>set('0')}>Reset to 0°</button>
          <button type="button" onClick={()=>dialog.current?.close()}>Cancel</button>
          <button disabled={disabled} type="submit">Apply rotation</button>
        </div>
      </form>
    </dialog>
    {measuring&&<OrientationDialog designer initial={{bearing:wrap(angle-(building?180:0)),front:'bottom',method:'manual'}}
      pin={site?.latitude!=null&&site.longitude!=null?{lat:site.latitude,lon:site.longitude}:undefined}
      close={()=>measure(false)} apply={v=>{set(String(wrap(v.bearing+(building?directions[v.front]:0))));measure(false);}}/>}
  </>;
}
