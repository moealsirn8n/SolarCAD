import {useState} from 'react';
import type {Drawing} from '../model';
import {defaultNumbering,panelLabels,type Numbering} from '../../../../api/src/drawings/numbering';

export function PanelLabels({drawing,apply,readOnly}:{drawing:Drawing;apply:(n?:Numbering)=>void;readOnly:boolean}){
  const [form,set]=useState(drawing.numbering??defaultNumbering);
  const valid=Number.isInteger(form.start)&&form.start>=0&&form.start<=99999&&/^[a-zA-Z0-9_-]{0,8}$/.test(form.prefix);
  const preview=valid?[...panelLabels(drawing.panels.slice(0,3),form).values()].join(' · '):'Check prefix and starting number';
  return <details className="cad-labels"><summary>Panel numbering</summary>
    <label>Label prefix<input value={form.prefix} maxLength={8} onChange={e=>set({...form,prefix:e.target.value})} placeholder="P"/></label>
    <div><label>Start at<input type="number" value={Number.isNaN(form.start)?'':form.start} min={0} max={99999}
      onChange={e=>set({...form,start:e.target.valueAsNumber})}/></label>
      <label>Digits<select value={form.digits} onChange={e=>set({...form,digits:Number(e.target.value)})}>
        {[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label></div>
    <label>Numbering order<select value={form.order} onChange={e=>set({...form,order:e.target.value as Numbering['order']})}>
      <option value="Drawing">Drawing order</option><option value="Rows">Rows · top down</option><option value="Columns">Columns · left to right</option></select></label>
    <p>{preview}</p><small>Rows and columns update with panel positions. Wiring order stays fixed.</small>
    <div><button disabled={readOnly||!valid} onClick={()=>apply(form)}>Apply numbering</button>
      <button disabled={readOnly} onClick={()=>{set(defaultNumbering);apply();}}>Reset labels</button></div>
  </details>;
}
