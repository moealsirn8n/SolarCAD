import type {Device} from '../model';
import type {Pole} from './wiring';

// Symbol geometry only. The physical footprint, engineering inputs and stored device position stay unchanged.
export function cardBounds(v:Device,count:number){
  const pitch=Math.min(82,Math.max(42,650/count));
  const height=164+pitch*count;
  return {x:v.x-40,y:v.y+48-height/2,width:180,height,pitch};
}
export function cardPort(v:Device,count:number,row:number,pole:Pole){
  const b=cardBounds(v,count);
  return {x:b.x+8,y:b.y+102+b.pitch*(row+.5)+(pole==='negative'?-1:1)*b.pitch*.145};
}
