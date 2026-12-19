import {test,expect,type Page} from './authenticated';
import {readFile} from 'node:fs/promises';

async function setup(page:Page){
  await page.setViewportSize({width:1620,height:980});
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const cabinet=page.getByRole('region',{name:'Boards and combiners'});
  const action=(name:string)=>cabinet.getByRole('button',{name,exact:true});
  const plan=page.getByLabel('Interactive roof plan',{exact:true});
  async function pick(x:number,y:number){
    const p=await plan.evaluate((s,p)=>{
      const v=new DOMPoint(p.x,p.y).matrixTransform((s as SVGSVGElement).getScreenCTM()!);
      return {x:v.x,y:v.y};
    },{x,y});
    await page.mouse.click(p.x,p.y);
  }
  async function save(name='Save drawing'){
    const request=page.waitForResponse(r=>r.request().method()==='PUT'&&/^\/api\/v1\/drawings\/[^/]+$/.test(new URL(r.url()).pathname));
    await button(name).click();
    const response=await request;
    expect(response.status(),await response.text()).toBe(200);
    const readback=await page.request.get(response.url());
    expect(readback.status(),await readback.text()).toBe(200);
    const saved=await readback.json();
    expect(saved.version).toBe((await response.json()).version);
    expect(saved.drawing).toBeDefined();
    return saved.drawing;
  }
  return {button,cabinet,action,plan,pick,save};
}

test('place, assign, move and reopen cabinets with independent SLD connections',async({page})=>{
  const {button,cabinet,action,plan,pick,save}=await setup(page);
  await button('Electrical Design').click();
  await action('+ AC board').click();await pick(740,575);
  await cabinet.getByLabel('Equipment tag').fill('Main AC');
  await cabinet.getByLabel('Board ways').fill('6');
  await cabinet.getByLabel('Rating (A)').fill('65');
  await action('Update board').click();
  await action('Connect inverter').click();
  await expect(cabinet).toContainText('Way 1 · INV-1');
  await expect(action('Connect inverter')).toBeDisabled();
  await action('Add bend').click();
  const bend=plan.getByLabel('Cable bend 1').first();
  const p=(await bend.boundingBox())!;
  await page.mouse.move(p.x+5,p.y+5);await page.mouse.down();await page.mouse.move(p.x+36,p.y+20,{steps:6});await page.mouse.up();
  await action('+ DC combiner').click();await pick(755,145);
  await cabinet.getByLabel('Equipment tag').fill('Roof DC');
  await cabinet.getByLabel('Output arrangement').selectOption('Combined');
  await action('Update box').click();
  await action('Connect string').click();await action('Connect string').click();
  await expect(cabinet).toContainText('String inputs · 2/4');
  await expect(plan.locator('[data-cabinet-run]')).toHaveCount(2);
  const dc=plan.getByLabel('Roof DC',{exact:true});
  const origin=await dc.getAttribute('transform');
  const box=(await dc.boundingBox())!;
  await page.mouse.move(box.x+25,box.y+23);await page.mouse.down();
  await page.mouse.move(box.x+66,box.y+38,{steps:6});await page.mouse.up();
  await expect(dc).not.toHaveAttribute('transform',origin!);
  await page.keyboard.press('Control+z');await expect(dc).toHaveAttribute('transform',origin!);
  await page.keyboard.press('Control+y');
  const d=await save();
  const [board]=d.engineering.boards,[combiner]=d.engineering.combiners;
  expect(board.inlets).toEqual([{inverter:d.inverters[0].id,way:1}]);
  expect(d.engineering.runs[0].points).toHaveLength(3);
  expect(d.strings.map((s:{combiner:unknown})=>s.combiner)).toEqual([{id:combiner.id,input:1},{id:combiner.id,input:2}]);
  await page.reload();
  await expect(plan.locator('[data-cabinet]')).toHaveCount(2);
  await button('3D').click();
  await expect(page.getByLabel('Interactive 3D site',{exact:true})).toBeVisible();
  await button('Single-line Diagram').click();
  await expect(page.locator('[data-part="'+board.id+'"]')).toContainText('Main AC');
  await expect(page.locator('[data-part="'+combiner.id+'"]')).toContainText('Roof DC');
  await expect(page.locator('[data-wire]')).toHaveCount(4);
  await expect(page.locator('[data-wire="ac/'+board.id+'/'+d.inverters[0].id+'"]')).toHaveCount(1);
  await expect(page.locator('.sheet-paper svg').first()).toBeVisible();
  await page.locator('[data-part="'+board.id+'"]').click();
  await button('Edit in Electrical Design').click();
  await action('Delete board').click();await action('Confirm delete').click();
  await expect(plan.locator('[data-cabinet]')).toHaveCount(1);
  await dc.click();
  await action('Delete box').click();await action('Confirm delete').click();
  await expect(plan.locator('[data-cabinet]')).toHaveCount(0);
  const cleared=await save();
  expect(cleared.strings).toHaveLength(2);
  expect(cleared.strings.every((s:{inverter:string|null})=>!s.inverter)).toBe(true);
  expect(cleared.engineering.runs).toEqual([]);
});

test('enter sourced thermal inputs without replacing the equipment and regenerate electrical schedules',async({page},info)=>{
  const {button,save,action,pick}=await setup(page);
  await button('Electrical Design').click();
  await action('+ AC board').click();await pick(740,575);await action('Connect inverter').click();
  await action('+ DC combiner').click();await pick(755,145);await action('Connect string').click();
  const original=await save();
  await button('Exports').click();
  await expect(page.locator('.rev-roof')).toContainText('ACDB-1');
  await expect(page.locator('.rev-roof')).toContainText('CB-1');
  await page.getByText('Voltage inputs · 0/2 strings ready').click();
  const v=page.locator('.voltage-inputs');
  await expect(v).toContainText('Add Voc');
  await v.getByLabel('Cold cell (°C)').fill('-10');
  await v.getByLabel('Hot cell (°C)').fill('70');
  await v.getByLabel('Voc (%/°C)').fill('-0.28');
  await v.getByLabel('Vmp (%/°C)').fill('-0.35');
  await v.getByLabel('Coefficient source').fill('Synthetic regression fixture');
  await expect(v).toContainText('645.62 V');
  await expect(v).toContainText('414.51 V');
  await button('Apply voltage inputs').click();
  const next=await save('Save latest changes');
  expect(next.ratings).toEqual(original.ratings);
  expect(next.engineering.thermal[0].source).toBe('Synthetic regression fixture');
  await expect(page.getByLabel('Source revision')).toHaveValue('2');
  await page.reload();
  await expect(page.getByText('Voltage inputs · 2/2 strings ready')).toBeVisible();
  await page.getByLabel('Electrical calculations',{exact:true}).check();
  for(const format of ['pdf','xlsx']){
    await page.getByLabel('Report type').selectOption(format);
    await button('Generate '+format.toUpperCase()).click();
    const card=page.locator('.export-center aside article').filter({hasText:format==='pdf'?'Drawing set':'Excel schedules'}).first();
    await expect(card).toContainText('ready',{timeout:18000});
    const [file]=await Promise.all([page.waitForEvent('download'),card.getByText('Download',{exact:true}).click()]);
    const output=info.outputPath('calculated.'+format);
    await file.saveAs(output);
    expect((await readFile(output)).byteLength).toBeGreaterThan(2000);
  }
});
