import {lazy,Suspense,useState} from 'react';
import type {Account} from '../session';
import type {Model} from '../../../api/src/catalog';
import {specifications,specValue} from './EquipmentFields';

const DrawingCheck=lazy(()=>import('./DrawingCheck'));

export function useFavorites(user:Account,kind:'projects'|'equipment'){
  const key=['sc.favorites',user.id,user.org,user.active,kind].join('.');
  const [ids,set]=useState<Set<string>>(()=>{
    try{return new Set(JSON.parse(localStorage.getItem(key)??'[]'));}catch{return new Set();}
  });
  const [only,filter]=useState(false);
  function mark(id:string,name:string){
    const active=ids.has(id);
    const label=(active?'Remove from favorites · ':'Add to favorites · ')+name;
    return <button className="favorite" type="button" title={label} aria-label={label} aria-pressed={active} onClick={()=>{
      const next=new Set(ids);
      if(active)next.delete(id);else next.add(id);
      set(next);
      if(!next.size)filter(false);
      try{localStorage.setItem(key,JSON.stringify([...next]));}catch{/* Session only. */}
    }}>{active?'★':'☆'}</button>;
  }
  const button=<button type="button" aria-pressed={only} onClick={()=>filter(!only)}>★ Favorites</button>;
  return {mark,button,include:(id:string)=>!only||ids.has(id),only};
}

export function useShortlist(models:Model[],user:Account){
  const favorites=useFavorites(user,'equipment');
  const [list,set]=useState<string[]>([]);
  const [different,filter]=useState(false);
  const [check,screen]=useState(false);
  const picked=models.filter(m=>list.includes(m.id)&&!m.retired);
  const kind=picked[0]?.data.kind;
  const fields=kind?specifications(kind):[];
  if(kind==='inverter')fields.push({key:'hybrid',label:'Inverter type'},{key:'mpptInputs',label:'String inputs per MPPT'});
  function actions(m:Model){
    if(m.retired)return null;
    const selected=list.includes(m.id);
    return <div className="actions">
      {favorites.mark(m.id,m.data.manufacturer+' '+m.data.model)}
      <button type="button" aria-pressed={selected} disabled={!selected&&(picked.length>=4||!!kind&&m.data.kind!==kind)}
        onClick={()=>set(selected?list.filter(id=>id!==m.id):[...list,m.id])}>Compare</button>
    </div>;
  }
  const comparison=!!picked.length&&<div className="shortlist">
    <div className="bar"><b>{picked.length} of 4 · Choose models of the same type</b><button type="button" onClick={()=>set([])}>Clear comparison</button></div>
    {picked.length>1&&<>
      <label className="inline"><input type="checkbox" checked={different} onChange={e=>filter(e.target.checked)}/> Only show differences</label>
      <div className="scroll"><table><thead><tr><th>Specification</th>{picked.map(m=>
        <th key={m.id}><a href={'/catalog/'+m.id}>{m.data.manufacturer} {m.data.model} · R{m.version}</a></th>)}</tr></thead>
        <tbody>{fields.map(({key,label})=>{
          const values=picked.map(m=>specValue(m.data,key));
          const changed=new Set(values).size>1;
          return (!different||changed)&&<tr key={key} className={changed?'changed':''}><th>{label}</th>
            {values.map((v,i)=><td key={picked[i].id}>{v??'—'}</td>)}</tr>;
        })}</tbody></table></div></>}
    {(kind==='module'||kind==='inverter')&&<>
      <button type="button" aria-expanded={check} onClick={()=>screen(!check)}>{check?'Close engineering check':'Check against drawing'}</button>
      {check&&<Suspense fallback={<p>Loading checks…</p>}><DrawingCheck models={picked}/></Suspense>}
    </>}
  </div>;
  return {actions,comparison,favorites};
}
