import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,test} from './authenticated';

test.use({ribbon:'full'});
test('Screen a complete branch, protection, DB, earth and LV survey, undo and reopen',async({page},info)=>{
  test.setTimeout(80000);page.setDefaultTimeout(6500);
  await page.setViewportSize({width:1460,height:960});
  const d=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')).toString())[0];
  const board=randomUUID(),inverter=d.inverters[0].id,source='Training only';
  const feed='ac/'+board+'/'+inverter;
  Object.assign(d.engineering,{acV:400,phases:3,pf:1,delivery:'Solar DB',boards:[{id:board,role:'Solar DB',name:'Solar DB',ways:4,position:{x:0,y:0},source,
    volts:400,amps:100,solarBreaker:25,inlets:[{inverter,way:1}]}],
    equipment:[{id:randomUUID(),kind:'Breaker',circuit:'AC',name:'Q1',feed,volts:415,amps:25,quantity:1,source}],
    conductors:[{id:randomUUID(),name:'Cu 6',area:6,material:'Copper',source,amps:40,resistance:3,alpha:.004}]});
  const id=randomUUID(),path='/api/v1/drawings/'+id;
  const res=await page.request.put(path,{data:{version:0,drawing:d}});
  expect(res.status(),await res.text()).toBe(200);
  await page.goto('/designs/'+id+'/layout');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const desk=page.locator('dialog.eng'),panel=desk.locator('.inst');
  const step=(name:string)=>panel.getByRole('button',{name,exact:true}).click();
  const field=(name:string)=>['Circuit','Correction','Cable entry','Interface protection'].includes(name)?panel.getByRole('combobox',{name,exact:true}):panel.getByLabel(name,{exact:true});
  const fill=async(data:Record<string,string|number>)=>{
    for(const [key,value] of Object.entries(data))await field(key).fill(String(value));
  };
  const shot=(n:number)=>page.screenshot({path:info.outputPath('install-'+n+'.png')});
  const start=()=>page.locator('.rb-track').getByRole('button',{name:'Cable sizing',exact:true}).click();
  await button('Electrical').click();
  await expect(page.locator('.rb-track')).toContainText('Cable sizing');
  await shot(1);
  await start();
  await fill({'Max output per unit (A)':18,'Max output per unit (kW)':10,'Source / revision':source,'AC rise or drop (%)':2,'DC drop (%)':2});
  await expect(panel).toContainText('18 A');
  await shot(2);
  await step('Cables');
  await field('Circuit').selectOption(feed);
  await fill({'One-way length (m)':25,'Conductor temp (°C)':70,'Installation method':'Tray','Protection (A)':25,
    'Segment limit (%)':1,'Cable X (Ω/km)':.08,'Cable basis / source':source});
  await field('Correction').selectOption('split');
  await fill({'Ambient factor':.9,'Grouping factor':.8,'Other factor':1});
  await expect(panel).toContainText('28.8 A');
  await expect(panel).toContainText('0.701 %');
  await shot(3);
  await step('Protection');
  await fill({'Utilization category':'A','Required type':'A','Poles':4,'Required poles':4,'Fault level (kA)':12,'Breaking capacity (kA)':10,
    'Coordination study':source,'Source / revision':source});
  await expect(panel).toContainText('exceeds 10 kA by 2 kA');
  await shot(4);
  await fill({'Breaking capacity (kA)':15});
  await step('Boards');await step('Add component');
  await fill({'Part':'Q1','Width':72,'Height':90,'Depth':80,'Between rails':20,'Duct each side':30,'Bend allowance':50,'Terminal space':50,
    'Door clearance':30,'Spare rail (%)':25,'Usable width':240,'Usable height':300,'Usable depth':140,'Assembly source':source});
  await field('Cable entry').selectOption('bottom');
  await expect(panel).toContainText('150 × 190 × 110 mm');
  await shot(5);
  await step('Earthing');
  await field('Circuit').selectOption(feed);
  await fill({'Earthing system':'Example','PE fault current (A)':1150,'Clearing time (s)':.25,'Material k':115,'Minimum PE (mm²)':4,'Selected PE (mm²)':6,
    'Min. bond (mm²)':6,'Selected bond (mm²)':6,'Design / test source':source});
  await expect(panel).toContainText('5 mm²');await shot(6);
  await step('DEWA');await step('Enable LV screen');
  await fill({'Approved TCL':150,'Excluded load':0,'Existing generation':0,'Existing inverters':0,'Connection point cap':120,'Approval reference':source});
  await field('Interface protection').selectOption('integrated');
  await expect(panel).toContainText('137.5 kW');
  await expect(panel).toContainText('Integrated may be eligible');
  await shot(7);
  expect((await (await page.request.get(path)).json()).drawing.engineering.installation).toBeUndefined();
  await step('Apply to drawing');
  await expect(panel.getByRole('button',{name:'Apply to drawing'})).toBeDisabled();
  await desk.getByRole('button',{name:'Close',exact:true}).click();
  await button('Undo').click();await start();
  await expect(field('Max output per unit (A)')).toHaveValue('');
  await desk.getByRole('button',{name:'Close',exact:true}).click();
  await button('Redo').click();
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
  await button('Save drawing').click();expect((await saved).status()).toBe(200);
  const after=(await (await page.request.get(path)).json()).drawing;
  expect(after.strings).toEqual(d.strings);
  expect(after.engineering.installation.branches[0].corrections.grouping).toBe(.8);
  await page.reload();await button('Electrical').click();await start();
  await expect(field('Max output per unit (A)')).toHaveValue('18');
  await step('Cables');await field('Circuit').selectOption(feed);
  await expect(panel).toContainText('0.701 %');
  await shot(8);
  await desk.getByRole('button',{name:'Close',exact:true}).click();
  await button('Analysis').click();
  await page.getByRole('combobox',{name:'Simulation model'}).selectOption('wired');
  await page.getByLabel('AC feeder loss').check();
  await page.getByLabel('AC circuit losses').check();
  await expect(page.getByLabel('AC feeder loss')).not.toBeChecked();
  await shot(9);
  await button('Run simulation').click();
  await expect(page.getByText(/Site energy balance/)).toBeVisible({timeout:15000});
  const [run]=await (await page.request.get(path+'/analysis')).json();
  expect(run.result.flow.total.acWire).toBeGreaterThan(0);
});
test('Advanced ribbon offers cable sizing without changing the drawing on discard',async({page})=>{
  const d=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')).toString())[0];
  const path='/api/v1/drawings/'+randomUUID();
  const saved=await page.request.put(path,{data:{version:0,drawing:d}});
  expect(saved.status()).toBe(200);
  const before=(await (await page.request.get(path)).json()).drawing;
  await page.goto(path.replace('/api/v1/drawings/','/designs/')+'/layout');
  await page.getByRole('combobox',{name:'Designer workspace'}).selectOption('Advanced');
  await page.getByRole('button',{name:'2D Layout',exact:true}).click();
  await page.getByRole('navigation',{name:'Ribbon'}).getByRole('button',{name:'Electrical',exact:true}).click();
  await page.locator('.rb-track').getByRole('button',{name:'Cable sizing',exact:true}).click();
  const dialog=page.locator('dialog.eng');
  await dialog.getByLabel('Max output per unit (A)').fill('16');
  await expect(dialog).toContainText('Live preview');
  await dialog.getByRole('button',{name:'Discard',exact:true}).click();
  await expect(dialog.getByLabel('Max output per unit (A)')).toHaveValue('');
  await expect(dialog.getByRole('button',{name:'Apply to drawing'})).toBeDisabled();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  expect((await (await page.request.get(path)).json()).drawing).toEqual(before);
});
