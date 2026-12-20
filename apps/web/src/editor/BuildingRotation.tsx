import {overlappingFrames,repairPanelGrid} from './layout/panelOverlap';
import {WallRepair} from './WallRepair';
import {useMemo,useRef,useState,type PointerEvent} from 'react';
import {dimensions,type Drawing,type Point} from './model';

const wrap=(n:number)=>+(((n%360)+360)%360).toFixed(6)%360;
export function rotateSite(d:Drawing,angle:number):Drawing{
  // Site coordinates stay in the building's local frame. True bearings
  // advance by the turn while north moves oppositely in the plan.
  const delta=wrap(angle+(d.roof.north??0));
  if(!delta)return d;
  const rotate=<T extends {azimuth:number},>(obj:T)=>({...obj,azimuth:wrap(obj.azimuth+delta)});
  return {...d,roof:{...d.roof,north:wrap(-angle),
    loosePanelAzimuth:wrap((d.roof.loosePanelAzimuth??180)+delta),
    regions:d.roof.regions?.map(r=>r.tilt||r.kind==='Roof face'?rotate(r):r)},
    structures:d.structures?.map(rotate)};
}

export function BuildingRotation({d,change,disabled}:{d:Drawing;change:(d:Drawing)=>boolean;disabled?:boolean}){
  const clashes=useMemo(()=>overlappingFrames(d),[d.panels]);
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,set]=useState('0'),[error,fail]=useState(false);
  const {width:w,height:h,boundary,regions,north}=d.roof;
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
    <button disabled={disabled} onClick={()=>{set(String(wrap(-(north??0))));fail(false);dialog.current?.showModal();}}>Rotate whole site</button>
    <WallRepair d={d} change={change} disabled={disabled}/>
    <dialog ref={dialog} aria-label="Rotate building" style={{background:'#102334',color:'#e5f7ff',padding:20,border:'1px solid #43647a',borderRadius:14,maxWidth:'min(420px,94vw)'}}>
      <form style={{display:'grid',gap:12,whiteSpace:'normal'}} onSubmit={e=>{
        e.preventDefault();
        const next=rotateSite(d,angle);
        if(next===d||change(next))dialog.current?.close();else fail(true);
      }}>
        <strong>Rotate building · whole site</strong>
        <span>Drag the plan or enter the bearing of its top direction clockwise from true north. All buildings, equipment and wiring turn together.</span>
        <svg viewBox="-150 -150 300 300" aria-label="North-up building preview"
          style={{width:'100%',height:'min(36vh,320px)',cursor:'grab',touchAction:'none',background:'#0b1826',borderRadius:8}}
          onPointerDown={e=>{offset.current=angle-bearing(e);e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))set(String(wrap(+(bearing(e)+offset.current).toFixed(1))));}}>
          <circle r={120} fill="none" stroke="#4e697a" strokeDasharray="4 5"/>
          {['N','E','S','W'].map((c,i)=><text key={c} x={[0,136,0,-136][i]} y={[-136,0,136,0][i]} textAnchor="middle" dominantBaseline="middle" fill="#dff7ff">{c}</text>)}
          <g transform={'rotate('+angle+')'}>
            <path d="M0 -124 L-7 -108 H7Z" fill="#40efd1"/>
            <g transform={'scale('+204/Math.hypot(w,h)+') translate('+(-w/2)+' '+(-h/2)+')'}>
              <polygon points={boundary?path(boundary):'0,0 '+w+',0 '+w+','+h+' 0,'+h} fill="#536d82" stroke="#cfe3ef" vectorEffect="non-scaling-stroke"/>
              {regions?.map(r=><polygon key={r.id} points={path(r.points)} fill="#e49b5a" opacity=".78"/>)}
              {d.panels.map(p=>{
                const f=frames.get(p.structureId??''),size=dimensions(p);
                return <rect key={p.id} x={p.x} y={p.y} width={size.w} height={size.h} fill="#15477a" stroke="#8ad7ff" strokeWidth=".6" vectorEffect="non-scaling-stroke"
                  transform={f?'rotate('+(f.rotationDeg??0)+' '+(f.x+f.w/2)+' '+(f.y+f.h/2)+')':p.rotationDeg?'rotate('+p.rotationDeg+' '+(p.x+size.w/2)+' '+(p.y+size.h/2)+')':undefined}/>;
              })}
            </g>
          </g>
        </svg>
        <label>Building bearing (°) <input required type="number" min="-360" max="360" step="any" value={value} onChange={e=>set(e.target.value)}/></label>
        <small>Plan north {wrap(-angle)}° · The 2D grid stays aligned with the building. Check Top in 3D for north up.</small>
        {error&&<span role="alert">Rotation blocked. Check locked features and drawing warnings.</span>}
        <div style={{display:'flex',gap:8,justifyContent:'end'}}>
          <button type="button" onClick={()=>set('0')}>Reset to 0°</button>
          <button type="button" onClick={()=>dialog.current?.close()}>Cancel</button>
          <button disabled={disabled} type="submit">Apply rotation</button>
        </div>
      </form>
    </dialog>
  </>;
}
