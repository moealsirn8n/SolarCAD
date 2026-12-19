import {randomUUID} from 'node:crypto';
import {test,expect} from './authenticated';

test('dashboard charts filter the project list and theme follows the workspace into CAD',async({page})=>{
  const id=randomUUID();
  const project=await page.request.put('/api/v1/projects/'+id,{data:{version:0,data:{
    name:'Marina Heights',reference:'MH',client:'',system:'ON_GRID',brief:'',archived:false
  }}});
  expect(project.status()).toBe(200);
  await page.goto('/dashboard');
  const chart=page.getByRole('region',{name:'Monthly project chart'});
  const stages=page.getByRole('region',{name:'Project design status'});
  const row=page.getByRole('link',{name:'Marina Heights',exact:true});
  await chart.getByRole('button',{name:'Projects',exact:true}).click();
  const month=chart.getByRole('button',{name:/ · 1 projects?$/});
  await month.click();
  await expect(month).toHaveAttribute('aria-pressed','true');
  await expect(row).toBeVisible();
  await stages.getByRole('button',{name:/In design/}).click();
  await expect(row).toBeHidden();
  await stages.getByRole('button',{name:'Clear chart filter'}).click();
  await expect(row).toBeVisible();
  await page.getByRole('button',{name:'Dark mode'}).click();
  await page.reload();
  await page.getByRole('button',{name:'Light mode'}).click();
  await page.goto('/designer?blank');
  await expect(page.getByRole('button',{name:'Dark mode'})).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-appearance','light');
});

test('CAD selection menu edits the selected frame, keyboard closes it and tablet drawers share the canvas',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/designer?blank');
  await button('Panel array').click();
  await button('Apply array').click();
  const frame=button('Structure 1');
  await frame.click({button:'right'});
  const menu=page.getByRole('menu');
  await expect(menu.getByRole('menuitem',{name:'Reverse facing'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await button('Lock selected structures').click();
  await expect(button('Unlock selected structures')).toBeVisible();
  await button('Undo').click();
  await frame.click();
  await button('Selection menu').click();
  await expect(menu.getByRole('menuitem',{name:'Lock position'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('group',{name:'Panel size'}).getByRole('button',{name:'Wide'}).click();
  await expect(page.locator('.ed-body .ed-side.props')).toHaveCSS('width','316px');
  await page.setViewportSize({width:820,height:1024});
  await expect(button('Properties')).toHaveAttribute('aria-pressed','false');
  await button('Explorer').click();
  await expect(frame).toBeVisible();
  await button('Properties').click();
  await expect(frame).toBeHidden();
  await expect(page.locator('.ed-body .ed-side.props')).toBeVisible();
  await button('Properties').click();
  await expect(page.getByLabel('Interactive roof plan')).toBeVisible();
  await page.setViewportSize({width:1280,height:900});
  await button('3D').click();
  const scene=page.getByLabel('Interactive 3D site');
  await button('3D selection menu').click();
  await expect(menu.getByRole('menuitem',{name:'Adjust tilt'})).toBeVisible();
  await page.keyboard.press('Escape');
  await scene.click({button:'right',position:{x:64,y:170}});
  await menu.getByRole('menuitem',{name:'Fit site'}).click();
  await button('3D properties').click();
  await expect(button('3D properties')).toHaveAttribute('aria-expanded','false');
  await button('3D properties').click();
  await button('Single-line Diagram').click();
  await page.locator('.sheet-paper svg').first().click({button:'right'});
  await menu.getByRole('menuitem',{name:'Fit sheet'}).click();
  await button('Add component').click();
  await button('Selection menu').click();
  await expect(menu.getByRole('menuitem',{name:'Remove component'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test.describe('tablet canvas',()=>{
  test.use({hasTouch:true,viewport:{width:820,height:1024}});
  test('a tap opens the selected object actions without a mouse',async({page})=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await page.goto('/designer?blank');
    await button('Panel array').tap();
    await button('Apply array').tap();
    if(await button('Properties').getAttribute('aria-pressed')==='true')await button('Properties').tap();
    await button('Selection menu').tap();
    await page.getByRole('menuitem',{name:'Lock position'}).tap();
    await expect(button('Unlock selected structures')).toBeVisible();
    await button('Explorer').tap();
    await button('Structure 1').tap();
    await expect(button('Properties')).toHaveAttribute('aria-pressed','true');
    await expect(button('Explorer')).toHaveAttribute('aria-pressed','false');
  });
});

test('drawing selection, hover and archive confirmation stay readable in dark mode',async({page})=>{
  await page.goto('/designer?blank');
  await page.getByRole('button',{name:'Save drawing',exact:true}).click();
  await expect(page.getByText('Saved · v1',{exact:true})).toBeVisible();
  await page.evaluate(()=>localStorage.setItem('sc.appearance','dark'));
  for(const path of ['/dashboard','/drawings']){
    await page.goto(path);
    const section=page.locator('.workspace');
    const row=section.locator('.drawing-record').first();
    await row.hover();
    async function check(selector:string){
      const ratio=await section.locator(selector).first().evaluate(node=>{
        const luminance=(color:string)=>(color.match(/[\d.]+/g)??[]).slice(0,3).reduce((sum,value,i)=>{
          const c=Number(value)/255;
          return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
        },0);
        let surface=node;
        while(surface.parentElement&&getComputedStyle(surface).backgroundColor==='rgba(0, 0, 0, 0)')surface=surface.parentElement;
        const fg=luminance(getComputedStyle(node).color),bg=luminance(getComputedStyle(surface).backgroundColor);
        return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
      });
      expect(ratio,selector).toBeGreaterThanOrEqual(4.5);
    }
    await check('.drawing-select label');
    await check('.drawing-record strong');
    await check('.drawing-record time');
    await row.getByRole('checkbox').check();
    await check('.drawing-record small');
    await check('.drawing-select span');
    await section.getByRole('button',{name:'Delete selected'}).click();
    await check('.drawing-confirm li');
    await page.keyboard.press('Escape');
    await section.getByRole('button',{name:'Drawing cards'}).click();
    await check('.drawing-record strong');
    await section.getByRole('button',{name:'Drawing list'}).click();
  }
});
