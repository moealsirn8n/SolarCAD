import {test,expect,type Page} from './authenticated';
import {readFile} from 'node:fs/promises';

async function site(page:Page){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1520,height:940});
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const save=async()=>{
    const done=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
    await button('Save drawing').click();
    const response=await done;
    expect(response.status(),await response.text()).toBe(200);
    return (await (await page.request.get(response.url())).json()).drawing;
  };
  return {button,field,errors,save};
}

test('set roof levels, attach a mesh, reopen, cut sections, walk and inspect annual panels',async({page})=>{
  const {button,field,errors,save}=await site(page);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('3D Studio').click();
  await field('Building height (m)').fill('5.4');
  await button('Set building height').click();
  await field('Low edge above deck (m)').fill('1.25');
  await button('Add level').click();
  await expect(button('Update level')).toBeVisible();
  const mesh=Buffer.alloc(134);
  mesh.writeUInt32LE(1,80);
  mesh.writeFloatLE(620,108);mesh.writeFloatLE(350,124);mesh.writeFloatLE(810,128);
  await field('Binary STL').setInputFiles({name:'sample.stl',buffer:mesh,mimeType:'model/stl'});
  await button('Attach model').click();
  await button('Rotate 90°').click();
  const saved=await save();
  expect(saved.models[0].turn).toBe(1);
  expect(saved.roof.buildingHeightM).toBe(5.4);
  expect(saved.roof.regions[0].height).toBe(125);
  await page.reload();
  await button('3D').click();
  await button('3D Studio').click();
  await expect(field('Building height (m)')).toHaveValue('5.4');
  await expect(page.locator('.study-studio')).toContainText('sample.stl');
  await button('Views').click();
  await button('East elevation').click();
  await page.getByRole('combobox',{name:'Cut axis',exact:true}).selectOption('X');
  await field('Slide section').fill('3');
  await button('Reverse cut').click();
  await expect(page.locator('.cut-readout')).toContainText('3.000 m');
  for(const axis of ['Y','Z']){
    await page.getByRole('combobox',{name:'Cut axis',exact:true}).selectOption(axis);
    await expect(page.locator('.cut-readout')).toContainText(axis);
  }
  await button('Clear cut').click();
  await button('Start walkthrough').click();
  await expect(field('Walkthrough navigation')).toBeVisible();
  await page.keyboard.down('w');await page.waitForTimeout(160);await page.keyboard.up('w');
  await page.keyboard.press('Escape');
  await expect(field('Walkthrough navigation')).toHaveCount(0);
  await button('Iso').click();
  await button('Energy').click();
  await button('Annual shade').click();
  await expect(page.locator('.energy-list tbody tr')).toHaveCount(24);
  await button('Panel production').click();
  await expect(page.locator('.map-key')).toContainText('kWh DC');
  await button('Top').click();
  await field('Interactive 3D site').click();
  await expect(page.locator('.energy-list tbody tr')).toHaveCount(1);
  await button('← Object properties').click();
  await expect(page.locator('.map-key')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('save a rendered PNG and a playable customer tour',async({page,browser},info)=>{
  test.setTimeout(85000);
  const {button,field,errors}=await site(page);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('3D Studio').click();await button('Present').click();
  const file=async(name:string)=>{
    const [item]=await Promise.all([page.waitForEvent('download',{timeout:45000}),button(name).click()]);
    const path=info.outputPath(item.suggestedFilename());
    await item.saveAs(path);
    return readFile(path);
  };
  const image=await file('PNG · 3840 px');
  expect(image.readUInt32BE(16)).toBe(3840);
  await page.getByRole('combobox',{name:'Duration',exact:true}).selectOption('6');
  await page.getByRole('combobox',{name:'Camera sequence',exact:true}).selectOption('Daylight');
  await button('Play tour').click();
  await expect(page.locator('.study-film')).toBeVisible();
  await button('Stop tour').click();
  await expect(page.locator('.study-film')).toHaveCount(0);
  const video=await file('Save video');
  expect(video.byteLength).toBeGreaterThan(2000);
  const player=await browser.newPage();
  const dimensions=await player.evaluate(async base64=>{
    const film=document.createElement('video');film.muted=true;document.body.appendChild(film);
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))]));
    try{
      return await new Promise<number[]>((resolve,reject)=>{
        film.ontimeupdate=()=>{if(film.currentTime>1)resolve([film.videoWidth,film.videoHeight]);};
        film.onerror=()=>reject(Error('Video could not be decoded'));film.src=url;void film.play().catch(reject);
      });
    }finally{URL.revokeObjectURL(url);}
  },video.toString('base64'));
  await player.close();
  expect(dimensions).toEqual([1280,720]);
  expect(errors).toEqual([]);
});

test('review history before applying it, run and compare with independent reference data',async({page})=>{
  const {button,field,errors,save}=await site(page);
  await save();
  await button('Analysis').click();
  await page.getByText('Historical weather · NASA POWER').click();
  await field('History year').fill('2023');
  await field('Cell offset (°C)').fill('10');
  await page.route('**/analysis/weather/power?*',r=>r.fulfill({json:{weather:Array.from({length:12},()=>({ghi:5,diffuse:21,cell:42}))}}));
  await button('Load weather').click();
  await expect(field('Weather source')).toHaveValue(/Synthetic/);
  await button('Apply historical weather').click();
  await expect(field('Weather source')).toHaveValue(/NASA POWER RE · 2023/);
  await button('Run simulation').click();
  await page.getByText(/Reference simulations ·/).click();
  await button('Run pvlib comparison').click();
  await expect(page.getByText(/Within reference limits/)).toBeVisible();
  await field('Import reference CSV').setInputFiles({name:'test.csv',buffer:Buffer.from(Array.from({length:12},(_,i)=>[i+1,100+i].join(',')).join('\n')),mimeType:'text/csv'});
  await field('Reference source and version').fill('Test reference');
  await field('Reviewer or verification record').fill('Test fixture');
  await page.getByLabel(/I matched geometry/).check();
  await expect(page.locator('.study-deltas tbody tr')).toHaveCount(26);
  const [record]=await Promise.all([page.waitForEvent('download'),button('Save comparison record').click()]);
  expect(JSON.parse((await readFile(await record.path()!,'utf8'))).rows).toHaveLength(13);
  await button('View annual maps').click();
  await expect(page.locator('.map-key')).toContainText('2023');
  expect(errors).toEqual([]);
});
