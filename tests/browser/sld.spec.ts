import {test,expect,type Page} from './authenticated';
import {readFile} from 'node:fs/promises';

function controls(page:Page){
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const part=(name:string)=>page.locator('[data-part][aria-label="'+name+'"]');
  return {button,field,part};
}

test('live source, component editing, routing, undo and preserved revisions',async({page})=>{
  const {button,field,part}=controls(page);
  await page.goto('/');
  await button('Single-line Diagram').click();
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await field('Company').fill('Test Engineering');
  await field('Drawing number').fill('PV-12');
  await page.getByRole('combobox',{name:'Symbol'}).selectOption('Meter');
  await button('Add component').click();
  await field('Name').fill('Main meter');
  await page.getByRole('combobox',{name:'From'}).selectOption({label:'INV-1'});
  await button('Connect').click();
  await field('Connection label').fill('Output');
  await field('Cable type / size / reference').fill('C-1');
  await button('Add route bend').click();
  const bend=field('Bend 1');
  const before=await bend.getAttribute('cy');
  const box=(await bend.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x,box.y+38,{steps:5});
  await page.mouse.up();
  await expect(bend).not.toHaveAttribute('cy',before!);
  await button('Undo').click();
  await expect(bend).toHaveAttribute('cy',before!);
  await button('Redo').click();
  const moved=await bend.getAttribute('cy');
  await button('Save new SLD revision').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  await part('String 1').click();
  await page.keyboard.press('Delete');
  await expect(part('String 1')).toHaveCount(1);
  await button('Edit in Electrical Design').click();
  await button('Delete string').click();
  await button('Single-line Diagram').click();
  await expect(part('String 1')).toHaveCount(0);
  await expect(part('Main meter')).toHaveCount(1);
  await button('Save new SLD revision').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  await page.reload();
  await button('Single-line Diagram').click();
  await field('Saved SLD revisions').selectOption('1');
  await expect(part('String 1')).toHaveCount(1);
  await expect(field('Company')).toBeDisabled();
  await expect(button('Undo')).toBeDisabled();
  await expect(button('Save drawing')).toBeDisabled();
  await expect(page.getByText(/Source drawing has changed/)).toBeVisible();
  await button('Return to live drawing').click();
  await page.getByText('Output',{exact:true}).click();
  await expect(bend).toHaveAttribute('cy',moved!);
  await expect(field('Cable type / size / reference')).toHaveValue('C-1');
  await button('Remove connection').click();
  await expect(page.locator('[data-wire]')).toHaveCount(1);
  await part('Main meter').click();
  await button('Remove component').click();
  await expect(part('Main meter')).toHaveCount(0);
});

test('move, auto-arrange and export the working sheet without editing handles',async({page})=>{
  const {button,field,part}=controls(page);
  await page.goto('/');
  await button('Single-line Diagram').click();
  const inv=part('INV-1');
  const initial=await inv.getAttribute('transform');
  const box=(await inv.boundingBox())!;
  await page.mouse.move(box.x+20,box.y+20);
  await page.mouse.down();
  await page.mouse.move(box.x-35,box.y+66,{steps:4});
  await page.mouse.up();
  await expect(inv).not.toHaveAttribute('transform',initial!);
  await button('Auto-arrange').click();
  await expect(inv).toHaveAttribute('transform',initial!);
  await field('Title').fill('East & West');
  for(const format of ['SVG','PNG']){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export '+format).click()]);
    const bytes=await readFile(await file.path());
    if(format==='SVG'){
      expect(bytes.toString()).toContain('East &amp; West');
      expect(bytes.toString()).toContain('INV-1 / MPPT 2');
      expect(bytes.toString()).not.toContain('data-ui');
    }else expect(bytes.subarray(1,4).toString()).toBe('PNG');
  }
  await page.emulateMedia({media:'print'});
  await expect(page.locator('.sheet-paper svg')).toBeVisible();
  await expect(button('Add component')).toHaveCount(0);
  expect((await page.pdf({landscape:true})).length).toBeGreaterThan(1000);
});
