import {equipment,type Equipment} from '../../../../api/src/projects/equipment-schema';
import {modelKey,type Kind} from '../../../../api/src/projects/equipment-types';
import {applicable,busFields,equipmentValues,labels,requiredRatings,specifications} from '../specifications';
import {extract,type Hints,type Line,type Variant} from './extract';

type Match={id:string;version:number;retired?:boolean;global?:boolean};
export type Batch={
  source:string;manufacturer:string;existing:Map<string,Match>;shared:boolean;
  publish:(id:string,data:Equipment,picture?:string,restore?:Match)=>Promise<unknown>;
};
export type Column={
  id:string;hints:Hints;values:Record<string,string>;selected:boolean;saved?:boolean;error?:string;
};

export function batchFields(kind:Kind,hybrid:boolean){
  const keys=kind==='module'?['watts','voc','vmp','imp','isc','efficiency','vmpCoeff']:
    ['pvDesign','acKw','maxKw','maxV',...busFields,'minMppt','maxMppt','trackers','mpptInputs','maxImp','maxIsc','efficiency'];
  const order=new Set(['manufacturer','model',...keys,...specifications(kind,hybrid).map(f=>f.key)]);
  return Array.from(order,key=>({key,label:labels[key],required:busFields.includes(key)||requiredRatings.includes(key)||
    ['model','manufacturer','mpptInputs'].includes(key)||kind==='module'&&['widthMm','heightMm'].includes(key)}));
}

export function columns(batch:Batch,kind:Kind,hybrid:boolean,lines:Line[],models:Variant[]):Column[]{
  const fields=batchFields(kind,hybrid);
  return models.map(model=>{
    const hints=extract(kind,lines,model);
    const values=Object.fromEntries(fields.map(({key})=>[key,hints[key]?.value??'']));
    values.manufacturer||=batch.manufacturer;
    const selected=!batch.existing.has(modelKey({kind,manufacturer:values.manufacturer,model:values.model}));
    return {id:crypto.randomUUID(),hints,values,selected};
  });
}

export function prepare(batch:Batch,kind:Kind,hybrid:boolean,cols:Column[],photoPage?:number){
  const fields=batchFields(kind,hybrid);
  const keys=cols.map(({values:v})=>modelKey({kind,manufacturer:v.manufacturer,model:v.model}));
  return cols.map(({values:v,hints},index)=>{
    const errors:Record<string,string>={};
    const pages:Record<string,number>={};
    const f=new FormData();
    f.set('source',batch.source);
    if(kind==='inverter')f.set('hybrid',hybrid?'yes':'no');
    for(const {key,label,required} of fields){
      if(!applicable(key,v.pvDesign==='Optimizer'))continue;
      const value=v[key]?.trim()??'';
      if(!value){
        if(required)errors[key]='Enter '+label;
        continue;
      }
      if(value===hints[key]?.value)pages[key]=hints[key].page;
      if(key==='mpptInputs'){
        const ports=value.split(/[\s,;/+]+/);
        if(ports.length===1&&Number.isInteger(+v.trackers)&&+v.trackers>1&&+v.trackers<=16)
          while(ports.length<+v.trackers)ports.push(ports[0]);
        for(const n of ports)f.append(key,n);
      }else f.set(key,value);
    }
    if(photoPage)pages.thumbnail=photoPage;
    f.set('verifiedPages',JSON.stringify(pages));
    const parsed=equipment.safeParse(equipmentValues(f,kind));
    if(!parsed.success)for(const issue of parsed.error.issues){
      const key=String(issue.path[0]??'ratings');
      errors[key]??=issue.code==='custom'?issue.message:'Check '+(labels[key]??key);
    }
    const match=batch.existing.get(keys[index]);
    const restore=match?.retired&&!match.global?match:undefined;
    const duplicate=!!match&&!restore||cols.some((c,i)=>c.saved&&keys[i]===keys[index]);
    if(duplicate)errors.model=match?.global?'Already in shared equipment':'Already in the library';
    else if(keys.some((key,i)=>i!==index&&cols[i].selected&&key===keys[index]))errors.model='Duplicate selection';
    return {errors,data:parsed.data,duplicate,restore};
  });
}
