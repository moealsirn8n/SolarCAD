import {test,expect} from 'vitest';
import {initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {buildScene} from '../../apps/api/src/drawings/solar.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {discoverPassages,siteRuns,routeLength} from '../../apps/web/src/editor/studies/siteWiring.ts';
import {pin,withPassage,frame,shareOpening,bounded,sameOpening} from '../../apps/web/src/editor/studies/passages.ts';
import {candidates,newTray,setTray,moveTray} from '../../apps/web/src/editor/electrical/trays.ts';

import {sizeOpening,defaults} from '../../apps/web/src/editor/studies/cableFit.ts';
import {sheets} from '../../apps/web/src/editor/studies/cableExport.ts';
import {feedId} from '../../apps/api/src/drawings/topology.ts';
import {requiredLength,cableSchedule,cableReport} from '../../apps/web/src/editor/studies/cableSchedule.ts';
import {setEarthPoint} from '../../apps/web/src/editor/studies/earthPoints.ts';
import {earthRuns} from '../../apps/web/src/editor/studies/siteWiring.ts';

test('tray counts both poles, earth once, bore and radial allowances warn independently',()=>{
  const d=site(),stringId=d.strings[0].id;
  d.cableTrays=[{id:'pair',members:[{stringId,pole:'positive'},{stringId,pole:'negative'}]}];
  const ids=['tray/pair','feed/earth/a/b'];
  const fit=sizeOpening(d,ids,12,20);
  expect(fit).toMatchObject({n:3,earth:1,outer:21,opening:27});
  expect(fit.warning).toMatch(/Sleeve too small/);
  expect(sizeOpening(d,ids,21,22).warning).toMatch(/Hole too small/);
  expect(sizeOpening(d,ids,21,27).warning).toBe('');
  d.cableFit={...defaults,area:4};
  expect(sizeOpening(d,ids,21,27).outer).toBeLessThan(fit.outer);
});

test('earth links each structure once then terminates at chosen inverter and persists',()=>{
  const d=site();
  d.structures=[90,590].map((x,i)=>({id:uid(),name:'Frame '+i,x,y:150,w:100,h:150,kind:'Roof mount',tilt:0,azimuth:180,columns:1,gapX:0,gapY:0,edge:0,landscape:false,panelsLocked:false}));
  d.cableFit={...defaults,inverter:d.inverters[0].id};
  const copy=save(d),runs=earthRuns(copy,buildScene(copy));
  expect(runs).toHaveLength(2);
  expect(runs[0].points.at(-1)).toEqual(runs[1].points[0]);
  expect(choices(copy).some(c=>c.auto.owner.startsWith('feed/earth/'))).toBe(true);
});
test('earth point stays with a moved empty frame and remains the same joint in both sections',()=>{
  const d=site();
  d.structures=[90,590].map((x,i)=>({id:uid(),name:'Frame '+i,x,y:150,w:100,h:150,kind:'Roof mount',tilt:0,azimuth:180,columns:1,gapX:0,gapY:0,edge:0,landscape:false,panelsLocked:false}));
  d.cableFit={...defaults,inverter:d.inverters[0].id};
  const frame=d.structures[1],next=save(setEarthPoint(d,frame,{x:640,y:999}));
  expect(next.cableFit.anchors[0]).toMatchObject({u:.5,v:1});
  next.structures[1].x+=50;
  const runs=earthRuns(next,buildScene(next));
  expect(runs[0].points.at(-1)).toEqual(runs[1].points[0]);
  expect(runs[1].points[0].x).toBeCloseTo(6.9);
  expect(routeLength(runs[0].points)).toBeGreaterThan(runs[0].points[0].distanceTo(runs[1].points[0]));
  next.cableFit.anchors.push(next.cableFit.anchors[0]);
  expect(()=>save(next)).toThrow();
});
test('installation slack does not alter actual DC runs or the drawing geometry',()=>{
  const d=site();
  expect(requiredLength(12)).toEqual(12);
  expect(requiredLength(12,12.5)).toEqual(13.5);
  const next=save({...d,installationSlack:{dc:12.5,earth:5}});
  expect(cableSchedule(next)).toEqual(cableSchedule(d));
  expect(cableSchedule(next).leads).toHaveLength(4);
  expect(()=>save({...d,installationSlack:{dc:-1,earth:10}})).toThrow();
});
test('export uses panel numbers, polarity, route sizes, jacket groups and numeric allowances',()=>{
  const d=site(),s=d.strings[0];
  d.engineering={conductors:[{id:'wire',area:4}],routes:[{feed:feedId(s),override:'wire'}],combiners:[],trackers:[]};
  const rows=cableSchedule(d);
  const report=cableReport(rows,{dc:10,earth:0});
  const first=report.list.find(v=>v.name===s.name+' −');
  expect(first).toMatchObject({from:'P01 −',area:4,color:'Black'});
  expect(first.to).toContain('INV-1 / MPPT 1');
  expect(report.groups.some(g=>g.color==='Red'&&g.area===6)).toBe(true);
  expect(report.total.required).toBeCloseTo(report.total.actual*1.1,8);
  expect(sheets(report)[1].rows[0].slice(5).every(v=>typeof v==='number')).toBe(true);
});
test('per-cable choices take priority over export defaults and update sleeve sizing',()=>{
  const d=site(),key=d.strings[0].id+'/positive';
  const before=sizeOpening(d,[key],20,30);
  d.cableSpecs=[{key,color:'Blue',area:10,od:9}];
  const next=save(d);
  const report=cableReport(cableSchedule(next),{dc:0,earth:0});
  expect(report.list.find(r=>r.key===key)).toMatchObject({area:10,color:'Blue'});
  expect(sizeOpening(next,[key],20,30).outer).toBeGreaterThan(before.outer);
  expect(()=>save({...d,cableSpecs:[...d.cableSpecs,...d.cableSpecs]})).toThrow();
  expect(()=>save({...d,cableSpecs:[{key:'invalid',area:4}]})).toThrow();
});
const save=drawing=>validateSave({version:0,drawing}).drawing;
function site(){
  const d=initialDrawing();
  d.roof.buildingHeightM=6;
  d.roof.regions=[{id:uid(),name:'Upper',kind:'Roof face',height:300,tilt:0,azimuth:180,margin:0,
    points:[{x:0,y:0},{x:485,y:0},{x:485,y:800},{x:0,y:800}]}];
  return d;
}
const choices=d=>discoverPassages(d,buildScene(d));
const edit=c=>({...c.value,entry:{...c.value.entry,alongM:3.2,heightM:2.2},exit:{...c.value.exit,alongM:4.5,heightM:1.1}});
test('entry and exit are independent, update 3D lengths and restore automatic routing exactly',()=>{
  const d=site(),list=choices(d);
  const c=list.find(v=>v.wall.name==='Upper'&&v.run.link);
  expect(c).toBeDefined();
  expect(list.some(v=>v.wall.id==='deck')).toBe(true);
  const v=edit(c),next=save(withPassage(d,c,v)),after=choices(next).find(x=>x.key===c.key);
  expect(after.saved).toBe(true);
  expect(next.strings).toEqual(d.strings);
  for(const o of [v.entry,v.exit])expect(after.run.points.some(p=>p.distanceTo(pin(c,o))<1e-6)).toBe(true);
  expect(routeLength(after.run.points)).toBeGreaterThan(routeLength(c.run.points));
  expect(after.run.points[0]).toEqual(c.run.points[0]);
  expect(after.run.points.at(-1)).toEqual(c.run.points.at(-1));
  const reset=withPassage(next,after);
  expect(reset.wallPassages).toBeUndefined();
  expect(choices(reset).find(t=>t.key===c.key).run.points).toEqual(c.run.points);
});
test('drawn walls have distinct near and far openings and reject out-of-wall edits',()=>{
  const d=site();
  const wall={id:uid(),name:'Wall',kind:'Parapet',height:270,tilt:0,azimuth:180,margin:0,
    points:[{x:950,y:0},{x:970,y:0},{x:970,y:800},{x:950,y:800}]};
  d.roof.regions.push(wall);
  const c=choices(d).find(v=>v.wall.id===wall.id);
  expect(c).toBeDefined();
  const v=edit(c);
  expect(v.entry.edge).not.toEqual(v.exit.edge);
  expect(frame(c,v.entry).maxHeight).toBe(2.7);
  const next=save(withPassage(d,c,v));
  const run=choices(next).find(p=>p.key===c.key).run;
  for(const o of [v.entry,v.exit])expect(run.points.some(p=>p.distanceTo(pin(c,o))<1e-6)).toBe(true);
  for(const change of [{heightM:-1},{heightM:3},{alongM:9},{edge:4}])
    expect(()=>save(withPassage(d,c,{...v,entry:{...v.entry,...change}}))).toThrow();
  expect(()=>save({...next,wallPassages:[v,v]})).toThrow();
  expect(()=>save(withPassage(d,c,{...v,owner:'other'}))).toThrow();
});
test('sleeves preserve opposite traversal, limit dragging at edges and reject inconsistent groups',()=>{
  const d=site(),list=choices(d);
  const a=list.find(v=>v.wall.name==='Upper'&&v.run.link);
  const b=list.find(v=>sameOpening(a,v)&&v.key!==a.key&&v.end.z>v.start.z);
  expect(b).toBeDefined();
  const v={...edit(a),sleeve:{id:uid(),holeMm:160,sleeveMm:125,reverse:false}};
  const next=save(shareOpening(d,a,[a,b],v));
  const [first,last]=next.wallPassages;
  expect(first.entry).toEqual(last.exit);
  expect(first.exit).toEqual(last.entry);
  const c=choices(next).find(t=>t.key===b.key);
  const moved=bounded(c,c.value.entry,-3,100);
  expect(moved).toMatchObject({alongM:.08,heightM:2.92});
  const after=save(withPassage(next,c,{...c.value,entry:moved}));
  expect(after.wallPassages[0].exit).toEqual(moved);
  expect(after.wallPassages[1].entry).toEqual(moved);
  expect(after.strings).toEqual(d.strings);
  expect(withPassage(next,c).wallPassages).toBeUndefined();
  for(const bad of [{...last,entry:moved},{...last,sleeve:{...last.sleeve,sleeveMm:200}},
    {...last,sleeve:{...last.sleeve,holeMm:0}},{...last,entry:{...last.entry,heightM:.01}}])
    expect(()=>save({...d,wallPassages:[first,bad]})).toThrow();
});

test('a shared wall opening reroutes both leads together and keeps the tray lanes and terminal IDs',()=>{
  const d=site(),id=uid();
  d.structures=[{id,name:'Rack',kind:'Roof mount',x:20,y:20,w:950,h:750,tilt:0,azimuth:180,columns:8,edge:0,gapX:10,gapY:10,landscape:false,panelsLocked:true}];
  d.panels=d.panels.map(p=>({...p,structureId:id}));
  const pair=candidates(d).filter(v=>v.pole==='positive');
  const tray=newTray(d,[{x:200,y:450},{x:800,y:450}],0);
  const before=setTray(d,tray,pair);
  const inverter=d.inverters[0].id;
  const joined=save({...before,cableFit:{...defaults,inverter,routes:[{feed:'earth/'+id+'/'+inverter,trayId:tray.id}]}});
  expect(sizeOpening(joined,['tray/'+tray.id],21,27)).toMatchObject({n:3,earth:1});
  const list=choices(joined);
  expect(new Set(list.map(c=>c.key)).size).toBe(list.length);
  const moved=save(moveTray(joined,joined.cableTrays[0],{x:0,y:25}));
  const path=doc=>earthRuns(doc,buildScene(doc))[0].shared.center[0];
  expect(path(moved).y-path(joined).y).toBeCloseTo(-.25);
  expect(()=>save({...joined,cableTrays:[{...joined.cableTrays[0],widthMm:80}]})).toThrow();
  const c=choices(before).find(v=>v.auto.owner==='tray/'+tray.id);
  expect(c).toBeDefined();
  const next=save(withPassage(before,c,edit(c)));
  const runs=siteRuns(next,buildScene(next)).filter(r=>r.shared);
  expect(runs).toHaveLength(2);
  expect(next.cableTrays).toEqual(before.cableTrays);
  expect(next.strings).toEqual(before.strings);
  for(const r of runs){
    expect(r.shared.legs.flat().some(p=>Math.abs(p.z-2.2)<1e-6)).toBe(true);
    expect(r.points.some(p=>Math.abs(p.z-2.2)<1e-6)).toBe(true);
  }
});
