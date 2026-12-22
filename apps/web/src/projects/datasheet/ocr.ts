import {createWorker,PSM} from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import english from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import {scanPage,type Sheet} from './pdf';
import type {Line} from './extract';

// Detect both sets of table rules before erasing any intersections.
function clearRules(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext('2d')!,{width:w,height:h}=canvas;
  const image=ctx.getImageData(0,0,w,h),ink=new Uint8Array(w*h);
  // A grey photographed label can be darker than the grid threshold.
  // Estimate its paper colour before looking for continuous lines.
  const histogram=new Uint32Array(256);
  for(let i=0;i<ink.length;i+=16)histogram[image.data[i*4]]++;
  let paper=0,count=0;
  while(paper<255&&(count+=histogram[paper])<ink.length*.8/16)paper++;
  if(paper>30&&paper<238){
    for(let i=0;i<image.data.length;i+=4){
      const level=255+(image.data[i]-paper)*2;
      image.data[i]=image.data[i+1]=image.data[i+2]=level;
    }
    ctx.putImageData(image,0,0);
    return true;
  }
  for(let i=0;i<ink.length;i++)ink[i]=Number(image.data[4*i]<208);
  function erase(rows:number,columns:number,stride:number,step:number,min:number){
    for(let j=0;j<rows;j++){
      let run=0;
      for(let i=0;i<=columns;i++){
        const pos=i*step+j*stride;
        if(i<columns&&ink[pos]){run++;continue;}
        if(run>min)for(let z=Math.max(-2,-j);z<=Math.min(2,rows-1-j);z++){
          const end=pos+z*stride;
          if(step===1)image.data.fill(255,4*(end-run),4*end);
          else for(let k=end-run*step;k<end;k+=step)image.data.fill(255,k*4,k*4+4);
        }
        run=0;
      }
    }
  }
  erase(h,w,w,1,w*.14);
  erase(w,h,1,w,Math.max(32,h*.017));
  ctx.putImageData(image,0,0);
}

export async function recognize(sheet:Sheet,missing:number[],signal:AbortSignal,status:(s:string)=>void){
  status('Preparing local text recognition…');
  const worker=await createWorker('eng',1,{workerPath,corePath,workerBlobURL:false,cacheMethod:'none',
    langPath:new URL('.',new URL(english,location.href)).href});
  const stop=()=>void worker.terminate();
  signal.addEventListener('abort',stop,{once:true});
  try{
    signal.throwIfAborted();
    const lines:Line[]=[];
    for(const page of missing){
      status('Reading scanned page '+page+' of '+sheet.pages+' locally…');
      const {canvas,top,span}=await scanPage(sheet.doc,page);
      signal.throwIfAborted();
      const photo=clearRules(canvas);
      await worker.setParameters({tessedit_pageseg_mode:photo?PSM.AUTO:PSM.SINGLE_BLOCK,preserve_interword_spaces:'1',tessedit_char_whitelist:''});
      const {data}=await worker.recognize(canvas,{},{blocks:true});
      let retries=0;
      for(const block of data.blocks??[])for(const p of block.paragraphs)for(const line of p.lines){
        const words=line.words.slice(0,100).map(w=>({text:w.text,x:(w.bbox.x0+w.bbox.x1)/(2*canvas.width)}));
        let text=line.text.trim().replace(/\s+/g,' ');
        // A slash in a small dual-input cell can swallow a digit. Re-read
        // just that cell at two aspect ratios and require agreement.
        if(/input current/i.test(text))for(const [i,word] of words.entries()){
          if(!/^[\dBOSIlM.]+A\/[\dBOSIlM.]+A$/i.test(word.text)||/^[\d.]+A\/[\d.]+A$/i.test(word.text)||retries++>=4)continue;
          const b=line.words[i].bbox,x=Math.max(0,b.x0-8),y=Math.max(0,b.y0-7);
          const w=Math.min(b.x1-b.x0+16,canvas.width-b.x0),h=b.y1-b.y0+14;
          await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE,tessedit_char_whitelist:'0123456789AW*x+/.'});
          async function retry(scale:number){
            signal.throwIfAborted();
            const cell=document.createElement('canvas');
            cell.width=w*scale+50;cell.height=h+40;
            const ctx=cell.getContext('2d')!;
            ctx.fillStyle='white';ctx.fillRect(0,0,cell.width,cell.height);
            ctx.drawImage(canvas,x,y,w,h,25,20,w*scale,h);
            return (await worker.recognize(cell)).data.text.trim();
          }
          const votes=new Set<string>();
          for(const ratio of [.8,1.25,2,1,.95]){
            const a=await retry(ratio);
            if(!/^\d+(?:\.\d+)?A\/\d+(?:\.\d+)?A$/.test(a))continue;
            if(votes.has(a)){text=text.replace(word.text,a);word.text=a;break;}
            votes.add(a);
          }
        }
        lines.push({line:text.slice(0,580),words,y:top+span*line.bbox.y1/canvas.height,page,ocr:true});
      }
      canvas.width=0;
      (await sheet.doc.getPage(page)).cleanup();
    }
    return lines;
  }finally{
    signal.removeEventListener('abort',stop);
    stop();
  }
}
