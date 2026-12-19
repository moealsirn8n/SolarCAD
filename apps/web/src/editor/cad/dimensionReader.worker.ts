import {digitTemplates,imageLabels} from './dimensionDigits';
import {cmPerPixel,readDimensions,suggestScale,type Label} from './planDimensions';

type Input={image:ImageBitmap;labels:Label[]};
self.onmessage=({data:{image,labels}}:MessageEvent<Input>)=>{
  const {width,height}=image;
  // Bound transient RGBA storage even for full-size architectural sheets.
  const stripe=new OffscreenCanvas(width,Math.min(height,256));
  const ctx=stripe.getContext('2d',{willReadFrequently:true})!;
  const pixels=new Uint8Array(width*height),tones=new Uint32Array(256);
  for(let y=0;y<height;y+=stripe.height){
    const rows=Math.min(height-y,stripe.height);
    ctx.drawImage(image,0,y,width,rows,0,0,width,rows);
    const rgba=ctx.getImageData(0,0,width,rows).data;
    for(let i=0,j=width*y;i<rgba.length;i+=4,j++){
      const value=Math.floor((rgba[i]*3+rgba[i+1]*6+rgba[i+2])/10);
      pixels[j]=value;tones[value]++;
    }
  }
  image.close();
  const background=tones.indexOf(Math.max(...tones));
  const contrast=(v:number)=>background<120?v-background:background-v;
  const raster={width,height,ink:pixels.map(v=>Number(contrast(v)>=30))};
  let lines=readDimensions(raster,labels);
  if(!suggestScale(lines).length){
    const templates=digitTemplates(new OffscreenCanvas(80,80));
    const glyphs=imageLabels({width,height,ink:pixels.map(v=>Number(contrast(v)>=75))},templates);
    // A single bare glyph is often a grid identifier or a mark on a symbol.
    const candidates=glyphs.filter(label=>label.text.length>1);
    lines=readDimensions(raster,[...labels,...candidates]);
  }
  const [reference]=suggestScale(lines);
  // Avoid listing incidental numbers read from the legend and room tags.
  self.postMessage(reference?lines.filter(line=>Math.abs(cmPerPixel(reference)/cmPerPixel(line)-1)<=.01):lines);
};
