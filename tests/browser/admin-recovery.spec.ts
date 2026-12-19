import {test,expect} from './authenticated';

test('admin retries a gateway timeout and distinguishes it from operator denial',async({page})=>{
  let hits=0;
  await page.route('**/api/v1/platform',async route=>{
    hits++;
    if(hits<=2)return route.fulfill({status:504,contentType:'text/html',body:'<html>Gateway timeout</html>'});
    return route.fulfill({status:403,json:{error:{message:'Access denied'}}});
  });
  await page.goto('/admin/');
  await expect(page.getByRole('heading',{name:'Administration unavailable'})).toBeVisible();
  expect(hits).toBe(2);
  await expect(page.getByRole('alert')).toContainText('too long');
  await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.getByRole('heading',{name:'Platform access restricted'})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Access denied');
  expect(hits).toBe(3);
});
