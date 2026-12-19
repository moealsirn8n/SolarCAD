import assert from 'node:assert/strict';
import {test} from 'vitest';
import {parseDistance,pdfLabel,readDimensions,suggestScale} from '../../apps/web/src/editor/cad/planDimensions.ts';
import {dragFeature} from '../../apps/web/src/editor/cad/featureDrag.ts';
import {adjustFeature,measureFeature,visibleGaps} from '../../apps/web/src/editor/cad/featureMeasurements.ts';
import {resizeRoofSide,sideDimension} from '../../apps/web/src/editor/cad/roofSides.ts';
import {calibration,traceRoof} from '../../apps/web/src/editor/cad/planCalibration.ts';
import {defaults,previewGrid} from '../../apps/web/src/editor/layout/gridFit.ts';
import {moduleFit} from '../../apps/web/src/editor/layout/moduleFit.ts';
import {initialDrawing} from '../../apps/web/src/editor/model.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';

const points=(...pairs)=>pairs.map(([x,y])=>({x,y}));
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';
const plan={page:2,width:1000,height:800,reference:3000,expected:4000,measured:4000,png};

test('read metric labels and preserve the distinction between stated and inferred units',()=>{
  assert.deepEqual(parseDistance(' 30,00 m '),{value:30,unit:'m',explicit:true});
  assert.deepEqual(parseDistance('46000'),{value:46000,unit:'mm',explicit:false});
  assert.deepEqual(parseDistance('300 CM'),{value:300,unit:'cm',explicit:true});
  assert.deepEqual(parseDistance('9.75'),{value:9.75,unit:'m',explicit:false});
  for(const text of ['0','-3','+15.50','1:100','13/14','Ø50','15°','1001 m','15 m²','R1',''])assert.equal(parseDistance(text),undefined);
});

test('pair the printed dimensions with their ticks and reject missing, duplicate and inconsistent axes',()=>{
  const width=600,height=480,ink=new Uint8Array(width*height);
  const mark=(x,y)=>{ink[x+y*width]=1;};
  for(let x=100;x<=500;x++)mark(x,420);
  for(let y=60;y<=360;y++)mark(65,y);
  for(let i=-8;i<=8;i++){
    mark(100,420+i);mark(500,420+i);mark(65+i,60);mark(65+i,360);
  }
  const length=pdfLabel('20 m',[16,0,0,-16,280,415],40);
  const depth=pdfLabel('15000 mm',[0,-16,-16,0,59,250],80);
  const tag=pdfLabel('113',[16,0,0,-16,180,280],30);
  const lines=readDimensions({width,height,ink},[tag,length,depth,depth]);
  assert.equal(lines.length,2);
  const [a,b]=suggestScale(lines);
  assert.equal(a.pixels,400);
  assert.equal(b.pixels,300);
  assert.equal(calibration([a.a,a.b,b.a,b.b],2000,1500).valid,true);
  assert.deepEqual(suggestScale([a]),[]);
  assert.deepEqual(suggestScale([a,a]),[]);
  assert.deepEqual(suggestScale([a,{...b,value:15300}]),[]);
  assert.deepEqual(suggestScale([a,{...b,unit:'cm'}]),[]);
});

test('roof calibration requires two distinct directions and checks distance independently of zoom',()=>{
  const ref=points([50,60],[350,60],[50,60],[50,460]);
  assert.deepEqual(calibration(ref,3000,4000),{scale:10,independent:true,measured:4000,error:0,valid:true});
  assert.equal(calibration(ref.map(({x,y})=>({x:x*2,y:y*2})),3000,4000).measured,4000);
  assert.equal(calibration(ref,3000,4100).valid,false);
  assert.equal(calibration(ref,0,4000).valid,false);
  assert.equal(calibration([...ref.slice(0,2),...ref.slice(0,2)],3000,3000).valid,false);
  assert.equal(calibration([ref[0],ref[0]],3000,4000).valid,false);
});

test('the traced boundary alone sets the CAD extent, area and lengths in metric units',()=>{
  const p=traceRoof(points([5,10],[55,10],[55,30],[35,30],[35,50],[5,50]),10);
  assert.deepEqual(p.boundary[0],{x:0,y:0});
  assert.deepEqual([p.width,p.height,p.area],[500,400,16]);
  assert.deepEqual(p.lengths,[500,200,200,200,300,400]);
  assert.equal(traceRoof(points([0,0],[100,100],[0,100],[100,0]),1),undefined);
  assert.equal(traceRoof(points([0,0],[0,0],[5,5]),1),undefined);
  assert.equal(traceRoof(points([0,0],[1001,0],[1,1]),10),undefined);
});

test('a calibrated rectangle cannot be auto-expanded by a grid or equipment change',()=>{
  const d={...initialDrawing(true),roofPlan:plan};
  assert.equal(previewGrid(d,{...defaults,rows:8,columns:1},{x:50,y:50,w:0,h:0},false,'',true).roof,d.roof);
  assert.equal(moduleFit(d,{widthMm:1100,heightMm:2200}).canGrow,false);
});

test('plan data survives save validation, with size, image and length checks',()=>{
  const save=roofPlan=>validateSave({version:0,drawing:{...initialDrawing(true),roofPlan}}).drawing.roofPlan;
  assert.deepEqual(save(plan),plan);
  assert.equal(save(undefined),undefined);
  for(const invalid of [{measured:4130},{page:0},{height:0},{png:'A'.repeat(120)},{png:'A'.repeat(900004)}])
    assert.throws(()=>save({...plan,...invalid}));
});

import {detectPlan} from '../../apps/web/src/editor/cad/planDetection.ts';
import {applyPlanObjects,setOutline} from '../../apps/web/src/editor/cad/planObjects.ts';
import {placementIssue} from '../../apps/api/src/drawings/geometry.ts';

function page(){
  const width=540,height=360,gray=new Uint8Array(width*height).fill(255);
  function rectangle(x,y,w,h){
    for(let i=x;i<x+w;i++)gray[y*width+i]=gray[(y+h-1)*width+i]=0;
    for(let j=y;j<y+h;j++)gray[j*width+x]=gray[j*width+x+w-1]=0;
  }
  const scan={width,height,gray,ratio:1,scale:4,refs:points([60,60],[300,60],[60,60],[60,260])};
  return {scan,rectangle};
}

test('automatic detection ranks the roof above the sheet border and supports a different picked roof',()=>{
  const {scan,rectangle}=page();
  assert.equal(detectPlan(scan),undefined);
  rectangle(10,8,510,330);
  rectangle(55,55,250,210);
  rectangle(60,60,240,200);
  rectangle(350,110,110,90);
  rectangle(130,170,55,40);
  const result=detectPlan(scan);
  assert.equal(result.roof.length,4);
  assert.equal(result.items.filter(i=>i.kind==='Parapet').length,4);
  assert.equal(result.items.filter(i=>i.kind==='Obstacle').length,1);
  const shape=traceRoof(result.roof,4);
  assert.ok(Math.abs(shape.width-956)<1);
  const d=applyPlanObjects(initialDrawing(true),result.items,4,shape.left,shape.top);
  assert.equal(placementIssue(d.roof,{x:305,y:470,w:20,h:20}),'exclusion');
  assert.equal(validateSave({drawing:d,version:0}).drawing.roof.regions.length,5);
  const other=detectPlan({...scan,seed:{x:400,y:140}});
  assert.ok(other.roof.every(p=>p.x>=350));
  assert.equal(detectPlan({...scan,seed:{x:0,y:0}}),undefined);
  const inverted=detectPlan({...scan,gray:scan.gray.map(v=>255-v)});
  assert.deepEqual(inverted,result);
});

test('a dragged roof corner carries its detected walls while preserving independent features',()=>{
  const {scan,rectangle}=page();
  rectangle(55,55,250,210);rectangle(60,60,240,200);rectangle(130,170,55,40);
  const result=detectPlan(scan);
  const first=result.roof[0],moved={x:first.x+10,y:first.y+15};
  const next=setOutline(result,[moved,...result.roof.slice(1)]);
  assert.deepEqual(next.items.find(i=>i.edge===0).points[0],moved);
  assert.deepEqual(next.items.find(i=>i.edge===3).points[1],moved);
  assert.deepEqual(next.items.find(i=>i.kind==='Obstacle'),result.items.find(i=>i.kind==='Obstacle'));
  assert.equal(result.roof[0],first);
});

test('open linework cannot become a confirmed roof candidate',()=>{
  const {scan,rectangle}=page();
  rectangle(55,55,250,210);
  scan.gray.fill(255,55*scan.width+150,55*scan.width+170);
  assert.equal(detectPlan(scan),undefined);
});

test('a substantial enclosed building takes precedence over an outer plot matching the calibration lines',()=>{
  const {scan,rectangle}=page();
  scan.refs=points([40,320],[485,320],[30,35],[30,305]);
  rectangle(40,35,445,270);
  rectangle(170,88,187,134);
  rectangle(175,93,177,124);
  rectangle(210,140,20,18);
  const draft=detectPlan(scan);
  const shape=traceRoof(draft.roof,scan.scale);
  assert.equal(shape.width,176*scan.scale);
  assert.equal(shape.height,123*scan.scale);
  assert.deepEqual(shape.lengths,[704,492,704,492]);
  assert.equal(draft.items.filter(i=>i.kind==='Parapet').length,4);
  const mark={x:70,y:78};
  // A roof label outside the inner box is evidence that the box is a feature.
  const marked=detectPlan({...scan,roofMarks:[mark]});
  assert.equal(traceRoof(marked.roof,scan.scale).width,444*scan.scale);
  const plot=detectPlan({...scan,seed:mark});
  assert.equal(traceRoof(plot.roof,scan.scale).width,444*scan.scale);
});

test('side length edits preserve the anchored corner, right angles, wall thickness and fixed site objects',()=>{
  const {scan,rectangle}=page();
  rectangle(55,55,250,210);rectangle(60,60,240,200);rectangle(130,170,55,40);
  const draft=detectPlan(scan);
  const [a,b,c,d]=draft.roof;
  const {roof}=resizeRoofSide(draft.roof,0,900,4,false,scan);
  assert.deepEqual(roof,[a,{x:a.x+225,y:b.y},{x:a.x+225,y:c.y},d]);
  assert.deepEqual(traceRoof(roof,4).lengths,[900,796,900,796]);
  const items=setOutline(draft,roof).items;
  const wall=items.find(item=>item.edge===0);
  assert.deepEqual(wall.points.slice(0,2),roof.slice(0,2));
  assert.equal(Math.abs(wall.points[2].y-wall.points[1].y),5);
  assert.deepEqual(items.find(i=>i.kind==='Obstacle'),draft.items.find(i=>i.kind==='Obstacle'));
  const reversed=resizeRoofSide(draft.roof,0,900,4,true,scan).roof;
  assert.deepEqual(reversed,[{x:b.x-225,y:a.y},b,c,{x:b.x-225,y:d.y}]);
  const last=resizeRoofSide(draft.roof,3,760,4,false,scan).roof;
  assert.deepEqual(traceRoof(last,4).lengths,[956,760,956,760]);
});

test('changing a roof return or diagonal uses its own direction and rejects impossible edits',()=>{
  const roof=points([10,10],[110,10],[110,40],[70,40],[70,100],[10,100]);
  const page={width:200,height:200};
  const edited=resizeRoofSide(roof,2,30,1,false,page).roof;
  assert.deepEqual(edited,points([10,10],[110,10],[110,40],[80,40],[80,100],[10,100]));
  const triangle=points([0,0],[30,40],[0,40]);
  assert.deepEqual(resizeRoofSide(triangle,0,25,1,false,page).roof,points([0,0],[15,20],[0,40]));
  for(const target of [0,-1,NaN,Infinity,115,200])assert.ok(resizeRoofSide(roof,2,target,1,false,page).error);
  assert.ok(resizeRoofSide(roof,0,50,1,false,page).error);
});

test('only a nearby dimension spanning the same side can be used as a printed roof length',()=>{
  const [a,b]=points([120,160],[520,160]);
  const line={a:{x:520,y:125},b:{x:120,y:125},unit:'mm',value:8020};
  assert.equal(sideDimension(a,b,2,[line]),802);
  assert.equal(sideDimension(b,a,2,[line]),802);
  assert.equal(sideDimension(a,b,2,[{...line,value:15000}]),undefined);
  assert.equal(sideDimension(a,b,2,[{...line,a:{x:520,y:10},b:{x:120,y:10}}]),undefined);
  assert.equal(sideDimension(a,b,2,[{...line,a:{x:510,y:125}}]),undefined);
});

test('measure and resize obstacle bounds and set the true nearest-face gap without changing the roof',()=>{
  const roof=points([0,0],[900,0],[900,700],[0,700]);
  const item={kind:'Obstacle',height:130,points:points([200,120],[500,120],[500,270],[200,270])};
  const page={width:1000,height:1000},m=measureFeature(item,roof);
  assert.equal(m.nearest,0);
  assert.deepEqual(m.gaps.map(g=>g.gap),[120,400,430,200]);
  assert.deepEqual(m.gaps[0].from,{x:350,y:0});
  assert.deepEqual(visibleGaps(m.gaps,2).map(g=>g.side),[2,0,3,1]);
  const resized=adjustFeature(item,roof,2,'length',400,0,page).item;
  assert.deepEqual(resized.points,points([250,120],[450,120],[450,270],[250,270]));
  const moved=adjustFeature(resized,roof,2,'gap',100,3,page).item;
  assert.deepEqual(moved.points,points([50,120],[250,120],[250,270],[50,270]));
  assert.equal(moved.height,130);
  assert.equal(measureFeature(moved,roof).gaps[3].gap,50);
  assert.equal(item.points[0].x,200);
  assert.equal(roof[2].x,900);
  for(const target of [-1,Infinity,5000])assert.ok(adjustFeature(item,roof,2,'gap',target,0,page).error);
});

test('clearances reach finite ends of stepped sides and handle intersections, diagonal slopes and reverse winding',()=>{
  const roof=points([10,10],[210,10],[210,110],[310,110],[310,310],[10,310]);
  const page={width:500,height:500};
  const item={kind:'Obstacle',height:100,points:points([110,160],[170,160],[170,200],[110,200])};
  const m=measureFeature(item,roof);
  assert.ok(Math.abs(m.gaps[1].gap-Math.hypot(40,50))<1e-7);
  assert.deepEqual(m.gaps[1].from,{x:210,y:110});
  const moved=adjustFeature(item,roof,1,'gap',30,1,page).item;
  assert.ok(Math.abs(measureFeature(moved,roof).gaps[1].gap-30)<1e-7);
  for(const boundary of [points([20,20],[300,300],[20,300]),points([300,300],[20,20],[20,300])]){
    assert.equal(measureFeature(item,boundary).gaps[0].gap,0);
    const inward=adjustFeature(item,boundary,1,'gap',18,0,page).item;
    assert.ok(Math.abs(measureFeature(inward,boundary).gaps[0].gap-18)<1e-6);
    assert.equal(inward.points[0].x<110,true);
  }
});

test('wall baseline, thickness, attachment and zero clearance survive changes in any orientation',()=>{
  const roof=points([30,30],[330,30],[330,330],[30,330]);
  const page={width:400,height:400};
  const wall={kind:'Parapet',height:100,edge:0,points:points([30,30],[330,30],[330,20],[30,20])};
  const thicker=adjustFeature(wall,roof,1,'depth',20,0,page).item;
  assert.equal(thicker.edge,0);
  assert.deepEqual(thicker.points,points([30,30],[330,30],[330,10],[30,10]));
  const moved=adjustFeature(thicker,roof,1,'gap',35,0,page).item;
  assert.equal(moved.edge,undefined);
  const dims=measureFeature(moved,roof);
  assert.equal(dims.outside,false);
  assert.equal(measureFeature(wall,roof).outside,false);
  assert.equal(measureFeature({...wall,edge:undefined},roof).outside,true);
  assert.ok(Math.abs(dims.gaps[0].gap-35)<1e-6);
  assert.equal(dims.depth.size,20);
  assert.equal(dims.length.size,300);
  const vertical=measureFeature({...wall,edge:undefined,points:points([60,50],[70,50],[70,220],[60,220])},roof);
  assert.equal(vertical.length.size,170);assert.equal(vertical.depth.size,10);
  const tilted={...wall,edge:undefined,points:points([100,100],[190,220],[182,226],[92,106])};
  const tilt=measureFeature(tilted,roof);
  assert.ok(Math.abs(tilt.length.size-150)<1e-6);
  assert.ok(Math.abs(tilt.depth.size-10)<1e-6);
  const edited=adjustFeature(tilted,roof,1,'length',170,2,page).item;
  assert.ok(Math.abs(measureFeature(edited,roof).length.size-170)<1e-6);
  assert.ok(adjustFeature(tilted,roof,1,'depth',200,1,page).error);
});

test('drag obstacle bodies and corner grips without accumulating changes or reversing the bounds',()=>{
  const roof=points([30,30],[330,30],[330,330],[30,330]);
  const page={width:500,height:500};
  const item={kind:'Obstacle',height:170,points:points([80,80],[140,80],[140,110],[110,140],[80,140])};
  const drag=(grip,x,y)=>dragFeature(item,grip,{x,y},2,page,roof);
  const moved=drag('move',25,40);
  assert.equal(moved.error,undefined);
  assert.equal(moved.item.height,170);
  assert.equal(measureFeature(moved.item,roof).gaps[0].gap,90);
  assert.deepEqual(moved.item.points[0],{x:105,y:120});
  const larger=drag('nw',-10,-20);
  assert.equal(larger.error,undefined);
  assert.deepEqual(larger.item.points,points([70,60],[140,60],[140,100],[105,140],[70,140]));
  assert.deepEqual(item.points[0],{x:80,y:80});
  assert.equal(drag('e',0,28).item,item);
  assert.ok(drag('s',0,-61).error);
  assert.ok(drag('move',-82,0).error);
  assert.ok(drag('move',260,0).error);
});

test('resize rotated walls along their axes and keep the attached outer face aligned',()=>{
  const roof=points([100,100],[190,220],[310,130],[220,10]);
  const page={width:420,height:420};
  const wall={kind:'Parapet',edge:0,height:105,points:points([100,100],[190,220],[182,226],[92,106])};
  const thickness=dragFeature(wall,'s',{x:-8,y:6},1,page,roof);
  assert.equal(thickness.error,undefined);
  assert.equal(thickness.item.edge,0);
  assert.deepEqual(thickness.item.points.slice(0,2),wall.points.slice(0,2));
  assert.ok(Math.abs(measureFeature(thickness.item,roof).depth.size-20)<1e-6);
  const length=dragFeature(wall,'e',{x:6,y:8},1,page,roof);
  assert.equal(length.error,undefined);
  assert.equal(length.item.edge,undefined);
  assert.deepEqual(length.item.points[0],wall.points[0]);
  assert.ok(Math.abs(measureFeature(length.item,roof).length.size-160)<1e-6);
  assert.ok(dragFeature(wall,'s',{x:-120,y:90},1,page,roof).error);
});
