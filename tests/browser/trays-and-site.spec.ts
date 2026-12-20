import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';

async function studio(page:Page,mounted=false,positionLocked=true){
  await page.setViewportSize({width:1600,height:960});
  const path='/api/v1/drawings/'+randomUUID();
  const structures=[80,600].map((x,i)=>({id:randomUUID(),name:'Frame '+(i+1),x,y:80,w:210,h:200,kind:'Roof mount',
    tilt:0,azimuth:180,clearanceCm:75,columns:2,edge:0,gapX:10,gapY:10,landscape:false,panelsLocked:true,positionLocked}));
  const panels=structures.flatMap(s=>[0,110].map(dx=>({id:randomUUID(),x:s.x+dx,y:s.y,landscape:false,structureId:s.id})));
  const inv={id:randomUUID(),...mounted?{x:973.5,y:352,wallMount:{wallId:'deck',edge:1,alongM:4,heightM:1.4}}:{x:820,y:565}};
  const strings=structures.map((s,i)=>({id:randomUUID(),name:'String '+(i+1),panels:panels.filter(p=>p.structureId===s.id).map(p=>p.id),
    inverter:inv.id,mppt:i+1,positive:[{x:s.x+189,y:360+i*70},{x:770,y:360+i*70},{x:770,y:670}]}));
  const drawing={name:'Tray route',roof:{width:1000,height:800,setback:10,...mounted?{buildingHeightM:6}:{}},panels,structures,strings,inverters:[inv]};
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

test('module-only swap keeps locked frames, connections and panel positions on save',async({page})=>{
  const {drawing,button,save}=await studio(page);
  const data={kind:'module',manufacturer:'Swap',model:'650',source:'Test fixture',widthMm:1134,heightMm:2382,
    watts:650,voc:50.28,vmp:41.58,imp:15.64,isc:16.44,systemV:1500,vocCoeff:-.25,iscCoeff:.045};
  expect((await page.request.put('/api/v1/catalog/'+randomUUID(),{data:{version:0,data}})).status()).toBe(200);
  await button('Change panel').click();
  await button('Select Swap 650 R1').click();
  await expect(page.getByLabel('Auto-arrange panels')).not.toBeChecked();
  await expect(page.getByText(/exceeds its mounting frame/)).toBeVisible();
  if(process.env.SC_HELP)await page.screenshot({path:'apps/web/public/learn/replace-module.png'});
  await button('Apply equipment').click();
  const after=await save();
  expect(after.structures).toEqual(drawing.structures);
  expect(after.strings).toEqual(drawing.strings);
  expect(after.inverters).toEqual(drawing.inverters);
  expect(after.panels).toEqual(drawing.panels.map(p=>({...p,footprint:{widthMm:1134,heightMm:2382}})));
  expect(after.ratings.watts).toBe(650);
});

test('collect leads and earth at roof points and inspect wiring in 3D',async({page})=>{
  const {button,field,save,xy}=await studio(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Roof tray to inverter',{exact:true}).click();
  await field('Include final earth cable').check();
  await button('Draw roof points').click();
  await expect(field('Tray point picker')).toBeVisible();
  for(const [x,y] of [[550,400],[700,400],[700,650]])await page.mouse.click(...await xy(x,y));
  await page.keyboard.press('Enter');
  await button('Create inverter tray').click();
  await expect(page.getByText(/created. Pick a member/)).toBeVisible();
  const saved=await save();
  expect(saved.cableTrays[0].members).toHaveLength(4);
  expect(saved.cableFit.routes[0].trayId).toBe(saved.cableTrays[0].id);
  await button('3D').click();await button('Wiring only').click();
  await expect(field('Mounting view')).toHaveValue('Wiring only');
  if(process.env.SC_HELP)await page.screenshot({path:'apps/web/public/learn/wire-view.png'});
  await expect(field('Contextual shortcut bar')).toBeInViewport();
});

test('round sleeve carries DC and earth to one mounted inverter after reload',async({page})=>{
  const {button,field,save,xy}=await studio(page,true);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Roof tray to inverter',{exact:true}).click();
  await field('Include final earth cable').check();
  await field('Round sleeve to inverter').check();
  await button('R 32 mm').click();
  if(process.env.SC_HELP)await page.screenshot({path:'apps/web/public/learn/round-sleeve.png'});
  await button('Draw roof points').click();
  for(const x of [220,540])await page.mouse.click(...await xy(x,590));
  await page.keyboard.press('Enter');
  await button('Create inverter tray').click();
  await expect(page.getByText(/created. Pick a member/)).toBeVisible();
  const saved=await save();
  expect(saved.cableTrays[0].sleeveRadiusMm).toBe(32);
  await expect(field('Round sleeve Ø 64 mm')).toBeVisible();
  async function dragGrip(name:string,dx:number,dy:number){
    const box=await button(name).boundingBox();
    expect(box).toBeTruthy();
    const x=box!.x+box!.width/2,y=box!.y+box!.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
  }
  await page.getByRole('combobox',{name:'Edit sleeve route'}).selectOption({index:1});
  await dragGrip('Drag sleeve roof midpoint 1',-65,-40);
  await expect(button('Drag sleeve roof bend 1')).toBeVisible();
  await dragGrip('Drag sleeve roof midpoint 1',-45,35);
  await button('Undo').click();
  await button('Redo').click();
  const plan=await save(3);
  expect(plan.cableTrays[0].sleeveBends.length).toBeGreaterThanOrEqual(2);
  await page.reload();await button('3D').click();await button('Edit cables').click();
  await page.getByRole('combobox',{name:'Edit sleeve route'}).selectOption({index:1});
  await dragGrip('Drag sleeve roof bend 1',10,-17);
  await dragGrip('Drag sleeve wall midpoint 1',-20,5);
  await expect(button('Drag sleeve wall bend 1')).toBeVisible();
  if(process.env.SC_HELP)await page.screenshot({path:'apps/web/public/learn/sleeve-route.png'});
  await button('Done editing sleeve').click();
  await field('DC cable').selectOption({label:'String 1 · Positive +'});
  await expect(field('Outside radius (mm)')).toHaveValue('32');
  await field('Sleeve start X (cm)').fill('680');
  await button('R 25 mm').click();
  await button('Update tray').click();
  const after=await save(4);
  expect(after.cableTrays[0].sleeveWall).toHaveLength(1);
  expect(after.cableTrays[0].sleeveBends).not.toEqual(plan.cableTrays[0].sleeveBends);
  expect(after.cableTrays[0]).toMatchObject({sleeveRadiusMm:25,b:{x:680}});
  expect(after.cableFit.routes[0].trayId).toBe(after.cableTrays[0].id);
});

test('draw a roof tray in the 3D view and break an independent earth section twice',async({page})=>{
  const {button,field,save}=await studio(page);
  await button('3D').click();await button('Top').click();await button('Edit cables').click();
  await page.getByText('Roof tray to inverter',{exact:true}).click();
  await field('Include final earth cable').check();
  await button('Draw roof points').click();
  const picker=field('Tray point picker');
  const box=(await picker.boundingBox())!;
  for(const [x,y] of [[0,0],[60,0],[60,70]])await page.mouse.click(box.x+box.width/2+x,box.y+box.height/2+y);
  await expect(picker.locator('circle')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await button('Create inverter tray').click();
  await expect(page.getByText(/created. Pick a member/)).toBeVisible();
  await page.getByText('Cable sizes & earth',{exact:true}).click();
  await field('Earth section').selectOption({index:1});
  await button('Break earth section').click();
  await button('Break earth section').click();
  if(process.env.SC_HELP)await page.screenshot({path:'apps/web/public/learn/earth-edit.png'});
  const saved=await save();
  expect(saved.cableFit.routes.find((r:{points?:unknown[]})=>r.points).points.length).toBeGreaterThanOrEqual(2);
});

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

test('individual cable sizes and colours persist across views and exports',async({page},info)=>{
  const {button,field,save,drawing}=await studio(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  const earth=page.getByText('Cable sizes & earth',{exact:true});
  await earth.click();await page.locator('select[name=inverter]').selectOption({index:1});
  await button('Apply cable settings').click();await earth.click();
  const properties=page.getByText('Individual cable settings',{exact:true});
  await properties.click();
  const cable=field('Individual cable'),size=field('Cable size (mm²)'),color=field('Cable colour');
  const positive=drawing.strings[0].id+'/positive',negative=drawing.strings[0].id+'/negative';
  await cable.selectOption(positive);
  await size.fill('4');await color.selectOption('Blue');await button('Apply to cable').click();
  await expect(page.locator('polyline[aria-label="String 1 positive cable"]')).toHaveAttribute('stroke','#388bff');
  await cable.selectOption(negative);
  await expect(size).toHaveValue('');
  await size.fill('10');await field('Cable outside diameter (mm)').fill('8.5');await color.selectOption('Brown');
  await button('Apply to cable').click();
  const earthKey='feed/earth/'+drawing.structures[0].id+'/'+drawing.structures[1].id;
  await cable.selectOption(earthKey);
  await size.fill('4');await color.selectOption('Green / yellow');await button('Apply to cable').click();
  expect((await save()).cableSpecs).toHaveLength(3);
  await page.reload();await button('3D').click();await button('Edit cables').click();await properties.click();
  await cable.selectOption(positive);await expect(size).toHaveValue('4');await expect(color).toHaveValue('Blue');
  await cable.selectOption(negative);await expect(field('Cable outside diameter (mm)')).toHaveValue('8.5');
  await properties.click();await page.getByText('Lengths & installation slack',{exact:true}).click();
  for(const [label,ext] of [['Export Excel','xlsx'],['Export PDF','pdf']]){
    const download=page.waitForEvent('download');
    await page.locator('.slack-report').getByRole('button',{name:label}).click();
    await (await download).saveAs(info.outputPath('Cable schedule.'+ext));
  }
  await properties.click();await cable.selectOption(negative);await button('Reset cable settings').click();
  await expect(size).toHaveValue('');
  expect((await save(3)).cableSpecs).toHaveLength(2);
});

test('independent DC and earth slack preview and saved lengths in both views',async({page},info)=>{
  const {button,field,save}=await studio(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  const earth=page.getByText('Cable sizes & earth',{exact:true});
  await earth.click();await page.locator('select[name=inverter]').selectOption({index:1});
  await button('Apply cable settings').click();
  await earth.click();
  const open=page.getByText('Lengths & installation slack',{exact:true});
  await open.click();
  const rows=field('Individual cable lengths').locator('tr:has(td)');
  const totals=field('Cable length totals').locator('tr:has(td)');
  await expect(rows).toHaveCount(8);
  const actual=await rows.locator('td:first-of-type').allTextContents();
  expect(await rows.locator('td:last-child').allTextContents()).toEqual(actual);
  await field('DC slack (%)').fill('-1');
  await expect(button('Apply slack')).toBeDisabled();
  await field('DC slack (%)').fill('12.5');await field('Earth slack (%)').fill('5');
  const required=await rows.locator('td:last-child').allTextContents();
  required.forEach((v,i)=>expect(+v).toBeCloseTo(+actual[i]*(i===4||i===5?1.05:1.125),2));
  const grand=await totals.last().locator('td:last-child').innerText();
  expect(+grand).toBeCloseTo(required.reduce((n,v)=>n+Number(v),0),2);
  await button('Apply slack').click();
  await expect(rows).toHaveCount(8);
  expect(await rows.locator('td:first-of-type').allTextContents()).toEqual(actual);
  await button('Apply slack').scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('slack.png')});
  for(const [label,ext] of [['Export Excel','xlsx'],['Export PDF','pdf']]){
    const download=page.waitForEvent('download');
    await page.locator('.slack-report').getByRole('button',{name:label}).click();
    const file=await download;
    expect(file.suggestedFilename()).toBe('Tray route - Cable schedule.'+ext);
    await file.saveAs(info.outputPath('Cable schedule.'+ext));
  }
  expect((await save()).installationSlack).toEqual({dc:12.5,earth:5});
  await page.reload();await button('3D').click();await button('Edit cables').click();
  await open.click();
  await expect(field('DC slack (%)')).toHaveValue('12.5');
  await expect(field('Earth slack (%)')).toHaveValue('5');
  expect(await rows.locator('td:last-child').allTextContents()).toEqual(required);
});

test('earth points update adjacent lengths in plan and 3D and stay on the structure',async({page},info)=>{
  const {button,field,save,drawing}=await studio(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Cable sizes & earth',{exact:true}).click();
  await page.locator('select[name=inverter]').selectOption({index:1});
  await button('Apply cable settings').click();
  await button('Edit earth points').click();
  const total=field('Total earth cable length'),legs=field('Earth section lengths').locator('b');
  const drag=async(dx:number,dy:number,cancel=false)=>{
    const b=(await button('Drag earth point Frame 2').boundingBox())!;
    const x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:6});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  };
  const initial=await legs.allTextContents();
  expect(initial.length).toBe(2);
  await drag(70,72);
  const lengths=await legs.allTextContents();
  expect(lengths[0]).not.toBe(initial[0]);expect(lengths[1]).not.toBe(initial[1]);
  const value=await total.innerText();
  await total.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('earth-plan.png')});
  expect(parseFloat(value.split('·')[1])).toBeCloseTo(lengths.reduce((a,v)=>a+parseFloat(v),0),2);
  const a=await save();
  expect(a.cableFit.anchors[0].structure).toBe(drawing.structures[1].id);
  await button('3D').click();await button('Top').click();await button('Edit cables').click();
  await button('Edit earth points').click();
  await expect(total).toHaveText(value);
  await drag(-45,-40,true);
  await expect(total).toHaveText(value);
  await drag(-45,-40);
  await expect(legs.first()).not.toHaveText(lengths[0]);
  await expect(legs.last()).not.toHaveText(lengths[1]);
  const next=await total.innerText();
  await total.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('earth-3d.png')});
  const b=await save(3);
  expect(b.cableFit.anchors[0]).not.toEqual(a.cableFit.anchors[0]);
  await page.reload();await button('Edit cables').click();
  await expect(total).toHaveText(next);
  await button('Edit earth points').click();
  await button('Reset earth point Frame 2').click();
  expect(await legs.allTextContents()).toEqual(initial);
});

test('earth order, fill, 2D and 3D drag, shared DC tray and reload',async({page})=>{
  const {button,field,save,drawing}=await studio(page);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByText('Cable sizes & earth',{exact:true}).click();
  await page.locator('select[name=inverter]').selectOption({index:1});
  await field('Target fill (%)').fill('35');
  await button('Apply cable settings').click();
  await page.getByText('Structure order',{exact:true}).click();
  await button('Move Frame 2 up').click();
  const section=page.getByRole('combobox',{name:'Earth section'}),share=page.getByRole('combobox',{name:'Share DC tray'});
  await section.selectOption({label:'Frame 2 → Frame 1'});
  const drag=async(name:string,dx:number,dy:number)=>{
    const b=(await button(name).boundingBox())!;
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2+dy,{steps:6});await page.mouse.up();
  };
  await drag('Drag earth midpoint 1',0,65);
  await expect(button('Drag earth bend 1')).toBeVisible();
  const a=await save();
  expect(a.cableFit.order[0]).toBe(drawing.structures[1].id);
  expect(a.cableFit.fill).toBe(35);
  await button('3D').click();await button('Top').click();await button('Edit cables').click();
  await section.selectOption({index:1});
  await expect(button('Drag earth bend 1')).toBeVisible();
  await drag('Drag earth bend 1',28,45);
  const b=await save(3);
  expect(b.cableFit.routes[0].points).not.toEqual(a.cableFit.routes[0].points);
  await button('Done editing earth').click();
  await field('DC cable').selectOption({label:'String 1 · Positive +'});
  await field('Cable section').selectOption('1');
  await button('Share cable tray').click();await button('Create tray').click();
  await section.selectOption({index:2});
  await share.selectOption({index:1});
  const c=await save(4);
  expect(c.cableFit.routes[1].trayId).toBe(c.cableTrays[0].id);
  await page.reload();await button('Edit cables').click();
  await section.selectOption({index:2});
  await expect(share).toHaveValue(c.cableTrays[0].id);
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

test('Ctrl constrains obstacle edges and an irregular outline becomes an exact rotated rectangle',async({page})=>{
  const {field,button,xy,save}=await studio(page);
  await button('All tools').click();
  await button('Site').click();
  await button('Obstacle').click();
  await page.mouse.click(...await xy(300,450));
  await page.keyboard.down('Control');
  await page.mouse.click(...await xy(660,475));
  await page.mouse.click(...await xy(620,620));
  await page.keyboard.up('Control');
  await page.mouse.click(...await xy(310,590));
  await button('Finish polygon').click();
  const raw=(await save()).roof.regions[0].points;
  expect(raw[1].y).toBe(raw[0].y);
  expect(raw[2].x).toBe(raw[1].x);
  expect(raw[3].y).not.toBe(raw[2].y);
  await field('Length (cm)').fill('325');
  await field('Side width (cm)').fill('150');
  await field('Rectangle angle (°)').fill('23');
  await button('Make rectangle').click();
  await expect(button('Apply rectangle')).toBeVisible();
  await field('Length (cm)').fill('270');
  await button('Apply rectangle').click();
  const [a,b,,c]=(await save(3)).roof.regions[0].points;
  expect(Math.hypot(b.x-a.x,b.y-a.y)).toBeCloseTo(270,4);
  expect(Math.hypot(c.x-a.x,c.y-a.y)).toBeCloseTo(150,4);
  expect((b.x-a.x)*(c.x-a.x)+(b.y-a.y)*(c.y-a.y)).toBeCloseTo(0,5);
});

test('move the roof with inverter wall anchors, cables and a shared tray',async({page})=>{
  const {button,field,save,xy}=await studio(page,true,false);
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Edit cable').click();
  await page.getByText('Roof tray to inverter',{exact:true}).click();
  await field('Include final earth cable').check();
  await field('Round sleeve to inverter').check();
  await button('Draw roof points').click();
  for(const x of [220,540])await page.mouse.click(...await xy(x,590));
  await page.keyboard.press('Enter');
  await button('Create inverter tray').click();
  const a=await save();
  await button('2D Layout').last().click();
  await button('Move / turn building').click();
  const start=await xy(430,360),end=await xy(550,410);
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move(...end,{steps:6});
  await page.mouse.up();
  const b=await save(3);
  const dx=b.roof.boundary[0].x,dy=b.roof.boundary[0].y;
  expect(dx).toBeCloseTo(120,0);expect(dy).toBeCloseTo(50,0);
  for(const k of ['structures','panels','inverters'])for(const [i,p] of a[k].entries()){
    expect(b[k][i].x).toBeCloseTo(p.x+dx);
    expect(b[k][i].y).toBeCloseTo(p.y+dy);
  }
  expect(b.inverters[0].wallMount).toEqual(a.inverters[0].wallMount);
  expect(b.cableTrays[0].a.x).toBeCloseTo(a.cableTrays[0].a.x+dx);
  expect(b.cableFit.routes[0].trayId).toBe(a.cableTrays[0].id);
  for(const [i,s] of a.strings.entries())for(const [j,p] of s.positive.entries()){
    expect(b.strings[i].positive[j].x).toBeCloseTo(p.x+dx);
    expect(b.strings[i].positive[j].y).toBeCloseTo(p.y+dy);
  }
});
