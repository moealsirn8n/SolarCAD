import type {Drawing} from '../model';

export type Difference={name:string;action:'Added'|'Removed'|'Changed';detail:string};
function show(value:unknown):string{
  if(value==null)return '—';
  if(typeof value==='object'){
    if('version' in value&&'label' in value)return value.label+' R'+value.version;
    if(Array.isArray(value))return value.length+' items';
    return Object.keys(value).join(', ');
  }
  return String(value);
}
export function differences(a:Drawing,b:Drawing){
  const changes:Difference[]=[];
  const same=(x:unknown,y:unknown)=>JSON.stringify(x)===JSON.stringify(y);
  function fields(name:string,before:object,after:object){
    const x=before as Record<string,unknown>,y=after as Record<string,unknown>;
    const details=[];
    for(const k of new Set([...Object.keys(x),...Object.keys(y)])){
      if(same(x[k],y[k]))continue;
      const from=show(x[k]),to=show(y[k]);
      details.push(k+(from===to?' updated':' '+from+' → '+to));
    }
    if(details.length)changes.push({name,action:'Changed',detail:details.join(' · ')});
  }
  type Item={id:string;name?:string};
  function objects(name:string,x:Item[]=[],y:Item[]=[]){
    const lookup=new Map(x.map(o=>[o.id,o]));
    y.forEach((o,i)=>{
      const was=lookup.get(o.id),label=o.name||name+' '+(i+1);
      if(!was)changes.push({name:label,action:'Added',detail:o.id.slice(0,8)});
      else fields(label,was,o);
      lookup.delete(o.id);
    });
    x.forEach((o,i)=>{if(lookup.has(o.id))changes.push({name:o.name||name+' '+(i+1),action:'Removed',detail:o.id.slice(0,8)});});
  }
  fields('Drawing',{name:a.name},{name:b.name});
  fields('Catalog',a.equipment??{},b.equipment??{});
  fields('Ratings',a.ratings??{},b.ratings??{});
  fields('Module dimensions',a.footprint??{},b.footprint??{});
  fields('Temperatures',a.climate??{},b.climate??{});
  fields('Roof',{...a.roof,regions:undefined},{...b.roof,regions:undefined});
  if(!a.roofPlan!==!b.roofPlan||a.roofPlan?.png!==b.roofPlan?.png){
    const plan=(b.roofPlan??a.roofPlan)!;
    changes.push({name:'Roof plan',action:!a.roofPlan?'Added':!b.roofPlan?'Removed':'Changed',
      detail:plan.source==='image'?'Image':plan.source?.toUpperCase()??'PDF page '+plan.page});
  }else if(a.roofPlan&&b.roofPlan){
    fields('Roof plan',{...a.roofPlan,png:undefined},{...b.roofPlan,png:undefined});
  }
  objects('Region',a.roof.regions,b.roof.regions);
  objects('Structure',a.structures,b.structures);
  objects('Panel',a.panels,b.panels);
  objects('INV-',a.inverters,b.inverters);
  objects('String',a.strings,b.strings);
  objects('Layer',a.layers,b.layers);
  objects('Linework',a.linework,b.linework);
  objects('Dimension',a.dimensions,b.dimensions);
  fields('Groups',a.groupNames??{},b.groupNames??{});
  fields('Electrical',a.engineering??{},b.engineering??{});
  fields('Single-line diagram',a.sheet??{},b.sheet??{});
  fields('Optimization',a.layout??{},b.layout??{});
  return changes;
}
