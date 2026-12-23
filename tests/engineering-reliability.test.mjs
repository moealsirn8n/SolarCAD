import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {sizing,connectionConflict,severityOf} from '../apps/api/src/drawings/sizing.ts';
import {electricalReport} from '../apps/api/src/drawings/engineering.ts';
import {networkError} from '../apps/api/src/drawings/topology.ts';
import {equipment} from '../apps/api/src/projects/equipment-schema.ts';
import {propose} from '../apps/web/src/editor/electrical/proposal.ts';
import {extract} from '../apps/web/src/projects/datasheet/extract.ts';
import {replacePrimary} from '../apps/web/src/editor/electrical/replacement.ts';
import {shadeChecks} from '../apps/web/src/editor/electrical/checks.ts';

const raw=gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz'));
const drawings=JSON.parse(raw);
const sample=(index=0)=>structuredClone(drawings[index]);
const counts=[15,50,79,77,168,159,385,840,1270,1538];
const before=[15,34,79,77,168,108,385,738,1270,1368];
test('unmodified 4475108 audit fixture archive',()=>{
  expect(createHash('sha256').update(raw).digest('hex')).toBe('5565f4091edc1b185ed086f149ab5fdb34400439113c16c2d43c586765abad22');
});
for(const [i,d] of drawings.entries())test(d.name+' preserves reserved circuits and can wire the complete audited plant',()=>{
  const total=counts[i],watts=[650,595,630,650,595,630,650,595,630,650][i];
  const frozen=JSON.stringify(d);
  const saved=sizing(d);
  expect(saved.capacity.installedDc).toBeCloseTo(total*watts/1000,7);
  expect(saved.capacity.connectedDc).toBeCloseTo(before[i]*watts/1000,7);
  expect(saved.capacity.loose.length).toBe(total-before[i]);
  const keep=propose(d,[],18);
  for(const s of d.strings.filter(s=>s.inverter))expect(keep.next.strings.find(o=>o.id===s.id)).toEqual(s);
  const repaired=propose(d,[],18,{rebalance:true});
  expect(repaired.next.strings.map(s=>[s.id,s.panels])).toEqual(d.strings.map(s=>[s.id,s.panels]));
  const automatic=propose({...d,strings:[]});
  expect(automatic.review.capacity.connectedCount).toBe(total);
  expect(automatic.review.findings.filter(f=>f.level==='Limit')).toEqual([]);
  const clean=propose({...d,strings:[]},[],18);
  for(const plan of [clean,repaired]){
    const circuits=plan.next.strings;
    expect(plan.error).toBeFalsy();
    expect(circuits.length).toBe(Math.ceil(total/18));
    expect(new Set(circuits.flatMap(s=>s.panels)).size).toBe(total);
    expect(plan.review.capacity.connectedCount).toBe(total);
    expect(plan.review.capacity.completion).toBeCloseTo(100,7);
    expect(plan.review.findings.filter(f=>f.level==='Limit')).toEqual([]);
    for(const inv of d.inverters){
      const members=circuits.filter(s=>s.inverter===inv.id);
      expect(members.reduce((sum,s)=>sum+s.panels.length*watts,0)).toBeLessThanOrEqual(1000*d.ratings.maxKw);
      for(const t of d.engineering.trackers.filter(t=>t.inverter===inv.id)){
        const group=members.filter(s=>s.mppt===t.mppt);
        expect(new Set(group.map(s=>s.port??1)).size).toBe(group.length);
        expect(group.length).toBeLessThanOrEqual(t.ports);
        expect(new Set(group.map(s=>s.panels.length)).size).toBeLessThanOrEqual(1);
        expect(group.length*d.ratings.isc).toBeLessThanOrEqual(d.ratings.maxIsc);
        expect(group.length*d.ratings.imp).toBeLessThanOrEqual(d.ratings.maxImp);
      }
    }
    for(const row of plan.review.rows){
      const n=row.s.panels.length,r=d.ratings;
      expect(row.voc).toBeCloseTo(n*r.voc,7);
      expect(row.cold).toBeCloseTo(n*r.voc*(1-.2*r.vocCoeff),7);
      expect(row.hot).toBeCloseTo(n*r.vmp*(1+.45*r.vmpCoeff),7);
      expect(row.upper).toBeCloseTo(n*r.vmp*(1-.2*r.vmpCoeff),7);
    }
  }
  expect(JSON.stringify(d)).toBe(frozen);
},30000);

test('SC-01 independent voltage calculations and thermal boundaries',()=>{
  const d=sample(),r=sizing(d);
  expect(r.range).toMatchObject({min:6,max:20});
  for(const [k,v] of Object.entries({voc:754.2,vmp:623.7,cold:791.91,hot:533.8872,upper:663.6168}))
    expect(r.rows[0][k]).toBeCloseTo(v,6);
  for(const n of [5,6,20,21]){
    d.panels=sample(1).panels.slice(0,n);
    d.strings[0].panels=d.panels.map(p=>p.id);
    const issues=sizing(d).rows[0].issues;
    expect(issues.some(f=>f.text.includes('Hot Vmp'))).toBe(n===5);
    expect(issues.some(f=>f.text.includes('Cold Voc / inverter'))).toBe(n===21);
  }
});
test('E01 missing values cannot mask a 600 V module in either order',()=>{
  const d=sample();
  delete d.ratings.systemV;
  d.panels[0].variant={...d.ratings,id:'low',label:'Low',version:1,systemV:600};
  for(const cold of [true,false]){
    d.strings[0].panels.reverse();
    if(!cold)delete d.ratings.vocCoeff;
    const fs=sizing(d).findings;
    expect(fs.some(f=>f.text.includes('STC Voc / module')&&f.limit===600&&severityOf(f)==='Critical')).toBe(true);
    expect(fs.some(f=>f.text.includes('Cold Voc / module'))).toBe(cold);
    expect(fs.some(f=>severityOf(f)==='Not verified')).toBe(true);
  }
});
test('E02 independent STC screening of separate DC limits and exact boundary with missing thermal data',()=>{
  const d=sample();
  delete d.ratings.vocCoeff;
  d.ratings.maxV=600;
  d.strings[0].combiner={id:'b',input:1};
  d.engineering.combiners=[{id:'b',name:'Box',mode:'Separate',inputs:1,maxV:600,maxA:25,source:'Test'}];
  d.engineering.equipment=['DC isolator','Surge protection'].map((kind,i)=>({kind,name:'Device '+i,quantity:1,circuit:'DC',volts:600,amps:30,source:'Test'}));
  const fs=electricalReport(d).findings;
  for(const name of ['Box','Device 0','Device 1','inverter']){
    const fail=fs.find(f=>f.text.includes(name)&&f.text.includes('STC Voc')&&f.level==='Limit');
    expect(fail?.actual).toBeCloseTo(754.20);
    expect(fail?.limit).toBe(600);
  }
  d.ratings.voc=40;
  const exact=electricalReport(d).findings;
  expect(exact.filter(f=>f.text.includes('STC Voc')&&f.level==='Limit')).toHaveLength(0);
  expect(exact.some(f=>f.text.includes('Box')&&f.level==='Missing')).toBe(true);
});
function pair(){
  const d=sample(1);
  d.strings[1].mppt=1;d.strings[1].port=2;
  return d;
}
test('17+17 beside independent 16 is valid. Shared 17+16 is rejected, even for reassignment',()=>{
  const d=pair();
  d.strings[2].inverter=d.inverters[0].id;d.strings[2].mppt=2;
  expect(sizing(d).findings.some(f=>f.blockConnection)).toBe(false);
  const next=structuredClone(d);
  next.strings[1].mppt=2;
  expect(connectionConflict(d,next)?.text).toContain('Equal panel counts');
  expect(connectionConflict(next,d)).toBeUndefined();
  const shade=new Map(d.strings[0].panels.map(id=>[id,.8]));
  expect(shadeChecks(sizing(d),shade)[0].text).toContain('80.0');
});
test('tracker totals and individual physical connectors are independent, including a shared combiner output',()=>{
  const d=pair();
  Object.assign(d.engineering.trackers[0],{maxImp:32,maxIsc:36,inputImp:[20,16],inputIsc:[24,18]});
  const r=sizing(d),issues=r.inverters[0].inputs[0].issues;
  expect(issues.find(f=>f.limit===32)?.actual).toBeCloseTo(34.06);
  expect(issues.find(f=>f.limit===36)?.actual).toBeCloseTo(36.16);
  expect(issues.filter(f=>f.text.includes('Input A2')).map(f=>f.level)).toEqual(['Review','Limit']);
  expect(issues.some(f=>f.text.includes('Input A1'))).toBe(false);
  d.engineering.combiners=[{id:'b',name:'Bus',mode:'Combined',inputs:2,maxV:1000,maxA:44,source:'Test'}];
  d.strings.slice(0,2).forEach((s,i)=>{s.combiner={id:'b',input:i+1};s.port=1;});
  expect(sizing(d).findings.find(f=>f.text.includes('Input A1 isc'))?.actual).toBeCloseTo(36.16);
  expect(propose(d,[],18,{rebalance:true}).next.strings.slice(0,2)).toEqual(d.strings.slice(0,2));
});
test('different revisions require review, unlike technology and electrical characteristics prevent sharing',()=>{
  const d=pair();
  d.equipment={trackers:2,technology:'TOPCon'};
  const alt={...d.ratings,id:'other',label:'Other',version:2,technology:'TOPCon'};
  for(const p of d.panels)if(d.strings[0].panels.includes(p.id))p.variant=alt;
  expect(sizing(d).findings.some(f=>f.text.includes('model or revision'))).toBe(true);
  alt.technology='HJT';
  expect(sizing(d).findings.some(f=>f.blockConnection)).toBe(true);
  alt.technology='TOPCon';alt.vmp=33;
  expect(sizing(d).findings.some(f=>f.blockConnection)).toBe(true);
});
test('optimizer profiles require vendor evidence and do not reuse standard parallel or raw DC output rules',()=>{
  const d=pair();
  d.strings[1].panels.pop();
  d.equipment={trackers:2,pvDesign:'Optimizer',minSeries:12,maxSeries:25,seriesKw:12,unequalAllowed:'Yes',ruleSource:'Test profile'};
  const f=sizing(d).findings;
  expect(f.some(i=>i.blockConnection)).toBe(false);
  expect(f.some(i=>i.level==='Missing'&&i.text.includes('Optimizer'))).toBe(true);
  expect(propose({...d,strings:[]}).review.capacity.connectedCount).toBe(0);
  d.equipment.unequalAllowed='No';
  expect(sizing(d).findings.some(i=>i.blockConnection)).toBe(true);
});
const hybrid={kind:'inverter',model:'Hybrid',manufacturer:'Test',source:'Test only',hybrid:true,trackers:3,mpptInputs:[2,2,1],
  mpptImp:[36,25,18],mpptIsc:[44,35,20],maxImp:18,maxIsc:20,inputImp:[19,19,18,18,17],inputIsc:[22],
  maxV:1000,minMppt:180,maxMppt:900,startupV:250,maxKw:40,acKw:30,batteryMinV:40,batteryMaxV:60,chargeA:100};
test('hybrid replacement distinguishes A1/A2, B1/B2, C1 and recalculates without editing circuits',()=>{
  expect(equipment.safeParse(hybrid).success).toBe(true);
  expect(equipment.safeParse({...hybrid,inputImp:[1,2]}).success).toBe(false);
  const d=sample(1);d.engineering.trackers=[];
  const update=data=>replacePrimary(d,undefined,{id:'test',version:1,data});
  const next=update(hybrid),r=sizing(next);
  expect(r.inverters[0].inputs.map(t=>t.limit.sockets.map(p=>p.name))).toEqual([['A1','A2'],['B1','B2'],['C1']]);
  expect(r.inverters[0].inputs.map(t=>t.limit.maxImp)).toEqual([36,25,18]);
  expect(r.inverters[0].inputs[2].limit.sockets[0].imp).toBe(17);
  expect(next.strings).toEqual(d.strings);
  expect(sizing(update({...hybrid,maxV:600})).findings.some(f=>f.text.includes('STC Voc / inverter'))).toBe(true);
  const bad=structuredClone(next);bad.strings[0].mppt=3;bad.strings[0].port=2;
  expect(networkError(bad)).toBeTruthy();
  expect(propose({...next,strings:[]},[],18).review.capacity.connectedCount).toBe(50);
});
test('single independent hybrid MPPT cannot accept unequal parallel strings or overload physical sockets',()=>{
  const d=sample(1);d.strings=[];d.engineering.trackers=[];
  const data={...hybrid,trackers:1,mpptInputs:[2],mpptImp:[36],mpptIsc:[44],maxImp:36,maxIsc:44,inputImp:[19]};
  const next=replacePrimary(d,undefined,{id:'single',version:1,data});
  const plan=propose(next,[],18);
  expect(plan.review.capacity.connectedCount).toBe(36);
  expect(plan.review.capacity.loose.length).toBe(14);
  next.equipment.inputImp=[16];
  expect(propose(next,[],18).review.capacity.connectedCount).toBe(0);
});
test('hybrid datasheet fields keep battery, PV startup, PV operating range and socket current separate',()=>{
  const lines=['Hybrid inverter','Battery voltage range 40-60 V','Maximum battery charging current 100 A','PV input',
    'Startup voltage 210 V','Maximum input voltage 1000 V','MPPT voltage range 180-900 V','Max current per physical input 17 A',
    'Maximum short circuit current per connector 22 A','No. of MPPTs / strings per MPPT 3 / 2+2+1'];
  const h=extract('inverter',lines.map(line=>({page:1,line})));
  for(const [key,v] of Object.entries({batteryMinV:40,batteryMaxV:60,startupV:210,minMppt:180,maxMppt:900,maxV:1000,inputImp:17,inputIsc:22,mpptInputs:'2 / 2 / 1'}))
    expect(h[key]?.value,key).toBe(String(v));
  expect(h.maxImp).toBeUndefined();
});
test('E07 counts watts by variant and distinguishes disconnected, free, and active inverters',()=>{
  const d=sample(1);
  const last=d.strings[2].panels.pop(),p=d.panels.find(p=>p.id===last);
  p.variant={...d.ratings,watts:650,id:'x',version:1};
  d.inverters.push({id:'idle'});
  const c=electricalReport(d).capacity;
  expect(c.connectedAc).toBe(40);expect(c.installedAc).toBe(80);
  expect(c.unassignedDc).toBe(.65);expect(c.disconnectedDc).toBeCloseTo(15*.595);
  expect(c.connectedDc).toBeCloseTo(20.23);
  expect(c.installedDc).toBeCloseTo(20.23+15*.595+.65);
  expect(c.completion).toBeCloseTo(100*20.23/c.installedDc);
});
test('solar conditions are independent of unlabelled battery/charger lines and AC input limits',()=>{
  const lines=['Battery input','Maximum input voltage 58 V','Startup voltage 42 V','Max input current 80 A',
    'AC Charger Mode','Max input voltage 245 V','PV input','Maximum input voltage 980 V','Startup voltage 250 V','Max operating input current 24 A / 25 A / 15 A'];
  const h=extract('inverter',lines.map(line=>({page:1,line})));
  expect(h.maxV.value).toBe('980');
  expect(h.startupV.value).toBe('250');
  expect(h.maxImp.value).toBe('24 / 25 / 15');
});
test('scheduled DC ceiling informs new strings while battery and AC voltage stay separate',()=>{
  const d=sample();
  d.strings=[];
  d.engineering.equipment=[{kind:'Battery',volts:48,circuit:'DC'},{kind:'AC protection',volts:230},{kind:'DC isolator',volts:600}];
  const plan=propose(d);
  expect(plan.review.rows.map(r=>r.n)).toEqual([8,7]);
  expect(plan.review.capacity.connectedCount).toBe(15);
  expect(plan.review.rows.every(r=>r.cold<=600)).toBe(true);
});
test('MPPT operating range, startup, maximum PV capacity and documented ratio are independent',()=>{
  const d=sample();
  d.equipment={trackers:2,startupV:800,maxRatio:.9,ruleSource:'Synthetic restriction'};
  Object.assign(d.ratings,{maxKw:9,minMppt:550,maxMppt:650});
  const findings=sizing(d).findings;
  for(const [label,expected] of [['Hot Vmp',533.8872],['Cold Vmp',663.6168],['Startup Voc',754.2],['DC/AC',.975],['PV rating',9.75]])
    expect(findings.find(f=>f.text.includes(label))?.actual,label).toBeCloseTo(expected,5);
  expect(propose({...d,strings:[]}).review.capacity.connectedCount).toBe(0);
});
test('opposing directions prevent automatic sharing and produce an explicit warning on saved strings',()=>{
  const d=pair();
  for(const p of d.panels)p.inclination={tilt:15,reverse:d.strings[0].panels.includes(p.id)};
  expect(sizing(d).findings.some(f=>f.text.includes('Different mounting orientations'))).toBe(true);
  d.strings[1].inverter=null;delete d.strings[1].port;
  const plan=propose(d,[],18);
  expect(plan.next.strings[1].mppt).toBe(2);
});
