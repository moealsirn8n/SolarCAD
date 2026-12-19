import {useLayoutEffect,useRef,useState} from 'react';
import type {Input,Result} from './transforms';
import type {Action} from './keys';

export type Prompt={action:Action;input:Input;preview:(values:number[])=>Result;commit:(result:Result,values:number[])=>boolean};
export function Exact({prompt,paint,close}:{prompt:Prompt;paint:(r?:Result)=>void;close:()=>void}){
  const {action,input}=prompt;
  const form=useRef<HTMLFormElement>(null);
  const [values,set]=useState(input.labels.map((_,i)=>input.values[i]?.toString()??''));
  const [error,fail]=useState('');
  function focus(i:number){form.current?.querySelectorAll('input')[i]?.select()}
  function numbers(){return values.map(v=>v.trim()?Number(v):NaN)}
  useLayoutEffect(()=>{form.current?.closest("dialog")?.showModal();focus(0)},[]);
  useLayoutEffect(()=>{
    try{paint(prompt.preview(numbers()));fail('')}catch(err){paint();fail((err as Error).message)}
  },[values]);
  return <dialog className="sc-exact-modal" onCancel={close}><form className="sc-exact" ref={form} onKeyDown={e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();close()}
    if(input.axes&&['x','y'].includes(e.key.toLowerCase())){e.preventDefault();focus(e.key.toLowerCase()==='x'?0:1)}
    if(input.axes&&e.key==='Tab'){e.preventDefault();focus(e.target===form.current?.querySelector('input')?1:0)}
  }} onSubmit={e=>{e.preventDefault();try{const v=numbers();if(prompt.commit(prompt.preview(v),v))close();else fail('Change rejected. Review the drawing constraints.')}catch(err){fail((err as Error).message)}}}>
    <strong>{action}</strong>{input.labels.map((label,i)=><label key={label}>{label}
      <input inputMode="decimal" value={values[i]} onChange={e=>set(values.map((v,j)=>i===j?e.target.value:v))}/></label>)}
    <button type="submit">Apply ↵</button><button type="button" onClick={close}>Cancel</button>
    <output>{error||'Preview · Enter applies · Esc cancels'}</output>
  </form></dialog>
}
