import type {Point} from '../model';

export type Unit='m'|'cm'|'mm';
export type Label={
  text:string;center:Point;axis:Point;width:number;height:number;source:'PDF'|'Image';
};
export type Raster={ink:Uint8Array;width:number;height:number};
export type Dimension={
  value:number;unit:Unit;explicit:boolean;source:Label['source'];label:Label;
  a:Point;b:Point;pixels:number;score:number;
};
export const unitCm={m:100,cm:1,mm:.1};

export function parseDistance(text:string){
  const match=/^(\d{1,6}(?:[.,]\d{1,4})?)\s*(mm|cm|m)?$/i.exec(text.trim());
  if(!match)return;
  const value=Number(match[1].replace(',','.'));
  // Untagged architectural dimensions are ambiguous. Expose the assumed units
  // alongside both original values and let the user change them before applying.
  const unit:Unit=match[2]?match[2].toLowerCase() as Unit:value>=100?'mm':'m';
  if(value<=0||value*unitCm[unit]>100000)return;
  return {value,unit,explicit:!!match[2]};
}

export function pdfLabel(text:string,m:number[],width:number):Label|undefined{
  if(!parseDistance(text)||width<=0)return;
  const [a,b,,,x,y]=m,h=Math.hypot(a,b);
  if(h<3)return;
  const axis={x:a/h,y:b/h};
  return {text,axis,width,height:h*.75,source:'PDF',
    center:{x:x+axis.x*width/2+b*.36,y:y+axis.y*width/2-a*.36}};
}

type Ray={length:number;offset:number;tick:boolean};
// Look for continuous strokes on both sides of the text. A small transverse
// search follows scan skew while avoiding jumps to neighbouring drawing lines.
function dimensionLine(page:Raster,label:Label){
  const {ink,width,height}=page;
  const {axis,center,height:h}=label;
  if(h<5||h>200||label.width>width*.45)return;
  const at=(u:number,v:number)=>({
    x:center.x+u*axis.x-v*axis.y,y:center.y+u*axis.y+v*axis.x
  });
  function dark(u:number,v:number){
    const x=Math.floor(center.x+u*axis.x-v*axis.y),y=Math.floor(center.y+u*axis.y+v*axis.x);
    return x>=0&&x<width&&y>=0&&y<height&&ink[y*width+x];
  }
  const start=Math.ceil(label.width*.5+h*.48);
  const limit=Math.max(width,height)*1.5;
  function follow(sign:number,offset:number):Ray|undefined{
    let v=offset,end=start-1,last=v;
    for(let k=start;k<limit&&k-end<=Math.max(2,h*.12);k++){
      const u=k*sign;
      if(!dark(u,v)){
        if(dark(u,v+1))v++;
        else if(dark(u,v-1))v--;
        else continue;
      }
      if(Math.abs(v-offset)>2+(k-start)*.055)break;
      end=k;last=v;
    }
    if(end<start+h*.95)return;
    // Locate the extension line or slash within the tail of the stroke.
    // If the line has no ticks its two visible ends are the best estimate.
    const reach=Math.max(3,Math.round(.26*h));
    let sum=0,weight=0;
    const thickness=(k:number)=>{
      let count=0;
      for(let j=-reach;j<=reach;j++)if(dark(k*sign,last+j))count++;
      return count;
    };
    const baseline=Math.min(thickness(end-Math.round(h)),thickness(end-Math.round(h*.8)));
    for(let k=end;k>=end-Math.min(end*.15,h*.65);k--){
      const extra=thickness(k)-baseline;
      if(extra>=2){sum+=k*extra;weight+=extra;}
    }
    return {length:weight?sum/weight:end+.5,offset:last,tick:weight>0};
  }
  let best:{a:Point;b:Point;pixels:number;score:number}|undefined;
  const band=Math.ceil(h*2.2);
  for(let v=-band;v<=band;v++){
    if(!dark(-start,v)||dark(-start,v-1))continue;
    const left=follow(-1,v);
    if(!left)continue;
    const tolerance=Math.ceil(1+start*.085);
    for(let offset=v-tolerance;offset<=v+tolerance;offset++){
      if(!dark(start,offset)||dark(start,offset-1))continue;
      const right=follow(1,offset);
      if(!right)continue;
      const span=left.length+right.length;
      const offCentre=Math.abs(left.length-right.length)/span;
      if(offCentre>.26||span<5*h)continue;
      const drift=Math.abs((left.offset-v)/left.length+(right.offset-offset)/right.length);
      if(drift>.08)continue;
      const a=at(-left.length,left.offset),b=at(right.length,right.offset);
      const pixels=Math.hypot(a.x-b.x,a.y-b.y);
      const score=Math.sqrt(pixels)*(1-offCentre*2)*(1-.12*Math.abs(v)/h)*
        (1+.12*(Number(left.tick)+Number(right.tick)));
      if(!best||score>best.score)best={a,b,pixels,score};
    }
  }
  return best;
}

export function readDimensions(page:Raster,labels:Label[]){
  const lines:Dimension[]=[];
  for(const label of labels.slice(0,500)){
    const parsed=parseDistance(label.text);
    if(!parsed)continue;
    const line=dimensionLine(page,label);
    if(line)lines.push({...line,...parsed,source:label.source,label});
  }
  // One line can be read in both directions or have unrelated text nearby.
  const unique:Dimension[]=[];
  const near=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)<10;
  for(const line of lines.sort((a,b)=>b.score-a.score)){
    if(!unique.some(v=>(near(v.a,line.a)&&near(v.b,line.b))||(near(v.a,line.b)&&near(v.b,line.a))))unique.push(line);
    if(unique.length===60)break;
  }
  return unique;
}

export const cmPerPixel=(v:Dimension)=>v.value*unitCm[v.unit]/v.pixels;
function cross(a:Dimension,b:Dimension){
  return Math.abs((a.a.x-a.b.x)*(b.a.y-b.b.y)-(a.a.y-a.b.y)*(b.a.x-b.b.x))/(a.pixels*b.pixels);
}
// Rank pairs by independent directions, line quality, and supporting dimensions.
// Never average incompatible scales or stretch one axis to fit the other.
export function suggestScale(lines:Dimension[]){
  let score=0,pair:Dimension[]=[];
  for(const a of lines)for(const b of lines){
    const independent=cross(a,b);
    if(independent<.45)continue;
    const s=cmPerPixel(a);
    if(Math.abs(s/cmPerPixel(b)-1)>.01||Math.abs(cmPerPixel(b)/s-1)>.01)continue;
    const support=lines.filter(v=>Math.abs(s/cmPerPixel(v)-1)<=.01).length;
    const rank=independent*a.score*b.score*(1+Math.min(5,support)*.35);
    if(rank>score){score=rank;pair=[a,b];}
  }
  return pair.sort((a,b)=>Math.abs(a.a.y-a.b.y)/a.pixels-Math.abs(b.a.y-b.b.y)/b.pixels);
}
