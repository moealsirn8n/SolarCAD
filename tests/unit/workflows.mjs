import assert from 'node:assert/strict';
import {test} from 'vitest';
import {assembly,devices,recall} from '../../apps/web/src/editor/installation/assembly.ts';
import {balanced,propose,circuitPath} from '../../apps/web/src/editor/electrical/proposal.ts';
import {perimeter,batchCables,routeChoices} from '../../apps/web/src/editor/electrical/routeChoices.ts';
import {isolate,nearestLine,buildingAngle} from '../../apps/web/src/editor/cad/navigation.ts';
import {newEngineering} from '../../apps/api/src/drawings/topology.ts';

function drawing(n=18){
  return {name:'Test',strings:[],inverters:[{id:'v',x:1520,y:500}],roof:{width:1500,height:1000,buildingHeightM:5,setback:0},
    panels:Array.from({length:n},(_,i)=>({id:'p'+i,x:100+(i%6)*215,y:110+Math.floor(i/6)*118,landscape:true})),
    climate:{coldC:0,hotC:60},ratings:{watts:500,voc:49,imp:12.5,vmp:40,isc:14,maxV:600,acKw:10,maxKw:15,
      systemV:1000,vocCoeff:-.2,vmpCoeff:-.25,minMppt:200,maxMppt:550,maxImp:30,maxIsc:32},
    engineering:{...newEngineering(),boards:[
      {id:'a',role:'Solar DB',name:'Solar',inlets:[{inverter:'v',way:1}],position:{x:10,y:10},ways:1},
      {id:'b',role:'Meter DB',name:'Meter',inlets:[],upstream:'a',position:{x:30,y:10},ways:1}
    ]}};
}
const layout={side:'right',offset:300,bottom:80,gap:30,align:'bottom'};
const hit={id:'deck',edge:2,along:750};
test('wall row respects both end gaps, manufacturer dimensions and locked neighbours',()=>{
  const d=drawing();
  const available=devices(d);
  const r=assembly(d,hit,available,layout);
  assert.equal(r.errors.size,0);
  assert.equal(r.right,300);
  assert.equal(r.slots[0].bottom,r.slots[1].bottom);
  assert.equal(r.next.inverters[0].wallMount.edge,2);
  assert.equal(r.next.engineering.boards[0].mount.top,180);
  const left=assembly(d,hit,available,{...layout,side:'left',offset:r.left});
  assert.deepEqual(left.slots,r.slots);
  const locked=assembly(d,hit,[{...available[0],locked:true}],layout);
  assert.match(locked.errors.get('v'),/Unlock/);
  const overlap=assembly(r.next,hit,[available[0]],layout);
  assert.match(overlap.errors.get('v'),/overlaps/);
  assert.ok(assembly(d,hit,available,{...layout,offset:1470}).errors.size);
  assert.equal(d.inverters[0].wallMount,undefined);
});
test('portable assembly matches roles and reports missing devices',()=>{
  const available=devices(drawing());
  const parts=available.map(({id,name,locked,...part})=>part);
  const result=recall(parts,[{...available[0],id:'v2',width:92},available[2]]);
  assert.deepEqual(result.missing,['Solar DB']);
  assert.equal(result.row[0].width,92);
  assert.equal(result.row[0].id,'v2');
});
test('thermal limits balance the last string, trace the feeder and reserve occupied inputs',()=>{
  assert.deepEqual(balanced(37,16),[13,12,12]);
  const d=drawing(),r=propose(d);
  assert.deepEqual(r.next.strings.map(s=>s.panels.length),[9,9]);
  assert.deepEqual(r.next.strings.map(s=>s.mppt),[1,2]);
  assert.deepEqual(circuitPath(r.next,r.next.strings[0]).map(x=>x.id),[r.next.strings[0].id,'v','a','b']);
  assert.equal(propose(r.next).changed.size,0);
  const few=drawing(4);
  assert.equal(propose(few).next.strings[0].inverter,null);
  const full=drawing(30);
  const result=propose(full);
  assert.deepEqual(result.next.strings.map(s=>s.inverter),['v','v',null]);
  assert.ok(result.notes.some(n=>n.includes('free input')));
  full.equipment={trackers:2,mpptInputs:[2,1]};
  assert.deepEqual(propose(full).next.strings.map(s=>s.port),[1,1,2]);
  full.equipment.mpptIsc=[20,20];
  assert.equal(propose(full).next.strings.at(-1).inverter,null);
});
test('roof levels, opposite inclinations and missing assumptions are distinct',()=>{
  const d=drawing();
  d.roof.regions=[{id:'upper',kind:'Roof face',name:'Upper',height:400,tilt:0,azimuth:180,
    points:[{x:0,y:0},{x:1500,y:0},{x:1500,y:220},{x:0,y:220}]}];
  d.panels[9].inclination={tilt:10,reverse:true};
  delete d.climate;
  const r=propose(d);
  assert.ok(r.notes.some(x=>x.includes('STC')));
  assert.deepEqual(r.next.strings.map(s=>s.panels.length),[6,11,1]);
  const hidden=isolate(d,'level/upper',[]);
  assert.ok(hidden.has('p9')&&!hidden.has('p0')&&hidden.has('deck'));
  d.roofPlan={layers:[{paths:[{points:[{x:5,y:5},{x:45,y:45}]}]}]};
  assert.equal(nearestLine(d,{x:20,y:20},4),45);
  assert.equal(buildingAngle(d,[]),0);
});
test('perimeter routing uses the shorter side and preserves manual bends and cable overrides',()=>{
  const p=perimeter([{x:0,y:0},{x:100,y:0},{x:100,y:50},{x:0,y:50}],{x:20,y:2},{x:2,y:10});
  assert.deepEqual(p,[{x:20,y:0},{x:0,y:0},{x:0,y:10}]);
  const d=propose(drawing()).next,s=d.strings[0];
  s.negative=[{x:55,y:22}];
  const result=routeChoices(d,[s.id],false).options.find(x=>x.label==='Roof edge');
  assert.ok(result.metres>0);
  assert.deepEqual(result.next.strings[0].negative,s.negative);
  assert.ok(result.next.strings[0].positive.length);
  assert.equal(result.next.strings[1],d.strings[1]);
  d.cableSpecs=[{key:s.id+'/positive',color:'Blue',od:7}];
  const edited=batchCables(d,d.strings.map(s=>s.id),6,'');
  assert.equal(edited.cableSpecs.length,4);
  assert.equal(edited.cableSpecs.find(x=>x.key===s.id+'/positive').color,'Blue');
});
