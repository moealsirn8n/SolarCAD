import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {energyFlow} from '../apps/api/src/drawings/energy-flow.ts';
import {quantities} from '../apps/api/src/exports/installation.ts';
import {electricalReport,evaluateCable} from '../apps/api/src/drawings/engineering.ts';
import {acFeed,feedId,outputId,pruneNetwork,networkError} from '../apps/api/src/drawings/topology.ts';
import {installation} from '../apps/api/src/drawings/installation-schema.ts';
import {equipmentReference} from '../apps/api/src/drawings/installation.ts';
import {correction,enclosure,evaluateBranch,interfaceCheck,plotAllowance,protectiveArea} from '../apps/api/src/drawings/installation-calculations.ts';

const cases=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')));
const source='Synthetic review';
const c={area:10,amps:50,resistance:2,alpha:.004,id:randomUUID(),material:'Copper',name:'Example',source};
const route={length:20,method:'Tray',temperature:70,reactance:.1,factor:.8,source,maxDrop:3,protection:25};
function plant(){
  const d=structuredClone(cases[0]);
  const common={position:{x:0,y:0},ways:4,inlets:[],source,volts:400,amps:100,solarBreaker:40};
  const boards=['Solar DB','Meter DB','Main DB'].map(role=>({...common,role,name:role,id:randomUUID()}));
  const id=d.inverters[0].id;
  boards[0].inlets=[{inverter:id,way:1}];
  delete boards[1].solarBreaker;boards[1].upstream=boards[0].id;boards[2].upstream=boards[1].id;
  const branches=boards.map(b=>({...route,feed:acFeed(b.id,b.upstream??id)}));
  Object.assign(d.engineering,{boards,acV:400,phases:3,pf:1,conductors:[c],installation:{branches,maxOutputA:18,maxOutputKw:10,
    acLimit:1,dcLimit:1,source,reference:equipmentReference(d)}});
  return d;
}
const messages=d=>electricalReport(d).findings.map(f=>f.text).join('\n');

test('Combined and split factors are exclusive, with all correction inputs explicit',()=>{
  const corrections={ambient:.8,grouping:.9,other:1};
  expect(correction({corrections})).toBeCloseTo(.72);
  expect(correction({corrections,factor:.8})).toBeUndefined();
  expect(correction({corrections:{ambient:.8,grouping:.9}})).toBeUndefined();
  expect(correction(route)).toBe(.8);
  const dc=evaluateCable(c,{...route,corrections,factor:undefined,designA:20},15,17,600);
  expect(dc.ampacity).toBeCloseTo(36);expect(dc.drop).toBeCloseTo(1.44);expect(dc.percent).toBeCloseTo(.24);
});
test('Balanced and single phase equations preserve reactive sign and cable losses',()=>{
  const e={phases:1,acV:230,pf:.8};
  const a=evaluateBranch(c,{...route,reactive:'add'},20,e);
  expect(a.rise).toBeCloseTo(1.584);expect(a.lossW).toBeCloseTo(38.4);
  expect(evaluateBranch(c,{...route,reactive:'subtract'},20,e).rise).toBeCloseTo(1.488);
  expect(evaluateBranch(c,route,20,e).rise).toBeUndefined();
  expect(evaluateBranch(c,{...route,reactance:8,reactive:'subtract'},20,e).rise).toBeCloseTo(-2.304);
});
test('Three segments pass locally but exceed the AC budget. Missing segment prevents a combined value',()=>{
  const d=plant(),result=electricalReport(d);
  expect(result.installation.branches).toHaveLength(3);
  expect(result.installation.branches.every(b=>b.applied.area===10)).toBe(true);
  expect(result.installation.paths[0].percent).toBeCloseTo(1.12237,4);
  expect(messages(d)).toContain('AC path voltage change');
  expect(result.bom.find(b=>b.item.startsWith('AC branch')).quantity).toBe(180);
  d.engineering.installation.branches.pop();
  expect(electricalReport(d).installation.paths[0].percent).toBeUndefined();
});
test('Select the smallest passing size and retain a failing override. Missing PF cannot mask overloads',()=>{
  const d=plant(),e=d.engineering,b=e.installation.branches[0];
  const tiny={...c,area:4,amps:15,id:randomUUID()};
  e.conductors.push(tiny,{...c,area:6,id:randomUUID()});
  expect(electricalReport(d).installation.branches[0].applied.area).toBe(6);
  b.override=tiny.id;
  expect(electricalReport(d).installation.branches[0].applied.area).toBe(4);
  e.pf=undefined;e.boards[0].solarBreaker=17;
  expect(messages(d)).toContain('corrected ampacity');
  expect(messages(d)).toContain('exceeds solar breaker');
  e.conductors=e.conductors.filter(x=>x.id!==tiny.id);
  expect(networkError(d)).toContain('override');
});
test('Only shared AC conductors see the summed inverter load and BOM counts each cable once',()=>{
  const d=plant(),e=d.engineering;
  const id=randomUUID();d.inverters.push({...d.inverters[0],id});
  e.boards[0].inlets.push({inverter:id,way:2});
  e.installation.branches.push({...route,feed:acFeed(e.boards[0].id,id)});
  const r=electricalReport(d);
  expect(r.installation.branches.map(b=>b.current)).toEqual([18,36,36,18]);
  expect(messages(d)).toContain('Circuit load vs protection 36 A');
  expect(r.boards[2].current).toBe(36);
});
test('A combined PV path uses both one-way lengths and its actual bus current',()=>{
  const d=plant(),e=d.engineering,s=d.strings[0],id=randomUUID();
  s.combiner={id,input:1};e.combiners=[{id,mode:'Combined',inputs:2,name:'Bus',source}];
  e.routes=[feedId(s),outputId(s,e)].map(feed=>({...route,feed,designA:20}));
  const p=electricalReport(d).installation.paths.find(p=>p.side==='DC');
  expect(p.ids).toHaveLength(2);expect(p.volts).toBeCloseTo(3.00288,5);
  e.routes[0].protection=7;delete e.routes[0].factor;
  expect(messages(d)).toContain('Protection below required current');
});
test('Separate pole, breaking duty, utilization, fuse and reverse checks survive missing evidence',()=>{
  const d=plant(),e=d.engineering,s=d.strings[0],feed=feedId(s),id=randomUUID();
  d.strings.push({...s,id:randomUUID(),port:2});
  e.equipment=[{kind:'Fuse',name:'F1',id,feed,circuit:'DC',amps:25,quantity:1,source}];
  e.installation.devices=[{id,feed,requiredPoles:2,poles:1,breakingKA:5,faultKA:10,category:'a',requiredCategory:'b',
    maxFuse:20,reverseLimit:15}];
  const text=messages(d);
  for(const label of ['Required poles','Prospective fault','maximum series fuse','Reverse contribution 16.44','Declared type differs','external backfeed'])expect(text).toContain(label);
  e.installation.devices[0].externalA=5;
  expect(electricalReport(d).installation.devices[0].reverseA).toBeCloseTo(21.44);
});
test('SPD continuous voltage and impulse are independent of load ampacity',()=>{
  const d=plant(),e=d.engineering,feed=feedId(d.strings[0]),id=randomUUID();
  e.equipment=[{kind:'SPD',name:'Arrester',id,feed,circuit:'DC',quantity:1,source}];
  e.installation.devices=[{id,feed,uc:600,minUc:700,up:4,withstand:2.5}];
  const text=messages(d);
  expect(text).toContain('PV open circuit vs Ucpv');expect(text).toContain('Protection level Up');
  expect(text).toContain('Required continuous voltage');expect(text).not.toMatch(/Arrester.*Circuit Isc/);
});
test('Enclosure envelope changes with part width, rail and cable entry with unchanged kWp',()=>{
  const part={rail:1,quantity:2,width:40,height:80,depth:65,name:'Q'};
  const b={parts:[part,{...part,rail:2,quantity:1,height:70}],entry:'bottom',gap:20,duct:25,terminals:50,bend:75,door:45,reserve:25};
  expect(enclosure(b)).toEqual({rails:2,width:150,height:295,depth:110});
  b.entry='side';part.width=60;
  expect(enclosure(b)).toEqual({rails:2,width:325,height:170,depth:110});
  const d=plant();d.engineering.installation.assemblies=[{...b,id:d.engineering.boards[0].id,width:300,heat:90,dissipation:60,
    faultKA:11,shortKA:10,duration:1,seconds:.5}];
  for(const text of ['Required width','Heat loss','short-time withstand','Clearing time'])expect(messages(d)).toContain(text);
  delete part.width;expect(enclosure(b)).toBeUndefined();
});
test('PE area, continuity and earth test limits remain independent',()=>{
  const d=plant(),i=d.engineering.installation;
  const p={feed:i.branches[0].feed,k:115,faultA:2300,seconds:.25,area:6,continuity:0,continuityLimit:.2,resistance:3,limit:2};
  i.earth=[p];expect(protectiveArea(p)).toBe(10);expect(messages(d)).toContain('PE thermal area required');
  expect(messages(d)).toContain('Earth resistance 3');expect(messages(d)).not.toContain('Bond continuity 0');
  p.seconds=6;expect(protectiveArea(p)).toBeUndefined();
});
test('LV plot tiers, hard ceiling and authority boundary review',()=>{
  expect([50,150,200,400,600,800,15000].map(plotAllowance)).toEqual([50,137.5,175,275,325,335,1000]);
  expect(interfaceCheck(150,1)).toContain('Confirm');expect(interfaceCheck(10,2)).toContain('Confirm');
  expect(interfaceCheck(33,1)).toContain('Integrated');expect(interfaceCheck(9,4)).toContain('External');
  const d=plant(),i=d.engineering.installation;
  i.dewa={scope:'LV grid',load:170,excluded:20,existing:125,existingUnits:3,protection:'integrated',cap:130};
  const r=electricalReport(d);
  expect(r.installation.dewa.allowance).toBe(137.5);
  expect(r.installation.dewa.total).toBe(135);
  expect(messages(d)).toContain('connection cap');expect(messages(d)).toContain('external interface');
  delete i.dewa.excluded;expect(electricalReport(d).installation.dewa.allowance).toBeUndefined();
  expect(messages(d)).toContain('connection cap');
});
test('Reject duplicate evidence and stale ratings. Removing a link prunes only the corresponding routes',()=>{
  const d=plant(),e=d.engineering,i=e.installation;
  expect(installation.safeParse(i).success).toBe(true);
  expect(installation.safeParse({...i,branches:[...i.branches,i.branches[0]]}).success).toBe(false);
  d.ratings.acKw=15;
  expect(electricalReport(d).installation.stale).toBe(true);
  expect(electricalReport(d).installation.branches[0].proposed).toBeUndefined();
  e.boards.pop();
  expect(pruneNetwork(d).engineering.installation.branches).toHaveLength(2);
});
test('Circuit loss follows generated power and excludes the aggregate feeder scenario',()=>{
  const d=plant(),scene={panels:d.panels.map(p=>({...p,watts:650}))};
  const simulate=(patch={})=>energyFlow(d,scene,{branches:true,demand:Array(24).fill(0),...patch},10,100);
  const flow=simulate();
  // 9 kW at PF 1, 400 V, three phases and three 0.048 ohm segments = 72.9 W.
  const output=flow.generate(12,d.panels.map(()=>9/d.panels.length),1);
  expect(output.ac).toBeCloseTo(8.9271,6);
  expect(()=>simulate({feeder:true})).toThrow(/one AC loss model/);
  const items=quantities(d,electricalReport(d));
  expect(items.find(b=>b.item.startsWith('AC branch')).quantity).toBe(180);
  expect(items.some(b=>b.item==='AC feeder')).toBe(false);
  d.engineering.installation.branches.pop();
  expect(()=>simulate()).toThrow(/Cable sizing/);
});
