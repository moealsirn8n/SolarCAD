import {test,expect} from 'vitest';
import {initialDrawing,uid} from '../../apps/web/src/editor/model.ts';
import {put,removeCabinet,disconnect,reroute} from '../../apps/web/src/editor/electrical/cabinets.ts';
import {networkError,newEngineering,acFeed,pruneNetwork} from '../../apps/api/src/drawings/topology.ts';
import {validateSave} from '../../apps/api/src/drawings/validation.ts';
import {diagram,blankSheet} from '../../apps/api/src/drawings/diagram.ts';
import {cabinetPaths} from '../../apps/api/src/drawings/plan-geometry.ts';
import {sizing,thermalKey} from '../../apps/api/src/drawings/sizing.ts';
import {electricalReport} from '../../apps/api/src/drawings/engineering.ts';

function fixture(combined=true){
  let d=initialDrawing();
  const inverter=d.inverters[0].id;
  const board={id:uid(),name:'Board A',ways:2,volts:400,amps:10,source:'test',position:{x:750,y:510},inlets:[{inverter,way:1}]};
  const box={id:uid(),name:'Box A',inputs:2,mode:combined?'Combined':'Separate',source:'test',position:{x:760,y:100}};
  d.engineering={...newEngineering(),acV:400,pf:1,phases:3};
  d.strings=d.strings.map((s,i)=>({...s,mppt:combined?1:i+1,combiner:{id:box.id,input:i+1}}));
  d=put(put(d,box),board);
  return {d,board,box,feed:acFeed(board.id,inverter)};
}
const save=drawing=>validateSave({drawing,version:0}).drawing;
test('shared bus and separate outputs keep distinct paths, loads and SLD wires',()=>{
  for(const shared of [true,false]){
    const {d,board,box,feed}=fixture(shared);
    const doc=save(reroute(d,feed,[{x:840,y:500}]));
    const routes=cabinetPaths(doc);
    expect(routes.filter(r=>r.cabinet===box.id)).toHaveLength(shared?1:2);
    expect(routes.find(r=>r.feed===feed).points[1]).toEqual({x:840,y:500});
    const sheet=diagram(doc,blankSheet(doc));
    expect(sheet.wires).toHaveLength(shared?4:5);
    expect(sheet.wires.some(w=>w.id===feed)).toBe(true);
    const report=electricalReport(doc);
    expect(report.boards[0].current).toBeCloseTo(10000/(400*Math.sqrt(3)));
    expect(report.boards[0].id).toBe(board.id);
    expect(report.findings.some(f=>f.level==='Limit'&&f.text.includes('Board A'))).toBe(true);
    expect(report.combiners[0].isc).toBe(shared?28:14);
  }
});
test('reject duplicate AC outputs, repeated ways and inputs, orphaned references and routes',()=>{
  const {d,board}=fixture();
  const second={...d.inverters[0],id:uid()};
  d.inverters.push(second);
  const another={...board,id:uid(),name:'Board B'};
  expect(networkError(put(d,another))).toContain('already assigned');
  expect(networkError(put(d,{...board,inlets:[...board.inlets,{inverter:second.id,way:1}]}))).toContain('available way');
  expect(()=>save({...d,engineering:{...d.engineering,boards:[{...board,inlets:[{inverter:uid(),way:2}]}]}})).toThrow();
  expect(()=>save({...d,engineering:{...d.engineering,runs:[{feed:'missing',points:[{x:1,y:2}]}]}})).toThrow();
  d.strings[1].combiner.input=1;
  expect(()=>save(d)).toThrow();
});
test('disconnect, delete and inverter removal prune only affected cable routes',()=>{
  const {d,board,box,feed}=fixture();
  const output=cabinetPaths(d).find(r=>!r.ac).feed;
  const bend=[{x:50,y:50}];
  const both=reroute(reroute(d,feed,bend),output,bend);
  expect(save(disconnect(both,box,1)).engineering.runs).toHaveLength(2);
  const removed=save(removeCabinet(both,box));
  expect(removed.strings).toHaveLength(2);
  expect(removed.engineering.runs.map(v=>v.feed)).toEqual([feed]);
  expect(save(removeCabinet(removed,board)).engineering.runs).toEqual([]);
  const pruned=pruneNetwork({...both,inverters:[],strings:both.strings.map(s=>({...s,inverter:null}))});
  expect(save(pruned).engineering.boards[0].inlets).toEqual([]);
  expect(pruned.engineering.runs).toEqual([]);
});
test('thermal calculations require explicit inputs and preserve supplied ratings',()=>{
  const d=initialDrawing();
  expect(sizing(d).rows[0].cold).toBeUndefined();
  d.climate={coldC:-10,hotC:70};
  const supplement={model:thermalKey(d),source:'test',vocCoeff:-.28};
  d.engineering={...newEngineering(),thermal:[supplement]};
  const partial=sizing(save(d)).rows[0];
  expect(partial.cold).toBeCloseTo(645.624);
  expect(partial.hot).toBeUndefined();
  supplement.vmpCoeff=-.35;
  for(const row of sizing(save(d)).rows)expect(row.hot).toBeCloseTo(414.51);
  d.ratings={...sizing(initialDrawing()).r,vocCoeff:-.2};
  expect(sizing(d).rows[0].hot).toBeUndefined();
  supplement.model=thermalKey(d);
  expect(sizing(d).rows[0].cold).toBeCloseTo(588*1.07);
  expect(sizing(d).rows[0].hot).toBeCloseTo(414.51);
  supplement.source=' ';
  expect(()=>save(d)).toThrow();
});
