import {parseDistance,type Label,type Raster} from './planDimensions';

type Box={x:number;y:number;w:number;h:number};
type Glyph=Box&{pixels:Float32Array;char:string};
type SymbolBox=Box&{char:string;error:number};
const cols=12,rows=18;

// Normalize one connected glyph without depending on installed OCR services.
// Area sampling makes small aliased numerals comparable with larger fonts.
function sample(w:number,h:number,dark:(x:number,y:number)=>number){
  const output=new Float32Array(cols*rows);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    let on=0;
    for(let y=0;y<3;y++)for(let x=0;x<3;x++)
      on+=dark(Math.floor((i+(x+.5)/3)*w/cols),Math.floor((j+(y+.5)/3)*h/rows));
    output[j*cols+i]=on/9;
  }
  return output;
}

export function digitTemplates(canvas:HTMLCanvasElement|OffscreenCanvas){
  canvas.width=canvas.height=80;
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  const result:Glyph[]=[];
  for(const face of ['Arial, sans-serif','sans-serif','monospace','serif']){
    for(const style of ['18px','36px','bold 30px']){
      ctx.font=style+' '+face;
      for(const char of '0123456789mc'){
        ctx.clearRect(0,0,80,80);
        ctx.fillText(char,8,58);
        const alpha=ctx.getImageData(0,0,80,80).data;
        const dark=(x:number,y:number)=>Number(alpha[(y*80+x)*4+3]>100);
        let left=80,top=80,right=0,bottom=0;
        for(let y=0;y<80;y++)for(let x=0;x<80;x++)if(dark(x,y)){
          left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        const w=right-left+1,h=bottom-top+1;
        if(w>0&&h>0)result.push({char,x:left,y:top,w,h,pixels:sample(w,h,(x,y)=>dark(x+left,y+top))});
      }
    }
  }
  return result;
}

// Ignore connected rules, hatching, punctuation and oversized page furniture.
function glyphBoxes({ink,width,height}:Raster){
  const seen=new Uint8Array(ink.length);
  const work=new Int32Array(32768),boxes:Box[]=[];
  for(let start=0;start<ink.length;start++){
    if(!ink[start]||seen[start])continue;
    work[0]=start;seen[start]=1;
    let count=1,left=width,right=0,top=Math.floor(start/width),bottom=0;
    for(let i=0;i<count;i++){
      const p=work[i],x=p%width,y=Math.floor(p/width);
      if(x<left)left=x;
      if(x>right)right=x;
      if(y>bottom)bottom=y;
      for(let v=Math.max(0,y-1);v<=Math.min(height-1,y+1);v++){
        for(let u=Math.max(0,x-1);u<=Math.min(width-1,x+1);u++){
          const k=v*width+u;
          if(ink[k]&&!seen[k]&&count<work.length){seen[k]=1;work[count++]=k;}
        }
      }
    }
    const w=right-left+1,h=bottom-top+1;
    if(Math.max(w,h)>160||Math.max(w,h)<7||Math.min(w,h)<2||count<9||count>w*h*.94||count<w*h*.1)continue;
    boxes.push({x:left,y:top,w,h});
    if(boxes.length>14000)break;
  }
  return boxes;
}

function recognize(b:Box,ink:(x:number,y:number)=>number,templates:Glyph[]):SymbolBox|undefined{
  const pixels=sample(b.w,b.h,(x,y)=>ink(x+b.x,y+b.y));
  let char='',error=.185;
  for(const t of templates){
    const ratio=b.w*t.h/(b.h*t.w);
    if(ratio<.47||ratio>1.65)continue;
    let cost=Math.abs(1-ratio)*.08*pixels.length;
    for(let i=0;i<pixels.length&&cost<error*pixels.length;i++){
      const diff=pixels[i]-t.pixels[i];cost+=diff*diff;
    }
    if(cost<error*pixels.length){error=cost/pixels.length;char=t.char;}
  }
  return char?{...b,char,error}:undefined;
}

// Read horizontal text and both directions of vertical dimensions. Work in
// local reading coordinates so decimals, baselines and units use one rule.
export function imageLabels(page:Raster,templates:Glyph[]){
  const boxes=glyphBoxes(page),labels:Label[]=[];
  const {width,ink}=page;
  for(const direction of [0,-1,1]){
    const toPaper=(x:number,y:number)=>direction?{x:-direction*y,y:direction*x}:{x,y};
    const dark=(x:number,y:number)=>direction?
      ink[(direction===1?x:-x-1)*width+(direction===1?-y-1:y)]:ink[y*width+x];
    const symbols:SymbolBox[]=[];
    for(const {x,y,w,h} of boxes){
      const b=direction===0?{x,y,w,h}:{x:direction===1?y:-y-h,y:direction===1?-x-w:x,w:h,h:w};
      if(b.h<7||b.w>b.h*1.8)continue;
      const glyph=recognize(b,dark,templates);
      if(glyph)symbols.push(glyph);
    }
    symbols.sort((a,b)=>a.x-b.x);
    const used=new Set<SymbolBox>();
    for(let i=0;i<symbols.length;i++){
      const first=symbols[i];
      if(used.has(first)||!/\d/.test(first.char))continue;
      const {x,y,h}=first;
      let right=x+first.w,text=first.char,error=first.error,count=1;
      for(let k=i+1;k<symbols.length&&count<11;k++){
        const other=symbols[k],gap=other.x-right;
        if(gap>h*.92)break;
        const suffix=other.char==='m'||other.char==='c';
        if(gap<0||used.has(other)||Math.abs(other.y+other.h-y-h)>h*.23||
          Math.abs(other.h-h)>h*(suffix?.48:.28))continue;
        // A separator must be a small mark in the baseline gap, not a stroke
        // spanning the word (dimension lines are frequently just below it).
        let dots=0,above=0;
        for(let u=right;u<other.x;u++)for(let v=y;v<y+h;v++){
          if(dark(u,v)){if(v>=y+.7*h)dots++;else above++;}
        }
        if(!suffix&&gap>=h*.16&&dots>=Math.max(1,h*h*.006)&&above<=dots*.5)text+='.';
        text+=other.char;count++;right=other.x+other.w;error+=other.error;used.add(other);
      }
      if(!parseDistance(text)||error/count>.145||right-x<.25*h)continue;
      labels.push({text,source:'Image',center:toPaper((x+right)/2,y+h/2),height:h,width:right-x,
        axis:direction?{x:0,y:direction}:{x:1,y:0}});
    }
  }
  return labels;
}
