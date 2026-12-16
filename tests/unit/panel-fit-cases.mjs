import {test} from 'vitest';
import assert from 'node:assert/strict';
import {defaults,previewGrid,roofDimensions} from '../../apps/web/src/editor/layout/gridFit.ts';
import {moduleFit} from '../../apps/web/src/editor/layout/moduleFit.ts';
import {initialDrawing,findings,uid} from '../../apps/web/src/editor/model.ts';

const jinko={widthMm:1134,heightMm:2382};
const six={...defaults,landscape:true,rows:6,columns:1};
const start={x:50,y:50,w:0,h:0};
const small=()=>({...initialDrawing(true),roof:{width:365,height:565,setback:50},footprint:jinko});

test('six landscape modules expand only the height and retain both setbacks',()=>{
  const d=small();
  const fixed=previewGrid(d,six,start,false,'',false);
  assert.equal(fixed.fits,3);
  const fit=previewGrid(d,six,start,false,'',true);
  assert.equal(fit.fits,3);
  assert.equal(roofDimensions(fit.roof),'3650 × 8304 mm');
  assert.equal(fit.slots.filter(s=>!s.invalid).length,6);
  assert.equal(d.roof.height,565);
  assert.equal(previewGrid(d,{...six,rows:1},start,false,'',true).roof,d.roof);
  const blocked=previewGrid({...d,inverters:[{id:uid(),x:150,y:70}]},six,start,false,'',true);
  assert.equal(blocked.slots[0].invalid,true);
  assert.match(previewGrid(d,{...six,rows:100},start,false,'',true).issue,/100 m/);
});

test('a roof preview never stretches a custom outline, fill area or mounting surface',()=>{
  const d=small();
  const points=[{x:0,y:0},{x:365,y:0},{x:340,y:565},{x:0,y:565}];
  const custom={...d,roof:{...d.roof,boundary:points}};
  assert.equal(previewGrid(custom,six,start,false,'',true).roof,custom.roof);
  assert.equal(previewGrid(d,six,{...start,w:500,h:1100},true,'',true).roof,d.roof);
  const face={id:uid(),kind:'Mounting area',points,margin:10};
  const limited={...d,roof:{...d.roof,regions:[face]}};
  assert.equal(previewGrid(limited,six,start,false,face.id,true).roof,limited.roof);
  const offset={...d,roof:{...d.roof,boundary:[{x:-30,y:-50},{x:335,y:-50},{x:335,y:515},{x:-30,y:515}]}};
  const resized=previewGrid(offset,six,{...start,x:20,y:0},false,'',true);
  assert.equal(roofDimensions(resized.roof),'3650 × 8304 mm');
  assert.deepEqual(resized.roof.boundary[0],{x:-30,y:-50});
  assert.equal(resized.slots.every(p=>!p.invalid),true);
});

test('current roof grid counts and optional expansion keep every panel and connection',()=>{
  const d=initialDrawing(),before=structuredClone(d);
  const fit=moduleFit(d,jinko);
  assert.equal(fit.portrait,14);
  assert.equal(fit.landscape,15);
  assert.equal(fit.proposed,undefined);
  assert.ok(fit.expanded);
  const {proposed}=moduleFit(d,jinko,{expand:true});
  assert.ok(proposed);
  assert.deepEqual(proposed.strings.map(s=>s.panels),d.strings.map(s=>s.panels));
  assert.deepEqual(proposed.panels.map(p=>p.id),d.panels.map(p=>p.id));
  assert.deepEqual(proposed.inverters,d.inverters);
  assert.deepEqual(d,before);
  assert.deepEqual(findings(proposed),[]);
  assert.ok(proposed.roof.width>=d.roof.width&&proposed.roof.height>=d.roof.height);
});

test('auto-arrange respects frames, individual variants, obstacles, locks and custom gaps',()=>{
  const d=initialDrawing(true);
  const frame={id:uid(),tilt:18,columns:2,edge:0,x:50,y:50,w:210,h:200,gapX:12,gapY:8,landscape:false};
  const group=uid();
  d.structures=[frame];
  d.panels=[50,160].map(x=>({id:uid(),x,y:50,landscape:false,structureId:frame.id,group,flipped:true}));
  const variant={id:uid(),x:700,y:500,variant:{watts:475},landscape:false};
  d.panels.push(variant);
  d.roof.exclusions=[[{x:60,y:60},{x:80,y:60},{x:80,y:80},{x:60,y:80}]];
  const {proposed}=moduleFit(d,jinko);
  assert.ok(proposed);
  assert.equal(proposed.roof,d.roof);
  assert.equal(proposed.panels[2],variant);
  assert.equal(proposed.panels[0].group,group);
  assert.equal(proposed.panels[0].flipped,true);
  assert.equal(proposed.structures[0].id,frame.id);
  assert.equal(proposed.structures[0].tilt,18);
  assert.ok(proposed.panels[0].x>80);
  assert.equal(proposed.panels[1].y,proposed.panels[0].y);
  assert.ok(Math.abs(proposed.panels[1].x-proposed.panels[0].x-125.4)<1e-7);
  assert.ok(proposed.structures[0].w>frame.w);
  assert.ok(!findings(proposed).some(text=>/overlap|outside|exclusion/.test(text)));
  d.panels[0].locked=true;
  assert.match(moduleFit(d,jinko).problem,/Unlock/);
});

test('a shifted mounting area uses its own edges and never stretches into the rest of the roof',()=>{
  const d=initialDrawing(true);
  const points=[{x:170,y:115},{x:470,y:115},{x:470,y:385},{x:170,y:385}];
  d.roof.regions=[{id:uid(),name:'East',kind:'Mounting area',points,margin:10}];
  d.panels=[180,290].map(x=>({id:uid(),x,y:125,landscape:false}));
  const fit=moduleFit(d,jinko);
  assert.equal(fit.area,'East');
  assert.equal(fit.capacity,2);
  assert.equal(fit.canGrow,false);
  assert.equal(fit.proposed.roof,d.roof);
  assert.deepEqual(fit.proposed.panels.map(p=>[p.x,p.y]),[[180,125],[303.4,125]]);
  const blocked=moduleFit(d,{widthMm:1550,heightMm:2400},{expand:true});
  assert.equal(blocked.proposed,undefined);
  assert.equal(blocked.expanded,undefined);
});

test('rearranging panels follows cable terminals and leaves manual bends and string order intact',()=>{
  const d=initialDrawing(true);
  d.panels=[50,160].map(x=>({id:uid(),x,y:50,landscape:false}));
  d.inverters=[{id:uid(),x:1080,y:300}];
  const [from,to]=d.panels.map(p=>p.id);
  d.strings=[{id:uid(),panels:[from,to],inverter:d.inverters[0].id,mppt:1,port:1,
    positive:[{x:239,y:390},{x:950,y:390}],
    jumpers:[{from,to,points:[{x:129,y:275},{x:181,y:275}]}]}];
  const {proposed}=moduleFit(d,jinko);
  const updated=proposed.strings[0];
  assert.deepEqual(updated.panels,[from,to]);
  assert.equal(updated.mppt,1);
  assert.equal(updated.positive[0].x,proposed.panels[1].x+113.4-21);
  assert.deepEqual(updated.positive[1],{x:950,y:390});
  assert.equal(updated.jumpers[0].points[0].x,proposed.panels[0].x+113.4-21);
  assert.equal(updated.jumpers[0].points[1].x,proposed.panels[1].x+21);
  assert.equal(d.strings[0].positive[0].x,239);
});
