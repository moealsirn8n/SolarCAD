import type {ElectricalReport} from '../../../api/src/drawings/engineering';
import type {Run} from '../../../api/src/drawings/yield';
import type {Priced} from '../../../api/src/projects/pricing';
import type {Index} from '../projects/Projects';
import type {Table} from './export';

export function portfolio(index:Index,status:string):Table[]{
  const sites=new Map(index.sites.map(s=>[s.id,s.project]));
  const leads=new Map<string,Index['designs'][number]>();
  for(const d of index.designs){
    const id=d.site&&sites.get(d.site);
    if(!d.archived&&id&&(d.primaryFor===id||!leads.has(id)))leads.set(id,d);
  }
  const rows=index.projects.map(p=>{
    const d=leads.get(p.id);
    return [p.data.reference,p.data.name,p.data.archived?'ARCHIVED':p.data.status??'DRAFT',d?.name,d?.version,
      d?.primaryFor?'Designated':d?'Latest draft':'',d?d.modules*d.watts/1000:null,d?.acKw?d.acKw*d.inverters:null];
  }).filter(r=>!status||r[2]===status);
  return [{title:'Projects',heads:['Reference','Project','State','Drawing','Version','Selection','DC kWp','AC kW'],rows}];
}

export function engineering(r:ElectricalReport,materials:boolean):Table[]{
  const bom:Table={title:'Materials',heads:['Item','Quantity','Unit','Source'],rows:r.bom.map(b=>[b.item,b.quantity,b.unit,b.source])};
  if(materials)return [bom];
  return [
    {title:'Design basis',heads:['Parameter','Value'],rows:[['Basis',r.assumptions?.basis],['PV module',r.equipment?.module?.label],
      ['Inverter',r.equipment?.inverter?.label],['Plant AC kW',r.ac.acKw],['AC current A',r.ac.acA],
      ['Cold module °C',r.climate?.coldC],['Hot module °C',r.climate?.hotC],['Nominal storage kWh',r.summary.nominalKwh],
      ['Feeder change %',r.feeder?.percent],['Feeder loss kW',r.feeder?.lossKw]]},
    {title:'Strings',heads:['String','Inverter','MPPT','Modules','Voc V','Cold Voc V','Hot Vmp V','Imp A','Isc A'],rows:r.strings.map(({s,n,inv,voc,cold,hot,imp,isc})=>
      [s.name,inv>=0?'INV-'+(inv+1):'Unassigned',s.mppt,n,voc,cold,hot,imp,isc])},
    {title:'MPPT headroom',heads:['Inverter','MPPT','Strings','DC kWp','Voc V','Min Vmp V','Max Vmp V','Imp A','Isc A'],
      rows:r.margins.map(v=>[v.name,v.mppt,v.strings,v.kw,v.cold,v.hot,v.upper,v.imp,v.isc])},
    {title:'Cable schedule',heads:['Circuit','One way m','Area mm²','Drop %','Corrected A','Source'],
      rows:r.routes.map(a=>[a.label,a.route?.length,a.applied?.area,a.applied?.percent,a.applied?.ampacity,a.route?.source])},
    {title:'Findings',heads:['Level','Finding'],rows:r.findings.map(v=>[v.level,v.text])},bom
  ];
}
export function production(run:Run):Table[]{
  const r=run.result,f=r.flow;
  const sections:Table[]=[
    {title:'Study',heads:['Parameter','Value'],rows:[['Run',run.name],['Method',r.method],['Weather',run.inputs.source],['Year',run.inputs.year],['Annual AC kWh',r.ac],
      ['Specific yield kWh/kWp',r.specific],['Performance ratio %',r.pr==null?null:r.pr*100],['AC limit kW',run.inputs.ac],['Other loss %',run.inputs.loss],['Efficiency %',run.inputs.efficiency]]},
    {title:'Monthly production',heads:['Month','POA kWh/m²','DC kWh','AC kWh','Shade kWh','Clipping kWh'],rows:r.monthly.map(m=>[m.month,m.poa,m.dc,m.ac,m.shadeLoss,m.clipping])}
  ];
  if(f)sections.push(
    {title:'Wired assumptions',heads:['Parameter','Value'],rows:[
      ['Weakest module sensitivity',run.inputs.flow?.series?'Enabled':'Off'],['DC cable losses',run.inputs.flow?.cables?'Enabled':'Off'],
      ['AC feeder losses',run.inputs.flow?.feeder?'Enabled':'Off'],['Grid export limit kW',run.inputs.flow?.gridLimit??'Unrestricted'],
      ['Usable storage kWh',f.capacity],['Storage power kW',run.inputs.flow?.storage?.power],['Round-trip efficiency %',run.inputs.flow?.storage?.roundTrip],
      ['Annual curtailed kWh',f.total.curtailed],['Electrical limits flagged',f.limits]]},
    {title:'Inverters',heads:['Unit','DC kWp','AC kW','DC kWh','AC kWh','Clipping kWh','DC cable kWh'],rows:f.inverters.map(i=>[i.name,i.kw,i.limit,i.dc,i.ac,i.clipping,i.wire])},
    {title:'Energy balance',heads:['Month','Load','Direct','Charge','Discharge','Import','Export','Curtailed','AC wire','DC wire'],
      rows:f.monthly.map((m,i)=>[r.monthly[i].month,m.load,m.direct,m.charge,m.discharge,m.imported,m.exported,m.curtailed,m.acWire,m.dcWire])});
  return sections;
}
export function commercial(p:Priced):Table[]{
  const o=p.offer;
  const tables:Table[]=[{title:'Estimate · AED',heads:['Description','Quantity','Unit','Unit price','Amount'],rows:p.lines.map(l=>[l.item,l.quantity,l.unit,l.price,l.amount])},
    {title:'Summary',heads:['Item','AED'],rows:[['Direct cost',p.cost],['Markup · '+o.markup+'%',p.markup],['Tax input · '+o.tax+'%',p.tax],['Total',p.total]]}];
  if(p.energy)tables.push({title:'Annual scenario',heads:['Input','Value'],rows:[['Study',p.energy.name],['Weather source',p.energy.source],['Energy used on site (kWh)',p.energy.onsite],
    ['Exported (kWh)',p.energy.exported],['Avoided purchase (AED/kWh)',o.retail],['Export credit (AED/kWh)',o.credit],
    ['Maintenance (AED)',o.maintenance],['Net annual value (AED)',p.annual],['Simple payback (years)',p.payback??'Unavailable']]});
  return tables;
}
