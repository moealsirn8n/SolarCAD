import {getDocument,GlobalWorkerOptions,OPS,Util,type PDFDocumentProxy} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';
import {textRows} from './rows';
import type {Line} from './extract';

GlobalWorkerOptions.workerSrc=worker;
export type Picture={page:number;url:string};
export type Box={x:number;y:number;width:number;height:number};
export type Sheet={lines:Line[];pictures:Picture[];pages:number;doc:PDFDocumentProxy};
export function crop(canvas:HTMLCanvasElement,box:Box){
  const out=document.createElement('canvas');
  const factor=Math.min(1,512/Math.max(box.width,box.height));
  out.width=Math.max(1,Math.round(box.width*factor));out.height=Math.max(1,Math.round(box.height*factor));
  out.getContext('2d')!.drawImage(canvas,box.x,box.y,box.width,box.height,0,0,out.width,out.height);
  return out.toDataURL('image/jpeg',.91);
}
export async function render(doc:PDFDocumentProxy,n:number,ocr=false){
  const p=await doc.getPage(n),base=p.getViewport({scale:1});
  const viewport=p.getViewport({scale:Math.min(ocr?6:3,(ocr?3200:1700)/Math.max(base.height,base.width))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await p.render({canvas,viewport}).promise;
  return canvas;
}
// PDF images are painted in a unit square transformed by the current graphics matrix.
function images(fn:number[],args:unknown[][],initial:number[],w:number,h:number,scan=false){
  let matrix=initial;
  const stack:number[][]=[],boxes:(Box&{id?:string})[]=[];
  fn.forEach((op,i)=>{
    if(op===OPS.save||op===OPS.paintFormXObjectBegin)stack.push(matrix);
    if(op===OPS.restore||op===OPS.paintFormXObjectEnd)matrix=stack.pop()??initial;
    if(op===OPS.transform)matrix=Util.transform(matrix,args[i] as number[]);
    if(op===OPS.paintFormXObjectBegin&&Array.isArray(args[i][0]))matrix=Util.transform(matrix,args[i][0]);
    if(op!==OPS.paintImageXObject&&op!==OPS.paintInlineImageXObject)return;
    const [a,b,c,d,e,f]=matrix;
    const x=Math.max(0,e+Math.min(0,a)+Math.min(0,c)),y=Math.max(0,f+Math.min(0,b)+Math.min(0,d));
    const width=Math.min(w-x,Math.abs(a)+Math.abs(c)),height=Math.min(h-y,Math.abs(b)+Math.abs(d));
    if(scan&&a>0&&d<0&&!b&&!c&&e>=-1&&f<=h+1&&e+a<=w+1&&f+d>=-1&&width*height>w*h*.5&&typeof args[i][0]==='string')
      boxes.push({x,y,width,height,id:args[i][0]});
    if(!scan&&width>w*.07&&height>h*.075&&width*height<w*h*.72&&width/height>.15&&width/height<3.5)
      boxes.push({x,y,width,height});
  });
  return boxes.sort((a,b)=>b.width*b.height-a.width*a.height).slice(0,4);
}

// Many photo PDFs disable interpolation. Enlarging those pages directly
// turns small letters into blocks. Resample the original bitmap instead.
export async function scanPage(doc:PDFDocumentProxy,n:number){
  const page=await doc.getPage(n),view=page.getViewport({scale:1});
  const ops=await page.getOperatorList();
  const boxes=images(ops.fnArray,ops.argsArray,view.transform,view.width,view.height,true);
  const id=boxes.length===1&&boxes[0].id;
  const bitmap=id&&id.startsWith('img_')?await new Promise<ImageBitmap|undefined>(resolve=>{
    page.objs.get(id,(image:{bitmap?:ImageBitmap}|null)=>resolve(image?.bitmap));
  }):undefined;
  if(!bitmap?.width||!bitmap.height)return {canvas:await render(doc,n,true),top:0,span:1};
  const canvas=document.createElement('canvas');
  const scale=Math.min(4,3800/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.round(bitmap.width*scale);
  canvas.height=Math.round(bitmap.height*scale);
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return {canvas,top:boxes[0].y/view.height,span:boxes[0].height/view.height};
}
export async function read(data:Uint8Array,signal:AbortSignal,progress:(page:number,total:number)=>void){
  // Request a stable bitmap rather than a hardware VideoFrame for JPEGs.
  // The OCR resampler needs the source pixel dimensions even on localhost.
  const task=getDocument({data,isEvalSupported:false,isImageDecoderSupported:false,maxImageSize:24000000});
  signal.addEventListener('abort',()=>void task.destroy(),{once:true});
  const doc=await task.promise;
  const pages=Math.min(40,doc.numPages);
  const lines:Line[]=[],pictures:Picture[]=[];
  for(let n=1;n<=pages;n++){
    signal.throwIfAborted();progress(n,pages);
    const p=await doc.getPage(n),view=p.getViewport({scale:1});
    const text=await p.getTextContent();
    const items=text.items.flatMap(t=>{
      if(!('str' in t)||!t.str.trim())return [];
      const [a,b, , ,x,y]=Util.transform(view.transform,t.transform);
      if(Math.abs(b)>Math.abs(a))return [];
      return [{x,y,s:t.str.trim(),h:t.height,w:t.width}];
    });
    lines.push(...textRows(items,n,view.height));
    if(lines.length>20000)throw Error('This PDF has too many lines. Upload the specification pages separately.');
    // A scan's main bitmap belongs to the page. Decoding then cleaning up
    // its operator list here can close the bitmap before OCR reads it.
    if(!items.length)continue;
    if(pictures.length<10){
      const ops=await p.getOperatorList();
      const boxes=images(ops.fnArray,ops.argsArray,view.transform,view.width,view.height);
      if(boxes.length){
        const canvas=await render(doc,n);
        for(const b of boxes){
          const sx=canvas.width/view.width,sy=canvas.height/view.height;
          const url=crop(canvas,{x:b.x*sx,y:b.y*sy,width:b.width*sx,height:b.height*sy});
          if(!pictures.some(p=>p.url===url))pictures.push({page:n,url});
        }
        canvas.width=0;
      }
    }
    p.cleanup();
  }
  return {doc,lines,pictures,pages};
}
