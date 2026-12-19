import {test,expect} from 'vitest';
import {equipment} from '../../apps/api/src/projects/catalog.ts';
import {duplicateModel,ratingsFor} from '../../apps/api/src/projects/catalog-links.ts';
import {extract,variants} from '../../apps/web/src/projects/datasheet/extract.ts';
import {equipmentValues} from '../../apps/web/src/projects/specifications.ts';
const lines=(...rows)=>rows.map((line,i)=>({line,page:i<4?1:2,y:i/25}));
const identity={manufacturer:'Module Works',model:'SW-60.2',source:'PDF'};

test('one module column, source page, unit and separate temperature coefficients',()=>{
  const rows=lines('Manufacturer: Module Works','Module Type SW-600 SW-620 SW-650','Maximum Power (Pmax) W 600 620 650',
    'Dimensions (L × W × H) 2382 × 1134 × 30 mm','Open Circuit Voltage (Voc) 49.28 49.65 50.28 V',
    'Short Circuit Current (Isc) 16.3 16.4 16.44 A','Temperature Coefficient of Voc -0.25 %/°C',
    'Temperature Coefficient of Isc +0.045 %/°C','Temperature Coefficient of Pmax -0.29 %/°C','Maximum System Voltage 1500 V',
    'Product warranty 15 years','30 years linear performance warranty','Module Efficiency (%) 20.8 21.9 22.7');
  const picks=variants(rows);
  expect(picks.map(m=>m.name)).toEqual(['SW-600','SW-620','SW-650']);
  const h=extract('module',rows,picks[2]);
  expect(h.voc).toMatchObject({value:'50.28',page:2});
  expect(h.vmpCoeff).toBeUndefined();
  expect(Object.fromEntries(Object.entries(h).map(([k,v])=>[k,v.value]))).toMatchObject({manufacturer:'Module Works',
    model:'SW-650',watts:'650',widthMm:'1134',heightMm:'2382',depthMm:'30',iscCoeff:'0.045',vocCoeff:'-0.25',
    powerCoeff:'-0.29',systemV:'1500',warrantyYears:'15',performanceYears:'30',efficiency:'22.7'});
  expect(extract('module',lines('Maximum power W 12 34')).watts).toBeUndefined();
  const dual=lines('Model SW-600 SW-650','STC NMOT STC NMOT','Max power W 600 451 650 487');
  expect(extract('module',dual,variants(dual)[1]).watts.value).toBe('650');
});
test('hybrid ratings are separate from PV inputs and omitted when non-hybrid',()=>{
  const data=extract('inverter',lines('Hybrid inverter','Rated AC output power (W) 10000','MPPT voltage range 160 - 950 V',
    'Battery voltage range 160 - 600 V','Number of MPPTs 2','String inputs per MPPT 2 + 1','Max input current per MPPT 24 A',
    'Max short-circuit current 32 A','Max charge current 25 A','Max discharge current 30 A'));
  expect(Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.value]))).toMatchObject({acKw:'10',minMppt:'160',maxMppt:'950',
    batteryMinV:'160',batteryMaxV:'600',trackers:'2',mpptInputs:'2 / 1',maxImp:'24',maxIsc:'32',chargeA:'25',dischargeA:'30'});
  const f=new FormData();
  f.set('hybrid','no');f.set('chargeA','50');f.set('mpptInputs','1');
  expect(equipmentValues(f,'inverter')).not.toHaveProperty('chargeA');
  f.set('hybrid','yes');
  expect(equipmentValues(f,'inverter')).toMatchObject({chargeA:50,hybrid:true});
});
test('manufacturer model duplicate detection is revision-aware and separates product variants',()=>{
  const data={...identity,kind:'Battery',capacity:5,usableKwh:4.5,chemistry:'LFP',cycles:5000};
  expect(equipment.parse(data)).toEqual(data);
  expect(equipment.safeParse({...data,usableKwh:8}).success).toBe(false);
  const rows=[{id:'one',version:1,data:{...data,model:'Old'}},{id:'one',version:2,data}];
  expect(duplicateModel({...data,model:' SW 60.2 ',manufacturer:'moduleworks'},'new',rows)).toBe(true);
  expect(duplicateModel({...data,model:'SW602'},'new',rows)).toBe(false);
  expect(duplicateModel(data,'one',rows)).toBe(false);
  expect(duplicateModel({...data,model:'Old'},'new',rows)).toBe(false);
  for(const kind of ['SPD','Breaker','Fuse','Isolator','Optimizer']){
    const spec=equipment.parse({...identity,kind,volts:800,amps:50});
    expect(ratingsFor({data:spec})).toMatchObject({kind,volts:800,amps:50});
  }
  const cable=equipment.parse({...identity,kind:'Conductor',area:6,cores:1,material:'Copper',resistance:3.2,insulation:'XLPE',maxTempC:90});
  expect(ratingsFor({data:cable})).toMatchObject({area:6,resistance:3.2});
});
