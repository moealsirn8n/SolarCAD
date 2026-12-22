import type {Line} from './extract';

type Item={x:number;y:number;w:number;h:number;s:string};

// Anchor rows at the leftmost text. A superscript or chart tick at the right
// must not split a label from its values on a slightly different baseline.
export function textRows(items:Item[],page:number,height:number):Line[]{
  const buckets=new Map<number,Item[][]>();
  const rows:Item[][]=[];
  for(const item of items.sort((a,b)=>a.x-b.x)){
    const bin=Math.floor(item.y/4);
    let best:Item[]|undefined,distance=Math.max(1.2,Math.min(3.5,item.h*.3));
    for(let i=bin-1;i<=bin+1;i++){
      for(const row of buckets.get(i)??[]){
        const gap=Math.abs(item.y-row[0].y);
        if(gap<distance){best=row;distance=gap;}
      }
    }
    if(best)best.push(item);
    else{
      const row=[item];
      rows.push(row);
      const group=buckets.get(bin)??[];
      group.push(row);buckets.set(bin,group);
    }
  }
  return rows.sort((a,b)=>a[0].y-b[0].y).map(row=>{
    let line='';
    row.forEach(({x,s},j)=>{
      const prev=row[j-1];
      line+=(prev&&x-prev.x-prev.w>Math.max(.35,prev.h*.09)?' ':'')+s;
    });
    return {page,line:line.slice(0,580),y:Math.max(0,row[0].y/height)};
  });
}
