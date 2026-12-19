import type {Point} from '../../model';

export const categories=['Water tank','AC unit','Skylight','Staircase'] as const;
export type Category=typeof categories[number];
export type Annotation=Point&{name:Category|'Wall'};

export function identify(text:string):Annotation['name']|undefined{
  const s=text.replace(/[_-]/g,' ');
  if(/\b(water\s*tank|tank|w\.?t\.?|cistern)\b/i.test(s))return 'Water tank';
  if(/\b(a\/?c|ahu|hvac|air cond\w*|condenser|chiller|outdoor unit)\b/i.test(s))return 'AC unit';
  if(/\b(sky\s*lights?|roof\s*lights?|glazing)\b/i.test(s))return 'Skylight';
  if(/\b(stair\w*|steps|st\. case)\b/i.test(s))return 'Staircase';
  if(/\b(walls?|parapets?|partition)\b/i.test(s))return 'Wall';
}

// Only suggest a type. A symbol alone cannot establish what equipment is present.
export function symbol(points:Point[],ink:Uint8Array,width:number,notes:Annotation[]){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const note=notes.find(n=>Math.abs(n.x-x-w/2)<w*.65&&Math.abs(n.y-y-h/2)<h*.65);
  if(note)return note.name;
  if(Math.min(w,h)<14)return;
  const hit=(s:number,t:number)=>ink[Math.round(y+t*h)*width+Math.round(x+s*w)];
  const coverage=(f:(t:number)=>number)=>Array.from({length:26},(_,i)=>f(.125+i*.03)).filter(Boolean).length;
  for(const horizontal of [true,false]){
    let stripes=0,last=false;
    const size=Math.min(256,horizontal?h:w);
    for(let i=3;i<size-3;i++){
      const full=coverage(t=>horizontal?hit(t,i/size):hit(i/size,t))>=20;
      if(full&&!last)stripes++;
      last=full;
    }
    if(stripes>=4&&stripes<=25)return 'Staircase';
  }
  const diag=(d:number)=>coverage(t=>[-1,0,1].some(k=>hit(t,(d?t:1-t)+k/h))?1:0)>17;
  const round=w/h>.8&&w/h<1.25;
  if(round&&points.length>=7&&points.every(p=>Math.abs(Math.hypot((p.x-x)/w-.5,(p.y-y)/h-.5)-.5)<.09))return 'Water tank';
  if(round&&[.29,.33,.37,.41].some(r=>coverage(t=>hit(.5+r*Math.cos(8*t),.5+r*Math.sin(8*t)))>=15))return 'AC unit';
  if(diag(1)&&diag(0))return 'Skylight';
}
