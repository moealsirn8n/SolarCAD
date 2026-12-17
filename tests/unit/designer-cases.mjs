import assert from 'node:assert/strict';
import {test} from 'vitest';
import {moveObjects,prepareObjectMove} from '../../apps/web/src/editor/model.ts';
import {cardLead} from '../../apps/web/src/editor/electrical/inverterCard.tsx';
import {checkEdit} from '../../apps/web/src/editor/cad/cad.ts';
import {laneChoices} from '../../apps/web/src/editor/electrical/cableSnap.ts';
import {buildScene,dot,sub} from '../../apps/api/src/drawings/solar.ts';
import {mountBays,mountGeometry,maxMembers} from '../../apps/web/src/editor/studies/mountGeometry.ts';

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

test('3D posts land on the sloped face, including back-facing modules and elevated mounts',()=>{
  const face={id:'face',kind:'Roof face',tilt:9,azimuth:205,height:60,
    points:[{x:0,y:0},{x:1000,y:0},{x:1000,y:800},{x:0,y:800}]};
  for(const kind of ['Roof mount','Fixed tilt','Ground mount','Carport']){
    const elevated=kind==='Ground mount'||kind==='Carport';
    const model=buildScene({
      roof:{width:1000,height:800,setback:15,regions:[face]},inverters:[],strings:[],
      structures:[{id:'rack',kind,tilt:25,azimuth:180}],
      panels:[false,true].map((reverse,i)=>({x:100,y:100+250*i,id:'p'+i,structureId:'rack',landscape:reverse,inclination:{tilt:25,reverse}}))
    });
    const roof=model.solids.find(s=>s.id===face.id);
    for(const p of model.panels){
      const pieces=mountGeometry(p,kind,roof);
      assert.ok(pieces.length<=maxMembers);
      assert.equal(pieces.filter(m=>m.kind==='rail').length,2);
      assert.ok(pieces.some(m=>m.kind==='brace'));
      const posts=pieces.filter(m=>m.kind==='post');
      assert.equal(posts.length,elevated?2:4);
      for(const {a,b} of posts){
        assert.ok(Math.abs(dot(sub(a,roof.top[0]),roof.normal))<1e-7);
        assert.ok(b.z>a.z);
        assert.ok(Math.abs(dot(sub(b,p.top[0]),p.normal)+.067)<1e-7);
      }
    }
  }
});

test('carport rails share posts only across adjoining modules on the same frame',()=>{
  const frame={id:'rack',kind:'Carport',tilt:20,azimuth:180};
  const panels=[0,1,2,3,4,5].map((n)=>({id:'p'+n,x:60+n*115,y:100,structureId:frame.id}));
  const scene=buildScene({panels,structures:[frame],strings:[],inverters:[],roof:{width:1000,height:800,setback:20}});
  const kinds=new Map([['rack','Carport'],['split','Carport']]);
  const sets=mountBays(scene,kinds);
  const supports=scene.panels.flatMap(p=>{
    const parts=mountGeometry(p,frame.kind,undefined,sets.get(p.id));
    assert.ok(parts.length<=maxMembers);
    return parts;
  });
  assert.equal(supports.filter(m=>m.kind==='post').length,4);
  scene.panels[1].mount='split';
  const separated=mountBays(scene,kinds);
  assert.equal(separated.get('p0').next,undefined);
  assert.equal(separated.get('p1').carrier,true);
  assert.equal(separated.get('p1').next,undefined);
});

test('custom low edge is per frame and independent of tilt, direction, and the deck footprint',()=>{
  const kinds=['Roof mount','Ground mount','Carport'];
  const d={roof:{width:1200,height:800,setback:0},strings:[],inverters:[],
    structures:kinds.map((kind,i)=>({id:'rack'+i,kind,tilt:20,azimuth:180})),
    panels:kinds.map((_,i)=>({id:'p'+i,x:60+120*i,y:60,structureId:'rack'+i,inclination:{tilt:20,reverse:i===2}}))};
  const old=buildScene(d);
  const low=p=>Math.min(...p.top.map((q,i)=>q.z-p.feet[i].z));
  assert.deepEqual(old.panels.map(p=>Math.round(low(p)*100)),[15,70,240]);
  d.structures[2].clearanceCm=32.5;
  const next=buildScene(d);
  assert.deepEqual(next.panels.slice(0,2),old.panels.slice(0,2));
  const p=next.panels[2];
  assert.ok(Math.abs(low(p)-.325)<1e-8);
  assert.deepEqual(p.feet,old.panels[2].feet);
  assert.deepEqual(p.normal,old.panels[2].normal);
  assert.ok(p.top.every((q,i)=>Math.abs(old.panels[2].top[i].z-q.z-2.075)<1e-8));
});
