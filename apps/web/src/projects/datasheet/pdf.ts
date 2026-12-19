import {getDocument,GlobalWorkerOptions,OPS,Util,type PDFDocumentProxy} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';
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
export async function render(doc:PDFDocumentProxy,n:number){
  const p=await doc.getPage(n),base=p.getViewport({scale:1});
  const viewport=p.getViewport({scale:Math.min(3,1700/Math.max(base.height,base.width))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await p.render({canvas,viewport}).promise;
  return canvas;
}
// PDF images are painted in a unit square transformed by the current graphics matrix.
function images(fn:number[],args:unknown[][],initial:number[],w:number,h:number){
  let matrix=initial;
  const stack:number[][]=[],boxes:Box[]=[];
  fn.forEach((op,i)=>{
    if(op===OPS.save||op===OPS.paintFormXObjectBegin)stack.push(matrix);
    if(op===OPS.restore||op===OPS.paintFormXObjectEnd)matrix=stack.pop()??initial;
    if(op===OPS.transform)matrix=Util.transform(matrix,args[i] as number[]);
    if(op===OPS.paintFormXObjectBegin&&Array.isArray(args[i][0]))matrix=Util.transform(matrix,args[i][0]);
    if(op!==OPS.paintImageXObject&&op!==OPS.paintInlineImageXObject)return;
    const [a,b,c,d,e,f]=matrix;
    const x=Math.max(0,e+Math.min(0,a)+Math.min(0,c)),y=Math.max(0,f+Math.min(0,b)+Math.min(0,d));
    const width=Math.min(w-x,Math.abs(a)+Math.abs(c)),height=Math.min(h-y,Math.abs(b)+Math.abs(d));
    if(width>w*.07&&height>h*.075&&width*height<w*h*.72&&width/height>.15&&width/height<3.5)
      boxes.push({x,y,width,height});
  });
  return boxes.sort((a,b)=>b.width*b.height-a.width*a.height).slice(0,4);
}
export async function read(data:Uint8Array,signal:AbortSignal,progress:(page:number,total:number)=>void){
  const task=getDocument({data,isEvalSupported:false,maxImageSize:24000000});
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
      const [, , , ,x,y]=Util.transform(view.transform,t.transform);
      return [{x,y,s:t.str.trim(),h:t.height,w:t.width}];
    }).sort((a,b)=>a.y-b.y);
    for(let i=0;i<items.length;){
      const first=items[i++],row=[first];
      while(i<items.length&&items[i].y-first.y<Math.max(1.2,Math.min(4,first.h*.36)))row.push(items[i++]);
      row.sort((a,b)=>a.x-b.x);
      let line='';
      row.forEach(({x,s},j)=>{
        const prev=row[j-1];
        line+=(prev&&x-prev.x-prev.w>Math.max(.35,prev.h*.09)?' ':'')+s;
      });
      lines.push({page:n,line:line.slice(0,580),y:Math.max(0,first.y/view.height)});
      if(lines.length>20000)throw Error('This PDF has too many lines. Upload the specification pages separately.');
    }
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
