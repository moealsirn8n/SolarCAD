import {test,expect,type Page} from './authenticated';
import {randomUUID} from 'node:crypto';

async function fixture(page:Page,withEarth=false){
  await page.setViewportSize({width:1550,height:1050});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const inv={id:randomUUID(),x:1100,y:335},panel={id:randomUUID(),x:120,y:250,landscape:false};
  const level={id:randomUUID(),name:'Upper',kind:'Roof face',tilt:0,azimuth:180,height:300,margin:0,
    points:[{x:0,y:0},{x:470,y:0},{x:470,y:800},{x:0,y:800}]};
  const wall={...level,id:randomUUID(),kind:'Parapet',height:270,name:'Garden wall',
    points:[{x:720,y:80},{x:740,y:80},{x:740,y:700},{x:720,y:700}]};
  const drawing={name:'Wall entry and exit',roof:{width:1000,height:800,setback:20,buildingHeightM:5,regions:[level,wall]},
    structures:withEarth?[120,580].map((x,i)=>({id:randomUUID(),name:'Frame '+i,x,y:150,w:100,h:150,kind:'Roof mount',tilt:0,azimuth:180,columns:1,gapX:0,gapY:0,edge:0,landscape:false,panelsLocked:false})):undefined,
    inverters:[inv],panels:[panel],strings:[{id:randomUUID(),name:'String 1',inverter:inv.id,mppt:1,panels:[panel.id],
      positive:[{x:300,y:350},{x:900,y:350},{x:900,y:480}]}]};
  const path='/api/v1/drawings/'+randomUUID();
  expect((await page.request.put(path,{data:{drawing,version:0}})).status()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  async function drag(name:string,dx:number,dy:number,cancel=false){
    const bounds=await button('Drag '+name).locator('rect').boundingBox();
    if(!bounds)throw Error('Missing '+name);
    const x=bounds.x+bounds.width*.35,y=bounds.y+bounds.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:8});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  }
  async function save(){
    const done=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
    await button('Save drawing').click();
    const response=await done;
    expect(response.status(),await response.text()).toBe(200);
    return (await (await page.request.get(path)).json()).drawing;
  }
  return {button,field,errors,drag,save};
}

test('drag independent wall points and heights in plan and 3D, cancel, undo, reload and reset',async({page},info)=>{
  const {button,field,errors,drag,save}=await fixture(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await field('DC cable').selectOption({label:'String 1 · Positive +'});
  await button('Wall crossings').click();
  const crossing=field('Wall crossing');
  await expect(crossing).toBeVisible();
  await crossing.selectOption({label:'String 1 + · Upper · Right'});
  const id=await crossing.inputValue(),entry=field('Entry along wall (m)'),exit=field('Exit height (m)');
  const start=await entry.inputValue(),height=await exit.inputValue();
  await drag('entry point',0,75,true);
  await expect(entry).toHaveValue(start);
  await drag('entry point',0,75);
  await expect(entry).not.toHaveValue(start);
  await expect(exit).toHaveValue(height);
  await drag('exit height',0,-62);
  await expect(exit).not.toHaveValue(height);
  const moved=await exit.inputValue();
  await button('Undo').click();await expect(exit).toHaveValue(height);
  await button('Redo').click();await expect(exit).toHaveValue(moved);
  await page.screenshot({path:info.outputPath('plan.png')});
  await button('3D').click();await button('Edit cables').click();
  await button('Wall crossings').click();await crossing.selectOption(id);
  await expect(exit).toHaveValue(moved);
  await expect(button('Drag exit point')).toBeVisible();
  const old=await field('Exit along wall (m)').inputValue();
  await drag('exit point',42,-16);
  await expect(field('Exit along wall (m)')).not.toHaveValue(old);
  const high=field('Entry height (m)'),before=await high.inputValue();
  await drag('entry height',0,50);
  await expect(high).not.toHaveValue(before);
  const next=await high.inputValue();
  await page.screenshot({path:info.outputPath('facade.png')});
  const saved=await save();
  expect(saved.wallPassages[0].entry.heightM).toBe(Number(next));
  await page.reload();await button('3D').click();await button('Edit cables').click();
  await button('Wall crossings').click();await crossing.selectOption(id);
  await expect(high).toHaveValue(next);
  await button('Reset crossing').click();
  await expect(button('Reset crossing')).toBeDisabled();
  expect((await save()).wallPassages).toBeUndefined();
  expect(errors).toEqual([]);
});

test('cable context splits and removes bends without changing string membership',async({page})=>{
  const {button,field,save}=await fixture(page);
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Edit cable').click();
  const cable=field('DC cable');
  await cable.selectOption({index:1});
  await cable.blur();
  const sections=field('Cable section').locator('option');
  const n=await sections.count();
  expect(n).toBeGreaterThan(0);
  await page.keyboard.press('b');
  await expect(sections).toHaveCount(n+1);
  await page.keyboard.press('Shift+b');
  await expect(sections).toHaveCount(n);
  const result=await save();
  expect(result.strings[0].panels).toEqual([result.panels[0].id]);
});

test('earth order is picked as one edit, 3D polarity flips keep the route',async({page})=>{
  const {button,save}=await fixture(page,true);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Cable sizes & earth',{exact:true}).click();
  await page.locator('select[name=inverter]').selectOption({index:1});
  await button('Apply cable settings').click();
  await page.getByText('Structure order',{exact:true}).click();
  await button('Pick new order').click();
  const order=page.locator('.earth-order');
  for(const name of ['Frame 1','Frame 0'])await order.getByRole('button',{name,exact:true}).click();
  await button('Apply order').click();
  await expect(page.getByLabel('Earth section lengths')).toContainText('Frame 1 → Frame 0');
  await button('2D Layout').click();
  await page.locator('svg.plan [aria-label="Module 1"]').first().click();
  await button('3D').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await page.keyboard.press('f');
  await button('2D Layout').click();
  const saved=await save();
  expect(saved.panels[0].flipped).toBe(true);
  expect(saved.cableFit.order).toEqual([saved.structures[1].id,saved.structures[0].id]);
});

test('size one sleeve for both leads and the structure earth',async({page})=>{
  const {button,field,save}=await fixture(page,true);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Cable sizes & earth',{exact:true}).click();
  await page.locator('select[name=inverter]').selectOption({index:1});
  await button('Apply cable settings').click();
  await button('Wall crossings').click();
  await field('Wall crossing').selectOption({label:'String 1 + · Upper · Right'});
  await field('Shared opening & sleeve').check();
  for(const input of await page.locator('.sleeve-members input').all())await input.check();
  await expect(page.getByText('3 cables · 1 earth')).toBeVisible();
  await field('Sleeve diameter (mm)').fill('10');
  await expect(page.getByText(/Sleeve too small/)).toBeVisible();
  await button('Use calculated sizes').click();
  await expect(field('Hole diameter (mm)')).toHaveValue('27');
  await button('Apply crossing').click();
  await expect(page.getByText('3 cables · Ø27 / Ø21 mm')).toBeVisible();
  const result=await save();
  expect(result.cableFit.earthArea).toBe(6);
  expect(result.wallPassages).toHaveLength(3);
});

test('share one hole, drag both cables from plan and 3D, resize and detach',async({page},info)=>{
  const {button,field,errors,drag,save}=await fixture(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await button('Wall crossings').click();
  const select=field('Wall crossing');
  await select.selectOption({label:'String 1 + · Upper · Right'});
  await field('Shared opening & sleeve').check();
  await page.locator('.sleeve-members input').first().check();
  const hole=field('Hole diameter (mm)'),sleeve=field('Sleeve diameter (mm)');
  await sleeve.fill('120');
  await button('Apply crossing').click();
  await expect(page.getByText('The sleeve diameter cannot exceed the hole diameter.')).toBeVisible();
  await hole.fill('160');
  await button('Apply crossing').click();
  await expect(page.getByText('2 cables · Ø160 / Ø120 mm')).toBeVisible();
  const along=field('Entry along wall (m)'),start=await along.inputValue();
  await drag('entry point',0,60);
  await expect(along).not.toHaveValue(start);
  const moved=await along.inputValue();
  await hole.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('sleeve-plan.png')});
  await button('3D').click();await button('Edit cables').click();await button('Wall crossings').click();
  await select.selectOption({label:'String 1 − · Upper · Right'});
  await expect(along).toHaveValue(moved);
  const height=field('Exit height (m)'),old=await height.inputValue();
  await drag('exit height',0,-55);
  await expect(height).not.toHaveValue(old);
  await sleeve.fill('130');
  await button('Apply crossing').click();
  await expect(page.getByText('2 cables · Ø160 / Ø130 mm')).toBeVisible();
  const first=await save();
  expect(first.wallPassages).toHaveLength(2);
  const [a,b]=first.wallPassages;
  expect(a.sleeve.id).toBe(b.sleeve.id);
  expect(a.entry).toEqual(b.entry);
  expect(a.exit).toEqual(b.exit);
  await page.reload();await button('3D').click();await button('Edit cables').click();await button('Wall crossings').click();
  await select.selectOption({label:'String 1 + · Upper · Right'});
  await expect(sleeve).toHaveValue('130');
  await page.screenshot({path:info.outputPath('sleeve-3d.png')});
  await button('Detach this cable').click();
  const detached=await save();
  expect(detached.wallPassages).toHaveLength(1);
  expect(detached.wallPassages[0].owner).toContain('negative');
  expect(errors).toEqual([]);
});

test('an exact opening passes through both faces of a drawn wall',async({page},info)=>{
  const {button,field,save}=await fixture(page);
  await button('3D').click();await button('Edit cables').click();
  await button('Wall crossings').click();
  await field('Wall crossing').selectOption({label:'String 1 + · Garden wall · Left'});
  await field('Entry height (m)').fill('1.9');
  await field('Exit height (m)').fill('1.2');
  await button('Apply crossing').click();
  await expect(button('Reset crossing')).toBeEnabled();
  await page.screenshot({path:info.outputPath('through.png')});
  const saved=await save(),p=saved.wallPassages[0];
  expect(p.entry.heightM).toBe(1.9);
  expect(p.exit.heightM).toBe(1.2);
  expect(p.entry.edge).not.toBe(p.exit.edge);
});
