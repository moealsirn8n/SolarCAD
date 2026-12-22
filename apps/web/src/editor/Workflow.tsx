import {useEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import './workflow.css';

export function Workflow({title,close,children,footer}:{title:string;close:()=>void;children:ReactNode;footer:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return createPortal(<dialog ref={ref} className="cad-flow" aria-label={title}
    onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>{title}</strong><button aria-label="Close" onClick={close}>×</button></header>
    <article>{children}</article><footer><button onClick={close}>Cancel</button>{footer}</footer>
  </dialog>,document.body);
}
