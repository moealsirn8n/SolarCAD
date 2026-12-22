import {test,expect} from './authenticated';

test('roof dimensions remain accessible with the full ribbon or a hidden inspector',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:1600,height:940});
  await page.goto('/designer?blank');
  await button('All tools').click();
  await button('Collapse inspector').click();
  await expect(button('Roof dimensions')).toBeInViewport();
  await button('Roof dimensions').click();
  await expect(button('Import roof plan')).toBeInViewport();
  await button('Collapse inspector').click();
  await button('Collapse explorer').click();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Find command').fill('roof dimensions');
  await page.keyboard.press('Enter');
  await expect(button('Import roof plan')).toBeInViewport();
});

test('CAD ribbon, coordinates, toggles, command entry and context actions',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await button('All tools').click();
  await button('Site').click();
  await expect(button('Draw roof')).toBeVisible();
  await expect(button('Draw structure')).toHaveCount(0);
  await button('Minimize ribbon').click();
  await expect(button('Draw roof')).toBeHidden();
  await button('Expand ribbon').click();
  await button('Panels').click();
  await expect(button('Draw roof')).toHaveCount(0);
  await expect(button('Engineering')).toHaveCount(0);
  await expect(page.getByText('0 panels selected')).toHaveCount(0);
  await button('Preview panel grid').click();
  await button('Place panels').click();
  const plan=page.getByLabel('Interactive roof plan');
  const items=plan.locator('[aria-label^="Module "]');
  await expect(items).toHaveCount(8);
  await button('Toggle PV modules').click();
  await expect(items).toHaveCount(0);
  await button('Toggle PV modules').click();
  const pos=await plan.boundingBox();
  await items.first().click();
  await expect(plan).toHaveCSS('touch-action','none');
  expect((await plan.boundingBox())!.height).toBe(pos!.height);
  await expect(page.locator('.ed-status output')).not.toHaveText('0.00, 0.00, 0.00');
  await items.first().click({button:'right'});
  await page.getByRole('menuitem',{name:'Flip sides'}).click();
  await expect(page.locator('.geometry-data')).toContainText('Left');
  const command=page.getByLabel('CAD command',{exact:true});
  await command.fill('ortho');
  await command.press('Enter');
  await expect(button('Ortho')).toHaveAttribute('aria-pressed','true');
  await button('Polar').click();
  await expect(button('Ortho')).toHaveAttribute('aria-pressed','false');
  await button('Electrical').click();
  await button('Quick connect').click();
  await expect(button('Quick connect')).toHaveAttribute('aria-pressed','true');
  await button('Home').click();
  await expect(button('2D Layout')).toHaveAttribute('aria-pressed','true');
  await button('Compact ribbon').click();
  await expect(button('Panel array')).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

test('compact tools follow selection and stay within the phone viewport',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await expect(button('Orientation')).toBeHidden();
  await button('Panel array').click();
  await expect(button('Orientation')).toBeVisible();
  await button('Apply array').click();
  await expect(button('Tilt')).toBeVisible();
  await button('Select').focus();
  await page.keyboard.press('ArrowRight');
  await expect(button('Brush select')).toBeFocused();
  for(const width of [1366,960,768,390,320]){
    await page.setViewportSize({width,height:844});
    for(const selector of ['.design-mast','.studio-toolbar']){
      await expect.poll(()=>page.locator(selector).evaluate(el=>el.scrollWidth-el.clientWidth),{message:selector+" overflow at "+width+"px"}).toBeLessThanOrEqual(1);
    }
  }
  await button('More').click();
  const tools=page.getByRole('dialog',{name:'More CAD tools'});
  await expect(tools.getByRole('button',{name:'Fast string'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tools).toBeHidden();
  await expect(button('More')).toBeFocused();
  await expect(page.getByText('8 panels selected',{exact:true})).toBeVisible();
  await button('All tools').click();
  await page.getByLabel('Ribbon section').selectOption('Site');
  await expect(button('Draw roof')).toBeVisible();
  await expect(button('Draw structure')).toHaveCount(0);
});
