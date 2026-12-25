import {test,expect} from 'vitest';
import {OrthographicCamera,Vector3} from 'three';
import {buildScene,locateMount,roofAt,siteSolids} from '../../apps/api/src/drawings/solar.ts';
import {placementIssue} from '../../apps/api/src/drawings/geometry.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {candidates,newTray,setTray} from '../../apps/web/src/editor/electrical/trays.ts';
import {followWalls} from '../../apps/web/src/editor/studies/wallRoutes.ts';
import {cableSchedule} from '../../apps/web/src/editor/studies/cableSchedule.ts';
import {defaults} from '../../apps/web/src/editor/studies/cableFit.ts';
import {earthRuns,routeLength,siteRuns,socketPosition,socketPitch} from '../../apps/web/src/editor/studies/siteWiring.ts';
import {mountGeometry} from '../../apps/web/src/editor/studies/mountGeometry.ts';
import {sectionPath,pickCable,projectPoint} from '../../apps/web/src/editor/studies/cableDrag.ts';

test('DC cable ends and collars fit under narrow and legacy inverter cases',()=>{
  for(const size of [{width:31.7,depth:27.3},{width:86,depth:38}]){
    for(const count of [1,4,12]){
      const radius=1.18*Math.min(.018,socketPitch(count,size)*.19,size.depth*.0013);
      let last=-Infinity;
      for(let i=0;i<count;i++)for(const pole of ['negative','positive']){
        const {x,y,z}=socketPosition(count,i,pole,size);
        expect(Math.abs(x)+radius).toBeLessThan(size.width/200);
        expect(Math.abs(y)+radius).toBeLessThan(size.depth/200);
        expect(x-last).toBeGreaterThan(2*radius);
        expect(z).toBeCloseTo(.38-.065);
        last=x;
      }
    }
  }
});

function site(){
  const d=initialDrawing();
  const face=(name,x,w)=>({id:uid(),name,kind:'Roof face',height:300,margin:0,tilt:0,azimuth:180,
    points:[{x,y:0},{x:x+w,y:0},{x:x+w,y:800},{x,y:800}]});
  d.roof.buildingHeightM=6;
  d.roof.regions=[face('Upper',0,485),{...face('Garage',1200,800),detached:true}];
  return d;
}
const save=drawing=>validateSave({version:0,drawing}).drawing;
function drops(path){
  const vertical=[];
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(Math.abs(a.z-b.z)<.000001)continue;
    expect(Math.hypot(b.x-a.x,b.y-a.y)).toBeLessThan(.000001);
    vertical.push(+(b.z-a.z).toFixed(7));
  }
  return vertical;
}
test('a detached footprint can hold panels, with real ground and a supported inverter between buildings',()=>{
  const d=site(),panel={x:1300,y:50,w:100,h:200};
  expect(placementIssue(d.roof,panel)).toBeNull();
  expect(placementIssue(d.roof,{...panel,x:1100})).toBe('boundary');
  d.panels[0].x=1300;
  const sc=buildScene(save(d));
  expect(sc.panels[0].feet[0].z).toBe(-3);
  const post=mountGeometry(sc.panels[0],'Roof',sc.solids[2]).find(v=>v.kind==='post');
  expect(post.a.z).toBe(-3);
  expect(post.b.z).toBeGreaterThan(post.a.z);
  expect(sc.inverters[0].center.z).toBe(-6);
  expect(roofAt(sc.solids,new Vector3(11,-2,0)).z).toBe(-6);
  d.roof.regions[1].points[0].x=960;
  expect(()=>save(d)).toThrow();
});
test('cable drops at each facade and follows the ground across a gap in either direction',()=>{
  const solids=siteSolids(site().roof);
  const a=new Vector3(1,-3,3.055),b=new Vector3(15,-3,-2.945);
  const path=followWalls(solids,a,b);
  expect(drops(path)).toEqual([-3,-6,3]);
  expect(drops(followWalls(solids,b,a))).toEqual([-3,6,3]);
  expect(path.slice(1).reduce((sum,p,i)=>sum+p.distanceTo(path[i]),0)).toBeCloseTo(26);
  expect(drops(followWalls(solids,new Vector3(11,-3,-5.945),new Vector3(22,-3,-5.945)))).toEqual([3,-3]);
});
test('five-stop earth order and bottom entry are measured in the schedule on every wall',()=>{
  const d=site();
  d.structures=Array.from({length:5},(_,i)=>({id:uid(),name:'Structure '+(i+1),x:50+i*160,y:100,w:110,h:200,
    kind:'Roof mount',tilt:0,azimuth:180,columns:1,gapX:0,gapY:0,edge:0,landscape:false,panelsLocked:false}));
  const order=[4,1,5,2,3];
  d.cableFit={...defaults,inverter:d.inverters[0].id,order:order.map(i=>d.structures[i-1].id)};
  for(const edge of [0,1,2,3]){
    const wallMount={wallId:d.roof.regions[1].id,edge,alongM:4,heightM:1.4};
    const {x,y}=locateMount(siteSolids(d.roof),wallMount);
    Object.assign(d.inverters[0],{x,y,wallMount});
    const scene=buildScene(d),runs=earthRuns(d,scene);
    const drop=runs.at(-1).drop;
    const incoming=siteRuns(d,scene).filter(r=>!r.link);
    expect(incoming).toHaveLength(4);
    for(const r of incoming){
      expect(r.drop.bottom.distanceTo(drop.bottom)).toBeLessThan(1e-6);
      expect(r.drop.lane.distanceTo(r.points.at(-3))).toBeGreaterThan(.05);
      const turn=r.points.at(-3);
      expect(turn.clone().sub(drop.bottom).dot(drop.normal)).toBeCloseTo(0);
    }
    const rows=cableSchedule(d).earth;
    expect(rows.map(r=>r.from)).toEqual(order.map(i=>'Structure '+i));
    for(const [i,row] of rows.entries())expect(row.actual).toBeCloseTo(routeLength(runs[i].points),6);
    const pts=runs.at(-1).points;
    expect(pts.at(-1).z-pts.at(-2).z).toBeGreaterThan(.199);
    expect(pts.at(-1).x).toBeCloseTo(pts.at(-2).x);
    expect(pts.at(-1).y).toBeCloseTo(pts.at(-2).y);
  }
});

test('roof bundle preserves upstream corners and shares one round descent with earth',()=>{
  const d=site();
  const wallMount={wallId:'deck',edge:1,alongM:4,heightM:1.4};
  const {x,y}=locateMount(siteSolids(d.roof),wallMount);
  Object.assign(d.inverters[0],{x,y,wallMount});
  const id=uid();
  d.structures=[{id,name:'A',kind:'Roof mount',x:0,y:0,w:950,h:750,tilt:0,azimuth:180,columns:8,gapX:10,gapY:10,edge:0,landscape:false,panelsLocked:false}];
  for(const p of d.panels)p.structureId=id;
  for(const s of d.strings)for(const key of ['positive','negative'])s[key]=[{x:120,y:280},{x:120,y:600},{x:930,y:600}];
  const t={...newTray(d,[{x:500,y:600},{x:800,y:600}],0),sleeveRadiusMm:25,widthMm:240,sleeveBends:[{x:840,y:550},{x:940,y:550}],sleeveWall:[{offsetCm:25,fraction:.35},{offsetCm:25,fraction:.65}]};
  const next=setTray(d,t,candidates(d),undefined,true);
  next.cableFit={...defaults,inverter:d.inverters[0].id,routes:[{feed:'earth/'+id+'/'+d.inverters[0].id,trayId:t.id}]};
  const saved=save(next),m=buildScene(saved);
  const runs=[...siteRuns(saved,m).filter(r=>!r.link),...earthRuns(saved,m)];
  expect(runs).toHaveLength(5);
  for(const r of runs){
    if(!r.feed)expect(r.path.slice(1,3)).toEqual([{x:120,y:280},{x:120,y:600}]);
    expect(r.conduit?.radius).toBe(.025);
    expect(r.conduit.roof.slice(1,-1)).toEqual(t.sleeveBends);
    expect(r.conduit.wall).toHaveLength(4);
    for(const q of r.conduit.wall){
      expect(r.points.some(p=>p.distanceTo(q)<1e-7)).toBe(true);
      expect(runs[0].points.some(p=>p.distanceTo(q)<1e-7)).toBe(true);
    }
    expect(r.conduit.start.toArray()).toEqual([8,-6,.055]);
    expect(r.conduit.stop.distanceTo(runs[0].conduit.stop)).toBeLessThan(1e-8);
    expect(r.points.indexOf(r.conduit.stop)).toBeGreaterThan(r.points.indexOf(r.conduit.start));
    expect(r.points.at(-1).z-r.points.at(-2).z).toBeCloseTo(.25,1);
  }
});

test('wall mounting uses exposed base, stays fixed above grade and rejects invalid mounts',()=>{
  const d=site(),wallId=d.roof.regions[1].id;
  const wallMount={wallId,edge:1,alongM:4,heightM:1.4};
  const {x,y}=locateMount(siteSolids(d.roof),wallMount);
  Object.assign(d.inverters[0],{x,y,wallMount});
  for(const h of [6,12]){
    d.roof.buildingHeightM=h;
    const sc=buildScene(save(d)),inv=sc.inverters[0];
    expect(inv.center.z+.38+h).toBeCloseTo(1.4);
    expect(inv.center.x).toBeCloseTo(20.235);
    const leads=siteRuns(d,sc).filter(run=>!run.link);
    expect(leads).toHaveLength(4);
    for(const lead of leads){
      expect(lead.tray).toBe(true);
      expect(drops(lead.points).length).toBeGreaterThan(2);
      expect(lead.points.at(-1).z+h).toBeCloseTo(1.335);
      const gland=lead.points.at(-1),under=lead.points.at(-2);
      expect(under.x).toBeCloseTo(gland.x);
      expect(under.y).toBeCloseTo(gland.y);
      expect(gland.z-under.z).toBeGreaterThanOrEqual(.199);
      expect(gland.z-under.z).toBeLessThanOrEqual(.301);
    }
  }
  wallMount.heightM=2.8;
  expect(()=>save(d)).toThrow();
  wallMount.heightM=1;
  d.roof.regions.pop();
  expect(()=>save(d)).toThrow();
});
test('cross-level jumpers use editable stepped legs and same-roof jumpers are unchanged',()=>{
  const d=site(),m=buildScene(d),links=siteRuns(d,m).filter(r=>r.link);
  expect(links.some(r=>!r.tray)).toBe(true);
  const jumper=links.find(r=>r.tray);
  expect(drops(jumper.points).some(z=>Math.abs(z)===3)).toBe(true);
  expect(jumper.legs.some((_,i)=>sectionPath(jumper,i).length>=4)).toBe(true);
});

test('the side view picks a vertical cable drop and ignores the former diagonal shortcut',()=>{
  const d=site(),solids=siteSolids(d.roof);
  const a=new Vector3(1,-3,3.055),b=new Vector3(9,-3,.055);
  const path=[{x:100,y:300},{x:900,y:300}];
  const run={id:'test',pole:'positive',path,sections:[a,b],link:{from:'a',to:'b'},legs:[followWalls(solids,a,b)]};
  const view=new OrthographicCamera(-5,5,3,-3,.1,40);
  view.up.set(0,0,1);
  view.position.set(5,-12,1.5);view.lookAt(5,-3,1.5);view.updateMatrixWorld();
  const bounds={width:1000,height:600,left:0,top:0};
  const at=point=>{
    const p=projectPoint(point,view,bounds);
    return pickCable([run],view,bounds,{clientX:p.x,clientY:p.y});
  };
  const drop=run.legs[0][1].clone().lerp(run.legs[0][2],.3);
  const hit=at(drop);
  expect(hit.point.distanceTo(drop)).toBeLessThan(.00001);
  expect(hit.t).toBeCloseTo((drop.x-1)/8);
  expect(at(a.clone().lerp(b,.25))).toBeUndefined();
});

test('a wall on the upper roof uses local height and a wall outside the building uses ground',()=>{
  const d=site();
  const wall={...d.roof.regions[0],id:uid(),kind:'Parapet',height:270};
  const mount={wallId:wall.id,edge:2,heightM:1.6,alongM:2};
  d.roof.regions.push(wall);
  for(const [y,z] of [[200,3],[930,-6]]){
    wall.points=[{x:50,y},{x:450,y},{x:450,y:y+15},{x:50,y:y+15}];
    const at=locateMount(siteSolids(d.roof),mount);
    expect(at.base).toBe(z);
    expect(at.center.z+.38).toBeCloseTo(z+1.6);
    expect(at.maxHeight).toBeCloseTo(1.88);
  }
});
