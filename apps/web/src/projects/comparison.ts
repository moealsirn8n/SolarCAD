import type {Run} from '../../../api/src/drawings/yield';
import {reference} from '../../../api/src/drawings/ratings';
import {kw} from '../editor/sizing';
import {equipmentName,type Drawing} from '../editor/model';
import type {Table} from '../reports/export';
import type {Design} from './Projects';

export function matchRun(runs:Run[]|null|undefined,version:number,selected?:string){
  const active=runs?.filter(r=>!r.archived)??[];
  const valid=active.filter(r=>r.version===version);
  const run=selected?valid.find(r=>r.id===selected):valid[0];
  const state=runs===undefined?'Loading…':runs===null?'Unavailable':!runs.length?'No saved run':
    run?run.name:valid.length?'Select another run':runs.some(r=>r.version===version)?'Archived runs only':
    !active.length?'Archived runs only':active.every(r=>r.version<version)?'Older revisions only':'No run at this revision';
  return {valid,run,state};
}

export function differentInputs(runs:Run[]){
  const fields={
    'method':(r:Run)=>r.result.method,
    'location / time':({inputs:i}:Run)=>[i.latitude,i.longitude,i.timezone,i.year],
    'source / weather':({inputs:i}:Run)=>[i.source,i.weather.map(w=>[w.ghi,w.diffuse,w.cell])],
    'shade / albedo':({inputs:i}:Run)=>[i.obstacles,i.albedo],
    'AC limit':({inputs:i}:Run)=>i.ac,
    'loss / efficiency':({inputs:i}:Run)=>[i.loss,i.efficiency,i.gamma],
    'wiring / demand / storage':({inputs:i}:Run)=>i.flow
  };
  return Object.entries(fields).filter(([,get])=>new Set(runs.map(r=>JSON.stringify(get(r)))).size>1).map(([k])=>k);
}

export function column(design:Design,version:number,d:Drawing|null|undefined,runs:Run[]|null|undefined,chosen?:string){
  const {valid,run,state}=matchRun(runs,version,chosen);
  const dc=d?kw(d.panels,d):undefined;
  const ac=d?d.inverters.length*(d.ratings??reference).acKw:undefined;
  const name=d?.name??design.name;
  const label=name+' · v'+version;
  const r=run?.result,f=r?.flow?.total;
  const pin=(kind:'module'|'inverter')=>d?equipmentName(d,kind)+(d.equipment?.[kind]?' · R'+d.equipment[kind]!.version:''):undefined;
  const metrics={
    'DC capacity (kWp)':dc,'Modules':d?.panels.length,'Strings':d?.strings.length,'Inverters':d?.inverters.length,
    'Primary module':pin('module'),'Primary inverter':pin('inverter'),'AC capacity (kW)':ac,'DC / AC':ac&&dc!=null?dc/ac:null,
    'Method':r?.method,'Source':run&&run.inputs.source+' · '+run.inputs.year,'Study limit (kW AC)':run?.inputs.ac,
    'Annual AC (kWh)':r?.ac,'Specific yield (kWh/kWp)':r?.specific,'Shading loss (kWh)':r?.shadeLoss,'Clipping (kWh)':r?.clipping,
    'Mismatch (kWh)':f?.mismatch,'DC wiring (kWh)':f?.dcWire,'Conversion (kWh)':f?.conversion,
    'AC wiring (kWh)':f?.acWire,'Curtailment (kWh)':f?.curtailed,'Storage loss (kWh)':f?.storageLoss
  };
  return {design,version,label,metrics,valid,run,state,dc};
}
export type Column=ReturnType<typeof column>;
export const monthlyChoices={ac:'AC energy',shadeLoss:'Shading loss',clipping:'Clipping'};
export type Metric=keyof typeof monthlyChoices;
const delta=(n?:number,b?:number)=>n==null||b==null?null:n-b;
export function annualTable(cols:Column[]):Table{
  const keys=Object.keys(cols[0].metrics) as (keyof Column['metrics'])[];
  return {title:'Design comparison',heads:['Design',...cols.map(c=>c.label)],rows:[
    ['DC change (kWp)',...cols.map((c,i)=>i?delta(c.dc,cols[0].dc):'Baseline')],
    ['Simulation',...cols.map(c=>c.state)],
    ['Difference (kWh)',...cols.map(c=>delta(c.run?.result.ac,cols[0].run?.result.ac))],
    ...keys.map(k=>[k,...cols.map(c=>c.metrics[k])])
  ]};
}
export function monthlyTable(cols:Column[],metric:Metric):Table{
  const months=cols.find(c=>c.run)?.run?.result.monthly??[];
  return {title:monthlyChoices[metric]+' (kWh)',heads:['Month',...cols.map(c=>c.label)],
    rows:months.map(({month},i)=>[month,...cols.map(c=>c.run?.result.monthly[i]?.[metric])])};
}
