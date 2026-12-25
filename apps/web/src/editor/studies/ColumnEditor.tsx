import {useState} from 'react';
import type {Drawing} from '../model';
import {columnSides,type FramePosts,setFrameColumnHeights} from './columnHeights';

type Props={drawing:Drawing;targets:FramePosts[];disabled:boolean;change:(d:Drawing)=>boolean};
const cm=(value:number)=>+value.toFixed(2);

export function ColumnEditor({drawing,targets,disabled,change}:Props){
  const [error,fail]=useState('');
  const count=targets.reduce((total,{posts})=>total+posts.count,0);
  const multi=targets.length>1;
  const ready=targets.every(({frame})=>frame.plane);
  const issue=targets.find(t=>t.posts.issue)?.posts.issue;
  const {posts,frame}=targets[0];
  const sides=columnSides(drawing,frame);
  const [mode,choose]=useState('heights');
  const [short,setShort]=useState(String(cm(posts.low)));
  const [long,setLong]=useState(String(cm(posts.high)));
  const [angle,setAngle]=useState(String(+frame.tilt.toFixed(4)));
  const [shift,setShift]=useState('0');
  if(!count)return null;
  const missing=targets.find(({posts})=>!posts.count);
  const common=(side:'low'|'high')=>{
    const values=targets.map(({posts})=>cm(posts[side]));
    return values.every(v=>v===values[0])?values[0]:'';
  };
  const low=common('low'),high=common('high');
  const summary=low===''||high===''?'Mixed heights':low+'–'+high+' cm';
  return <details className="column-editor" open={ready}>
    <summary>{count} columns · {summary}</summary>
    {ready&&!issue&&!missing?<form onSubmit={e=>{
      e.preventDefault();
      if(disabled)return;
      const fields=new FormData(e.currentTarget);
      try{
        let a=Number(fields.get('low')),b=Number(fields.get('high'));
        if(mode==='tilt'){
          const rise=posts.span*Math.sin(Number(angle)*Math.PI/180);
          a=Number(sides[0]==='Back'?long:short)-(sides[0]==='Back'?rise:0);
          b=a+rise;
        }else if(mode==='shift'){
          a=posts.low+Number(shift);b=posts.high+Number(shift);
        }
        const next=setFrameColumnHeights(drawing,targets,a,b);
        if(change(next))fail('');
      }catch(err){fail((err as Error).message);}
    }}>
      {multi&&<small>Applies to {targets.length} frames. Each keeps its facing and adjusts its tilt to match these lengths.</small>}
      {!multi&&<fieldset disabled={disabled} style={{border:0,padding:0,margin:0,minWidth:0}}>
        <label>Adjust supports<select value={mode} onChange={e=>{choose(e.target.value);fail('');}}>
          <option value="heights">By heights</option>
          <option value="tilt">By tilt</option>
          <option value="shift">Raise / lower</option>
        </select></label>
        {mode==='tilt'&&<div className="sun-pair">
          <label>Front (cm)<input type="number" min=".01" step="any" required value={sides[0]==='Back'?long:short}
            onChange={e=>(sides[0]==='Back'?setLong:setShort)(e.target.value)}/></label>
          <label>Tilt (°)<input type="number" min="0" max="90" step="any" required value={angle} onChange={e=>setAngle(e.target.value)}/></label>
        </div>}
        {mode==='shift'&&<label>Change in height (cm)<input type="number" required step="any" value={shift} onChange={e=>setShift(e.target.value)}/></label>}
        {mode==='heights'&&<div className="sun-pair">
          <label>{sides[0]} · low (cm)<input aria-label="Short column (cm)" name="low" type="number" min=".01" step="any" required value={short} onChange={e=>setShort(e.target.value)}/></label>
          <label>{sides[1]} · high (cm)<input aria-label="Long column (cm)" name="high" type="number" min=".01" step="any" required value={long} onChange={e=>setLong(e.target.value)}/></label>
        </div>}
        <small>{mode==='shift'?'Positive raises, negative lowers. Tilt stays fixed.':mode==='tilt'?
          'Back · '+cm(Number(sides[0]==='Back'?long:short)+(sides[0]==='Back'?-1:1)*posts.span*Math.sin(Number(angle)*Math.PI/180))+' cm':
          Number(long)>=Number(short)&&Number(long)-Number(short)<=posts.span&&posts.span>0?
          'Tilt · '+cm(Math.asin((Number(long)-Number(short))/posts.span)*180/Math.PI)+'°':'Check lengths or reverse the low edge.'}</small>
      </fieldset>}
      {multi&&<div className="sun-pair">
        <label>Short column (cm)<input type="number" name="low" min=".01" step="any" required disabled={disabled}
          placeholder={low===''?'Mixed':undefined} defaultValue={low}/></label>
        <label>Long column (cm)<input type="number" name="high" min=".01" step="any" required disabled={disabled}
          placeholder={high===''?'Mixed':undefined} defaultValue={high}/></label>
      </div>}
      <button className={multi?'sun-primary':undefined} disabled={disabled}>Apply column heights</button>

      {error&&<p role="alert">{error}</p>}
    </form>:<small>{issue|| (missing?'No columns measured for '+missing.frame.name+'.':
      'Choose One structure to set short and long column lengths.')}</small>}
  </details>;
}
