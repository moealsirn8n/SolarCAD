import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {electricalReport} from '../apps/api/src/drawings/engineering.ts';
import {acFeed,feedId,outputId,networkError,pruneNetwork} from '../apps/api/src/drawings/topology.ts';
import {sizing,connectionConflict} from '../apps/api/src/drawings/sizing.ts';
import {equipment} from '../apps/api/src/projects/equipment-schema.ts';
import {propose} from '../apps/web/src/editor/electrical/proposal.ts';
import {evaluateInverter,compareCandidates} from '../apps/web/src/editor/electrical/recommendations.ts';

const audit=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')));
const source='Regression test only';
function plant(index=0){
  const d=structuredClone(audit[index]),id=d.inverters[0].id;
  const board={ways:2,position:{x:0,y:0},volts:400,amps:100,source,inlets:[]};
  Object.assign(d.engineering,{acV:400,phases:3,pf:1,delivery:'Main DB',boards:[
    {...board,id:'solar',role:'Solar DB',name:'S',inlets:[{inverter:id,way:1}]},
    {...board,id:'meter',role:'Meter DB',name:'M',upstream:'solar'},
    {...board,id:'main',role:'Main DB',name:'B',upstream:'meter'}
  ]});
  return d;
}
function pair(){
  const d=plant(1);
  d.strings[1].mppt=1;d.strings[1].port=2;
  d.strings[2].inverter=d.inverters[0].id;d.strings[2].mppt=2;
  return d;
}
const device={kind:'DC isolator',id:'iso',name:'Switch',quantity:1,volts:1000,amps:25,source};
const limits=d=>electricalReport(d).findings.filter(f=>f.level==='Limit');
const model=(values={})=>({id:'catalog',version:1,retired:false,data:{kind:'inverter',source,manufacturer:'Training',model:'String',
  acKw:10,maxV:1000,minMppt:170,maxMppt:900,maxImp:19,maxIsc:22,maxKw:14,trackers:2,mpptInputs:[1,1],inputImp:[19],inputIsc:[22],
  pvDesign:'String',gridMode:'On-grid',acPhase:'Three-phase',acMinV:350,acMaxV:440,...values}});

test('DC and the selected AC destination are reconciled independently',()=>{
  const d=plant(),e=d.engineering;
  const {network:g}=electricalReport(d);
  expect(g.atDestination).toBeCloseTo(9.75);
  expect(g.paths[0].boards).toEqual(['S','M','B']);
  expect(g.paths[0].legs).toEqual([feedId(d.strings[0]),acFeed('solar',d.inverters[0].id),acFeed('meter','solar'),acFeed('main','meter')]);
  e.boards[2].upstream=undefined;
  const open=electricalReport(d);
  expect(open.capacity.connectedDc).toBe(9.75);
  expect(open.network.panels).toBe(0);
  expect(open.network.issues.some(i=>i.level==='Limit')).toBe(true);
  delete e.delivery;
  expect(electricalReport(d).network.issues.some(i=>i.level==='Limit')).toBe(false);
  e.delivery='Meter DB';
  expect(electricalReport(d).network.panels).toBe(15);
  e.boards[0].inlets=[];
  expect(electricalReport(d).network.paths[0].legs).toHaveLength(1);
});

test('unassigned panels and incomplete circuits block an explicitly required path',()=>{
  const d=plant(1);
  expect(electricalReport(d).network.panels).toBe(34);
  expect(limits(d).some(f=>f.text.includes('1 open strings'))).toBe(true);
  d.strings.pop();
  expect(limits(d).some(f=>f.text.includes('16 unassigned'))).toBe(true);
});

test('a 700 V isolator screens only the selected string and stays linked while replanning',()=>{
  const d=pair(),e=d.engineering;
  delete d.ratings.vocCoeff;
  e.equipment=[{...device,volts:700,feed:feedId(d.strings[2])}];
  // 16 × 41.73 = 667.68 V vs 17 × 41.73 = 709.41 V.
  expect(limits(d).filter(f=>f.text.includes('Switch'))).toHaveLength(0);
  e.equipment[0].feed=feedId(d.strings[0]);
  const known=limits(d).filter(f=>f.text.includes('Switch'));
  expect(known).toHaveLength(1);
  expect(known[0].actual).toBeCloseTo(709.41);
  expect(known[0].stringId).toBe(d.strings[0].id);
  const result=propose(d,[],18,{rebalance:true});
  expect(result.next.strings[0]).toEqual(d.strings[0]);
  delete e.equipment[0].feed;
  expect(limits(d).filter(f=>f.text.includes('Switch'))).toHaveLength(2);
});

test('a combiner bus sums short-circuit current only downstream and counts each panel once',()=>{
  const d=pair(),e=d.engineering;
  e.combiners=[{id:'box',mode:'Combined',name:'Box',inputs:2,source,maxV:1000,maxA:50}];
  d.strings.slice(0,2).forEach((s,i)=>{s.combiner={id:'box',input:i+1};delete s.port;});
  expect(networkError(d)).toBe('');
  e.equipment=[{...device,feed:outputId(d.strings[0],e)}];
  const r=electricalReport(d);
  expect(r.network.atDestination).toBeCloseTo(29.75);
  expect(r.network.paths[0].legs[1]).toBe(r.network.paths[1].legs[1]);
  const bus=r.findings.find(i=>i.text.includes('Switch')&&i.unit==='A');
  expect(bus.actual).toBeCloseTo(36.16);
  expect(bus.strings).toHaveLength(2);
  e.equipment[0].feed=feedId(d.strings[1]);
  expect(limits(d).some(f=>f.text.includes('Switch'))).toBe(false);
  e.combiners[0].mode='Separate';d.strings[1].port=2;
  expect(electricalReport(d).network.paths[1].legs[1]).not.toBe(electricalReport(d).network.paths[0].legs[1]);
});

test('board links preserve aggregate power and branch current independently of panel counts',()=>{
  const d=plant(),e=d.engineering;
  d.inverters.push({id:'other',x:0,y:5});
  e.boards[0].inlets.push({inverter:'other',way:2});
  e.equipment=[{...device,kind:'AC protection',amps:20,feed:acFeed('solar','other')}];
  expect(limits(d).some(f=>f.text.includes('Switch'))).toBe(false);
  e.equipment[0].feed=acFeed('main','meter');
  e.boards[2].amps=25;
  const f=limits(d);
  for(const name of ['Switch','board rating']){
    const issue=f.find(i=>i.text.includes(name));
    expect(issue.actual).toBeCloseTo(20000/400/Math.sqrt(3),8);
    expect(issue.strings).toEqual([d.strings[0].id]);
  }
  expect(electricalReport(d).network.panels).toBe(15);
});

test('broken or wrong-side device links remain visible and cannot hide an STC violation',()=>{
  const d=plant(),e=d.engineering;
  e.equipment=[{...device,volts:600,feed:acFeed('main','meter')}];
  expect(limits(d).some(f=>f.text.includes('does not match'))).toBe(true);
  expect(limits(d).some(f=>f.actual>754)).toBe(true);
  e.equipment[0].feed=feedId(d.strings[0]);
  d.strings[0].mppt=2;
  const pruned=pruneNetwork(d);
  expect(pruned.engineering.equipment[0].feed).toBe(e.equipment[0].feed);
  expect(limits(pruned).some(f=>f.text.includes('no longer exists'))).toBe(true);
});

test('manufacturer totals apply across ports, trackers and combined strings',()=>{
  const d=pair();
  d.equipment={trackers:2,parallelLimit:1,trackerKw:20,totalIsc:50,ruleSource:source};
  const f=limits(d);
  expect(f.find(v=>v.unit==='strings').actual).toBe(2);
  expect(f.find(v=>v.text.includes('MPPT 1')&&v.unit==='kWp').actual).toBeCloseTo(20.23);
  expect(f.find(v=>v.text.includes('Total PV Isc')).actual).toBeCloseTo(54.24);
  const plan=propose({...d,strings:[]},[],18);
  expect(plan.review.capacity.connectedCount).toBeLessThan(50);
  expect(plan.review.findings.filter(f=>f.level==='Limit')).toEqual([]);
  Object.assign(d.equipment,{parallelLimit:2,trackerKw:20.23,totalIsc:54.24});
  expect(sizing(d).findings.some(f=>f.level==='Limit')).toBe(false);
});

test('manufacturer orientation requirement prevents a conflicting parallel assignment',()=>{
  const d=pair();
  d.equipment={trackers:2,sameFacing:'Required',ruleSource:source};
  for(const p of d.panels)p.inclination={tilt:15,reverse:d.strings[0].panels.includes(p.id)};
  const before=structuredClone(d);before.strings[1].inverter=null;
  expect(connectionConflict(before,d)?.text).toContain('matching tilt');
  d.equipment.sameFacing='Advisory';
  expect(connectionConflict(before,d)).toBeUndefined();
});

test('optimizer module inputs and model pairing are independent of raw series voltage',()=>{
  const d=plant();
  d.equipment={trackers:2,pvDesign:'Optimizer',optimizerModel:'Training O1',ruleSource:source,optimizerInputV:51,optimizerInputW:600};
  d.engineering.equipment=[{...device,kind:'Optimizer',catalog:{label:'Training O2',version:1,id:'other'}}];
  const f=limits(d);
  expect(f.some(v=>v.text.includes('requires Training O1'))).toBe(true);
  expect(f.find(v=>v.text.includes('Module cold Voc')).actual).toBeCloseTo(52.794);
  expect(f.find(v=>v.unit==='W').actual).toBe(650);
  expect(f.some(v=>v.text.includes('Voc / inverter'))).toBe(false);
  expect(equipment.safeParse(model({optimizerModel:'Training O1'}).data).success).toBe(false);
  expect(equipment.safeParse(model({acMinV:500}).data).success).toBe(false);
});

test('only documented fixed optimizer groups can be counted and a string cannot split a group',()=>{
  const d=plant();
  d.equipment={trackers:2,pvDesign:'Optimizer',optimizerModel:'Training O1',ruleSource:source,optimizerInputIsc:16};
  d.engineering.equipment=[{...device,kind:'Optimizer',quantity:14,catalog:{label:'Training O1',version:1,id:'demo'}}];
  expect(limits(d).some(f=>f.text.includes('optimizers scheduled'))).toBe(false);
  expect(limits(d).find(f=>f.text.includes('Module STC Isc')).actual).toBeCloseTo(16.44);
  d.equipment.modulesPerOptimizer=1;
  expect(limits(d).some(f=>f.text.includes('14 optimizers scheduled, 15 required'))).toBe(true);
  d.engineering.equipment[0].quantity=15;
  expect(limits(d).some(f=>f.text.includes('optimizers scheduled'))).toBe(false);
  d.equipment.modulesPerOptimizer=2;
  expect(limits(d).some(f=>f.blockConnection&&f.text.includes('cannot form groups of 2'))).toBe(true);
});

test('library suitability ranks compatible candidates first without changing manual connections',()=>{
  const d=plant(),saved=JSON.stringify(d);
  const variants=[{acPhase:'Single-phase'},{acMaxV:390},{maxV:600,maxMppt:550},{totalIsc:15},{trackerKw:9},
    {inputIsc:[16]},{pvDesign:'Optimizer'},{mpptInputs:undefined},{inputIsc:undefined},{}];
  const results=variants.map(v=>evaluateInverter(d,model(v)));
  for(const r of results.slice(0,8))expect(r.reasons.length).toBeGreaterThan(0);
  expect(results[8].unknown.length).toBeGreaterThan(0);
  expect([...results].sort(compareCandidates)[0]).toBe(results[9]);
  expect(results[9].connected).toBe(15);
  expect(JSON.stringify(d)).toBe(saved);
});

test('quantity simulation never creates real inverters or rewires the source',()=>{
  const d=plant(1);d.inverters=[];d.strings=[];d.engineering.boards=[];d.engineering.trackers=[];delete d.engineering.delivery;
  const result=evaluateInverter(d,model({maxKw:17}));
  expect(result.count).toBe(2);
  expect(result.connected).toBe(50);
  expect(d.inverters).toEqual([]);
  expect(d.strings).toEqual([]);
});
