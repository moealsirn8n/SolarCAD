import {test} from 'vitest';
import assert from 'node:assert/strict';
import {initialDrawing} from '../../apps/web/src/editor/model.ts';
import {previewReplacement,checkDrawing} from '../../apps/web/src/editor/electrical/impact.ts';
import {differentInputs,matchRun} from '../../apps/web/src/projects/comparison.ts';
import {sourceTables,proposal} from '../../apps/web/src/reports/sections.ts';
import {electricalReport} from '../../apps/api/src/drawings/engineering.ts';
import {example} from '../../apps/api/src/drawings/yield.ts';

test('engineering comparison preserves the source, pinned variants and port assignments',()=>{
  const d=initialDrawing();
  d.panels[0].variant={id:'other',version:3,label:'Secondary',watts:550,voc:49,vmp:41,imp:13,isc:14,systemV:1500,vocCoeff:-.25};
  const original=structuredClone(d);
  const model={id:'change',version:7,data:{kind:'module',manufacturer:'Test',model:'High',watts:600,
    widthMm:1000,heightMm:2000,voc:90,vmp:44,imp:13,isc:14,systemV:1500,vocCoeff:-.25}};
  const base=checkDrawing(d);
  assert.equal(base.metrics['Connected strings'],'2 / 2');
  const {next,check,problem}=previewReplacement(d,model);
  assert.ok(next,problem);
  assert.equal(check.metrics['Array · kWp'],14.35);
  assert.ok(check.limits>base.limits);
  assert.deepEqual(d,original);
  assert.deepEqual(next.panels[0].variant,d.panels[0].variant);
  assert.equal(next.equipment.module.version,7);
  const source=sourceTables(next,4,electricalReport(next));
  assert.deepEqual(source[1].rows.map(r=>r.slice(0,3)),[['Test High · R7',23,600],['Secondary · R3',1,550]]);
  assert.equal(source[0].rows[1][1],14.35);
  const blocked=previewReplacement(next,undefined,{id:'inv',version:1,data:{kind:'inverter',trackers:1}});
  assert.match(blocked.problem,/MPPT 1/);
  assert.equal(blocked.next,undefined);
});

test('match only active simulations on the chosen revision and keep zero separate from missing',()=>{
  const a={id:'a',version:1,name:'First',inputs:example(),result:{method:'SC-Y1',ac:0}};
  const b={...a,id:'b',version:2,archived:true};
  assert.equal(matchRun([a,b],1).run.result.ac,0);
  assert.equal(matchRun([a,b],2).state,'Archived runs only');
  assert.equal(matchRun([a,b],3).state,'Older revisions only');
  assert.equal(matchRun([a,b],1,'b').run,undefined);
  assert.equal(matchRun(null,1).state,'Unavailable');
  assert.equal(matchRun([],1).state,'No saved run');
  assert.deepEqual(differentInputs([a,{...a,inputs:{...a.inputs,ac:5,loss:10}}]),['AC limit','loss / efficiency']);
});

test('customer price includes tax and excludes internal estimate fields',()=>{
  const d=initialDrawing();
  const output=proposal(sourceTables(d,6,electricalReport(d)),undefined,{revision:3,data:{
    offer:{tax:5,notes:'private',markup:20},cost:120,tax:7.2,total:151.2,lines:[{item:'Supplier'}]
  }});
  assert.deepEqual(output.find(t=>t.title==='Project price').rows,[['Subtotal (AED)',144],['Tax (%)',5],['Tax (AED)',7.2],['Total (AED)',151.2]]);
  assert.doesNotMatch(JSON.stringify(output),/private|Supplier|markup/i);
});
