import {straightDelta,type DragLine} from './cad/straightDrag';
import {useEffect,useRef,useState} from 'react';
import type {Drawing,SiteText} from './model';

export function TextList({drawing,edit}:{drawing:Drawing;edit:(t:SiteText)=>void}){
  if(!drawing.siteTexts?.length)return null;
  return <select aria-label="Manage text" value="" style={{position:'absolute',top:54,right:12,zIndex:12,maxWidth:'45%',padding:6,background:'#102438',color:'white'}}
    onChange={e=>{const item=drawing.siteTexts?.find(t=>t.id===e.target.value);if(item)edit(item);}}>
    <option value="">Manage text ({drawing.siteTexts.length})</option>
    {drawing.siteTexts.map(t=><option key={t.id} value={t.id}>{t.hidden?'Hidden · ':''}{t.text}</option>)}
  </select>;
}
export function withPreview(d:Drawing,item?:SiteText){
  return item?[...d.siteTexts?.filter(t=>t.id!==item.id)??[],item]:d.siteTexts;
}
export function SiteTextEditor({drawing,item,change,close,preview}:{
  preview:(t?:SiteText)=>void;
  drawing:Drawing;item:SiteText;change:(next:Drawing)=>boolean;close:()=>void
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [error,fail]=useState('');
  const [live,show]=useState(false);
  const [draft,update]=useState(item);
  useEffect(()=>{dialog.current?.showModal();return ()=>preview(undefined);},[preview]);
  useEffect(()=>{
    if(!live){preview(undefined);return;}
    const timer=setTimeout(()=>preview({...draft,hidden:false}),90);
    return ()=>clearTimeout(timer);
  },[live,draft,preview]);
  const list=drawing.siteTexts??[],exists=list.some(t=>t.id===item.id);
  function apply(next:SiteText[]){
    if(next.length>200)return fail('This drawing already has 200 labels.');
    if(change({...drawing,siteTexts:next}))close();
    else fail('Could not update text. Check the drawing and try again.');
  }
  function read(form:HTMLFormElement){
    const data=new FormData(form),text=String(data.get('text')).trim();
    const height=String(data.get('height')??'').trim();
    return {id:item.id,text,...(height?{heightCm:Number(height)}:{}),...(data.has('hidden')?{hidden:true}:{}),size:Number(data.get('size')),x:Number(data.get('x')),y:Number(data.get('y'))};
  }
  return <dialog ref={dialog} onCancel={close} aria-label="Site text" style={{margin:live?'10px 10px auto auto':'auto',padding:22,border:'1px solid #56748a',borderRadius:12,background:'#132638',color:'#e6f4ff'}}>
    <form style={{display:'grid',gap:14,width:'min(360px,75vw)'}} onChange={e=>{if(e.currentTarget.checkValidity())update(read(e.currentTarget));}} onSubmit={e=>{
      e.preventDefault();
      const next=read(e.currentTarget);
      if(!next.text)return fail('Enter a label.');
      apply(exists?list.map(t=>t.id===item.id?next:t):[...list,next]);
    }}>
      <strong>{exists?'Edit text':'Add text'} · 2D and 3D</strong>
      <label>Label text<input style={{display:'block',width:'100%'}} autoFocus required maxLength={100} name="text" defaultValue={item.text} placeholder="DEWA Transformer"/></label>
      <div style={{display:'flex',gap:12}}>{(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()} (cm)
        <input style={{width:'100%'}} type="number" step="any" required min={-10000} max={10000} name={k} defaultValue={+item[k].toFixed(3)}/></label>)}</div>
      <label>Text size (px) <input required type="number" name="size" min="8" max="96" step="1" defaultValue={item.size??16}/></label>
      <label>Height above ground (cm)
        <input type="number" name="height" min="-10000" max="10000" step="any" placeholder="Auto" defaultValue={item.heightCm==null?'':+item.heightCm.toFixed(2)}/></label>
      <small>Leave height blank to follow the highest surface. In 3D, click beside equipment to set a height or drag an existing label into position.</small>
      <label><input type="checkbox" name="hidden" defaultChecked={item.hidden}/> Hide text in 2D and 3D</label>
      <button type="button" aria-pressed={live} onClick={e=>{
        const form=e.currentTarget.form!;
        if(!live&&!form.reportValidity())return;
        update(read(form));show(!live);
      }}>{live?'End preview':'Preview on site'}</button>
      {error&&<span role="alert">{error}</span>}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'end'}}>
        {exists&&<button type="button" onClick={()=>apply(list.filter(t=>t.id!==item.id))}>Delete text</button>}
        <button type="button" onClick={close}>Cancel</button><button type="submit">Apply text</button>
      </div>
    </form>
  </dialog>;
}


export function grabText(e:React.PointerEvent,item:SiteText,d:Drawing,change:(d:Drawing)=>boolean,
  edit:(item:SiteText)=>void,pick:(x:number,y:number)=>{x:number;y:number;heightCm?:number}|undefined){
  if(e.button!==0)return;
  e.stopPropagation();e.preventDefault();
  const element=e.currentTarget as HTMLElement|SVGElement;
  const id=e.pointerId,x=e.clientX,y=e.clientY;
  const lock:DragLine={};
  const offset=(ev:PointerEvent)=>straightDelta(lock,{x:ev.clientX-x,y:ev.clientY-y},ev.ctrlKey);
  element.setPointerCapture(id);
  const ghost=document.createElement('span');
  ghost.textContent=item.text;
  ghost.style.cssText='display:none;position:fixed;pointer-events:none;z-index:9999;transform:translate(-50%,-50%);background:#0b2135;color:#fff;padding:4px 8px;border:1px solid #40efd1;border-radius:5px;font-size:'+(item.size??16)+'px';
  document.body.append(ghost);
  function move(ev:PointerEvent){
    if(ev.pointerId!==id||Math.hypot(ev.clientX-x,ev.clientY-y)<4)return;
    const by=offset(ev);
    ghost.style.display='block';ghost.style.left=(x+by.x)+'px';ghost.style.top=(y+by.y)+'px';
  }
  function stop(){
    ghost.remove();
    window.removeEventListener('pointermove',move,true);
    window.removeEventListener('pointerup',end,true);
    window.removeEventListener('pointercancel',stop,true);
    window.removeEventListener('blur',stop);
    window.removeEventListener('keydown',escape,true);
    if(element.hasPointerCapture(id))element.releasePointerCapture(id);
  }
  function escape(ev:KeyboardEvent){if(ev.key==='Escape')stop();}
  function end(ev:PointerEvent){
    if(ev.pointerId!==id)return;
    stop();ev.stopPropagation();
    if(Math.hypot(ev.clientX-x,ev.clientY-y)<4){edit(item);return;}
    if(!item.text){const at=pick(ev.clientX,ev.clientY);edit({...item,...at});return;}
    const by=offset(ev);
    const p=pick(x+by.x,y+by.y);
    const start=ev.ctrlKey&&pick(x,y);
    if(p&&start){
      p.x+=item.x-start.x;
      p.y+=item.y-start.y;
      if(p.heightCm!=null&&item.heightCm!=null&&start.heightCm!=null)p.heightCm+=item.heightCm-start.heightCm;
    }
    if(p&&Math.max(Math.abs(p.x),Math.abs(p.y))<=10000)
      change({...d,siteTexts:d.siteTexts?.map(t=>t.id===item.id?{...t,x:p.x,y:p.y,...(p.heightCm==null?{}:{heightCm:p.heightCm})}:t)});
  }
  window.addEventListener('pointermove',move,true);
  window.addEventListener('pointerup',end,true);
  window.addEventListener('pointercancel',stop,true);
  window.addEventListener('blur',stop);
  window.addEventListener('keydown',escape,true);
}
