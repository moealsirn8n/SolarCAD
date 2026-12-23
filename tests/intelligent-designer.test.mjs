import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {optimize,applyProposal} from '../apps/api/src/drawings/layout/optimize.ts';
import {exposureStudy} from '../apps/api/src/drawings/layout/exposure.ts';
import {buildScene,shade} from '../apps/api/src/drawings/solar.ts';
import {settings} from '../apps/api/src/drawings/validation.ts';
import {routeZones,detour,enters} from '../apps/web/src/editor/electrical/detours.ts';
import {routeChoices} from '../apps/web/src/editor/electrical/routeChoices.ts';
import {connectedPreview,estimate,example} from '../apps/api/src/drawings/yield.ts';
import {preferred,wiringFit} from '../apps/web/src/editor/layout/fit.ts';
const audit=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')));
const site={latitude:25.303695,longitude:55.339864,timezone:'Asia/Dubai',year:2026};
const options={orientation:'Portrait',surface:'roof',mount:'Roof',gapX:0,gapY:0,edge:0,tilt:0,azimuth:180,alternate:false,objective:'Shade-aware',maxShade:25};
const drawing=()=>({name:'Trial',panels:[],inverters:[],strings:[],roof:{width:1000,height:800,setback:0,regions:[]}});
const box=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const tank={id:randomUUID(),kind:'Obstacle',name:'Tank',tilt:0,azimuth:180,height:500,points:box(400,200,200,500),margin:0};
const run=(d,o={})=>optimize(d,{...options,...o},undefined,()=>false,site);

test('flat unobstructed 10 × 8 m fits forty 1 × 2 m panels with zero geometric shade',async()=>{
  const a=await run(drawing());
  expect(a.review.samples).toBe(12);
  expect(a.slots).toHaveLength(40);
  expect(a.kw).toBe(20);
  expect(a.review.addedShade).toBe(0);
  expect(a.review.skipped).toHaveLength(0);
  expect(a.review.distance).toBeUndefined();
});
test('compare the same budget against an obstruction and reject shaded candidates',async()=>{
  const d=drawing();d.roof.regions=[tank];
  const strict=await run(d,{target:6,maxShade:0});
  expect(strict.slots).toHaveLength(0);
  expect(strict.review.skipped).toHaveLength(34);
  d.roof.regions=[{...tank,height:200}];
  const a=await run(d,{objective:'Panels',target:6});
  const b=await run(d,{target:6,maxShade:0});
  expect(a.review.addedShade).toBeGreaterThan(0);
  expect(b.slots).toHaveLength(6);
  expect(b.review.addedShade).toBe(0);
  expect(b.review.gain).toBeGreaterThan(a.review.gain);
  expect(b.review.skipped.length).toBeGreaterThan(0);
  expect(await run(d,{target:6,maxShade:0})).toEqual(b);
});
test('north rotation changes the shadow footprint and cancellation stops a trial',async()=>{
  const d=drawing();d.roof.regions=[tank];
  const first=await run(d,{objective:'Panels'});
  d.roof.north=180;
  const second=await run(d,{objective:'Panels'});
  expect(first.review.added).not.toEqual(second.review.added);
  await expect(exposureStudy(d,site,()=>true)).rejects.toThrow(/Cancelled/);
  await expect(optimize(d,options,undefined,()=>false)).rejects.toThrow(/location/);
  expect(settings.safeParse({...options,target:0}).success).toBe(false);
  expect(settings.safeParse({...options,maxShade:101}).success).toBe(false);
});
test('rotated existing panels, prior wiring and boards stay fixed on save',async()=>{
  const d=drawing();
  d.panels=[{x:50,y:0,id:randomUUID(),landscape:false,rotationDeg:90}];
  d.strings=[{id:randomUUID(),name:'A',panels:[d.panels[0].id],inverter:null}];
  d.engineering={boards:[{id:randomUUID(),position:{x:10,y:10}}]};
  const before=structuredClone(d);
  const p=await run(d);
  expect(p.slots).toHaveLength(38);
  expect(p.slots.some(s=>s.x<200&&s.y<150)).toBe(false);
  expect(p.review.existing).toEqual([0]);
  const next=applyProposal(d,p,1,randomUUID(),1);
  expect(d).toEqual(before);expect(next.panels[0]).toEqual(d.panels[0]);
  expect(next.strings).toEqual(d.strings);expect(next.engineering).toEqual(d.engineering);
  expect(next.layout.review).toBeUndefined();
});
test('a high southern wall casts geometric shade over a flat row at a known sun slope',()=>{
  const d=drawing();d.panels=[{x:400,y:0,id:'panel',landscape:false}];
  d.roof.regions=[{...tank,points:box(0,300,1000,10)}];
  const ray={x:0,y:-Math.SQRT1_2,z:Math.SQRT1_2};
  expect(shade(buildScene(d),ray)).toEqual([1]);
  expect(shade(buildScene(d),ray,false)).toEqual([0]);
});
test('SC-10 keeps all 1538 modules and the original strings through a bounded preview',async()=>{
  const d=structuredClone(audit[9]);
  const p=await run(d,{target:5});
  expect(p.review.existing).toHaveLength(1538);
  expect(p.slots.length).toBeLessThanOrEqual(5);
  expect(p.checks).toBeLessThanOrEqual(p.limit);
  expect(d).toEqual(audit[9]);
},30000);
test('SC-01 and SC-04 wiring fit compares tentative layouts without editing circuits',async()=>{
  for(const index of [0,3]){
    const d=structuredClone(audit[index]);d.strings=[];
    const p=await run(d,{target:1});
    const fit=await wiringFit(d,p);
    expect(fit.error).toBeUndefined();
    expect(fit.connectedCount).toBeGreaterThan(0);
    expect(fit.metres).toBeGreaterThan(0);
    expect(fit.total).toBe(d.panels.length+p.slots.length);
    expect(d.strings).toHaveLength(0);
  }
});
test('connected estimate excludes unwired DC and leaves the full simulation gate intact',async()=>{
  const d=drawing(),weather=example();
  d.panels=[{id:'a',x:0,y:0,landscape:false},{id:'b',x:200,y:0,landscape:false}];
  d.inverters=[{id:'inv',x:900,y:0}];
  d.strings=[{id:'s',name:'A',inverter:'inv',mppt:1,port:1,panels:['b']}];
  const ac=await connectedPreview(d,weather);
  expect(ac).toBeGreaterThan(0);
  expect(ac).toBeCloseTo((await estimate(d,weather)).ac/2,6);
  const flow={series:true,cables:false,feeder:false,demand:Array(24).fill(0)};
  await expect(estimate(d,{...weather,flow})).rejects.toThrow(/every panel/);
  expect(await connectedPreview({...d,strings:[]},weather)).toBe(0);
  d.strings[0].panels=['a','b'];
  expect(await connectedPreview(d,weather)).toBeCloseTo((await estimate(d,{...weather,flow})).ac,6);
});
test('prefer higher connected energy, then shorter leads, never guess missing energy',()=>{
  const a={connectedCount:20,energy:4500,metres:80},b={...a,energy:4600,metres:110};
  expect(preferred([a,b])).toBe(1);
  expect(preferred([a,{...b,energy:4500}])).toBe(0);
  expect(preferred([a,a])).toBeUndefined();
  expect(preferred([a,{error:'Check optimizer'}])).toBeUndefined();
});
test('shortest rectilinear path around a tank respects margin plus buffer',()=>{
  const d=drawing();d.roof.regions=[{...tank,margin:20}];
  const zones=routeZones(d,10),a={x:100,y:400},b={x:900,y:400};
  expect(zones[0]).toEqual({name:'Tank',left:370,right:630,top:170,bottom:730});
  const path=[a,...detour(a,b,zones,box(0,0,1000,800)),b];
  let cm=0;
  for(let i=1;i<path.length;i++){
    const p=path[i-1],q=path[i];
    expect(enters(p,q,zones[0])).toBe(false);
    expect(p.x===q.x||p.y===q.y).toBe(true);
    cm+=Math.hypot(p.x-q.x,p.y-q.y);
  }
  expect(cm).toBe(800+2*230);
  expect(enters({x:0,y:0},{x:1000,y:800},zones[0])).toBe(true);
});
test('a blocked endpoint, a full-width exclusion, or budget exhaustion leaves no proposed detour',()=>{
  const d=drawing(),a={x:100,y:400},b={x:900,y:400},boundary=box(0,0,1000,800);
  d.roof.exclusions=[box(400,0,100,800)];d.roof.clearance=5;
  const zones=routeZones(d,0);
  expect(detour(a,b,zones,boundary)).toBeUndefined();
  expect(detour({x:450,y:10},b,zones,[])).toBeUndefined();
  expect(detour(a,b,[],boundary,{left:0})).toBeUndefined();
});
test('walkway detours stay inside a concave roof, even when the shorter path leaves the building',()=>{
  const d=drawing(),a={x:100,y:400},b={x:900,y:400};
  d.roof.regions=[{...tank,kind:'Walkway',points:box(420,430,180,70)}];
  const outline=[{x:0,y:0},{x:300,y:0},{x:300,y:450},{x:700,y:450},{x:700,y:0},{x:1000,y:0},{x:1000,y:800},{x:0,y:800}];
  const path=detour(a,b,routeZones(d,10),outline);
  expect(Math.max(...path.map(p=>p.y))).toBe(510);
});
test('route comparison preserves manual bends and unselected circuits until explicit replacement',()=>{
  const d=drawing();d.roof.regions=[tank];d.inverters=[{id:'inv',x:850,y:400}];
  d.panels=[{x:50,y:200,landscape:false,id:'a'},{x:50,y:500,landscape:false,id:'b'}];
  d.strings=d.panels.map((p,i)=>({id:'s'+i,panels:[p.id],inverter:'inv',mppt:i+1,name:p.id,port:1,positive:[{x:500,y:400}]}));
  const find=replace=>routeChoices(d,['s0'],replace,10).options.find(x=>x.label==='Avoid obstacles');
  expect(find(false).next.strings[0].positive).toEqual([{x:500,y:400}]);
  const trial=find(true);
  expect(trial.next.strings[1]).toBe(d.strings[1]);
  expect(trial.conflicts).toEqual([]);
  expect(d.strings[0].positive).toEqual([{x:500,y:400}]);
});
