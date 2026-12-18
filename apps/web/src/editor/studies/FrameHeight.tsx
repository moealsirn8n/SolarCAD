import {useEffect,useState,type MutableRefObject} from 'react';
import {maxMountHeight,minMountHeight,mountHeight} from '../../../../api/src/drawings/mounting';
import type {Drawing,Structure} from '../model';
import {useFrame} from '../cad/useFrame';

export type HeightPreview=MutableRefObject<((draft?:Drawing)=>void)|undefined>;

type Props={drawing:Drawing;frames:Structure[];disabled:boolean;preview:HeightPreview;change:(drawing:Drawing)=>boolean};

export function FrameHeight({drawing,frames,disabled,preview,change}:Props){
  const ids=new Set(frames.map(s=>s.id));
  const heights=frames.map(s=>mountHeight(s.kind,s.clearanceCm));
  const mixed=heights.some(h=>h!==heights[0]);
  const value=mixed?'':String(heights[0]);
  const [draft,set]=useState(value);
  const [invalid,flag]=useState(false);
  const frame=useFrame();
  const label=frames.length===1?frames[0].name:'Panel clearance';
  const max=Math.min(maxMountHeight,Math.max(300,Math.ceil(Math.max(...heights)/100)*100));
  const valid=(cm:number)=>cm>=minMountHeight&&cm<=maxMountHeight;
  function adjusted(clearanceCm?:number){
    return {...drawing,structures:drawing.structures?.map(s=>ids.has(s.id)?{...s,clearanceCm}:s)};
  }
  function cancel(){
    frame.clear();flag(false);set(value);preview.current?.();
  }
  function apply(cm?:number){
    frame.clear();
    if(cm!==undefined&&!valid(cm)){
      cancel();flag(!(mixed&&draft===''));return;
    }
    if(disabled||cm!==undefined&&!mixed&&cm===heights[0]){cancel();return;}
    if(!change(adjusted(cm)))cancel();
  }
  useEffect(()=>()=>preview.current?.(),[preview]);
  return <fieldset className="frame-height" disabled={disabled} onKeyDown={e=>{
    if(e.key==='Escape'){e.stopPropagation();e.preventDefault();cancel();}
  }}>
    <strong>{label}</strong>
    <label>Low-edge height (cm)
      <input type="number" min={minMountHeight} max={maxMountHeight} step="any" placeholder={mixed?'Mixed':''}
        value={draft} onChange={e=>{flag(false);set(e.target.value);}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}
        onBlur={e=>apply(e.target.valueAsNumber)}/>
    </label>
    {invalid&&<small role="alert">Use {minMountHeight}–{maxMountHeight} cm. Height unchanged.</small>}
    <input type="range" aria-label="Adjust structure height" min={minMountHeight} max={max} step={1}
      value={draft||heights[0]} onChange={e=>{
        const cm=e.target.valueAsNumber;
        set(String(cm));frame.paint(()=>preview.current?.(adjusted(cm)));
      }}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerUp={e=>apply(e.currentTarget.valueAsNumber)}
      onPointerCancel={cancel}
      onKeyUp={e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))apply(e.currentTarget.valueAsNumber);}}/>
    <div><small>{mixed?'Panel top above roof':'Above roof · whole frame'+(frames.length>1?'s':'')}</small>
      <button type="button" disabled={frames.every(s=>s.clearanceCm===undefined)} onClick={()=>apply()}>Reset height</button>
    </div>
  </fieldset>;
}
