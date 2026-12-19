import type {Point} from '../model';
import type {PlanItem} from './planDetection';
import {featureFrame,type Grip} from './featureDrag';

export type Handle={grip:Grip;p:Point;at:Point;cursor:string;title:string};

export function featureHandles(item:PlanItem,pixel:number):Handle[]{
  const {origin,u,v,w,h}=featureFrame(item);
  const wall=item.kind==='Parapet';
  const handles:Handle[]=[];
  const point=(x:number,y:number)=>({x:origin.x+x*u.x+y*v.x,y:origin.y+x*u.y+y*v.y});
  function handle(grip:Grip,a:number,b:number,title:string,shift=0){
    const x=w/2+shift*w,y=h/2;
    const p=point(x+a*w/2,y+b*h/2);
    const at=point(x+a*Math.max(w/2,22*pixel),y+b*Math.max(h/2,22*pixel));
    const angle=Math.atan2(a*u.y+b*v.y,a*u.x+b*v.x);
    const cursor=['ew','nwse','ns','nesw'][(Math.round(angle*4/Math.PI)+4)%4]+'-resize';
    handles.push({grip,p,at,cursor:grip==='move'?'move':cursor,title});
  }
  handle('w',-1,0,wall?'Resize wall start':'Resize left');
  handle('e',1,0,wall?'Resize wall end':'Resize right');
  handle('n',0,-1,wall?'Resize wall on baseline side':'Resize top',wall ? -.14 : 0);
  handle('s',0,1,wall?'Resize wall thickness':'Resize bottom',wall ? .14 : 0);
  if(!wall){
    handle('nw',-1,-1,'Resize top left');handle('ne',1,-1,'Resize top right');
    handle('se',1,1,'Resize bottom right');handle('sw',-1,1,'Resize bottom left');
  }
  handle('move',0,0,wall?'Move wall':'Move obstacle');
  return handles;
}

export function FeatureGrips({handles,pixel,dragging}:{handles:Handle[];pixel:number;dragging?:Grip}){
  return <g className="rp-grips">
    {handles.map(({grip,p,at,cursor,title})=><g key={grip} data-grip={grip} aria-label={title}
      className={dragging===grip?'dragging':''} style={{cursor}}>
      <title>{title}</title>
      <line x1={p.x} y1={p.y} x2={at.x} y2={at.y} stroke="#11579b" strokeWidth={pixel*1.5} pointerEvents="none"/>
      <g transform={'translate('+at.x+' '+at.y+') scale('+pixel+')'}>
        <rect x="-10" y="-10" width="20" height="20" fill="transparent"/>
        {grip==='move'?<>
          <circle className="rp-knob" r="10"/>
          <path d="M-6 0H6M0 -6V6M-4 -2L-6 0L-4 2M4 -2L6 0L4 2M-2 -4L0 -6L2 -4M-2 4L0 6L2 4"
            stroke="white" strokeWidth="1.4" fill="none" pointerEvents="none"/>
        </>:<rect className="rp-knob" x="-5" y="-5" width="10" height="10" rx="1.5"/>}
      </g>
    </g>)}
  </g>;
}
