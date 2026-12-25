import assert from 'node:assert/strict';
import {test} from 'vitest';
import {leavePanelGroup} from '../../apps/web/src/editor/cad/panelGroups.ts';
import {buildScene,dot,sub,shade,v} from '../../apps/api/src/drawings/solar.ts';
import {assemble,transferPanel,attachToFrame,capturePanels,onePlanePerFrame} from '../../apps/web/src/editor/layout/assembly.ts';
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

test('one stray panel can leave a 38-panel group without changing mounts or wiring',()=>{
  const panels=Array.from({length:38},(_,i)=>({id:String(i),group:'upper',structureId:i?'top':'main'}));
  const d={panels,strings:[{panels:['0','1']}],groupNames:{upper:'Upper roof'}};
  const next=leavePanelGroup(d,panels[0]);
  assert.equal(next.panels[0].group,undefined);
  assert.equal(next.panels[0].structureId,'main');
  assert.deepEqual(next.panels.slice(1),panels.slice(1));
  assert.equal(next.strings,d.strings);
  assert.equal(d.panels[0].group,'upper');
});

test('exact post lengths on a main deck and a separate raised flat roof',()=>{
  for(const left of [0,800]){
    const d=setup();
    d.roof.regions=[{id:'upper',kind:'Roof face',height:400,tilt:0,azimuth:180,
      points:[{x:left,y:0},{x:left+700,y:0},{x:left+700,y:800},{x:left,y:800}]}];
    const plane=assemble(d,['a'],'plane',12,true);
    const target=measureFramePosts(buildScene(plane),plane.structures);
    const changed=setFrameColumnHeights(plane,target,55,110);
    const [after]=measureFramePosts(buildScene(changed),changed.structures);
    near(after.posts.low,55);near(after.posts.high,110);
    assert.equal(changed.strings,d.strings);
    assert.equal(changed.roof,plane.roof);
    d.roof.regions[0].tilt=5;
    const sloped=measureFramePosts(buildScene(plane),plane.structures);
    assert.equal(Boolean(sloped[0].posts.issue),left===0);
  }
});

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

test('16-panel canopy with 4+4 posts follows the selected edge on a rotated site',()=>{
  for(const edge of [0,90,180,270]){
    const d=setup(),s=d.structures[0];
    d.roof.north=37;
    d.panels=Array.from({length:16},(_,i)=>({id:'p'+i,structureId:'a',x:100+i%8*110,y:100+210*Math.floor(i/8),landscape:false}));
    const posts=[.1,.9].flatMap(y=>[.1,.35,.65,.9].map(x=>({x,y,widthMm:80,depthMm:80,wallMm:3})));
    Object.assign(s,{w:870,h:410,columns:8,landscape:false,plane:'front',azimuth:(edge+360-37)%360,postLayout:{front:'top',frontCount:4,posts}});
    const next=setFrameColumnHeights(d,measureFramePosts(buildScene(d),[s]),270,300);
    const model=buildScene(next),bays=mountBays(model,new Map([['a','Carport']]));
    const legs=model.panels.flatMap(p=>mountGeometry(p,'Carport',undefined,bays.get(p.id))).filter(m=>m.kind==='post');
    assert.equal(legs.length,8);
    for(const leg of legs){
      near(leg.width,.08);near(leg.depth,.08);near(leg.wall,.003);
    }
    const projection=p=>edge===0?p.y:edge===90?p.x:edge===180?-p.y:-p.x;
    legs.sort((a,b)=>projection(a.b)-projection(b.b));
    near(legs[0].b.z-legs[0].a.z,3);
    near(legs[7].b.z-legs[7].a.z,2.7);
    assert.ok(model.panels.every(p=>p.azimuth===s.azimuth));
    assert.deepEqual(next.panels,d.panels);
  }
});

test('plan rotation turns the frame, panels and posts around one pivot and preserves tilt',()=>{
  const d=setup(),s=d.structures[0];
  s.plane='front';
  const before=buildScene(d),angle=32.75,r=angle*Math.PI/180;
  const pivot={x:(s.x+s.w/2)/100,y:-(s.y+s.h/2)/100};
  s.rotationDeg=angle;s.azimuth+=angle;
  const after=buildScene(d);
  const positions=model=>{
    const bays=mountBays(model,new Map([['a','Carport']]));
    return model.panels.flatMap(p=>[...p.top,...mountGeometry(p,'Carport',undefined,bays.get(p.id)).filter(m=>m.kind==='post').map(m=>m.b)]);
  };
  const first=positions(before),second=positions(after);
  assert.equal(first.length,second.length);
  first.forEach((p,i)=>{
    const x=p.x-pivot.x,y=p.y-pivot.y;
    near(second[i].x,pivot.x+x*Math.cos(r)+y*Math.sin(r));
    near(second[i].y,pivot.y+y*Math.cos(r)-x*Math.sin(r));
    near(second[i].z,p.z);
  });
});

import {moveBuilding,turnBuilding,buildings} from '../../apps/web/src/editor/buildingTurn.ts';
test('building rotation carries a rotated table, loose module and label while keeping the adjacent roof fixed',()=>{
  const d={roof:{width:1000,height:800,setback:0,north:30,regions:[
    {id:'b',kind:'Roof face',name:'Annex',detached:true,tilt:0,height:360,azimuth:180,margin:0,
      points:[{x:1500,y:0},{x:2300,y:0},{x:2300,y:800},{x:1500,y:800}]}]},
    panels:[{id:'a',x:80,y:60,landscape:false},{id:'p',x:1610,y:100,landscape:false,structureId:'f'},
      {id:'u',x:2100,y:300,landscape:false}],structures:[{id:'f',x:1550,y:50,w:300,h:300,rotationDeg:20,azimuth:170,tilt:0}],
    siteTexts:[{id:'t',text:'Annex',x:2100,y:400}],strings:[],inverters:[]};
  const next=turnBuilding(d,buildings(d)[1],90);
  assert.equal(next.panels[0],d.panels[0]);
  assert.equal(next.structures[0].rotationDeg,110);
  assert.equal(next.structures[0].azimuth,260);
  assert.equal(next.panels[2].rotationDeg,90);
  assert.equal(next.siteTexts[0].y,600);
  const a=buildScene(d),b=buildScene(next);
  assert.deepEqual(b.panels[0],a.panels[0]);
  for(const i of [1,2])for(const [k,p] of a.panels[i].top.entries()){
    const q=b.panels[i].top[k];
    assert.ok(Math.abs(q.x-(19+p.y+4))<1e-7);
    assert.ok(Math.abs(q.y-(-4-p.x+19))<1e-7);
    assert.ok(Math.abs(q.z-p.z)<1e-7);
  }
});

test('building move preserves exterior walls, tray lanes, sleeve bends, earth and anchored equipment',()=>{
  const d=setup();
  const wall={id:'wall',name:'Outside',kind:'Parapet',height:100,margin:0,tilt:0,azimuth:180,
    points:[{x:0,y:0},{x:1600,y:0},{x:1615,y:-15},{x:-15,y:-15}]};
  const house={...wall,id:'annex',kind:'Roof face',detached:true,height:350,
    points:[{x:2000,y:0},{x:2600,y:0},{x:2600,y:800},{x:2000,y:800}]};
  const obstacle={...wall,id:'ob',kind:'Obstacle',points:[{x:100,y:550},{x:280,y:550},{x:280,y:590},{x:100,y:590}]};
  d.roof.regions=[wall,house,obstacle];
  d.inverters=[{id:'inv',x:1080,y:650}];
  d.strings[0].inverter='inv';
  d.siteTexts=[{x:145,y:570,id:'txt',text:'Roof A'},{x:2200,y:100,id:'txt2',text:'Roof B'}];
  const tray=newTray(d,[{x:400,y:500},{x:970,y:500}],0);
  const a=setTray(d,tray,candidates(d));
  a.cableTrays[0].sleeveBends=[{x:1000,y:500}];
  a.cableFit={routes:[{feed:'earth/a/inv',points:[{x:450,y:490},{x:1120,y:600}]}]};
  const off={x:-120,y:175},delta=p=>({...p,x:p.x+off.x,y:p.y+off.y});
  const moved=moveBuilding(a,buildings(a)[0],off);
  assert.deepEqual(moved.roof.regions[0].points,wall.points.map(delta));
  assert.deepEqual(moved.roof.regions[2].points,obstacle.points.map(delta));
  assert.deepEqual(moved.roof.regions[1],house);
  assert.deepEqual(moved.siteTexts,[delta(a.siteTexts[0]),a.siteTexts[1]]);
  assert.deepEqual(moved.inverters,a.inverters.map(delta));
  assert.deepEqual(moved.panels,a.panels.map(delta));
  assert.deepEqual(moved.structures,a.structures.map(delta));
  assert.deepEqual(moved.cableTrays[0].sleeveBends,a.cableTrays[0].sleeveBends.map(delta));
  assert.deepEqual(moved.cableFit.routes[0].points,a.cableFit.routes[0].points.map(delta));
  for(const pole of ['positive','negative'])assert.deepEqual(moved.strings[0][pole],a.strings[0][pole].map(delta));
  const rotated=turnBuilding(d,buildings(d)[0],13);
  assert.deepEqual(rotated.roof.regions[0].points.slice(0,2),rotated.roof.boundary.slice(0,2));
  assert.throws(()=>moveBuilding(a,house,{x:-600,y:0}),/gap/);
});

import {wallMatches} from '../../apps/web/src/editor/WallRepair.tsx';
test('repair matches rotated perimeter, leaves unrelated wall alone and restores subsequent moves',()=>{
  const d=setup();
  const w={id:'w',kind:'Parapet',name:'Wall · Top',height:95,azimuth:180,tilt:0,margin:0,
    points:[{x:0,y:0},{x:1600,y:0},{x:1615,y:-15},{x:-15,y:-15}]};
  const r=turnBuilding(d,buildings(d)[0],17);
  r.roof.regions=[w,{...w,id:'other',name:'Garden'}];
  const [a,b]=wallMatches(r);
  assert.equal(a.suggested,'deck/0');
  assert.equal(b.suggested,'');
  const repaired=a.choices[0].wall;
  assert.equal(repaired.height,95);
  r.roof.regions=[repaired];
  assert.equal(wallMatches(r).length,0);
  const next=moveBuilding(r,buildings(r)[0],{x:100,y:-30});
  assert.equal(wallMatches(next).length,0);
  assert.equal(next.roof.regions[0].points[0].x,repaired.points[0].x+100);
});

import {overlappingFrames,repairPanelGrid} from '../../apps/web/src/editor/layout/panelOverlap.ts';
import {rotateSite} from '../../apps/web/src/editor/BuildingRotation.tsx';
test('larger landscape modules repair around the same frame centre at 20 degrees',()=>{
  const d=setup();
  d.structures[0].plane='front';
  d.panels.forEach(p=>p.footprint={widthMm:1134,heightMm:2382});
  const site=rotateSite(d,20);
  assert.equal(overlappingFrames(site).size,1);
  const result=repairPanelGrid(site);
  assert.equal(overlappingFrames(result).size,0);
  assert.equal(result.roof.north,340);
  assert.equal(result.strings,d.strings);
  assert.equal(result.structures[0].azimuth,200);
  near(result.structures[0].x+result.structures[0].w/2,305);
  near(result.panels[1].x-result.panels[0].x,248.2);
  near(result.panels[2].y-result.panels[0].y,123.4);
  assert.equal(repairPanelGrid(result),result);
  const before=buildScene(repairPanelGrid(d)),after=buildScene(result);
  after.panels.forEach((p,i)=>p.top.forEach((v,j)=>{
    for(const a of ['x','y','z'])near(v[a],before.panels[i].top[j][a]);
  }));
  site.structures[0].positionLocked=true;
  assert.throws(()=>repairPanelGrid(site),/Unlock/);
});

import {snapWall,joinWalls,wallGaps} from '../../apps/web/src/editor/cad/wallTools.ts';
import {alignBoards,boardDefaults,boardAnchor} from '../../apps/api/src/drawings/boardMount.ts';
import {siteSolids as wallSolids} from '../../apps/api/src/drawings/solar.ts';
test('compound wall clearance, snapped corner and flush or surface DBs follow the joined wall',()=>{
  const d=setup();
  const settings={height:300,thickness:20,outside:false};
  const a=drawFeature({x:1850,y:-100},{x:1850,y:1200},true,settings,1);
  const b=drawFeature({x:1300,y:1200},{x:1835,y:1200},true,settings,2);
  d.roof.regions=[a,b];
  near(wallGaps(d,a)[0].gap,240);
  const snapped=snapWall(b,[a],10);
  near(featureBox(snapped).x+featureBox(snapped).w,1840);
  const mount={...boardDefaults,wallId:a.id,edge:3,along:400};
  const board={id:'db',name:'Main DB',position:{x:0,y:0},mount};
  const solids=wallSolids(d.roof);
  const surface=boardAnchor(solids,mount);
  near(surface.top-solids[0].base,1.8);
  near(surface.x,1830);
  near(boardAnchor(solids,{...mount,flush:true}).x,1850);
  near(boardAnchor(solids,{...mount,edge:1}).x,1870);
  d.engineering=alignBoards(d.roof,{revision:1,boards:[board]});
  const joined=joinWalls(d,b,a);
  assert.equal(joined.roof.regions[0].points.length,6);
  for(const angle of [0,20,90]){
    const rad=angle*Math.PI/180;
    const rotate=r=>({...r,points:r.points.map(({x,y})=>({x:x*Math.cos(rad)-y*Math.sin(rad),y:x*Math.sin(rad)+y*Math.cos(rad)}))});
    const over=drawFeature({x:1300,y:1180},{x:1870,y:1180},true,settings,2);
    const walls=[rotate(a),rotate(over)];
    const result=joinWalls({...d,engineering:undefined,roof:{...d.roof,regions:walls}},...walls);
    assert.equal(result.roof.regions[0].points.length,6);
  }
  assert.equal(joined.roof.regions.length,1);
  const e=alignBoards(joined.roof,joined.engineering);
  near(e.boards[0].position.x,d.engineering.boards[0].position.x);
  near(e.boards[0].position.y,d.engineering.boards[0].position.y);
  assert.throws(()=>alignBoards(d.roof,{boards:[board,{...board,id:'other'}]}),/overlaps/);
});

test('transfer a wired module to another frame without changing its position or circuits',()=>{
  const d=setup(),p=d.panels[0];
  d.structures.push({...d.structures[0],id:'b',w:200,h:100});
  p.structureId='b';
  const next=transferPanel(d,p,'a');
  assert.deepEqual(next.panels[0],{...p,structureId:'a'});
  assert.equal(next.strings,d.strings);
  assert.equal(next.structures.length,1);
  assert.equal(p.structureId,'b');
  assert.throws(()=>transferPanel(d,p,'b'),/different frame/);
  d.structures[0].positionLocked=true;
  assert.throws(()=>transferPanel(d,p,'a'),/Unlock/);
});
