import {mb,resources,units,type Usage} from '../../web/src/Billing';
import type {Organization} from './Editors';

export function capacity(org:Organization,limits:Usage=org.limits){
  return resources.map(key=>{
    const storage=key==='storage',raw=org.usage[key],limit=limits[key];
    const used=storage?mb(raw):raw;
    const max=storage?limit*1048576:limit;
    const percent=max?raw/max*100:raw?100:0;
    const state=raw>max?'Over limit':!max?'Excluded':raw===max?'At limit':percent>=80?'Near limit':'Available';
    return {key,label:units[key]+(storage?' (MB)':key==='api'?' / month':''),used,limit,percent,state};
  });
}
export function pressure(org:Organization){
  const items=capacity(org);
  return ['Over limit','At limit','Near limit'].find(value=>items.some(i=>i.state===value))??'Within limits';
}

export function OrganizationLimits({org,proposed}:{org:Organization;proposed?:Usage}){
  const items=capacity(org,proposed);
  const exceeded=items.filter(r=>r.state==='Over limit');
  return <section className="quota-review">
    <h3>{proposed?'Plan impact':'Current usage'}</h3>
    {proposed&&<p className={exceeded.length?'op-alert':''}>{exceeded.length?
      'Usage exceeds the proposed limits for '+exceeded.map(r=>r.label).join(', ')+'. Check capacity before switching.':
      'Current usage fits the proposed limits.'}</p>}
    {items.map(({key,label,used,limit,percent,state})=>
      <div key={key}><span>{label}</span>
        <b>{used.toLocaleString()} / {limit.toLocaleString()}</b>
        <progress max={100} value={Math.min(100,percent)} aria-label={label}/>
        <small data-state={state}>{state}{proposed&&org.limits[key]!==limit?' · was '+org.limits[key].toLocaleString():''}</small>
      </div>)}
    <small>All workspaces combined. Near limit starts at 80%. File usage includes uploads and exports.</small>
  </section>;
}
