import type {Point} from '../model';
import {distance,metres} from './planCalibration';

type Props={
  points:Point[];pixel:number;scale:number;edge:number;onSelect:(index:number)=>void;
  center:Point;width:number;height:number;
};

// Lay out the callouts in screen pixels. Keep short returns readable and avoid
// covering draggable corners even when adjacent lengths differ greatly.
export function RoofSideLabels({points,pixel,scale,edge,onSelect,center,width,height}:Props){
  if(!width||!height)return null;
  const screen=points.map(p=>({x:(p.x-center.x)/pixel+width/2,y:(p.y-center.y)/pixel+height/2}));
  const n=screen.length;
  const winding=Math.sign(screen.reduce((total,p,i)=>{
    const q=screen[(i+1)%n];
    return total+p.x*q.y-p.y*q.x;
  },0));
  const labels:{x:number;y:number;mx:number;my:number;index:number;text:string}[]=[];
  const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
  screen.forEach((a,index)=>{
    const b=screen[(index+1)%n],len=distance(a,b);
    const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    if(!len||mx<0||my<0||mx>width||my>height)return;
    const nx=winding*(b.y-a.y)/len,ny=winding*(a.x-b.x)/len;
    const margin=Math.abs(nx)*48+Math.abs(ny)*12+12;
    let best=Infinity,x=mx,y=my;
    for(const side of [1,-1])for(let layer=0;layer<7;layer++){
      for(const offset of [0,1,-1,2,-2]){
        const d=side*(margin+layer*30),shift=offset*(Math.abs(nx)*28+Math.abs(ny)*102);
        const u=clamp(mx+d*nx-shift*ny,52,width-52);
        const v=clamp(my+d*ny+shift*nx,16,height-16);
        let cost=Math.hypot(u-mx,v-my)+(side<0?26:0);
        if(cost>=best)continue;
        if(screen.some(p=>Math.abs(p.x-u)<58&&Math.abs(p.y-v)<22))cost+=2000;
        if(labels.some(p=>Math.abs(p.x-u)<102&&Math.abs(p.y-v)<28))cost+=4000;
        if(cost<best){x=u;y=v;best=cost;}
      }
    }
    labels.push({x,y,mx,my,index,text:metres(distance(points[index],points[(index+1)%n])*scale)});
  });
  return <g transform={'translate('+(center.x-width*pixel/2)+' '+(center.y-height*pixel/2)+') scale('+pixel+')'}>
    <g pointerEvents="none">
      {labels.map(({x,y,mx,my,index})=><line key={index} x1={mx} y1={my} x2={x} y2={y}
        stroke={index===edge?'#a24a12':'#10665e'} strokeWidth="1.3"/>)}
    </g>
    {labels.map(({x,y,index,text})=><g key={index} className="rp-side-label" role="button" tabIndex={0}
      aria-label={'Edit roof side '+(index+1)+', '+text} aria-pressed={index===edge}
      transform={'translate('+x+' '+y+')'} onPointerDown={e=>e.stopPropagation()} onClick={()=>onSelect(index)}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(index);}}}>
      <title>Change side {index+1} · {text}</title>
      <rect x="-48" y="-12" width="96" height="24" rx="6" strokeWidth="1.5"/>
      <text x="-35" y="4" textAnchor="middle" fontSize="11" fontWeight="700">{index+1}</text>
      <path d="M-23 -7V7" stroke="white" strokeOpacity=".38"/>
      <text x="12" y="4" textAnchor="middle" fontSize="12" fontWeight="600">{text}</text>
    </g>)}
  </g>;
}
