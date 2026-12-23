import {test,expect} from './authenticated';

test.use({ribbon:'default'});

test('ribbon tools open the requested preview and cancel without changing the drawing',async({page},info)=>{
  await page.setViewportSize({width:1366,height:850});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const tab=(name:string)=>page.getByRole('navigation',{name:'Ribbon'}).getByRole('button',{name,exact:true}).click();
  const run=(name:string)=>page.locator('.rb-track').getByRole('button',{name,exact:true}).click();
  await page.goto('/designer?blank');
  const levels=page.getByRole('dialog',{name:'Roof levels and panels'});
  await expect(button('Review & fix')).toBeEnabled();
  await page.screenshot({path:info.outputPath('Home.png'),clip:{x:0,y:0,width:1366,height:160}});
  await page.keyboard.press('Control+k');
  await page.getByLabel('Find command').fill('fit row');
  await page.keyboard.press('Enter');
  await expect(levels.getByRole('button',{name:'Fit row',exact:true,pressed:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(levels).toHaveCount(0);
  for(const [group,names] of Object.entries({
    Site:['Roof levels','Raise area'],
    Panels:['Fill roof','Fit row','Move panels'],
    Structures:['Mounting presets','Match structure','Align to edge'],
    Electrical:['Strings & MPPTs','Routes & cables'],
    Annotate:['Edit dimensions'],
    View:['Saved 2D views','Straighten'],
  })){
    await tab(group);
    await page.screenshot({path:info.outputPath(group+'.png'),clip:{x:0,y:0,width:1366,height:160}});
    for(const name of names){
      await run(name);
      if(name==='Straighten'){
        await expect(button('Straighten view')).toHaveAttribute('aria-pressed','true');
      }else if(group==='Annotate'){
        await expect(button('Dimensions')).toBeVisible();
      }else{
        if(group==='View')await expect(page.getByRole('dialog',{name:'2D views'})).toBeVisible();
        else if(group==='Electrical'){
          const planner=page.getByRole('dialog',{name:'Plan wiring'});
          await expect(planner.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true');
          await expect(planner.locator('footer .primary')).toBeDisabled();
        }else{
          const tool=group==='Structures'?['Preset','Match','Align'][names.indexOf(name)]:name==='Roof levels'?'Dimensions':name;
          await expect(levels.getByRole('button',{name:tool,exact:true,pressed:true})).toBeVisible();
        }
        if(name==='Roof levels')await page.keyboard.press('Escape');
        else await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    }
  }
  await tab('Electrical');
  for(const name of ['Trace circuits','Find inverter','Validation center'])
    await expect(page.locator('.rb-track').getByRole('button',{name,exact:true})).toBeVisible();
  for(const [name,tag] of [['Place AC board','ACDB-1'],['Place DC box','CB-1']]){
    await run(name);
    await expect(page.getByText('Click on the drawing to place '+tag+'.')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await tab('Output');
  await page.screenshot({path:info.outputPath('Output.png'),clip:{x:0,y:0,width:1366,height:160}});
  await run('Review & fix');
  await expect(page.getByRole('region',{name:'Layout and connectivity checks'})).toBeVisible();
  await expect(page.getByText('Unsaved changes',{exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Site, Electrical and View go directly to the selected 3D tool',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  for(const [group,name,selector] of [
    ['Site','Roof walls','[aria-label="Roof wall settings"]'],
    ['Site','Villa wall','[aria-label="Add villa wall"]'],
    ['Electrical','Mount equipment','.db-pick-hint'],
    ['View','Shade map','[aria-label="Shade sources"]'],
    ['View','3D views','dialog[aria-label="3D views"]']
  ]){
    await button(group).click();
    await page.locator('.rb-track').getByRole('button',{name,exact:true}).click();
    await expect(page.locator(selector)).toBeVisible();
    if(name==='3D views')await page.keyboard.press('Escape');
    await button('2D Layout').click();
  }
});

test('the tabbed ribbon opens in both workspaces and remembers explicit choices',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const ribbon=page.getByRole('navigation',{name:'Ribbon'});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/designer?blank');
  await expect(ribbon.locator('button[aria-pressed]'))
    .toHaveText(['Home','Site','Panels','Structures','Electrical','Annotate','View','Output']);
  for(const width of [960,1280,1366,1440]){
    await page.setViewportSize({width,height:900});
    await expect(button('Output')).toBeInViewport();
    await expect(page.getByRole('heading',{name:'Untitled rooftop'})).toBeInViewport();
    await expect.poll(()=>page.locator('.design-mast').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await button('Site').click();
  await expect(button('Draw roof')).toBeInViewport();
  await page.getByRole('combobox',{name:'Designer workspace'}).selectOption('Advanced');
  await button('2D Layout').click();
  await button('Structures').click();
  await expect(button('Draw structure')).toBeInViewport();
  await button('Compact ribbon').click();
  await page.reload();
  await expect(ribbon).toBeHidden();
  await button('All tools').click();
  await page.reload();
  await expect(button('Panels')).toBeInViewport();
});

test('phones start with the compact toolbar',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/designer?blank');
  await expect(page.getByRole('button',{name:'All tools',exact:true})).toBeInViewport();
});

test('roof dimensions remain accessible with the full ribbon or a hidden inspector',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:1600,height:940});
  await page.goto('/designer?blank');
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
  await button('Compact ribbon').click();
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
    await expect(button('All tools')).toBeInViewport();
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
