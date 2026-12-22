import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Media,MediaFile} from '../../../api/src/projects/equipment-types';
import type {Kind} from '../../../api/src/projects/equipment-types';
import {scopedFetch} from '../session';
import './media.css';

const PdfPages=lazy(()=>import('../editor/exports/PdfPages'));
type Slot=keyof Media;
type Upload={name:string;content:string};
type Draft=Partial<Record<Slot,Upload|null>>;
const limit=10*1024*1024;
const bytes=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';

const equipmentIcons:Partial<Record<Kind,string>>={
  Battery:'M5 9h22v18H5zM9 9V5h4v4m6 0V5h4v4M8 16h6m-3-3v6m7-3h6',
  Transformer:'M3 16h4a6 6 0 1 0 10 0 6 6 0 1 0-10 0m22 0h-4a6 6 0 1 0-10 0 6 6 0 1 0 10 0',
  Conductor:'M3 16h7c8 0 8-12 2-12s-6 12 2 12h4c8 0 8 12 2 12s-6-12 2-12h7',
  Combiner:'M5 8h22v16H5zM9 3v5m7-5v5m7-5v5M9 12v4h14v-4m-7 0v8m0 4v5',
  'DC isolator':'M6 5h20v22H6zM11 20l10-8M10 13h2m8 6h2m-1-1v2',
  'AC protection':'M16 3 6 7v8q0 8 10 14 10-6 10-14V7zM10 15q3-6 6-1t6-1',
  Optimizer:'M5 6h22v20H5zM16 10v12m-6-6h12M3 10h2m22 12h2',
  'Mounting structure':'M3 25h26M7 25v-8l18-9v17M4 17 26 6M7 17l18 8'
};

function Icon({type}:{type:Kind|'pdf'|'image'}){
  return <svg aria-hidden="true" viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {type==='pdf'?<><path d="M7 3h12l6 6v20H7zM19 3v7h6"/><path d="M11 15h10m-10 5h10m-10 5h6"/></>:
      type==='inverter'?<><rect x="6" y="3" width="20" height="23" rx="4"/><rect x="11" y="7" width="10" height="5" rx="1"/><path d="M10 26v3m6-3v3m6-3v3M10 20q3-6 6-1t6-1"/></>:
      type==='module'?<><path d="M6 5h20l4 18H2zM12 5l-1 18m9-18 1 18M4 14h24M16 23v5m-6 0h12"/></>:
      type==='image'?<><rect x="3" y="5" width="26" height="22" rx="3"/><circle cx="11" cy="12" r="2.5"/><path d="m3 23 7-5 4 3 7-8 8 9"/></>:
      <path d={equipmentIcons[type]??'m16 2 12 7v14l-12 7-12-7V9zM4 9l12 7 12-7M16 16v14M10 5l12 8'}/>}
  </svg>;
}

function useAsset(id?:string){
  const [result,set]=useState<{id:string;url?:string}>();
  useEffect(()=>{
    if(!id)return;
    const controller=new AbortController();
    let url='';
    scopedFetch('/api/v1/catalog/media/'+id,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const blob=await r.blob();
      if(!controller.signal.aborted){url=URL.createObjectURL(blob);set({id,url});}
    }).catch(()=>{if(!controller.signal.aborted)set({id});});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[id]);
  return result?.id===id?result:undefined;
}

function Preview({item,close}:{item:MediaFile;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const result=useAsset(item.id);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  return createPortal(<dialog ref={dialog} className="media-preview" aria-label={item.name} onCancel={e=>{e.stopPropagation();close();}} onKeyDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <header><div><strong>{item.name}</strong><small>{bytes(item.bytes)}</small></div>
      {result?.url&&<a href={result.url} download={item.name}>Download</a>}
      <button type="button" aria-label="Close preview" onClick={close}>×</button></header>
    {!result?<p>Opening file…</p>:!result.url?<p role="alert">File unavailable. Check your access and try again.</p>:
      item.mime==='application/pdf'?<Suspense fallback={<p>Loading PDF…</p>}><PdfPages url={result.url} label="Datasheet preview"/></Suspense>:<img alt={item.name} src={result.url}/>}
  </dialog>,document.body);
}

export function Thumbnail({file,kind}:{file?:MediaFile;kind:Kind}){
  const [open,setOpen]=useState(false),[visible,show]=useState(false);
  const root=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(!file)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){show(true);observer.disconnect();}},{rootMargin:'120px'});
    observer.observe(root.current!);
    return ()=>observer.disconnect();
  },[file?.id]);
  const result=useAsset(visible?file?.id:undefined);
  return <span ref={root} className="eq-thumb">
    {file&&result?.url?<button type="button" title={file.name} aria-label={'Preview '+file.name} onClick={()=>setOpen(true)}><img alt={file.name} src={result.url}/></button>:<Icon type={kind}/>}
    {file&&open&&<Preview item={file} close={()=>setOpen(false)}/>}
  </span>;
}

export function Datasheet({file}:{file?:MediaFile}){
  const [open,setOpen]=useState(false);
  if(!file)return null;
  return <><button type="button" className="eq-pdf" onClick={()=>setOpen(true)} title={file.name+' · '+bytes(file.bytes)}><Icon type="pdf"/>Datasheet</button>
    {open&&<Preview item={file} close={()=>setOpen(false)}/>}</>;
}

type Pin={id:string;version:number;label:string};
export function useModelMedia(pin?:Pin,media?:Media){
  const [loaded,set]=useState<{key:string;media:Media}>();
  const key=pin?pin.id+'/revisions/'+pin.version:'';
  useEffect(()=>{
    set(undefined);
    if(media||!key)return;
    const abort=new AbortController();
    scopedFetch('/api/v1/catalog/'+key+'/media',{signal:abort.signal})
      .then(async r=>{if(r.ok){const value=await r.json();if(!abort.signal.aborted)set({key,media:value});}}).catch(()=>{});
    return ()=>abort.abort();
  },[key,!!media]);
  return media??(loaded?.key===key?loaded.media:undefined);
}
export function ModelReference({pin,kind,media}:{pin:Pin;kind:Kind;media?:Media}){
  const files=useModelMedia(pin,media);
  return <div className="model-ref"><Thumbnail file={files?.thumbnail} kind={kind}/>
    <div><a href={'/catalog/'+pin.id+'?revision='+pin.version} target="_blank" rel="noreferrer">{pin.label} · R{pin.version} ↗</a>
      <Datasheet file={files?.datasheet}/></div></div>;
}

async function prepare(file:File,slot:Slot):Promise<Upload>{
  if(!file.size||file.size>limit)throw Error('Choose a nonempty file up to 10 MB.');
  const imageFile=/\.(png|jpe?g|webp)$/i.test(file.name)&&['image/jpeg','image/png','image/webp'].includes(file.type);
  if(slot==='datasheet'&&!imageFile){
    if(!/\.pdf$/i.test(file.name)||await file.slice(0,5).text()!=='%PDF-'||!(await file.slice(-1024).text()).includes('%%EOF'))
      throw Error('Choose a valid PDF datasheet.');
    const content=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(',')[1]);
      reader.onerror=()=>reject(Error('Cannot read this file.'));
      reader.readAsDataURL(file);
    });
    return {name:file.name,content};
  }
  if(!imageFile)throw Error('Choose a PNG, JPEG or WebP image.');
  const image=await createImageBitmap(file);
  try{
    if(image.width>16000||image.height>16000||image.width*image.height>40000000)throw Error('Choose an image up to 40 megapixels and 16,000 pixels per side.');
    const canvas=document.createElement('canvas'),ratio=Math.min(1,(slot==='datasheet'?4000:512)/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    // Preserve the PDF attachment and page-review workflow. Bake in EXIF
    // orientation, omit photo metadata and keep small lettering lossless.
    if(slot==='datasheet'){
      const {default:make}=await import('pdfmake/build/pdfmake');
      const factor=840/Math.max(canvas.width,canvas.height);
      const width=canvas.width*factor,height=canvas.height*factor;
      const src=canvas.width*canvas.height<=2000000?canvas.toDataURL('image/png'):canvas.toDataURL('image/jpeg',.96);
      const pdf=await make.createPdf({pageSize:{width,height},pageMargins:0,content:[{image:src,width,height,absolutePosition:{x:0,y:0}}]}).getBlob();
      if(pdf.size>limit)throw Error('The converted image exceeds 10 MB. Crop to the specification table and retry.');
      return prepare(new File([pdf],file.name.replace(/\.[^.]+$/,'.pdf'),{type:'application/pdf'}),slot);
    }
    return {name:file.name.replace(/\.[^.]+$/,'')+'.jpg',content:canvas.toDataURL('image/jpeg',.88).split(',')[1]};
  }finally{image.close();}
}

export function useMediaDraft(){
  const [changes,set]=useState<Draft>({});
  const [messages,report]=useState<Partial<Record<Slot,string>>>({});
  const [pending,wait]=useState<Partial<Record<Slot,boolean>>>({});
  const running=useRef(new Set<Slot>());
  function update(slot:Slot,file:Upload|null|undefined){
    set(prev=>({...prev,[slot]:file}));report(prev=>({...prev,[slot]:''}));
  }
  async function choose(slot:Slot,file?:File){
    if(!file||running.current.has(slot))return;
    running.current.add(slot);wait(prev=>({...prev,[slot]:true}));
    try{
      if(file.name.length>100||/[/\\:]/.test(file.name))throw Error('Use a simple filename of 100 characters or fewer.');
      update(slot,await prepare(file,slot));
    }catch(e){report(prev=>({...prev,[slot]:e instanceof DOMException?'Cannot read this file. Choose a different one.':(e as Error).message}));}
    finally{running.current.delete(slot);wait(prev=>({...prev,[slot]:false}));}
  }
  return {changes,messages,pending,choose,update,blocked:Object.values(pending).some(Boolean)||Object.values(messages).some(Boolean)};
}

export function FileFields({draft,previous,kind}:{draft:ReturnType<typeof useMediaDraft>;previous?:Media;kind:Kind}){
  return <div className="eq-files">{(['thumbnail','datasheet'] as const).map(slot=>{
    const photo=slot==='thumbnail',change=draft.changes[slot],old=previous?.[slot],existing=change===undefined?old:undefined;
    const name=change?.name??existing?.name,working=draft.pending[slot],error=draft.messages[slot];
    const title=photo?'Card image':'Datasheet';
    return <div key={slot} className={'eq-drop'+(name?' attached':'')} onDragOver={e=>e.preventDefault()} onDrop={e=>{
      e.preventDefault();if(!e.currentTarget.closest('fieldset[disabled]'))void draft.choose(slot,e.dataTransfer.files[0]);
    }}>
      <div className="eq-drop-head">
        {photo&&change?<img src={'data:image/jpeg;base64,'+change.content} alt="New thumbnail"/>:
          photo&&existing?<Thumbnail file={existing} kind={kind}/>:<span className={photo?'eq-image-icon':'eq-sheet-icon'}><Icon type={photo?'image':'pdf'}/></span>}
        <div><strong>{title}</strong><small title={name}>{working?'Preparing…':change===null?'Removed in this revision':name??(photo?'PNG, JPG, WebP · 10 MB':'PDF, JPG, PNG, WebP · 10 MB')}</small></div>
      </div>
      <div className="eq-file-buttons">
        <label className="eq-choose">{name?'Replace':'Upload '+(photo?'image':'PDF or image')}
          <input aria-label={photo?'Thumbnail file':'Datasheet file'} type="file" disabled={working} accept={(photo?'':'.pdf,application/pdf,')+'image/png,image/jpeg,image/webp'}
            onChange={e=>{void draft.choose(slot,e.currentTarget.files?.[0]);e.currentTarget.value='';}}/>
        </label>
        {existing&&!photo&&<Datasheet file={existing}/>}
        {name&&<button type="button" disabled={working} onClick={()=>draft.update(slot,null)} aria-label={'Remove '+slot}>Remove</button>}
        {old&&change!==undefined&&<button type="button" onClick={()=>draft.update(slot,undefined)}>Undo</button>}
      </div>
      {!photo&&!name&&<small>Photos are converted to a PDF on this device.</small>}
      {error&&<div role="alert">{error} <button type="button" onClick={()=>draft.update(slot,change)}>Dismiss</button></div>}
    </div>;
  })}</div>;
}
