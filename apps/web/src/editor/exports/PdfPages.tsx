import {useEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';

GlobalWorkerOptions.workerSrc=worker;

// Render one page at a time, including on browsers without a built-in PDF viewer.
export default function PdfPages({url,label='Report preview'}:{url:string;label?:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [doc,setDoc]=useState<PDFDocumentProxy>(),[page,setPage]=useState(1);
  const [error,fail]=useState(false),[ready,show]=useState(0),[zoom,enlarge]=useState(false);
  useEffect(()=>{
    const task=getDocument({url,isEvalSupported:false});
    let live=true;
    task.promise.then(d=>{if(live)setDoc(d);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;void task.destroy();};
  },[url]);
  useEffect(()=>{
    const el=canvas.current;
    if(!doc||!el)return;
    let live=true,render:RenderTask|undefined;
    show(0);
    doc.getPage(page).then(async p=>{
      if(!live)return;
      const base=p.getViewport({scale:1});
      const viewport=p.getViewport({scale:Math.min(2400/base.width,4096/base.height)});
      el.width=Math.round(viewport.width);el.height=Math.round(viewport.height);
      render=p.render({canvas:el,viewport});
      await render.promise;
      if(live){p.cleanup();show(page);}
    }).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;render?.cancel();};
  },[doc,page]);
  if(error)return <p role="alert">Preview unavailable. Download the PDF to inspect this file.</p>;
  return <>
    <div className={'export-pages'+(zoom?' enlarged':'')}>
      <canvas ref={canvas} aria-label={label} hidden={ready!==page} />
      {ready!==page&&<p>Loading page…</p>}
    </div>
    <div className="export-pagination">
      <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous page</button>
      <span>Page {page} of {doc?.numPages??'…'}</span>
      <button disabled={!doc||page===doc.numPages} onClick={()=>setPage(page+1)}>Next page</button>
      <button aria-pressed={zoom} onClick={()=>enlarge(!zoom)}>{zoom?'Fit page':'Zoom in'}</button>
    </div>
  </>;
}
