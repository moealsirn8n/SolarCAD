import {test,expect} from './authenticated';

test('help search, categories, screenshot zoom, saved steps and mobile links',async({page})=>{
  await page.goto('/help');
  const search=page.getByRole('searchbox');
  await page.getByRole('navigation',{name:'Guide categories'}).getByRole('button',{name:/Cable routing/}).click();
  await expect(page.locator('.lr-card').first()).toContainText('Cable routing');
  await search.fill('How do I increase my building height?');
  await page.getByRole('button',{name:/Change the height/}).click();
  await expect(page).toHaveURL(/help#height$/);
  await page.getByRole('button',{name:'Enlarge screenshot'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Step complete').check();
  await page.reload();
  await expect(page.locator('.lr-step button').first()).toContainText('✓');
  await page.getByRole('button',{name:/Back to guides/}).click();
  await page.setViewportSize({width:390,height:820});
  for(const phrase of ['multiple roofs','invite a teammate','export cables','reset password','project duplicate']){
    await search.fill(phrase);
    await expect(page.locator('.lr-card').first()).toBeVisible();
    expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await search.fill('zzzzzzz');
  await page.getByRole('button',{name:'Show all guides'}).click();
  await expect(page.locator('.lr-card')).toHaveCount(64);
  for(const phrase of ['sleeve bends','earth cable order','keep current arrangement','contextual shortcuts','flip polarity','tray bypass']){
    await search.fill(phrase);
    await expect(page.locator('.lr-card').first()).toBeVisible();
  }
  await search.fill('');
  const images=await page.locator('.lr-card img').evaluateAll(nodes=>nodes.map(n=>(n as HTMLImageElement).src));
  for(const url of new Set(images)){
    const res=await page.request.get(url);
    expect(res.headers()['content-type']).toContain('image/png');
  }
});

test('help stays inside the workspace and designer',async({page})=>{
  for(const path of ['/dashboard','/projects','/designer?blank']){
    await page.goto(path);
    const help=page.getByRole('button',{name:'Help center',exact:true});
    await help.click();
    const dialog=page.getByRole('dialog',{name:'Help center'});
    await dialog.getByRole('searchbox').fill('sleeve');
    await dialog.getByRole('button',{name:/Check the sleeve/}).click();
    await dialog.getByRole('button',{name:'Enlarge screenshot'}).click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
    await expect(help).toBeFocused();
  }
});
