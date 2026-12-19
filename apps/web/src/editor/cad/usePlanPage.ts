import {estimate,straighten,type Frame} from './import/straighten';
import {identify,type Annotation} from './import/recognition';
import {useEffect,useMemo,useState} from 'react';
import type {Point} from '../model';
import {pdfLabel,type Label} from './planDimensions';
import {getDocument,GlobalWorkerOptions,Util,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';

GlobalWorkerOptions.workerSrc=worker;

const emptyLabels:Label[]=[];
export function usePlanPage(){
  const [file,choose]=useState<File>();
  const image=!!file&&(/\.(png|jpe?g|webp)$/i.test(file.name)||/^image\/(png|jpeg|webp)$/.test(file.type));
  const [pdf,setPdf]=useState<PDFDocumentProxy>();
  const [page,setPage]=useState(1);
  const [frame,setFrame]=useState<Frame>();
  const [rotation,rotate]=useState(0),[suggested,suggest]=useState(0);
  const view=useMemo(()=>straighten(frame,rotation),[frame,rotation]);
  function show(canvas?:HTMLCanvasElement,labels:Label[]=[],roofMarks:Point[]=[],notes:Annotation[]=[]){
    const angle=canvas?estimate(canvas):0;
    rotate(angle);suggest(angle);setFrame(canvas?{canvas,labels,roofMarks,notes}:undefined);
  }
  const [error,fail]=useState('');
  function select(file?:File){
    setPdf(undefined);setPage(1);show();fail('');choose(file);
  }
  function go(n:number){
    if(n!==page&&Number.isInteger(n)&&n>0&&n<=(pdf?.numPages??0)){
      fail('');show();setPage(n);
    }
  }
  useEffect(()=>{
    if(!file)return;
    let live=true,task:ReturnType<typeof getDocument>|undefined;
    if(file.size>64*1024*1024){fail('Choose a plan up to 64 MB.');return;}
    if(image){
      createImageBitmap(file).then(bitmap=>{
        try{
          if(!live)return;
          const {width,height}=bitmap;
          if(width*height>40000000||Math.max(width,height)>16000){
            fail('Choose an image up to 40 megapixels and 16,000 pixels per side.');return;
          }
          const size=Math.min(1,5600/Math.max(width,height),Math.sqrt(22000000/(width*height)));
          const output=document.createElement('canvas');
          output.width=Math.ceil(width*size);output.height=Math.ceil(height*size);
          const ctx=output.getContext('2d')!;
          ctx.fillStyle='white';ctx.fillRect(0,0,output.width,output.height);
          ctx.drawImage(bitmap,0,0,width*size,height*size);
          show(output);
        }finally{bitmap.close();}
      }).catch(()=>{if(live)fail('Cannot open this image. Choose a PNG, JPEG or WebP drawing.');});
      return ()=>{live=false;};
    }
    file.arrayBuffer().then(data=>{
      if(!live)return;
      task=getDocument({data,isEvalSupported:false,maxImageSize:40000000});
      return task.promise;
    }).then(doc=>{if(doc&&live)setPdf(doc);}).catch(e=>{
      if(live)fail(e.name==='PasswordException'?'Choose a PDF that opens without a password.':'Could not read this PDF. Choose another file.');
    });
    return ()=>{live=false;void task?.destroy();};
  },[file,image]);
  useEffect(()=>{
    if(!pdf)return;
    let live=true,render:RenderTask|undefined;
    pdf.getPage(page).then(async sheet=>{
      if(!live)return;
      const base=sheet.getViewport({scale:1});
      const viewport=sheet.getViewport({scale:Math.min(5600/Math.max(base.width,base.height),Math.sqrt(22000000/(base.width*base.height)))});
      const output=document.createElement('canvas');
      output.width=Math.ceil(viewport.width);output.height=Math.ceil(viewport.height);
      render=sheet.render({canvas:output,viewport});
      const marks:Point[]=[],notes:Annotation[]=[];
      const text=sheet.getTextContent().then(content=>{
        const labels:Label[]=[];
        for(const item of content.items){
          if(!('str' in item))continue;
          const matrix=Util.transform(viewport.transform,item.transform);
          if(marks.length<60&&/^(?:main |flat |upper |lower |terrace |combo )?roof(?: level| terrace| deck| area| system)?$/i.test(item.str.trim())){
            const h=Math.hypot(matrix[0],matrix[1]);
            if(h)marks.push({x:matrix[4]+matrix[0]/h*item.width*viewport.scale/2,y:matrix[5]+matrix[1]/h*item.width*viewport.scale/2});
          }
          const name=identify(item.str);
          if(name&&notes.length<300)notes.push({name,x:matrix[4]+item.width*viewport.scale/2,y:matrix[5]});
          const label=pdfLabel(item.str,matrix,item.width*viewport.scale);
          if(label)labels.push(label);
        }
        return labels;
      }).catch(()=>[]);
      await render.promise;
      const labels=await text;
      if(live){show(output,labels,marks,notes);sheet.cleanup();}
    }).catch(()=>{if(live)fail('Could not render this page. Try another page or PDF.');});
    return ()=>{live=false;render?.cancel();};
  },[page,pdf]);
  return {file,select,image,rotation,rotate,suggested,labels:view?.labels??emptyLabels,roofMarks:view?.roofMarks,notes:view?.notes,page,pages:pdf?.numPages,go,canvas:view?.canvas,error};
}
