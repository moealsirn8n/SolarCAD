import assert from 'node:assert/strict';
import {test} from 'vitest';
import {buildScene,dot,sub,shade,v} from '../../apps/api/src/drawings/solar.ts';
import {assemble,attachToFrame,capturePanels,onePlanePerFrame} from '../../apps/web/src/editor/layout/assembly.ts';
import {frameDrag} from '../../apps/web/src/editor/layout/frameDrag.ts';
import {moveObjects,movesFixedFrame} from '../../apps/web/src/editor/model.ts';
import {measureGaps,setGap,alignFrames} from '../../apps/web/src/editor/layout/spacing.ts';
import {preparePanelMove} from '../../apps/web/src/editor/cad/panelMove.ts';
import {measurePosts,setColumnHeights,measureFramePosts,setFrameColumnHeights} from '../../apps/web/src/editor/studies/columnHeights.ts';
import {mountBays,mountGeometry,maxMembers} from '../../apps/web/src/editor/studies/mountGeometry.ts';
import {siteRuns,siteWiring,routeLength} from '../../apps/web/src/editor/studies/siteWiring.ts';

import {trayError,trayPoints} from '../../apps/api/src/drawings/trayGeometry.ts';
import {bypassTray,removeTrayBend,slideTray,splitTray,trayLength,sectionOf} from '../../apps/web/src/editor/electrical/traySections.ts';
import {breakTrayAt,prepareCableMove} from '../../apps/web/src/editor/studies/cableDrag.ts';
import {newTray,setTray,candidates,moveTray,reconcileTrays,lane} from '../../apps/web/src/editor/electrical/trays.ts';
import {perimeter,featureBox,drawFeature,setFeatures,featureGaps,moveForGap} from '../../apps/web/src/editor/cad/features.ts';
import {cloneFeature,rotateFeature} from '../../apps/web/src/editor/cad/featureEdits.ts';

function setup(){
  const frame={id:'a',kind:'Carport',name:'Canopy',x:100,y:100,w:410,h:320,edge:0,landscape:true,
    tilt:15,azimuth:180,columns:2,gapX:10,gapY:10,panelsLocked:true,clearanceCm:80};
  const panels=Array.from({length:6},(_,i)=>({id:'p'+i,x:100+210*(i%2),y:100+110*Math.floor(i/2),
    landscape:true,structureId:'a',inclination:{reverse:i===2,tilt:15}}));
  const strings=[{id:'s',name:'A',panels:panels.map(p=>p.id),mppt:1,inverter:null}];
  return {name:'Test',roof:{width:1600,height:950,setback:25},panels,strings,inverters:[],structures:[frame]};
}
const near=(actual,value)=>assert.ok(Math.abs(value-actual)<.0001,actual+' vs '+value);

test('shared cable tray keeps internal links free, adds the risers once and drops obsolete members',()=>{
  const d=setup();
  d.structures.push({...d.structures[0],id:'second',name:'Second',x:600});
  for(const p of d.panels.slice(4)){p.x+=500;p.structureId='second';}
  d.inverters=[{id:'inv',x:1080,y:650}];
  d.strings[0].inverter='inv';
  const [a,b]=[{x:420,y:500},{x:970,y:500}];
  const paths=candidates(d);
  assert.deepEqual(paths.map(p=>p.from??p.pole).sort(),['negative','p3','positive']);
  const base=newTray(d,[a,b],0);
  assert.throws(()=>setTray(d,{...base,widthMm:70},paths),/width/);
  const plan=setTray(d,base,paths);
  const changed=moveTray(plan,plan.cableTrays[0],{x:-20,y:60});
  const t=changed.cableTrays[0];
  assert.deepEqual(t.a,{x:400,y:560});
  assert.deepEqual(t.b,{x:950,y:560});
  assert.equal(t.members.length,3);
  for(const [i,m] of t.members.entries()){
    const s=changed.strings[0],points=m.from?s.jumpers[0].points:s[m.pole];
    assert.deepEqual(points.slice(m.at,m.at+2),lane(t,i));
    near(points[m.at].y,557+3*i);
  }
  const raised=setTray(changed,{...t,baseCm:t.baseCm+20});
  const low=siteRuns(changed,buildScene(changed));
  const {object,runs}=siteWiring(raised,buildScene(raised));
  assert.equal(runs.filter(r=>r.shared).length,3);
  for(const [i,r] of runs.entries()){
    near(routeLength(r.points)-routeLength(low[i].points),r.shared?.tray.id===t.id ? .4 : 0);
    if(r.shared)near(r.sections[r.shared.index].z,.255);
  }
  const segments=runs.filter(r=>r.tray).reduce((n,r)=>n+r.points.length-1,0);
  assert.equal(object.getObjectByName('DC cable trays').count,segments-2);
  const reconnected=reconcileTrays(raised,{...raised,strings:[{...raised.strings[0],inverter:null}],inverters:[]});
  assert.deepEqual(reconnected.cableTrays[0].members.map(m=>m.from),['p3']);
  const removed=reconcileTrays(reconnected,{...reconnected,strings:[]});
  assert.deepEqual(removed.cableTrays,[]);
});

test('offsets follow every turn without swapping the order of reversed conductors',()=>{
  const t={a:{x:0,y:0},b:{x:200,y:100},bends:[{x:100,y:0},{x:100,y:100}],widthMm:140,members:[{reverse:false},{reverse:true}]};
  assert.equal(trayError(t),undefined);
  assert.deepEqual(lane(t,0),[{x:0,y:-1.5},{x:101.5,y:-1.5},{x:101.5,y:98.5},{x:200,y:98.5}]);
  assert.deepEqual(lane(t,1),[{x:200,y:101.5},{x:98.5,y:101.5},{x:98.5,y:1.5},{x:0,y:1.5}]);
  assert.equal(sectionOf(t,1,2),0);
  assert.match(trayError({...t,b:{x:100,y:50}}),/turn back/);
  assert.match(trayError({...t,b:{x:105,y:100}}),/more space/);
  assert.match(trayError({...t,b:{x:200,y:99}}),/horizontal/);
});

test('repeated shared tray edits retain risers, cable approaches and a single continuous shell',()=>{
  const d=setup();
  d.structures.push({...d.structures[0],id:'second',name:'Second',x:600});
  for(const p of d.panels.slice(4)){p.x+=500;p.structureId='second';}
  d.inverters=[{id:'inv',x:1250,y:750}];
  d.strings[0].inverter='inv';
  const a={x:420,y:500},b={x:960,y:500};
  const plan=setTray(d,{...newTray(d,[a,b],0),baseCm:18},candidates(d));
  const initial=siteRuns(plan,buildScene(plan));
  const jump=bypassTray(plan,plan.cableTrays[0],0);
  const moved=slideTray(jump.next,jump.tray,2,{x:-50,y:25});
  const t=moved.tray;
  near(trayLength(trayPoints(t)),670);
  assert.deepEqual(t.a,a);assert.deepEqual(t.b,b);
  assert.deepEqual(t.bends,[{x:600,y:500},{x:600,y:565},{x:780,y:565},{x:780,y:500}]);
  const {runs,object}=siteWiring(moved.next,buildScene(moved.next));
  assert.equal(object.getObjectByName('Shared tray bends').geometry.drawRange.count,5*8*6);
  assert.equal(runs.filter(r=>r.shared).length,3);
  for(const [i,r] of runs.entries()){
    near(routeLength(r.points)-routeLength(initial[i].points),r.shared?1.3:0);
    if(!r.shared)continue;
    const {index,center,slot}=r.shared;
    assert.equal(center.length,6);
    for(const [n,p] of lane(t,slot).entries()){
      const q=r.sections[index+n];
      near(q.x,p.x/100);near(q.y,-p.y/100);near(q.z,.203);
    }
    const first=breakTrayAt(moved.next,r,index+2,.5);
    const restored=removeTrayBend(first.next,first.next.cableTrays[0],2);
    assert.deepEqual(restored.next,moved.next);
    const slide=prepareCableMove(moved.next,runs,r,index+2).at({x:100,y:10},1,10);
    near(slide.next.cableTrays[0].bends[1].y,575);
  }
  const split=splitTray(moved.next,t,2,.25);
  const again=splitTray(split.next,split.tray,3,.5);
  const nested=slideTray(again.next,again.tray,3,{x:8,y:42});
  assert.equal(nested.section,4);
  assert.equal(nested.tray.bends.length,8);
  assert.equal(nested.tray.bends[3].y,607);
  const resized=setTray(nested.next,{...nested.tray,widthMm:175},candidates(nested.next));
  assert.deepEqual(resized.strings,nested.next.strings);
  const partial=setTray(resized,resized.cableTrays[0],candidates(resized).slice(0,2));
  assert.equal(partial.cableTrays[0].members.length,2);
  assert.equal(siteRuns(partial,buildScene(partial)).filter(r=>r.shared).length,2);
  assert.deepEqual(partial.strings[0].jumpers,resized.strings[0].jumpers);
});

test('site walls close around the roof and an obstacle can be spaced, duplicated and rotated independently',()=>{
  const d=setup(),edges=[0,1,2,3],settings={thickness:12,height:140,outside:false};
  const walls=perimeter(d,settings,edges);
  walls.forEach((w,i)=>assert.deepEqual(w.points[2],walls[(i+1)%4].points[3]));
  assert.deepEqual(featureBox(walls[0]),{x:0,y:0,w:1600,h:12});
  const plan=setFeatures(d,walls);
  const updated=setFeatures(plan,perimeter(plan,{...settings,outside:true},edges));
  assert.deepEqual(updated.roof.regions.map(r=>r.id),walls.map(r=>r.id));
  assert.equal(featureBox(updated.roof.regions[0]).y,-12);
  const r=drawFeature({x:600,y:100},{x:625,y:410},false,settings,1);
  const [gap]=featureGaps(plan,r);
  near(gap.distance,90);
  const moved=moveForGap(plan,r,gap,55);
  near(featureBox(moved).x,565);
  const copy=cloneFeature(setFeatures(plan,[moved]),moved);
  assert.notEqual(copy.id,moved.id);
  const turned=rotateFeature(copy,90);
  near(featureBox(turned).w,310);near(featureBox(turned).h,25);
  near(featureBox(moved).w,25);near(turned.height,moved.height);
  assert.deepEqual(rotateFeature(turned,-90).points,copy.points);
});

test('tray only on crossings and inverter leads, with genuine drops in measured length',()=>{
  const d=setup();
  d.inverters=[{id:'inv',x:950,y:650}];
  d.strings[0].inverter='inv';
  d.strings[0].positive=[{x:410,y:540},{x:820,y:540},{x:820,y:720}];
  const longLink={from:'p0',to:'p1',points:[{x:200,y:480},{x:410,y:480}]};
  d.strings[0].jumpers=[longLink];
  const base=siteRuns(d,buildScene(d));
  assert.equal(base.filter(r=>r.tray).length,2);
  assert.equal(base[0].tray,false);
  assert.equal(base[0].points.length,longLink.points.length+2);
  assert.ok(routeLength(base[0].points)>5);
  d.structures.push({...d.structures[0],id:'second',name:'Second',x:600});
  for(const p of d.panels.slice(4)){p.x+=500;p.structureId='second';}
  const model=buildScene(d);
  const {runs,object}=siteWiring(d,model);
  const trays=runs.filter(r=>r.tray);
  assert.equal(trays.length,3);
  assert.deepEqual(new Set(trays.map(r=>r.link?.from??r.pole)),new Set(['p3','positive','negative']));
  assert.deepEqual(runs[0].points,base[0].points);
  const channels=object.getObjectByName('DC cable trays');
  assert.equal(channels.count,trays.reduce((n,r)=>n+r.points.length-1,0));
  for(const run of trays){
    const start=run.points[0],end=run.points.at(-1);
    assert.ok(start.z>.055&&end.z>.055);
    near(run.points[1].x,start.x);
    near(run.points[1].y,start.y);
    near(run.points.at(-2).x,end.x);
    near(run.points.at(-2).y,end.y);
    for(const p of run.points.slice(1,-1))near(p.z,.055);
    const deck=run.points.slice(1,-1);
    const metres=deck.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-deck[i].x,p.y-deck[i].y),0);
    near(routeLength(run.points),metres+start.z+end.z-2*.055);
  }
  const raised={...d,structures:d.structures.map(s=>({...s,clearanceCm:s.clearanceCm+50}))};
  const higher=siteRuns(raised,buildScene(raised));
  runs.forEach((r,i)=>near(routeLength(higher[i].points)-routeLength(r.points),r.tray?(r.link?1:.5):0));
  const loose={...d,panels:d.panels.map(p=>({...p,structureId:undefined})),structures:[]};
  assert.ok(siteRuns(loose,buildScene(loose)).every(run=>!run.tray));
});

test('position locks hold the frame and members without blocking tilt or wiring',()=>{
  const d=setup(),s=d.structures[0];
  s.positionLocked=true;
  const by={x:30,y:5};
  for(const attached of [true,false]){
    s.panelsLocked=attached;
    assert.equal(moveObjects(d,['a'],by),d);
    assert.equal(moveObjects(d,['p2'],by),d);
    assert.throws(()=>preparePanelMove(d,['p2']),/Unlock the structure position/);
  }
  assert.equal(movesFixedFrame(d,{...d,panels:d.panels.map(p=>({...p,y:p.y+20}))}),true);
  assert.equal(movesFixedFrame(d,{...d,structures:[{...s,x:s.x+20}]}),true);
  assert.equal(movesFixedFrame(d,onePlanePerFrame(d,[s])),false);
  assert.equal(movesFixedFrame(d,{...d,strings:[]}),false);
});

test('whole frame tilts with rigid spacing, shared steel, connected wiring and no self-shading',()=>{
  const d=setup();
  for(const angle of [0,15,38])for(const back of [false,true]){
    const next=assemble(d,['a'],'plane',angle,back);
    const model=buildScene(next);
    assert.equal(next.strings,d.strings);
    const a=model.panels[0];
    assert.equal(a.azimuth,back?0:180);
    for(const p of model.panels)for(const q of p.top)near(dot(sub(q,a.center),a.normal),0);
    near(Math.hypot(...Object.values(sub(a.top[3],model.panels[2].top[0]))),.1);
    near(model.panels[4].center.z-a.center.z,(back?1:-1)*2.2*Math.sin(angle*Math.PI/180));
    near(Math.min(...model.panels.flatMap(p=>p.top.map(q=>q.z))),.8);
    assert.deepEqual(shade(model,v(0,0,1)),[0,0,0,0,0,0]);
    const bays=mountBays(model,new Map([['a','Carport']]));
    const hardware=model.panels.flatMap(p=>{
      const parts=mountGeometry(p,'Carport',undefined,bays.get(p.id));
      assert.ok(parts.length<=maxMembers);return parts;
    });
    const posts=hardware.filter(m=>m.kind==='post');
    assert.equal(posts.length,9);
    for(const post of posts){
      near(post.a.z,0);
      near(dot(sub(post.b,a.center),a.normal),-.067);
    }
    const leads=siteRuns(next,model);
    assert.equal(leads.length,5);
    for(const run of leads)for(const q of [run.points[0],run.points.at(-1)])
      near(dot(sub(q,a.center),a.normal),-.102);
    const split=assemble(next,['a'],'rows',angle,back);
    assert.equal(split.structures.length,3);
    assert.ok(split.structures.every(s=>!s.plane&&s.panelsLocked));
    assert.equal(split.strings,d.strings);
    const separate=buildScene(split);
    near(separate.panels[4].center.z,separate.panels[0].center.z);
    assert.equal(separate.panels[4].azimuth,a.azimuth);
  }
});

test('ten independent frames take the same column lengths without changing a neighbour or wiring',()=>{
  const d=setup();
  const base=d.structures[0],panels=d.panels;
  d.roof.width=6200;
  d.structures=Array.from({length:11},(_,i)=>({...base,id:'f'+i,name:'Rack '+i,x:100+i*520,
    h:i%2?210:320,tilt:i,azimuth:i%3===0?90:180,plane:i===2?'back':undefined,clearanceCm:25+i}));
  d.panels=d.structures.flatMap((s,i)=>panels.slice(0,i%2?4:6).map((p,j)=>({
    ...p,id:s.id+'-'+j,structureId:s.id,x:p.x+i*520,inclination:s.plane?undefined:{tilt:i+1,reverse:i%2===1}
  })));
  d.strings[0].panels=d.panels.slice(0,6).map(p=>p.id);
  const before=structuredClone(d);
  const next=onePlanePerFrame(d,d.structures.slice(0,10));
  for(const [i,f] of next.structures.slice(0,10).entries()){
    assert.equal(f.id,d.structures[i].id);
    assert.equal(f.plane,i===2||i%2===1?'back':'front');
    assert.equal(f.tilt,i===2?2:i+1);
  }
  const targets=measureFramePosts(buildScene(next),next.structures.slice(0,10));
  const result=setFrameColumnHeights(next,targets,75,100);
  assert.equal(result.structures.length,11);
  assert.equal(result.structures[10],d.structures[10]);
  assert.equal(result.panels.at(-1),d.panels.at(-1));
  assert.equal(result.strings,d.strings);
  assert.deepEqual(result.panels.map(p=>p.structureId),d.panels.map(p=>p.structureId));
  for(const {posts} of measureFramePosts(buildScene(result),result.structures.slice(0,10))){
    near(posts.low,75);near(posts.high,100);
  }
  assert.throws(()=>setFrameColumnHeights(next,targets,75,300),/Rack 1.*No frames changed/);
  assert.throws(()=>setFrameColumnHeights(next,targets,100,75),/equal or taller/);
  const locked={...next,panels:next.panels.map(p=>p.id==='f9-3'?{...p,locked:true}:p)};
  assert.throws(()=>onePlanePerFrame(locked,locked.structures.slice(0,10)),/Unlock/);
  assert.throws(()=>setFrameColumnHeights(locked,targets,75,100),/Rack 9.*Unlock/);
  assert.deepEqual(d,before);
});

test('derive an exact tilt from post lengths across arbitrary axes, and reject impossible spans',()=>{
  for(const azimuth of [0,90,135,180,230]){
    const d=setup();d.structures[0].azimuth=azimuth;
    const next=assemble(d,['a'],'plane',12,true);
    const kinds=new Map([['a','Carport']]);
    const posts=d=>{const m=buildScene(d);return measurePosts(m,m.panels,kinds);};
    const before=posts(next);
    const after=setColumnHeights(next,next.structures[0],before,55,110);
    near(posts(after).low,55);near(posts(after).high,110);
    assert.equal(after.strings,d.strings);
    assert.throws(()=>setColumnHeights(next,next.structures[0],before,55,800),/exceeds/);
  }
});

test('capture only free enclosed modules, lock movement and allow intentional frame splits',()=>{
  const d=setup();
  const free={...d,structures:[],panels:d.panels.map(p=>({...p,structureId:undefined}))};
  free.panels[5].y+=10;
  const next=capturePanels(free,{...free,structures:d.structures});
  assert.equal(next.panels[5].structureId,undefined);
  assert.equal(next.panels[0].structureId,'a');
  const joined=attachToFrame(next,next.structures[0],[next.panels[5]]);
  assert.equal(joined.structures[0].h,330);
  const moved=preparePanelMove(joined,['p0']).finish({x:100,y:0});
  assert.equal(moved.structures.length,1);
  assert.equal(moved.panels[5].x,410);
  const split=assemble(joined,['p0','p1'],'plane',20,false);
  assert.equal(split.structures.length,2);
  assert.notEqual(split.panels[1].structureId,split.panels[2].structureId);
  const combined=assemble(split,split.structures.map(s=>s.id),'plane',25,false);
  assert.equal(combined.structures.length,1);
  assert.equal(new Set(combined.panels.map(p=>p.structureId)).size,1);
  assert.equal(combined.strings,d.strings);
  assert.throws(()=>assemble({...d,panels:d.panels.map(p=>({...p,locked:true}))},['a'],'rows',15,true),/Unlock/);
});

test('edge spacing and alignment follow roof polygons, parapets, setbacks and locked panels',()=>{
  const d=setup(),a=d.structures[0];
  const b={...a,id:'b',x:610,y:130};
  d.structures.push(b);
  d.roof.regions=[{id:'wall',kind:'Parapet',name:'Wall',margin:0,points:[{x:0,y:0},{x:60,y:0},{x:60,y:600},{x:0,y:600}]}];
  const gap=(d,side)=>measureGaps(d,d.structures[0]).find(g=>g.side===side);
  assert.equal(gap(d,'Left').name,'Wall');
  near(gap(d,'Left').distance,40);
  near(gap(d,'Right').distance,100);
  const moved=setGap(d,a,gap(d,'Right'),60);
  near(moved.panels[0].x,140);near(gap(moved,'Right').distance,60);
  assert.throws(()=>setGap(d,a,gap(d,'Top'),5),/setback/);
  const row=alignFrames(d,b,[a],'row',0,20);
  near(row.panels[0].y,130);near(gap(row,'Right').distance,20);
  const col=alignFrames(d,a,[b],'column',.5,40);
  near(col.structures[1].x,100);near(col.structures[1].y,460);
  d.roof.boundary=[{x:0,y:0},{x:1600,y:0},{x:1600,y:950},{x:0,y:790}];
  near(gap(d,'Bottom').distance,380);
});

test('structure drag matches centers and edges while respecting narrow aisles and Alt',()=>{
  const d=setup(),a=d.structures[0],b={...a,id:'b',x:515,y:160,h:220};
  d.structures.push(b);
  const drag=frameDrag(d,new Set(['a']));
  const center={x:1,y:8};
  assert.equal(drag.align(center,6)[0].label,'Row · Center');
  assert.deepEqual(center,{x:1,y:10});
  const edge={x:0,y:-35};
  assert.equal(drag.align(edge,6)[0].label,'Row · Bottom');
  assert.deepEqual(edge,{x:0,y:-40});
  const free={x:0,y:55};
  assert.deepEqual(drag.align(free,0),[]);
  assert.equal(free.y,55);
  const both=frameDrag(d,new Set(['a','b']));
  assert.deepEqual(both.align({x:0,y:0},20),[]);
});

test('dragging a parapet dimension fixes its axis and blocks walls and adjacent structures',()=>{
  const d=setup(),a=d.structures[0];
  d.structures.push({...a,id:'b',x:610});
  d.roof.regions=[{id:'wall',kind:'Parapet',name:'Wall',margin:0,points:[{x:0,y:0},{x:60,y:0},{x:60,y:600},{x:0,y:600}]}];
  const gap=measureGaps(d,a).find(g=>g.target==='wall');
  const drag=frameDrag(d,new Set(['a']),{frame:'a',gap});
  const by={x:20,y:-40};
  const guides=drag.align(by,10);
  assert.deepEqual(by,{x:20,y:0});
  assert.equal(drag.preview(moveObjects(d,['a'],by),guides).caption,'Left gap · 600 mm');
  assert.match(drag.preview(moveObjects(d,['a'],{x:-50,y:0}),[]).issue,/parapets/);
  assert.match(drag.preview(moveObjects(d,['a'],{x:110,y:0}),[]).issue,/overlap/);
});
