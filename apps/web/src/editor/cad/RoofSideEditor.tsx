import {useLayoutEffect,useState,type RefObject} from 'react';
import {metres} from './planCalibration';
import type {Dimension} from './planDimensions';
import {resizeRoofSide,sideDimension} from './roofSides';
import type {usePlanTrace} from './usePlanTrace';

type Props={
  edit:ReturnType<typeof usePlanTrace>;page:HTMLCanvasElement;scale:number;
  edge:number;select:(index:number)=>void;lengths:number[];lines:Dimension[];
  input:RefObject<HTMLInputElement>;value?:string;change:(text?:string)=>void;
};

export function RoofSideEditor({edit,page,scale,edge,select,lengths,lines,input,value,change}:Props){
  const [moveStart,move]=useState(false);
  useLayoutEffect(()=>{
    if(document.activeElement===input.current)input.current?.select();
  },[input,edge]);
  const roof=edit.draft.roof;
  const detected=sideDimension(roof[edge],roof[(edge+1)%roof.length],scale,lines);
  const adjustment=value===undefined?undefined:resizeRoofSide(roof,edge,Number(value)*100,scale,moveStart,page);
  function apply(){
    if(!adjustment?.roof)return;
    edit.resize(adjustment.roof);
    select(edge);
  }
  return <section className="rp-side-editor" aria-label="Roof side dimensions">
    <div><strong>Roof sides · {lengths.length}</strong>
      {edit.canUndoResize&&<button onClick={edit.undo}>Undo length</button>}
    </div>
    <small>Estimated from the roof outline. Click a length to edit it.</small>
    <select value={edge} aria-label="Roof edge" onChange={e=>select(Number(e.target.value))}>
      {lengths.map((length,i)=><option key={i} value={i}>Side {i+1} · {metres(length)}</option>)}
    </select>
    <div className="rp-pair">
      <label>Length (m)<input ref={input} type="number" aria-label="Roof side length (m)" min="0.001" step="any"
        value={value??(lengths[edge]/100).toFixed(3)} onChange={e=>change(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();apply();}
          if(e.key==='Escape'){e.preventDefault();change();}
        }}/></label>
      <label>Move end<select value={moveStart?'A':'B'} onChange={e=>move(e.target.value==='A')}>
        <option value="B">B · Keep A</option><option value="A">A · Keep B</option>
      </select></label>
    </div>
    {detected!==undefined&&<button onClick={()=>change(String(Number((detected/100).toFixed(4))))}>Use printed length · {metres(detected)}</button>}
    {adjustment?.error&&<small role="alert" className="rp-warning">{adjustment.error}</small>}
    <div className="rp-pair">
      <button className="rp-primary" disabled={!adjustment?.roof} onClick={apply}>Update side</button>
      <button disabled={value===undefined} onClick={()=>change()}>Reset value</button>
    </div>
    {value!==undefined&&<small>Update or reset this length to continue. Adjoining right angles move with the endpoint.</small>}
  </section>;
}
