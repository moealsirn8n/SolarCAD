import {test} from 'vitest';
import assert from 'node:assert/strict';
import {SpatialIndex,panelLimit} from '../../apps/api/src/drawings/spatial.ts';
import {findings,initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {panelLabels} from '../../apps/api/src/drawings/numbering.ts';
import {boxed,mergeSelection,checkEdit} from '../../apps/web/src/editor/cad/cad.ts';
import {shade} from '../../apps/api/src/drawings/solar.ts';

test('spatial query agrees with exhaustive search for touching, negative and multi-cell boxes',()=>{
  const boxes=Array.from({length:450},(_,i)=>({id:i,x:(i*47)%2600-1250,y:(i*61)%1800-1000,w:75+(i%6)*50,h:90+(i%9)*25}));
  boxes.push({id:450,x:-1000,y:-50,w:6000,h:500});
  const index=new SpatialIndex(boxes);
  for(const a of boxes){
    const hit=b=>a.x<b.x+b.w+50&&a.x+a.w+50>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
    const matches=[];
    index.some(a,b=>{if(hit(b))matches.push(b.id);return false;},50,0);
    assert.deepEqual(matches.sort((a,b)=>a-b),boxes.filter(hit).map(b=>b.id));
  }
});

test('a full drawing accepts shared edges and rejects an overlap or excess module',()=>{
  const d=initialDrawing(true);
  const panels=Array.from({length:panelLimit},(_,i)=>({id:uid(),x:i%100*100,y:Math.floor(i/100)*200,landscape:false}));
  const full={...d,roof:{width:10000,height:10000,setback:0},panels};
  checkEdit(d,full);
  assert.deepEqual(findings(full),['5000 unassigned modules']);
  assert.throws(()=>checkEdit(full,{...full,panels:[...panels,{...panels[0],id:uid()}]}),/limit/);
  const moved={...full,panels:[{...panels[0],x:1},...panels.slice(1)]};
  assert.throws(()=>checkEdit(full,moved),/overlap/);
  assert.ok(findings(moved).includes('1 overlapping module pair(s)'));
});

test('projected shade queries retain the direct result with many distant casters',()=>{
  const plate=(id,x,z)=>({id,normal:{x:0,y:0,z:1},top:[{x,y:0,z},{x:x+1,y:0,z},{x:x+1,y:1,z},{x,y:1,z}]});
  const panels=[plate('a',0,0),plate('b',0,1)];
  const sun={x:.1,y:0,z:1};
  const direct=shade({panels,solids:[]},sun);
  assert.deepEqual(direct,[1,0]);
  const more=Array.from({length:140},(_,i)=>plate(String(i),10+i*4,0));
  assert.deepEqual(shade({panels:[...panels,...more],solids:[]},sun).slice(0,2),direct);
});

test('box direction distinguishes full windows from crossings and preserves center selection',()=>{
  const d={panels:[{id:'A',x:0,y:0,landscape:false},{id:'B',x:120,y:0,landscape:false}],inverters:[]};
  const a={x:-1,y:-1},b={x:130,y:210};
  assert.deepEqual(boxed(d,a,b,true),['A']);
  assert.deepEqual(boxed(d,b,a,true),['A','B']);
  assert.deepEqual(boxed(d,b,a),['A']);
  assert.deepEqual(mergeSelection(['A','B'],['A'],false,true),['B']);
  assert.deepEqual(mergeSelection(['A'],['A','B'],true,false),['A','B']);
});

test('numbering changes display order without changing circuit identifiers or saved order',()=>{
  const panels=[{id:'C',x:0,y:200},{id:'B',x:100,y:0},{id:'A',x:0,y:0}];
  const labels=order=>[...panelLabels(panels,{order,prefix:'PV-',start:7,digits:3})];
  assert.deepEqual(labels('Rows'),[['A','PV-007'],['B','PV-008'],['C','PV-009']]);
  assert.deepEqual(labels('Columns'),[['A','PV-007'],['C','PV-008'],['B','PV-009']]);
  assert.deepEqual(labels('Drawing').map(([id])=>id),['C','B','A']);
});
