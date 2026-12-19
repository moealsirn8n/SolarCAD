import {simplePolygon,type Vertex} from '../../../../api/src/drawings/geometry';

export const distance=(a:Vertex,b:Vertex)=>Math.hypot(b.x-a.x,b.y-a.y);
export const metres=(cm:number)=>(cm/100).toFixed(3)+' m';

// Use a single scale in both axes. A second, non-parallel reference tests for page distortion.
export function calibration(points:Vertex[],reference:number,expected:number){
  const [a,b,c,d]=points;
  const first=a&&b?distance(a,b):0,second=c&&d?distance(c,d):0;
  const scale=first>=2&&reference>0&&reference<=100000?reference/first:0;
  const independent=!!scale&&second>=2&&
    Math.abs((b.x-a.x)*(d.y-c.y)-(b.y-a.y)*(d.x-c.x))>=first*second*.1;
  const measured=second*scale;
  const error=expected>0?(measured-expected)/expected:Infinity;
  const valid=independent&&expected<=100000&&measured<=100000&&Math.abs(measured-expected)<=expected*.01;
  return {scale,independent,measured,error,valid};
}

export function traceRoof(points:Vertex[],scale:number){
  if(!Number.isFinite(scale)||scale<=0||!simplePolygon(points))return;
  const left=Math.min(...points.map(p=>p.x)),top=Math.min(...points.map(p=>p.y));
  const w=Math.max(...points.map(p=>p.x))-left,h=Math.max(...points.map(p=>p.y))-top;
  const width=w*scale,height=h*scale;
  if(Math.min(width,height)<=0||Math.max(width,height)>10000)return;
  const boundary=points.map(p=>({x:(p.x-left)*scale,y:(p.y-top)*scale}));
  const lengths=boundary.map((p,i)=>distance(p,boundary[(i+1)%boundary.length]));
  const area=Math.abs(boundary.reduce((sum,p,i)=>{
    const next=boundary[(i+1)%boundary.length];
    return sum+p.x*next.y-next.x*p.y;
  },0))/20000;
  if(!area||Math.min(...lengths)<.1)return;
  return {left,top,w,h,width,height,boundary,lengths,area};
}

// Crop to the traced bounds. Never put the source PDF or its other pages into the drawing.
export function cropPlan(source:HTMLCanvasElement,box:{left:number;top:number;w:number;h:number}){
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d')!;
  const {left,top,w,h}=box;
  for(let factor=Math.min(1,2800/Math.max(w,h));factor>0;factor*=.78){
    canvas.width=Math.max(1,Math.round(w*factor));
    canvas.height=Math.max(1,Math.round(h*factor));
    ctx.drawImage(source,left,top,w,h,0,0,canvas.width,canvas.height);
    const png=canvas.toDataURL('image/png').split(',')[1];
    if(png&&png.length<=900000)return png;
    if(Math.max(canvas.width,canvas.height)<600)break;
  }
  throw Error('Could not prepare the plan. Try a smaller page or a simpler PDF.');
}
