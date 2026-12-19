import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
const Learn=lazy(()=>import('./Learn'));
const contexts:Record<string,string>={
  admin:'Administration',billing:'Administration',team:'Account & team',account:'Account & team',
  catalog:'Equipment',projects:'Projects & sites',locations:'Projects & sites',clients:'Projects & sites',
  reviews:'Reports & reviews',reports:'Reports & reviews',drawings:'Drawings & CAD'
};
export function HelpButton({designer=false}:{designer?:boolean}){
  const [show,set]=useState(false);
  const [guide,link]=useState("");
  const ref=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  function dismiss(){
    ref.current?.close();
    set(false);
    trigger.current?.focus();
  }
  useEffect(()=>{
    if(!show)return;
    const el=ref.current!;
    el.showModal();
    return ()=>el.close()
  },[show]);
  const context=designer?'Drawings & CAD':contexts[location.pathname.split('/')[1]]||'Workspace';
  return <>
    <button ref={trigger} type="button" title="Help center" aria-label="Help center" aria-haspopup="dialog" onClick={()=>{link("");set(true)}}>
      <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.83Q12 12.25 12 14m0 2v2"/></svg>
    </button>
    {show&&createPortal(<dialog ref={ref} className="lr-dialog" aria-label="Help center" onCancel={e=>{if(e.target===e.currentTarget){e.preventDefault();dismiss()}}} onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(e.target===ref.current)dismiss()}}>
      <div className="lr-frame">
        <div className="lr-strip"><a href={guide?"/help#"+guide:"/help"} target="_blank" rel="noreferrer">Open help in a new tab ↗</a><button type="button" onClick={dismiss}>Close ×</button></div>
        <Suspense fallback={<p>Loading guides…</p>}><Learn embedded context={context} onGuide={link}/></Suspense>
      </div>
    </dialog>,document.body)}
  </>
}
