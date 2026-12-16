import {engineeringFlow} from './engineering';
import {test,expect} from './authenticated';

test.use({ribbon:'full'});

test('temperature screening, equipment limits, saved ratings and string inspection',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  await page.goto('/');
  await button('Validation').click();
  await expect(page.getByText(/Unchecked inputs/)).toBeVisible();
  await expect(page.getByText(/533.00 W versus/)).toBeVisible();
  await button('Load example values').click();
  await expect(page.locator('.range')).toContainText('6–18 modules');
  await expect(page.getByRole('cell',{name:'645.624'})).toHaveCount(2);
  await field('MPPT max (V)').fill('100');
  await button('Apply ratings').click();
  await expect(page.getByRole('alert')).toContainText('Minimum MPPT');
  await field('MPPT max (V)').fill('550');
  await field('MPPT min (V)').fill('420');
  await field('DC max (V)').fill('640');
  await field('MPPT Isc (A)').fill('13');
  await button('Apply ratings').click();
  await expect(page.locator('.finding.Limit')).toHaveCount(4);
  await expect(page.locator('.range')).toContainText('No feasible string length');
  await field('Cold module temperature (°C)').fill('0');
  await button('Set design temperatures').click();
  await expect(page.locator('.finding.Limit')).toHaveCount(2);
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v1')).toBeVisible();
  await page.reload();
  await expect(button('String 1')).toBeVisible();
  await button('Validation').click();
  await expect(field('MPPT Isc (A)')).toHaveValue('13');
  await expect(field('Cold module temperature (°C)')).toHaveValue('0');
  await expect(page.getByRole('cell',{name:'629.160'})).toHaveCount(2);
  await button('Remove temperature assumptions').click();
  await expect(page.getByText(/Unchecked inputs/)).toBeVisible();
  await button('Undo').click();
  await page.locator('.finding.Limit button').first().click();
  await expect(button('Electrical Design')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.string-readout').first()).toContainText('Cold Voc 629.16 V');
  await page.getByText('Cold Voc preview',{exact:true}).click();
  await field('Trial cell temperature (°C)').fill('-10');
  await expect(page.getByText(/Estimated cold Voc 645.62 V/)).toContainText('Above inverter rating');
  await expect(page.locator('.string-readout').first()).toContainText('short-circuit limit');
});

test('API rejects malformed inputs and the engineering workflow persists a combined bus',async({page})=>{
  test.setTimeout(Math.max(test.info().timeout,30000));
  await page.goto('/');
  const drawing={name:'Invalid',panels:[],inverters:[],strings:[]};
  for(const patch of [{climate:{coldC:27,hotC:30}},{ratings:{watts:500,imp:12,isc:13,voc:49,vmp:41,maxV:1000,acKw:10,minMppt:600,maxMppt:300}}]){
    const result=await page.request.put('/api/v1/drawings/'+crypto.randomUUID(),{data:{version:0,drawing:{...drawing,...patch}}});
    expect(result.status()).toBe(400);
  }
  await engineeringFlow(page);
});

test('auto string previews a short final string before committing',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/');
  await button('Validation').click();
  await button('Load example values').click();
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Delete string').click();
  await page.getByLabel('Modules per string').fill('10');
  await expect(page.getByText('Last string of 2 modules falls below the voltage window.')).toBeVisible();
  await page.getByLabel('Modules per string').fill('6');
  await expect(page.getByText(/Last string of/)).toHaveCount(0);
});
