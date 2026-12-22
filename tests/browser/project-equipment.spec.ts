import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';
import type {Model} from '../../apps/api/src/catalog';

async function setup(page:Page){
  const models:Model[]=(await (await page.request.get('/api/v1/catalog')).json()).models;
  const module=models.find(m=>m.data.kind==='module')!.data;
  const inverter=models.find(m=>m.data.kind==='inverter')!.data;
  const put=async(path:string,data:object)=>{
    const response=await page.request.put('/api/v1/'+path,{data});
    expect(response.status(),await response.text()).toBe(200);
  };
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const picker=page.getByRole('dialog',{name:'Project Equipment'});
  const choose=(name:string)=>picker.getByRole('button',{name,exact:true});
  const sidebar=page.getByRole('region',{name:'Project Equipment'});
  return {models,module,inverter,put,button,picker,choose,sidebar};
}

const jinko={kind:'module',manufacturer:'Jinko',model:'66HL4M-BDV',source:'Test fixture',widthMm:1134,heightMm:2382,
  watts:650,voc:50.28,vmp:41.58,imp:15.64,isc:16.44,systemV:1500,vocCoeff:-.25,iscCoeff:.045};

test('apply Jinko 650 W alone with an empty inverter library, reload and lay out eight panels',async({page})=>{
  const {models,put,button,picker,choose,sidebar}=await setup(page);
  // The full release suite leaves retired and historical shared revisions in the catalog.
  // Availability changes are valid only on the latest, active revision of each model.
  const latest=new Map<string,Model>();
  for(const m of models){
    if(m.data.kind!=='module'&&m.data.kind!=='inverter')continue;
    if(m.version>(latest.get(m.id)?.version??0))latest.set(m.id,m);
  }
  for(const m of latest.values()){
    if(!m.retired)await put('catalog/'+m.id+'/availability',{version:m.version,retired:true});
  }
  const mod=randomUUID(),host=randomUUID(),id=randomUUID(),path='drawings/'+id;
  await put('catalog/'+mod,{version:0,data:jinko});
  const strings=[1,2].map(mppt=>({id:randomUUID(),name:'String '+mppt,panels:[],inverter:host,mppt}));
  await put(path,{version:0,drawing:{name:'Empty roof',panels:[],strings,inverters:[{id:host,x:1080,y:330}]}});
  await page.goto('/designs/'+id+'/layout');
  await button('Change panel').click();
  await expect(choose('Apply equipment')).toBeDisabled();
  await expect(picker.locator('.pe-result')).toHaveCount(1);
  await choose('Select Jinko 66HL4M-BDV R1').click();
  await picker.getByText(/Engineering impact/).click();
  await expect(picker.getByRole('table',{name:'Engineering comparison'})).toContainText('Primary modules per string');
  await expect(sidebar).toContainText('Reference module');
  await expect(choose('Inverter')).toContainText('Reference inverter · 10 kW');
  await expect(picker).toContainText('Your current inverter stays unchanged');
  await choose('Keep current panel').click();
  await expect(choose('Apply equipment')).toBeDisabled();
  await choose('Select Jinko 66HL4M-BDV R1').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('650 W · R1');
  await expect(sidebar).toContainText('Reference inverter');
  await button('Undo').click();
  await expect(sidebar).toContainText('500 W');
  await button('Redo').click();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  await page.reload();
  await expect(sidebar).toContainText('Jinko 66HL4M-BDV');
  await expect(sidebar).toContainText('Reference inverter');
  await button('Panel array').click();
  await expect(page.locator('.array-card:visible').first()).toContainText('Jinko 66HL4M-BDV · 650 W');
  await button('Apply array').click();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v3')).toBeVisible();
  const saved=(await (await page.request.get('/api/v1/'+path)).json()).drawing;
  expect(saved.equipment).toEqual({module:{id:mod,version:1,label:'Jinko 66HL4M-BDV'},trackers:2});
  expect(saved.ratings).toMatchObject({watts:650,acKw:10,maxV:1000});
  expect(saved.panels).toHaveLength(8);
  for(const panel of saved.panels)expect(panel.footprint).toEqual({widthMm:1134,heightMm:2382});
  expect(saved.strings).toEqual(strings);
  const report=await (await page.request.get('/api/v1/'+path+'/engineering')).json();
  expect(report.ratings.watts).toBe(650);
  expect(report.trackers[0].inputs).toHaveLength(2);
  for(const patch of [{equipment:{trackers:2}},{equipment:{...saved.equipment,trackers:3}},
      {equipment:{...saved.equipment,mpptInputs:[2,2]}},{ratings:{...saved.ratings,watts:501}}]){
    const invalid=await page.request.put('/api/v1/drawings/'+randomUUID(),{data:{version:0,drawing:{...saved,...patch}}});
    expect(invalid.status()).toBe(400);
  }
});

test('the reference layout explains why 24 Jinko panels do not fit, and an inverter can change independently',async({page})=>{
  const {inverter,put,button,picker,choose,sidebar}=await setup(page);
  await put('catalog/'+randomUUID(),{version:0,data:jinko});
  const inv=randomUUID();
  await put('catalog/'+inv,{version:0,data:{...inverter,model:'Solo',trackers:3,mpptInputs:[2,2,1]}});
  await page.goto('/');
  await button('Change panel').click();
  await choose('Select Jinko 66HL4M-BDV R1').click();
  await expect(picker.getByRole('region',{name:'Panel fit preview'})).toContainText('15 panels fit on current roof');
  await picker.getByLabel('Auto-arrange panels').check();
  await expect(picker.getByRole('alert')).toContainText('Expand the roof to keep all 24 panels');
  await expect(choose('Apply equipment')).toBeDisabled();
  await expect(sidebar).toContainText('500 W');
  await choose('Keep current panel').click();
  await choose('Inverter').click();
  await choose('Select SolarCAD Solo R1').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('3 MPPT');
  await expect(sidebar).toContainText('Reference module');
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  const saved=(await (await page.request.get('/api/v1/drawings/'+new URL(page.url()).pathname.split('/')[2])).json()).drawing;
  expect(saved.equipment.module).toBeUndefined();
  expect(saved.equipment.inverter.id).toBe(inv);
  expect(saved.panels).toHaveLength(24);
  expect(saved.strings.map((s:{mppt:number})=>s.mppt)).toEqual([1,2]);
  expect(saved.ratings.watts).toBe(500);
  await page.reload();
  await expect(sidebar).toContainText('SolarCAD Solo');
  await expect(sidebar).toContainText('Reference module');
});

test('a panel-only replacement retains manual inverter ratings, legacy input profiles and routed wires',async({page})=>{
  const {put,button,choose,sidebar}=await setup(page);
  const id=randomUUID(),inv=randomUUID(),mod=randomUUID(),path='drawings/'+id;
  const strings=[{id:randomUUID(),name:'East circuit',panels:[mod],inverter:inv,mppt:1,port:2,negative:[{x:73,y:102}]}];
  const trackers=[{mppt:1,inverter:inv,ports:2,source:'Fixture'}];
  const manual={acKw:17,maxV:999,minMppt:170,maxMppt:900,maxKw:21,maxImp:24,maxIsc:30};
  await put(path,{version:0,drawing:{
    name:'Manual',panels:[{id:mod,x:100,y:100,landscape:false}],inverters:[{id:inv,x:720,y:270}],strings,
    ratings:{watts:510,voc:49,vmp:41,imp:13,isc:14,vmpCoeff:-.2,...manual},
    engineering:{schema:1,revision:1,trackers,equipment:[],routes:[],conductors:[],combiners:[]}
  }});
  await put('catalog/'+randomUUID(),{version:0,data:jinko});
  await page.goto('/designs/'+id+'/layout');
  await button('All tools').click();
  await button('Change panel').click();
  await choose('Select Jinko 66HL4M-BDV R1').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('Manual inverter');
  await expect(sidebar).toContainText('17 kW');
  await expect(page.locator('.array-card:visible').first()).toContainText('Jinko 66HL4M-BDV · 650 W');
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const saved=(await (await page.request.get('/api/v1/'+path)).json()).drawing;
  expect(saved.ratings).toMatchObject({...manual,watts:650});
  expect(saved.ratings.vmpCoeff).toBeUndefined();
  expect(saved.panels[0]).toMatchObject({id:mod,x:100,y:100,footprint:{widthMm:1134,heightMm:2382}});
  expect(saved.strings).toEqual(strings);
  expect(saved.engineering.trackers).toEqual(trackers);
  await page.reload();
  await expect(sidebar).toContainText('17 kW');
  await button('Change inverter').click();
  await choose('Select SolarCAD I10 R1').click();
  await choose('Apply equipment').click();
  await expect(page.getByRole('dialog',{name:'Project Equipment'}).getByRole('alert')).toContainText('Input unavailable');
});

test('choose a panel and inverter by their thumbnails, reject lost trackers, undo and save',async({page})=>{
  const {module,inverter,put,button,picker,choose,sidebar}=await setup(page);
  const id=randomUUID(),path='drawings/'+id,host=randomUUID();
  const panels=[100,300].map(x=>({id:randomUUID(),x,y:100,landscape:false}));
  const strings=panels.map((p,i)=>({id:randomUUID(),name:'String '+(i+1),panels:[p.id],inverter:host,mppt:i+1}));
  await put(path,{version:0,drawing:{name:'East',panels,strings,inverters:[{id:host,x:800,y:300}]}});
  await page.goto('/designs/'+id+'/layout');
  await expect(button('Change panel')).toBeEnabled();
  const content=(await page.screenshot({clip:{x:0,y:0,width:120,height:60}})).toString('base64');
  const publish=async(id:string,data:object,name:string,version=0)=>put('catalog/'+id,{version,data,media:{thumbnail:{name,content}}});
  const mod=randomUUID(),inv=randomUUID();
  const data={...module,manufacturer:'Sunny Works',model:'M-650',watts:650,widthMm:1134,heightMm:2382};
  await publish(mod,data,'pv.png');
  await publish(inv,{...inverter,manufacturer:'North',model:'Grid X',trackers:4,mpptInputs:[1,2,3,1],acKw:13,maxImp:16,maxIsc:24,mpptImp:[16,25,32,16],mpptIsc:[24,32,40,24]},'inv.png');
  await publish(randomUUID(),{...inverter,manufacturer:'North',model:'Single',acKw:13,trackers:1,mpptInputs:[1]},'single.png');
  await button('Change panel').click();
  await picker.getByLabel('Search equipment').fill('unknown model');
  await expect(picker.getByText(/No matching models/)).toBeVisible();
  await choose('Clear filters').click();
  await picker.getByLabel('Power').selectOption('500');
  await picker.getByLabel('Manufacturer').selectOption('Sunny Works');
  await expect(picker.getByLabel('Power')).toHaveValue('');
  await expect(picker.getByLabel('Power').locator('option')).toHaveText(['All','650 W']);
  await picker.getByLabel('Power').selectOption('650');
  await picker.getByLabel('Library',{exact:true}).selectOption('Private');
  await picker.getByLabel('Search equipment').fill('m-650 sunny 650W');
  await expect(picker.locator('.pe-result')).toHaveCount(1);
  await expect(picker.getByAltText('pv.png')).toBeVisible();
  await choose('Select Sunny Works M-650 R1').click();
  await choose('Inverter').click();
  await picker.getByLabel('Manufacturer').selectOption('North');
  await expect(picker.getByLabel('Power').locator('option')).toHaveText(['All','13 kW']);
  await picker.getByLabel('MPPT count').selectOption('1');
  await choose('Select North Single R1').click();
  await choose('Apply equipment').click();
  await expect(picker.getByRole('alert')).toContainText('Reassign affected strings');
  await expect(sidebar).toContainText('Reference module');
  await picker.getByLabel('MPPT count').selectOption('4');
  await expect(picker.getByAltText('inv.png')).toBeVisible();
  await choose('Select North Grid X R1').click();
  await choose('Apply equipment').click();
  await expect(picker).toHaveCount(0);
  await expect(sidebar).toContainText('Sunny Works M-650');
  await expect(sidebar).toContainText('4 MPPT');
  await expect(sidebar.getByAltText('pv.png')).toBeVisible();
  await expect(sidebar.getByAltText('inv.png')).toBeVisible();
  await button('Undo').click();
  await expect(sidebar).toContainText('Reference module');
  await button('Redo').click();
  await expect(sidebar).toContainText('North Grid X');
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const saved=(await (await page.request.get('/api/v1/'+path)).json()).drawing;
  expect(saved.equipment.module.id).toBe(mod);
  expect(saved.equipment.inverter.id).toBe(inv);
  expect(saved.equipment.mpptInputs).toEqual([1,2,3,1]);
  expect(saved.equipment.mpptImp).toEqual([16,25,32,16]);
  expect(saved.equipment.mpptIsc).toEqual([24,32,40,24]);
  expect(saved.panels[0].footprint).toEqual({widthMm:1134,heightMm:2382});
  expect(saved.strings).toMatchObject(strings);
  await publish(mod,{...data,watts:660},'new.png',1);
  await page.reload();
  await expect(sidebar.getByAltText('pv.png')).toBeVisible();
  await expect(sidebar).toContainText('650 W · R1');
  await button('All tools').click();
  await button('Change panel').click();
  await expect(choose('Select Sunny Works M-650 R1')).toHaveAttribute('aria-pressed','true');
  await choose('Select Sunny Works M-650 R2').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('660 W · R2');
  await expect(sidebar).toContainText('North Grid X');
  await expect(sidebar.getByAltText('new.png')).toBeVisible();
  await button('Change inverter').click();
  await choose('Select North Single R1').click();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(sidebar).toContainText('North Grid X');
});

test('equipment selection respects panel overlap, catalog refresh, pending layouts and narrow screens',async({page})=>{
  const {module,put,button,picker,choose,sidebar}=await setup(page);
  await page.goto('/designer?blank');
  await button('Change inverter').click();
  await choose('Select SolarCAD I10 R1').click();
  await choose('PV module').click();
  await choose('Select SolarCAD P500 R1').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('SolarCAD P500');
  await button('Panel array').click();
  await button('Change panel').click();
  await choose('Cancel').click();
  await button('Apply array').click();
  await button('Change panel').click();
  const data={...module,manufacturer:'Studio',model:'Wide',widthMm:1250};
  await put('catalog/'+randomUUID(),{version:0,data});
  await choose('Refresh').click();
  await choose('Select Studio Wide R1').click();
  const arrange=picker.getByLabel('Auto-arrange panels');
  await expect(arrange).not.toBeChecked();
  await expect(picker.getByText('Keep current arrangement')).toBeVisible();
  await expect(picker.getByRole('alert')).toContainText(/frame|overlap|roof/);
  await expect(choose('Apply equipment')).toBeEnabled();
  await arrange.check();
  await expect(picker.getByText(/Rearrange 8/)).toBeVisible();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('Studio Wide');
  await button('Undo').click();
  await expect(sidebar).toContainText('SolarCAD P500');
  await page.setViewportSize({width:390,height:844});
  await page.keyboard.press('Control+k');
  await page.getByLabel('Find command').fill('project equipment');
  await page.keyboard.press('Enter');
  await expect(choose('Select Studio Wide R1')).toBeVisible();
  expect(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
  await choose('Cancel').click();
});

test('equipment picker preserves the drawing when the library is offline or inputs are occupied',async({page,context})=>{
  const {put,inverter,button,picker,choose,sidebar}=await setup(page);
  const id=randomUUID(),inv=randomUUID(),module=randomUUID();
  const path='drawings/'+id;
  await put(path,{version:0,drawing:{
    name:'Workshop',panels:[{id:module,x:100,y:100,landscape:false}],inverters:[{id:inv,x:720,y:270}],
    strings:[{id:randomUUID(),name:'East circuit',panels:[module],inverter:inv,mppt:1,port:2}],
    engineering:{schema:1,revision:1,trackers:[{mppt:1,inverter:inv,ports:2,source:'Fixture'}],equipment:[],routes:[],conductors:[],combiners:[]}
  }});
  await put('catalog/'+randomUUID(),{version:0,data:{...inverter,model:'Multi',trackers:2,mpptInputs:[2,2]}});
  await page.goto('/designs/'+id+'/layout');
  await page.route('**/api/v1/catalog',route=>route.fulfill({status:503,body:'{}'}));
  await button('Change panel').click();
  await expect(picker.getByRole('alert')).toContainText('library unavailable');
  await page.unroute('**/api/v1/catalog');
  await choose('Refresh').click();
  await choose('Select SolarCAD P500 R1').click();
  await choose('Inverter').click();
  await choose('Select SolarCAD I10 R1').click();
  await choose('Apply equipment').click();
  await expect(picker.getByRole('alert')).toContainText('Input unavailable');
  await expect(sidebar).toContainText('Reference inverter');
  await choose('Select SolarCAD Multi R1').click();
  await choose('Apply equipment').click();
  await expect(sidebar).toContainText('SolarCAD Multi');
  await button('File').click();
  await expect(button('Release lock')).toBeVisible();
  const other=await context.newPage();
  await other.goto(page.url());
  await expect(other.getByRole('button',{name:'Change panel'})).toBeDisabled();
  await other.close();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const saved=(await (await page.request.get('/api/v1/'+path)).json()).drawing;
  expect(saved.strings[0]).toMatchObject({inverter:inv,mppt:1,port:2});
});

test('six landscape Jinko panels auto-expand the rectangular roof only on placement',async({page})=>{
  const {put,button,picker,choose}=await setup(page);
  const path='drawings/'+randomUUID();
  await put('catalog/'+randomUUID(),{version:0,data:jinko});
  await put(path,{version:0,drawing:{name:'Small roof',panels:[],inverters:[],strings:[],roof:{width:365,height:565,setback:50}}});
  await page.setViewportSize({width:1360,height:820});
  await page.goto('/designs/'+path.split('/')[1]+'/layout');
  await button('All tools').click();
  await button('Change panel').click();
  await choose('Select Jinko 66HL4M-BDV R1').click();
  await expect(picker.getByRole('region',{name:'Panel fit preview'})).toContainText('Portrait 2 · Landscape 3');
  await choose('Apply equipment').click();
  const height=page.getByLabel('Roof height dimension',{exact:true});
  const width=page.getByLabel('Roof width dimension',{exact:true});
  await expect(height).toHaveText('5650 mm');
  await page.getByLabel('Grid rows').fill('6');
  await page.getByLabel('Grid columns').fill('1');
  await button('Landscape').click();
  await button('Generate grid').click();
  const review=page.locator('.array-review');
  await expect(review).toContainText('6 panels · 3.90 kWp');
  await expect(review).toContainText('3 of 6 fit now');
  await expect(height).toHaveText('8304 mm');
  if(process.env.SC_CAPTURE)await page.screenshot({path:'.local/fit-tests/fit-grid.png'});
  const auto=page.getByLabel('Auto-expand roof');
  await auto.uncheck();
  await expect(height).toHaveText('5650 mm');
  await expect(button('Place panels')).toBeDisabled();
  await auto.check();
  await button('Cancel placement').click();
  await expect(height).toHaveText('5650 mm');
  await button('Generate grid').click();
  await button('Place panels').click();
  await expect(height).toHaveText('8304 mm');
  await expect(width).toHaveText('3650 mm');
  await expect(page.getByText('6 panels selected',{exact:true})).toBeVisible();
  await button('Undo').click();
  await expect(height).toHaveText('5650 mm');
  await expect(page.locator('[data-object]')).toHaveCount(0);
  await button('Redo').click();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  await page.reload();
  await expect(height).toHaveText('8304 mm');
  const saved=(await (await page.request.get('/api/v1/'+path)).json()).drawing;
  expect(saved.panels).toHaveLength(6);
  expect(saved.roof.width).toEqual(365);
  expect(saved.roof.height).toBeCloseTo(830.4,6);
  expect(saved.structures).toHaveLength(1);
  expect(saved.structures[0].h).toBeCloseTo(730.4,6);
  for(const panel of saved.panels)expect(panel).toMatchObject({structureId:saved.structures[0].id,landscape:true});
});

test('preview and expand for a model change without dropping wired modules',async({page})=>{
  const {put,button,picker,choose,sidebar}=await setup(page);
  await put('catalog/'+randomUUID(),{version:0,data:jinko});
  await page.setViewportSize({width:1380,height:850});
  await page.goto('/');
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  const path='/api/v1/drawings/'+new URL(page.url()).pathname.split('/')[2];
  const before=(await (await page.request.get(path)).json()).drawing;
  await button('Change panel').click();
  await choose('Select Jinko 66HL4M-BDV R1').click();
  const fit=picker.getByRole('region',{name:'Panel fit preview'});
  await fit.getByLabel('Auto-arrange panels').check();
  await expect(fit).toContainText('Portrait 14 · Landscape 15');
  await expect(choose('Apply equipment')).toBeDisabled();
  if(process.env.SC_CAPTURE)await page.screenshot({path:'.local/fit-tests/fit-model.png'});
  await fit.getByLabel(/Expand roof to/).check();
  await expect(fit).toContainText('Rearrange 24');
  await expect(choose('Apply equipment')).toBeEnabled();
  await page.setViewportSize({width:390,height:844});
  expect(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
  if(process.env.SC_CAPTURE)await page.screenshot({path:'.local/fit-tests/fit-mobile.png'});
  await choose('Apply equipment').click();
  await page.setViewportSize({width:1380,height:850});
  await expect(sidebar).toContainText('650 W');
  await button('Undo').click();
  await expect(sidebar).toContainText('500 W');
  await button('Redo').click();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const saved=(await (await page.request.get(path)).json()).drawing;
  expect(saved.strings).toEqual(before.strings);
  expect(saved.panels.map((p:{id:string})=>p.id)).toEqual(before.panels.map((p:{id:string})=>p.id));
  expect(saved.roof.width*saved.roof.height).toBeGreaterThan(800000);
  await page.reload();
  await expect(sidebar).toContainText('Jinko 66HL4M-BDV');
});
