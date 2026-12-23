import {test,expect} from 'vitest';
import {equipment} from '../../apps/api/src/projects/catalog.ts';
import {duplicateModel,ratingsFor} from '../../apps/api/src/projects/catalog-links.ts';
import {extract,variants} from '../../apps/web/src/projects/datasheet/extract.ts';
import {equipmentValues} from '../../apps/web/src/projects/specifications.ts';
const lines=(...rows)=>rows.map((line,i)=>({line,page:i<4?1:2,y:i/25}));
const identity={manufacturer:'Module Works',model:'SW-60.2',source:'PDF'};

test('a photographed off-grid nameplate keeps AC, PV and battery readings separate',()=>{
  const rows=['Model: 12KL1','Product Type: Off-grid Solar Inverter','Inverter Mode','Rated Power: 12500VA/12000W',
    'DCInput: 48Vdc,230A(Max)','AC Output: 230Vac,50/60Hz,52.2A','AC Charger Mode','DC Output: 60Vdc',
    'Max.210A: Default 30A','Solar Charger Mode','Max. PV Input Power : 16000W','Nominal Voltage: 300Vvdc',
    'Min.Solar Voltage : 85Vvdc','Max.Solar Voltage : 500Vvdc','Max.Solar Current : 27A+27A']
    .map((line,y)=>({line,page:1,y:y/20,ocr:true}));
  const variantsFound=variants(rows,'inverter');
  expect(variantsFound.map(v=>v.name)).toEqual(['12KL1']);
  const hints=extract('inverter',rows,variantsFound[0]);
  expect(Object.fromEntries(Object.entries(hints).map(([key,h])=>[key,h.value]))).toEqual(
    {model:'12KL1',gridMode:'Off-grid',acKw:'12',maxKw:'16',maxV:'500',maxImp:'27 / 27'});
  expect(Object.values(hints).every(h=>h.uncertain)).toBe(true);
  expect(hints.maxV.y).toBe(rows[13].y);
});

test('scanned hybrid tables keep model columns, distinct PV and charge limits and merged ranges',()=>{
  const rows=['Model 3024SMH 3624SMH 11048MH','Rated power 3000W 3600W 11000W','Photovoltaic 3600W 4500W 12000W',
    'Peak Power 6000VA 7200VA 22000VA','Battery Voltage 24Vdc 24Vdc 48Vdc','PV Charging Mode MPPT MPPT Dual MPPT',
    'MAX PV Input Power 5000W 6500W 2*5500W','MPPT Tracking Range 60~500Vdc 90~500Vdc',
    'PV max input current 18A 27A 18A/18A','Max. PV charging current 70A 80A 90A',
    'Max charging current 100A 120A 150A'].map((line,i)=>({line,page:1,y:i/20,ocr:true}));
  rows[0].words=['3024SMH','3624SMH','11048MH'].map((text,i)=>({text,x:.4+i*.2}));
  rows[7].words=[{text:'60~500Vdc',x:.5},{text:'90~500Vdc',x:.8}];
  const models=variants(rows,'inverter');
  expect(models.map(m=>m.name)).toEqual(['3024SMH','3624SMH','11048MH']);
  const fields=models.map(m=>extract('inverter',rows,m));
  expect(fields.map(h=>h.acKw.value)).toEqual(['3','3.6','11']);
  expect(fields.map(h=>h.minMppt.value)).toEqual(['60','60','90']);
  expect(fields.map(h=>h.maxImp.value)).toEqual(['18','27','18 / 18']);
  expect(fields[2].maxKw.value).toBe('11');
  expect(fields[0].chargeA.value).toBe('100');
  expect(fields[0].maxIsc).toBeUndefined();
  expect(Object.values(fields[2]).every(h=>h.uncertain)).toBe(true);
});

test('an efficiency lower bound is not an exact rating and imperial equivalents are not metric values',()=>{
  const rows=lines('Inverter Efficiency (Peak) >92%', 'Machine Weight / NW. 13 kg (28.66 lbs)',
    'No. of MPPT Tracker / Strings 1 / 1');
  const h=extract('inverter',rows);
  expect(h.efficiency).toBeUndefined();
  expect(h.weightKg.value).toBe('13');
  expect(h.mpptInputs.value).toBe('1');
  expect(h.trackers.value).toBe('1');
});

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

test('Solplanet ASW LT-G2 Pro keeps the six headers, split rows and each MPPT limit',async()=>{
  const {columns,prepare}=await import('../../apps/web/src/projects/datasheet/batch.ts');
  const {sizing}=await import('../../apps/api/src/drawings/sizing.ts');
  const kws=[8,10,12,15,17,20];
  const rows=lines('solplanet.net','ASW ASW ASW ASW ASW ASW','Technical Datasheet',
    '8K-LT-G2 Pro 10K-LT-G2 Pro 12K-LT-G2 Pro 15K-LT-G2 Pro 17K-LT-G2 Pro 20K-LT-G2 Pro',
    '12000 Wp 15000 Wp 18000 Wp 22500 Wp 25500 Wp 30000 Wp','Max. PV array power','STC STC STC STC STC STC',
    'Max. input voltage 1100 V','MPP voltage range / rated input voltage 150 V to 1000 V / 630 V','Min. input voltage 125 V',
    'Max. operating input current 20A / 16 A 20A / 16 A 32 A / 20 A 32 A / 20 A 32 A / 32 A 32 A / 32 A',
    'Max. short circuit current 30 A / 25 A 30 A / 25 A 48 A / 30 A 48 A / 30 A 48 A / 48 A 48 A / 48 A',
    'No. of independent MPPT inputs /','2 / A:1;B:1 2 / A:1;B:1 2 / A:2;B:1 2/A:2;B:1 2 / A:2;B:2 2 / A:2;B:2','strings per MPPT input',
    'Rated power 8000 W 10000 W 12000 W 15000 W 17000 W 20000 W',
    'Max. apparent AC power 8800VA 11000VA 13200VA 16500VA 18700VA 22000VA','Max. efficiency / European efficiency 98.6 % / 98.2 %',
    'Dimensions (W / H / D) 503 / 435 / 183 mm','Weight 17.3 kg 17.3 kg 17.3 kg 17.3 kg 18.6 kg 18.6 kg');
  const sheet={source:'datasheet',manufacturer:'',existing:new Map()};
  const cols=columns(sheet,'inverter',false,rows,variants(rows,'inverter'));
  expect(cols).toHaveLength(6);
  const prepared=prepare(sheet,'inverter',false,cols);
  for(const [i,kw] of kws.entries()){
    expect(prepared[i].errors).toEqual({});
    expect(prepared[i].data).toMatchObject({manufacturer:'Solplanet',model:'ASW'+kw+'K-LT-G2 Pro',acKw:kw,maxKw:kw*1.5,
      efficiency:98.6,trackers:2,mpptInputs:i<2?[1,1]:i<4?[2,1]:[2,2],mpptImp:i<2?[20,16]:i<4?[32,20]:[32,32],
      mpptIsc:i<2?[30,25]:i<4?[48,30]:[48,48],maxV:1100,minMppt:150,maxMppt:1000,weightKg:i<4?17.3:18.6});
  }
  const data=prepared[2].data;
  expect(equipment.safeParse({...data,mpptImp:[32]}).success).toBe(false);
  const inputs=sizing({ratings:data,panels:[],structures:[],strings:[],inverters:[{id:'x'}],equipment:data}).inverters[0].inputs;
  expect(inputs.map(i=>[i.limit.maxImp,i.limit.maxIsc])).toEqual([[32,48],[20,30]]);
});

test('LONGi LR7 keeps STC pairs and rejoins the split 650M model',()=>{
  const rows=lines('LONGi','Electrical Characteristics STC: AM1.5 NOCT: AM1.5',
    'Module Type LR7-72HVH-630M LR7-72HVH-635M LR7-72HVH-640M LR7-72HVH-645M LR7-72HVH -650M',
    'Testing Condition STC NOCT STC NOCT STC NOCT STC NOCT STC NOCT',
    'Maximum Power (Pmax/W) 630 480 635 483 640 487 645 491 650 495',
    'Open Circuit Voltage (Voc/V) 53.50 50.84 53.60 50.94 53.70 51.04 53.80 51.13 53.90 51.23',
    'Short Circuit Current (Isc/A) 14.97 12.02 15.05 12.09 15.13 12.15 15.21 12.22 15.29 12.28',
    'Voltage at Maximum Power (Vmp/V) 44.16 41.96 44.26 42.06 44.36 42.15 44.46 42.25 44.56 42.35',
    'Current at Maximum Power (Imp/A) 14.27 11.44 14.35 11.50 14.43 11.56 14.51 11.63 14.59 11.69',
    'Module Efficiency(%) 23.3 23.5 23.7 23.9 24.1','Temperature Coefficient of Pmax -0.260%/°C');
  const models=variants(rows,'module');
  expect(models.map(m=>m.name)).toEqual([630,635,640,645,650].map(n=>'LR7-72HVH-'+n+'M'));
  expect(models.map(m=>{
    const h=extract('module',rows,m);
    expect(h.vmpCoeff).toBeUndefined();
    return ['watts','voc','vmp','imp','isc','efficiency'].map(k=>+h[k].value);
  })).toEqual([[630,53.5,44.16,14.27,14.97,23.3],[635,53.6,44.26,14.35,15.05,23.5],
    [640,53.7,44.36,14.43,15.13,23.7],[645,53.8,44.46,14.51,15.21,23.9],[650,53.9,44.56,14.59,15.29,24.1]]);
});

test('Jinko ignores BNPI, chart ticks, dimension tolerances and pallet sizes',()=>{
  const rows=lines('JKM625-650N-66HL4M-BDV-Z4C3-EN','Width: ±2mm','Dimensions 2382×1134×30mm','Pallet Dimensions 2396×1110×1251mm',
    'Specifications (STC)','Maximum Power - Pmax [Wp]* 625 630 635 640 645 650','Maximum Power Current - Imp [A] 15.29 15.36 15.43 15.50 15.57 15.64',
    'Temperature Coefficient of Voc -0.25 %/°C 1000 W/m','Temperature Coefficient of Vmp -0.28 %/°C',
    'Specifications (BNPI)','Maximum Power - Pmax [Wp]* 690 696 701 707 712 717','Maximum Power Current - Imp [A] 16.88 16.94 17.03 17.10 17.17 17.24');
  const models=variants(rows,'module');
  expect(models).toHaveLength(6);
  const h=extract('module',rows,models[5]);
  expect([h.model.value,h.imp.value,h.vocCoeff.value,h.widthMm.value,h.vmpCoeff.value]).toEqual(['JKM650N-66HL4M-BDV','15.64','-0.25','1134','-0.28']);
});
