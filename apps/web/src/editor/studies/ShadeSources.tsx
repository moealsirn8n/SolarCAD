import type {Scene} from '../../../../api/src/drawings/solar';
import {panelLabels} from '../../../../api/src/drawings/numbering';
import type {Drawing} from '../model';

export function ShadeSources({model,d,casters,selected,daylight,obstacles,focus}:{
  model:Scene;d:Drawing;casters:Map<string,Map<string,number>>;selected:string[];daylight:boolean;obstacles:boolean;focus:(ids:string[])=>void
}){
  const labels=panelLabels(d.panels,d.numbering);
  const names=new Map([...model.panels,...model.solids].map(p=>[p.id,labels.get(p.id)??p.name]));
  const ids=[...casters.keys()];
  const current=selected.find(id=>labels.has(id))??ids[0];
  const sources=[...casters.get(current)??[]].sort((a,b)=>b[1]-a[1]);
  return <section className="shade-detail" aria-label="Shade sources">
    <strong>What casts this shade?</strong>
    {!obstacles&&<small>Obstacles and parapets excluded.</small>}
    {!daylight?<p>Choose a daylight hour.</p>:!ids.length?<p>No beam shade at this time.</p>:<>
      <label>Shaded panels ({ids.length})
        <select value={current} onChange={e=>focus([e.target.value])}>
          {!casters.has(current)&&<option value={current}>{names.get(current)} · Clear</option>}
          {ids.map(id=><option key={id} value={id}>{names.get(id)} · {[...casters.get(id)!.values()].reduce((a,b)=>a+b,0)*4}%</option>)}
        </select>
      </label>
      <button onClick={()=>focus([current])}>Focus panel</button>
      {!!sources.length&&<small>Share of panel area at this time. Select a source to see both.</small>}
      {sources.map(([id,count])=><button key={id} onClick={()=>focus([current,id])}>{names.get(id)} · {count*4}%</button>)}
    </>}
  </section>;
}
