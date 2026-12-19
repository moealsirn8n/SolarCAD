import {useState,type ReactNode} from 'react';
import type {Model} from '../../../api/src/catalog';
import {typeLabel} from '../../../api/src/projects/equipment-types';
import {rating} from './EquipmentFields';
import {Datasheet,Thumbnail} from './EquipmentMedia';

export function useEquipmentView(scope:'admin'|'workspace'){
  const pref='sc.equipment.'+scope+'.view';
  const [cards,toggle]=useState(()=>localStorage.getItem(pref)!=='list');
  const switcher=<div className="eq-view" role="group" aria-label="Equipment view">
    {['Cards','List'].map((label,i)=><button type="button" key={label} aria-pressed={cards===(i===0)}
      onClick={()=>{toggle(i===0);localStorage.setItem(pref,label.toLowerCase());}}>
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d={i?'M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10':'M2 2h4v4H2zm8 0h4v4h-4zM2 10h4v4H2zm8 0h4v4h-4z'}/>
      </svg>{label}</button>)}
  </div>;
  return {cards,switcher};
}

export function EquipmentCard({model,scope,children}:{model:Pick<Model,'data'|'id'|'media'|'version'>;scope:string;children?:ReactNode}){
  const {data,media,id,version}=model;
  const value=rating(data);
  return <article className="eq-card" aria-label={data.manufacturer+' '+data.model}>
    <div className="eq-photo"><Thumbnail kind={data.kind} file={media?.thumbnail}/></div>
    <div className="eq-caption">
      <div className="eq-kind"><span>{typeLabel(data.kind,data.kind==='inverter'&&data.hybrid)}</span>{value!=='—'&&<strong>{value}</strong>}</div>
      <a className="record-link" href={'/catalog/'+id+'?revision='+version}>
        <small>{data.manufacturer}</small><b>{data.model}</b>
      </a>
      <div className="eq-reference"><small>{scope} · R{version}</small><Datasheet file={media?.datasheet}/></div>
    </div>
    {children&&<div className="eq-actions">{children}</div>}
  </article>;
}
