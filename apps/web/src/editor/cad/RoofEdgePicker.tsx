import {metres,roofEdges,type WallLevel} from './roofWalls';

export function RoofSelector({levels,level,choose}:{levels:WallLevel[];level:WallLevel;choose:(id:string)=>void}){
  if(levels.length===1)return <b>Main roof</b>;
  if(levels.length===2&&levels[1].label.startsWith('Top roof'))return <>
    <div className="feature-fields" role="group" aria-label="Roof level">
      {levels.map((l,i)=><button type="button" key={l.id} aria-pressed={l.id===level.id} onClick={()=>choose(l.id)}>
        {i?'Top roof':'Main roof'}
      </button>)}
    </div>
    {level.id!=='deck'&&<small>{level.label} · +{metres(level.z*100)}</small>}
  </>;
  return <label>Roof level<select value={level.id} onChange={e=>choose(e.target.value)}>
    {levels.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}
  </select></label>;
}

export function RoofEdgePicker({level,edges,pick,single=false}:{level:WallLevel;edges:number[];pick:(next:number[])=>void;single?:boolean}){
  const sides=roofEdges(level);
  return <>
    {!single&&<div className="feature-fields">
      <button type="button" onClick={()=>pick(sides.map(s=>s.i))}>All edges</button>
      <button type="button" disabled={!edges.length} onClick={()=>pick([])}>Clear edges</button>
    </div>}
    <div className="roof-edge-list" role="group" aria-label="Roof edges">
      {sides.map(({i,label,length})=><label key={i} className="wall-check">
        <input type={single?'radio':'checkbox'} name={single?'roof-side':undefined} checked={edges.includes(i)}
          onChange={e=>pick(single?[i]:e.target.checked?[...edges,i]:edges.filter(j=>j!==i))}/>
        {level.rectangle?(i+1)+' · ':''}{label}<span>{metres(length)}</span>
      </label>)}
    </div>
  </>;
}
