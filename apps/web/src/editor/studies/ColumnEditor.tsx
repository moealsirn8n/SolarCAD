import {useState} from 'react';
import type {Drawing} from '../model';
import {type FramePosts,setFrameColumnHeights} from './columnHeights';

type Props={drawing:Drawing;targets:FramePosts[];disabled:boolean;change:(d:Drawing)=>boolean};
const cm=(value:number)=>+value.toFixed(2);

export function ColumnEditor({drawing,targets,disabled,change}:Props){
  const [error,fail]=useState('');
  const count=targets.reduce((total,{posts})=>total+posts.count,0);
  if(!count)return null;
  const multi=targets.length>1;
  const ready=targets.every(({frame})=>frame.plane);
  const sloped=drawing.roof.regions?.some(r=>r.kind==='Roof face');
  const missing=targets.find(({posts})=>!posts.count);
  const common=(side:'low'|'high')=>{
    const values=targets.map(({posts})=>cm(posts[side]));
    return values.every(v=>v===values[0])?values[0]:'';
  };
  const low=common('low'),high=common('high');
  const summary=low===''||high===''?'Mixed heights':low+'–'+high+' cm';
  return <details className="column-editor" open={ready}>
    <summary>{count} columns · {summary}</summary>
    {ready&&!sloped&&!missing?<form onSubmit={e=>{
      e.preventDefault();
      if(disabled)return;
      const fields=new FormData(e.currentTarget);
      try{
        const next=setFrameColumnHeights(drawing,targets,Number(fields.get('low')),Number(fields.get('high')));
        if(change(next))fail('');
      }catch(err){fail((err as Error).message);}
    }}>
      {multi&&<small>Applies to {targets.length} frames. Each keeps its facing and adjusts its tilt to match these lengths.</small>}
      <div className="sun-pair">
        <label>Short column (cm)<input type="number" name="low" min=".01" step="any" required disabled={disabled}
          placeholder={low===''?'Mixed':undefined} defaultValue={low}/></label>
        <label>Long column (cm)<input type="number" name="high" min=".01" step="any" required disabled={disabled}
          placeholder={high===''?'Mixed':undefined} defaultValue={high}/></label>
      </div>
      <button className={multi?'sun-primary':undefined} disabled={disabled}>Apply column heights</button>
      {!multi&&<small>Sets full tilt and low edge. Intermediate posts follow the plane. Choose the low edge in plan view to change direction.</small>}
      {error&&<p role="alert">{error}</p>}
    </form>:<small>{sloped?'Use low-edge height on a sloped roof.':missing?'No columns measured for '+missing.frame.name+'.':
      'Choose One structure to set short and long column lengths.'}</small>}
  </details>;
}
