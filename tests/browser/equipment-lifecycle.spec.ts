import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {test,expect} from './authenticated';

test('select, delete, restore and permanently remove private models together',async({page})=>{
  const get=async()=>(await (await page.request.get('/api/v1/catalog')).json()).models;
  const source=(await get())[0];
  const items=[{id:randomUUID(),version:1},{id:randomUUID(),version:1}];
  const data={...source.data,manufacturer:'Fixture lifecycle'};
  for(const [i,item] of items.entries()) expect((await page.request.put('/api/v1/catalog/'+item.id,
    {data:{version:0,data:{...data,model:'Test '+i}}})).ok()).toBe(true);
  const purge=(items:unknown[])=>page.request.put('/api/v1/catalog/batch/manage',{data:{action:'purge',items}});
  expect((await purge(items)).status()).toBe(409);
  expect((await purge([{id:source.id,version:source.version}])).status()).toBe(409);
  expect((await page.request.post('/api/v1/platform/manage',{data:{action:'shareEquipment',items,includeFiles:false}})).status()).toBe(403);
  await page.goto('/catalog');
  const deleted=page.getByLabel('Show deleted equipment');
  const select=page.getByLabel('Select all private models');
  const press=async(name:string)=>{
    await page.getByRole('button',{name,exact:true}).click();
    const d=page.getByRole('dialog',{name});
    await expect(d.getByRole('listitem')).toHaveCount(2);
    await d.getByRole('button',{name,exact:true}).click();
    await expect(d).toHaveCount(0);
    await expect(deleted).not.toBeChecked();
  };
  await select.check();
  await expect(page.getByRole('button',{name:'Publish to shared library'})).toHaveCount(0);
  await press('Delete selected');
  await deleted.check();await select.check();await press('Restore selected');
  await select.check();await press('Delete selected');
  await deleted.check();await select.check();
  await page.getByRole('button',{name:'Delete permanently'}).click();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  expect((await get()).filter((m:any)=>!m.global)).toHaveLength(2);
  await press('Delete permanently');
  expect((await get()).filter((m:any)=>!m.global)).toHaveLength(0);
  expect((await page.request.put('/api/v1/catalog/'+randomUUID(),{data:{data:{...data,model:'Test 0'},version:0}})).ok()).toBe(true);
});

test('publish deleted private equipment once, isolate media, protect shared model from workspace purge',async({page})=>{
  const project=process.env.TEST_STACK||'';
  test.skip(!/^solarcad-foundation-[0-9a-f-]+$/.test(project),'Requires the disposable operator fixture.');
  const get=async()=>(await (await page.request.get('/api/v1/catalog')).json()).models;
  const {id}=await (await page.request.get('/api/v1/auth/me')).json();
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  execFileSync('docker',['exec',project+'-postgres-1','psql','-U','solarcad','-d','solarcad','-v','ON_ERROR_STOP=1','-c',
    "insert into platform_operators(account) values('"+id+"')"]);
  const manufacturer='Publish '+id.slice(0,8);
  const model=randomUUID(),items=[{id:model,version:1}];
  const data={...(await get())[0].data,manufacturer,model:'Test panel'};
  const media={datasheet:{name:'panel.pdf',content:(await page.pdf()).toString('base64')}};
  expect((await page.request.put('/api/v1/catalog/'+model,{data:{version:0,data,media}})).ok()).toBe(true);
  expect((await page.request.put('/api/v1/catalog/'+model+'/availability',{data:{version:1,retired:true}})).ok()).toBe(true);
  await page.goto('/catalog');
  await page.getByLabel('Show deleted equipment').check();
  await page.getByLabel('Select all private models').check();
  const button=page.getByRole('button',{name:'Publish to shared library'});
  await button.click();
  const dialog=page.getByRole('dialog',{name:'Publish to shared library'});
  const files=dialog.getByLabel(/Include datasheets/);
  await expect(files).not.toBeChecked();await files.check();
  await dialog.getByRole('button',{name:'Publish to shared library'}).click();
  await expect(dialog).toHaveCount(0);
  const matches=(await get()).filter((m:any)=>m.data.manufacturer===manufacturer);
  const pub=matches.find((m:any)=>m.global),priv=matches.find((m:any)=>!m.global);
  expect(pub.retired).toBe(false);expect(priv.retired).toBe(true);
  expect(pub.media.datasheet.id).not.toBe(priv.media.datasheet.id);
  expect((await page.request.post('/api/v1/platform/manage',{data:{action:'shareEquipment',items,includeFiles:true}})).status()).toBe(409);
  const purge=(items:unknown[])=>page.request.put('/api/v1/catalog/batch/manage',{data:{action:'purge',items}});
  const shared=[{id:pub.id,version:1}];
  expect((await purge(shared)).status()).toBe(409);
  expect((await purge(items)).ok()).toBe(true);
  const read=(id:string)=>page.request.get('/api/v1/catalog/media/'+id);
  expect((await read(priv.media.datasheet.id)).status()).toBe(404);
  expect((await read(pub.media.datasheet.id)).ok()).toBe(true);
  for(const operation of ['retire','purge']){
    const r=await page.request.post('/api/v1/platform/manage',{data:{action:'sharedBatch',operation,items:shared}});
    expect(r.ok(),await r.text()).toBe(true);
  }
  expect((await read(pub.media.datasheet.id)).status()).toBe(404);

  // The default publication must not copy private source names or attachments.
  const more=[{id:randomUUID(),version:1},{id:randomUUID(),version:1}];
  for(const [i,item] of more.entries()){
    const spec={...data,model:'Release '+i,source:'Private source',sourcePages:{voc:1}};
    expect((await page.request.put('/api/v1/catalog/'+item.id,{data:{version:0,data:spec,media}})).ok()).toBe(true);
  }
  const publish=await page.request.post('/api/v1/platform/manage',{data:{action:'shareEquipment',items:more,includeFiles:false}});
  expect(publish.ok(),await publish.text()).toBe(true);
  const all=(await get()).filter((m:any)=>m.data.manufacturer===manufacturer);
  expect(all.filter(m=>m.global)).toHaveLength(2);
  for(const m of all){
    expect(m.retired).toBe(!m.global);
    expect(m.data.source).toBe(m.global?'':'Private source');
    expect(!!m.data.sourcePages).toBe(!m.global);
    expect(!!m.media.datasheet).toBe(!m.global);
  }
  await page.goto('/admin/');
  await page.getByRole('link',{name:'Equipment',exact:true}).click();
  await page.getByLabel('Filter by manufacturer').selectOption({label:manufacturer});
  await page.getByLabel('Select all shared models').check();
  await page.getByRole('button',{name:'Delete selected'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Delete selected'}).click();
  await expect.poll(async()=>(await get()).filter(m=>m.data.manufacturer===manufacturer&&m.global&&m.retired).length).toBe(2);
  await page.getByLabel('Show deleted equipment').check();
  await page.getByLabel('Filter by manufacturer').selectOption({label:manufacturer});
  await page.getByLabel('Select all shared models').check();
  await page.getByRole('button',{name:'Delete permanently'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Delete permanently'}).click();
  await expect.poll(async()=>(await get()).filter(m=>m.data.manufacturer===manufacturer&&m.global).length).toBe(0);
});
