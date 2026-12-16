import {expect,test} from './authenticated';
import {randomUUID} from 'node:crypto';

test('workspace search opens a saved drawing and its SLD history',async({page})=>{
  const name='Workspace '+randomUUID().slice(0,8);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/workspace');
  await expect(page.getByText('Design studio',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'+ New drawing'}).click();
  await page.getByLabel('Drawing name').fill(name);
  await page.getByLabel('Drawing name').blur();
  await button('Single-line Diagram').click();
  await button('Save new SLD revision').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  const saved=page.url();
  await button('File').click();
  await page.getByRole('link',{name:'Workspace',exact:true}).click();
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('link',{name:new RegExp(name)}).click();
  await expect(page).toHaveURL(saved);
  await expect(page.getByRole('heading',{name})).toBeVisible();
  await button('Single-line Diagram').click();
  await page.getByLabel('Saved SLD revisions').selectOption('1');
  await expect(page.getByText(/Read-only SLD v1/)).toBeVisible();
});
