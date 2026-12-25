import {inverterName} from './inverterName';
import {capacity} from './capacity';
import {inputCount,trackerCount} from './topology';
import {panelDirections} from './solar';
import {reference} from './ratings';
import type {validateSave} from './validation';
type Drawing=Pick<ReturnType<typeof validateSave>['drawing'],'ratings'|'panels'|'strings'|'inverters'|'structures'|'equipment'|'engineering'|'climate'> & {roof?:Partial<import('./geometry').Roof>};
function cap(a?:number,b?:number){return a===undefined?b:b===undefined?a:Math.min(a,b);}
function limits(d:Drawing,inverter:string|null,mppt:number){
  const r=d.ratings??reference;
  const t=d.engineering?.trackers.find(t=>t.inverter===inverter&&t.mppt===mppt);
  const ports=inputCount(d,inverter,mppt);
  const start=d.equipment?.mpptInputs?.slice(0,mppt-1).reduce((n,v)=>n+v,0)??0;
  const read=(a:(number|null)[]|undefined,index:number)=>a?.[a.length===1?0:index]??undefined;
  const sockets=Array.from({length:ports},(_,index)=>({
    port:index+1,name:String.fromCharCode(64+mppt)+(index+1),
    imp:cap(read(d.equipment?.inputImp,start+index),read(t?.inputImp,index)),
    isc:cap(read(d.equipment?.inputIsc,start+index),read(t?.inputIsc,index))
  }));
  return {sockets,maxV:cap(r.maxV,t?.maxV),maxImp:cap(d.equipment?.mpptImp?.[mppt-1]??r.maxImp,t?.maxImp),
    maxIsc:cap(d.equipment?.mpptIsc?.[mppt-1]??r.maxIsc,t?.maxIsc),
    minMppt:Math.max(r.minMppt??0,t?.minMppt??0)||undefined,maxMppt:cap(r.maxMppt,t?.maxMppt),ports,source:t?.source};
}

export type Severity='Critical'|'Error'|'Warning'|'Recommendation'|'Passed'|'Not verified';
export type Finding={level:'Limit'|'Review'|'Missing';text:string;stringId?:string;strings?:string[];
  severity?:Severity;source?:string;fix?:string;actual?:number;limit?:number;unit?:string;blockConnection?:boolean};
export function severityOf(f:Finding):Severity{
  return f.severity??(f.level==='Limit'?'Critical':f.level==='Missing'?'Not verified':'Warning');
}
export function delta(actual:number,limit:number,unit:string){
  return {actual,limit,unit};
}
// Until a device has a specific PV path, screen each string against its declared DC limit.
export function scheduledDc(a:NonNullable<Drawing['engineering']>['equipment'][number]){
  return a.kind==='DC isolator'||(!['Battery','Optimizer','AC protection','Transformer','Mounting structure'].includes(a.kind)
    &&(a.circuit==='DC'||a.circuit==='AC/DC'));
}
export function scheduledVoltage(d:Drawing){
  return Math.min(...(d.engineering?.equipment??[]).filter(a=>!a.feed&&scheduledDc(a)).map(a=>a.volts??Infinity));
}
export function optimizerProfile(d:Drawing){
  const e=d.equipment;
  const active=e?.pvDesign==='Optimizer'||!e?.pvDesign&&(/solar\s*edge/i.test(e?.inverter?.label??'')||d.engineering?.equipment.some(a=>a.kind==='Optimizer'));
  const documented=!!(e?.pvDesign==='Optimizer'&&e.ruleSource&&e.minSeries&&e.maxSeries&&e.seriesKw);
  const perUnit=e?.pvDesign==='Optimizer'&&e.optimizerModel&&e.ruleSource?e.modulesPerOptimizer:undefined;
  // Only fixed grouping rules justify a quantity. Never share a device across two strings.
  const requiredUnits=perUnit&&d.panels.length%perUnit===0&&d.strings.every(s=>s.panels.length%perUnit===0)
    ?d.panels.length/perUnit:undefined;
  return {active:!!active,documented,unequal:documented&&e?.unequalAllowed==='Yes',perUnit,requiredUnits};
}
export function kw(modules:number|string[]|Drawing['panels'],d:Drawing){
  const watts=(d.ratings??reference).watts;
  if(typeof modules==='number')return modules*watts/1000;
  let total=0;
  for(const item of modules)total+=(typeof item==='string'?d.panels.find(p=>p.id===item):item)?.variant?.watts??watts;
  return total/1000;
}
export function adjusted(volts:number,coefficient?:number,temperature?:number){
  if(coefficient===undefined||temperature===undefined)return undefined;
  return volts*(1+coefficient*(temperature-25)/100);
}
const exceeds=(a:number,b:number)=>a-b>1e-8;
// Supplement missing datasheet fields without modifying pinned catalog revisions.
export function thermalKey(d:Drawing,variant?:NonNullable<Drawing['panels'][number]['variant']>){
  const pin=variant??d.equipment?.module;
  if(pin)return pin.id+'/'+pin.version;
  const m=d.ratings??reference;
  return [d.ratings?'manual':'reference',m.watts,m.voc,m.vmp,m.imp,m.isc].join('/');
}
export function thermalModels(d:Drawing){
  const byId=new Map(d.panels.map(p=>[p.id,p.variant]));
  const models=new Map<string,{model:string;name:string;vocCoeff?:number;vmpCoeff?:number}>();
  for(const s of d.strings)for(const id of s.panels){
    const v=byId.get(id),spec=v??d.ratings??reference,model=thermalKey(d,v);
    if(!models.has(model))models.set(model,{model,name:v?.label??d.equipment?.module?.label??(d.ratings?'Manual module':'Reference module'),
      vocCoeff:spec.vocCoeff,vmpCoeff:spec.vmpCoeff});
  }
  return [...models.values()];
}
// Block a new incompatible assignment without locking legacy drawings out of draft saves.
export function connectionConflict(before:Drawing,next:Drawing){
  if(next.strings===before.strings)return;
  const changed=new Set(next.strings.filter(s=>{
    if(!s.inverter||!s.panels.length)return false;
    const previous=before.strings.find(x=>x.id===s.id);
    return !previous||previous.inverter!==s.inverter||previous.mppt!==s.mppt||
      (previous.port??1)!==(s.port??1)||previous.panels.length!==s.panels.length||
      s.panels.some(id=>!previous.panels.includes(id));
  }).map(s=>s.id));
  if(!changed.size)return;
  return sizing(next).findings.find(f=>f.blockConnection&&(f.strings??[f.stringId??'']).some(id=>changed.has(id)));
}
export function sizing(d:Drawing) {
  const extra=new Map(d.engineering?.thermal?.map(t=>[t.model,t]));
  const withCoefficients=<T extends {vocCoeff?:number;vmpCoeff?:number}>(spec:T,key:string)=>{
    const t=extra.get(key);
    return t?{...spec,vocCoeff:spec.vocCoeff??t.vocCoeff,vmpCoeff:spec.vmpCoeff??t.vmpCoeff}:spec;
  };
  const r=withCoefficients(d.ratings??reference,thermalKey(d));
  const coldVoc=adjusted(r.voc,r.vocCoeff,d.climate?.coldC);
  const hotVmp=adjusted(r.vmp,r.vmpCoeff,d.climate?.hotC);
  const coldVmp=adjusted(r.vmp,r.vmpCoeff,d.climate?.coldC);
  const findings:Finding[]=[];
  const missing:string[]=[];
  if(!d.climate)missing.push('cell temperatures');
  if(r.vocCoeff===undefined)missing.push('Voc coefficient');
  if(r.vmpCoeff===undefined)missing.push('Vmp coefficient');
  if(!r.systemV)missing.push('module system voltage');
  if(!r.minMppt||!r.maxMppt)missing.push('MPPT voltage range');
  if(!r.maxImp)missing.push('MPPT operating current');
  if(!r.maxIsc)missing.push('MPPT short-circuit current');
  if(!r.maxKw)missing.push('inverter PV power limit');
  if(d.panels.length&&missing.length)findings.push({level:'Missing',text:'Unchecked inputs · '+missing.join(', ')});
  // This is a data consistency flag, not an electrical design tolerance.
  if(d.panels.length&&Math.abs(r.imp*r.vmp-r.watts)>r.watts*.01)
    findings.push({level:'Review',text:`Vmp × Imp gives ${(r.imp*r.vmp).toFixed(2)} W versus ${r.watts} W rated. Check the module data.`});
  const orientation=panelDirections(d);
  const byId=new Map(d.panels.map(p=>[p.id,p]));
  const optimizer=optimizerProfile(d);
  for(const s of d.strings){
    const plan=s.optimizers;
    if(!plan)continue;
    const stale=plan.groups.flat().join('/')!==s.panels.join('/');
    const mismatch=!optimizer.active||!!d.equipment?.optimizerModel&&plan.model!==d.equipment.optimizerModel||
      !!optimizer.perUnit&&plan.groups.some(g=>g.length!==optimizer.perUnit);
    findings.push({level:stale||mismatch?'Limit':'Missing',strings:[s.id],
      text:s.name+' · '+plan.model+' · '+(stale?'String order changed. Rebuild optimizer wiring.':mismatch?'Check optimizer architecture, model and grouping.':'Optimizer output wiring and manufacturer limits not verified.')});
  }
  const eq=d.equipment;
  const source=eq?.inverter?eq.inverter.label+' R'+eq.inverter.version:d.ratings?'Drawing inverter ratings':'Reference example';
  const identity=(id:string)=>thermalKey(d,byId.get(id)?.variant);
  const electrical=(id:string)=>{
    const v=byId.get(id)?.variant,spec=v?withCoefficients(v,thermalKey(d,v)):r;
    return [spec.watts,spec.voc,spec.vmp,spec.imp,spec.isc,spec.vocCoeff,spec.vmpCoeff].join('/');
  };
  const technology=(id:string)=>{const v=byId.get(id)?.variant;return (v?v.technology:eq?.technology)?.trim().toLowerCase();};
  if(optimizer.active){
    const required=eq?.optimizerModel;
    const units=d.engineering?.equipment.filter(a=>a.kind==='Optimizer')??[];
    if(!optimizer.documented||!required||!units.length||units.some(a=>!a.catalog))
      findings.push({level:'Missing',text:'Optimizer pairing not verified. Confirm the approved model, quantity and string rules with the vendor.'});
    if(!optimizer.perUnit||!eq?.optimizerInputIsc||!eq.optimizerInputV||!eq.optimizerInputW)
      findings.push({level:'Missing',text:'Optimizer quantity or module input limits not verified. Check the grouping, input watts, Voc and Isc against the model data.'});
    const scheduled=units.reduce((n,a)=>n+a.quantity,0);
    if(optimizer.requiredUnits!=null&&scheduled!==optimizer.requiredUnits){
      const short=scheduled<optimizer.requiredUnits;
      findings.push({level:short?'Limit':'Review',severity:short?'Error':'Warning',source:eq?.ruleSource,
        text:required+' · '+scheduled+' optimizers scheduled, '+optimizer.requiredUnits+' required for '+d.panels.length+' modules.',
        fix:'Check the equipment schedule and documented grouping. Record any spare units separately.'});
    }
    if(optimizer.perUnit&&d.panels.length%optimizer.perUnit)
      findings.push({level:'Limit',severity:'Error',source:eq?.ruleSource,text:required+' · '+d.panels.length+' modules cannot form groups of '+optimizer.perUnit+'.',
        fix:'Review module count and optimizer grouping against the design guide.'});
    if(required)for(const unit of units)if(unit.catalog&&unit.catalog.label.trim().toLowerCase()!==required.trim().toLowerCase())
      findings.push({level:'Limit',severity:'Error',source:eq.ruleSource??source,text:unit.catalog.label+' · Inverter requires '+required+'.',
        fix:'Verify the exact optimizer and inverter pairing or choose a matching revision.'});
  }
  const rows=d.strings.map(s=>{
    const n=s.panels.length;
    const limit=limits(d,s.inverter,s.mppt);
    const inv=d.inverters.findIndex(i=>i.id===s.inverter);
    const specs=s.panels.map(id=>{
      const v=byId.get(id)?.variant;
      return v?withCoefficients(v,thermalKey(d,v)):r;
    });
    const voc=specs.reduce((v,m)=>v+m.voc,0),vmp=specs.reduce((v,m)=>v+m.vmp,0);
    const thermal=(key:'voc'|'vmp',temp?:number)=>{
      const values=specs.map(m=>adjusted(m[key],key==='voc'?m.vocCoeff:m.vmpCoeff,temp));
      return !n||values.includes(undefined)?undefined:(values as number[]).reduce((a,b)=>a+b,0);
    };
    const cold=thermal('voc',d.climate?.coldC),hot=thermal('vmp',d.climate?.hotC),upper=thermal('vmp',d.climate?.coldC);
    const known=specs.flatMap(m=>m.systemV?[m.systemV]:[]);
    const system=known.length?Math.min(...known):undefined;
    const limiting=specs.find(m=>m.systemV===system);
    const moduleSource=limiting&&'label' in limiting?limiting.label+' R'+limiting.version:
      eq?.module?eq.module.label+' R'+eq.module.version:'Drawing module ratings';
    const issues:Finding[]=[];
    function warn(text:string,level:Finding['level']='Review',data:Partial<Finding>={}){
      issues.push({level,...data,text:s.name+(inv>=0?' · '+inverterName(d,inv)+' / MPPT '+s.mppt:'')+' · '+text,stringId:s.id});
    }
    function check(label:string,value:number|undefined,limit:number|undefined,min=false,absolute=false) {
      if(value===undefined||limit===undefined)return;
      if(min?exceeds(limit,value):exceeds(value,limit))
        warn(`${label} ${value.toFixed(2)} V ${min?'below':'above'} ${limit} V`,absolute?'Limit':'Review',
          {...delta(value,limit,'V'),source:label.includes('module')?moduleSource:source,
           fix:min?'Increase series length within all voltage limits.':'Try a shorter string or equipment with an adequate voltage rating.'});
    }
    if(n) {
      if(inv>=0&&d.climate&&specs.some(m=>m.vmpCoeff===undefined))warn('Vmp temperature coefficient missing. Hot and cold MPPT voltage checks skipped.','Missing');
      if(known.length<n&&(inv>=0||known.length))warn('Module system voltage missing for '+(n-known.length)+' module(s). Known limits still apply.','Missing');
      if(cold===undefined&&inv>=0)warn('Cold Voc not verified. Enter cell temperature and each Voc coefficient.','Missing');
      if(new Set(s.panels.map(identity)).size>1)warn('Mixed module revisions · verify compatibility before wiring.');
      if(!optimizer.active&&(new Set(s.panels.map(electrical)).size>1||new Set(s.panels.map(technology).filter(Boolean)).size>1))
        warn('Incompatible module technology or electrical ratings. Group matching modules.','Limit',{severity:'Error',blockConnection:true});
      if(inv>=0){
        const countLimit=eq?.minSeries&&n<eq.minSeries?eq.minSeries:eq?.maxSeries&&n>eq.maxSeries?eq.maxSeries:undefined;
        if(eq&&countLimit!==undefined)
          warn('Series count '+n+' outside manufacturer range '+(eq.minSeries??'—')+' to '+(eq.maxSeries??'—'),'Limit',{source:eq?.ruleSource??source,severity:'Error',blockConnection:true,...delta(n,countLimit,'modules'),fix:'Use a manufacturer-permitted series length or choose a different inverter.'});
        const power=specs.reduce((sum,m)=>sum+m.watts,0)/1000;
        if(eq?.seriesKw&&exceeds(power,eq.seriesKw))warn('String power '+power.toFixed(3)+' kWp above '+eq.seriesKw+' kWp','Limit',
          {...delta(power,eq.seriesKw,'kWp'),source:eq.ruleSource??source,blockConnection:true});
        if(optimizer.active)warn('Optimizer output requires vendor verification. Raw module voltages are illustrative. '+(eq?.ruleSource??'Add the design rule document.'),'Missing');
      }
      if(new Set(s.panels.map(id=>orientation.get(id))).size>1)warn('Mixed or unknown mounting orientations.');
      if(optimizer.active&&eq?.optimizerModel){
        if(optimizer.perUnit&&n%optimizer.perUnit)warn(eq.optimizerModel+' · '+n+' modules cannot form groups of '+optimizer.perUnit+'.','Limit',
          {severity:'Error',blockConnection:true,source:eq.ruleSource,fix:'Use complete optimizer groups within each string.'});
        const perModule=(name:string,actual:number,max:number|undefined,unit:string)=>{
          if(max&&exceeds(actual,max))warn(eq.optimizerModel+' · '+name+' '+actual.toFixed(2)+' '+unit+' above '+max+' '+unit,'Limit',
            {...delta(actual,max,unit),source:eq.ruleSource??source,blockConnection:true,fix:'Use a module within the documented optimizer input limits.'});
        };
        perModule('Module power',Math.max(...specs.map(m=>m.watts)),eq.optimizerInputW,'W');
        perModule('Module STC Isc',Math.max(...specs.map(m=>m.isc)),eq.optimizerInputIsc,'A');
        perModule('Module STC Voc',Math.max(...specs.map(m=>m.voc)),eq.optimizerInputV,'V');
        const coldValues=specs.flatMap(m=>adjusted(m.voc,m.vocCoeff,d.climate?.coldC)??[]);
        if(coldValues.length)perModule('Module cold Voc',Math.max(...coldValues),eq.optimizerInputV,'V');
      }
      if(!optimizer.active){
      check('STC Voc / module',voc,system,false,true);
      check('Cold Voc / module',cold,system,false,true);
      if(inv>=0) {
        check('STC Voc / inverter',voc,limit.maxV,false,true);
        check('Cold Voc / inverter',cold,limit.maxV,false,true);
        check('STC Vmp',vmp,limit.minMppt,true);
        check('STC Vmp',vmp,limit.maxMppt);
        check('Hot Vmp',hot,limit.minMppt,true);
        check('Cold Vmp',upper,limit.maxMppt);
        check('Startup Voc',voc,eq?.startupV,true);
      }
      }
    }
    findings.push(...issues);
    const reason=(field:'vocCoeff'|'vmpCoeff')=>!n?'Empty string':[
      !d.climate?'Set cell °C':'',
      specs.some(m=>m[field]==null)?'Add '+(field==='vocCoeff'?'Voc':'Vmp')+' %/°C':''
    ].filter(Boolean).join(' + ')||undefined;
    return {s,n,inv,voc,vmp,cold,hot,upper,coldReason:reason('vocCoeff'),hotReason:reason('vmpCoeff'),imp:Math.max(0,...specs.map(m=>m.imp)),isc:Math.max(0,...specs.map(m=>m.isc)),power:specs.reduce((sum,m)=>sum+m.watts,0)/1000,issues};
  });
  const inverters=d.inverters.map((v,i)=>{
    const connected=rows.filter(row=>row.inv===i&&row.n);
    const power=connected.reduce((sum,row)=>sum+row.power,0);
    const name=inverterName(d,i);
    if(!connected.length)findings.push({text:name+' · No connected strings.',level:'Review'});
    const members=connected.map(x=>'MPPT '+x.s.mppt+' / '+x.s.name).join(', ');
    if(eq?.maxRatio&&exceeds(power/r.acKw,eq.maxRatio))findings.push({text:name+' · DC/AC '+(power/r.acKw).toFixed(3)+' above '+eq.maxRatio+' · '+members,fix:'Redistribute DC power within the documented DC/AC ratio.',
      level:'Limit',severity:'Error',source:eq.ruleSource??source,...delta(power/r.acKw,eq.maxRatio,'ratio'),strings:connected.map(x=>x.s.id)});
    if(r.maxKw&&exceeds(power,r.maxKw))findings.push({strings:connected.map(x=>x.s.id),...delta(power,r.maxKw,'kWp'),source,text:`${name} · ${power.toFixed(3)} kWp above ${r.maxKw} kWp PV rating · ${members}`,level:'Limit',fix:'Move strings to another compatible inverter or increase the permitted PV capacity.'});
    const sumIsc=connected.reduce((sum,r)=>sum+r.isc,0);
    if(!optimizer.active&&eq?.totalIsc&&exceeds(sumIsc,eq.totalIsc))findings.push({level:'Limit',strings:connected.map(r=>r.s.id),
      text:name+' · Total PV Isc '+sumIsc.toFixed(2)+' A above '+eq.totalIsc+' A · '+members,source:eq.ruleSource??source,...delta(sumIsc,eq.totalIsc,'A'),
      fix:'Move strings to another inverter. Changing ports on this inverter cannot reduce total current.'});
    const inputs=Array.from({length:trackerCount(d)},(_,i)=>i+1).map(mppt=>{
      const group=connected.filter(row=>row.s.mppt===mppt);
      const imp=group.reduce((sum,row)=>sum+row.imp,0);
      const isc=group.reduce((sum,row)=>sum+row.isc,0);
      const label=name+' / MPPT '+mppt;
      const issues:Finding[]=[];
      const limit=limits(d,v.id,mppt);
      const trackerPower=group.reduce((sum,r)=>sum+r.power,0);
      if(eq?.parallelLimit&&group.length>eq.parallelLimit)issues.push({level:'Limit',severity:'Error',blockConnection:true,source:eq.ruleSource??source,
        text:label+' · '+group.length+' strings exceed the manufacturer maximum of '+eq.parallelLimit+' · '+group.map(r=>r.s.name).join(', '),
        ...delta(group.length,eq.parallelLimit,'strings'),fix:'Move excess strings onto independent trackers. A combiner cannot increase this limit.'});
      if(eq?.trackerKw&&exceeds(trackerPower,eq.trackerKw))issues.push({level:'Limit',source:eq.ruleSource??source,...delta(trackerPower,eq.trackerKw,'kWp'),
        text:label+' · PV power '+trackerPower.toFixed(3)+' kWp above '+eq.trackerKw+' kWp',fix:'Transfer a string to a tracker with enough spare power.'});
      if(eq?.sameFacing==='Required'&&new Set(group.flatMap(row=>row.s.panels.map(id=>orientation.get(id))).filter(Boolean)).size>1)
        issues.push({level:'Limit',severity:'Error',blockConnection:true,source:eq.ruleSource??source,
          text:label+' · Manufacturer requires matching tilt and azimuth · '+group.map(r=>r.s.name).join(', '),
          fix:'Place each orientation on a separate MPPT.'});
      if(group.length>1){
        const ids=group.flatMap(row=>row.s.panels);
        const incompatible=(why:string)=>issues.push({level:'Limit',severity:'Error',blockConnection:true,source:eq?.ruleSource??'Parallel string design rule',
          text:label+' · '+why+' · '+group.map(r=>r.s.name+' ('+r.n+')').join(', '),
          fix:'Use matching strings or move a string to a separate compatible MPPT.'});
        if(!optimizer.active&&new Set(group.map(r=>r.n)).size>1)incompatible('Equal panel counts required on a shared MPPT');
        if(optimizer.active&&optimizer.documented&&!optimizer.unequal&&new Set(group.map(r=>r.n)).size>1)incompatible('Optimizer profile requires equal string lengths');
        if(!optimizer.active&&(new Set(ids.map(electrical)).size>1||new Set(ids.map(technology).filter(Boolean)).size>1))
          incompatible('Module electrical characteristics or technologies differ');
        if(ids.some(id=>!technology(id)))issues.push({level:'Missing',text:label+' · Module technology not verified. Confirm compatibility from the module datasheets.'});
        if(new Set(ids.map(identity)).size>1)issues.push({level:'Review',text:label+' · Different model or revision. Check datasheet compatibility.'});
        const directions=new Set(group.flatMap(row=>row.s.panels.map(id=>orientation.get(id))).filter(Boolean));
        if(eq?.sameFacing!=='Required'&&directions.size>1)issues.push({level:'Review',text:label+' · Different mounting orientations across parallel strings.',source:'Panel tilt and azimuth',fix:'Place unlike roof orientations on independent MPPTs.'});
      }
      if(!optimizer.active&&group.length>1&&new Set(group.map(r=>r.vmp.toFixed(6))).size>1)
        issues.push({level:'Review',text:label+' · Parallel strings have different STC operating voltages.'});
      if(group.length&&limit.minMppt&&limit.maxMppt&&limit.minMppt>=limit.maxMppt)
        issues.push({level:'Limit',text:label+' · No common MPPT voltage range.'});
      if(!optimizer.active)for(const socket of limit.sockets){
        const members=group.filter(row=>(row.s.port??1)===socket.port);
        if(!members.length)continue;
        for(const k of ['imp','isc'] as const){
          const load=members.reduce((n,row)=>n+row[k],0),max=socket[k];
          if(max&&exceeds(load,max))issues.push({level:k==='isc'?'Limit':'Review',...delta(load,max,'A'),
            source:limit.source||source,strings:members.map(r=>r.s.id),text:label+' · Input '+socket.name+' '+k+' '+load.toFixed(2)+' A above '+max+' A',
            fix:'Use a compatible input. Check the total current of combined outputs.'});
        }
      }
      if(!optimizer.active&&limit.maxImp&&exceeds(imp,limit.maxImp))issues.push({level:'Review',source:limit.source||source,...delta(imp,limit.maxImp,'A'),text:`${label} · Imp ${imp.toFixed(2)} A above ${limit.maxImp} A operating limit`});
      if(!optimizer.active&&limit.maxIsc&&exceeds(isc,limit.maxIsc))issues.push({level:'Limit',source:limit.source||source,...delta(isc,limit.maxIsc,'A'),text:`${label} · Isc ${isc.toFixed(2)} A above ${limit.maxIsc} A short-circuit limit`});
      for(const issue of issues) {
        issue.strings??=group.map(row=>row.s.id);
        issue.stringId=issue.strings[0];
        if(!issue.blockConnection)issue.text+=' · '+group.filter(row=>issue.strings!.includes(row.s.id)).map(row=>row.s.name).join(', ');
        findings.push(issue);
        for(const row of group)if(issue.strings.includes(row.s.id))row.issues.push(issue);
      }
      return {mppt,group,imp,isc,issues,limit};
    });
    return {id:v.id,name,power,ratio:power/r.acKw,inputs};
  });
  const range=r.minMppt&&r.maxMppt?{
    min:Math.ceil(Math.max(r.minMppt/Math.min(hotVmp??r.vmp,r.vmp),(eq?.startupV??0)/r.voc,eq?.minSeries??1)-1e-10),
    max:Math.floor(Math.min(Math.min(r.maxV,r.systemV??Infinity,scheduledVoltage(d))/Math.max(coldVoc??r.voc,r.voc),r.maxMppt/Math.max(coldVmp??r.vmp,r.vmp),eq?.maxSeries??Infinity)+1e-10),
    thermal:hotVmp!==undefined&&coldVoc!==undefined
  }:undefined;
  return {r,rows,inverters,findings,range:optimizer.active?undefined:range,missing,capacity:capacity(d)};
}
export type Sizing=ReturnType<typeof sizing>;
