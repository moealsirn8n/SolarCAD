import {useMemo,useState} from 'react';
import {jacketPalette} from '../../../../api/src/drawings/passages';
import {cableSpec,jacketInk,withSpec} from '../electrical/cableSpecs';
import type {Drawing} from '../model';
import {cableSchedule,jacketDefaults,type CableRow} from './cableSchedule';

type Props={d:Drawing;change:(d:Drawing)=>boolean;focus:string};
export function CableProperties(props:Props){
  const [open,toggle]=useState(false);
  return <details onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Individual cable settings</summary>
    {open&&<Picker key={props.focus} {...props}/>}
  </details>;
}

function Picker({d,change,focus}:Props){
  const rows=useMemo(()=>cableSchedule(d),[d]);
  const [key,pick]=useState(focus);
  const all=[...rows.leads,...rows.outputs,...rows.earth,...rows.jumpers];
  const r=all.find(v=>v.key===key)??all[0];
  if(!r)return <small>Route a cable to set its size and colour.</small>;
  function group(label:string,items:CableRow[]){
    return items.length?<optgroup label={label}>{items.map(v=><option key={v.key} value={v.key}>
      {v.name} · {v.area} mm² · {v.color??jacketDefaults[v.kind]}
    </option>)}</optgroup>:null;
  }
  return <>
    <label>Cable<select aria-label="Individual cable" value={r.key} onChange={e=>pick(e.target.value)}>
      {group('DC leads',rows.leads)}{group('Combiner outputs',rows.outputs)}
      {group('Earth sections',rows.earth)}{group('Panel links',rows.jumpers)}
    </select></label>
    <small style={{display:'block',overflowWrap:'anywhere'}}>{r.from} → {r.to}</small>
    <Editor key={r.key+JSON.stringify(cableSpec(d,r.key))} r={r} d={d} change={change}/>
  </>;
}

function Editor({r,d,change}:{r:CableRow;d:Drawing;change:Props['change']}){
  const saved=cableSpec(d,r.key);
  const [area,setArea]=useState(String(saved?.area??''));
  const [color,setColor]=useState(saved?.color??'');
  const [od,setOD]=useState(String(saved?.od??''));
  const [error,fail]=useState('');
  const size=Number(area)||r.defaultArea;
  const dirty=area!==String(saved?.area??'')||color!==(saved?.color??'')||od!==String(saved?.od??'');
  const custom=color.startsWith('#');
  const ink=jacketInk(color||jacketDefaults[r.kind]);
  function apply(reset=false){
    if(!reset&&od&&Math.PI*Number(od)**2/4<size)return fail('Check the insulated outside diameter for this conductor.');
    const next=withSpec(d,reset?{key:r.key}:{key:r.key,area:area?Number(area):undefined,color:color||undefined,od:od?Number(od):undefined});
    if(change(next))fail('');else fail('Cannot update this drawing. Check the edit lock.');
  }
  return <form onSubmit={e=>{e.preventDefault();apply();}}>
    <fieldset><legend>Conductor and jacket</legend>
      <label>Size (mm²)<input aria-label="Cable size (mm²)" type="number" min=".01" max="2500" step="any"
        placeholder={String(r.defaultArea)} value={area} onChange={e=>{setArea(e.target.value);setOD('');}}/></label>
      <label>Outside Ø (mm)<input aria-label="Cable outside diameter (mm)" type="number" min=".1" max="200" step="any"
        placeholder={size===4||size===6?'Default':'Datasheet'} value={od} onChange={e=>setOD(e.target.value)}/></label>
      <small>Leave size blank to use {r.defaultArea} mm². Enter insulated diameter for sleeve sizing{size===4||size===6?' or use the drawing estimate':''}.</small>
    </fieldset>
    <label>Jacket colour<select aria-label="Cable colour" value={custom?'Custom':color}
      onChange={e=>setColor(e.target.value==='Custom'?ink.toUpperCase():e.target.value)}>
      <option value="">Default · {jacketDefaults[r.kind]}</option>
      {Object.keys(jacketPalette).map(v=><option key={v}>{v}</option>)}<option>Custom</option>
    </select></label>
    {custom?<input aria-label="Custom cable colour" type="color" value={color} onChange={e=>setColor(e.target.value.toUpperCase())}/>:
      <div style={{height:5,borderRadius:3,background:color==='Green / yellow'||!color&&r.kind==='earth'?'repeating-linear-gradient(120deg,#00bc62 0 10px,#ffea14 10px 20px)':ink}}/>}
    <small>Updates the drawing, sleeve estimate and schedules. Engineering checks use the conductor assigned in Engineering.</small>
    <button type="submit" disabled={!dirty}>Apply to cable</button>
    {saved&&<button type="button" onClick={()=>apply(true)}>Reset cable settings</button>}
    {error&&<small role="alert">{error}</small>}
  </form>;
}
