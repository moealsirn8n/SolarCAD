import {test,expect} from 'vitest';
import {googlePin,planBearing,surveyDirection,imageDirection} from '../../apps/web/src/projects/orientation.ts';
import {rotateSite,wallBearing} from '../../apps/web/src/editor/siteRotation.ts';
import {frame} from '../../apps/web/src/editor/layout/structures.ts';
import {initialDrawing} from '../../apps/web/src/editor/model.ts';
import {buildScene} from '../../apps/api/src/drawings/solar.ts';
import {mainOutline} from '../../apps/api/src/drawings/geometry.ts';
import {turn} from '../../apps/api/src/drawings/rotation.ts';
import {buildings,pivot,moveBuilding,turnBuilding} from '../../apps/web/src/editor/buildingTurn.ts';
import {imageCorners,planAlignment,transformPlan} from '../../apps/web/src/editor/cad/planTransform.ts';
import {sheetAngle} from '../../apps/web/src/editor/cad/planView.ts';
import {planWall,initialWall,villaGaps,adjustVillaGap} from '../../apps/web/src/editor/cad/villaWalls.ts';
import {joinWalls} from '../../apps/web/src/editor/cad/wallTools.ts';
import {wallLevels,nearestRoofEdge,followRoofWalls,fittedEdge} from '../../apps/web/src/editor/cad/roofWalls.ts';
import {sizeRoof,dragRoof} from '../../apps/web/src/editor/cad/roofGeometry.ts';
import {perimeter,setFeatures,wallDefaults} from '../../apps/web/src/editor/cad/features.ts';
import {boardDefaults,boardAnchor} from '../../apps/api/src/drawings/boardMount.ts';
import {siteSolids,wallEdges} from '../../apps/api/src/drawings/solar.ts';
import {straightDelta} from '../../apps/web/src/editor/cad/straightDrag.ts';
import {endGaps,fromGap,oppositeFace,validGap} from '../../apps/web/src/editor/installation/endGaps.ts';

test('DB gaps follow the viewer looking at either side of a rotated corner wall',()=>{
  const d=villa();
  const wall=planWall(d,'joined',{...initialWall,joined:true});
  d.roof.regions=[wall];
  const base=siteSolids(d.roof).find(s=>s.id===wall.id);
  for(const reverse of [false,true]){
    const top=base.top.map(p=>({...p,...turn(p,{x:0,y:0},76)}));
    const all=wallEdges({...base,top:reverse?top.reverse():top});
    const faces=all.filter(e=>e.length>4);
    expect(faces.length).toBeGreaterThanOrEqual(2);
    for(const f of faces){
      for(const side of ['left','right']){
        const entry={side,value:'3',unit:'m'};
        const cm=fromGap(f,60,entry);
        const gap=endGaps(f,60,cm);
        const back=oppositeFace(all,f,60,cm);
        expect(back.thickness).toBeCloseTo(initialWall.thickness);
        const again=oppositeFace(all,all[back.edge],60,back.along);
        expect(again.edge).toEqual(f.edge);
        expect(again.along).toBeCloseTo(cm);
        expect(gap[side]).toBeCloseTo(300);
        expect(gap.left+gap.right+60).toBeCloseTo(f.length*100);
        expect(cm).toBeCloseTo(fromGap(f,60,{side,unit:'cm',value:'300'}));
        expect(validGap(f,60,entry)).toBe(true);
        expect(validGap(f,60,{...entry,value:'-1'})).toBe(false);
        expect(validGap(f,60,{...entry,value:String(f.length)})).toBe(false);
      }
    }
  }
  // From inside the villa plot a face can run right to left.
  const face={a:{x:46.075,y:0},b:{x:0,y:0},length:46.075,normal:{x:0,y:-1}};
  expect(fromGap(face,60,{side:'left',value:'3',unit:'m'})).toBeCloseTo(4277.5);
  expect(fromGap(face,60,{side:'right',value:'3',unit:'m'})).toBeCloseTo(330);
});

test('Ctrl takes the first clear direction, releases and works on a straightened drawing',()=>{
  const lock={};
  expect(straightDelta(lock,{x:11,y:2},true)).toEqual({x:11,y:0});
  expect(straightDelta(lock,{x:1,y:45},true)).toEqual({x:1,y:0});
  expect(straightDelta(lock,{x:1,y:45},false)).toEqual({x:1,y:45});
  expect(straightDelta(lock,{x:1,y:-5},true)).toEqual({x:0,y:-5});
  const zero={x:0,y:0};
  const moved=straightDelta({},turn({x:72.2,y:16},zero,73.8),true,Math.round,-73.8);
  const shown=turn(moved,zero,-73.8);
  expect(shown.x).toBeCloseTo(72);
  expect(shown.y).toBeCloseTo(0);
});

test('corner plot pin, frontage and plan north use different directions',()=>{
  expect(googlePin('https://www.google.com/maps/place/25%C2%B018/@25.3036421,55.3399256,132m/data=!3d25.303695!4d55.339864')).toEqual({lat:25.303695,lon:55.339864});
  expect(googlePin('https://google.com.invalid/maps/@1,2')).toBeUndefined();
  const direction=imageDirection({x:323,y:781},{x:684,y:992});
  expect(planBearing('satellite',direction,'bottom',0)).toBe(30.3);
  expect(planBearing('boundary',direction,'left',0)).toBe(300.3);
  expect(planBearing('plan',-30,'right',0)).toBe(30);
  expect(planBearing('survey',120,'bottom',180)).toBe(210);
  expect(planBearing('manual',359.95,'bottom',.1)).toBe(.1);
  expect(surveyDirection({lat:25,lon:55},{lat:25,lon:55})).toBeUndefined();
  expect(surveyDirection({lat:25,lon:55},{lat:25,lon:55.0001})).toBeCloseTo(90,3);
  expect(surveyDirection({lat:25,lon:55},{lat:25.0001,lon:55})).toBeCloseTo(0);
});
test('drawing starts north-aware and later structures inherit the chosen turn',()=>{
  const d=rotateSite(initialDrawing(),30);
  expect(d.roof.north).toBe(330);
  expect(buildScene(d).north).toBe(330);
  expect(frame(d,{x:0,y:0,w:550,h:450}).azimuth).toBe(210);
  expect(rotateSite(d,30)).toBe(d);
  const outline=mainOutline(d.roof);
  expect(wallBearing(outline,2,d.roof.north)).toBe(210);
  expect(wallBearing([...outline].reverse(),0,d.roof.north)).toBe(210);
});

function villa(){
  const roof={width:1200,height:800,setback:0};
  const roofPlan={png:'image',width:2000,height:2800,imageOffset:{x:-100,y:-305},locked:true,
    layers:[{name:'Outline',paths:[{closed:true,points:mainOutline(roof)}]},
      {name:'Plot',hidden:true,locked:true,paths:[{closed:false,text:'Gate',points:[{x:1500,y:1700}]}]}]};
  return {roof,roofPlan,panels:[],inverters:[],structures:[],strings:[]};
}
function samePoint(p,q){
  expect(p.x).toBeCloseTo(q.x,8);
  expect(p.y).toBeCloseTo(q.y,8);
}
test('the full raster and hidden CAD layers follow main roof turns and moves around its pivot',()=>{
  const d=villa(),[main]=buildings(d),delta=73.8;
  const rotated=turnBuilding(d,main,delta);
  expect(rotated.roofPlan.layers[0].paths[0].points).toEqual(rotated.roof.boundary);
  expect(rotated.roofPlan.cadRotationDeg).toBeCloseTo(delta);
  const moved=moveBuilding(rotated,buildings(rotated)[0],{x:-314,y:86});
  const shift=p=>({x:p.x-314,y:p.y+86});
  imageCorners(d.roofPlan).forEach((p,i)=>samePoint(imageCorners(moved.roofPlan)[i],shift(turn(p,pivot(main),delta))));
  const label=moved.roofPlan.layers[1];
  expect(label).toMatchObject({hidden:true,locked:true});
  samePoint(label.paths[0].points[0],shift(turn({x:1500,y:1700},pivot(main),delta)));
  const returned=turnBuilding(moved,buildings(moved)[0],-delta);
  imageCorners(d.roofPlan).forEach((p,i)=>samePoint(imageCorners(returned.roofPlan)[i],shift(p)));
  expect(rotateSite(moved,90).roofPlan).toBe(moved.roofPlan);
  expect(d).toEqual(villa());
});
test('recovery only offers a unique, exact match to a displaced source outline',()=>{
  const d=villa(),{roof}=turnBuilding(d,buildings(d)[0],-51.2);
  const repair=planAlignment(roof,d.roofPlan);
  const aligned=transformPlan(d.roofPlan,repair.move,repair.degrees);
  aligned.layers[0].paths[0].points.forEach((p,i)=>samePoint(p,roof.boundary[i]));
  expect(planAlignment(roof,aligned)).toBeUndefined();
  const path=d.roofPlan.layers[0].paths[0];
  path.points[1].x+=5;
  expect(planAlignment(roof,d.roofPlan)).toBeUndefined();
  path.points[1].x-=5;
  d.roofPlan.layers[0].paths.push({...path,points:path.points.map(p=>({...p,y:p.y+1500}))});
  expect(planAlignment(roof,d.roofPlan)).toBeUndefined();
});
test('a detached building keeps the main plan fixed and raster-only imports default to the origin',()=>{
  const d=villa();
  d.roof.regions=[{id:'shed',kind:'Roof face',detached:true,points:mainOutline({width:300,height:200}).map(p=>({...p,x:p.x+2000}))}];
  const [deck,shed]=buildings(d);
  expect(turnBuilding(d,shed,90).roofPlan).toBe(d.roofPlan);
  delete d.roofPlan.layers;delete d.roofPlan.imageOffset;
  const rotated=turnBuilding(d,deck,90);
  samePoint(rotated.roofPlan.imageOffset,rotated.roof.boundary[0]);
  expect(planAlignment(rotated.roof,d.roofPlan)).toBeUndefined();
  expect(()=>moveBuilding(rotated,buildings(rotated)[0],{x:10000,y:0})).toThrow(/100 m/);
});

test('whole villa turn carries the plot, outside boards, panels, routes and text with the plan',()=>{
  const d=villa(),main=buildings(d)[0],angle=73.8,rotate=p=>turn(p,pivot(main),angle);
  const wall=planWall(d,'fence',{...initialWall,joined:true,nextGap:300});
  d.roof.regions=[wall];
  d.panels=[{id:'p',x:100,y:100,landscape:true}];
  d.inverters=[{id:'i',x:1250,y:600}];
  d.siteTexts=[{id:'t',x:1220,y:600}];
  d.cableFit={routes:[{feed:'ac/i/db',points:[{x:1410,y:400}]}]};
  const mount={...boardDefaults,edge:1,along:500,wallId:wall.id};
  d.engineering={revision:1,boards:[{id:'db',mount},{id:'free',position:{x:1260,y:250}}],combiners:[]};
  const turned=turnBuilding(d,main,angle);
  expect(sheetAngle(turned)).toBeCloseTo(angle);
  expect(turned.panels[0].rotationDeg).toBeCloseTo(angle);
  for(const key of ['inverters','siteTexts'])samePoint(turned[key][0],rotate(d[key][0]));
  samePoint(turned.cableFit.routes[0].points[0],rotate(d.cableFit.routes[0].points[0]));
  samePoint(turned.engineering.boards[1].position,rotate(d.engineering.boards[1].position));
  wall.points.forEach((p,i)=>samePoint(turned.roof.regions[0].points[i],rotate(p)));
  const anchor=x=>boardAnchor(siteSolids(x.roof),x.engineering.boards[0].mount);
  samePoint(anchor(turned),rotate(anchor(d)));
});

test('changing either clearance on a rotated joined wall keeps the return, thickness and mounts fixed',()=>{
  const d=villa(),wall=planWall(d,'fence',{...initialWall,joined:true,nextGap:300});
  d.roof.regions=[wall];
  d.engineering={revision:1,boards:[{id:'db',mount:{...boardDefaults,edge:1,along:500,wallId:wall.id}}],combiners:[]};
  const first=turnBuilding(d,buildings(d)[0],73.8);
  const gaps=x=>villaGaps(x,x.roof.regions[0]);
  const set=(x,i,n)=>adjustVillaGap(x,x.roof.regions[0],gaps(x)[i],n);
  const second=set(first,0,460);
  const anchor=x=>boardAnchor(siteSolids(x.roof),x.engineering.boards[0].mount);
  samePoint(anchor(first),anchor(second));
  expect(gaps(second).map(g=>Math.round(g.gap))).toEqual([460,300]);
  const third=set(second,1,80);
  expect(gaps(third).map(g=>Math.round(g.gap))).toEqual([460,80]);
  expect(gaps(third).map(g=>Math.round(g.thickness))).toEqual([20,20]);
  expect(third.roof.regions[0].points).toHaveLength(6);
  expect(()=>set(third,0,-30)).toThrow();
  const flush=set(third,1,0);
  expect(gaps(flush)[1].gap).toBe(0);
  expect(siteSolids(flush.roof)[1].base).toBeLessThan(0);
});

test('rotated villa entrance recess does not capture the clearance from a nearer facade',()=>{
  const d=villa();
  d.roof.boundary=[[0,0],[0,2680],[790,2680],[790,2150],[1630,2150],[1630,2680],[2440,2680],[2440,0]].map(([x,y])=>({x,y}));
  for(const angle of [0,73.8,35,110,275]){
    const v=turnBuilding(d,buildings(d)[0],angle);
    const wall=planWall(v,'w',{...initialWall,gap:300,nextGap:400,joined:true});
    expect(villaGaps(v,wall).map(g=>[g.face,Math.round(g.gap)])).toEqual([[0,300],[1,400]]);
  }
});

test('existing walls joined through polygon union gain separate villa clearances',()=>{
  const d=villa();
  const a=planWall(d,'a',{...initialWall,end:320});
  const b=planWall(d,'b',{...initialWall,edge:1,gap:300,start:220});
  d.roof.regions=[a,b];
  const joined=joinWalls(d,b,a),wall=joined.roof.regions[0];
  const sides=villaGaps(joined,wall);
  expect(sides.map(g=>g.gap)).toEqual([200,300]);
  const next=adjustVillaGap(joined,wall,sides[1],100);
  expect(villaGaps(next,next.roof.regions[0]).map(g=>g.gap)).toEqual([200,100]);
});

test('explicit join extends separate ground walls on adjacent villa faces to meet',()=>{
  const d=villa(),v=turnBuilding(d,buildings(d)[0],73.8);
  const a=planWall(v,'a',initialWall),b=planWall(v,'b',{...initialWall,edge:1,gap:325});
  v.roof.regions=[a,b];
  expect(()=>joinWalls(v,a,b)).toThrow();
  const joined=joinWalls(v,a,b,true);
  expect(joined.roof.regions).toHaveLength(1);
  expect(villaGaps(joined,joined.roof.regions[0]).map(g=>Math.round(g.gap))).toEqual([200,325]);
});

function steppedRoof(reverse=false){
  const d=villa();
  const points=[[150,200],[950,200],[950,460],[810,460],[810,660],[240,660],[240,460],[150,460]].map(([x,y])=>({x,y}));
  d.roof.regions=[{id:'upper',kind:'Roof face',name:'Upper',height:320,tilt:0,azimuth:180,margin:0,points:reverse?points.reverse():points}];
  return d;
}
test('full-length walls follow every turned roof edge, either winding, and stay on their own level',()=>{
  for(const reverse of [true,false]){
    const d=steppedRoof(reverse),v=turnBuilding(d,buildings(d)[0],73.8);
    const upper=v.roof.regions[0],indices=upper.points.map((_,i)=>i);
    const walls=perimeter(v,wallDefaults,indices,'upper');
    walls.forEach((w,i)=>{
      const j=(i+1)%walls.length;
      samePoint(w.points[0],upper.points[i]);
      samePoint(w.points[1],upper.points[j]);
      samePoint(w.points[2],walls[j].points[3]);
    });
    const next=setFeatures(v,[...walls,...perimeter(v,wallDefaults,[0,1,2,3])]);
    const solids=siteSolids(next.roof).slice(2);
    for(const [i,s] of solids.entries())expect(s.base).toBeCloseTo(i<8?3.2:0,9);
    const again=turnBuilding(next,buildings(next)[0],-23);
    const updated=perimeter(again,{...wallDefaults,height:115},indices,'upper');
    expect(updated.map(w=>w.id)).toEqual(walls.map(w=>w.id));
    expect(updated.every(w=>w.height===115)).toBe(true);
  }
});

test('a short wall snaps to both corners and a later return closes the joint at either thickness',()=>{
  const d=steppedRoof(),upper=d.roof.regions[0];
  const short={...upper,id:'wall',kind:'Parapet',name:'North',height:110,
    points:[{x:220,y:202},{x:720,y:202},{x:720,y:217},{x:220,y:217}]};
  d.roof.regions.push(short);
  const target=nearestRoofEdge(wallLevels(d.roof),short);
  expect(target.level.id).toBe('upper');
  expect(target.edge.i).toBe(0);
  expect(target.thickness).toBe(15);
  const fitted=perimeter(d,wallDefaults,[0],'upper',short);
  expect(fitted[0].points).toEqual([{x:150,y:200},{x:950,y:200},{x:950,y:215},{x:150,y:215}]);
  expect(fitted[0].id).toBe(short.id);
  const plan=setFeatures(d,fitted);
  const next=setFeatures(plan,perimeter(plan,{...wallDefaults,thickness:22},[1],'upper'));
  const [,a,b]=next.roof.regions;
  expect(a.points[2]).toEqual({x:928,y:215});
  expect(a.points[2]).toEqual(b.points[3]);
  expect(()=>perimeter(next,wallDefaults,[0],'upper',b)).toThrow(/already/);
  expect(()=>perimeter(next,{...wallDefaults,thickness:500},[0,1,2,3,4,5,6,7],'upper')).toThrow(/thick/);
  expect(()=>perimeter(next,wallDefaults,[0],'missing')).toThrow(/edge/);
});

test('main and upper roof dimension edits retain fitted wall thickness, joints and independent short walls',()=>{
  const d=steppedRoof(),top=d.roof.regions[0],short=planWall(d,'ground',initialWall);
  const plan=setFeatures(d,[...perimeter(d,wallDefaults,[0,1,2,3]),...perimeter(d,wallDefaults,[0,1],'upper'),short]);
  const resized=sizeRoof(plan.roof,'width',1575);
  const roof=dragRoof(resized,{edge:true,index:2},{x:0,y:115});
  const [,a,b,c,left,u,v,last]=roof.regions;
  expect(fittedEdge(roof,a).edge.length).toBe(1575);
  expect(fittedEdge(roof,b).edge.length).toBe(915);
  expect([a,b,c,left].map(w=>fittedEdge(roof,w).thickness)).toEqual([15,15,15,15]);
  expect(a.points[2]).toEqual(b.points[3]);
  expect(b.points[2]).toEqual(c.points[3]);
  expect(last).toBe(short);
  expect(u).toBe(plan.roof.regions[5]);
  const face={...top,points:top.points.map(p=>({...p,x:p.x+30}))};
  const updated=followRoofWalls(roof,{...roof,regions:[face,...roof.regions.slice(1)]},top.id);
  expect(updated.regions[5].points.slice(0,2)).toEqual(face.points.slice(0,2));
  expect(updated.regions[6].id).toBe(v.id);
  expect(updated.regions[1]).toBe(a);
  expect(()=>sizeRoof(roof,'width',20)).toThrow(/thick/);
});
