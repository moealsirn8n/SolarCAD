import {trackerCount} from '../../../../api/src/drawings/topology';
import {useMemo,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Model} from '../../../../api/src/catalog';
import type {Media} from '../../../../api/src/projects/equipment-types';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {checkDrawing,previewReplacement} from './impact';
import {ImpactTable} from './ImpactTable';
import {reference} from '../../../../api/src/drawings/ratings';
import {currentModels} from '../../projects/EquipmentFilters';
import {Datasheet,Thumbnail} from '../../projects/EquipmentMedia';
import {scopedFetch} from '../../session';
import {StudioIcon} from '../workspace/StudioIcon';
import {equipmentName,type Drawing} from '../model';
import {useModulePreview} from '../layout/ModuleFitPreview';
import type {Spacing} from '../layout/moduleFit';
import {primaryKeys} from './replacement';
import './project-equipment.css';

const kinds=['module','inverter'] as const;
export type PrimaryKind=typeof kinds[number];
const label={module:'PV module',inverter:'Inverter'};
const action={module:'Change panel',inverter:'Change inverter'};

export function ProjectEquipment({drawing,media,open,disabled}:{
  drawing:Drawing;media:Record<PrimaryKind,Media|undefined>;open:(kind:PrimaryKind)=>void;disabled:boolean;
}){
  const [expanded,expand]=useState(true);
  const r=drawing.ratings??reference;
  return <section className="project-equipment" aria-label="Project Equipment">
    <button className="pe-heading" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
      <StudioIcon name={expanded?'down':'chev'} size={14}/>Project Equipment
    </button>
    {expanded&&kinds.map(kind=>{
      const pin=drawing.equipment?.[kind];
      const name=equipmentName(drawing,kind);
      const specs=kind==='module'?r.watts+' W':r.acKw+' kW · '+trackerCount(drawing)+' MPPT';
      return <div className="pe-slot" key={kind}>
        <Thumbnail kind={kind} file={media[kind]?.thumbnail}/>
        <button className="pe-model" title={name+(pin?' · R'+pin.version:'')+' · '+specs}
          aria-label={action[kind]} aria-haspopup="dialog" disabled={disabled} onClick={()=>open(kind)}>
          <span>{label[kind]}{!disabled&&<em>Change</em>}</span>
          <strong>{name}</strong>
          <span>{specs}{pin?' · R'+pin.version:''}</span>
        </button>
      </div>;
    })}
  </section>;
}

const source=(m:Model)=>m.published?'Shared':m.global?'Example':'Private';
const power=(m:Model)=>m.data.kind==='module'?m.data.watts:m.data.kind==='inverter'?m.data.acKw:0;
const spec=(m:Model)=>{
  const v=m.data;
  if(v.kind==='module')return v.watts+' W · '+v.widthMm+' × '+v.heightMm+' mm';
  if(v.kind==='inverter'&&v.dcInputs)return v.acKw+' kW AC · Optimizer · '+v.dcInputs+' DC inputs';
  if(v.kind==='inverter')return (v.hybrid==null?'':v.hybrid?'Hybrid · ':'Non-hybrid · ')+v.acKw+' kW AC · '+v.trackers+' MPPT · '+(v.mpptInputs?v.mpptInputs.reduce((a,b)=>a+b,0)+' inputs':'Inputs not verified');
  return '';
};
function Filter({name,values,value,set,unit=''}:{
  name:string;values:(string|number)[];value:string;set:(value:string)=>void;unit?:string;
}){
  const choices=[...new Set(values.map(String))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  return <label>{name}<select aria-label={name} value={value} onChange={e=>set(e.target.value)}>
    <option value="">All</option>
    {choices.map(v=><option value={v} key={v}>{v}{unit}</option>)}
  </select></label>;
}

function Browser({kind,models,selected,choose,current}:{
  kind:PrimaryKind;models:Model[];selected:string;choose:(m:Model)=>void;current?:string;
}){
  const [query,search]=useState(''),[manufacturer,make]=useState(''),[rating,rate]=useState('');
  const [scope,filter]=useState(''),[trackers,track]=useState(''),[history,older]=useState(false);
  const [mode,selectMode]=useState('');
  const [limit,show]=useState(30);
  const items=models.filter(m=>m.data.kind===kind);
  const latest=new Set(currentModels(items).map(keyOf));
  const available=items.filter(m=>history||latest.has(keyOf(m))||keyOf(m)===current||keyOf(m)===selected);
  const powers=available.filter(m=>!manufacturer||manufacturer===m.data.manufacturer).map(power);
  const activeRating=powers.some(n=>String(n)===rating)?rating:'';
  const words=query.trim().toLowerCase().split(/\s+/);
  const matches=available.filter(m=>{
    if(manufacturer&&manufacturer!==m.data.manufacturer||activeRating&&activeRating!==String(power(m))||scope&&scope!==source(m))return false;
    if(mode&&m.data.kind==='inverter'&&m.data.hybrid!==(mode==='Hybrid'))return false;
    if(trackers&&m.data.kind==='inverter'&&(m.data.dcInputs||trackers!==String(m.data.trackers)))return false;
    if(words.includes('hybrid')&&m.data.kind==='inverter'&&m.data.hybrid===false)return false;
    const text=(pinOf(m).label+' '+spec(m)+' R'+m.version).toLowerCase();
    const compact=text.replace(/\s+/g,'');
    return words.every(word=>text.includes(word)||compact.includes(word));
  });
  const clear=()=>{search('');make('');rate('');filter('');track('');selectMode('');older(false);};
  return <>
    <div className="pe-filters" onChange={()=>show(30)}>
      <input type="search" autoFocus aria-label="Search equipment" placeholder="Search manufacturer, model or rating" value={query} onChange={e=>search(e.target.value)}/>
      <Filter name="Manufacturer" values={items.map(m=>m.data.manufacturer)} value={manufacturer} set={v=>{make(v);if(!available.some(m=>(!v||m.data.manufacturer===v)&&String(power(m))===rating))rate('');}}/>
      <Filter name="Power" values={powers} value={activeRating} set={rate} unit={kind==='module'?' W':' kW'}/>
      {kind==='inverter'&&<Filter name="Inverter type" values={['Hybrid','Non-hybrid']} value={mode} set={selectMode}/>}
      {kind==='inverter'&&<Filter name="MPPT count" values={items.flatMap(m=>m.data.kind==='inverter'&&!m.data.dcInputs?[m.data.trackers]:[])} value={trackers} set={track}/>}
      <Filter name="Library" values={items.map(source)} value={scope} set={filter}/>
    </div>
    <div className="pe-count"><span role="status">{matches.length} {matches.length===1?'match':'matches'}</span>
      {items.length>latest.size&&<label><input type="checkbox" checked={history} onChange={e=>older(e.target.checked)}/> Earlier revisions</label>}
      {(query||manufacturer||rating||scope||trackers||mode||history)&&<button onClick={clear}>Clear filters</button>}
    </div>
    <div className="pe-results">
      {!matches.length&&<p>{items.length?'No matching models. Try another search or clear the filters.':'No available models. Add equipment in the library, then refresh this list.'}</p>}
      {matches.slice(0,limit).map(m=>{
        const key=keyOf(m),chosen=selected===key;
        return <div key={key} className={'pe-result'+(chosen?' is-chosen':'')}>
          <Thumbnail file={m.media?.thumbnail} kind={kind}/>
          <button className="pe-choice" aria-pressed={chosen} aria-label={'Select '+pinOf(m).label+' R'+m.version} onClick={()=>choose(m)}>
            <span>{m.data.manufacturer} · R{m.version}{current===key?' · Current':''}</span>
            <strong>{m.data.model}</strong>
            <span>{spec(m)}</span>
            <small>{m.retired?'Retired':source(m)}</small>
          </button>
          <Datasheet file={m.media?.datasheet}/>
        </div>;
      })}
      {matches.length>limit&&<button className="pe-more" onClick={()=>show(limit+30)}>Show more models</button>}
    </div>
  </>;
}

export function EquipmentPicker({drawing,initial,disabled,change,close,spacing,editMessage,preferred}:{
  preferred?:string;
  editMessage?:string;
  spacing:Spacing;
  drawing:Drawing;initial:PrimaryKind;disabled:boolean;change:(d:Drawing)=>boolean;close:()=>void;
}){
  const ref=useRef<HTMLDialogElement>(null);
  const [kind,browse]=useState(initial);
  const [models,load]=useState<Model[]>(),[failed,fail]=useState(false),[request,reload]=useState(0);
  const [error,report]=useState('');
  const pins=drawing.equipment;
  const current=primaryKeys(drawing);
  const [choice,pick]=useState(preferred?{...current,inverter:preferred}:current);
  const module=models?.find(m=>keyOf(m)===choice.module&&m.data.kind==='module');
  const inverter=models?.find(m=>keyOf(m)===choice.inverter&&m.data.kind==='inverter');
  const panelChanged=choice.module!==current.module,inverterChanged=choice.inverter!==current.inverter;
  const changed=panelChanged||inverterChanged;
  const unavailable=!!models&&((panelChanged&&!module)||(inverterChanged&&!inverter));
  const {fit,preview}=useModulePreview(drawing,panelChanged?module:undefined,spacing);
  const [rejected,reject]=useState(false);
  useEffect(()=>{report('');reject(false)},[fit?.arrange,choice]);
  const ready=!!models&&changed&&!unavailable&&!disabled&&!fit?.problem;
  const ratings=drawing.ratings??reference;
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    load(undefined);fail(false);
    scopedFetch('/api/v1/catalog',{signal:abort.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const {models}=await response.json() as {models:Model[]};
      if(!abort.signal.aborted)load(models.filter(m=>!m.retired||
        keyOf(m)===current.module||keyOf(m)===current.inverter).sort((a,b)=>
          a.data.manufacturer.localeCompare(b.data.manufacturer)||a.data.model.localeCompare(b.data.model,undefined,{numeric:true})||b.version-a.version));
    }).catch(()=>{if(!abort.signal.aborted)fail(true);});
    return ()=>abort.abort();
  },[request,current.module,current.inverter]);
  const base=useMemo(()=>checkDrawing(drawing),[drawing]);
  const result=useMemo(()=>ready?previewReplacement(drawing,panelChanged?module:undefined,inverterChanged?inverter:undefined,
    {fit}):undefined,
    [ready,drawing,panelChanged,module,inverterChanged,inverter,fit]);
  function apply(){
    if(!result)return;
    try{
      const {next,problem}=result;
      if(!next)return report(problem);
      if(!change(next))return reject(true);
      close();
    }catch(e){report((e as Error).message);}
  }
  const total=drawing.panels.filter(p=>!p.variant).length;
  const devices=drawing.inverters.length;
  return createPortal(<dialog ref={ref} className="pe-picker" aria-labelledby="pe-title" onCancel={close} onKeyDown={e=>{
    e.stopPropagation();
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault();
  }}>
    <header><h2 id="pe-title">Project Equipment</h2>
      <a href="/catalog" target="_blank" rel="noreferrer">Equipment library ↗</a>
      <button onClick={()=>{report('');reload(request+1)}} disabled={!failed&&!models}>Refresh</button>
      <button aria-label="Close equipment picker" onClick={close}>×</button>
    </header>
    <div className="pe-tabs">{kinds.map(k=>{
      const m=k==='module'?module:inverter;
      const pin=pins?.[k];
      const rating=k==='module'?ratings.watts+' W':ratings.acKw+' kW';
      const name=choice[k]===current[k]?equipmentName(drawing,k)+' · '+rating+(pin?' · R'+pin.version:''):
        m?pinOf(m).label+' · R'+m.version:models?'Model unavailable':'Loading…';
      return <button key={k} aria-pressed={kind===k} aria-label={label[k]} title={name} onClick={()=>browse(k)}>
        <StudioIcon name={k==='module'?'panel':'bolt'} size={23}/>
        <span>{label[k]}{choice[k]===current[k]?' · Current':' · Selected'}<strong>{name}</strong></span>
      </button>;
    })}</div>
    {models?<Browser key={kind} models={models} kind={kind} current={current[kind]} selected={choice[kind]}
      choose={m=>{pick({...choice,[kind]:keyOf(m)});report('');}}/>:
      failed?<p role="alert">Equipment library unavailable. Refresh to try again.</p>:<p role="status">Loading equipment…</p>}
    {preview}
    {result&&<details className="pe-check">
      <summary>Engineering impact · {result.check?result.check.metrics['Array · kWp']+' kWp · '+result.check.limits+' limits · '+result.check.missing+' missing':'Connection needs attention'}</summary>
      <ImpactTable base={base} options={[{name:'Proposed',result}]}/>
    </details>}
    <footer>
      <div aria-live="polite">{disabled?<span role="alert">Editing is paused. Close the picker and check the drawing status.</span>:
        rejected?<span role="alert">{editMessage||'Check the drawing lock and draft recovery before applying.'}</span>:
        error?<span role="alert">{error}</span>:unavailable?<span role="alert">Selection unavailable. Choose another model or keep the current one.</span>:
        !changed?'Choose a panel, an inverter or both.':<>
          {panelChanged&&module?.data.kind==='module'&&<span>{module.data.watts} W · {total?total+' standard '+(total===1?'module':'modules'):'New panels'}</span>}
          {panelChanged&&inverterChanged&&' · '}
          {inverterChanged&&inverter?.data.kind==='inverter'&&<span>{inverter.data.acKw} kW · {devices?devices+' '+(devices===1?'inverter':'inverters'):'New inverters'}</span>}
          {panelChanged!==inverterChanged&&<small>{panelChanged?'Your current inverter stays unchanged.':'Your current panels stay unchanged.'}</small>}
          {panelChanged&&total<drawing.panels.length&&<small>Individually assigned modules keep their models.</small>}</>}</div>
      {choice[kind]!==current[kind]&&<button onClick={()=>{pick({...choice,[kind]:current[kind]});report('');}}>Keep current {kind==='module'?'panel':'inverter'}</button>}
      <button onClick={close}>Cancel</button>
      <button className="pe-apply" disabled={!ready} onClick={apply}>Apply equipment</button>
    </footer>
  </dialog>,document.body);
}
