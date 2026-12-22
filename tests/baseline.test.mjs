import './unit/scale-cases.mjs';
import './unit/roof-plan-cases.mjs';
import './unit/import-review.mjs';
import './unit/precision.mjs';
import './unit/cabinets.mjs';
import './unit/studio7.mjs';
import './unit/multibuilding.mjs';
import './unit/passages.mjs';
import './unit/smart-equipment.mjs';
import './unit/orientation.mjs';
import './unit/roof-levels.mjs';
import './unit/revision-workflows-cases.mjs';
import './unit/designer-cases.mjs';
import './unit/panel-fit-cases.mjs';
import './unit/flow-cases.mjs';
import {differences} from '../apps/web/src/editor/revisionDiff.ts';
import './unit/solar-cases.mjs';
import './unit/engineering-cases.mjs';
import './unit/phase15c.mjs';
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildSeed } from '../scripts/reference-seed.mjs';
import { placementIssue, simplePolygon } from '../apps/api/src/drawings/geometry.ts';
import { fillRoof, initialDrawing } from '../apps/web/src/editor/model.ts';

test('a notch and a fully enclosed obstruction block panel placement', () => {
  const roof = {width:400,height:400,setback:0};
  const panel = {x:50,y:50,w:100,h:200};
  const boundary = [[0,0],[80,0],[80,120],[100,120],[100,0],[400,0],[400,400],[0,400]].map(([x,y])=>({x,y}));
  assert.equal(simplePolygon(boundary),true);
  assert.equal(simplePolygon([boundary[0],boundary[6],boundary[5],boundary[7]]),false);
  assert.equal(placementIssue({...roof,boundary},panel),'boundary');
  const exclusions = [[{x:80,y:80},{x:90,y:80},{x:90,y:90}]];
  assert.equal(placementIssue({...roof,exclusions},panel),'exclusion');
  const next = {...panel,x:100};
  assert.equal(placementIssue({...roof,exclusions,clearance:10},next),null);
  assert.equal(placementIssue({...roof,exclusions,clearance:11},next),'exclusion');
});

test('fill uses the selected orientation and preserves existing circuits', () => {
  const draft = initialDrawing(true);
  assert.equal(fillRoof(draft).panels.length,24);
  draft.roof.landscape=true;
  assert.equal(fillRoof(draft).panels.length,24);
  const wired=initialDrawing();
  assert.deepEqual(fillRoof(wired),wired);
});

test('seed reproduces the 24-panel reference and preserves ordered connections across revisions', () => {
  const seed = buildSeed();
  assert.deepEqual(seed, buildSeed());
  const [bare, wired] = seed.design.revisions;
  assert.equal(bare.layout.strings.length, 0);
  assert.deepEqual(wired.layout.panels, bare.layout.panels);
  assert.equal(wired.layout.panels.length, 24);
  assert.deepEqual(wired.layout.strings.flatMap(s => s.panelIds), wired.layout.panels.map(p => p.id));
  assert.deepEqual(wired.layout.strings.map(s => s.mpptNo), [1, 2]);
});

import { sizing, adjusted } from '../apps/web/src/editor/sizing.ts';
import { reference, ratingError } from '../apps/api/src/drawings/ratings.ts';

test('reference string STC retains series current and explicitly reports missing data',()=>{
  const d=initialDrawing();
  const report=sizing(d);
  assert.deepEqual(report.rows.map(({voc,vmp,imp,isc,power})=>[voc,vmp,imp,isc,power]),[[588,492,13,14,6],[588,492,13,14,6]]);
  assert.equal(report.inverters[0].ratio,1.2);
  assert.equal(report.rows[0].cold,undefined);
  assert.equal(report.range,undefined);
  assert.ok(report.findings.some(f=>f.level==='Missing'));
  assert.ok(report.findings.some(f=>f.text.includes('533.00')));
  assert.equal(adjusted(49,0,-30),49);
  assert.equal(adjusted(49,undefined,-30),undefined);
});

test('exact thermal, current and power limits pass, then each overload is classified',()=>{
  const d=initialDrawing();
  d.climate={coldC:-10,hotC:70};
  d.ratings={...reference,watts:533,vocCoeff:-.28,vmpCoeff:-.35,maxV:645.624,systemV:645.624,
    minMppt:414.51,maxMppt:552.27,maxImp:13,maxIsc:14,maxKw:12.792};
  const report=sizing(d);
  assert.deepEqual(report.findings,[]);
  assert.deepEqual(report.range,{min:12,max:12,thermal:true});
  const {cold,hot,upper}=report.rows[0];
  assert.deepEqual([cold,hot,upper].map(v=>v.toFixed(3)),['645.624','414.510','552.270']);
  Object.assign(d.ratings,{maxV:640,systemV:640,minMppt:415,maxMppt:550,maxImp:12,maxIsc:13,maxKw:12});
  const exceeded=sizing(d);
  assert.equal(exceeded.findings.filter(f=>f.level==='Limit').length,7);
  assert.equal(exceeded.findings.filter(f=>f.level==='Review').length,6);
  assert.ok(exceeded.range.min>exceeded.range.max);
  assert.ok(ratingError({...d.ratings,minMppt:600}));
});

test('only connected strings load an MPPT and mixed mounts require review',()=>{
  const d=initialDrawing();
  d.strings[1].inverter=null;
  d.structures=[{id:'a',tilt:15,azimuth:180},{id:'b',tilt:20,azimuth:180}];
  for(const [i,p] of d.panels.entries())p.structureId=i===0?'a':'b';
  const report=sizing(d);
  assert.equal(report.inverters[0].ratio,.6);
  assert.equal(report.inverters[0].inputs[1].isc,0);
  assert.ok(report.rows[0].issues.some(f=>f.text.includes('mounting')));
  assert.equal(report.rows[1].issues.length,0);
});

test('alternative comparison follows panel IDs, row movements, pin versions and rewiring',()=>{
  const d=initialDrawing(false);
  d.equipment={inverter:{id:'inv',label:'Example',version:1},module:{id:'mod',label:'Panel',version:1},trackers:2};
  const b=structuredClone(d);
  const row=b.panels.filter(p=>p.y===b.panels[0].y);
  row.forEach(p=>p.x+=40);
  b.equipment.inverter.version++;
  b.strings[0].port=2;
  const changes=differences(d,b);
  assert.equal(changes.length,row.length+2);
  assert.ok(changes.every(c=>c.action==='Changed'));
  assert.equal(changes.filter(c=>c.name.startsWith('Panel ')&&c.detail.startsWith('x ')).length,row.length);
  assert.ok(changes.some(c=>c.name==='Catalog'&&c.detail.includes('Example R1 → Example R2')));
  assert.ok(changes.some(c=>c.name==='String 1'&&c.detail.includes('port')));
  assert.deepEqual(differences(d,structuredClone(d)),[]);
});

import {axes,parallelLanes} from '../apps/web/src/editor/electrical/cableSnap.ts';
test('parallel routing offers an unoccupied lane on either axis',()=>{
  const targets=axes([0,10,20].map(y=>[{x:10,y},{x:30,y}]));
  const result=parallelLanes({x:5,y:18},{x:21,y:18},targets,10);
  assert.equal(result.overlap,true);
  assert.equal(result.best,30);
  assert.equal(parallelLanes({x:40,y:10},{x:56,y:10},targets,10).best,undefined);
  const vertical=axes([[{x:70,y:100},{x:70,y:30}]]);
  assert.equal(parallelLanes({x:69,y:0},{x:69,y:40},vertical,15).best,55);
});

import './unit/structure-cases.mjs';
import './unit/workflows.mjs';
import './unit/corrections.mjs';
import './unit/outputs.mjs';
