import {useState} from 'react';
import type {Drawing,Structure} from '../model';
import {type measurePosts,setColumnHeights} from './columnHeights';

type Props={drawing:Drawing;frame?:Structure;posts:ReturnType<typeof measurePosts>;disabled:boolean;change:(d:Drawing)=>boolean};
const cm=(value:number)=>+value.toFixed(2);
export function ColumnEditor({drawing,frame,posts,disabled,change}:Props){
  const [error,fail]=useState('');
  if(!posts.count)return null;
  const editable=frame?.plane&&!drawing.roof.regions?.some(r=>r.kind==='Roof face');
  return <details className="column-editor" open={!!frame?.plane}>
    <summary>{posts.count} columns · {cm(posts.low)}–{cm(posts.high)} cm</summary>
    {editable?<form onSubmit={e=>{
      e.preventDefault();
      if(!frame||disabled)return;
      const fields=new FormData(e.currentTarget);
      try{
        const next=setColumnHeights(drawing,frame,posts,Number(fields.get('low')),Number(fields.get('high')));
        if(change(next))fail('');
      }catch(err){fail((err as Error).message);}
    }}>
      <div className="sun-pair"><label>Short column (cm)<input type="number" name="low" min=".01" step="any" required disabled={disabled} defaultValue={cm(posts.low)}/></label>
        <label>Long column (cm)<input type="number" name="high" min=".01" step="any" required disabled={disabled} defaultValue={cm(posts.high)}/></label></div>
      <button disabled={disabled}>Apply column heights</button>
      <small>Sets full tilt and low edge. Intermediate posts follow the plane. Use Front or Back to swap ends.</small>
      {error&&<p role="alert">{error}</p>}
    </form>:<small>Lengths from roof to rail. Adjust low-edge height to move the supports. On a flat deck, choose One structure to set both lengths.</small>}
  </details>;
}
