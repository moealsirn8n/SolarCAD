import {scopedFetch} from '../../session';
import type {Model} from '../../../../api/src/catalog';
import {currentModels} from '../../projects/EquipmentFilters';
import {useEffect,useState} from 'react';
import {Workflow} from '../Workflow';
import type {Drawing,Circuit} from '../model';
import {newCircuit} from './wiring';

export function OptimizerDesk({d,selected,close,change}:{d:Drawing;selected:string[];close:()=>void;change:(d:Drawing)=>boolean}){
  const taken=new Set(d.strings.flatMap(s=>s.panels));
  const numbers=new Map(d.panels.map((p,i)=>[p.id,i+1]));
  const free=selected.filter(id=>numbers.has(id)&&!taken.has(id));
  const [target,pick]=useState(d.strings.find(s=>s.id===selected[0]||s.panels.includes(selected[0]))?.id??(free.length?'new':'all'));
  const current=d.strings.find(s=>s.id===target);
  const profile=d.equipment;
  const [model,name]=useState(current?.optimizers?.model??profile?.optimizerModel??d.engineering?.equipment.find(a=>a.kind==='Optimizer')?.name??'');
  const [standby,voltage]=useState(String(current?.optimizers?.standbyV??''));
  const [library,load]=useState<Model[]>([]);
  useEffect(()=>{
    let live=true;
    scopedFetch('/api/v1/catalog').then(r=>r.json()).then(({models})=>{
      if(live)load(currentModels(models).filter(m=>!m.retired&&m.data.kind==='Optimizer'));
    }).catch(()=>{if(live)load([])});
    return ()=>{live=false};
  },[]);
  const label=(m:Model)=>m.data.manufacturer+' '+m.data.model;
  const spec=library.find(m=>label(m)===model)?.data;
  const operating=spec?.kind==='Optimizer'?spec.maxInputA:undefined;
  const [size,setSize]=useState(profile?.modulesPerOptimizer===2?2:1);
  const [manual,toggle]=useState(false);
  const [groups,set]=useState<string[][]>([]);
  const rows=target==='new'?[newCircuit(d.strings,free)]:current?[current]:d.strings.filter(s=>!s.optimizers);
  const fixed=profile?.modulesPerOptimizer;
  const preview=rows.map(s=>({...s,optimizers:{standbyV:standby?Number(standby):undefined,model:model.trim(),groups:manual?groups:
    Array.from({length:Math.ceil(s.panels.length/size)},(_,i)=>s.panels.slice(i*size,i*size+size))}}));
  const units=preview.flatMap(s=>s.optimizers.groups);
  const incomplete=preview.some(s=>!s.panels.length||s.optimizers.groups.flat().length!==s.panels.length)||
    units.some(g=>g.length!==(fixed??(manual?g.length:size)));
  const count=groups.flat().length;
  const remaining=(rows[0]?.panels.length??0)-count;
  function append(n:number){set([...groups,rows[0].panels.slice(count,count+n)]);}
  function apply(remove=false){
    const updates=new Map<string,Circuit>(preview.map(s=>[s.id,remove?{...s,optimizers:undefined}:s]));
    const strings=target==='new'?[...d.strings,...preview]:d.strings.map(s=>updates.get(s.id)??s);
    if(change({...d,strings}))close();
  }
  return <Workflow title="Optimizers" close={close} footer={<>
    {current?.optimizers&&<button onClick={()=>apply(true)}>Remove plan only</button>}
    <button className="primary" disabled={!!standby&&!(Number(standby)>=.001&&Number(standby)<=100000)||!model.trim()||!units.length||incomplete||target==='new'&&(free.length>500||d.strings.length>=100)}
      onClick={()=>apply()}>{current?.optimizers?'Replace plan':target==='new'?'Create unconnected string & place':'Apply optimizer plan'}</button></>}>
    <p>Draft wiring · Each gold marker sits on the first panel of its group. Outputs follow string order. Existing inverter links and cable bends stay unchanged.</p>
    <label>String to optimize <select value={target} onChange={e=>{
      pick(e.target.value);set([]);toggle(false);
      const saved=d.strings.find(s=>s.id===e.target.value)?.optimizers;
      if(saved){name(saved.model);voltage(String(saved.standbyV??""));}
    }}>
      <option value="all">All strings without plans</option>
      {d.strings.map(s=><option key={s.id} value={s.id}>{s.name} · {s.panels.length} panels {s.optimizers?'· '+s.optimizers.model:''}</option>)}
      {!!free.length&&<option value="new">New string · {free.length} selected unassigned panels</option>}
    </select></label>
    <label>Optimizer model <input list="op-models" maxLength={210} placeholder="Manufacturer and model" value={model} onChange={e=>{name(e.target.value);const data=library.find(m=>label(m)===e.target.value)?.data;voltage(String(data?.kind==='Optimizer'?data.standbyV??'':''));}}/></label>
    <label>Standby output (V) <input type="number" min=".001" step="any" placeholder="Optional per optimizer" value={standby} onChange={e=>voltage(e.target.value)}/></label>
    {operating&&d.ratings&&d.ratings.imp>operating&&<p role="alert">Review input current · Module Imp {d.ratings.imp} A exceeds {operating} A continuous. Check manufacturer limits.</p>}
    <datalist id="op-models">{library.map(m=><option key={m.id}>{label(m)}</option>)}{d.engineering?.equipment.filter(a=>a.kind==='Optimizer').map(a=><option key={a.id}>{a.name}</option>)}</datalist>
    <p><button aria-pressed={!manual} onClick={()=>toggle(false)}>Automatic</button> <button disabled={target==='all'} aria-pressed={manual} onClick={()=>toggle(true)}>Manual</button></p>
    {manual?<div>Next input · {remaining} remaining
      <button disabled={remaining<1} onClick={()=>append(1)}>Use next panel</button>
      <button disabled={remaining<2} onClick={()=>append(2)}>Pair next two</button>
      <button disabled={!count} onClick={()=>set(groups.slice(0,-1))}>Undo group</button></div>:
      <label>Panels per optimizer <select value={size} onChange={e=>setSize(Number(e.target.value))}><option>1</option><option>2</option></select></label>}
    {!rows.length&&<p>Choose a string or select unassigned panels in wiring order before opening Optimizers.</p>}
    <h3>Preview · {units.length} optimizers</h3>
    {preview.map(s=><section key={s.name}><strong>{s.name}</strong> · {s.optimizers.groups.length} optimizers
      {!!standby&&!incomplete&&<> · {s.optimizers.groups.length} × {standby} V = <b>{+(s.optimizers.groups.length*Number(standby)).toFixed(3)} V nominal standby only</b></>}
      <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:10}}>
      {s.optimizers.groups.map((g,i)=><span key={i} style={{padding:8,border:'1px solid #ca922b',borderRadius:6}}>
        {g.map(id=>'P'+numbers.get(id)).join(' + ')} → OP{i+1}</span>)}
      {manual&&s.panels.slice(count).map(id=><span key={id}>P{numbers.get(id)}</span>)}
      → {s.inverter?'Existing inverter':'Unconnected'}</div></section>)}
    {incomplete&&<p role="alert">Finish every group within its string. {fixed?'Profile requires '+fixed+' per optimizer.':'For odd counts use Manual only if single inputs are permitted.'}</p>}
    <p>Gold links show output order. Cyan links show paired inputs. Not verified · Confirm exact model, input limits, permitted grouping and string output with the manufacturer. Plan symbols are schematic. Schedule devices separately in Trace circuits.</p>
  </Workflow>;
}
