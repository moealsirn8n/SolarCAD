import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import type {Anchor,Point} from '../../model';
import type {Precision} from './usePrecision';
import {outlines} from './blocks';
import {length,proposedPath,type Segment,type SnapName} from './geometry';

export type Hit={point:Anchor;name?:SnapName;edge?:Segment};
export type Preview={show:(next?:Hit)=>void};
type Props={pixel:number;cad:Precision;origin?:Point};
const xy=(p:Point)=>p.x+','+p.y;
const mm=(n:number)=>+(n*10).toFixed(1)+' mm';

function preview(cad:Precision,hit:Hit|undefined){
  if(!hit?.edge)return;
  try{
    return proposedPath(cad.active,hit.edge,hit.point,Number(cad.value)/10,cad.boundary);
  }catch{
    // Hovering over an invalid target is common. A click explains the error.
  }
}

export const PrecisionOverlay=forwardRef<Preview,Props>(function PrecisionOverlay({pixel,cad,origin},ref){
  const [hit,set]=useState<Hit>();
  const frame=useRef<number>(),pending=useRef<Hit>();
  useImperativeHandle(ref,()=>({show(next){
    pending.current=next;
    if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=undefined;set(pending.current);});
  }}),[]);
  useEffect(()=>{set(undefined);return ()=>{if(frame.current)cancelAnimationFrame(frame.current);frame.current=undefined;};},[cad.active]);
  const p=hit?.point,last=cad.points.at(-1)??origin;
  const label=hit?.name;
  const path=preview(cad,hit);
  function segment(edge:Segment,color:string){
    return <line x1={edge.a.x} y1={edge.a.y} x2={edge.b.x} y2={edge.b.y} stroke={color} strokeWidth={4*pixel}/>;
  }
  return <g pointerEvents="none" aria-label="Precision preview" fill="none">
    {cad.boundary&&segment(cad.boundary,'#ffc462')}
    {hit?.edge&&segment(hit.edge,path?'#ff9372':'#76edff')}
    {path&&<polyline aria-label="Proposed path" stroke="#64ffd4" strokeWidth={2*pixel}
      points={(hit?.edge?.shape.closed?[...path,path[0]]:path).map(xy).join(' ')}/>}
    {cad.active==='Line'&&<>
      <polyline points={cad.points.map(xy).join(' ')} stroke="#61edcc" strokeWidth={2*pixel}/>
      {cad.points.map((v,i)=><circle key={i} cx={v.x} cy={v.y} r={3.5*pixel} fill="#62ffe0"/>)}
    </>}
    {p&&cad.active==='Insert'&&cad.block&&<g transform={'translate('+(p.x-cad.block.base.x)+' '+(p.y-cad.block.base.y)+')'}>
      {outlines(cad.block).map((v,i)=><polyline key={i} points={(v.closed?[...v.points,v.points[0]]:v.points).map(xy).join(' ')}
        stroke="#5de8c5" strokeWidth={1.6*pixel} fill={v.closed?'#49d5c51a':'none'}/>)}
    </g>}
    {p&&last&&<g data-motion="preview">
      <line x1={last.x} y1={last.y} x2={p.x} y2={p.y} stroke="#9bd3ff" strokeWidth={1.6*pixel} strokeDasharray={6*pixel+' '+3*pixel}/>
      <text x={(last.x+p.x)/2} y={(last.y+p.y)/2-10*pixel} fontSize={12*pixel} textAnchor="middle"
        fill="#f1f9ff" stroke="#0e1c2c" strokeWidth={4*pixel} paintOrder="stroke">{mm(length(last,p))}</text>
    </g>}
    {p&&label&&<g transform={'translate('+xy(p)+') scale('+pixel+')'} aria-label={label+' snap'}>
      <path d={label==='Midpoint'?'M0 -7L7 6H-7Z':label==='Intersection'?'M-7 -7L7 7M7 -7L-7 7':
        label==='Perpendicular'?'M-7 -7V7H7M-7 1H-1V7':'M-6 -6H6V6H-6Z'} stroke="#5bffd6" strokeWidth="2"/>
      <rect x="11" y="-29" width={label.length*7.5+15} height="21" rx="4" fill="#103a38" stroke="#51d9b7"/>
      <text x="18" y="-15" fontSize="12" fill="#abffe8">{label}</text>
    </g>}
  </g>;
});

export function TravelDimensions({a,b,pixel}:{a:Point;b:Point;pixel:number}){
  const corner={x:b.x,y:a.y};
  return <g aria-label="Temporary movement dimensions" pointerEvents="none" fill="#fff" fontSize={12*pixel} textAnchor="middle">
    <polyline points={[a,corner,b].map(xy).join(' ')} fill="none" stroke="#8cd6ff" strokeWidth={1.6*pixel} strokeDasharray={5*pixel+' '+3*pixel}/>
    <circle cx={a.x} cy={a.y} r={3*pixel} fill="#8cd6ff"/>
    {Math.abs(a.x-b.x)>pixel&&<text x={(a.x+b.x)/2} y={a.y-10*pixel} stroke="#0c1e2d" strokeWidth={4*pixel} paintOrder="stroke">{mm(Math.abs(a.x-b.x))}</text>}
    {Math.abs(a.y-b.y)>pixel&&<text x={b.x+12*pixel} y={(a.y+b.y)/2} textAnchor="start" stroke="#0c1e2d" strokeWidth={4*pixel} paintOrder="stroke">{mm(Math.abs(a.y-b.y))}</text>}
  </g>;
}
