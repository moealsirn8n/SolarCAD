import type {ElectricalReport} from '../../../api/src/drawings/engineering';
import type {Run} from '../../../api/src/drawings/yield';
import {equipmentName,type Drawing} from '../editor/model';
import {kw} from '../editor/sizing';
import type {Estimate,Priced} from '../../../api/src/projects/pricing';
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

function totals(r:ElectricalReport):Table[]{
  const c=r.capacity;
  return c?[{title:'PV connections',heads:['Capacity','Installed','Connected'],rows:[
    ['DC kWp',c.installedDc,c.connectedDc],['AC kW',c.installedAc,c.connectedAc],
    ['DC/AC',c.installedRatio,c.connectedRatio],['Connection %',100,c.completion],
    ['Disconnected strings kWp',c.disconnectedDc,null],['Unassigned kWp',c.unassignedDc,null]
  ]}]:[];
}

export function engineering(r:ElectricalReport,materials:boolean):Table[]{
  const bom:Table={title:'Materials',heads:['Item','Quantity','Unit','Source'],rows:r.bom.map(b=>[b.item,b.quantity,b.unit,b.source])};
  if(materials)return [bom,...totals(r)];
  return [
    {title:'Design basis',heads:['Parameter','Value'],rows:[['Basis',r.assumptions?.basis],['PV module',r.equipment?.module?.label],
      ['Inverter',r.equipment?.inverter?.label],['Plant AC kW',r.ac.acKw],['AC current A',r.ac.acA],
      ['Cold module °C',r.climate?.coldC],['Hot module °C',r.climate?.hotC],['Nominal storage kWh',r.summary.nominalKwh],
      ['Feeder change %',r.feeder?.percent],['Feeder loss kW',r.feeder?.lossKw]]},
    {title:'Strings',heads:['String','Inverter','MPPT','Port','Modules','Voc V','Cold Voc V','Hot Vmp V','Imp A','Isc A'],rows:r.strings.map(({s,n,inv,voc,cold,hot,coldReason,hotReason,imp,isc})=>
      [s.name,inv>=0?r.trackers[inv].name:'Unassigned',inv>=0?s.mppt:null,inv>=0?s.port??1:null,n,voc,cold??coldReason,hot??hotReason,imp,isc])},
    {title:'MPPT headroom',heads:['Inverter','MPPT','Strings','DC kWp','Voc V','Min Vmp V','Max Vmp V','Imp A','Isc A'],
      rows:r.margins.map(v=>[v.name,v.mppt,v.strings,v.kw,v.cold,v.hot,v.upper,v.imp,v.isc])},
    ...(r.boards?.length?[{title:'AC distribution boards',heads:['Board','Used ways','Total ways','kW','Load A','Rating A','Rating V','Source'],
      rows:r.boards.map(b=>[b.name,b.used,b.ways,b.kw,b.current,b.amps,b.volts,b.source])}]:[]),
    ...(r.combiners?.length?[{title:'DC combiners',heads:['Box','Mode','Used inputs','Total inputs','Output Isc A','Cold Voc V','Rating A','Rating V','Source'],
      rows:r.combiners.map(b=>[b.name,b.mode,b.used,b.inputs,b.isc,b.cold,b.maxA,b.maxV,b.source])}]:[]),
    {title:'Cable schedule',heads:['Circuit','One way m','Area mm²','Drop %','Corrected A','Source'],
      rows:r.routes.map(a=>[a.label,a.route?.length,a.applied?.area,a.applied?.percent,a.applied?.ampacity,a.route?.source])},
    {title:'Findings',heads:['Level','Finding'],rows:r.findings.map(v=>[v.level,v.text])},bom,...totals(r)
  ];
}
export function production(run:Run):Table[]{
  const r=run.result,f=r.flow;
  const sections:Table[]=[
    {title:'Study',heads:['Parameter','Value'],rows:[['Run',run.name],['Method',r.method],['Energy basis',r.method==='SC-Y2'?'Electrically connected model':'Preliminary whole-array potential'],['Weather',run.inputs.source],['Year',run.inputs.year],['Annual AC kWh',r.ac],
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
    {title:'Energy balance',heads:['Month','Load kWh','Direct kWh','Charge kWh','Discharge kWh','Import kWh','Export kWh','Curtailed kWh','AC wire kWh','DC wire kWh'],
      rows:f.monthly.map((m,i)=>[r.monthly[i].month,m.load,m.direct,m.charge,m.discharge,m.imported,m.exported,m.curtailed,m.acWire,m.dcWire])});
  sections.push(...studyInputs(run));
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

export function sourceTables(d:Drawing,version:number,r:ElectricalReport):Table[]{
  const a=r.ratings,pin=(kind:'module'|'inverter')=>equipmentName(d,kind)+(d.equipment?.[kind]?' · R'+d.equipment[kind]!.version:'');
  const counts=new Map<string,number>();
  for(const {variant:m} of d.panels){
    const key=m?m.id+'/'+m.version:'primary';
    counts.set(key,(counts.get(key)??0)+1);
  }
  return [
    {title:'System overview',heads:['Saved design','Value'],rows:[
      ['Drawing',d.name+' · v'+version],['DC capacity (kWp)',kw(d.panels,d)],['AC nameplate (kW)',r.ac.acKw],
      ['Modules',d.panels.length],['Strings',d.strings.length],['Primary PV module',pin('module')],
      ['Primary size (mm)',(d.footprint?.widthMm??1000)+' × '+(d.footprint?.heightMm??2000)],
      ['Inverters',d.inverters.length],['Inverter',pin('inverter')],['Per inverter (kW AC)',a.acKw],
      ['MPPTs per inverter',(d.equipment?.inverter?d.equipment.trackers:d.engineering?.trackerCount)??'Not verified'],['DC maximum (V)',a.maxV],
      ['MPPT minimum (V)',a.minMppt],['MPPT maximum (V)',a.maxMppt],
      ['Cold module (°C)',r.climate?.coldC],['Hot module (°C)',r.climate?.hotC],
      ['Engineering screening',r.method+' · '+r.findings.length+' findings · '+r.findings.filter(f=>f.level==='Limit').length+' limits']
    ]},
    {title:'Module ratings',heads:['Model','Quantity','W','Voc V','Vmp V','Imp A','Isc A','System max V','Voc %/°C','Vmp %/°C'],
      rows:[{...a,key:'primary',model:pin('module')},...r.variants.map(v=>({...v,key:v.id+'/'+v.version,model:v.label+' · R'+v.version}))]
        .map(m=>[m.model,counts.get(m.key)??0,m.watts,m.voc,m.vmp,m.imp,m.isc,m.systemV,m.vocCoeff,m.vmpCoeff])},...totals(r)
  ];
}

function studyInputs(run:Run):Table[]{
  const {inputs:i,result:r}=run;
  const tables:Table[]=[
    {title:'Simulation inputs',heads:['Parameter','Value'],rows:[
      ['Saved simulation',run.name+' · v'+run.version+' · '+r.method],['Saved at',run.created],['Weather source',i.source],['Year',i.year],
      ['Latitude (°)',i.latitude],['Longitude (°)',i.longitude],['Time zone',i.timezone],['Albedo (fraction)',i.albedo],
      ['Obstacles and parapets',i.obstacles?'Included':'Excluded'],['Power coefficient (%/°C)',i.gamma],['Loss (%)',i.loss],
      ['Efficiency (%)',i.efficiency],['Simulation AC limit (kW)',i.ac],
      ...(i.flow?[
        ['Series sensitivity',i.flow.series?'Enabled':'Off'],['DC wiring',i.flow.cables?'Enabled':'Off'],
        ['AC feeder',i.flow.feeder?'Enabled':'Off'],['Grid export limit (kW)',i.flow.gridLimit??'Unrestricted'],
        ['Usable storage (kWh)',i.flow.storage?.usable],['Storage limit (kW)',i.flow.storage?.power],
        ['Round trip (%)',i.flow.storage?.roundTrip]
      ]:[])
    ]},
    {title:'Weather profile',heads:['Month','GHI (kWh/m²/day)','Diffuse (%)','Cell (°C)'],
      rows:i.weather.map((w,n)=>[r.monthly[n].month,w.ghi,w.diffuse,w.cell])}
  ];
  if(i.flow)tables.push({title:'Daily demand',heads:['Local hour','Demand (kW)'],rows:i.flow.demand.map((v,n)=>[n,v])});
  return tables;
}

// Construct the customer document from an allowlist. Internal cost lines, markup and estimate notes stay in Estimates.
export function proposal(source:Table[],run?:Run,estimate?:Estimate):Table[]{
  const [overview,ratings]=source;
  const tables=[overview];
  if(run){
    const r=run.result;
    tables.push({title:'Expected production',heads:['Annual estimate','Value'],rows:[
      ['AC energy (kWh)',r.ac],['Specific yield (kWh/kWp)',r.specific],['Shading loss (kWh)',r.shadeLoss],
      ['Clipping (kWh)',r.clipping],['Performance ratio (%)',r.pr==null?null:r.pr*100]
    ]},{title:'Monthly production',heads:['Month','Energy (kWh)'],rows:r.monthly.map(m=>[m.month,m.ac])});
  }
  if(estimate){
    const p=estimate.data;
    tables.push({title:'Project price',heads:['Estimate R'+estimate.revision,'Value'],rows:[
      ['Subtotal (AED)',Math.round((p.total-p.tax)*100)/100],['Tax (%)',p.offer.tax],['Tax (AED)',p.tax],['Total (AED)',p.total]
    ]});
    if(p.energy)tables.push(...commercial(p).filter(t=>t.title==='Annual scenario'));
  }
  tables.push(ratings);
  if(run)tables.push(...studyInputs(run));
  return tables;
}
