import {test} from 'vitest';
import assert from 'node:assert/strict';
import {buildScene,normal,solarPosition,projectShadow,v,shade} from '../../apps/api/src/drawings/solar.ts';
import {estimate,example} from '../../apps/api/src/drawings/yield.ts';
import {jumper} from '../../apps/web/src/editor/wiring.ts';
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} vs ${b}`);
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const roof={width:1000,height:800,regions:[{id:'face',name:'South',kind:'Roof face',height:100,tilt:25,azimuth:180,points:rect(0,0,1000,800)}]};
const d={roof,strings:[],inverters:[],panels:[{id:'p',x:400,y:300,landscape:false}]};
test('site geometry retains IDs, pitch, true dimensions and vertex elevations',()=>{
  const scene=buildScene(d),p=scene.panels[0];
  assert.equal(p.id,'p');assert.equal(p.surface,'face');
  near(p.normal.z,Math.cos(25*Math.PI/180));
  near(p.top[0].z-p.top[3].z,2*Math.sin(25*Math.PI/180));
  near(p.center.z,1.15+4*Math.tan(25*Math.PI/180));
  near(scene.solids[1].top[2].z,1);
});
test('shadow projects west, north rotation, local time and daylight saving',()=>{
  const q=projectShadow(v(0,0,3),normal(45,90));
  near(q.x,-3);near(q.y,0);
  assert.equal(projectShadow(v(0,0,3),v(0,1,-1)),undefined);
  const pos=solarPosition(example(),'2026-12-15',900);
  near(pos.azimuth,223.093849,1);near(pos.elevation,27.018521,1);
  near(solarPosition(example(),'2026-12-15',900,90).direction.x,pos.direction.y);
  const ny={latitude:40.7,longitude:-74,timezone:'America/New_York'};
  assert.equal(solarPosition(ny,'2026-03-08',150).valid,false);
  assert.equal(solarPosition(ny,'2026-07-01',720).offset,-240);
});
test('solid obstruction shades the module only on the illuminated side',()=>{
  const scene=buildScene({...d,roof:{...roof,regions:[{id:'wall',kind:'Obstacle',name:'Wall',height:300,points:rect(550,250,20,310)}]}});
  assert.equal(shade(scene,normal(45,90))[0],1);
  assert.equal(shade(scene,normal(45,270))[0],0);
  assert.equal(shade(scene,normal(45,90),false)[0],0);
});
test('SC-Y1 versus pvlib 0.13.1 reference-yield.py · monthly 2.5%, annual 1%',async()=>{
  const monthly=[69.996561,67.343248,77.094097,72.979791,74.843988,71.264182,69.918368,72.559279,74.358008,78.428478,72.813479,69.0941];
  const r=await estimate(d,example(.35));
  const delta=Math.max(...r.monthly.map((m,i)=>Math.abs(m.ac/monthly[i]-1)));
  console.log('SC-Y1 AC kWh, peak relative monthly error',r.ac,delta);
  near(r.ac,870.69358,8.70694);
  assert.ok(delta<.025);
  assert.ok(r.clipping===0&&r.shadeLoss===0&&r.pr>0&&r.pr<1);
  const smaller=await estimate(d,example(.2));
  assert.ok(smaller.clipping>0);
  near(smaller.ac+smaller.clipping,r.ac);
});
test('neighbouring reverse links use distinct lanes without collinear overlap',()=>{
  const row=Array.from({length:6},(_,i)=>({x:110*(5-i),y:0,landscape:false}));
  const paths=row.slice(1).map((p,i)=>jumper(row[i],p,i+6));
  for(let i=1;i<paths.length;i++)assert.notEqual(paths[i][1].y,paths[i-1][1].y);
});

test('a reversed rack row faces the opposite azimuth without changing the other rows or string order',()=>{
  const panels=[0,1,2].map(i=>({id:String(i),x:60,y:60+i*220,landscape:false,structureId:'rack'}));
  const drawing={roof:{width:1000,height:800,setback:30},structures:[{id:'rack',tilt:15,azimuth:180}],
    panels,strings:[{id:'s',inverter:'inv',panels:['0','1','2']}],inverters:[]};
  const original=buildScene(drawing);
  panels[1].inclination={reverse:true};
  const alternating=buildScene(drawing);
  assert.deepEqual(alternating.panels.map(p=>[p.tilt,p.azimuth]),[[15,180],[15,0],[15,180]]);
  const [a,b,c]=alternating.panels;
  assert.deepEqual(a,original.panels[0]);
  assert.deepEqual(c,original.panels[2]);
  near(a.normal.y,-b.normal.y);
  near(a.normal.z,b.normal.z);
  near(a.top[0].z-a.top[3].z,b.top[3].z-b.top[0].z);
  panels[1].inclination.tilt=22;
  const custom=buildScene(drawing);
  near(custom.panels[1].normal.z,Math.cos(22*Math.PI/180));
  assert.deepEqual(custom.panels.map(p=>p.inverter),['inv','inv','inv']);
});
