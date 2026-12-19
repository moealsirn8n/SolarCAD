import {test,expect} from 'vitest';
import {invalidDistanceLock,resolve} from '../../apps/api/src/drawings/plan-geometry.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {initialDrawing,prepareObjectMove,removeObjects,uid} from '../../apps/web/src/editor/model.ts';
import {frame,mount} from '../../apps/web/src/editor/layout/structures.ts';
import {distributeFrames} from '../../apps/web/src/editor/layout/spacing.ts';
import {captureBlock,insertBlock} from '../../apps/web/src/editor/cad/precision/blocks.ts';
import {gapLock,setLength,toggleDistance} from '../../apps/web/src/editor/cad/precision/dimensions.ts';
import {addLine,cut,fillet,matchSnap,offsetPath,pathsInBox,rectangle,segments,shapes,snapNames,updateShape,validPath} from '../../apps/web/src/editor/cad/precision/geometry.ts';

const path=points=>({id:uid(),points,kind:'line',closed:false});
const p=(x,y)=>({x,y});
const horizontal=path([p(20,100),p(200,100)]);
const cross=path([p(70,0),p(70,210)]);
const edges=segments([horizontal,cross]);

test('trim the clicked end, extend to a finite cutter and generate a parallel offset',()=>{
  const [a,b]=edges;
  expect(cut(a,b,p(50,100),false)).toEqual([p(70,100),p(200,100)]);
  expect(cut(a,b,p(120,100),false)).toEqual([p(20,100),p(70,100)]);
  const [end]=segments([path([p(0,100),p(50,100)])]);
  expect(cut(end,b,p(45,100),true)).toEqual([p(0,100),p(70,100)]);
  expect(()=>cut(a,b,p(190,100),true)).toThrow();
  expect(offsetPath(horizontal,-10)).toEqual([p(20,90),p(200,90)]);
  expect(()=>addLine(initialDrawing(true),[p(0,0),p(10,10),p(10,0),p(0,10)],true)).toThrow();
});

test('fillet a corner without changing its neighbors, inset and validate an outline',()=>{
  const roof={...path(rectangle(10,10,200,100)),closed:true};
  const round=fillet(roof,1,20);
  expect(round[1].x).toBeCloseTo(190);
  expect(round.at(-3).y).toBeCloseTo(30);
  expect(round.slice(-2)).toEqual(roof.points.slice(-2));
  validPath(round,true);
  expect(()=>fillet(roof,1,120)).toThrow();
  expect(offsetPath(roof,-10)).toEqual(rectangle(20,20,180,80));
  expect(()=>offsetPath(roof,-60)).toThrow();
});

test('screen tolerance resolves object snaps, disables individual modes and skips hidden geometry',()=>{
  expect(matchSnap(edges,p(19,100),2,snapNames)).toMatchObject({name:'Endpoint',point:{target:horizontal.id,vertex:0}});
  expect(matchSnap(edges,p(111,100),2,snapNames)).toMatchObject({name:'Midpoint',point:{fraction:.5}});
  expect(matchSnap(edges,p(71,100),2,snapNames)).toMatchObject({name:'Intersection',point:p(70,100)});
  expect(matchSnap(edges,p(90,101),2,snapNames,p(90,130))).toMatchObject({name:'Perpendicular',point:p(90,100)});
  expect(matchSnap(edges,p(71,100),2,['Endpoint'])).toBeUndefined();
  expect(shapes(initialDrawing(true),['Roof boundary'])).toHaveLength(0);
});

test('retained corners keep their references through a fillet and locked endpoints are protected',()=>{
  let d=addLine(initialDrawing(true),rectangle(100,100,200,200),true);
  const line=shapes(d).find(s=>s.kind==='line');
  const m={id:uid(),kind:'Distance',anchors:[
    {target:line.id,vertex:2,...p(300,300)},{vertex:0,...p(0,0)}]};
  d=toggleDistance(d,m);
  const next=updateShape(d,line,fillet(line,1,10));
  expect(resolve(next,next.dimensions[0]).pts[0]).toEqual(p(300,300));
  expect(invalidDistanceLock(next)).toBeFalsy();
  expect(()=>updateShape(d,line,fillet(line,2,10))).toThrow(/Unlock/);
  validateSave({version:0,drawing:next});
});

test('crossing selection, mixed deletion and trim of an open polyline preserve unrelated objects',()=>{
  const path1=path([p(0,50),p(20,50),p(110,50),p(110,150)]);
  const paths=[path1,horizontal];
  expect(pathsInBox(paths,p(60,45),p(80,60),false)).toEqual([]);
  expect(pathsInBox(paths,p(80,60),p(60,45),true)).toEqual([path1.id]);
  expect(cut(segments([path1])[1],edges[1],p(50,50),false)).toEqual([p(70,50),p(110,50),p(110,150)]);
  const d={...table(),linework:paths};
  const removed=removeObjects(d,[d.structures[0].id,path1.id]);
  expect(removed.linework).toEqual([horizontal]);
  expect(removed.panels[0].structureId).toBeUndefined();
  expect(removed.structures).toHaveLength(0);
});

test('layer locks block CAD edits and hidden layers do not participate in snapping',()=>{
  const paths=[{closed:false,points:horizontal.points}];
  const layer={paths,name:'Walls',opacity:1,hidden:false,locked:true};
  const d={...initialDrawing(true),roofPlan:{source:'dxf',layers:[layer]}};
  const source=()=>shapes(d).find(s=>s.kind==='source');
  const points=[p(25,100),p(200,100)];
  expect(()=>updateShape(d,source(),points)).toThrow(/unlocked/);
  layer.locked=false;
  const changed=updateShape(d,source(),points);
  expect(changed.roofPlan.layers[0].paths[0].points).toEqual(points);
  expect(d.roofPlan.layers[0].paths[0].points).toEqual(horizontal.points);
  layer.hidden=true;
  expect(source()).toBeUndefined();
});

function table(){
  const d=initialDrawing(true);
  const f=frame(d,{...p(100,100),w:160,h:250});
  const panel={id:uid(),landscape:false,...p(110,110)};
  return mount({...d,panels:[panel]},f,[panel]);
}

test('copy a mounted panel from a corner, distribute independent frames, lock, translate and undo',()=>{
  const original=table();
  const block=captureBlock(original,[original.panels[0].id],p(100,100),'Bay');
  const pair=insertBlock(original,block,p(350,110)).drawing;
  const three=insertBlock(pair,block,p(760,100)).drawing;
  const spaced=distributeFrames(three,three.structures,'x');
  const [a,b,c]=spaced.structures;
  expect([a.x,b.x,c.x]).toEqual([100,430,760]);
  expect(b.y).toBe(110);
  expect(new Set([a.id,b.id,c.id]).size).toBe(3);
  expect(spaced.panels[1]).toMatchObject({x:440,structureId:b.id});
  const locked=gapLock(spaced,a,b).run();
  const linked=gapLock(locked,b,c).run();
  const moved=prepareObjectMove(linked,[a.id,b.id]).at(p(10,20));
  expect(moved.panels.map(m=>m.x)).toEqual([120,450,780]);
  expect(moved.dimensions.map(m=>resolve(moved,m).dist)).toEqual([170,170]);
  expect(invalidDistanceLock(moved)).toBeFalsy();
  validateSave({version:0,drawing:moved});
  const bad={...moved,structures:moved.structures.map((f,i)=>i?f:{...f,x:f.x+1})};
  expect(()=>validateSave({version:0,drawing:bad})).toThrow(/unlock/i);
  expect(linked.structures[0].x).toBe(100);
  expect(three.structures[1].x).toBe(350);
  expect(original.structures).toHaveLength(1);
});

test('edit and unlock associative dimensions, then insert an independent block with internal locks',()=>{
  const d=table();
  const a=d.structures[0];
  const b=frame(d,{x:360,y:100,w:160,h:250});
  const pair=mount(d,b);
  const locked=gapLock(pair,a,b).run();
  const editable=toggleDistance(locked,locked.dimensions[0]);
  const changed=setLength(editable,editable.dimensions[0],120);
  expect(changed.structures[1].x).toBe(380);
  const drawing=toggleDistance(changed,changed.dimensions[0]);
  const block=captureBlock(drawing,[a.id,b.id],a,'Pair');
  const copy=insertBlock(drawing,block,p(100,450)).drawing;
  expect(copy.dimensions[1].anchors.map(q=>q.target)).toEqual(copy.structures.slice(2).map(s=>s.id));
  expect(copy.dimensions[1].lockedCm).toBe(120);
  validateSave({version:0,drawing:copy});
});
