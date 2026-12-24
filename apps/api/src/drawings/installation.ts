import type {Engineering} from './engineering-schema';
import type {electricalPaths} from './electrical-paths';
import type {sizing,Sizing,Finding} from './sizing';
import {correction,enclosure,evaluateBranch,interfaceCheck,plotAllowance,protectiveArea} from './installation-calculations';

type Network=ReturnType<typeof electricalPaths>;
type Doc=Parameters<typeof sizing>[0];
type DC={id:string;imp:number;isc:number;vmp:number;applied?:{drop:number;ampacity:number;conductor:string}};
type Value=number|undefined;
const fmt=(n:number)=>Number(n.toFixed(3));
export function equipmentReference(d:Doc){
  const {inverter,module}=d.equipment??{};
  return JSON.stringify([inverter?.id,inverter?.version,module?.id,module?.version,d.ratings?.acKw,d.ratings?.watts]);
}
export function acDemand(d:Doc,e:Engineering,nominal:Value){
  const i=e.installation;
  const stale=i?.reference!=null&&i.reference!==equipmentReference(d);
  const maximum=stale?undefined:i?.maxOutputA;
  return {stale,maximum,perUnit:Math.max(maximum??0,(nominal??0)/(d.inverters.length||1))||undefined};
}
export function installationReview(d:Doc,e:Engineering,base:Sizing,net:Network,dc:DC[],nominal:Value,optimized:boolean){
  const i=e.installation??{},enabled=!!e.installation;
  const findings:Finding[]=[];
  const {stale,maximum,perUnit}=acDemand(d,e,nominal);
  const ac=net.legs.filter(l=>l.side==='AC');
  const check=(label:string,source?:string,strings?:string[])=>{
    function flag(level:Finding['level'],text:string,fix?:string){
      findings.push({level,strings,stringId:strings?.[0],text:label+' · '+text,source,fix:fix??'Review the documented limits in Electrical → Cable sizing.'});
    }
    function limit(name:string,actual:Value,max:Value,unit:string,performance=false){
      if(actual==null||max==null||actual<=max+1e-8)return;
      findings.push({level:performance?'Review':'Limit',strings,stringId:strings?.[0],actual,limit:max,unit,source,
        text:label+' · '+name+' '+fmt(actual)+' '+unit+' exceeds '+fmt(max)+' '+unit+' by '+fmt(actual-max)+' '+unit+'.',
        fix:performance?'Review cable length, conductor section and the voltage budget.':'Check the rating, design load and product selection before issue.'});
    }
    return {limit,flag};
  };
  const basis=check('Installation',i.source);
  if(enabled){
    if(stale)basis.flag('Missing','Equipment changed. Recheck output ratings and register evidence for the current revisions.');
    if(!i.source||!maximum||!i.reference||!nominal||!d.ratings)basis.flag('Missing','Confirm inverter maximum AC current, source and AC basis. Partial currents are lower bounds.');
    if(nominal&&d.inverters.length)basis.limit('Rated output current per inverter',nominal/d.inverters.length,maximum,'A');
    if(!i.acLimit||!i.dcLimit)basis.flag('Missing','Enter total AC and DC path voltage budgets.');
    if(!ac.length)basis.flag('Missing','Connect an inverter to a distribution board to check AC circuits.');
    if(e.feeder&&i.branches?.length)basis.flag('Review','Power flow uses the separate aggregate feeder scenario. Branch quantities replace that feeder in the BOM.');
    if(optimized)basis.flag('Missing','Optimizer output conditions require manufacturer calculations. Conventional DC results excluded.');
  }
  const branches=ac.map(l=>{
    const b=i.branches?.find(x=>x.feed===l.id);
    const demand=perUnit!=null?perUnit*l.inverters.length:undefined;
    const current=Math.max(demand??0,b?.designA??0)||undefined;
    const {flag,limit}=check(l.label,b?.source,l.strings);
    const candidates=b?e.conductors.map(c=>evaluateBranch(c,b,current,e)).sort((a,b)=>a.area-b.area):[];
    const proposed=d.ratings&&maximum&&nominal&&i.source&&i.reference?candidates.find(c=>c.complete&&!c.errors.length):undefined;
    const applied=b?.override?candidates.find(c=>c.conductor===b.override):proposed;
    if(enabled){
      limit('Design current required',demand,b?.designA,'A');
      limit('Circuit load vs protection',current,b?.protection,'A');
      if(!b||!candidates.some(c=>c.complete)||b.override&&!applied?.complete)
        flag('Missing','AC sizing incomplete. Check conductor data, route, factors, reactance, protection and source.');
      else if(!proposed&&d.ratings&&maximum&&nominal&&i.source&&i.reference){
        const complete=candidates.filter(c=>c.complete);
        flag(complete.every(c=>c.errors.some(s=>!s.includes('Voltage change')))?'Limit':'Review',
          'No documented conductor meets all limits. '+[...new Set(complete.flatMap(c=>c.errors))].join(' · '));
      }
      if(b?.override)flag('Review','Manual conductor · '+(b.reason||'reason missing'));
      limit('Load vs corrected ampacity',current,applied?.ampacity,'A');
      limit('Protection vs corrected ampacity',b?.protection,applied?.ampacity,'A');
      if(applied?.percent!=null)limit('AC voltage change',Math.abs(applied.percent),b?.maxDrop,'%',true);
    }
    return {...l,current,applied,proposed,candidates,factor:b&&correction(b),route:b};
  });
  const budget=(side:'AC'|'DC',label:string,keys:string[],voltage:Value,strings:string[],reached:boolean)=>{
    const ids=keys.filter(k=>net.legs.some(l=>l.id===k&&l.side===side));
    const values=ids.map(id=>side==='AC'?branches.find(b=>b.id===id)?.applied?.rise:
      optimized?undefined:dc.find(r=>r.id===id)?.applied?.drop);
    const complete=reached&&ids.length>0&&values.every(v=>v!=null);
    const volts=complete?values.reduce<number>((sum,v)=>sum+v!,0):undefined;
    const percent=volts!=null&&voltage?100*volts/voltage:undefined;
    const max=side==='AC'?i.acLimit:i.dcLimit;
    const {flag,limit}=check(label,i.source,strings);
    if(enabled){
      if(percent==null)flag('Missing',side+' end-to-end voltage change not verified. Check every segment and the destination.');
      else limit(side+' path voltage change',Math.abs(percent),max,'%',true);
    }
    const terminal=side==='AC'&&voltage&&volts!=null?voltage+volts:undefined;
    if(enabled&&terminal!=null){
      const range=check(label,d.equipment?.inverter?.label??'Inverter AC operating range',strings);
      range.limit('Estimated inverter voltage',terminal,d.equipment?.acMaxV,'V',true);
      range.limit('Minimum operating voltage vs estimated inverter voltage',d.equipment?.acMinV,terminal,'V',true);
    }
    return {label,side,ids,volts,percent,max,terminal};
  };
  const paths=[...net.outputs.map(p=>budget('AC',p.name,p.legs,e.acV,p.strings,p.reached)),
    ...net.paths.filter(p=>p.input).map(p=>budget('DC',p.name,p.legs,base.rows.find(r=>r.s.id===p.id)?.vmp,[p.id],true))];

  const devices=[];
  const earth=[];
  for(const l of net.legs){
    const branch=branches.find(b=>b.id===l.id);
    const r=dc.find(r=>r.id===l.id);
    const route=branch?.route??e.routes.find(c=>c.feed===l.id);
    const load=branch?.current??(optimized?undefined:Math.max(r?.isc??0,route?.designA??0)||undefined);
    const ampacity=branch?.applied?.ampacity??r?.applied?.ampacity;
    const members=base.rows.filter(row=>l.strings.includes(row.s.id));
    const group=base.inverters.flatMap(v=>v.inputs).find(t=>t.group.includes(members[0]))?.group;
    // Only other strings on the same tracker can contribute to this branch.
    const reverse=l.side==='DC'&&!optimized&&group?group.filter(row=>!members.includes(row)).reduce((a,row)=>a+row.isc,0):undefined;
    const assigned=e.equipment.filter(a=>l.devices.includes(a.id));
    if(enabled){
      const {flag}=check(l.label,route?.source,l.strings);
      if(!assigned.some(a=>['Breaker','AC protection','Fuse'].includes(a.kind)))flag('Missing','Overcurrent protection or documented exemption not verified.');
      if(!assigned.some(a=>a.kind==='SPD'))flag('Missing','Surge protection coverage not verified.');
      if(!assigned.some(a=>a.kind.includes('isolator')||a.kind==='Isolator'))flag('Missing','Isolation coverage or integrated disconnect not verified.');
    }
    for(const a of assigned){
      const record=i.devices?.find(p=>p.id===a.id);
      const p=record?.feed===l.id?record:undefined;
      const {flag,limit}=check(a.name+' · '+l.label,p?.source||a.source,l.strings);
      const spd=a.kind==='SPD',breaker=['Breaker','AC protection','Fuse'].includes(a.kind);
      if(!spd&&!breaker&&!['DC isolator','Isolator'].includes(a.kind))continue;
      const reverseA=reverse!=null&&p?.externalA!=null?reverse+p.externalA:undefined;
      devices.push({id:a.id,feed:l.id,load,ampacity,reverse,reverseA,spd,breaker});
      if(!enabled)continue;
      if(record&&!p)flag('Missing','Device moved. Recheck protection evidence for this circuit.');
      if(!p?.source||!p.coordination)flag('Missing','Record product source and coordination study.');
      if(!p?.category||!p.requiredCategory)flag('Missing','Confirm utilization category or SPD type.');
      else if(p.category.trim().toLowerCase()!==p.requiredCategory.trim().toLowerCase())flag('Review','Declared type differs from the required type. Check suitability.');
      if(spd){
        limit('Required continuous voltage',p?.minUc,p?.uc,'V');
        limit('Protection level Up',p?.up,p?.withstand,'kV');
        if(l.side==='DC'&&!optimized)for(const row of members)limit('PV open circuit vs Ucpv',Math.max(row.voc,row.cold??0),p?.uc,'V');
        if(!p?.minUc||!p.uc||!p.up||!p.withstand)flag('Missing','Check continuous voltage, protection level and equipment impulse withstand.');
        continue;
      }
      limit('Required poles',p?.requiredPoles,p?.poles,'poles');
      limit('Design load',load,a.amps,'A');
      if(!p?.poles||!p.requiredPoles)flag('Missing','Confirm pole arrangement.');
      if(!breaker)continue;
      limit('Prospective fault vs breaking capacity',p?.faultKA,p?.breakingKA,'kA');
      limit('Device rating vs corrected cable ampacity',a.amps,ampacity,'A');
      if(!p?.faultKA||!p.breakingKA||!ampacity)flag('Missing','Fault duty or protected cable ampacity not verified.');
      if(a.amps&&route?.protection&&a.amps!==route.protection)flag('Review','Scheduled protection differs from the sizing input. Reconcile both ratings.');
      if(l.side==='DC'&&!optimized){
        limit('Reverse contribution',reverseA??reverse,p?.reverseLimit,'A');
        if(r&&members.length===1&&l.id===net.paths.find(path=>path.id===members[0].s.id)?.legs[0]){
          limit('Protection vs maximum series fuse',a.amps,p?.maxFuse,'A');
          if(!p?.maxFuse)flag('Missing','Module maximum series fuse rating unknown.');
        }
        if(reverseA==null||!p?.reverseLimit)flag('Missing','Confirm external backfeed and permissible reverse current.');
      }
    }
    const p=i.earth?.find(x=>x.feed===l.id);
    const thermal=p&&protectiveArea(p);
    earth.push({feed:l.id,thermal});
    if(enabled){
      const {flag,limit}=check(l.label+' · Earthing',p?.source,l.strings);
      limit('PE thermal area required',thermal,p?.area,'mm²');
      limit('Minimum PE area',p?.minimum,p?.area,'mm²');
      limit('Minimum bonding area',p?.minBond,p?.bond,'mm²');
      limit('Bond continuity',p?.continuity,p?.continuityLimit,'Ω');
      limit('Earth resistance',p?.resistance,p?.limit,'Ω');
      if(!p?.system||!p.source||!thermal||!p.area||!p.minimum||!p.minBond||!p.bond)flag('Missing','Verify PE sizing, system and bonding. Adiabatic screen only through 5 s.');
      if(p?.continuity==null||!p.continuityLimit||p.resistance==null||!p.limit)flag('Missing','Test readings or acceptance limits not verified.');
    }
  }

  const boards=(e.boards??[]).map(b=>{
    const a=i.assemblies?.find(x=>x.id===b.id);
    const size=a&&enclosure(a);
    const {flag,limit}=check(b.name+' · Assembly',a?.source);
    if(enabled){
      if(!a?.source||!size||!a.width||!a.height||!a.depth)flag('Missing','Check rail parts, allowances and clear internal enclosure dimensions.');
      for(const axis of ['width','height','depth'] as const){
        limit('Required '+axis,size?.[axis],a?.[axis],'mm');
        limit('Internal '+axis+' vs mounted cabinet',a?.[axis],b.mount&&b.mount[axis]*10,'mm');
      }
      limit('Heat loss',a?.heat,a?.dissipation,'W');
      limit('Fault current vs short-time withstand',a?.faultKA,a?.shortKA,'kA');
      limit('Clearing time vs withstand duration',a?.duration,a?.seconds,'s');
      if(!a?.heat||!a.dissipation||!a.environment||!a.faultKA||!a.shortKA||!a.seconds||!a.duration)
        flag('Missing','Verify enclosure heat dissipation, environment and short-time withstand.');
    }
    return {id:b.id,size};
  });
  function screen(){
    const x=i.dewa;
    if(!x)return;
    const {flag,limit}=check('Shams Dubai · Preliminary','DEWA Conditions 4.1 §2.2 · Standards 3.0 §2.2.1.2 / Appendix D');
    if(!x.scope||d.equipment?.gridMode==='Off-grid'){
      flag('Missing','Check applicability. Only grid-connected LV plots are covered.');
      return;
    }
    const eligible=x.load!=null&&x.excluded!=null&&x.excluded<=x.load?x.load-x.excluded:undefined;
    const allowance=eligible==null?undefined:plotAllowance(eligible);
    const cap=allowance!=null&&x.cap!=null?Math.min(allowance,x.cap):undefined;
    const units=x.existingUnits!=null?x.existingUnits+d.inverters.length:undefined;
    const kw=stale?undefined:i.maxOutputKw;
    const total=kw&&x.existing!=null&&d.inverters.length?kw*d.inverters.length+x.existing:undefined;
    const lowerBound=(kw??0)*d.inverters.length+(x.existing??0);
    const consistent=x.existing!=null&&x.existingUnits!=null&&(x.existing>0)===(x.existingUnits>0);
    const protection=units&&total&&consistent?interfaceCheck(total,units):undefined;
    if(d.ratings&&kw&&kw<d.ratings.acKw)flag('Review','Entered maximum AC output is below rated power. Confirm the approved deliverable capacity.');
    if(x.load!=null&&x.excluded!=null&&x.excluded>x.load)flag('Missing','Excluded load cannot exceed approved TCL.');
    limit('Maximum AC output vs plot allowance',lowerBound,allowance,'kW');
    limit('Maximum AC output vs connection cap',lowerBound,x.cap,'kW');
    if(!kw||!i.source||!i.reference||!x.source||!consistent||cap==null||!total)flag('Missing','Confirm plot loads, excluded loads, existing plant, connection cap and maximum deliverable AC power.');
    if(!x.register||!x.checked||stale||!i.reference||!d.equipment?.inverter||!d.equipment.module)flag('Missing','Check actual models and revisions in the current eligible equipment register.');
    if(!x.protection||!protection)flag('Missing','Confirm interface protection scheme and whole plant totals.');
    else if(protection==='External required'&&x.protection==='integrated')flag('Limit','Integrated scheme outside the screened range. Check external interface protection.');
    else if(protection==='Confirm boundary with DEWA')flag('Review',protection+' · Inclusive limits differ between §2.2.1.2 and Appendix D.');
    flag('Review','Manual eligibility, scope, connection, testing and authority review still required. No approval issued.');
    return {eligible,allowance,cap,total,units,protection};
  }
  const dewa=screen();
  return {enabled,stale,perUnit,branches,paths,boards,devices,earth,dewa,findings};
}
