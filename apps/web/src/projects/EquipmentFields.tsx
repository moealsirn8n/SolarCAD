import {lazy,Suspense,useEffect,useState} from 'react';
import type {Equipment} from '../../../api/src/catalog';
import {equipmentKinds,maxTrackers,typeLabel,modelKey,type Kind,type Media} from '../../../api/src/projects/equipment-types';
import {FileFields,type useMediaDraft} from './EquipmentMedia';
import {choices,words,specifications,requiredRatings,specValue,currentFields,validCurrent} from './specifications';
import type {Review} from './datasheet/Review';
import './datasheet/review.css';
export {equipmentValues,rating,specValue,specifications} from './specifications';

const ReviewSheet=lazy(()=>import('./datasheet/Review'));
type Entry={id:string;data:Equipment;version:number;media?:Media;global?:boolean;retired?:boolean};
type Props={model?:Entry;kind:Kind;records:Entry[];change:(kind:Kind)=>void;files:ReturnType<typeof useMediaDraft>;shared?:boolean;
  publishNew?:(id:string,body:{version:number;restore?:true;data:Equipment;media:Props['files']['changes']})=>Promise<unknown>};
export function EquipmentFields({model,records,kind,change,files,shared=false,publishNew}:Props){
  const inverter=model?.data.kind==='inverter'?model.data:undefined;
  const [hybrid,mode]=useState<boolean|undefined>(inverter?inverter.hybrid:false);
  const [trackers,setTrackers]=useState(inverter?.trackers??2);
  const [counts,setCounts]=useState(()=>Array.from({length:maxTrackers},(_,i)=>String(inverter?.mpptInputs?.[i]??1)));
  const [fields,set]=useState<Record<string,string>>(()=>Object.fromEntries(['manufacturer','model','source',...specifications(kind).map(s=>s.key)]
    .map(k=>[k,String(specValue(model?.data,k)??(k==='trackers'?2:''))])));
  const [pages,mark]=useState(model?.data.sourcePages??{});
  const [review,open]=useState(false);
  const pdf=files.changes.datasheet,old=model?.media?.datasheet;
  const attached=pdf===undefined?old:pdf;
  const image=files.changes.thumbnail;
  useEffect(()=>{mark(pdf===undefined?model?.data.sourcePages??{}:{});open(false);},[pdf]);
  const standard=kind==='module'||kind==='inverter';
  const dataKey=modelKey({kind,manufacturer:fields.manufacturer,model:fields.model});
  const duplicates=records.filter(m=>m.id!==model?.id&&modelKey(m.data)===dataKey);
  const conflict=duplicates.find(m=>shared||!m.global);
  function unmark(key:string){
    mark(prev=>{
      if(!(key in prev))return prev;
      const next={...prev};delete next[key];return next;
    });
  }
  function update(k:string,v:string){
    unmark(k);
    if(k==='trackers')unmark('mpptInputs');
    set(prev=>({...prev,[k]:v}));
    if(k==='trackers')setTrackers(Math.min(maxTrackers,Math.max(0,Math.floor(Number(v)))));
  }
  function apply({values,sourcePages,picture}:Review){
    set(prev=>({...prev,source:prev.source||attached?.name||'',...values}));
    if(values.trackers){setTrackers(+values.trackers);if(!values.mpptInputs)unmark('mpptInputs');}
    if(values.mpptInputs){
      const ns=values.mpptInputs.split(/[\s,;/+]+/);
      setCounts(prev=>prev.map((v,j)=>ns.length===1?ns[0]:ns[j]??v));
    }
    if(picture)files.update('thumbnail',{name:'product.jpg',content:picture.split(',')[1]});
    mark(old=>({...old,...sourcePages}));open(false);
  }
  const category=kind!=='inverter'?kind:hybrid==null?'legacy':hybrid?'hybrid':'inverter';
  function categorize(next:string){
    const k=next==='legacy'||next==='hybrid'?'inverter':next as Kind;
    if(k!==kind){
      set({manufacturer:fields.manufacturer,model:fields.model,source:fields.source,trackers:'2'});
      mark({});setTrackers(2);setCounts(Array(maxTrackers).fill('1'));change(k);
    }
    mode(next==='legacy'?undefined:next==='hybrid');
  }
  const enabled=specifications(kind,hybrid===true);
  const visible=new Set(['manufacturer','model','thumbnail',...enabled.map(x=>x.key),...(kind==='inverter'?['mpptInputs']:[])]);
  const refs=Object.fromEntries(Object.entries(pages).filter(([k])=>visible.has(k)&&
    (k==='thumbnail'?image!==null&&(!image||image.name==='product.jpg'):k==='mpptInputs'||!!fields[k])));
  return <div className="equipment-fields">
    <input type="hidden" name="verifiedPages" value={JSON.stringify(refs)}/>
    {kind==='inverter'&&<input type="hidden" name="hybrid" value={hybrid==null?'':hybrid?'yes':'no'}/>}
    <div className="eq-identity">
      <label>{shared?'Equipment type':'Category'}<select value={category} disabled={!!model&&!inverter} onChange={e=>categorize(e.target.value)}>
        {inverter&&inverter.hybrid==null&&<option value="legacy">Inverter · unclassified</option>}
        {equipmentKinds.filter(k=>!inverter||k==='inverter').flatMap(k=>k==='inverter'?
          [<option key="inverter" value="inverter">Non-hybrid inverter</option>,<option key="hybrid" value="hybrid">Hybrid inverter</option>]:
          [<option value={k} key={k}>{typeLabel(k)}</option>])}</select></label>
      <label>Manufacturer<input name="manufacturer" value={fields.manufacturer} onChange={e=>update('manufacturer',e.target.value)} required maxLength={100} placeholder="Manufacturer"/></label>
      <label>Model<input name="model" value={fields.model} onChange={e=>update('model',e.target.value)}
        ref={el=>el?.setCustomValidity(conflict?.retired?'Restore this model from deleted equipment.':conflict?'This model already exists. Open its latest revision.':'')}
        required maxLength={100} placeholder="Model number"/></label>
    </div>
    {!!duplicates.length&&<div className="eq-match" role="status">
      <strong>{conflict?.retired?'Deleted model':conflict?'Duplicate model':'Also in the shared library'}</strong>
      {duplicates.map(m=><div key={m.id}>{m.data.manufacturer} {m.data.model} · R{m.version} {m.retired?'· Deleted':''}
        {!shared&&<> · <a href={'/catalog/'+m.id} target="_blank" rel="noreferrer">Open model ↗</a></>}</div>)}
      {conflict?conflict.retired?'Restore this model from deleted equipment.':'Edit this model to publish a new revision.':'You can keep a separate private revision.'}
    </div>}
    <section><div className="eq-section"><strong>Equipment files</strong><small>Optional · drop or browse</small></div>
      <FileFields draft={files} previous={model?.media} kind={kind}/>
      {attached&&<Suspense fallback={<small>Preparing PDF review…</small>}>
        <ReviewSheet key={category} kind={kind} hybrid={hybrid} current={trackers} upload={pdf??undefined} file={old}
          open={review} toggle={open} apply={apply} blocked={files.blocked}
          batch={!model&&standard&&publishNew&&pdf?{
            shared,source:fields.source||pdf.name,manufacturer:fields.manufacturer,
            existing:new Map([...records.filter(m=>!m.global),...records.filter(m=>m.global&&!m.retired)].map(m=>[modelKey(m.data),m])),
            publish:(id,data,picture,restore)=>publishNew(restore?.id??id,{version:restore?.version??0,...(restore?{restore:true}:{}),data,media:{...files.changes,
              ...(picture?{thumbnail:{name:'product.jpg',content:picture.split(',')[1]}}:{})}})
          }:undefined}/>
      </Suspense>}
      {attached&&!!Object.keys(refs).length&&<small role="status">Reviewed from PDF · {Object.keys(refs).length} fields. Check the form before publishing.</small>}
      <label>Specification source<input name="source" value={fields.source} onChange={e=>update('source',e.target.value)} maxLength={240} placeholder="Manufacturer link, document number or revision"/></label>
    </section>
    <section><div className="eq-section"><strong>Specifications</strong>{!standard&&<small>Optional reference values</small>}</div>
      {kind==='inverter'&&hybrid&&<small>Battery limits are catalog specifications. Storage is configured separately in Analysis.</small>}
      <div className="eq-specs" key={kind}>
        {enabled.map(({key:k,label})=>{
          const control={name:k,value:fields[k]??'',onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>update(k,e.target.value)};
          if(kind==='inverter'&&currentFields.includes(k))return <label key={k}>{label}<input {...control} required maxLength={160}
            ref={el=>el?.setCustomValidity(validCurrent(control.value,trackers)?'':'Enter a positive current, or separate each tracker limit with / .')}/>
            <small>One limit or {trackers} values separated by /</small></label>;
          if(k==='description')return <label className="eq-wide" key={k}>{label}<textarea {...control} rows={2} maxLength={400}/></label>;
          if(words.includes(k))return <label key={k}>{label}<input {...control} maxLength={100} placeholder="Optional"/></label>;
          if(choices[k]||k==='trackers'&&!shared)return <label key={k}>{label}<select {...control}>
            {choices[k]?<><option value="">Unspecified</option>{choices[k].map(v=><option key={v}>{v}</option>)}</>:Array.from({length:maxTrackers},(_,i)=><option key={i}>{i+1}</option>)}</select></label>;
          const optional=!requiredRatings.includes(k)&&!(kind==='module'&&['widthMm','heightMm'].includes(k));
          const integer=['trackers','inputs','poles','cycles','cores'].includes(k),coeff=k.endsWith('Coeff'),dimension=k.endsWith('Mm');
          const limits:Record<string,number>={trackers:maxTrackers,inputs:32,poles:16,cycles:1000000,cores:1000,efficiency:100,warrantyYears:100,performanceYears:100,maxTempC:1000};
          return <label key={k}>{label}<input {...control} type="number" required={!optional} placeholder={optional?'Optional':undefined} step={integer?1:'any'}
            min={integer?1:coeff?-1:k==='alpha'?0:dimension&&!optional?100:k==='resistance'?.000001:.001}
            ref={el=>{if(k==='vmpCoeff'&&el)el.setCustomValidity(el.valueAsNumber>0?'Check the coefficient label on the datasheet. Enter Isc in its own field. Leave Vmp blank if unknown.':'');}}
            max={limits[k]??(k==='iscCoeff'?1:coeff?0:k==='alpha'?.01:dimension?10000:100000)}/></label>;
        })}
      </div>
      {kind==='module'&&<div className="eq-datasheet-help">
        <small><b>Max system voltage</b> · Use the module’s “Maximum System Voltage” rating from the operating limits section of its datasheet.</small>
        <small><b>Vmp coefficient</b> · Leave blank if the manufacturer only provides Isc, Voc or Pmax coefficients. Hot and cold Vmp checks will be marked incomplete.</small>
        <small><b>Isc coefficient</b> · Stored for reference only. It does not affect voltage calculations.</small>
      </div>}
    </section>
    {kind==='inverter'&&<section>
      <div className="eq-section"><strong>String inputs per MPPT</strong>
        {trackers>1&&<button type="button" disabled={!counts[0]} onClick={()=>{unmark('mpptInputs');setCounts(counts.map((n,i)=>i<trackers?counts[0]:n));}}>Use MPPT 1 for all</button>}</div>
      <small>Enter physical string inputs from the datasheet. Each input accepts one string.</small>
      <div className="eq-specs">
        {counts.slice(0,trackers).map((value,i)=><label key={i}>MPPT {i+1} inputs
          <input name="mpptInputs" type="number" min={1} max={32} step={1} required value={value}
            onChange={e=>{unmark('mpptInputs');setCounts(counts.map((n,j)=>i===j?e.target.value:n));}}/></label>)}
      </div>
    </section>}
  </div>;
}
