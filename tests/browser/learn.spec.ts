import {test,expect} from './authenticated';
import {readFileSync} from 'node:fs';

const guides:{id:string;title:string;steps:string[][];screens:string[];boxes:number[][]}[]=JSON.parse(readFileSync('apps/web/src/learn/guides.json','utf8'));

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
  await expect(page.locator('.lr-card')).toHaveCount(guides.length);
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

test('illustrated walkthroughs show a highlighted screenshot for every step',async({page})=>{
  test.setTimeout(150000);
  for(const {id,title,steps:instructions,screens,boxes} of guides){
    expect(screens,id).toHaveLength(instructions.length);
    expect(boxes,id).toHaveLength(instructions.length);
    for(const [x,y,w,h] of boxes){
      expect(x>=0&&y>=0&&w>0&&h>0&&x+w<=100.01&&y+h<=100.01,id).toBe(true);
    }
    await page.goto('/help#'+id);
    const steps=page.locator('.lr-step button');
    await expect(page.locator('.lr-lesson h2')).toHaveText(title);
    await expect(steps).toHaveCount(instructions.length);
    const picture=page.getByRole('button',{name:'Enlarge screenshot'});
    const files=new Set();
    for(const step of await steps.all()){
      await step.click();
      const img=picture.locator('img');
      await expect(img).toHaveAttribute('alt',await step.evaluate(el=>el.lastChild!.textContent!.trim()));
      await img.evaluate((el:HTMLImageElement)=>el.decode());
      const file=await img.getAttribute('src');
      expect(file,id).toBe('/learn/'+screens[files.size]+'.png');
      expect(files.has(file)).toBe(false);
      files.add(file);
      await expect(picture.locator('span')).toBeVisible();
    }
    await picture.click();
    await expect(page.locator('.lr-zoom img')).toHaveAttribute('src',(await picture.locator('img').getAttribute('src'))!);
    await expect(page.locator('.lr-zoom .lr-picture span')).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('mobile help keeps the selected photo beside the instruction and plays every example',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  for(const id of ['separate','tour','sun-film']){
    await page.goto('/help#'+id);
    const steps=page.locator('.lr-step');
    await steps.nth(1).locator('button').click();
    const picture=page.getByRole('button',{name:'Enlarge screenshot'});
    await picture.locator('img').evaluate((img:HTMLImageElement)=>img.decode());
    const bounds=(await picture.boundingBox())!;
    expect(bounds.y).toBeGreaterThan((await steps.nth(1).boundingBox())!.y);
    expect(bounds.y+bounds.height).toBeLessThan((await steps.nth(2).boundingBox())!.y);
    expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(390);
    const movie=page.locator('video');
    await movie.evaluate((el:HTMLVideoElement)=>el.play());
    await expect.poll(()=>movie.evaluate((el:HTMLVideoElement)=>el.currentTime)).toBeGreaterThan(0.2);
  }
});
