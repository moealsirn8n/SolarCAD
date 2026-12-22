import {useState} from 'react';
import {endGaps,faceDirection,validGap,type Face,type GapEntry} from './endGaps';
import './wallPosition.css';

type Props={face:Face;width:number;along:number;entry?:GapEntry;margin?:number;
  setGap:(g:GapEntry)=>void;move:(cm:number)=>void};

export function WallPosition({face,width,along,entry,margin=0,setGap,move}:Props){
  const [unit,units]=useState<'m'|'cm'>(entry?.unit??'m');
  const gaps=endGaps(face,width,along),length=face.length*100;
  const min=width/2+margin,max=length-min;
  const format=(cm:number)=>+(cm/(unit==='m'?100:1)).toFixed(unit==='m'?4:2);
  const left=faceDirection(face)>0;
  const limit=Math.max(min,max);
  return <div className="wall-position">
    <div className="wall-gap-head"><b>Wall end gaps</b>
      <select aria-label="Wall gap units" value={unit} onChange={e=>units(e.target.value==='m'?'m':'cm')}>
        <option value="m">m</option><option value="cm">cm</option>
      </select>
    </div>
    <small>Facing the wall, enter either edge gap.</small>
    <div className="wall-ends">{(['left','right'] as const).map(side=>
      <label key={side}>{side==='left'?'Left':'Right'} gap ({unit})
        <input type="number" data-wall-gap={side} step="any" required inputMode="decimal"
          value={entry?.side===side&&entry.unit===unit?entry.value:format(gaps[side])}
          onChange={e=>setGap({side,value:e.target.value,unit})}/>
      </label>)}</div>
    {max<min?<small role="alert">The case does not fit on this face.</small>:
      !validGap(face,width,entry,margin)&&<small role="alert">Enter a gap from {format(margin)} to {format(length-width-margin)} {unit}.</small>}
    <label>Slide along wall<input type="range" min={min} max={limit} step="any" disabled={max<=min}
      value={left?along:length-along} onChange={e=>{
        const v=Math.max(min,Math.min(limit,+(+e.target.value).toFixed(3)));
        move(left?v:length-v);
      }}/></label>
    <button type="button" onClick={()=>move(length/2)}>Centre on wall</button>
  </div>;
}
