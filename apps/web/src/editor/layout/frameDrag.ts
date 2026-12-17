import type {Drawing,Point,Structure} from '../model';
import {checkFramePlacement,mm,type Gap} from './spacing';

export type Axis='x'|'y';
export type Grip={frame:string;gap:Gap};
export type Guide={axis:Axis;from:Point;to:Point;label:string};
export type FramePreview={ids:Set<string>;guides:Guide[];issue?:string;grip?:Grip;caption:string};
export const gapAxis=(g:Gap)=>g.side==='Left'||g.side==='Right'?'x':'y';
const sizes={x:'w',y:'h'} as const;
const labels={x:['Left','Center','Right'],y:['Top','Center','Bottom']};

// Only compare like edges and centerlines. Never pull two facing edges
// together just because their aisle is narrow.
export function frameDrag(d:Drawing,members:Set<string>,grip?:Grip){
  const moving=d.structures?.filter(s=>members.has(s.id))??[];
  if(!moving.length)return;
  const ids=new Set(moving.map(s=>s.id));
  const fixed=d.structures!.filter(s=>!ids.has(s.id));
  const axis=grip&&gapAxis(grip.gap);
  function align(by:Point,tolerance:number,locked?:Axis){
    const guides:Guide[]=[];
    if(axis)by[axis==='x'?'y':'x']=0;
    for(const u of ['x','y'] as const){
      if(!tolerance||axis&&axis!==u||locked&&locked!==u)continue;
      const v=u==='x'?'y':'x',w=sizes[u],h=sizes[v];
      let best:{a:Structure;b:Structure;offset:number;line:number;index:number;distance:number}|undefined;
      for(const a of moving)for(const b of fixed){
        const distance=Math.abs(a[v]+by[v]+a[h]/2-b[v]-b[h]/2);
        if(distance<(a[h]+b[h])/2-1e-6)continue;
        for(let i=0;i<=2;i++){
          const line=b[u]+b[w]*i/2;
          const offset=line-(a[u]+a[w]*i/2+by[u]);
          if(Math.abs(offset)>tolerance)continue;
          if(best&&(Math.abs(offset)>Math.abs(best.offset)||Math.abs(offset)===Math.abs(best.offset)&&distance>=best.distance))continue;
          best={a,b,offset,line,index:i,distance};
        }
      }
      if(!best)continue;
      const {a,b,line,index,offset}=best;
      by[u]=+(by[u]+offset).toFixed(7);
      const point=(p:number)=>u==='x'?{x:line,y:p}:{x:p,y:line};
      guides.push({axis:u,from:point(Math.min(a[v]+by[v],b[v])),to:point(Math.max(a[v]+by[v]+a[h],b[v]+b[h])),
        label:(u==='x'?'Column':'Row')+' · '+labels[u][index]});
    }
    return guides;
  }
  function preview(next:Drawing,guides:Guide[]):FramePreview{
    let issue:string|undefined;
    const notes=guides.map(g=>g.label);
    try{
      if(next!==d){
        checkFramePlacement(next,ids);
        if(grip&&axis){
          const {from,side,distance}=grip.gap;
          const s=next.structures!.find(f=>f.id===grip.frame)!;
          const edge=side==='Left'?s.x:side==='Right'?s.x+s.w:side==='Top'?s.y:s.y+s.h;
          const change=(edge-from[axis])*(side==='Left'||side==='Top'?1:-1);
          if(distance+change< -1e-6)throw Error('Keep the structure on this side of the dimension.');
          notes.unshift(side+' gap · '+mm(distance+change)+' mm');
        }
      }
    }catch(e){issue=(e as Error).message;}
    return {ids,guides,issue,grip,caption:notes.join(' · ')};
  }
  return {align,preview};
}
