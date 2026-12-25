import {applicable} from '../specifications';
import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Kind,MediaFile} from '../../../../api/src/projects/equipment-types';
import {scopedFetch} from '../../session';
import {BatchReview} from './BatchReview';
import type {Batch} from './batch';
import {labels,specifications,choices,words,currentFields,validCurrent} from '../specifications';
import {extract,variants,type Line} from './extract';
import {crop,read,render,type Sheet,type Picture,type Box} from './pdf';

export type Review={values:Record<string,string>;sourcePages:Record<string,number>;picture?:string};
type Props={batch?:Batch;file?:MediaFile;upload?:{content:string};kind:Kind;current:number;hybrid?:boolean;blocked:boolean;
  apply:(v:Review)=>void;open:boolean;toggle:(v:boolean)=>void};

export default function ReviewSheet(p:Props){
  const [sheet,set]=useState<Sheet>(),[progress,status]=useState('Opening PDF…'),[error,fail]=useState('');
  useEffect(()=>{
    const controller=new AbortController(),signal=controller.signal;
    set(undefined);fail('');status('Opening PDF…');
    async function load(){
      if(!p.upload&&!p.open)return;
      let data:Uint8Array;
      if(p.upload)data=Uint8Array.from(atob(p.upload.content),c=>c.charCodeAt(0));
      else{
        const response=await scopedFetch('/api/v1/catalog/media/'+p.file!.id,{signal});
        if(!response.ok)throw Error('Datasheet unavailable.');
        data=new Uint8Array(await response.arrayBuffer());
      }
      signal.throwIfAborted();
      const result=await read(data,signal,(n,total)=>status('Reading page '+n+' of '+total+'…'));
      if(p.kind==='module'||p.kind==='inverter'){
        const pages=Array.from({length:result.pages},(_,i)=>i+1).filter(n=>{
          const text=result.lines.filter(l=>l.page===n);
          return text.length===0||text.length<4&&text.every(l=>!/(model|mppt|pmax|voc|inverter|module)/i.test(l.line));
        });
        if(pages.length){
          try{
            const {recognize}=await import('./ocr');
            const extra=await recognize(result,pages,signal,status);
            result.lines.push(...extra);
            result.lines.sort((a,b)=>a.page-b.page||a.y-b.y);
          }catch{signal.throwIfAborted();} // Keep manual review available if recognition isn't supported.
        }
      }
      if(!signal.aborted)set(result);
    }
    load().catch(e=>{if(!signal.aborted)fail(e?.name==='PasswordException'?'Use an unlocked PDF for extraction.':'Cannot read the PDF. You can still attach it and enter values manually.');});
    return ()=>controller.abort();
  },[p.upload,p.file?.id,!p.upload&&p.open,p.kind]);
  const found=useMemo(()=>sheet?variants(sheet.lines,p.kind).length:0,[sheet,p.kind]);
  return <div className="eq-reader">
    <div><b>Datasheet assistant</b><small role="status">{error||(!p.upload&&!p.open?'Review the attached revision':sheet?
      (sheet.lines.length?sheet.pages+(sheet.pages===1?' page · ':' pages · ')+found+(found===1?' model found':' models found'):'No readable text · try a sharper crop of the specifications or enter ratings manually'):progress)}</small></div>
    {(!error||!p.upload)&&<button type="button" disabled={p.blocked} onClick={()=>p.toggle(true)}>Review datasheet</button>}
    {p.open&&createPortal(<Dialog {...p} sheet={sheet} message={error||progress}/>,document.body)}
  </div>;
}
function Dialog(p:Props&{sheet?:Sheet;message:string}){
  const [busy,lock]=useState(false),[saved,added]=useState(false);
  const close=()=>{if(!busy){if(saved)location.reload();else p.toggle(false);}};
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=dialog.current!;d.showModal();return ()=>d.close();},[]);
  return <dialog className="eq-review" ref={dialog} aria-label="Review datasheet" onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}
    onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'&&e.target instanceof HTMLInputElement)e.preventDefault();}}>
    <header><div><strong>Review datasheet</strong><small>Check the highlighted source before adding equipment.</small></div>
      <button type="button" disabled={busy} onClick={close} aria-label="Close review">×</button></header>
    {p.sheet?<ReviewForm {...p} sheet={p.sheet} busy={busy} lock={lock} saved={()=>added(true)}/>:<p role="status">{p.message}</p>}
  </dialog>;
}
function ReviewForm({sheet,kind,current,hybrid,apply,toggle,batch,busy,lock,saved}:Props&{sheet:Sheet;busy:boolean;lock:(v:boolean)=>void;saved:()=>void}){
  const models=useMemo(()=>variants(sheet.lines,kind),[sheet,kind]);
  const compare=batch&&models.length>1;
  const [which,select]=useState(models.length>1?'':'0');
  const variant=models[+which];
  const hints=useMemo(()=>which===''?{}:extract(kind,sheet.lines,variant),[sheet,kind,variant,which]);
  const [checked,check]=useState<Record<string,boolean>>({}),[edits,edit]=useState<Record<string,string>>({});
  const [picture,photo]=useState<Picture>(),[batchPhoto,setBatchPhoto]=useState<Picture>();
  const first=compare?models[0].table?.watts??models[0].row:undefined;
  const [page,go]=useState(first?.page??1),[mark,point]=useState<Line|undefined>(first);
  function source(h:Line){go(h.page);point(h);}
  const fields=[{key:'manufacturer',label:'Manufacturer'},{key:'model',label:'Model'},...specifications(kind,hybrid===true).filter(f=>applicable(f.key,hints.pvDesign?.value==="Optimizer"))];
  if(kind==='inverter'&&hints.pvDesign?.value!=='Optimizer')fields.push({key:'mpptInputs',label:labels.mpptInputs});
  const detected=fields.filter(f=>hints[f.key]),missing=fields.filter(f=>!hints[f.key]);
  const plate=kind==='inverter'&&models.length<=1&&sheet.lines.some(l=>l.ocr&&/solar\s*charger\s*mode|off.grid\s*solar\s*inverter/i.test(l.line));
  const extra=plate?sheet.lines.filter(l=>l.ocr&&/^(?:product type|(?:ac|dc)\s*(?:input|output)|nominal voltage|min\.?\s*solar voltage|max\.?\s*\d+\s*A\b|ingress protection)/i.test(l.line)):[];
  const selected=detected.filter(({key})=>checked[key]);
  const value=(key:string)=>edits[key]??hints[key].value;
  const values=Object.fromEntries(selected.map(({key})=>[key,value(key).trim()]));
  const ns=values.mpptInputs?.split(/[\s,/;+]+/).map(Number);
  const trackers=+(values.trackers??current);
  const invalid=selected.some(({key:k})=>!values[k]||(currentFields.includes(k)?!validCurrent(values[k],trackers):!choices[k]&&!words.includes(k)&&!['manufacturer','model','mpptInputs'].includes(k)&&!Number.isFinite(+values[k])));
  const ports=kind==='inverter'&&(!!ns||!!values.trackers)&&(!Number.isInteger(trackers)||trackers<1||trackers>16||
    ns&&(ns.length!==1&&ns.length!==trackers||ns.some(v=>!Number.isInteger(v)||v<1||v>32)));
  const count=selected.length+(picture?1:0);
  const picker=<label>Datasheet model<select value={which} onChange={e=>{
          const index=e.target.value;select(index);check({});edit({});photo(undefined);source(models[+index].row);
        }}>
          {models.length>1&&<option value="">{compare?'Compare all models':'Choose a model column…'}</option>}
          {models.map((m,i)=><option value={i} key={m.name}>{m.name}</option>)}
        </select></label>;
  return <>
    {compare&&<BatchReview batch={batch} models={models} kind={kind} hybrid={!!hybrid} sheet={sheet} active={which===''}
      busy={busy} lock={lock} close={()=>toggle(false)} savedModel={saved} source={source} picture={batchPhoto} photo={setBatchPhoto} picker={picker}>
      <SourcePage sheet={sheet} n={page} mark={mark} go={n=>{go(n);point(undefined);}} cropImage={p=>{if(!busy)setBatchPhoto(p);}}/>
    </BatchReview>}
    {(!compare||which!=='')&&<>
    <div className="eq-review-body">
      <SourcePage sheet={sheet} n={page} mark={mark} go={n=>{go(n);point(undefined);}} cropImage={photo}/>
      <section className="eq-readings">
        {sheet.lines.some(l=>l.ocr)&&<small><b>Scanned datasheet.</b> Check the model, digits and units against the image. Select the readings you verified.</small>}
          {variant?.alternateOutput&&<small>Two output rows found. Check the first AC rating against the second row. <button type="button" onClick={()=>source(variant.alternateOutput!)}>View second row</button></small>}
        {models.length>0&&picker}
        {compare&&<button type="button" onClick={()=>select('')}>Back to comparison</button>}
        {sheet.doc.numPages>sheet.pages&&<p>Review covers the first {sheet.pages} pages.</p>}
        {which===''?<p>Choose a column to see its specifications. Switching columns resets the review.</p>:<>
          {hints.hybrid&&<p>PDF suggests {hints.hybrid.value==='yes'?'Hybrid':'Non-hybrid'}. Check the category before publishing. <button type="button" onClick={()=>source(hints.hybrid)}>p. {hints.hybrid.page}</button></p>}
          {!hybrid&&kind==='inverter'&&(hints.batteryMinV||hints.chargeA)&&<p>Battery ratings detected. Choose Hybrid in the equipment form to review them.</p>}
          <h3>Card image</h3>
          <div className="eq-pics">{sheet.pictures.map((p,i)=><button type="button" key={i} aria-pressed={picture===p}
            aria-label={'Use image '+(i+1)+' from page '+p.page} onClick={()=>{photo(p);go(p.page);point(undefined);}}>
            <img src={p.url} alt=""/>p. {p.page}</button>)}
            {picture&&!sheet.pictures.includes(picture)&&<img src={picture.url} alt="Custom crop"/>}
            {picture&&<button type="button" onClick={()=>photo(undefined)}>Skip image</button>}</div>
          <small>Pick an image or drag a rectangle on the PDF. A selected image replaces the card photo.</small>
          <div className="eq-suggest"><h3>{detected.length} suggestions</h3>
            {detected.some(f=>!hints[f.key].uncertain)&&<button type="button" onClick={()=>check(Object.fromEntries(detected.map(f=>[f.key,!hints[f.key].uncertain])))}>Select clear values</button>}</div>
          {!detected.length&&<p>No matching ratings found. Check the category or try a straight, well-lit close-up of the label.</p>}
          {!!extra.length&&<details><summary>Other readings on the label</summary>
            <p>Use these for reference. Confirm the MPPT range and battery limits in the full datasheet.</p>
            {extra.map((row,i)=><p key={i}>{row.line} <button type="button" onClick={()=>source(row)}>p. {row.page}</button></p>)}
          </details>}
          {detected.map(({key:k,label})=>{
            const h=hints[k];
            const set=(v:string)=>{edit({...edits,[k]:v});check({...checked,[k]:true});};
            return <div key={k} className="eq-suggestion" data-active={mark===h}>
              <input type="checkbox" aria-label={'Use '+label} checked={!!checked[k]} onChange={e=>{check({...checked,[k]:e.target.checked});source(h);}}/>
              <div><label>{label}{choices[k]?<select value={value(k)} onChange={e=>set(e.target.value)}>{choices[k].map(a=><option key={a}>{a}</option>)}</select>:
                <input value={value(k)} onChange={e=>set(e.target.value)} onFocus={()=>source(h)} maxLength={100}/>}</label>
                <small>{h.uncertain&&<b>Check value · </b>}{h.line}</small>
                {k==='maxImp'&&/solar\s*current/i.test(h.line)&&<small>Confirm these are operating limits per MPPT before selecting.</small>}</div>
              <button type="button" aria-label={'Show '+label+' source'} onClick={()=>source(h)}>p. {h.page}</button>
            </div>;
          })}
          {!!missing.length&&<details><summary>Missing or uncertain · {missing.length}</summary><p>{missing.map(f=>f.label).join(' · ')}</p>
            <small>These fields stay unchanged. Confirm any defaults against the PDF.</small></details>}
        </>}
      </section>
    </div>
    <footer><span role="status">{ports?'Check MPPTs. Use one count for all or one per tracker.':invalid?'Check the selected values.':count+' selected · Only checked values will change.'}</span>
      <button type="button" onClick={()=>toggle(false)}>Cancel</button>
      <button type="button" className="eq-confirm" disabled={!count||!!ports||invalid||which===''} onClick={()=>{
        const sourcePages=Object.fromEntries(selected.filter(({key})=>values[key]===hints[key].value).map(({key})=>[key,hints[key].page]));
        if(picture)sourcePages.thumbnail=picture.page;
        apply({values,sourcePages,picture:picture?.url});
      }}>Apply to form</button></footer>
    </>}
  </>;
}

function SourcePage({sheet,n,go,mark,cropImage}:{sheet:Sheet;n:number;go:(n:number)=>void;mark?:Line;cropImage:(p:Picture)=>void}){
  const [page,show]=useState<{n:number;canvas:HTMLCanvasElement}>(),[error,fail]=useState(false);
  const [zoom,size]=useState(1),[box,rect]=useState<Box>();
  const view=useRef<HTMLDivElement>(null),area=useRef<HTMLDivElement>(null);
  const start=useRef<{x:number;y:number}>();
  useEffect(()=>{
    let alive=true;fail(false);rect(undefined);start.current=undefined;
    render(sheet.doc,n).then(canvas=>{if(alive)show({canvas,n});}).catch(()=>{if(alive)fail(true);});
    return ()=>{alive=false;};
  },[sheet,n]);
  useEffect(()=>{
    if(!view.current||!area.current||page?.n!==n)return;
    area.current.replaceChildren(page.canvas);
    view.current.scrollTop=mark?mark.y*area.current.clientHeight-view.current.clientHeight*.4:0;
  },[page,n,mark,zoom]);
  const position=(e:React.PointerEvent<HTMLDivElement>)=>{
    const r=e.currentTarget.getBoundingClientRect(),clamp=(v:number)=>Math.min(1,Math.max(0,v));
    return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};
  };
  return <div className="eq-source">
    <nav><button type="button" disabled={n<=1} onClick={()=>go(n-1)}>Previous</button>
      <span>Page {n} / {sheet.pages}</span><button type="button" disabled={n>=sheet.pages} onClick={()=>go(n+1)}>Next</button>
      <button type="button" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>size(zoom-.5)}>−</button>
      <button type="button" aria-label="Zoom in" disabled={zoom>=3} onClick={()=>size(zoom+.5)}>+</button></nav>
    <div ref={view} className="eq-paper">
      {error?<p>Could not display this page.</p>:page?.n!==n?<p>Rendering…</p>:<div style={{width:zoom*100+'%'}} className="eq-page"
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);start.current=position(e);rect(undefined);}}
        onPointerMove={e=>{
          const a=start.current;if(!a)return;
          const b=position(e);
          rect({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)});
        }}
        onPointerCancel={()=>{start.current=undefined;rect(undefined);}}
        onPointerUp={()=>{
          start.current=undefined;rect(undefined);
          if(!box||box.width<.02||box.height<.02)return;
          const {width:w,height:h}=page.canvas;
          cropImage({page:n,url:crop(page.canvas,{x:w*box.x,y:h*box.y,width:w*box.width,height:h*box.height})});
        }}>
        <div ref={area}/>
        {mark&&!box&&<i style={{top:(mark.y*100-1.3)+'%'}}/>}
        {box&&<b style={{left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'}}/>}
      </div>}
    </div>
  </div>;
}
