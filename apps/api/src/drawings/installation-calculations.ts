import type {Engineering} from './engineering-schema';
import type {Installation} from './installation-schema';

type Route=Engineering['routes'][number];
type Branch=NonNullable<Installation['branches']>[number];
type Conductor=Engineering['conductors'][number];
type Board=NonNullable<Installation['assemblies']>[number];
type Survey=NonNullable<Installation['earth']>[number];

export function correction(r:Pick<Route,'factor'|'corrections'>){
  if(!r.corrections)return r.factor;
  const {ambient,grouping,other}=r.corrections;
  // Reject an ambiguous combined + split factor, even in data from other clients.
  if(r.factor!=null||!ambient||!grouping||!other)return;
  return ambient*grouping*other;
}
export function evaluateBranch(c:Conductor,b:Branch,current:number|undefined,e:Engineering){
  const factor=correction(b);
  const ampacity=c.amps&&factor?c.amps*factor:undefined;
  const resistance=c.resistance&&c.alpha!=null&&b.temperature!=null?
    c.resistance*(1+c.alpha*(b.temperature-20)):undefined;
  const pf=e.pf;
  // Rise is measured from receiving bus towards generator. Q sign refers to
  // reactive injection in the same direction as active export.
  const reactive=pf===1||b.reactance===0?0:pf&&b.reactive&&b.reactance!=null?
    (b.reactive==='add'?1:-1)*b.reactance*Math.sqrt(1-pf*pf):undefined;
  const rise=pf&&e.phases&&current&&resistance&&reactive!=null&&b.length?
    (e.phases===3?Math.sqrt(3):2)*current*b.length/1000*(resistance*pf+reactive):undefined;
  const percent=rise!=null&&e.acV?100*rise/e.acV:undefined;
  const lossW=e.phases&&current&&resistance&&b.length?
    (e.phases===3?3:2)*current*current*b.length/1000*resistance:undefined;
  const errors:string[]=[];
  if(ampacity&&current&&current>ampacity+1e-8)errors.push('Demand exceeds corrected ampacity');
  if(ampacity&&b.protection&&b.protection>ampacity+1e-8)errors.push('Protection exceeds corrected ampacity');
  if(b.protection&&current&&current>b.protection+1e-8)errors.push('Demand exceeds protection');
  if(b.maxDrop&&percent!=null&&Math.abs(percent)>b.maxDrop+1e-8)errors.push('Voltage change exceeds segment limit');
  const complete=!!(b.source&&b.method&&c.source&&ampacity&&b.protection&&b.maxDrop&&percent!=null);
  return {conductor:c.id,area:c.area,ampacity,resistance,rise,percent,lossW,complete,errors};
}

// Explicit rails. Width reserve is spare DIN length on each rail, not a thermal margin.
export function enclosure(b:Board){
  const rails=new Map<number,{width:number;height:number}>();
  if(!b.parts.length||b.gap==null||b.duct==null||b.bend==null||b.terminals==null||
    b.door==null||b.reserve==null||!b.entry)return;
  let depth=0;
  for(const p of b.parts){
    if(!p.rail||!p.quantity||!p.width||!p.height||!p.depth||!p.name)return;
    const row=rails.get(p.rail)??{width:0,height:0};
    row.width+=p.quantity*p.width;
    row.height=Math.max(row.height,p.height);
    depth=Math.max(depth,p.depth);
    rails.set(p.rail,row);
  }
  const rows=[...rails.values()],entry=b.bend+b.terminals;
  return {rails:rows.length,width:Math.ceil(Math.max(...rows.map(r=>r.width))*(1+b.reserve/100)+2*b.duct+(b.entry==='side'?entry:0)),
    height:Math.ceil(rows.reduce((a,r)=>a+r.height,0)+(rows.length-1)*b.gap+(b.entry==='side'?0:entry)),
    depth:Math.ceil(depth+b.door)};
}
export function protectiveArea(p:Survey){
  if(!p.faultA||!p.k||!p.seconds||p.seconds>5)return;
  return p.faultA*Math.sqrt(p.seconds)/p.k;
}

// Shams Dubai connection conditions v4.1 §2.2, marginal slabs in kW AC.
export function plotAllowance(load:number){
  let kw=0,remaining=load;
  for(const [size,share] of [[100,1],[100,.75],[200,.5],[200,.25],[Infinity,.05]]){
    kw+=Math.min(remaining,size)*share;
    remaining=Math.max(0,remaining-size);
  }
  return Math.min(1000,kw);
}
export function interfaceCheck(kw:number,units:number){
  // Standards v3.0 §2.2.1.2 and Appendix D use different inclusive boundaries.
  if(units===1&&Math.abs(kw-150)<1e-8||units>1&&units<=3&&Math.abs(kw-10)<1e-8)return 'Confirm boundary with DEWA';
  if(units===1&&kw<150||units<=3&&kw<10)return 'Integrated may be eligible';
  return 'External required';
}
