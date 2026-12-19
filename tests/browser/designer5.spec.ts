import {test,expect} from './authenticated';
import {randomUUID} from 'node:crypto';

test('designer commands, presentation, archive and restore a project drawing',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const put=async(path:string,data:object)=>expect((await page.request.put('/api/v1/'+path,{data})).status()).toBe(200);
  const project=randomUUID();
  await put('projects/'+project,{version:0,data:{name:'Studio roof',reference:'SC-01',client:'null',system:'HYBRID',brief:'',archived:false},
    initialSite:{name:'https://www.google.com/maps/place/Office+Roof/data=!4m2',address:'',latitude:0,longitude:20,elevation:null,timezone:'',source:'Manual'}});
  let tiles=0;
  await page.route('https://tile.openstreetmap.org/**',async r=>{
    tiles++;
    await r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'});
  });
  await page.goto('/locations');
  await expect(page.getByText('Office Roof')).toBeVisible();
  await expect.poll(()=>tiles).toBeGreaterThan(0);
  await page.getByRole('link',{name:'Open site'}).click();
  await page.getByLabel('Start with the example layout').check();
  await button('Open designer').click();
  await button('All tools').click();
  await expect(page.getByRole('heading',{name:'Office Roof'})).toBeVisible();
  await button('Set as project design').click();
  await expect(button('Project design')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Find command').fill('canvas only');
  await page.keyboard.press('Enter');
  await expect(button('Show workspace')).toBeVisible();
  await button('Show workspace').click();
  await button('File').click();
  await button('Manage saved drawings').click();
  page.once('dialog',d=>d.accept());
  await button('Delete drawing').click();
  await expect(page.getByText('Archived',{exact:true})).toBeVisible();
  await expect(button('Save drawing')).toBeDisabled();
  await button('File').click();
  await button('Manage saved drawings').click();
  await button('Restore drawing').click();
  await expect(button('Save drawing')).toBeEnabled();
});

test('random persistent example ids, old bookmarks and editable record lifecycles',async({page})=>{
  const get=async(path:string)=>(await page.request.get('/api/v1/'+path)).json();
  const put=async(path:string,data:object,status=200)=>{
    const response=await page.request.put('/api/v1/'+path,{data});
    expect(response.status()).toBe(status);
    return response.json();
  };
  const examples=(await get('catalog')).models;
  expect(examples[0].id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  await page.goto('/catalog/a0000000-0000-4000-8000-000000000001');
  await expect(page).toHaveURL(new RegExp('/catalog/'+examples[0].id+'$'));
  const equipment='catalog/'+randomUUID();
  await put(equipment,{version:0,data:{...examples[0].data,model:'Private panel'}});
  await put(equipment+'/availability',{version:1,retired:true});
  expect((await get('catalog')).models.at(-1).retired).toBe(true);
  await put(equipment+'/availability',{version:1,retired:false});
  const client='clients/'+randomUUID();
  await put(client,{version:0,data:{name:'Company',email:'',address:'',phone:'',contact:''}});
  await put(client+'/availability',{version:1,retired:true});
  await put(client+'/availability',{version:2,retired:false});
  const file='files/'+randomUUID();
  await put(file,{name:'plans.pdf',content:Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),parent:{kind:'sheet',model:equipment.split('/')[1],revision:1}});
  await put(file+'/manage',{action:'rename',name:'new.pdf'});
  expect((await get('catalog')).files[0].name).toBe('new.pdf');
  await put(file+'/manage',{action:'delete'});
  expect((await get('catalog')).files).toHaveLength(0);
});

test('sweep selection and fast strings require confirmation after release',async({page})=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designer?blank');
  await page.getByText('Roof and array',{exact:true}).click();
  await btn('Fill available roof').click();
  async function sweep(){
    const panel=(i:number)=>page.locator('[data-object][aria-label="Module '+i+'"]').boundingBox();
    const a=(await panel(1))!,b=(await panel(5))!;
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:1});
    await expect(btn('Confirm string')).toHaveCount(0);
    await page.mouse.up();
  }
  await btn('Brush select').click();
  await sweep();
  await expect(page.getByText('5 panels selected',{exact:true})).toBeVisible();
  await btn('Make string').click();
  await expect(btn('Confirm string')).toBeVisible();
  await expect(page.getByLabel('Interactive roof plan')).toBeFocused();
  await page.keyboard.press('NumpadEnter');
  await expect(btn('String 1')).toBeVisible();
  await btn('Undo').click();
  await expect(btn('String 1')).toHaveCount(0);
  await btn('Fast string').click();
  await sweep();
  await expect(btn('String 1')).toHaveCount(0);
  await expect(page.locator('.confirm-trace')).toContainText('5 panels');
  await btn('Confirm string').click();
  await expect(btn('String 1')).toBeVisible();
  await btn('Undo').click();
  await expect(btn('String 1')).toHaveCount(0);
});
