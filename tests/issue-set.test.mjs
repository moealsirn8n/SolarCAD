import {test,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chooseEvidence,changedSections,references,scene} from '../apps/api/src/exports/source.ts';
import {acFeed,feedId} from '../apps/api/src/drawings/topology.ts';
import {equipmentReference} from '../apps/api/src/drawings/installation.ts';
import {blankSheet} from '../apps/api/src/drawings/diagram.ts';

const cases=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')));
const file={id:randomUUID(),sha:'a'.repeat(64),name:'Plan.pdf'};
const review={stage:'Design',records:[],evidence:[file]};

test('Revision comparison ignores JSON key order and reports each design area once',()=>{
  const d=cases[0],copy=structuredClone(d);
  expect(changedSections(d,Object.fromEntries(Object.entries(copy).reverse()))).toEqual([]);
  copy.strings[0].name='A';
  copy.inverters[0].name='North';
  copy.roof.setback+=5;
  copy.panels[0].x++;
  copy.sheet=blankSheet(d);
  copy.sheet.notes='For review';
  expect(changedSections(d,copy)).toEqual(['Roof and site','Panels and structures','Strings and inverters','Single-line edits']);
});

test('Select only files at the project site or exact pinned product revision',async()=>{
  const d=structuredClone(cases[0]);
  const model=randomUUID(),site=randomUUID();
  d.site=site;
  d.equipment={module:{id:model,version:2}};
  const rows=[{id:'plan',site},{id:'other',site:randomUUID()},{id:'wrong',model,revision:1},
    {id:'same',model,revision:2},{id:'unused',model:randomUUID(),revision:2}];
  const tx={select:()=>({from:async()=>rows})};
  expect((await references(tx,d)).map(x=>x.id)).toEqual(['plan','same']);
});

test('Evidence is opt-in, digest-bound and free of duplicate claims',()=>{
  expect(chooseEvidence([file],{...review,evidence:[]})).toEqual([]);
  expect(chooseEvidence([file],review)).toEqual([file]);
  expect(()=>chooseEvidence([],review)).toThrow(/unavailable/i);
  expect(()=>chooseEvidence([{...file,sha:'b'.repeat(64)}],review)).toThrow(/unavailable/i);
  expect(()=>chooseEvidence([file],{...review,evidence:[file,file]})).toThrow(/Duplicate/);
  expect(()=>chooseEvidence([file],{...review,records:[{topic:'site'},{topic:'site'}]})).toThrow(/Duplicate/);
});

test('Auto SLD shows the AC conductor and counts a feeder once without changing the drawing',()=>{
  const d=structuredClone(cases[0]),id=randomUUID(),inverter=d.inverters[0].id,feed=acFeed(id,inverter);
  const source='Example only',c={id:randomUUID(),name:'Sample',material:'Copper',area:10,amps:50,resistance:2,alpha:.004,source};
  const board={id,name:'Test DB',role:'Solar DB',position:{x:0,y:0},ways:4,inlets:[{inverter,way:1}],source,volts:400,amps:100,solarBreaker:40};
  const route={feed,length:20,method:'Tray',temperature:70,reactance:.1,factor:.8,source,maxDrop:3,protection:25};
  Object.assign(d.engineering,{boards:[board],acV:400,phases:3,pf:1,conductors:[c],installation:{
    branches:[route],maxOutputA:18,maxOutputKw:10,acLimit:1,dcLimit:1,source,reference:equipmentReference(d)}});
  const snapshot=structuredClone(d),g=scene(d);
  expect(g.diagram.wires.find(w=>w.id===feed).cable).toContain('10 mm²');
  expect(g.electrical.installation.branches[0].applied.rise).toBeCloseTo(Math.sqrt(3)*.02*18*2.4,8);
  expect(g.materials.filter(x=>x.item.startsWith('AC branch')).map(x=>x.quantity)).toEqual([60]);
  expect(d).toEqual(snapshot);
});

test('Manual labels, SLD positions and bends survive automatic circuit detailing',()=>{
  const d=structuredClone(cases[0]),id=feedId(d.strings[0]);
  const points=[{x:221,y:37},{x:254,y:37}];
  d.sheet={...blankSheet(d),positions:[{id:d.strings[0].id,x:88,y:63}],routes:[{id,points,cable:'Site cable'}],notes:'Keep this note'};
  const g=scene(d);
  expect(g.diagram.blocks.find(b=>b.id===d.strings[0].id)).toMatchObject({x:88,y:63});
  expect(g.diagram.notes).toContain('Keep this note');
  const edge=g.diagram.wires.find(w=>w.id===id);
  expect(edge.cable).toBe('Site cable');
  expect(edge.points).toEqual(expect.arrayContaining(points));
});

test('Combined strings share one physical combiner output in the exported SLD',()=>{
  const d=structuredClone(cases[0]),id=randomUUID(),s=d.strings[0];
  d.engineering.combiners=[{id,name:'CB1',mode:'Combined',inputs:2,source:'Training'}];
  const panels=s.panels.splice(7);
  s.combiner={id,input:1};
  d.strings.push({...s,panels,id:randomUUID(),name:'Second',combiner:{id,input:2}});
  const snapshot=scene(d);
  expect(snapshot.diagram.wires.filter(w=>w.to===id)).toHaveLength(2);
  expect(snapshot.diagram.wires.filter(w=>w.from===id)).toHaveLength(1);
  expect(snapshot.electrical.network.legs.filter(x=>x.side==='DC')).toHaveLength(3);
  expect(snapshot.electrical.findings.some(f=>f.level==='Limit')).toBe(true);
});
