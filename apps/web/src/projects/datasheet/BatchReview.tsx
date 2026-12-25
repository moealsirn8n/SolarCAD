import {applicable} from '../specifications';
import {useMemo,useState,type ReactNode} from 'react';
import type {Kind} from '../../../../api/src/projects/equipment-types';
import {batchFields,columns,prepare,type Batch,type Column} from './batch';
import type {Line,Variant} from './extract';
import type {Sheet,Picture} from './pdf';

type Props={batch:Batch;models:Variant[];kind:Kind;hybrid:boolean;sheet:Sheet;active:boolean;
  busy:boolean;lock:(v:boolean)=>void;close:()=>void;savedModel:()=>void;source:(l:Line)=>void;picture?:Picture;
  photo:(p?:Picture)=>void;children:ReactNode;picker:ReactNode};

export function BatchReview({batch,kind,hybrid,models,sheet,active,busy,lock,close,savedModel,source,picture,photo,children,picker}:Props){
  const [cols,set]=useState(()=>columns(batch,kind,hybrid,sheet.lines,models));
  const [wide,expand]=useState(false),[verified,confirm]=useState(false),[progress,status]=useState('');
  const bus=cols.every(c=>c.values.pvDesign==='Optimizer');
  const fields=batchFields(kind,hybrid).filter(f=>cols.some(c=>applicable(f.key,c.values.pvDesign==='Optimizer')));
  const rows=useMemo(()=>prepare(batch,kind,hybrid,cols,picture?.page),[batch,kind,hybrid,cols,picture]);
  const chosen=cols.flatMap((c,i)=>c.selected?[i]:[]);
  const invalid=chosen.filter(i=>Object.keys(rows[i].errors).length);
  const saved=cols.filter(c=>c.saved).length;
  const restores=chosen.filter(i=>rows[i].restore).length;
  const scanned=sheet.lines.some(l=>l.ocr);
  const inputLimit=kind==='inverter'&&cols.some(c=>c.hints.maxImp?.uncertain&&!/mppt|tracker/i.test(c.hints.maxImp.line));
  const missing=invalid.length>0;
  const library=batch.shared?'shared':'private';
  function update(i:number,patch:Partial<Column>){
    set(cols.map((c,j)=>j===i?{...c,...patch,error:undefined}:c));
    confirm(false);
  }
  function choose(all:boolean){
    set(cols.map((c,i)=>({...c,selected:all&&!c.saved&&!rows[i].duplicate})));
    confirm(false);
  }
  function fill(key:string,value:string){
    set(cols.map(c=>c.selected&&!c.values[key].trim()?{...c,values:{...c.values,[key]:value},error:undefined}:c));
    confirm(false);
  }
  async function publish(){
    if(busy||!verified||!chosen.length||invalid.length)return;
    lock(true);
    try{
      for(const [step,i] of chosen.entries()){
        status('Adding '+(step+1)+' of '+chosen.length+' · '+cols[i].values.model);
        try{
          await batch.publish(cols[i].id,rows[i].data!,picture?.url,rows[i].restore);
          savedModel();
          set(old=>old.map((c,j)=>j===i?{...c,saved:true,selected:false,error:undefined}:c));
        }catch(e){
          const error=e instanceof Error?e.message:'Save failed. Try again.';
          set(old=>old.map((c,j)=>j===i?{...c,error}:c));
          status(cols[i].values.model+' · '+error);
          return;
        }
      }
      status('Added '+chosen.length+' to the '+library+' library.');
    }finally{lock(false);confirm(false);}
  }
  if(!active)return null;
  const finish=()=>saved?location.reload():close();
  return <>
    <div className={'eq-batch'+(wide?' wide':'')}>
      {!wide&&children}
      <section aria-label="Compare models">
        <div className="eq-batch-tools">
          <strong>{cols.length} models</strong>
          <button type="button" disabled={busy} onClick={()=>choose(true)}>Select all</button>
          <button type="button" disabled={busy} onClick={()=>choose(false)}>Clear</button>
          <button type="button" aria-pressed={wide} onClick={()=>expand(!wide)}>{wide?'Show PDF':'Hide PDF'}</button>
          {!saved&&!busy&&picker}
        </div>
        <div className="eq-batch-notes">
          {rows.some((r,i)=>r.restore&&!cols[i].saved)&&<small><b>Deleted models found.</b> Select them to restore with the reviewed data as a new revision. To keep the original ratings, use Show deleted equipment → Restore.</small>}
          <small>{kind==='module'?'STC ratings · Leave Vmp (%/°C) blank unless listed separately from Pmax.':
            bus?'Optimizer · Verify the physical connector count and total inverter current for your part number.':
            (hybrid?'Hybrid':'Non-hybrid')+' · Enter one value for all trackers or separate them with / in MPPT order.'}</small>
          {inputLimit&&<small><b>Check input current.</b> The sheet may give a total for the inverter. Verify the limit per MPPT before adding.</small>}
          {models.some(m=>m.alternateOutput)&&<small><b>Two output ratings found.</b> The first row is suggested for AC. Verify both rows and any multiplied PV limits in the scan.</small>}
          {missing&&<small>For a shared value, enter it in one column and use <b>Fill blanks</b> for the other selected models.</small>}
          <small>{scanned?'Scanned PDF · Check all readings and decimal points. ':'Amber values need review. '}* Required · Select a cell to see its source. Clear an optional value to omit it.</small>
        </div>
        <div className="eq-grid-scroll">
          <table aria-label="Model specifications">
            <thead><tr><th scope="col">Include in import</th>{cols.map((c,i)=>{
              const issues=Object.values(rows[i].errors);
              return <th key={c.id} scope="col" data-on={c.selected}>
                <label><input type="checkbox" disabled={busy||c.saved} checked={c.selected} onChange={e=>update(i,{selected:e.target.checked})}
                  aria-label={'Include '+models[i].name}/>{c.values.model||models[i].name}</label>
                <small className={c.selected&&(c.error||issues.length)?'problem':''}>{c.saved?'Added':c.error||(!c.selected&&rows[i].restore?'Deleted · Can restore':issues[0]||(rows[i].restore?'Restore as R'+(rows[i].restore!.version+1):c.selected?'Selected':'Skipped'))}</small>
              </th>;
            })}</tr></thead>
            <tbody>{fields.map(({key,label,required})=>{
              const values=new Set(chosen.map(i=>cols[i].values[key].trim()).filter(Boolean));
              const fillable=key!=='model'&&values.size===1&&chosen.some(i=>!cols[i].values[key].trim());
              return <tr key={key}>
                <th scope="row">{label}{required?' *':''}
                  {fillable&&<button type="button" disabled={busy} onClick={()=>fill(key,[...values][0])}
                    aria-label={'Fill missing '+label}>Fill blanks</button>}
                </th>
                {cols.map((c,i)=>{
                  if(!applicable(key,c.values.pvDesign==='Optimizer'))return <td key={c.id}>—</td>;
                  const h=c.hints[key],problem=rows[i].errors[key];
                  return <td key={c.id} data-on={c.selected}>
                    <input aria-label={models[i].name+' '+label} aria-invalid={!!problem}
                      className={h?.uncertain&&h.value===c.values[key]?'uncertain':''} disabled={busy||c.saved}
                      title={problem||h?.line||'Not listed'} placeholder={required?'Required':'—'}
                      value={c.values[key]} onFocus={()=>{if(h)source(h);}}
                      onChange={e=>update(i,{values:{...c.values,[key]:e.target.value}})} maxLength={160}/>
                    {key==='acKw'&&models[i].alternateOutput&&<button type="button" disabled={busy||c.saved}
                      onClick={()=>source(models[i].alternateOutput!)}>View second row</button>}
                  </td>;
                })}
              </tr>;
            })}</tbody>
          </table>
        </div>
        <details className="eq-batch-pics">
          <summary>{picture?'Card image selected':'Optional card image'} · applies to the selection</summary>
          <div className="eq-pics">
            {sheet.pictures.map((p,i)=><button type="button" key={i} disabled={busy} aria-pressed={picture===p}
              onClick={()=>photo(p)}><img src={p.url} alt={'Image '+(i+1)}/>p. {p.page}</button>)}
            {picture&&!sheet.pictures.includes(picture)&&<img src={picture.url} alt="Custom crop"/>}
            {picture&&<button type="button" disabled={busy} onClick={()=>photo(undefined)}>Skip image</button>}
            <small>Or drag a rectangle on the PDF.</small>
          </div>
        </details>
      </section>
    </div>
    <footer>
      <span role="status">{busy?progress:chosen.length+' selected'+(invalid.length?' · '+invalid.length+' need corrections':'')+
        (saved?' · '+saved+' added':'')}{!busy&&progress&&<small>{progress}</small>}</span>
      {!!chosen.length&&<label className="eq-verify"><input type="checkbox" checked={verified} disabled={busy||!!invalid.length}
        onChange={e=>confirm(e.target.checked)}/>I checked the selected ratings</label>}
      <button type="button" disabled={busy} onClick={finish}>{saved?'Done':'Cancel'}</button>
      {!!chosen.length&&<button type="button" disabled={busy||!!invalid.length||!verified} className="eq-confirm" onClick={publish}>
        {restores?'Restore '+restores+(chosen.length>restores?' and add '+(chosen.length-restores):''):'Add '+chosen.length} to {library} library</button>}
    </footer>
  </>;
}
