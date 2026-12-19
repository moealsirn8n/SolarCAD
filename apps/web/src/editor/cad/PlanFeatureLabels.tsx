import type {Point} from '../model';
import type {Handle} from './FeatureGrips';
import type {PlanItem} from './planDetection';
import {metres} from './planCalibration';
import {visibleGaps,type FeatureDimensions,type FeatureField} from './featureMeasurements';

export type FeatureOverlay={
  measurements:FeatureDimensions;side:number;focus:(field:FeatureField,side?:number)=>void;
};
type Props=FeatureOverlay&{
  handles:Handle[];roof:Point[];item:PlanItem;center:Point;pixel:number;scale:number;width:number;height:number;
};
type Tag={field:FeatureField;side?:number;text:string;x:number;y:number;mx:number;my:number;w:number};
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

export function PlanFeatureLabels({measurements:m,side,focus,handles,roof,item,center,pixel,scale,width,height}:Props){
  if(!width||!height)return null;
  const wall=item.kind==='Parapet';
  const toScreen=(p:Point)=>({x:(p.x-center.x)/pixel+width/2,y:(p.y-center.y)/pixel+height/2});
  const corners=item.points.map(toScreen),tags:Tag[]=[];
  const grips=handles.map(h=>toScreen(h.at));
  const gaps=visibleGaps(m.gaps,side);
  const strokes:{a:Point;b:Point;color:string;gap:boolean}[]=[];
  function annotate(field:FeatureField,text:string,start:Point,end:Point,index?:number){
    const a=toScreen(start),b=toScreen(end),gap=field==='gap';
    const color=gap?index===side?'#a6420d':'#10665e':'#185399';
    strokes.push({a,b,color,gap});
    const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    if(mx<-45||mx>width+45||my<-45||my>height+45)return;
    const w=Math.max(82,text.length*7+14);
    let x=mx,y=my,best=Infinity;
    const vertical=Math.abs(b.y-a.y)>Math.abs(b.x-a.x);
    // Move callouts clear of thin walls, corner handles and nearby labels.
    const offsets=vertical?[[w/2+11,0],[-w/2-11,0],[0,-24],[0,24]]:
      [[0,-24],[0,24],[w/2+11,0],[-w/2-11,0]];
    if(gap&&Math.hypot(b.x-a.x,b.y-a.y)>w+12)offsets.unshift([0,0]);
    if(!gap){
      const cx=corners.reduce((sum,p)=>sum+p.x,0)/corners.length;
      const cy=corners.reduce((sum,p)=>sum+p.y,0)/corners.length;
      if(vertical&&Math.abs(cx-mx)>w+8)offsets.unshift([Math.sign(cx-mx)*(w/2+10),0]);
      if(!vertical&&Math.abs(cy-my)>28)offsets.unshift([0,Math.sign(cy-my)*24]);
    }
    for(let layer=1;layer<=5;layer++)for(const [dx,dy] of offsets){
      const u=clamp(mx+dx*layer,w/2+5,width-w/2-5),v=clamp(my+dy*layer,17,height-17);
      let cost=layer*20+Math.hypot(u-mx,v-my)*.05;
      if(!gap){
        for(const g of gaps){
          const start=toScreen(g.from),end=toScreen(g.to);
          if(u>=Math.min(start.x,end.x)-w/2&&u<=Math.max(start.x,end.x)+w/2&&
            v>=Math.min(start.y,end.y)-13&&v<=Math.max(start.y,end.y)+13)cost+=100;
        }
      }
      if(wall){
        const axis=m.length;
        const verticalWall=Math.abs(axis.a.y-axis.b.y)>Math.abs(axis.a.x-axis.b.x);
        if(verticalWall?Math.abs(u-corners[0].x)<w/2+10:Math.abs(v-corners[0].y)<21)cost+=200;
      }
      if(corners.some(p=>Math.abs(p.x-u)<w/2+12&&Math.abs(p.y-v)<23))cost+=1000;
      if(grips.some(p=>Math.abs(p.x-u)<w/2+13&&Math.abs(p.y-v)<24))cost+=3000;
      if(tags.some(t=>Math.abs(t.x-u)<(w+t.w)/2+6&&Math.abs(t.y-v)<29))cost+=2000;
      if(u<190&&v>height-60)cost+=500;
      if(cost<best){best=cost;x=u;y=v;}
    }
    tags.push({x,y,mx,my,w,field,side:index,text});
  }
  annotate('length',(wall?'Length ':'Width ')+metres(m.length.size*scale),m.length.a,m.length.b);
  annotate('depth',wall?'Thickness '+Number((m.depth.size*scale).toFixed(2))+' cm':'Depth '+metres(m.depth.size*scale),m.depth.a,m.depth.b);
  for(const g of gaps)annotate('gap','Side '+(g.side+1)+' · '+metres(g.gap*scale),g.from,g.to,g.side);
  const selected=roof[side]&&[toScreen(roof[side]),toScreen(roof[(side+1)%roof.length])];
  return <g transform={'translate('+(center.x-width*pixel/2)+' '+(center.y-height*pixel/2)+') scale('+pixel+')'}>
    <g pointerEvents="none">
      {selected&&<line x1={selected[0].x} y1={selected[0].y} x2={selected[1].x} y2={selected[1].y}
        stroke="#d35414" strokeWidth="3.5" strokeDasharray="9 4"/>}
      {strokes.map(({a,b,color,gap},i)=><g key={i} stroke={color} fill={color}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="3.5" stroke="#fff" opacity=".8"/>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="2" strokeDasharray={gap?'6 3':undefined}/>
        {gap&&[a,b].map((p,k)=><circle key={k} cx={p.x} cy={p.y} r="3.5" stroke="white"/>)}
      </g>)}
      {tags.map((t,i)=><line key={i} x1={t.mx} y1={t.my} x2={t.x} y2={t.y} stroke={t.field!=='gap'?'#185399':t.side===side?'#a6420d':'#10665e'} strokeWidth="1.2"/>)}
    </g>
    {tags.map(({x,y,w,text,field,side:index})=>{
      const name=field==='gap'?'clearance to roof side '+(index!+1):field==='length'?wall?'wall length':'obstacle width':wall?'wall thickness':'obstacle depth';
      const edit=()=>focus(field,index);
      return <g key={field+'-'+index} role="button" className={'rp-side-label rp-feature-label '+field} tabIndex={0}
        aria-label={'Edit '+name+', '+text} aria-pressed={index===side}
        transform={'translate('+x+' '+y+')'} onPointerDown={e=>e.stopPropagation()} onClick={edit}
        onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();edit();}}}>
        <title>Edit {name}</title>
        <rect x={-w/2} y="-12" width={w} height="24" rx="6" strokeWidth="1.5"/>
        <text y="4" textAnchor="middle" fontSize="12" fontWeight="700">{text}</text>
      </g>;
    })}
  </g>;
}
