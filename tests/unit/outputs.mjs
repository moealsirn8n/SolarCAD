import {test,expect} from 'vitest';
import {buildScene,shade,v} from '../../apps/api/src/drawings/solar.ts';
import {quantities,levels,elevations} from '../../apps/api/src/exports/installation.ts';
import {compareShapes,shapes} from '../../apps/web/src/editor/revisions/Overlay.tsx';
import {electricalReport} from '../../apps/api/src/drawings/engineering.ts';
import {panelShapes} from '../../apps/web/src/editor/cad/levels.ts';

const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const drawing=()=>({name:'Test villa',roof:{width:1400,height:1000,buildingHeightM:10,setback:0},
  inverters:[],strings:[],panels:[{id:'p1',x:150,y:150,landscape:false}]});
const wall=(id,y)=>({id,name:id,points:rect(0,y,900,20),height:750,kind:'Obstacle',tilt:0,azimuth:180,margin:0});

test('trace the nearest shadow once even when several walls cover a panel',()=>{
  const d=drawing();
  d.roof.regions=[wall('far',600),wall('near',400)];
  const scene=buildScene(d),sun=v(0,-1,1);
  const hits=[];
  expect(shade(scene,sun,true,5,(id,caster)=>hits.push([id,caster]))).toEqual(shade(scene,sun,true,5));
  expect(hits).toEqual(Array(25).fill(['p1','near']));
  expect(shade(scene,sun,false)).toEqual([0]);
  expect(shade(scene,v(0,0,-1))).toEqual([0]);
});

test('roof sheets use the plan rotation and exactly one host for every panel',()=>{
  const d=drawing();
  d.structures=[{id:'f',x:100,y:100,w:600,h:300,rotationDeg:180,kind:'Roof',tilt:0,azimuth:180}];
  d.panels[0].structureId='f';
  d.panels.push({id:'p2',x:950,y:500,landscape:false});
  d.roof.regions=[{...wall('upper',0),kind:'Roof face',points:rect(470,40,350,450)}];
  const result=levels(d);
  expect(result.panels.map(p=>p.level)).toEqual(['upper','deck']);
  expect(result.panels.map(p=>p.level)).toEqual(panelShapes(d).map(p=>p.level));
  expect(result.panels[0].positive.x).toBeLessThan(result.panels[0].negative.x);
  expect(result.panels[0].center.x).toBeCloseTo(600);
});

test('material totals keep units, count supports, follow tray bends and disclose missing routes',()=>{
  const d=drawing();
  d.cableTrays=[{widthMm:150,heightMm:60,a:{x:0,y:0},bends:[{x:300,y:0}],b:{x:300,y:400}},
    {widthMm:150,heightMm:60,a:{x:100,y:0},b:{x:300,y:0}}];
  const rows=quantities(d,electricalReport(d));
  expect(rows.find(r=>r.item.startsWith('Cable tray'))).toMatchObject({quantity:9,unit:'m'});
  expect(rows.find(r=>r.item==='Clamp')).toMatchObject({quantity:4,basis:'Model estimate'});
  expect(rows.find(r=>r.item==='DC cable').quantity).toBeNull();
});

test('elevations measure flush DB heights from grade and carry wall length and offsets',()=>{
  const d=drawing();
  d.engineering={boards:[{name:'DB',mount:{wallId:'deck',edge:0,along:330,top:180,width:60,height:100,depth:20,flush:true}}]};
  const [row]=elevations(d,buildScene(d));
  expect(row).toMatchObject({name:'DB',bottom:.8,kind:'Flush',along:3.3,face:{length:14,edge:1}});
  expect(row.along-row.width/2).toBeCloseTo(3);
});

test('overlay tracks identity and both positions across revisions without modifying the source',()=>{
  const a=drawing(),b=structuredClone(a);
  a.panels.push({id:'old',x:500,y:300,landscape:true});
  b.panels.push({id:'new',x:500,y:300,landscape:true});
  b.panels[0].x+=100;
  const rows=compareShapes(shapes(a),shapes(b));
  expect(rows.map(r=>r.status).sort()).toEqual(['Added','Moved','Removed','Same']);
  expect(rows.find(r=>r.status==='Moved').from.points[0].x).toBe(150);
  expect(a.panels[0].x).toBe(150);
});
