import {test,expect} from 'vitest';
import {cutSurface} from '../../apps/web/src/editor/studies/sceneDetail.ts';
import {readMesh} from '../../apps/api/src/drawings/equipment-model.ts';
import {powerMonths} from '../../apps/api/src/drawings/history.ts';
import {buildScene} from '../../apps/api/src/drawings/solar.ts';
import {estimate,example} from '../../apps/api/src/drawings/yield.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {benchmark,readReference,compare} from '../../apps/web/src/editor/studies/benchmark.ts';

test('roof offsets keep local deck, objects, supports and annual losses consistent',async()=>{
  const d=initialDrawing(),rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
  const level={id:uid(),kind:'Roof face',name:'East',height:140,tilt:0,azimuth:180,margin:0,points:rect(0,0,500,800)};
  d.roof.buildingHeightM=8.75;
  d.roof.regions=[level,{...level,id:uid(),points:rect(0,0,200,400),height:220},
    {...level,id:uid(),kind:'Obstacle',height:300,points:rect(0,700,880,20)}];
  const doc=validateSave({version:0,drawing:d}).drawing;
  const sc=buildScene(doc);
  expect(sc.solids[0].base).toBe(-8.75);
  expect(sc.panels[0].feet[0].z).toBe(2.2);
  expect(sc.panels.at(-1).feet[0].z).toBe(0);
  const detail=[];
  const r=await estimate(doc,example(),undefined,detail);
  expect(detail.map(p=>p.id)).toEqual(doc.panels.map(p=>p.id));
  expect(detail.reduce((s,p)=>s+p.dc,0)).toBeCloseTo(r.dc,7);
  expect(detail.reduce((s,p)=>s+p.lost,0)).toBeCloseTo(r.shadeLoss,7);
  expect(r.shadeLoss).toBeGreaterThan(0);
  doc.roof.buildingHeightM=-1;
  expect(()=>validateSave({version:0,drawing:doc})).toThrow();
});
test('orthographic sections preserve concave gaps and close pitched levels at the cut',()=>{
  const top=[[0,0],[5,0],[5,1],[2,1],[2,3],[5,3],[5,4],[0,4]].map(([x,y])=>({x,y:-y,z:x}));
  const scene={solids:[{kind:'Roof face',base:0,top}]};
  const section=(axis,at,flip=false)=>{
    const mesh=cutSurface(scene,{axis,at,flip});
    const pts=mesh.geometry.getAttribute('position');
    mesh.geometry.dispose();mesh.material.dispose();
    return pts;
  };
  const vertical=section('X',3);
  expect(vertical.count).toBe(12);
  for(let i=0;i<vertical.count;i++){
    expect(vertical.getX(i)).toBeCloseTo(2.9995,4);
    expect([0,3]).toContain(vertical.getZ(i));
    expect(i<6?vertical.getY(i)<=-3:vertical.getY(i)>=-1).toBe(true);
  }
  expect(section('Y',2,true).getY(0)).toBeCloseTo(-2.0005,4);
  const horizontal=section('Z',3);
  expect(horizontal.count).toBeGreaterThan(0);
  for(let i=0;i<horizontal.count;i++)expect(horizontal.getX(i)).toBeGreaterThanOrEqual(3);
  expect(section('Z',6).count).toBe(0);
});

test('historical weather requires the matching location, correct units and every day including leap day',()=>{
  const q={year:2024,longitude:0,latitude:40};
  const daily=n=>Object.fromEntries(Array.from({length:366},(_,i)=>[new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10).replaceAll('-',''),n]));
  const radiation={units:'kW-hr/m^2/day'};
  const p={geometry:{coordinates:[0,40]},parameters:{ALLSKY_SFC_SW_DWN:radiation,ALLSKY_SFC_SW_DIFF:radiation,T2M_MAX:{units:'C'}},
    properties:{parameter:{ALLSKY_SFC_SW_DWN:daily(5),ALLSKY_SFC_SW_DIFF:daily(1),T2M_MAX:daily(29)}}};
  expect(powerMonths(q,p,10)[1]).toEqual({ghi:5,diffuse:20,cell:39});
  expect(()=>powerMonths({...q,latitude:15},p,10)).toThrow();
  p.properties.parameter.T2M_MAX['20240229']=-999;
  expect(()=>powerMonths(q,p,10)).toThrow(/20240229/);
});
test('independent solver fixture, external comparison and invalid 3D asset rejection',async()=>{
  const check=await benchmark();
  expect(check.pass).toBe(true);
  expect(check.rows[12].reference).toBeCloseTo(870.69358,4);
  expect(compare([10,...Array(11).fill(0)],Array(12).fill(0))[0].pct).toBeNull();
  expect(()=>readReference('1,2')).toThrow();
  const invalid={key:'inv',unit:'mm',turn:0,file:'broken.stl',data:'AAAA'};
  expect(()=>readMesh(invalid)).toThrow();
  expect(()=>validateSave({version:0,drawing:{...initialDrawing(),models:[invalid]}})).toThrow();
});
