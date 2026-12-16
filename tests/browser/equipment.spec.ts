import {test,expect} from './authenticated';
test('full size datasheet, card replacement, mobile and historical revision',async({page})=>{
  test.setTimeout(Math.max(test.info().timeout,60000));
  await page.goto('/catalog');
  await page.getByLabel('Category').selectOption('Battery');
  await page.getByLabel('Manufacturer',{exact:true}).fill('Storage');
  await page.getByLabel('Model',{exact:true}).fill('Rack Q5');
  await page.locator('input[name="capacity"]').fill('5');
  const pdf=await page.pdf({format:'A4'});
  // Pad just before the cross-reference pointer so page offsets stay intact.
  const i=pdf.lastIndexOf('startxref');
  expect(i).toBeGreaterThan(0);
  const padded=Buffer.concat([pdf.subarray(0,i),Buffer.from('%'),Buffer.alloc(10485760-pdf.length-2,0x20),Buffer.from('\n'),pdf.subarray(i)]);
  await page.getByLabel('Datasheet file').setInputFiles({name:'full-limit.pdf',mimeType:'application/pdf',buffer:padded});
  const image=await page.screenshot();
  await page.getByLabel('Thumbnail file').setInputFiles({name:'rack.png',mimeType:'image/png',buffer:image});
  await expect(page.getByAltText('New thumbnail')).toBeVisible();
  const response=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/catalog/'));
  await page.getByRole('button',{name:'Publish model'}).click();
  const submitted=await response;
  expect(submitted.status()).toEqual(200);
  const detail=page.locator('.eq-detail');
  await detail.getByText('Datasheet').click();
  await expect(page.getByLabel('Datasheet preview')).toBeVisible();
  await page.getByRole('button',{name:'Close preview'}).click();
  await page.getByLabel('Thumbnail file').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:image});
  await page.getByRole('button',{name:'Publish revision 2'}).click();
  await expect(detail.getByAltText('replacement.jpg')).toBeVisible();
  await expect(detail.getByText('Datasheet')).toBeVisible();
  await page.getByRole('combobox',{name:'Revision',exact:true}).selectOption('1');
  await expect(detail.getByAltText('rack.jpg')).toBeVisible();
  await page.setViewportSize({width:375,height:812});
  await page.goto('/catalog');
  await page.getByRole('searchbox').fill('Rack Q5');
  const card=page.getByRole('article',{name:'Storage Rack Q5'});
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByAltText('replacement.jpg')).toBeVisible();
  await expect(card.getByText('Datasheet')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('publishes module with a positive Isc coefficient and an unknown Vmp coefficient',async({page})=>{
  await page.goto('/catalog');
  const values={manufacturer:'Module test',model:'650',widthMm:1134,heightMm:2382,watts:650,voc:50.28,vmp:41.58,imp:15.64,
    isc:16.44,systemV:1500,vocCoeff:-.25,iscCoeff:.045};
  for(const [k,v] of Object.entries(values))await page.locator('input[name="'+k+'"]').fill(String(v));
  const vmp=page.locator('input[name=vmpCoeff]');
  await vmp.fill('0.045');
  expect(await vmp.evaluate((el:HTMLInputElement)=>el.validationMessage)).toContain('Isc');
  await vmp.clear();
  const response=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/catalog/'));
  await page.getByRole('button',{name:'Publish model'}).click();
  expect((await response).status()).toEqual(200);
  await expect(page.getByRole('row').filter({hasText:'Isc (%/°C)'})).toContainText('0.045');
  const list=(await (await page.request.get('/api/v1/catalog')).json()).models;
  const model=list.find((m:{data:{model:string}})=>m.data.model==='650');
  expect(model.data).toMatchObject(values);
  expect(model.data).not.toHaveProperty('vmpCoeff');
});
