import {useMemo} from 'react';
import type {Drawing} from '../model';
import type {Wiring} from './useWiring';
import {panelLabels} from '../../../../api/src/drawings/numbering';

export function SeriesTools({drawing,wire:w,start,readOnly}:{drawing:Drawing;wire:Wiring;start:()=>void;readOnly:boolean}){
  const labels=useMemo(()=>panelLabels(drawing.panels,drawing.numbering),[drawing.panels,drawing.numbering]);
  const s=w.current;
  if(!s||s.panels.length<2)return null;
  const saved=s.jumpers?.find(j=>j.from===w.link);
  return <section className="series-tools">
    <label>Panel-to-panel cable<select value={w.link??''} onChange={e=>w.pickLink(e.target.value)}>
      <option value="">All series cables</option>
      {s.panels.slice(0,-1).map((id,i)=><option key={id} value={id}>{labels.get(id)} + → {labels.get(s.panels[i+1])} −{s.jumpers?.some(j=>j.from===id)?' · Edited':''}</option>)}
    </select></label>
    <div><button disabled={readOnly} onClick={()=>{if(!w.link)w.pickLink(s.panels[0]);start();}}>Edit series cable</button>
      <button disabled={readOnly||!saved} onClick={()=>saved&&w.jumperRoute(s,saved.from,saved.to,[])}>Reset series cable</button></div>
    {w.link&&<small>Drag the round grips to move a segment. Double-click a square bend to remove it.</small>}
  </section>;
}
