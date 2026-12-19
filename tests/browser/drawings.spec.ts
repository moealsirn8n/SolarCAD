import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';

async function save(page:Page,name:string,path='/api/v1/drawings/'+randomUUID(),version=0){
  const drawing={name,roof:{width:1000,height:800,setback:20},panels:[],inverters:[],strings:[]};
  expect((await page.request.put(path,{data:{version,drawing}})).status()).toBe(200);
  return path;
}
const archived=async(page:Page,path:string)=>(await (await page.request.get(path)).json()).archived;
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const select=(page:Page,name:string)=>page.getByRole('checkbox',{name:'Select '+name,exact:true});

test('delete a single drawing only after confirmation and restore from the list',async({page})=>{
  const roof=await save(page,'East roof');
  const other=await save(page,'West roof');
  await page.goto('/drawings');
  await select(page,'West roof').check();
  const remove=button(page,'Delete East roof');
  const modal=page.getByRole('dialog',{name:'Delete drawing?'});
  await remove.click();
  await expect(modal).toContainText('East roof');
  await expect(modal).not.toContainText('West roof');
  await expect(button(page,'Cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(remove).toBeFocused();
  expect(await archived(page,roof)).toBe(false);
  await remove.click();
  await button(page,'Delete drawing').click();
  await expect(page.getByText('1 drawing moved to the archive.')).toBeVisible();
  await expect(select(page,'West roof')).toBeChecked();
  await expect(remove).toHaveCount(0);
  await expect(page).toHaveURL(/\/drawings$/);
  expect(await archived(page,roof)).toBe(true);
  expect(await archived(page,other)).toBe(false);
  await button(page,'Restore').click();
  await expect(remove).toBeVisible();
  expect(await archived(page,roof)).toBe(false);
});

test('bulk delete on mobile cards supports search, partial selection, cancellation and batch restore',async({page})=>{
  await page.setViewportSize({width:390,height:820});
  await save(page,'Keep');
  await save(page,'Villa A');
  await save(page,'Villa B');
  await page.goto('/drawings');
  await select(page,'Keep').check();
  const filter=page.getByRole('searchbox',{name:'Search drawings'});
  await filter.fill('Villa');
  await expect(select(page,'Keep')).toHaveCount(0);
  await expect(button(page,'Delete selected')).toHaveCount(0);
  await select(page,'Villa A').check();
  await expect(select(page,'page')).toHaveJSProperty('indeterminate',true);
  await button(page,'Drawing cards').click();
  await select(page,'page').check();
  await expect(page.getByText('2 selected',{exact:true})).toBeVisible();
  await button(page,'Delete selected').click();
  const dialog=page.getByRole('dialog',{name:'Delete 2 drawings?'});
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await expect(dialog).not.toContainText('Keep');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await button(page,'Cancel').click();
  await expect(select(page,'page')).toBeChecked();
  await button(page,'Delete selected').click();
  await button(page,'Delete 2 drawings').click();
  await expect(page.getByText('2 drawings moved to the archive.')).toBeVisible();
  await expect(page.getByText('No drawings found.')).toBeVisible();
  await filter.clear();
  await expect(select(page,'Keep')).toBeVisible();
  await expect(page.locator('.drawing-record')).toHaveCount(1);
  await button(page,'Restore').click();
  await expect(page.locator('.drawing-record')).toHaveCount(3);
  await expect(select(page,'page')).not.toBeChecked();
});

test('a stale version and an edit lock are reported separately from successful deletions',async({page})=>{
  const changed=await save(page,'Original');
  const locked=await save(page,'Locked roof');
  const ready=await save(page,'Ready');
  await page.goto('/drawings');
  await select(page,'page').check();
  await button(page,'Delete selected').click();
  await save(page,'New name',changed,1);
  expect((await page.request.put(locked+'/lock',{data:{version:1,action:'acquire'}})).status()).toBe(200);
  await button(page,'Delete 3 drawings').click();
  await expect(page.getByText('1 drawing moved to the archive.')).toBeVisible();
  const errors=page.locator('.drawing-notice [role=alert]');
  await expect(errors).toContainText('Original');
  await expect(errors).toContainText('Locked roof');
  await expect(errors).toContainText('Drawing changed');
  await expect(errors).toContainText('edit lock');
  await expect(select(page,'New name')).toBeVisible();
  expect(await archived(page,changed)).toBe(false);
  expect(await archived(page,locked)).toBe(false);
  expect(await archived(page,ready)).toBe(true);
});

test('select page only checks visible rows and a batch can span multiple pages',async({page})=>{
  for(let i=1;i<=13;i++)await save(page,'Drawing '+i);
  await page.goto('/drawings');
  await select(page,'page').check();
  await expect(page.getByText('12 selected',{exact:true})).toBeVisible();
  await button(page,'Next').click();
  await expect(select(page,'page')).not.toBeChecked();
  await expect(page.getByText(/12 on other pages/)).toBeVisible();
  await select(page,'page').check();
  await button(page,'Delete selected').click();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(13);
  await button(page,'Delete 13 drawings').click();
  await expect(page.getByText('13 drawings moved to the archive.')).toBeVisible();
  await expect(page.getByText('No drawings found.')).toBeVisible();
  await button(page,'Restore').click();
  await expect(page.getByText('13 drawings restored.')).toBeVisible();
  await expect(page.locator('.drawing-record')).toHaveCount(12);
  await expect(button(page,'Next')).toBeEnabled();
});

test('read-only drawings still open with no destructive controls',async({page})=>{
  await save(page,'View only');
  await page.route('**/api/v1/auth/me',async route=>{
    const response=await route.fetch(),account=await response.json();
    for(const entry of account.workspaces)entry.write=false;
    await route.fulfill({response,json:account});
  });
  await page.goto('/drawings');
  await expect(page.getByRole('link',{name:/View only/})).toBeVisible();
  await expect(page.getByText('Read only',{exact:true})).toBeVisible();
  await expect(page.locator('.workspace input[type=checkbox]')).toHaveCount(0);
  await expect(button(page,'Delete View only')).toHaveCount(0);
});
