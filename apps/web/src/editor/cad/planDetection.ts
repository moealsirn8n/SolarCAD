import {simplePolygon,type Vertex as Point} from '../../../../api/src/drawings/geometry';
import {symbol,type Annotation,type Category} from './import/recognition';
import {components,contour,type Cell,type Mask} from './planContours';

export type PlanItem={category?:Category;kind:'Parapet'|'Obstacle';points:Point[];height:number;edge?:number};
export type PlanTrace={roof:Point[];items:PlanItem[];alternatives?:PlanTrace[]};
export type Scan={gray:Uint8Array;width:number;height:number;ratio:number;scale:number;refs:Point[];roofMarks?:Point[];notes?:Annotation[];seed?:Point};

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
const bounds=(points:Point[])=>{
  const x=points.map(p=>p.x),y=points.map(p=>p.y);
  return {left:Math.min(...x),right:Math.max(...x),top:Math.min(...y),bottom:Math.max(...y)};
};
function maskFor(gray:Uint8Array,width:number,height:number){
  // Estimate paper tone from the page itself, including dark CAD backgrounds.
  const histogram=new Uint32Array(256);
  for(let i=0;i<gray.length;i+=7)histogram[gray[i]]++;
  const paper=histogram.indexOf(Math.max(...histogram));
  const ink=new Uint8Array(gray.length),data=new Int32Array(gray.length);
  for(let i=0;i<gray.length;i++){
    if((paper<120?gray[i]-paper:paper-gray[i])<31)continue;
    ink[i]=1;
    data[i]=data[i+1]=data[i-1]=data[i-width]=data[i+width]=1;
  }
  return {mask:{data,width,height},ink};
}

function findRoof(mask:Mask,refs:Point[],cm:number,seed?:Point,roofMarks:Point[]=[]){
  const {width,height,data}=mask,ref=bounds(refs);
  const spanX=Math.max(1,ref.right-ref.left),spanY=Math.max(1,ref.bottom-ref.top);
  const candidates:{cell:Cell;score:number}[]=[];
  const index=seed?Math.floor(seed.y)*width+Math.floor(seed.x):-1;
  components(mask,cell=>{
    const {left,right,top,bottom,area}=cell,w=right-left,h=bottom-top;
    if(Math.min(w,h)<12||Math.min(w,h)*cm<50||Math.max(w,h)*cm>10000)return;
    if(seed&&data[index]!==cell.id)return;
    if(!seed&&(w>width*.96||h>height*.96||area<width*height*.001))return;
    // Suppress page frames and schedules. Calibration lines often straddle the site.
    const dx=((left+right)-(ref.left+ref.right))/2/Math.max(spanX,width*.2);
    const dy=((top+bottom)-(ref.top+ref.bottom))/2/Math.max(spanY,height*.2);
    const density=area/((w+1)*(h+1));
    const oversize=Math.max(1,w/(spanX*1.25),h/(spanY*1.25));
    const frame=w>width*.68&&h>height*.68&&refs.every(p=>p.x>left&&p.x<right&&p.y>top&&p.y<bottom);
    const score=area*density*Math.min(1,3*w/h,3*h/w)/((1+dx*dx+dy*dy)*oversize**4*(frame?10:1));
    if(seed||density>.2)candidates.push({cell,score});
  });
  if(!seed){
    // A closed plot can be a much larger area of empty paper than the building.
    // Favour a substantial inner footprint when the enclosing frame matches
    // both calibration spans. Do not promote tiny equipment boxes or schedules.
    for(const candidate of candidates){
      const {left,right,top,bottom}=candidate.cell,w=right-left,h=bottom-top;
      const marked=roofMarks.some(p=>p.x>left&&p.x<right&&p.y>top&&p.y<bottom);
      if(marked)candidate.score*=5;
      const dx=Math.max(Math.abs(ref.left-left),Math.abs(ref.right-right));
      const dy=Math.max(Math.abs(ref.top-top),Math.abs(ref.bottom-bottom));
      if(dx>w*.12||dy>h*.12)continue;
      const inside=candidates.some(({cell:c})=>{
        const cw=c.right-c.left,ch=c.bottom-c.top;
        if(marked&&!roofMarks.some(p=>p.x>c.left&&p.x<c.right&&p.y>c.top&&p.y<c.bottom))return false;
        return c.left>left+w*.025&&c.right<right-w*.025&&c.top>top+h*.025&&c.bottom<bottom-h*.025&&
          cw>w*.24&&ch>h*.24&&cw*ch>w*h*.095&&c.area>cw*ch*.45;
      });
      if(inside)candidate.score*=.065;
    }
  }
  const roofs:{cell:Cell;roof:Point[]}[]=[];
  for(const {cell} of candidates.sort((a,b)=>b.score-a.score).slice(0,8)){
    const roof=contour(mask,cell,Math.max(1.5,Math.min(4,Math.max(cell.right-cell.left,cell.bottom-cell.top)*.004)));
    if(roof&&(!roofs.length||cell.area>=roofs[0].cell.area*.07||
      roofMarks.some(p=>p.x>cell.left&&p.x<cell.right&&p.y>cell.top&&p.y<cell.bottom)))roofs.push({cell,roof});
  }
  return roofs;
}

// Region labelling needs a one-pixel buffer to close small gaps. Fit straight
// edges back to the centre of the original ink, avoiding a systematic size bias.
function centreStrokes(points:Point[],ink:Uint8Array,width:number,inside=false){
  const fit=points.map(p=>({...p}));
  for(let i=0;i<points.length;i++){
    const j=(i+1)%points.length,a=points[i],b=points[j];
    if(a.x!==b.x&&a.y!==b.y)continue;
    const axis=a.x===b.x?'x':'y';
    const dir=(inside?-1:1)*Math.sign(axis==='x'?b.y-a.y:a.x-b.x);
    const centres:number[]=[];
    for(let n=0;n<25;n++){
      const t=(n+1)/26;
      const cross=Math.floor(axis==='x'?a.y+(b.y-a.y)*t:a.x+(b.x-a.x)*t);
      let first=-1,last=-1;
      for(let k=0;k<7;k++){
        const r=Math.floor(a[axis]+dir*(k+.5));
        if(ink[axis==='x'?cross*width+r:r*width+cross]){
          if(first<0)first=k;
          last=k;
        }else if(first>=0)break;
      }
      if(first>=0&&first<=3&&last-first<=3)centres.push((first+last+1)/2);
    }
    if(centres.length>12){
      centres.sort((x,y)=>x-y);
      fit[i][axis]=fit[j][axis]=a[axis]+dir*centres[Math.floor(centres.length/2)];
    }
  }
  return simplePolygon(fit)?fit:points;
}

// Invert only the occupied roof component. Entire enclosed islands (including
// cross-hatching or furniture symbols) then produce one outer outline each.
function islands(mask:Mask,cell:Cell,cm:number,ink:Uint8Array,notes:Annotation[]){
  const left=cell.left-1,top=cell.top-1,width=cell.right-left+2,height=cell.bottom-top+2;
  const data=new Int32Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)
    data[y*width+x]=Number(mask.data[(y+top)*mask.width+x+left]===cell.id);
  const results:PlanItem[]=[];
  components({width,height,data},part=>{
    if(results.length>=60)return;
    const w=part.right-part.left+1,h=part.bottom-part.top+1;
    const short=Math.min(w,h),long=Math.max(w,h);
    if(short<3||long<8||long*cm<40||part.area/(w*h)<.35||part.area>cell.area*.65)return;
    // Suppress text by requiring actual strokes along the bounding edges of
    // small marks. A long thin enclosed strip is a possible internal wall.
    const wall=long>=short*5&&long*cm>=100&&short*cm<=80;
    if(!wall&&short*cm<35)return;
    const x=part.left+left,y=part.top+top;
    const stroke=(i:number,j:number)=>ink[(y+j)*mask.width+x+i];
    let border=0,dark=0;
    for(let i=1;i<w-1;i++){
      if(stroke(i,1)||stroke(i,2))border++;
      if(stroke(i,h-2)||stroke(i,h-3))border++;
    }
    for(let j=1;j<h-1;j++){
      if(stroke(1,j)||stroke(2,j))border++;
      if(stroke(w-2,j)||stroke(w-3,j))border++;
    }
    for(let j=2;j<h-2;j++)for(let i=2;i<w-2;i++)dark+=stroke(i,j);
    const rectangular=border/(2*(w+h)-8)>.72;
    if(!rectangular&&part.area<cell.area*.005)return;
    if(rectangular&&!wall&&long/short>2.3&&short*cm<100&&dark>0&&dark<.48*w*h)return;
    const path=contour({width,height,data},part,Math.max(1.4,Math.min(3,short*.06)));
    if(!path||wall&&(path.length>6||part.area<.95*w*h))return;
    const points=path.map(p=>({x:p.x+left,y:p.y+top}));
    const hint=wall?'Wall':symbol(points,ink,mask.width,notes);
    results.push({kind:hint==='Wall'?'Parapet':'Obstacle',category:hint==='Wall'?undefined:hint,
      points:centreStrokes(points,ink,mask.width,true),height:100});
  });
  return results;
}

// A rectangular interruption in the free area may be a hatched block on the
// roof. Only bridge a recess if it contains repeated ink away from its edges.
function separateHatches(roof:Point[],ink:Uint8Array,width:number,cm:number){
  const items:PlanItem[]=[];
  for(let i=0;i<roof.length&&roof.length>=8;i++){
    const n=roof.length,pts=Array.from({length:6},(_,k)=>roof[(i+n+k-1)%n]);
    const [prev,a,b,c,d,next]=pts;
    if(cross(prev,a,b)<=0||cross(a,b,c)>=0||cross(b,c,d)>=0||cross(c,d,next)<=0)continue;
    const {left,right,top,bottom}=bounds([a,b,c,d]),w=right-left,h=bottom-top;
    const horizontal=Math.abs(c.x-b.x)>Math.abs(c.y-b.y);
    if(Math.min(w,h)<Math.max(12,50/cm)||Math.abs(distance(a,b)-distance(c,d))>Math.max(4,distance(b,c)*.12))continue;
    if(Math.abs(distance(b,c)-(horizontal?w:h))>3||Math.abs(horizontal?b.y-c.y:b.x-c.x)>3)continue;
    let dark=0,total=0;
    for(let y=Math.ceil(top)+4;y<bottom-4;y+=2)for(let x=Math.ceil(left)+4;x<right-4;x+=2){
      total++;dark+=ink[y*width+x];
    }
    if(dark<total*.065)continue;
    const path=Array.from({length:n-4},(_,k)=>roof[(i+4+k)%n]);
    // Keep the step on a wall when the return edges lie at different levels.
    let start=a;
    if(Math.abs(horizontal?a.y-d.y:a.x-d.x)>2){
      start=horizontal?{x:a.x,y:d.y}:{x:d.x,y:a.y};
      path.push(a,start);
    }
    if(!simplePolygon(path)||!simplePolygon([start,b,c,d]))continue;
    items.push({kind:'Obstacle',height:100,points:[start,b,c,d]});
    roof=path;i=-1;
  }
  return {roof,items};
}

// Scan outward normal to each edge. Look for a parallel second stroke or
// consistently thick solid line, never assume that every roof edge has a wall.
function wallDepth(a:Point,b:Point,cm:number,ink:Uint8Array,w:number,h:number){
  const len=distance(a,b),nx=(b.y-a.y)/len,ny=(a.x-b.x)/len;
  if(len<10||len*cm<45)return;
  const limit=Math.min(100,Math.ceil(60/cm)+4);
  const counts=new Uint8Array(limit+1);
  for(let i=0;i<35;i++){
    const t=.08+.84*i/34;
    const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
    let start=-1,end=-1;
    for(let k=0;k<=limit;k++){
      const u=Math.floor(x+k*nx),v=Math.floor(y+k*ny);
      if(u<0||u>=w||v<0||v>=h)break;
      if(ink[v*w+u]){
        if(start<0)start=k;
        else if(end>0){counts[k-start]++;break;}
      }else if(start>=0&&end<0){
        end=k;
        if(end-start>=3&&(end-start)*cm>=6){counts[end-start]++;break;}
      }
    }
  }
  let best=0,depth=0;
  for(let k=2;k<=limit;k++){
    const score=(counts[k-1]??0)+counts[k]*2+(counts[k+1]??0);
    if(score>best){best=score;depth=k;}
  }
  if(best<28||depth*cm>60)return;
  return depth;
}

export function wallStrip(a:Point,b:Point,depth:number){
  const len=distance(a,b)||1,x=(b.y-a.y)*depth/len,y=(a.x-b.x)*depth/len;
  return [a,b,{x:b.x+x,y:b.y+y},{x:a.x+x,y:a.y+y}];
}

export function detectPlan({gray,width,height,ratio,scale,refs,seed,roofMarks,notes=[]}:Scan):PlanTrace|undefined{
  const down=(p:Point)=>({x:p.x*ratio,y:p.y*ratio});
  const up=(p:Point)=>({x:p.x/ratio,y:p.y/ratio});
  const cm=scale/ratio;
  const {mask,ink}=maskFor(gray,width,height);
  const marks=notes.map(n=>({...n,...down(n)}));
  const results=findRoof(mask,refs.map(down),cm,seed&&down(seed),roofMarks?.map(down));
  const traces=results.map(result=>{
    const {roof,items}=separateHatches(centreStrokes(result.roof,ink,width),ink,width,cm);
    items.push(...islands(mask,result.cell,cm,ink,marks));
    roof.forEach((a,edge)=>{
      const b=roof[(edge+1)%roof.length];
      const depth=wallDepth(a,b,cm,ink,width,height);
      if(depth)items.push({kind:'Parapet',edge,height:100,points:wallStrip(a,b,depth)});
    });
    return {roof:roof.map(up),items:items.map(item=>({...item,points:item.points.map(up)}))};
  });
  if(traces.length)return {...traces[0],alternatives:traces.slice(1)};
}
