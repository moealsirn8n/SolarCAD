import assert from 'node:assert/strict';
import {test} from 'vitest';
import {moveObjects,prepareObjectMove} from '../../apps/web/src/editor/model.ts';
import {cardLead} from '../../apps/web/src/editor/electrical/inverterCard.tsx';
import {checkEdit} from '../../apps/web/src/editor/cad/cad.ts';

test('2D drag previews, frame moves and typed offsets carry cable bends without moving fixed contacts',()=>{
  const d={
    panels:[{id:'a',structureId:'f',x:50,y:90},{id:'b',structureId:'f',x:50,y:360}],
    structures:[{id:'f',panelsLocked:true,x:30,y:60,w:140,h:530}],
    inverters:[{id:'v',x:890,y:100}],
    strings:[{id:'s',panels:['a','b'],inverter:'v',mppt:1,port:1,
      jumpers:[{from:'a',to:'b',points:[{x:175,y:190},{x:175,y:460}]}]}]
  };
  const s=d.strings[0],contact=cardLead(d,s,'positive').at(-1);
  s.positive=[{x:211,y:460},{x:211,y:contact.y}];
  const gesture=prepareObjectMove(d,['a']);
  assert.equal(gesture.at({x:0,y:0}),d);
  const by={x:52.5,y:35};
  gesture.at({x:5,y:5});
  const after=gesture.at(by);
  checkEdit(d,after);
  assert.deepEqual(after,moveObjects(d,['f'],by));
  assert.equal(after.panels[1].x,102.5);
  assert.equal(after.structures[0].y,95);
  assert.deepEqual(after.strings[0].jumpers[0].points,[{x:227.5,y:225},{x:227.5,y:495}]);
  assert.deepEqual(after.strings[0].positive,[{x:263.5,y:495},{x:263.5,y:contact.y}]);
  assert.deepEqual(moveObjects(d,['v'],by).strings[0].positive,[s.positive[0],{x:211,y:contact.y+35}]);
  assert.deepEqual(moveObjects(d,['v','a'],by).strings[0].positive.at(-1),{x:263.5,y:contact.y+35});
  assert.throws(()=>checkEdit(d,gesture.at({x:9800,y:0})),/cable bends/);
  assert.equal(s.positive[0].x,211);
});

import {laneChoices} from '../../apps/web/src/editor/electrical/cableSnap.ts';

test('parallel sections skip occupied lanes on either side and ignore disjoint spans',()=>{
  const routes=[80,90,100,110,230].map((y,i)=>({key:String(i),name:'run '+i,path:[{x:0,y},{x:50,y}]}));
  routes.push({key:'outside',name:'outside',path:[{x:65,y:120},{x:95,y:120}]});
  for(const swap of [false,true]){
    const project=({x,y})=>swap?{x:y,y:x}:{x,y};
    const options=laneChoices(project({x:10,y:99}),project({x:60,y:99}),routes.map(r=>({...r,path:r.path.map(project)})),10);
    assert.equal(options.refs[0].key,'2/0');
    assert.equal(options.refs.length,5);
    assert.equal(options.besideLevel(100,1),120);
    assert.equal(options.besideLevel(100,-1),70);
    assert.equal(options.besideLevel(9995,1),undefined);
  }
});
