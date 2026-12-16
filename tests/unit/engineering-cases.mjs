import assert from 'node:assert/strict';
import {test} from 'vitest';
import {initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {diagram,blankSheet} from '../../apps/web/src/editor/diagram.ts';
import {networkError,newEngineering,feedId,pruneNetwork} from '../../apps/api/src/drawings/topology.ts';
import {electricalReport,evaluateCable} from '../../apps/api/src/drawings/engineering.ts';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
function fixture(){
  const d=initialDrawing();
  d.engineering=newEngineering();
  d.ratings={watts:533,voc:49,vmp:41,imp:13,isc:14,vocCoeff:-.3,vmpCoeff:-.4,systemV:1200,maxV:1100,acKw:20,
    minMppt:70,maxMppt:1000,maxImp:26,maxIsc:28,maxKw:25};
  d.climate={coldC:5,hotC:65};
  return d;
}
test('SC-E1 · 20-module voltages, tracker cap and missing coefficient',()=>{
  const d=fixture();
  d.panels=d.panels.slice(0,20);
  d.strings=[{...d.strings[0],panels:d.panels.map(p=>p.id)}];
  const row=electricalReport(d).strings[0];
  close(row.cold,1038.8);close(row.upper,885.6);close(row.hot,688.8);
  d.engineering.trackers.push({inverter:d.inverters[0].id,mppt:1,ports:1,maxV:1000,maxMppt:880,minMppt:700,source:'test'});
  const constrained=electricalReport(d);
  for(const label of ['Cold Voc / inverter','Cold Vmp','Hot Vmp'])
    assert.ok(constrained.findings.some(f=>f.text.includes('INV-1 / MPPT 1 · '+label)&&f.stringId===d.strings[0].id));
  delete d.ratings.vmpCoeff;
  const unknown=electricalReport(d);
  assert.equal(unknown.strings[0].hot,undefined);
  assert.equal(unknown.strings[0].upper,undefined);
  assert.ok(unknown.findings.some(f=>f.level==='Missing'&&f.stringId===d.strings[0].id&&f.text.includes('Vmp temperature')));
  assert.ok(unknown.findings.some(f=>f.level==='Missing'&&f.text.includes('Vmp coefficient')));
});
test('SC-E1 · separate, combined and parallel topology and SLD regeneration',()=>{
  const d=fixture(),e=d.engineering;
  const id=uid();
  e.combiners.push({id,name:'CB',inputs:2,mode:'Separate',source:'test',maxA:25,maxV:1000});
  d.strings.forEach((s,i)=>s.combiner={id,input:i+1});
  assert.equal(networkError(d),'');
  assert.equal(diagram(d,blankSheet(d)).wires.length,4);
  e.combiners[0].mode='Combined';
  assert.match(networkError(d),/share/);
  d.strings[1].mppt=1;
  assert.equal(networkError(d),'');
  const report=electricalReport(d);
  assert.equal(report.trackers[0].inputs[0].imp,26);
  assert.ok(report.findings.some(f=>f.text.includes('Output Isc exceeds')));
  const graph=diagram(d,blankSheet(d));
  assert.equal(graph.wires.length,3);
  assert.equal(graph.wires.filter(w=>w.from===id).length,1);
  d.strings.forEach(s=>delete s.combiner);
  assert.match(networkError(d),/occupied/);
  e.trackers.push({inverter:d.inverters[0].id,mppt:1,ports:2,source:'test'});
  d.strings[1].port=2;
  assert.equal(networkError(d),'');
  d.ratings.maxIsc=27;
  assert.ok(electricalReport(d).findings.some(f=>f.text.includes('28.00 A above 27 A')));
  d.strings[1].port=3;
  assert.match(networkError(d),/unavailable/);
});
test('SC-E1 · conductor temperature, proposal, protection, overrides and missing data',()=>{
  const d=fixture(),e=d.engineering;
  const c={id:uid(),name:'Reference',area:6,material:'Copper',alpha:.004,resistance:3,amps:40,source:'Test vector'};
  const route={feed:feedId(d.strings[0]),source:'Test vector',length:50,temperature:70,factor:.8,method:'Tray',
    maxDrop:2,designA:18,protection:20,reason:''};
  const x=evaluateCable(c,route,13,14,492);
  close(x.resistance,3.6);close(x.ampacity,32);close(x.drop,4.68);close(x.percent,0.9512195121951219);
  assert.deepEqual(x.errors,[]);
  const smaller={...c,id:uid(),area:4,amps:20,resistance:8};
  e.conductors=[smaller,c];e.routes=[route];
  const result=electricalReport(d);
  assert.equal(result.routes[0].proposed.area,6);
  assert.equal(result.bom.find(b=>b.unit==='m').quantity,100);
  route.override=smaller.id;
  const invalid=electricalReport(d);
  assert.equal(invalid.routes[0].applied.errors.length,2);
  assert.ok(invalid.findings.some(f=>f.text.includes('override')));
  delete route.temperature;
  const missing=electricalReport(d);
  assert.equal(missing.routes[0].applied,undefined);
  assert.equal(missing.approval.status,'Blocked');
  assert.ok(missing.approval.reasons.some(f=>f.includes('Unknown cable sizing')));
  d.strings.shift();
  assert.deepEqual(pruneNetwork(d).engineering.routes,[]);
});
test('SC-E1 · balanced AC plant load, device compatibility and scope',()=>{
  const d=fixture();
  Object.assign(d.engineering,{acV:400,phases:3,pf:.8,equipment:[
    {id:uid(),name:'Test TX',kind:'Transformer',quantity:1,capacity:20,volts:400,amps:30,source:'test'},
    {id:uid(),name:'Battery bank',kind:'Battery',quantity:3,capacity:5,source:'test'}
  ]});
  const r=electricalReport(d);
  close(r.ac.kva,25);close(r.ac.acA,36.08439182435161);
  assert.ok(r.findings.some(f=>f.text.includes('exceeds transformer')));
  assert.ok(r.findings.some(f=>f.text.includes('inventory only')));
  assert.equal(r.bom.find(b=>b.item.includes('Battery')).quantity,3);
});
