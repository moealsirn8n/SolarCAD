import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';

async function sheet(page:Page){
  const doc=await page.context().newPage();
  await doc.setContent(`<style>body{font:16px Arial;margin:48px}section{break-before:page}tr{height:44px}td{width:150px}td:first-child{width:320px}</style>
    <h1>Solar panel series</h1><p>Manufacturer: Demo Energy</p>
    <canvas width="210" height="260"></canvas>
    <p>Dimensions (L x W x H) 2382 x 1134 x 30 mm</p><p>Product warranty 15 years</p>
    <section><table>
    <tr><td>Model</td><td>DE-600</td><td>DE-650</td></tr>
    <tr><td>Maximum power (W)</td><td>600</td><td>650</td></tr>
    <tr><td>Open circuit voltage (Voc)</td><td>49.3</td><td>50.28</td></tr>
    <tr><td>Maximum power voltage (Vmp)</td><td>40.3</td><td>41.58</td></tr>
    <tr><td>Maximum power current (Imp)</td><td>14.5</td><td>15.64</td></tr>
    <tr><td>Short circuit current (Isc)</td><td>15.1</td><td>16.44</td></tr>
    <tr><td>Module efficiency (%)</td><td>20.9</td><td>22.7</td></tr></table>
    <p>Maximum system voltage 1500 V</p><p>Temperature coefficient of Voc -0.25 %/°C</p>
    <p>Temperature coefficient of Isc +0.045 %/°C</p></section>`);
  await doc.evaluate(()=>{
    const el=document.querySelector('canvas')!,g=el.getContext('2d')!;
    g.fillStyle='#285489';g.fillRect(0,0,210,260);
    g.fillStyle='#eee';for(let i=1;i<6;i++)g.fillRect(35*i,0,2,260);
    const img=new Image();img.src=el.toDataURL();el.replaceWith(img);
    return img.decode();
  });
  const buffer=await doc.pdf({format:'A4',printBackground:true});await doc.close();
  return {name:'demo.pdf',mimeType:'application/pdf',buffer};
}

test('compare PDF columns, inspect source, review photo and save only selected specifications',async({page},info)=>{
  await page.setViewportSize({width:1420,height:930});
  await page.goto('/catalog');
  const file=await sheet(page);
  await page.getByLabel('Datasheet file').setInputFiles(file);
  await page.getByRole('button',{name:'Review datasheet'}).click();
  const d=page.getByRole('dialog',{name:'Review datasheet'});
  const field=(name:string)=>d.getByLabel(name,{exact:true});
  await d.getByRole('combobox',{name:'Datasheet model'}).selectOption({label:'DE-650'});
  await expect(field('Power (W)')).toHaveValue('650');
  await expect(field('Voc (V)')).toHaveValue('50.28');
  await expect(field('Vmp (V)')).toHaveValue('41.58');
  await expect(field('Imp (A)')).toHaveValue('15.64');
  await field('Show Voc (V) source').click();
  await expect(d.getByText('Page 2 / 2')).toBeVisible();
  await expect(d.locator('.eq-page i')).toBeVisible();
  await d.getByRole('button',{name:'Select clear values'}).click();
  await field('Product warranty (years)').fill('12');
  await field('Use Width (mm)').check();await field('Use Height (mm)').check();
  await field('Use Max system voltage (V DC)').check();
  await field('Use Voc (%/°C)').check();
  await field('Use image 1 from page 1').click();
  await expect(d.locator('.eq-page canvas')).toBeVisible();
  await page.screenshot({path:info.outputPath('review.png')});
  await d.getByRole('button',{name:'Apply to form'}).click();
  await expect(page.locator('input[name=watts]')).toHaveValue('650');
  await expect(page.locator('input[name=vmpCoeff]')).toHaveValue('');
  await expect(page.getByAltText('New thumbnail')).toBeVisible();
  await page.getByRole('button',{name:'Publish model'}).click();
  await expect(page.locator('.eq-detail')).toContainText('Demo Energy DE-650');
  const saved=(await (await page.request.get('/api/v1/catalog')).json()).models.find((m:any)=>m.data.model==='DE-650');
  expect(saved.data).toMatchObject({watts:650,efficiency:22.7,warrantyYears:12,sourcePages:{watts:2,manufacturer:1,thumbnail:1}});
  await page.getByRole('button',{name:'Review datasheet'}).click();
  await expect(d.getByRole('combobox',{name:'Datasheet model'})).toBeVisible();
  await page.keyboard.press('Escape');await expect(d).toHaveCount(0);
  await page.goto('/catalog');
  await page.getByLabel('Manufacturer',{exact:true}).fill('demoenergy');
  await page.getByLabel('Model',{exact:true}).fill('DE 650');
  await expect(page.locator('.eq-match')).toContainText('Duplicate model');
  await expect(page.locator('input[name=model]')).toHaveJSProperty('willValidate',true);
});

test('hybrid and non-hybrid choices are distinct and battery fields follow the selection',async({page})=>{
  await page.goto('/catalog');
  const category=page.getByRole('combobox',{name:'Category',exact:true});
  await category.selectOption({label:'Hybrid inverter'});
  await page.getByLabel('Battery min (V)',{exact:true}).fill('100');
  await category.selectOption({label:'Non-hybrid inverter'});
  await expect(page.getByLabel('Battery min (V)')).toHaveCount(0);
  await category.selectOption({label:'Hybrid inverter'});
  await page.locator('select[name="trackers"]').selectOption('1');
  await page.locator('input[name="mpptInputs"]').fill('2');
  for(const [k,v] of Object.entries({manufacturer:'Demo',model:'Hybrid XX',acKw:10,maxV:1000,minMppt:200,maxMppt:850,maxImp:16,maxIsc:20,maxKw:15,batteryMaxV:500,chargeA:35}))
    await page.locator('input[name="'+k+'"]').fill(String(v));
  await page.getByRole('button',{name:'Publish model'}).click();
  await expect(page.locator('.eq-detail')).toContainText('Hybrid inverter');
  await expect(page.getByLabel('Battery min (V)',{exact:true})).toHaveValue('100');
  await page.goto('/catalog');
  const filter=page.getByLabel('Filter by type');
  await filter.selectOption('hybrid');await expect(page.getByRole('article',{name:'Demo Hybrid XX'})).toHaveCount(1);
  await filter.selectOption('non-hybrid');await expect(page.getByRole('article',{name:'Demo Hybrid XX'})).toHaveCount(0);
});

test('Publish extra categories, reject duplicate writes and preserve private revisions',async({page})=>{
  const specs=[
    {kind:'Battery',capacity:8,usableKwh:7.3,chemistry:'LFP',chargeA:25},
    {kind:'Optimizer',maxInputA:16,efficiency:98},
    {kind:'Breaker',circuit:'AC',interruptKa:15,poles:3},
    {kind:'Fuse',deviceClass:'gPV',circuit:'DC'},
    {kind:'Isolator',circuit:'DC',poles:2},
    {kind:'SPD',circuit:'AC',surgeKa:24,protectionKv:1.5},
    {kind:'Conductor',material:'Copper',area:6,cores:1,insulation:'XLPE',resistance:3,alpha:.004}
  ];
  const create=async(spec:object)=>page.request.put('/api/v1/catalog/'+randomUUID(),{data:{data:spec,version:0}});
  for(const spec of specs){
    const data={...spec,manufacturer:'Solar fixture',model:'MP-19',volts:500,amps:20,source:'Fixture'};
    const saved=await create(data);
    expect(saved.status(),await saved.text()).toBe(200);
    expect((await create({...data,model:'mp 19'})).status()).toBe(409);
  }
  await page.goto('/catalog');
  for(const spec of specs){
    await page.getByLabel('Filter by type').selectOption(spec.kind);
    const card=page.getByRole('article',{name:'Solar fixture MP-19'});
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(spec.kind);
  }
});

test('edit and publish just the selected panel, keeping changes when switching review modes',async({page})=>{
  await page.goto('/catalog');
  await page.getByLabel('Datasheet file').setInputFiles(await sheet(page));
  await page.getByRole('button',{name:'Review datasheet'}).click();
  const d=page.getByRole('dialog',{name:'Review datasheet'});
  await d.getByLabel('Include DE-600').uncheck();
  await d.getByLabel('DE-650 Product warranty (years)').fill('12');
  await d.getByLabel('DE-650 Voc (V)').fill('10');
  await expect(d.getByLabel('I checked the selected ratings')).toBeDisabled();
  await d.getByLabel('DE-650 Voc (V)').fill('50.28');
  await d.getByRole('combobox',{name:'Datasheet model'}).selectOption({label:'DE-600'});
  await d.getByRole('button',{name:'Back to comparison'}).click();
  await expect(d.getByLabel('DE-650 Product warranty (years)')).toHaveValue('12');
  await d.getByLabel('I checked the selected ratings').check();
  await d.getByRole('button',{name:'Add 1 to private library'}).click();
  await expect(d.getByRole('status')).toContainText('1 added');
  await d.getByRole('button',{name:'Done'}).click();
  const privateModels=(await (await page.request.get('/api/v1/catalog')).json()).models.filter((m:any)=>!m.global);
  expect(privateModels).toHaveLength(1);
  expect(privateModels[0].data).toMatchObject({model:'DE-650',watts:650,warrantyYears:12,sourcePages:{voc:2}});
  expect(privateModels[0].data.sourcePages.warrantyYears).toBeUndefined();
  await page.getByLabel('Datasheet file').setInputFiles(await sheet(page));
  await page.getByRole('button',{name:'Review datasheet'}).click();
  await expect(d.getByLabel('Include DE-650')).not.toBeChecked();
  await expect(d.getByLabel('Include DE-600')).toBeChecked();
  const id=privateModels[0].id;
  expect((await page.request.put('/api/v1/catalog/'+id+'/availability',{data:{version:1,retired:true}})).ok()).toBe(true);
  await page.reload();
  await page.getByLabel('Datasheet file').setInputFiles(await sheet(page));
  await page.getByRole('button',{name:'Review datasheet'}).click();
  await expect(d.getByText('Deleted · Can restore')).toBeVisible();
  await d.getByLabel('Include DE-650').check();
  await d.getByLabel('Include DE-600').uncheck();
  await d.getByLabel('I checked the selected ratings').check();
  await d.getByRole('button',{name:'Restore 1 to private library'}).click();
  await expect(d.getByRole('status')).toContainText('1 added');
  const restored=(await (await page.request.get('/api/v1/catalog')).json()).models.filter((m:any)=>!m.global);
  expect(restored.map((m:any)=>[m.id,m.version,m.retired]).sort()).toEqual([[id,1,false],[id,2,false]]);
});

test('SolarEdge three-model table supports shared manual entries and retry after partial success',async({page})=>{
  const preview=await page.context().newPage();
  await preview.setContent('<h1>SolarEdge</h1>'+[
    'SE25K / SE30K / SE33.3K','SE25K SE30K SE33.3K','Rated AC Active Power Output 25000 29990 33300 W',
    'Maximum AC Apparent Output Power 25000 29990 33300 VA','Maximum DC Power (Module STC) 43750 52500 58275 W',
    'Maximum Input Voltage DC+ to DC- 1000 Vdc','Operating Voltage Range 680-1000 Vdc',
    'Maximum Input Current 36,25 43,5 48,25 Adc','Maximum Inverter Efficiency 98,3 %'
  ].map(s=>'<p>'+s+'</p>').join(''));
  const buffer=await preview.pdf({format:'A4'});
  await preview.close();
  await page.goto('/catalog');
  await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('inverter');
  await page.getByLabel('Datasheet file').setInputFiles({name:'three.pdf',mimeType:'application/pdf',buffer});
  await page.getByRole('button',{name:'Review datasheet'}).click();
  const d=page.getByRole('dialog',{name:'Review datasheet'});
  await expect(d.getByLabel('SE30K AC rating (kW)')).toHaveValue('29.99');
  await expect(d.getByLabel('SE33.3K PV max (kWp)')).toHaveValue('58.275');
  await expect(d.getByLabel('SE25K Total DC input current (A)')).toHaveValue('36.25');
  await expect(d.getByLabel('SE25K DC operating min (V)')).toHaveValue('680');
  await expect(d.getByLabel('SE25K MPPT Imp (A)')).toHaveCount(0);
  // This fixture omits the connector row. Require explicit confirmation of the count.
  await expect(d.getByLabel('SE25K Physical DC inputs')).toHaveValue('');
  await d.getByLabel('SE25K Physical DC inputs').fill('4');
  await d.getByRole('button',{name:'Fill missing Physical DC inputs',exact:true}).click();
  await expect(d.getByLabel('SE33.3K Physical DC inputs')).toHaveValue('4');
  let puts=0;
  await page.route('**/api/v1/catalog/*',async route=>{
    if(route.request().method()==='PUT'&&++puts===2)
      return route.fulfill({status:409,json:{error:{message:'Test failure'}}});
    await route.continue();
  });
  await d.getByLabel('I checked the selected ratings').check();
  await d.getByRole('button',{name:'Add 3 to private library'}).click();
  await expect(d.getByRole('status')).toContainText('Test failure');
  await expect(d.getByLabel('Include SE25K')).toBeDisabled();
  await d.getByLabel('I checked the selected ratings').check();
  await d.getByRole('button',{name:'Add 2 to private library'}).click();
  await expect(d.getByRole('status')).toContainText('3 added');
  expect(puts).toBe(4);
  const saved=(await (await page.request.get('/api/v1/catalog')).json()).models.filter((m:any)=>!m.global);
  expect(saved.map((m:any)=>m.data.model).sort()).toEqual(['SE25K','SE30K','SE33.3K']);
});
