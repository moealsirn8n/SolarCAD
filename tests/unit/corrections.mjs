import {test,expect} from 'vitest';
import {layoutChecks} from '../../apps/web/src/editor/model.ts';
import {panelShapes,corners} from '../../apps/web/src/editor/cad/levels.ts';
import {turn} from '../../apps/api/src/drawings/rotation.ts';
import {canSuggest,corrections} from '../../apps/web/src/editor/validation/corrections.ts';
import {throughObstacle,mountChecks} from '../../apps/web/src/editor/validation/siteChecks.ts';
import {siteSolids} from '../../apps/api/src/drawings/solar.ts';
import {frame} from '../../apps/web/src/editor/layout/structures.ts';

const box=(x,y,w,h)=>corners({x,y,w,h});
const region=(kind,points)=>({kind,id:'area',name:'Top roof',points,height:400,tilt:0,azimuth:180,margin:0});
const panel=(id,x,y)=>({id,x,y,landscape:false});
const blank=()=>({panels:[],structures:[],strings:[],inverters:[],roof:{width:2440,height:2680,buildingHeightM:10.7,setback:10}});
const fixes=d=>layoutChecks(d).filter(canSuggest);
const options={range:300,extra:0};

test('step correction stays on the original surface even for a rotated upper roof',()=>{
  for(const angle of [0,30,74,135]){
    const d=blank(),pivot={x:1000,y:1200};
    d.roof.regions=[region('Roof face',box(365,740,1250,1035).map(p=>turn(p,pivot,angle)))];
    d.panels=[350,385].map((x,i)=>{
      const c=turn({x,y:880+i*300},pivot,angle);
      return {...panel('id'+i,c.x-50,c.y-100),rotationDeg:angle};
    });
    const before=panelShapes(d).map(s=>s.level);
    expect(before).toEqual(['deck','area']);
    const {next,moves,skipped}=corrections(d,fixes(d),options);
    expect(skipped).toEqual([]);
    expect(moves).toHaveLength(2);
    expect(moves[0].cm).toBeCloseTo(35,2);
    expect(fixes(next)).toEqual([]);
    expect(panelShapes(next).map(s=>s.level)).toEqual(before);
  }
});

test('batch preview respects groups, locks and existing wiring, leaving the input alone',()=>{
  const d=blank();
  d.panels=[{...panel('p',0,400),group:'g'},{...panel('q',150,400),group:'g'},{...panel('r',2380,100),locked:true}];
  d.strings=[{id:'s',name:'String',panels:['p','q'],inverter:null,mppt:1}];
  const {next,skipped,moves}=corrections(d,fixes(d),options);
  expect(moves).toHaveLength(2);
  expect(skipped).toHaveLength(1);
  expect(next.strings[0].panels).toEqual(['p','q']);
  expect(next.panels[0].x).toBeCloseTo(10,2);
  expect(next.panels[1].x-next.panels[0].x).toBe(150);
  expect(next.panels[2]).toBe(d.panels[2]);
  expect(d.panels[0].x).toBe(0);
  d.dimensions=[{lockedCm:150,anchors:[{target:'q'},{target:'p'}]}];
  expect(corrections(d,fixes(d),options).next).toBe(d);
});

test('an overlap can move the free panel only and will not create another overlap',()=>{
  const d=blank();
  d.panels=[panel('a',200,200),{...panel('b',290,200),locked:true},panel('c',95,200)];
  const [check]=fixes(d);
  expect(check.ids).toEqual(['b','a']);
  expect(corrections(d,[check],{range:9,extra:0}).next).toBe(d);
  const {next}=corrections(d,[check],options);
  expect(fixes(next)).toEqual([]);
  expect(next.panels[1]).toEqual(d.panels[1]);
  expect(next.panels[2]).toEqual(d.panels[2]);
});

test('an editable wall gap adds to the mandatory setback',()=>{
  const d=blank();
  d.roof.regions=[{...region('Parapet',box(200,50,20,800)),margin:20}];
  d.panels=[panel('a',230,300)];
  const [entry]=fixes(d);
  expect(entry.reference).toBe('area');
  const {next}=corrections(d,[entry],{range:120,extra:30});
  expect(next.panels[0].x).toBeCloseTo(270,2);
  expect(fixes(next)).toEqual([]);
});

test('height-aware cable checks catch a vertical drop and a narrow obstacle between bends',()=>{
  const d=blank();
  d.roof.regions=[region('Obstacle',box(200,200,10,170))];
  const s=siteSolids(d.roof)[1];
  const at=(x,z)=>({x,y:-3,z});
  expect(throughObstacle(at(1,.1),at(10,.1),s)).toBe(true);
  expect(throughObstacle(at(1,5),at(10,5),s)).toBe(false);
  expect(throughObstacle(at(2.05,-1),at(2.05,5),s)).toBe(true);
  expect(throughObstacle(at(1,-.5),at(10,-.5),s)).toBe(false);
});

test('overlapping wall cabinets identify the actual pair',()=>{
  const d=blank();
  const mount={wallId:'deck',edge:0,along:220,top:180,height:100,width:60,depth:20,flush:false};
  d.engineering={boards:['A','B'].map(name=>({id:name,name,mount}))};
  expect(mountChecks(d)[0].ids).toEqual(['A','B']);
});

test('overlapping grids can be corrected independently with frame spacing retained',()=>{
  const d=blank();
  for(const x of [300,850]){
    const f=frame(d,{x,y:200,w:220,h:250});
    d.structures.push(f);
    d.panels.push(...[0,90].map(n=>({...panel(x+'-'+n,x+n,225),structureId:f.id})));
  }
  const issues=fixes(d);
  expect(issues).toHaveLength(2);
  const one=corrections(d,[issues[0]],options);
  expect(one.skipped).toEqual([]);
  expect(one.next.panels[1].x-one.next.panels[0].x).toBe(110);
  expect(fixes(one.next)).toHaveLength(1);
  expect(one.next.panels[2]).toBe(d.panels[2]);
  const all=corrections(d,issues,options);
  expect(all.moves).toHaveLength(4);
  expect(fixes(all.next)).toEqual([]);
});

test('a correction moves an entire frame without changing pitch or tilt',()=>{
  const d=blank();
  const s={...frame(d,{x:0,y:200,w:210,h:210}),tilt:8};
  d.structures=[s];
  d.panels=[0,110].map(x=>({...panel('module-'+x,x,205),structureId:s.id}));
  const {next}=corrections(d,fixes(d),options);
  expect(next.structures[0].x).toBeCloseTo(10,2);
  expect(next.structures[0].tilt).toBe(8);
  expect(next.panels[1].x-next.panels[0].x).toBe(110);
  d.structures[0].positionLocked=true;
  expect(corrections(d,fixes(d),options).next).toBe(d);
});
