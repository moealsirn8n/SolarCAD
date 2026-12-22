import type {Point} from '../../model';
import type {Label} from '../planDimensions';
import type {Annotation} from './recognition';

// Project sparse edge pixels onto both axes. Long walls and dimension lines
// create sharp peaks when they run parallel to the axes.
export function correction(edges:Point[],size:number){
  if(edges.length<100)return 0;
  const span=size*4+6,bins=new Uint16Array(span*2);
  function strength(angle:number){
    const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    bins.fill(0);
    let score=0;
    for(const {x,y} of edges){
      score+=bins[Math.round(x*c-y*s)+2*size]++;
      score+=bins[span+Math.round(x*s+y*c)+2*size]++;
    }
    return score;
  }
  const flat=strength(0);
  let best=flat,degree=0;
  function check(a:number){
    const value=strength(a);
    if(value>best){best=value;degree=a;}
  }
  for(let a=-45;a<45;a++)check(a);
  const coarse=degree;
  for(let i=-9;i<=9;i++)check(coarse+i/10);
  return best>flat*1.09&&Math.abs(degree)>=.3?degree:0;
}
export function estimate(canvas:HTMLCanvasElement){
  const preview=document.createElement('canvas');
  const scale=Math.min(1,900/Math.max(canvas.width,canvas.height));
  const w=preview.width=Math.ceil(canvas.width*scale),h=preview.height=Math.ceil(canvas.height*scale);
  const ctx=preview.getContext('2d')!;
  ctx.drawImage(canvas,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data,edges:Point[]=[];
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=4*(x+y*w)+1;
    if(pixels[i]<215&&(pixels[i-4]>pixels[i]+35||pixels[i-w*4]>pixels[i]+35))edges.push({x,y});
  }
  const stride=Math.ceil(edges.length/18000);
  return correction(edges.filter((_,i)=>i%stride===0),Math.max(w,h));
}
export type Frame={canvas:HTMLCanvasElement;labels:Label[];roofMarks:Point[];notes:Annotation[]};
function frameSize(src:{width:number;height:number},angle:number){
  const t=angle*Math.PI/180;
  const c=+Math.cos(t).toFixed(14),s=+Math.sin(t).toFixed(14);
  const w=Math.abs(src.width*c)+Math.abs(src.height*s),h=Math.abs(src.width*s)+Math.abs(src.height*c);
  const k=Math.min(1,Math.sqrt(22000000/(w*h)));
  return {c,s,k,width:Math.ceil(w*k),height:Math.ceil(h*k)};
}
// Map points between displays of the original page, including any change in
// resolution from the canvas pixel budget. Never resample a previous turn.
export function pageTurn(src:{width:number;height:number},from:number,to:number){
  const a=frameSize(src,from),b=frameSize(src,to);
  const c=(a.c*b.c+a.s*b.s)*b.k/a.k,s=(a.c*b.s-a.s*b.c)*b.k/a.k;
  return (p:Point)=>({x:b.width/2+c*(p.x-a.width/2)-s*(p.y-a.height/2),
    y:b.height/2+s*(p.x-a.width/2)+c*(p.y-a.height/2)});
}
export function straighten(frame:Frame|undefined,angle:number){
  if(!frame||!angle)return frame;
  const {canvas:src,labels,roofMarks,notes}=frame;
  const {c,s,k,width,height}=frameSize(src,angle);
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
  canvas.width=width;canvas.height=height;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(k,k);ctx.transform(c,s,-s,c,0,0);
  ctx.translate(-src.width/2,-src.height/2);ctx.drawImage(src,0,0);
  const m=ctx.getTransform();
  const move=(p:Point)=>({x:m.a*p.x+m.c*p.y+m.e,y:m.b*p.x+m.d*p.y+m.f});
  return {canvas,roofMarks:roofMarks.map(move),notes:notes.map(n=>({...n,...move(n)})),
    labels:labels.map(l=>({...l,width:l.width*k,height:l.height*k,center:move(l.center),
      axis:{x:c*l.axis.x-s*l.axis.y,y:s*l.axis.x+c*l.axis.y}}))};
}
