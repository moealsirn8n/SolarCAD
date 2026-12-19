import {useEffect,useState} from 'react';
import {call,scopedFetch} from '../session';
import type {Run} from '../../../api/src/drawings/yield';
import {price,type Estimate,type Material,type Offer,type Priced} from '../../../api/src/projects/pricing';
import type {Design} from '../projects/Projects';
import {commercial} from './sections';
import type {Preview} from './export';

const fresh=(bom:Material[]):Offer=>({name:'Project estimate',prices:bom.map(()=>NaN),extras:[],markup:0,tax:0,notes:'',retail:0,credit:0,maintenance:0});
const money=(v:number)=>v.toLocaleString('en-GB',{style:'currency',currency:'AED'});
export function Estimates({design,bom,runs,write,manage=write,preview}:{design:Design;bom:Material[];runs:Run[];write:boolean;manage?:boolean;preview:(p?:Preview)=>void}){
  const path='drawings/'+design.id+'/estimates';
  const [items,list]=useState<Estimate[]>([]),[selected,pick]=useState<Estimate>(),[offer,set]=useState(()=>fresh(bom));
  const [history,versions]=useState<Estimate[]>([]),[error,fail]=useState(''),[busy,wait]=useState(false);
  const [notice,tell]=useState(''),[deleted,include]=useState(false);
  useEffect(()=>{
    let live=true;
    call<Estimate[]>(path).then(rows=>{if(live)list(rows);}).catch(e=>{if(live)fail(e.message);});
    return ()=>{live=false;};
  },[path]);
  const latest=items.find(v=>v.id===selected?.id);
  const locked=busy||!write||!!selected&&(selected.deleted||selected.version!==design.version||latest?.revision!==selected.revision);
  const studies=runs.filter(r=>r.version===design.version&&r.result.flow&&!r.archived);
  const run=studies.find(r=>r.id===offer.study);
  const balance=run?.result.flow?.total;
  const rows=selected?selected.data.lines.slice(0,selected.data.offer.prices.length):bom;
  const patch=(p:Partial<Offer>)=>{set({...offer,...p});preview();tell('');fail('');};
  function display(p:Priced,record?:Estimate){
    preview({title:p.offer.name,subtitle:design.name+' · v'+(record?.version??design.version)+' · '+
      (record?(record.deleted?'Deleted · ':'')+'Estimate R'+record.revision:'Unsaved estimate'),
      sections:commercial(p),note:[p.offer.notes,'Indicative AED estimate. Prices and tax are user inputs. No payment or acceptance is created.',
        p.energy?'Simple payback assumes the same annual production, demand and rates. Excludes finance, degradation and replacement.':''].filter(Boolean).join('\n')});
  }
  function open(item?:Estimate){
    pick(item);set(item?.data.offer??fresh(bom));fail('');tell('');
    if(item)display(item.data,item);else preview();
  }
  function calculate(){
    if(offer.study&&!balance)throw Error('Choose an available study or remove the energy scenario.');
    return price(bom,offer,balance&&run?{name:run.name,source:run.inputs.source,onsite:balance.direct+balance.discharge,exported:balance.exported}:undefined);
  }
  async function save(action:'save'|'delete'|'restore'){
    if(busy||!write||action==='delete'&&!confirm('Delete this estimate? Its revision history will be retained.'))return;
    wait(true);fail('');
    try{
      const response=await scopedFetch('/api/v1/'+path+'/'+(selected?.id??crypto.randomUUID()),{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,version:selected?.version??design.version,revision:selected?.revision??0,offer:action==='save'?offer:undefined})});
      const body=await response.json();
      if(!response.ok)throw Error(body.error?.message??'Estimate could not be saved.');
      const item:Estimate=body;
      list([item,...items.filter(r=>r.id!==item.id)]);versions([]);open(item);
      if(item.deleted)include(true);
      tell(action==='delete'?'Estimate deleted':action==='restore'?'Estimate restored':'Estimate saved · R'+item.revision);
    }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  const number=(label:string,v:number,change:(v:number)=>void,max=1e8,step='0.01',min=0)=>
    <input aria-label={label} type="number" min={min} max={max} required step={step} placeholder="Enter" value={Number.isFinite(v)?v:''} onChange={e=>change(e.target.valueAsNumber)}/>;
  return <section className="card estimates">
    <div className="report-actions">
      <label>Saved estimates<select disabled={busy} value={selected?.id??''} onChange={e=>{versions([]);open(items.find(i=>i.id===e.target.value));}}>
        <option value="">New estimate</option>
        {items.filter(i=>i.version===design.version&&(deleted||!i.deleted)).map(i=><option key={i.id} value={i.id}>{i.data.offer.name} · v{i.version} · R{i.revision}{i.deleted?' · Deleted':''}</option>)}
      </select></label>
      <label className="report-check"><input type="checkbox" checked={deleted} onChange={e=>{include(e.target.checked);if(selected?.deleted)open();}}/>Show deleted</label>
      {selected&&<button disabled={busy} onClick={async()=>{wait(true);try{versions(await call<Estimate[]>(path+'/'+selected.id));}catch(e){fail((e as Error).message);}finally{wait(false);}}}>Revision history</button>}
      {selected&&manage&&latest?.revision===selected.revision&&<button disabled={busy} onClick={()=>void save(selected.deleted?'restore':'delete')}>{selected.deleted?'Restore estimate':'Delete estimate'}</button>}
    </div>
    {!!history.length&&<div className="report-actions">{history.map(i=><button key={i.revision} disabled={busy} onClick={()=>open(i)}>R{i.revision} · {money(i.data.total)}{i.deleted?' · Deleted':''}</button>)}</div>}
    {selected&&locked&&!busy&&<p>Viewing a saved revision. Choose the current active estimate or start a new estimate to edit.</p>}
    {write&&<form onSubmit={e=>{e.preventDefault();if(locked)return;try{
      const p=calculate();if((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='save')void save('save');else display(p);
    }catch(err){fail((err as Error).message);}}}>
      <fieldset disabled={locked}>
        <div className="report-actions"><label>Estimate name<input required maxLength={100} value={offer.name} onChange={e=>patch({name:e.target.value})}/></label>
          <label>Markup (%) {number('Markup (%)',offer.markup,markup=>patch({markup}),1000)}</label>
          <label>Tax (%) {number('Tax (%)',offer.tax,tax=>patch({tax}),100)}</label></div>
        <div className="scroll"><table><thead><tr><th>Bill of materials</th><th>Quantity</th><th>Unit price · AED</th><th>Amount · AED</th></tr></thead>
          <tbody>{rows.map((b,i)=><tr key={i}><td>{b.item}</td><td>{b.quantity} {b.unit}</td><td>
            {number('Unit price '+(i+1),offer.prices[i],v=>patch({prices:offer.prices.map((p,j)=>i===j?v:p)}))}</td>
            <td>{Number.isFinite(offer.prices[i])?money(b.quantity*offer.prices[i]):'—'}</td></tr>)}</tbody></table></div>
        {offer.extras.map((x,i)=>{
          const change=(p:Partial<typeof x>)=>patch({extras:offer.extras.map((v,j)=>j===i?{...v,...p}:v)});
          return <div key={i} className="report-actions"><label>Item<input required maxLength={100} value={x.item} onChange={e=>change({item:e.target.value})}/></label>
            <label>Quantity{number('Extra quantity',x.quantity,quantity=>change({quantity}),1e6,'any',.000001)}</label>
            <label>Unit price{number('Extra price',x.price,price=>change({price}))}</label>
            <button type="button" onClick={()=>patch({extras:offer.extras.filter(v=>v!==x)})}>Remove item</button></div>;
        })}
        <button type="button" disabled={offer.extras.length>=100} onClick={()=>patch({extras:[...offer.extras,{item:'',price:NaN,quantity:1}]})}>+ Add item</button>
        <label>Energy scenario<select value={offer.study??''} onChange={e=>patch({study:e.target.value||undefined})}>
          <option value="">Costs only</option>
          {offer.study&&!run&&<option value={offer.study}>Saved study · unavailable</option>}
          {studies.map(s=><option key={s.id} value={s.id}>{s.name} · {s.inputs.source}</option>)}</select></label>
        {offer.study?<div className="report-actions">
          <label>Avoided AED/kWh{number('Avoided AED/kWh',offer.retail,retail=>patch({retail}),10000,'any')}</label>
          <label>Export AED/kWh{number('Export AED/kWh',offer.credit,credit=>patch({credit}),10000,'any')}</label>
          <label>Annual maintenance (AED){number('Annual maintenance (AED)',offer.maintenance,maintenance=>patch({maintenance}))}</label>
        </div>:<small>Select a wired study at this drawing version to estimate annual value and simple payback.</small>}
        <label>Terms and notes<textarea maxLength={1500} value={offer.notes} onChange={e=>patch({notes:e.target.value})}/></label>
        <div className="report-actions"><button value="preview">Generate preview</button><button className="solid" value="save">Save estimate</button></div>
      </fieldset>
    </form>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}
