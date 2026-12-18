import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';

async function studio(page:Page){
  await page.setViewportSize({width:1600,height:960});
  const path='/api/v1/drawings/'+randomUUID();
  const structures=[80,600].map((x,i)=>({id:randomUUID(),name:'Frame '+(i+1),x,y:80,w:210,h:200,kind:'Roof mount',
    tilt:0,azimuth:180,clearanceCm:75,columns:2,edge:0,gapX:10,gapY:10,landscape:false,panelsLocked:true,positionLocked:true}));
  const panels=structures.flatMap(s=>[0,110].map(dx=>({id:randomUUID(),x:s.x+dx,y:s.y,landscape:false,structureId:s.id})));
  const inv={id:randomUUID(),x:820,y:565};
  const strings=structures.map((s,i)=>({id:randomUUID(),name:'String '+(i+1),panels:panels.filter(p=>p.structureId===s.id).map(p=>p.id),
    inverter:inv.id,mppt:i+1,positive:[{x:s.x+189,y:360+i*70},{x:770,y:360+i*70},{x:770,y:670}]}));
  const drawing={name:'Tray route',roof:{width:1000,height:800,setback:10},panels,structures,strings,inverters:[inv]};
  expect((await page.request.put(path,{data:{version:0,drawing}})).status()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const plan=field('Interactive roof plan');
  await expect(plan).toBeVisible();
  const xy=async(x:number,y:number)=>plan.evaluate((svg:SVGSVGElement,[x,y])=>{
    const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()!);return [p.x,p.y] as const;
  },[x,y]);
  async function save(v=2){
    await button('Save drawing').click();await expect(page.getByText('Saved · v'+v)).toBeVisible();
    return (await (await page.request.get(path)).json()).drawing;
  }
  return {field,button,xy,save,drawing};
}

test('draw and resize an obstacle, set gaps against fixed frames, copy, rotate and add perimeter walls',async({page})=>{
  const {field,button,xy,save,drawing}=await studio(page);
  await button('Box obstacle').click();
  await page.mouse.move(...await xy(405,80));await page.mouse.down();
  await page.mouse.move(...await xy(440,400),{steps:5});await page.mouse.up();
  const panel=field('Site feature properties');
  await expect(panel).toBeVisible();
  const prop=(name:string)=>panel.getByLabel(name,{exact:true});
  await prop('X (cm)').fill('400');await prop('Width (cm)').fill('40');
  await prop('Depth (cm)').fill('325');await prop('Height (cm)').fill('170');
  await button('Apply dimensions').click();
  const gap=prop('Gap to Frame 1 right (mm)');
  await expect(gap).toHaveValue('1100');
  await gap.fill('900');await gap.press('Enter');
  await expect(prop('X (cm)')).toHaveValue('380');
  await expect(prop('Gap to Frame 2 left (mm)')).toHaveValue('1800');
  await page.mouse.move(...await xy(420,242.5));await page.mouse.down();
  await page.mouse.move(...await xy(450,242.5),{steps:3});await page.mouse.up();
  expect(Number(await prop('Width (cm)').inputValue())).toBeCloseTo(70,0);
  await page.mouse.click(...await xy(400,150));
  await page.keyboard.press('Control+c');await page.keyboard.press('Control+v');
  await expect(prop('Feature name')).toHaveValue(/copy/);
  await button('Rotate 90°').last().click();
  await expect(prop('Width (cm)')).toHaveValue('325');
  await expect(prop('Height (cm)')).toHaveValue('170');
  await page.keyboard.press('Shift+r');
  await expect(prop('Width (cm)')).toHaveValue('70');
  await page.keyboard.press('Control+d');
  await expect(prop('Feature name')).toHaveValue(/copy 1 copy/);
  await prop('Rotate by (°)').fill('45');await button('Apply dimensions').click();
  expect(Number(await prop('Width (cm)').inputValue())).toBeCloseTo(395/Math.SQRT2,2);
  await button('Delete obstacle').click();
  await page.mouse.click(...await xy(495,170));
  await expect(prop('Feature name')).toHaveValue(/copy/);
  await button('Delete obstacle').click();
  await button('Wall').click();
  await field('Wall settings').getByLabel('Thickness (cm)').fill('12');
  await field('Wall settings').getByLabel('Height (cm)').fill('120');
  await button('Apply roof walls').click();
  await expect(prop('Feature name')).toHaveValue('Wall · Top');
  const saved=await save();
  expect(saved.roof.regions).toHaveLength(5);
  expect(saved.roof.regions.slice(1).every((r:{kind:string;height:number})=>r.kind==='Parapet'&&r.height===120)).toBe(true);
  expect(saved.structures).toEqual(drawing.structures);
  await button('3D').click();
  await page.getByRole('combobox',{name:'Site object',exact:true}).selectOption({label:'Obstacle 1'});
  await expect(prop('Height (cm)')).toHaveValue('170');
  await panel.getByRole('button',{name:'Copy',exact:true}).click();
  await panel.getByRole('button',{name:'Paste',exact:true}).click();
  await expect(prop('Feature name')).toHaveValue(/copy/);
  await expect(prop('Depth (cm)')).toHaveValue('325');
  await expect(prop('Height (cm)')).toHaveValue('170');
});

test('a single wall follows the dragged axis and can be converted to an obstacle',async({page})=>{
  const {button,field,xy,save}=await studio(page);
  await button('Wall').click();
  await field('Wall settings').getByLabel('Thickness (cm)').fill('18');
  await page.mouse.move(...await xy(325,440));await page.mouse.down();
  await page.mouse.move(...await xy(690,452),{steps:4});await page.mouse.up();
  const panel=field('Site feature properties');
  await expect(panel.getByLabel('Thickness (cm)')).toHaveValue('18');
  expect(Number(await panel.getByLabel('Length (cm)').inputValue())).toBeCloseTo(365,0);
  await button('Make obstacle').click();
  await expect(panel.getByLabel('Depth (cm)')).toHaveValue('18');
  const saved=await save();
  expect(saved.roof.regions).toHaveLength(1);
  expect(saved.roof.regions[0].kind).toBe('Obstacle');
});

test('one shared tray carries two leads through drag, undo, save, reload, plan drag and removal',async({page})=>{
  const {button,field,xy,save,drawing}=await studio(page);
  await button('3D').click();const canvas=field('Interactive 3D site');await expect(canvas).toBeVisible();
  await button('Top').click();await button('Perspective').click();await button('Edit cables').click();
  const cable=field('DC cable');
  await cable.selectOption({label:'String 1 · Positive +'});
  await field('Cable section').selectOption('1');
  await button('Share cable tray').click();
  const tray=field('Shared cable tray');
  await tray.getByLabel('String 2 · Positive +').check();
  await field('Tray width (mm)').fill('240');await field('Tray height (mm)').fill('80');
  await field('Base above roof (cm)').fill('9');
  await button('Create tray').click();
  await expect(tray).toContainText('Shared tray · 2 cables');
  await field('Tray height (mm)').fill('75');await button('Update tray').click();
  await expect(field('Tray height (mm)')).toHaveValue('75');
  const mark=page.locator('.sun-picked');
  const box=(await mark.boundingBox())!;
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+13,y+36,{steps:6});
  await expect(page.locator('.sun-drag')).toContainText('2 cables');
  await page.mouse.up();await button('Undo').click();
  await expect(tray).toContainText('2 cables');await button('Redo').click();
  const saved=await save(),t=saved.cableTrays[0];
  expect(t).toMatchObject({widthMm:240,heightMm:75,baseCm:9});
  expect(t.a.y).toBeGreaterThan(380);
  expect(t.members).toHaveLength(2);
  for(const [i,s] of saved.strings.entries()){
    const m=t.members.find((v:{stringId:string})=>v.stringId===s.id);
    expect(Math.abs(s.positive[m.at].y-t.a.y)).toBeCloseTo(1.5);
    expect(s.inverter).toBe(drawing.inverters[0].id);expect(s.panels).toEqual(drawing.strings[i].panels);
  }
  await page.reload();await expect(canvas).toBeVisible();await button('Edit cables').click();
  await cable.selectOption({label:'String 2 · Positive +'});await expect(tray).toContainText('2 cables');
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await cable.selectOption({label:'String 1 · Positive +'});
  const cx=(t.a.x+t.b.x)/2;
  await page.mouse.move(...await xy(cx,t.a.y));await page.mouse.down();
  await page.mouse.move(...await xy(cx,t.a.y+80),{steps:6});await page.mouse.up();
  const final=await save(3);
  expect(final.cableTrays[0].a.y).toBeCloseTo(t.a.y+80,0);
  await button('Remove tray · keep cables').click();
  await expect(field('Shared cable tray')).toHaveCount(0);
  await button('Undo').click();await expect(tray).toContainText('2 cables');
});

test('sun playback guides missing time zone and updates daylight',async({page})=>{
  const {button,field}=await studio(page);
  await button('3D').click();await expect(field('Interactive 3D site')).toBeVisible();
  await field('Latitude').fill('25.2');await field('Longitude').fill('55.27');await field('Time zone').fill('');
  await expect(button('Play day')).toBeDisabled();
  await button('Use Asia/Dubai').click();
  await button('Play day').click();
  await expect(page.locator('.sun-hud')).toHaveAttribute('data-playing','true');
  await expect(page.locator('.sun-hud')).toContainText('azimuth');
  const time=field('Local solar study time'),initial=await time.inputValue();
  await expect(time).not.toHaveValue(initial);await button('Pause').click();
  await expect(button('Sun path')).toHaveAttribute('aria-pressed','true');
  await field('Time zone').fill('Asia/Kolkata');
  await page.reload();
  await expect(field('Time zone')).toHaveValue('Asia/Kolkata');
});

test('save a site time zone once and use it across drawings, 3D and analysis',async({page,browser})=>{
  const project=randomUUID(),id=randomUUID(),other=randomUUID();
  const data={name:'Roof project',reference:'SUN-01',client:'Acme',system:'ON_GRID',brief:'',archived:false};
  const initialSite={name:'East roof',address:'Dubai',latitude:25.1757607,longitude:55.2997406,
    elevation:18,timezone:'',source:'Manual',area:'East'};
  const put=async(path:string,body:object)=>expect((await page.request.put('/api/v1/'+path,{data:body})).status()).toBe(200);
  await put('projects/'+project,{version:0,data,initialSite});
  const index=await (await page.request.get('/api/v1/projects')).json();
  const site=index.sites.find((s:{project:string})=>s.project===project).id;
  const location='locations/'+site;
  const read=async()=>(await (await page.request.get('/api/v1/'+location)).json()).site;
  const original=await read();
  for(const doc of [id,other])await put('drawings/'+doc,{version:0,drawing:{name:'Site '+doc,site,panels:[],inverters:[],strings:[]}});
  const url=(doc:string)=>'/designs/'+doc+'/3d';
  await page.goto(url(id));
  await page.getByRole('button',{name:'Use Asia/Dubai'}).click();
  await expect(page.getByText('Time zone saved to site · Asia/Dubai')).toBeVisible();
  const saved=await read();
  expect(saved.data).toEqual({...original.data,timezone:'Asia/Dubai'});
  expect(saved.version).toBe(original.version+1);
  await page.reload();
  const field=page.getByLabel('Time zone',{exact:true});
  await expect(field).toHaveValue('Asia/Dubai');
  await expect(page.getByRole('button',{name:'Play day'})).toBeEnabled();
  // Reopen another drawing with the same login and no local storage.
  const fresh=await browser.newContext({storageState:{cookies:await page.context().cookies(),origins:[]}});
  try{
    const p=await fresh.newPage();
    await p.goto(new URL(url(other),page.url()).href);
    await expect(p.getByText('Site time zone · Asia/Dubai')).toBeVisible();
    await p.getByRole('button',{name:'Analysis',exact:true}).click();
    const zone=p.getByLabel('Time zone',{exact:true});
    await expect(zone).toHaveValue('Asia/Dubai');
    await zone.fill('Invalid/Zone');
    await expect(p.getByText(/Choose the site time zone/)).toBeVisible();
    expect((await read()).version).toBe(saved.version);
    await zone.fill('Asia/Muscat');
    await expect(p.getByText('Time zone saved to site · Asia/Muscat')).toBeVisible();
  }finally{await fresh.close();}
  // Stale site revisions cannot overwrite a newer value.
  await field.fill('UTC');
  await expect(page.getByText(/The site changed/)).toBeVisible();
  expect((await read()).data).toEqual({...original.data,timezone:'Asia/Muscat'});
  await page.reload();
  await expect(field).toHaveValue('Asia/Muscat');
});

test('drag a shared tray bypass in 3D, split repeatedly on plan and keep both cable lanes through reload',async({page})=>{
  const {button,field,xy,save,drawing}=await studio(page);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('Top').click();await button('Perspective').click();await button('Edit cables').click();
  const cable=field('DC cable'),section=field('Tray section');
  await cable.selectOption({label:'String 1 · Positive +'});
  await field('Cable section').selectOption('1');
  await button('Share cable tray').click();
  await field('Shared cable tray').getByLabel('String 2 · Positive +').check();
  await button('Create tray').click();
  await button('Add bypass').click();
  await expect(section.locator('option')).toHaveCount(5);
  await expect(section).toHaveValue('2');
  const mouse=page.mouse;
  async function center(){
    const mark=page.locator('.sun-picked');
    await expect(mark).toBeVisible();
    const b=(await mark.boundingBox())!;
    return [b.x+b.width/2,b.y+b.height/2] as const;
  }
  const [x,y]=await center();
  await mouse.move(x,y);await mouse.down();await mouse.move(x+8,y+36,{steps:7});
  await expect(page.locator('.sun-drag')).toContainText('2 cables');
  await mouse.up();
  await section.selectOption('1');
  await expect(section).toHaveValue('1');
  await expect.poll(async()=>Math.abs((await center())[0]-x)).toBeGreaterThan(20);
  const [left,mid]=await center();
  await mouse.move(left,mid);await mouse.down();await mouse.move(left-18,mid+3,{steps:4});await mouse.up();
  await expect(page.locator('.sun-tray-knots span')).toHaveCount(4);
  const first=await save(),t=first.cableTrays[0];
  expect(t.bends).toHaveLength(4);
  expect(t.a).toEqual({x:269,y:360});
  expect(t.b).toEqual({x:770,y:360});
  expect(t.bends[0].x).toBeLessThan(420);
  expect(t.bends[0].x).toBe(t.bends[1].x);
  expect(t.bends[1].y).toBeGreaterThan(430);
  expect(t.bends[2].y).toBe(t.bends[1].y);
  for(const s of first.strings){
    const m=t.members.find((member:{stringId:string})=>member.stringId===s.id);
    expect(Math.abs(s.positive[m.at+2].y-t.bends[1].y)).toBeCloseTo(1.5);
    expect(s.inverter).toBe(drawing.inverters[0].id);
  }
  await section.selectOption('2');
  await expect.poll(async()=>(await center())[0]-left).toBeGreaterThan(20);
  await mouse.dblclick(...await center());
  await expect(section.locator('option')).toHaveCount(6);
  await button('Undo').click();await expect(section.locator('option')).toHaveCount(5);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await cable.selectOption({label:'String 1 · Positive +'});
  const grips=page.locator('[data-tray-grip]');
  await expect(grips).toHaveCount(5);
  const level=t.bends[1].y;
  await mouse.dblclick(...await xy(480,level));
  await expect(grips).toHaveCount(6);
  await mouse.dblclick(...await xy(536,level));
  await expect(grips).toHaveCount(7);
  const pull=async()=>{
    await mouse.move(...await xy(505,level));await mouse.down();
    await mouse.move(...await xy(513,level+60),{steps:10});
  };
  await pull();await page.keyboard.press('Escape');await mouse.up();
  await expect(grips).toHaveCount(7);
  await pull();await mouse.up();
  await expect(grips).toHaveCount(9);
  await expect(section).toHaveValue('4');
  const second=await save(3),edited=second.cableTrays[0];
  expect(edited.bends[3].y).toBeCloseTo(level+60,0);
  expect(edited.bends[4].y).toBe(edited.bends[3].y);
  expect(edited.bends[0]).toEqual(t.bends[0]);
  expect(edited.members).toEqual(t.members);
  const endpoint='/api/v1/drawings/'+page.url().split('/').at(-2);
  const corrupt=structuredClone(second);
  corrupt.cableTrays[0].bends[1].y+=10;
  expect((await page.request.put(endpoint,{data:{version:3,drawing:corrupt}})).status()).toBe(400);
  const mismatch=structuredClone(second);
  mismatch.strings[0].positive[edited.members.find((m:{stringId:string})=>m.stringId===mismatch.strings[0].id).at+3].x+=20;
  expect((await page.request.put(endpoint,{data:{version:3,drawing:mismatch}})).status()).toBe(400);
  await page.reload();
  await button('String 2').click();await button('Edit cable').click();
  await cable.selectOption({label:'String 2 · Positive +'});
  await expect(section.locator('option')).toHaveCount(9);
  await section.selectOption('4');
  await button('Add bend').click();await expect(grips).toHaveCount(10);
  await section.selectOption('4');
  await button('Remove bend').click();await expect(grips).toHaveCount(9);
  await page.keyboard.down('Shift');await mouse.move(...await xy(500,level+60));await mouse.down();
  await mouse.move(...await xy(525,level+75),{steps:5});await mouse.up();await page.keyboard.up('Shift');
  const final=await save(4);
  expect(final.cableTrays[0].a.x).toBeCloseTo(t.a.x+25,0);
  expect(final.cableTrays[0].bends[4].y).toBeCloseTo(level+75,0);
  expect(errors).toEqual([]);
});
