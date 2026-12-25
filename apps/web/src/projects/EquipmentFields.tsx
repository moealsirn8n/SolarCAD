import {lazy,Suspense,useEffect,useState} from 'react';
import type {Equipment} from '../../../api/src/catalog';
import {equipmentKinds,maxTrackers,typeLabel,modelKey,type Kind,type Media} from '../../../api/src/projects/equipment-types';
import {FileFields,type useMediaDraft} from './EquipmentMedia';
import {applicable,busFields,choices,words,specifications,requiredRatings,specValue,currentFields,validCurrent} from './specifications';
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
  const [trackers,setTrackers]=useState(inverter?.trackers??0);
  const [counts,setCounts]=useState(()=>Array.from({length:maxTrackers},(_,i)=>String(inverter?.mpptInputs?.[i]??'')));
  const [fields,set]=useState<Record<string,string>>(()=>Object.fromEntries(['manufacturer','model','source',...specifications(kind).map(s=>s.key)]
    .map(k=>[k,String(specValue(model?.data,k)??'')])));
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
      set({manufacturer:fields.manufacturer,model:fields.model,source:fields.source,trackers:''});
      mark({});setTrackers(0);setCounts(Array(maxTrackers).fill(''));change(k);
    }
    mode(next==='legacy'?undefined:next==='hybrid');
  }
  const bus=kind==='inverter'&&fields.pvDesign==='Optimizer';
  const enabled=specifications(kind,hybrid===true).filter(f=>applicable(f.key,bus));
  const visible=new Set(['manufacturer','model','thumbnail',...enabled.map(x=>x.key),...(kind==='inverter'&&!bus?['mpptInputs']:[])]);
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
    <FieldExample key={kind} kind={kind} bus={bus}/>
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
        {[false,true].map(extra=>{
          const optionalPV=['gridMode','minSeries','maxSeries','seriesKw','maxRatio','unequalAllowed','ruleSource','parallelLimit','trackerKw','totalIsc','sameFacing','acPhase','acMinV','acMaxV','optimizerModel','modulesPerOptimizer','optimizerInputV','optimizerInputW','optimizerInputIsc'];
          if(extra&&kind!=='inverter')return null;
          const inputs=enabled.filter(f=>extra===optionalPV.includes(f.key)).map(({key:k,label})=>{
          const control={name:k,value:fields[k]??'',onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>update(k,e.target.value)};
          if(kind==='inverter'&&currentFields.includes(k))return <label key={k}>{label}<input {...control} required maxLength={160}
            ref={el=>el?.setCustomValidity(validCurrent(control.value,trackers)?'':'Enter a positive current, or separate each tracker limit with / .')}/>
            <small>One limit or {trackers} values separated by /</small></label>;
          if(k==='inputImp'||k==='inputIsc'){
            const n=counts.slice(0,trackers).reduce((n,v)=>n+Number(v),0);
            const vals=control.value.split(/\s*[/,;]\s*/);
            const valid=!control.value||((vals.length===1||vals.length===n)&&vals.every(v=>v==='?'||+v>0&&+v<=100000)&&vals.some(v=>+v>0));
            return <label key={k}>{label}<input {...control} placeholder="Optional" ref={el=>el?.setCustomValidity(valid?'':'Enter one shared value or one per input, separated by /. Use ? for unknown.')}/>
              <small>One common limit or A1 / A2 / B1 … · ? for unknown</small></label>;
          }
          if(k==='description')return <label className="eq-wide" key={k}>{label}<textarea {...control} rows={2} maxLength={400}/></label>;
          if(k==='optimizerModel')return <label key={k}>{label}<input {...control} list="optimizer-options" maxLength={210} placeholder="Choose or type model"/>
            <datalist id="optimizer-options">{records.filter(m=>!m.retired&&m.data.kind==='Optimizer').map(m=>
              <option key={m.id} value={m.data.manufacturer+' '+m.data.model}/>)}</datalist></label>;
          if(words.includes(k))return <label key={k}>{label}<input {...control} maxLength={100} placeholder="Optional"/></label>;
          if(choices[k]||k==='trackers'&&!shared)return <label key={k}>{label}<select {...control} required={k==='trackers'}>{k==='trackers'&&<option value="">Select count</option>}
            {choices[k]?<><option value="">Unspecified</option>{choices[k].map(v=><option key={v}>{v}</option>)}</>:Array.from({length:maxTrackers},(_,i)=><option key={i}>{i+1}</option>)}</select></label>;
          const optional=!busFields.includes(k)&&!requiredRatings.includes(k)&&!(kind==='module'&&['widthMm','heightMm'].includes(k));
          const integer=['dcInputs','modulesPerOptimizer','parallelLimit','minSeries','maxSeries','trackers','inputs','poles','cycles','cores'].includes(k),coeff=k.endsWith('Coeff'),dimension=k.endsWith('Mm');
          const limits:Record<string,number>={dcInputs:32,modulesPerOptimizer:32,parallelLimit:100,trackers:maxTrackers,inputs:32,poles:16,cycles:1000000,cores:1000,efficiency:100,warrantyYears:100,performanceYears:100,maxTempC:1000};
          return <label key={k}>{label}<input {...control} type="number" required={!optional} placeholder={optional?'Optional':undefined} step={integer?1:'any'}
            min={integer?1:coeff?-1:k==='alpha'?0:dimension&&!optional?100:k==='resistance'?.000001:.001}
            ref={el=>{if(k==='vmpCoeff'&&el)el.setCustomValidity(el.valueAsNumber>0?'Check the coefficient label on the datasheet. Enter Isc in its own field. Leave Vmp blank if unknown.':'');}}
            max={limits[k]??(k==='iscCoeff'?1:coeff?0:k==='alpha'?.01:dimension?10000:100000)}/></label>;
        });
          return extra?<details className="eq-wide" key="rules"><summary>Manufacturer restrictions and optimizer rules</summary>
            <small>Use the exact inverter and optimizer design document. Leave unpublished limits blank.</small><div className="eq-specs">{inputs}</div></details>:inputs;
        })}
      </div>
      {kind==='module'&&<div className="eq-datasheet-help">
        <small><b>Max system voltage</b> · Use the module’s “Maximum System Voltage” rating from the operating limits section of its datasheet.</small>
        <small><b>Vmp coefficient</b> · Leave blank if the manufacturer only provides Isc, Voc or Pmax coefficients. Hot and cold Vmp checks will be marked incomplete.</small>
        <small><b>Isc coefficient</b> · Stored for reference only. It does not affect voltage calculations.</small>
      </div>}
    </section>
    {bus&&<p>Optimizer inputs share a DC bus. Enter the inverter’s total current and physical connector pairs. Verify the exact part number.</p>}
    {kind==='inverter'&&!bus&&<section>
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

function FieldExample({kind,bus}:{kind:Kind;bus:boolean}){
  const [small,setSmall]=useState(false);
  const optimizer=kind==='Optimizer';
  if(!optimizer&&!['module','inverter','Battery'].includes(kind))return null;
  const values:Record<string,string|number>=bus?{
    manufacturer:'SolarEdge',model:'SE33.3K',source:'DS-000053-EU · August 2022 · standard enclosure',pvDesign:'Optimizer',acKw:33.3,maxKw:58.275,maxV:1000,
    dcMinV:680,dcOperatingMaxV:1000,dcTotalA:48.25,dcInputs:4,acPhase:'Three-phase',widthMm:317,heightMm:550,depthMm:273,weightKg:32,efficiency:98.3
  }:optimizer?{
    manufacturer:'SolarEdge',model:small?'S1000':'S1200',capacity:small?'1.10':'1.30',maxInputV:125,maxInputA:15,maxOutputV:80,standbyV:1,
    efficiency:99.5,widthMm:129,heightMm:165,depthMm:small?52:59,weightKg:small?1.064:1.106,
    description:'MPPT 12.5–105 V · Module Isc limit 20 A · Output max '+(small?18:20)+' A · System max 1000 V',
    source:'SolarEdge S1000 / S1200 commercial power optimizer datasheet'
  }:{manufacturer:'Training example',source:'Replace with your exact datasheet and revision',...(
    kind==='module'?{model:'Demo 650',watts:650,voc:50.28,vmp:41.58,imp:15.64,isc:16.44,systemV:1500,vocCoeff:-0.25,widthMm:1134,heightMm:2382,depthMm:30}:
    kind==='inverter'?{model:'Demo hybrid',trackers:3,mpptInputs:'2, 2, 1',acKw:20,maxV:1000,minMppt:200,maxMppt:850,maxImp:30,maxIsc:40,maxKw:30,pvDesign:'String',batteryMinV:150,batteryMaxV:500}:
    {model:'Demo storage',volts:51.2,capacity:5.12,usableKwh:4.6,chemistry:'LFP',chargeA:50,dischargeA:100})};
  return <details className="eq-wide"><summary style={{cursor:'pointer'}}>Hint · Show filled example</summary>
    <p>{optimizer?'Match the exact datasheet revision. SafeDC standby is 1 ± 0.1 V per optimizer. Keep rated voltage blank. Max input A is continuous current. Use notes for Isc. Dimensions shown as width, length, thickness.':'Illustrative values only. Keep PV and battery limits separate.'} This example does not change your form.</p>
    {optimizer&&<select aria-label="Example model" value={small?'S1000':'S1200'} onChange={e=>setSmall(e.target.value==='S1000')}><option>S1200</option><option>S1000</option></select>}
    <div className="eq-specs">{[{key:'manufacturer',label:'Manufacturer'},{key:'model',label:'Model'},{key:'source',label:'Specification source'},
      ...specifications(kind).filter(f=>applicable(f.key,bus)),...(kind==='inverter'&&!bus?[{key:'mpptInputs',label:'String inputs per MPPT'}]:[])].map(({key,label})=>
      <div key={key} style={{minWidth:0}}><small>{label}</small><div style={{border:'1px solid #7895',padding:8,borderRadius:5,overflowWrap:'anywhere'}}>{values[key]??'Leave blank'}</div></div>)}</div>
  </details>;
}
