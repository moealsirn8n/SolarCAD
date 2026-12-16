import {test,expect} from './authenticated';

test.use({ribbon:'full'});

test('grid placement, structure edges, polarity, save and recover',async({page})=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await page.getByLabel('Grid columns').fill('3');
  await btn('Generate grid').click();
  await expect(page.locator('.array-review')).toContainText('6 panels');
  await expect(page.locator('[data-object]')).toHaveCount(0);
  await btn('Place panels').click();
  await expect(page.getByText('6 panels selected',{exact:true})).toBeVisible();
  await btn('+ row').click();
  await expect(page.getByText('3 rows · 3 columns')).toBeVisible();
  await btn('− Last column').click();
  await expect(page.getByText('3 rows · 2 columns')).toBeVisible();
  await btn('Flip structure ±').click();
  await btn('Save drawing').click();
  await page.waitForURL('**/designs/*/layout');
  await btn('Structure 1').click();
  await btn('+ column').click();
  await page.reload();
  await btn('Restore draft').click();
  await btn('Structure 1').click();
  await expect(page.getByText('3 rows · 3 columns')).toBeVisible();
});
test('area placement and roof measurements with editable site features',async({page})=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await page.getByText('Site & dimensions',{exact:true}).click();
  const corners=[[0,0],[1000,0],[1000,800],[0,800]];
  async function trace(name:string,points:number[][]){
    await btn(name).click();
    await page.waitForTimeout(100);
    const plan=page.getByLabel('Interactive roof plan');
    for(const [x,y] of points){
      const p=await plan.evaluate((el,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform((el as SVGSVGElement).getScreenCTM()!);return [p.x,p.y]},[x,y]);
      await page.mouse.click(p[0],p[1]);
    }
  }
  await trace('Measure distance',corners.slice(0,2));
  await btn('Save dimension').click();
  await expect(page.locator('.site-card')).toContainText('Distance · 10.00 m');
  await trace('Measure area',corners);
  await btn('Save dimension').click();
  await expect(page.locator('.site-card')).toContainText('Area · 80.00 m²');
  await trace('Draw roof face',corners);
  await btn('Finish polygon').click();
  await page.locator('.site-card summary').filter({hasText:'Roof face 1'}).click();
  await page.getByLabel('Slope (°)').fill('60');
  await page.getByLabel('Slope (°)').blur();
  await expect(page.locator('.site-card')).toContainText('Surface 160.00 m²');
  await btn('By area').click();
  await expect(page.locator('.array-review')).toContainText('24 panels');
  await btn('Place panels').click();
  await btn('Save drawing').click();
  await page.waitForURL('**/designs/*/layout');
  await page.reload();
  await page.getByText('Site & dimensions',{exact:true}).click();
  await expect(page.locator('.site-card')).toContainText('Area · 80.00 m²');
});

test('area drag, row string confirmation, undo, layer and anchor tracking',async({page})=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await page.getByLabel('Create structure').uncheck();
  await btn('By area').click();
  const plan=page.getByLabel('Interactive roof plan');
  const at=async(x:number,y:number)=>plan.evaluate((el,[x,y])=>{
    const pt=new DOMPoint(x,y).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
    return [pt.x,pt.y] as const;
  },[x,y]);
  await page.waitForTimeout(150);
  await page.mouse.move(...await at(100,100));
  await page.mouse.down();
  await page.mouse.move(...await at(440,530));
  await page.mouse.up();
  await expect(page.locator('.array-review')).toContainText('6 panels');
  await btn('Place panels').click();
  await btn('String by row').click();
  await expect(btn('String 1')).toHaveCount(0);
  await btn('Confirm row strings').click();
  await expect(btn('String 2')).toBeVisible();
  await btn('Undo').click();
  await btn('2D Layout').click();
  await expect(btn('String 2')).toHaveCount(0);
  await page.getByText('Site & dimensions',{exact:true}).click();
  await btn('Measure distance').click();
  await page.waitForTimeout(100);
  await page.mouse.click(...await at(0,0));
  await page.mouse.click(...await at(100,100));
  await btn('Save dimension').click();
  await expect(page.locator('.site-card')).toContainText('Distance · 1.41 m');
  await btn('Module 1').click();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.locator('.site-card')).toContainText('Distance · 1.35 m');
  await page.keyboard.press('Delete');
  await expect(page.locator('.site-card')).toContainText('Broken anchor');
  await btn('Undo').click();
  await expect(page.locator('.site-card')).toContainText('Distance · 1.35 m');
  await btn('Add layer').click();
  await btn('Move panels to layer').click();
  await btn('Hide layer').click();
  await expect(plan.locator('[data-object]')).toHaveCount(5);
  await btn('Show layer').click();
  await expect(plan.locator('[data-object]')).toHaveCount(6);
});

test('newer server version is protected when a local draft is recovered',async({page})=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await btn('Generate grid').click();
  await btn('Place panels').click();
  await btn('Save drawing').click();
  await page.waitForURL('**/designs/*/layout');
  const original=page.url();
  const api='/api/v1/drawings/'+original.split('/').at(-2);
  await btn('Flip ±').click();
  const saved=await (await page.request.get(api)).json();
  expect(saved.drawing.cadHistory.at(-1).action).toBe('Structures');
  const updated=await page.request.put(api,{data:{version:saved.version,drawing:{...saved.drawing,name:'Changed elsewhere'}}});
  expect(updated.ok()).toBeTruthy();
  await page.reload();
  await btn('Recover as copy').click();
  await btn('Save a copy').click();
  await expect(page).not.toHaveURL(original);
  expect((await (await page.request.get(api)).json()).drawing.name).toBe('Changed elsewhere');
  const copy=await (await page.request.get('/api/v1/drawings/'+page.url().split('/').at(-2))).json();
  expect(copy.drawing.panels.every((p:{flipped:boolean})=>p.flipped)).toBeTruthy();
});
