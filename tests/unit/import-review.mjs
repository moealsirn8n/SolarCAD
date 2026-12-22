import {test,expect} from 'vitest';
import {correction} from '../../apps/web/src/editor/cad/import/straighten.ts';
import {parseGeometry,planSize,reviewGeometry} from '../../apps/web/src/editor/cad/import/cadModel.ts';
import {pageTurn} from '../../apps/web/src/editor/cad/import/straighten.ts';
import {calibration} from '../../apps/web/src/editor/cad/planCalibration.ts';
import {identify,symbol} from '../../apps/web/src/editor/cad/import/recognition.ts';
import {detectPlan} from '../../apps/web/src/editor/cad/planDetection.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {initialDrawing} from '../../apps/web/src/editor/model.ts';

test('dominant scan orientation corrects both signs and preserves upright drawings',()=>{
  for(const angle of [-16,0,11.4]){
    const rad=angle*Math.PI/180;
    const points=[];
    for(let i=0;i<6;i++)for(let j=0;j<380;j++){
      const x=j-190,y=i*70-175;
      points.push({x:Math.round(300+x*Math.cos(rad)-y*Math.sin(rad)),y:Math.round(300+y*Math.cos(rad)+x*Math.sin(rad))});
    }
    expect(Math.abs(correction(points,600)+angle)).toBeLessThan(.3);
  }
});

test('two independent buildings are candidates and equipment labels stay with the correct roof',()=>{
  const width=600,height=400,gray=new Uint8Array(width*height).fill(255);
  function outline(x,y,w,h){
    for(let i=x;i<=x+w;i++)gray[y*width+i]=gray[(y+h)*width+i]=0;
    for(let i=y;i<=y+h;i++)gray[i*width+x]=gray[i*width+x+w]=0;
  }
  outline(50,50,240,300);outline(350,50,200,200);outline(90,150,60,60);outline(380,100,40,40);
  const scan=detectPlan({width,height,gray,ratio:1,scale:4,refs:[{x:50,y:50},{x:290,y:50},{x:50,y:350}],
    notes:[{x:115,y:175,name:'Water tank'},{x:400,y:120,name:'AC unit'}]});
  expect(scan.items[0].category).toBe('Water tank');
  expect(scan.alternatives[0].items[0].category).toBe('AC unit');
});

test('CAD joins four connected lines within one layer, expands blocks and preserves dimensions',()=>{
  const corners=[{x:0,y:0},{x:120,y:0},{x:120,y:80},{x:0,y:80}];
  const lines=corners.map((p,i)=>({type:'LINE',layer:'Roof',vertices:[p,corners[(i+1)%4]]}));
  const sheet=parseGeometry([...lines,{type:'INSERT',layer:'Skylights',position:{x:10,y:30},name:'window',xScale:.1,yScale:.1}],
    new Map([['window',{entities:[{type:'LWPOLYLINE',vertices:corners,shape:true}]}]]),5,false);
  expect(sheet.paths).toHaveLength(2);
  expect(sheet.paths.map(p=>p.role)).toEqual(['Roof','Skylight']);
  expect(sheet.paths[1].points[2]).toEqual({x:22,y:-38});
  expect(sheet.layers.map(l=>l.name)).toEqual(['Roof','Skylights']);
  expect(identify('HVAC-outdoor')).toBe('AC unit');
  expect(identify('stairs')).toBe('Staircase');
  const ink=new Uint8Array(200*100);
  for(let y=10;y<80;y+=10)ink.fill(1,200*y,200*y+120);
  expect(symbol(corners,ink,200,[])).toBe('Staircase');
});

test('vector plans require bounded real geometry and retain visible editing preferences',()=>{
  const layer={name:'Roof',locked:true,hidden:false,opacity:.4,paths:[{closed:false,points:[{x:20,y:40},{x:60,y:80}]}]};
  const plan={width:1000,height:800,page:1,source:'dwg',expected:800,measured:800,reference:1000,layers:[layer]};
  const save=values=>validateSave({version:0,drawing:{...initialDrawing(true),roofPlan:{...plan,...values}}}).drawing.roofPlan;
  expect(save({})).toEqual(plan);
  for(const invalid of [{source:'image'},{layers:[]},{layers:[{...layer,opacity:1.2}]},{layers:[{...layer,paths:Array(3001).fill(layer.paths[0])}]}])
    expect(()=>save(invalid)).toThrow();
});

test('large drawings preserve independent roof inserts until source selection',()=>{
  const roof={type:'LWPOLYLINE',layer:'Roof',shape:true,vertices:[{x:0,y:0},{x:120,y:0},{x:120,y:80},{x:0,y:80}]};
  const blocks=new Map([['Roof plan',{entities:[roof]}]]);
  const insert=x=>({type:'INSERT',name:'Roof plan',position:{x,y:10}});
  const line={type:'LINE',layer:'detail',startPoint:{x:5,y:1},endPoint:{x:8,y:2}};
  const s=parseGeometry([insert(150),...Array(3200).fill(line),insert(800)],blocks,4,true);
  expect(s.blocks).toHaveLength(2);
  expect(planSize(s.paths).fits).toBe(false);
  expect(()=>reviewGeometry(s.paths,4,0)).toThrow();
  for(const [i,b] of s.blocks.entries()){
    const chosen=reviewGeometry(s.paths.slice(b.from,b.to),4,0);
    expect(chosen.paths[0].role).toBe('Roof');
    expect(chosen.paths[0].points[0].x).toBe(i?800:150);
    expect(s.paths[b.from].role).toBe('Linework');
  }
});

test('page turns keep calibration and pixel alignment through fine and quadrant rotations',()=>{
  const page={width:3940,height:5550};
  const refs=[{x:10,y:20},{x:3060,y:20},{x:10,y:20},{x:10,y:4620}];
  for(const angle of [-90,90,20.5,-41.1]){
    const rotated=refs.map(pageTurn(page,0,angle));
    expect(calibration(rotated,3050,4600).valid).toBe(true);
    const original=rotated.map(pageTurn(page,angle,0));
    for(const [i,p] of original.entries()){
      expect(p.x).toBeCloseTo(refs[i].x,7);expect(p.y).toBeCloseTo(refs[i].y,7);
    }
  }
});
