import {useState} from 'react';
import type {PlanLayer,PlanPath,RoofPlan} from '../../../../../api/src/drawings/geometry';

export function Linework({path}:{path:PlanPath}){
  const {points,closed,text}=path;
  if(text)return <text x={points[0].x} y={points[0].y} fill="currentColor" stroke="none" fontSize={12}>{text}</text>;
  const Tag=closed?'polygon':'polyline';
  return <Tag points={points.map(p=>p.x+','+p.y).join(' ')} stroke="currentColor" fill="none" strokeWidth={1.6} vectorEffect="non-scaling-stroke"/>;
}
export function PlanLayers({plan}:{plan:RoofPlan}){
  return <g pointerEvents="none" opacity={plan.opacity??1}>
    {plan.png&&<image aria-label="Calibrated roof plan" x={0} y={0}
      href={'data:image/png;base64,'+plan.png} width={plan.width} height={plan.height}
      preserveAspectRatio="none" style={{filter:'invert(1)',mixBlendMode:'screen'}}/>}
    {plan.layers?.map((layer,i)=>!layer.hidden&&<g key={i} aria-label={'CAD layer '+layer.name} opacity={layer.opacity}
      color={['#97d6ff','#fcc37e','#88f1cf','#b6b5ff'][i%4]}>
      {layer.paths.map((path,k)=><Linework key={k} path={path}/>)}
    </g>)}
  </g>;
}
export function LayerSettings({layer,name,change}:{layer:Pick<RoofPlan,'opacity'|'hidden'|'locked'>;name:string;
  change:(value:Partial<PlanLayer>)=>void}){
  const [preview,set]=useState<number>();
  const percent=Math.round((layer.opacity??1)*100);
  function commit(value:number){
    set(undefined);
    if(value!==percent)change({opacity:value/100});
  }
  return <div style={{display:'grid',gap:6,minWidth:0}}>
    <div style={{display:'flex',alignItems:'center',gap:5}}>
      <button aria-pressed={!layer.hidden} onClick={()=>change({hidden:!layer.hidden})}>{layer.hidden?'Show ':'Hide '}{name}</button>
      <button aria-pressed={!!layer.locked} onClick={()=>change({locked:!layer.locked})}>{layer.locked?'Unlock ':'Lock '}{name}</button>
    </div>
    <label>{name==='plan'?'Plan':'Layer'} opacity · {preview??percent}%
      <input aria-label={name+' opacity'} type="range" min={0} max={100} value={preview??percent}
        onChange={e=>set(Number(e.target.value))} onPointerCancel={()=>set(undefined)}
        onPointerUp={e=>commit(Number(e.currentTarget.value))} onBlur={e=>commit(Number(e.currentTarget.value))}
        onKeyUp={e=>commit(Number(e.currentTarget.value))}/></label>
  </div>;
}
