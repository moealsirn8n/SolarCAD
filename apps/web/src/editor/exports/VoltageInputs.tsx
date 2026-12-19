import {useMemo,useState} from 'react';
import type {Drawing} from '../model';
import {sizing,thermalModels} from '../../../../api/src/drawings/sizing';
import {newEngineering} from '../../../../api/src/drawings/topology';

type Props={design:Drawing;change:(d:Drawing)=>boolean;editable:boolean;dirty:boolean};
const field=(v?:number)=>v==null?'':String(v);
export function VoltageInputs(props:Props){
  const d=props.design;
  const models=useMemo(()=>thermalModels(d),[d]);
  return <VoltageEditor {...props} models={models} key={JSON.stringify([models,d.climate,d.engineering?.thermal])}/>;
}
function VoltageEditor({design:d,change,editable,dirty,models}:Props&{models:ReturnType<typeof thermalModels>}){
  const [cold,C]=useState(field(d.climate?.coldC)),[hot,H]=useState(field(d.climate?.hotC));
  const [entries,set]=useState(()=>models.map(m=>{
    const t=d.engineering?.thermal?.find(t=>t.model===m.model);
    return {vocCoeff:field(m.vocCoeff??t?.vocCoeff),vmpCoeff:field(m.vmpCoeff??t?.vmpCoeff),source:t?.source??''};
  }));
  const [error,fail]=useState('');
  function update(i:number,key:keyof typeof entries[number],value:string){
    set(entries.map((row,k)=>k===i?{...row,[key]:value}:row));
  }
  const {next,rows,valid}=useMemo(()=>{
    const thermal=models.flatMap((m,i)=>{
      const row=entries[i];
      const vocCoeff=m.vocCoeff==null&&row.vocCoeff!==''?Number(row.vocCoeff):undefined;
      const vmpCoeff=m.vmpCoeff==null&&row.vmpCoeff!==''?Number(row.vmpCoeff):undefined;
      return vocCoeff==null&&vmpCoeff==null?[]:[{model:m.model,vocCoeff,vmpCoeff,source:row.source.trim()}];
    });
    // Keep inputs for other module revisions when strings are temporarily disconnected.
    const activeModels=new Set(models.map(m=>m.model));
    const previous=d.engineering?.thermal?.filter(t=>!activeModels.has(t.model))??[];
    const valid=cold!==''&&hot!==''&&+cold>=-100&&+cold<=25&&+hot>=25&&+hot<=120&&
      entries.every(t=>[t.vocCoeff,t.vmpCoeff].every(n=>n===''||+n>=-1&&+n<=0));
    const next={...d,climate:valid?{coldC:+cold,hotC:+hot}:undefined,
      engineering:thermal.length||d.engineering?.thermal?{...d.engineering??newEngineering(),
        thermal:[...previous,...thermal],revision:(d.engineering?.revision??0)+1}:d.engineering};
    return {next,valid,rows:sizing(next).rows};
  },[cold,hot,d,entries,models]);
  const ready=rows.filter(r=>r.n&&r.cold!=null&&r.hot!=null).length;
  return <details className="voltage-inputs">
    <summary>Voltage inputs · {ready}/{rows.length} strings ready</summary>
    <p>Cold Voc and hot Vmp use cell temperatures and module voltage coefficients relative to 25 °C. Enter the datasheet values for each model.</p>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!valid||next.engineering?.thermal?.some(t=>!t.source))return fail('Check the temperatures and provide a source for added coefficients.');
      if((next.engineering?.thermal?.length??0)>100)return fail('The drawing already contains the maximum of 100 coefficient records.');
      if(!change(next))return fail('Resolve the pending drawing edit before applying.');
      fail('');
    }}>
      <fieldset disabled={!editable}>
        <div className="voltage-pair">
          <label>Cold cell (°C)<input type="number" step="any" required min="-100" max="25" value={cold} onChange={e=>C(e.target.value)}/></label>
          <label>Hot cell (°C)<input type="number" step="any" required min="25" max="120" value={hot} onChange={e=>H(e.target.value)}/></label>
        </div>
        {models.map((m,i)=><div key={m.model}>
          <strong>{m.name}</strong>
          <div className="voltage-pair">{(['vocCoeff','vmpCoeff'] as const).map(k=>
            <label key={k}>{k==='vocCoeff'?'Voc':'Vmp'} (%/°C)<input type="number" min="-1" max="0" step="any"
              readOnly={m[k]!=null} value={entries[i][k]} onChange={e=>update(i,k,e.target.value)}/></label>)}</div>
          {(m.vocCoeff==null||m.vmpCoeff==null)&&<label>Coefficient source<input maxLength={160} placeholder="Datasheet and page"
            required={m.vocCoeff==null&&!!entries[i].vocCoeff||m.vmpCoeff==null&&!!entries[i].vmpCoeff}
            value={entries[i].source} onChange={e=>update(i,'source',e.target.value)}/></label>}
        </div>)}
        <button type="submit">Apply voltage inputs</button>
      </fieldset>
    </form>
    <small>Preview · save the latest changes before generating a new report. Existing files keep their revision.</small>
    <div className="voltage-preview"><table><thead><tr><th>String</th><th>Cold Voc</th><th>Hot Vmp</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.s.id}><td>{r.s.name}</td><td>{r.cold==null?r.coldReason:r.cold.toFixed(2)+' V'}</td>
        <td>{r.hot==null?r.hotReason:r.hot.toFixed(2)+' V'}</td></tr>)}</tbody></table></div>
    {dirty&&<small>Unsaved changes are excluded from exports.</small>}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
