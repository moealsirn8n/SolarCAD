import {studyAndConnect} from './study';
import {test,expect,type Page} from './authenticated';

test.use({ribbon:'full'});

const tools=(page:Page)=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const label=(name:string)=>page.getByLabel(name,{exact:true});
  const contact=(n:number,pole:string)=>label('Module '+n+' '+pole);
  const module=(n:number)=>page.locator('[data-object][aria-label="Module '+n+'"]');
  return {button,label,contact,module};
};

test('quick trace backtracks, skips assigned modules and previews before commit',async({page})=>{
  const {button,module}=tools(page);
  await page.goto('/designer?blank');
  await page.getByText('Roof and array').click();
  await button('Fill available roof').click();
  await button('Electrical Design').click();
  await button('Quick connect').click();
  async function visit(n:number) {
    const b=(await module(n).boundingBox())!;
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:5});
  }
  await visit(1);
  await page.mouse.down();
  await visit(4);
  await page.mouse.up();
  await expect(button('Confirm string')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.wire-bar b')).toHaveText('3 modules');
  await page.keyboard.press('Escape');
  await expect(button('Confirm string')).toHaveCount(0);
  await expect(page.locator('.wire-bar b')).toHaveText('0 modules');
  await expect(button('String 1')).toHaveCount(0);
  await visit(1);
  await page.mouse.down();
  await visit(4);
  await visit(3);
  await page.mouse.up();
  await expect(page.locator('.wire-bar b')).toHaveText('3 modules');
  await expect(button('String 1')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(button('String 1')).toHaveCount(1);
  await visit(2);
  await page.mouse.down();
  await visit(5);
  await page.mouse.up();
  await expect(page.locator('.wire-bar b')).toHaveText('2 modules');
  await button('Confirm string').click();
  await button('Done').click();
  await expect(page.locator('.wire-sequence')).toHaveText('4 → 5');
  await button('Undo').click();
  await expect(button('String 2')).toHaveCount(0);
});

test('manual connections enforce polarity, join strings and allocate a free input',async({page})=>{
  const {button,contact,label}=tools(page);
  await page.goto('/');
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Delete string').click();
  await button('Connect + / −').click();
  await contact(1,'positive').click();
  await contact(2,'positive').click();
  await expect(page.getByRole('alert')).toContainText('opposite polarities');
  await contact(2,'negative').click();
  await contact(3,'positive').click();
  await contact(4,'negative').click();
  await contact(2,'positive').click();
  await contact(3,'negative').click();
  await expect(page.locator('.wire-sequence')).toHaveText('1 → 2 → 3 → 4');
  await contact(4,'positive').click();
  await label('INV-1 MPPT 2 positive').click();
  await expect(page.getByRole('alert')).toContainText('occupied');
  await label('INV-1 MPPT 1 positive').click();
  await expect(page.getByRole('combobox',{name:'Inverter input'}).locator('option:checked')).toHaveText('INV-1 / MPPT 1');
  await button('Reverse string').click();
  await expect(page.locator('.wire-sequence')).toHaveText('4 → 3 → 2 → 1');
});

test('route both leads, adjust a bend and reopen geometry',async({page})=>{
  const {button,label}=tools(page);
  await page.goto('/');
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Route +').click();
  const plan=label('Interactive roof plan');
  await plan.click({position:{x:150,y:170}});
  await button('Route −').click();
  await plan.click({position:{x:200,y:200}});
  await button('Drag cables').click();
  const bend=label('positive bend 1');
  const box=(await bend.boundingBox())!;
  const before=await bend.getAttribute('x');
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+40,box.y+50,{steps:5});
  await page.mouse.up();
  await expect(bend).not.toHaveAttribute('x',before!);
  const saved=await bend.getAttribute('x');
  await label('String name').fill('East');
  await label('String name').blur();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  await page.reload();
  await button('Electrical Design').click();
  await button('East').click();
  await button('Drag cables').click();
  await expect(bend).toHaveAttribute('x',saved!);
  await expect(label('negative bend 1')).toHaveCount(1);
  await button('Reset cable routes').click();
  await expect(label('positive bend 3')).toHaveCount(1);
  const segment=label('positive segment 2');
  const handle=(await segment.boundingBox())!;
  const originalY=await segment.getAttribute('cy');
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
  await page.mouse.down();
  await page.mouse.move(handle.x,handle.y+30,{steps:5});
  await page.mouse.up();
  await expect(segment).not.toHaveAttribute('cy',originalY!);
});

test('auto string, direct MPPT, jumper edits, 3D and versioned yield',async({page})=>{
  test.setTimeout(Math.max(test.info().timeout,45000));
  const {button,label}=tools(page);
  await page.goto('/');
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Delete string').click();
  await label('Modules per string').fill('9');
  await button('Create strings').click();
  await expect(page.locator('.wire-sequence')).toHaveText('1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 12');
  await button('String 1').dragTo(button('MPPT 1 · Free'));
  await expect(button('MPPT 1 · String 1')).toBeVisible();
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  await studyAndConnect(page);
});
