import {useEffect,useState} from 'react';
import {TraceHandles} from './TraceHandles';
import {imageDirection,type XY} from './orientation';

type View={url:string;width:number;height:number;pages:number};
async function openImage(file:File,page:number,signal:AbortSignal):Promise<View>{
  if(file.size>40*1024*1024)throw Error('Choose a reference up to 40 MB.');
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
    const {getDocument}=await import('pdfjs-dist');
    const {render}=await import('./datasheet/pdf');
    signal.throwIfAborted();
    const task=getDocument({data:await file.arrayBuffer(),isEvalSupported:false,maxImageSize:24000000});
    const stop=()=>void task.destroy();
    signal.addEventListener('abort',stop,{once:true});
    try{
      const doc=await task.promise;
      const canvas=await render(doc,page,true);
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Cannot display PDF page.'))));
      return {url:URL.createObjectURL(blob),width:canvas.width,height:canvas.height,pages:doc.numPages};
    }finally{signal.removeEventListener('abort',stop);await task.destroy();}
  }
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Choose a PNG, JPEG, WebP or PDF.');
  const image=await createImageBitmap(file);
  const {width,height}=image;image.close();
  if(width*height>50000000)throw Error('Use a smaller screenshot or crop the plan first.');
  return {url:URL.createObjectURL(file),width,height,pages:1};
}

export function TraceImage({measure,facing}:{measure:(angle?:number)=>void;facing?:number}){
  const [file,choose]=useState<File>(),[view,show]=useState<View>(),[error,fail]=useState('');
  const [page,go]=useState(1),[zoom,scale]=useState(1),[points,set]=useState<XY[]>([]);
  useEffect(()=>{
    function paste(e:ClipboardEvent){
      const image=Array.from(e.clipboardData?.files??[]).find(f=>f.type.startsWith('image/'));
      if(image){e.preventDefault();choose(image);go(1);}
    }
    window.addEventListener('paste',paste);
    return ()=>window.removeEventListener('paste',paste);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    let url='';
    show(undefined);fail('');set([]);scale(1);measure(undefined);
    if(file)openImage(file,page,controller.signal).then(v=>{
      if(controller.signal.aborted)URL.revokeObjectURL(v.url);
      else{url=v.url;show(v);}
    }).catch(e=>{if(!controller.signal.aborted)fail('Cannot read this reference. '+e.message);});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[file,page,measure]);
  function change(next:XY[]){
    set(next);
    if(!view||next.length!==2)return measure(undefined);
    const [a,b]=next.map(p=>({x:p.x*view.width,y:p.y*view.height}));
    measure(imageDirection(a,b));
  }
  return <div className="bearing-file" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();const f=e.dataTransfer.files[0];if(f){choose(f);go(1);}
  }}>
    <label>Paste a screenshot, drop or choose an image or PDF
      <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Orientation reference"
        onChange={e=>{const f=e.target.files?.[0];if(f){choose(f);go(1);}e.target.value='';}}/></label>
    {file&&<small>{file.name} · Local preview only</small>}
    {error?<p role="alert">{error}</p>:file&&!view?<small>Reading reference…</small>:view&&<>
      <div className="bearing-tools">
        {view.pages>1&&<><button type="button" disabled={page<=1} onClick={()=>go(page-1)}>Previous</button>
          <span>Page {page} / {view.pages}</span><button type="button" disabled={page>=view.pages} onClick={()=>go(page+1)}>Next</button></>}
        <button type="button" disabled={zoom===1} onClick={()=>scale(zoom-1)}>Zoom out</button>
        <button type="button" disabled={zoom===6} onClick={()=>scale(zoom+1)}>Zoom in</button>
        <button type="button" onClick={()=>change([])}>Redraw line</button>
      </div>
      <div className="bearing-scroll"><div style={{position:'relative',width:zoom*100+'%'}}>
        <img src={view.url} alt="Orientation reference" draggable={false}/>
        <TraceHandles points={points} change={change} facing={facing}/>
      </div></div>
      {points.length===2&&Math.hypot((points[0].x-points[1].x)*view.width,(points[0].y-points[1].y)*view.height)<35&&
        <small>Short reference line. Pick points farther apart for a steadier reading.</small>}
    </>}
  </div>;
}
