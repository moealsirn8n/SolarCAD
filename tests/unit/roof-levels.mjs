import {test,expect} from 'vitest';
import {buildScene,siteSolids,locateMount} from '../../apps/api/src/drawings/solar.ts';
import {placementIssue} from '../../apps/api/src/drawings/geometry.ts';
import {turn} from '../../apps/api/src/drawings/rotation.ts';
import {perimeter,wallDefaults,setFeatures} from '../../apps/web/src/editor/cad/features.ts';
import {panelShapes,editLevel,conflicts,moveToLevel,corners,selectedOutline,planOutlines} from '../../apps/web/src/editor/cad/levels.ts';
import {measureGaps,setGap} from '../../apps/web/src/editor/layout/spacing.ts';
import {frameDrag} from '../../apps/web/src/editor/layout/frameDrag.ts';
import {fillLevel,styleFrames} from '../../apps/web/src/editor/layout/levelLayout.ts';
import {findings} from '../../apps/web/src/editor/model.ts';
import {frame} from '../../apps/web/src/editor/layout/structures.ts';

const rect=(x,y,w,h)=>corners({x,y,w,h});
const blank=()=>({roof:{width:2440,height:2680,buildingHeightM:10.7,setback:0},panels:[],structures:[],strings:[],inverters:[]});
const villa=()=>editLevel(blank(),'upper',rect(365,740,1715,1035),400,'Top roof');
const options={landscape:true,gap:10,style:1,tilt:10,clearance:15,posts:true};

test('Al Mamzar villa · lift only the 37 selected modules and retain wiring',()=>{
  const d=blank();
  d.panels=[6,6,5,6,6,6,6,5,4,4].flatMap((n,j)=>Array.from({length:n},(_,i)=>({
    id:j+'-'+i,x:(j<3?190:j<7?540:850)+i*215,y:j<3?95+j*115:820+(j-3)*115,landscape:true
  })));
  const ids=d.panels.slice(17).map(p=>p.id);
  d.strings=[{id:'string',panels:ids,inverter:null,mppt:1}];
  const next=editLevel(d,'upper',selectedOutline(d,ids,20),400,'Top roof');
  expect(panelShapes(next).filter(s=>s.level==='upper').map(s=>s.p.id)).toEqual(ids);
  expect(panelShapes(next).filter(s=>s.level==='deck')).toHaveLength(17);
  expect(next.strings).toBe(d.strings);
  expect(conflicts(d,next).size).toBe(0);
  expect(buildScene(next).panels[17].center.z-buildScene(next).panels[0].center.z).toBeCloseTo(4);
});

test('turned villa · frame gaps, edits and drag follow the top roof axes',()=>{
  for(const angle of [0,30,73.8,180,270]){
    const d=villa(),s={...frame(d,{x:465,y:840,w:1000,h:600}),rotationDeg:angle};
    d.structures=[s];
    const f=d.roof.regions[0];
    f.points=f.points.map(p=>turn(p,{x:965,y:1140},angle));
    const gaps=measureGaps(d,s);
    expect(gaps).toHaveLength(4);
    for(const g of gaps)expect(g.target).toBe('upper');
    const left=gaps.find(g=>g.side==='Left');
    expect(left.distance).toBeCloseTo(100);
    const moved=setGap(d,s,left,125);
    expect(measureGaps(moved,moved.structures[0])[0].distance).toBeCloseTo(125);
    const drag=frameDrag(d,new Set([s.id]),{frame:s.id,gap:left});
    const by=turn({x:20,y:50},{x:0,y:0},angle);
    drag.align(by,0);
    expect(Math.hypot(by.x,by.y)).toBeCloseTo(20);
  }
});

test('roof step · crossing, enclosed island, touching and coplanar outlines',()=>{
  const d=villa(),p={id:'p',x:325,y:900,landscape:false};
  d.panels=[p];
  expect(findings(d).join(' ')).toMatch(/crosses a roof step/);
  expect(placementIssue(d.roof,{x:265,y:900,w:100,h:200})).toBeNull();
  expect(placementIssue(d.roof,{x:365,y:900,w:100,h:200})).toBeNull();
  d.roof.regions[0].points=rect(350,940,10,10);
  expect(placementIssue(d.roof,{...p,w:100,h:200})).toBe('step');
  d.roof.regions[0].height=0;
  expect(placementIssue(d.roof,{...p,w:100,h:200})).toBeNull();
});

test('a level through an aisle cannot split a single frame between roofs',()=>{
  const d=blank(),s=frame(d,{x:150,y:900,w:500,h:100});
  d.structures=[s];
  d.panels=[150,450].map(x=>({id:String(x),structureId:s.id,x,y:900,landscape:true}));
  const next=editLevel(d,'raised',rect(400,800,600,500),300,'Raised');
  expect(conflicts(d,next).size).toBe(2);
  expect(findings(next)).toContain(s.name+' crosses a roof step. Keep the frame on one level.');
});

test('sloping upper parapet, shared lower edge and gate opening follow their own support',()=>{
  const d=villa();
  d.roof.regions[0].points=rect(0,0,800,550);
  d.roof.regions[0].tilt=12;
  const lower=perimeter(d,wallDefaults,[0,1,2,3]);
  expect(lower[0].points[0].x).toBeCloseTo(800);
  const walls=perimeter(d,{...wallDefaults,height:300,startGap:20,endGap:30,opening:{start:120,width:150,height:210}},[1],'upper');
  expect(walls).toHaveLength(3);
  const solids=siteSolids(setFeatures(d,[...lower,...walls]).roof);
  expect(solids[2].base).toBe(0);
  const lintel=solids.find(s=>s.id===walls[1].id);
  expect(lintel.bottom[0]).not.toBe(lintel.bottom[1]);
  expect(lintel.top[1].z-lintel.bottom[1]).toBeCloseTo(.9);
  expect(()=>perimeter(d,{...wallDefaults,startGap:800},[0],'upper')).toThrow(/gap/);
});

test('catalog inverter dimensions drive edge clearance, depth and height',()=>{
  const solids=siteSolids(blank().roof),m={wallId:'deck',edge:0,alongM:.32,heightM:1};
  expect(locateMount(solids,m)).toBeUndefined();
  const pos=locateMount(solids,m,{cabinet:{widthMm:600,heightMm:500,depthMm:250}});
  expect(pos.maxHeight).toBeCloseTo(10.2);
  expect(Math.abs(pos.center.y)).toBeCloseTo(.17);
});

test('fit a line, move whole frame, fill around an obstacle and reuse a structure preset',()=>{
  const d=villa(),row=fillLevel(d,'deck',[{x:150,y:200},{x:1000,y:200}],options);
  expect(row.panels).toHaveLength(4);
  expect(row.structures[0].postLayout.posts.length).toBeGreaterThan(2);
  const moved=moveToLevel(row,[row.panels[0].id],'upper',{x:0,y:0});
  expect(panelShapes(moved).every(p=>p.level==='upper')).toBe(true);
  const changed=styleFrames(moved,moved.structures,{...options,style:3,clearance:240});
  expect(changed.structures[0].kind).toBe('Carport');
  const taken=editLevel(d,'tank',rect(600,900,250,250),100,'Tank','Obstacle');
  const filled=fillLevel(taken,'upper',[],options);
  expect(filled.panels.length).toBeGreaterThan(10);
  expect(panelShapes(filled).every(p=>p.level==='upper')).toBe(true);
  expect(conflicts(taken,filled).size).toBe(0);
  expect(findings(filled).join(' ')).not.toMatch(/Tank|crosses a roof step/);
  d.roofPlan={layers:[{name:'Staircase',paths:[{closed:true,points:rect(50,50,200,200)}]}]};
  expect(planOutlines(d)[0].kind).toBe('Obstacle');
});
