// Locked reference values and derivations are in docs/phase-15c.md.
// The expected numbers do not call the implementation or read generated snapshots.
import assert from 'node:assert/strict';
import {test} from 'vitest';
import {initialDrawing} from '../../apps/web/src/editor/model.ts';
import {newEngineering,feedId} from '../../apps/api/src/drawings/topology.ts';
import {electricalReport} from '../../apps/api/src/drawings/engineering.ts';
import {estimate} from '../../apps/api/src/drawings/yield.ts';
import {diagram,blankSheet} from '../../apps/api/src/drawings/diagram.ts';
import {engineering,production} from '../../apps/web/src/reports/sections.ts';

function example(){
  const d=initialDrawing();
  d.panels=d.panels.slice(0,20);
  d.ratings={watts:400,voc:50,vmp:40,imp:10,isc:11,vocCoeff:-0.25,vmpCoeff:-0.3,systemV:1000,
    maxV:550,acKw:8,minMppt:320,maxMppt:450,maxImp:20,maxIsc:22,maxKw:9};
  d.climate={coldC:-5,hotC:65};
  const e=d.engineering={...newEngineering(),basis:'Synthetic',phases:3,acV:400,pf:1};
  e.trackers=[{inverter:d.inverters[0].id,mppt:1,ports:2,source:'Synthetic'}];
  e.conductors=[{id:crypto.randomUUID(),name:'Test',material:'Copper',area:6,alpha:.004,resistance:4,amps:30,source:'Synthetic'}];
  d.strings.forEach((s,i)=>{
    s.panels=d.panels.slice(10*i,10*i+10).map(p=>p.id);
    s.mppt=1;s.port=i+1;
    e.routes.push({feed:feedId(s),length:25,temperature:70,factor:.8,source:'Synthetic',method:'Tray',
      maxDrop:1,designA:14,protection:16,reason:''});
  });
  return d;
}
function close(value,expected){
  assert.ok(Number.isFinite(value)&&Math.abs(value-expected)<=1e-6,expected+' expected, received '+value);
}
test('15C · independent string, feeder, tracker boundary and conductor values',()=>{
  const d=example(),r=electricalReport(d);
  for(const s of r.strings){
    close(s.cold,537.5);close(s.hot,352);close(s.upper,436);close(s.power,4);
  }
  close(r.ac.acA,11.547005384);
  const t=r.trackers[0].inputs[0];
  close(t.imp,20);close(t.isc,22);
  assert.ok(!r.findings.some(f=>f.level==='Limit'));
  close(r.routes[0].applied.ampacity,24);close(r.routes[0].applied.drop,2.4);close(r.routes[0].applied.percent,.6);
  close(r.bom.find(b=>b.unit==='m').quantity,100);
  d.ratings.maxIsc=21.99;
  assert.ok(electricalReport(d).findings.some(f=>f.level==='Limit'&&f.text.includes('21.99')));
  delete d.ratings.vmpCoeff;
  assert.equal(electricalReport(d).strings[0].hot,undefined);
});
test('15C · the SLD, cable schedule and report identify both parallel ports',()=>{
  const d=example(),r=electricalReport(d),g=diagram(d,blankSheet(d));
  const table=engineering(r,false).find(t=>t.title==='Strings');
  assert.equal(g.wires.length,2);
  d.strings.forEach((s,i)=>{
    const wire=g.wires.find(w=>w.from===s.id);
    assert.equal(wire.to,d.inverters[0].id);
    assert.equal(wire.label,'INV-1 / MPPT 1 P'+(i+1));
    assert.ok(r.routes[i].label.endsWith('MPPT 1 · P'+(i+1)));
    assert.deepEqual(table.rows[i].slice(0,5),[s.name,'INV-1',1,i+1,10]);
    [500,537.5,352,10,11].forEach((value,j)=>close(table.rows[i][5+j],value));
  });
  assert.equal(r.approval.status,'Blocked');
});
test('15C · flat diffuse annual yield, wired energy balance and monthly report totals',async()=>{
  const d=example();
  for(const wired of [false,true]){
    const inputs={year:2026,latitude:0,longitude:0,timezone:'UTC',source:'Constant diffuse test',
      weather:Array.from({length:12},()=>({ghi:4,diffuse:100,cell:35})),gamma:-.4,loss:10,
      efficiency:95,ac:8,albedo:0,obstacles:false,
      flow:wired?{cables:false,feeder:false,series:false,demand:Array(24).fill(0)}:undefined};
    const result=await estimate(d,inputs);
    close(result.poa,1460);close(result.dc,10091.52);close(result.ac,9586.944);
    close(result.clipping,0);close(result.shadeLoss,0);close(result.pr,.8208);
    if(wired){close(result.flow.total.exported,9586.944);close(result.flow.total.conversion,504.576);}
    const table=production({name:'15C',inputs,result}).find(t=>t.title==='Monthly production');
    close(table.rows.reduce((n,row)=>n+row[3],0),9586.944);
    assert.match(result.scope,/Preliminary/);
  }
});
