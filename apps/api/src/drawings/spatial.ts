// Coordinates are in cm. This module is shared by the layout engine and browser.
export const panelLimit=5000;
type Box={x:number;y:number;w:number;h:number};
const cell=(x:number)=>Math.floor(x/250);

// Broad phase only. Callers keep their exact treatment of gaps and touching edges.
export class SpatialIndex<T extends Box>{
  private readonly buckets=new Map<string,T[]>();
  private readonly oversized:T[]=[];
  private readonly entries:T[]=[];
  constructor(items:T[]=[]){for(const item of items)this.add(item);}
  add(item:T){
    this.entries.push(item);
    // At low sun angles a projected obstacle can span many kilometres.
    // Always test those few shapes directly instead of allocating empty cells.
    if(item.w>2000||item.h>2000){this.oversized.push(item);return;}
    for(let y=cell(item.y);y<=cell(item.y+item.h);y++){
      for(let x=cell(item.x);x<=cell(item.x+item.w);x++){
        const id=y+':'+x;
        const bucket=this.buckets.get(id);
        if(bucket)bucket.push(item);else this.buckets.set(id,[item]);
      }
    }
  }
  some(rect:Box,test:(item:T)=>boolean,gapX=0,gapY=0){
    const left=cell(rect.x-gapX),right=cell(rect.x+rect.w+gapX);
    const top=cell(rect.y-gapY),bottom=cell(rect.y+rect.h+gapY);
    if((right-left+1)*(bottom-top+1)>this.entries.length)return this.entries.some(test);
    if(this.oversized.some(test))return true;
    // Visit a rectangle once, in its first shared cell with the query.
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const bucket=this.buckets.get(y+':'+x);
      if(!bucket)continue;
      for(const item of bucket){
        if(x===Math.max(left,cell(item.x))&&y===Math.max(top,cell(item.y))&&test(item))return true;
      }
    }
    return false;
  }
}
