import {test,expect,type Page} from './authenticated';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

async function site(page:Page){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1520,height:940});
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const save=async()=>{
    const done=page.waitForResponse(r=>r.request().method()==='PUT'&&/^\/api\/v1\/drawings\/[^/]+$/.test(new URL(r.url()).pathname));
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
  await expect(page.locator('.study-film')).toHaveAttribute('aria-label',/Solar simulation/);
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

test('current camera records a custom sun interval with an advancing clock',async({page,browser},info)=>{
  test.setTimeout(65000);
  const {button,field,errors}=await site(page);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('Top').click();
  await button('Add text').click();
  await field('Place text on site').click();
  await field('Label text').fill('DEWA Transformer');
  await button('Apply text').click();
  await button('Add text').click();
  await field('Place text on site').click();
  await expect(field('Label text')).toHaveValue('DEWA Transformer');
  await button('Cancel').click();
  await button('Sun path').click();
  await button('3D Studio').click();
  await button('Present').click();
  await page.getByRole('combobox',{name:'Camera sequence'}).selectOption('Fixed');
  await field('Start time').fill('09:15');
  await field('End time').fill('08:00');
  await expect(button('Save video')).toBeDisabled();
  await field('End time').fill('15:45');
  await page.getByRole('combobox',{name:'Duration'}).selectOption('0');
  await field('Video duration (seconds)').fill('4');
  const download=page.waitForEvent('download',{timeout:35000});
  await button('Save video').click();
  const film=page.locator('.study-film');
  await expect(film).toHaveAttribute('aria-label',/Solar simulation · (09|10):/);
  await expect(film).toHaveAttribute('aria-label',/Solar simulation · (14|15):/);
  const item=await download,path=info.outputPath(item.suggestedFilename());
  await item.saveAs(path);
  const blob=await readFile(path);
  if(await page.evaluate(()=>MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.420028'))){
    expect(path).toMatch(/\.mp4$/);
    expect(blob.toString('ascii',4,8)).toBe('ftyp');
    expect(blob.includes(Buffer.from('avc1'))).toBe(true);
  }
  const player=await browser.newPage();
  const result=await player.evaluate(async base64=>{
    const v=document.createElement('video');
    v.muted=true;v.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))]));
    const c=document.createElement('canvas'),ctx=c.getContext('2d')!;
    c.width=1280;c.height=720;
    const frames:string[]=[];
    await v.play();
    for(const t of [.4,2.9]){
      await new Promise<void>(resolve=>{v.ontimeupdate=()=>{if(v.currentTime>=t||v.ended)resolve();};});
      ctx.drawImage(v,0,0);
      frames.push(c.toDataURL('image/jpeg',.88));
    }
    v.pause();URL.revokeObjectURL(v.src);
    return {frames,w:v.videoWidth,h:v.videoHeight};
  },blob.toString('base64'));
  await player.close();
  expect([result.w,result.h]).toEqual([1280,720]);
  for(const [i,data] of result.frames.entries())await writeFile(info.outputPath('frame'+i+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
  expect(result.frames[0]===result.frames[1]).toBe(false);
  expect(errors).toEqual([]);
});

test('plan text persists after reload',async({page})=>{
  const {button,field,save}=await site(page);
  await button('All tools').click();
  await page.getByText('Annotate',{exact:true}).first().click();
  await button('Add text').click();
  await field('Interactive roof plan').click();
  await field('Label text').fill('DEWA Transformer');
  await button('Apply text').click();
  await expect(page.locator('[data-site-text]')).toHaveText('DEWA Transformer');
  await page.keyboard.press('Escape');
  expect((await save()).siteTexts[0].text).toBe('DEWA Transformer');
  await page.reload();
  await expect(page.locator('[data-site-text]')).toHaveText('DEWA Transformer');
});

test('rotate building saves true bearings without moving the plan',async({page})=>{
  const {button,field,save}=await site(page);
  await button('3D').click();
  await button('Top').click();
  await button('Rotate whole site').click();
  await field('Building bearing (°)').fill('35.5');
  await button('Apply rotation').click();
  const a=await save();
  expect(a.roof.north).toBe(324.5);
  await button('Rotate whole site').click();
  await expect(field('Building bearing (°)')).toHaveValue('35.5');
  const box=await field('North-up building preview').boundingBox();
  const x=box!.x+box!.width/2,y=box!.y+box!.height/2;
  await page.mouse.move(x,y-70);
  await page.mouse.down();
  await page.mouse.move(x+70,y,{steps:8});
  await page.mouse.up();
  await expect(field('Building bearing (°)')).toHaveValue('125.5');
  await button('Apply rotation').click();
  const b=await save();
  expect(b.roof.north).toBe(234.5);
  expect(b.panels).toEqual(a.panels);
  expect(b.strings).toEqual(a.strings);
  for(const [i,s] of (a.structures??[]).entries())expect(b.structures[i].azimuth).toBeCloseTo((s.azimuth+90)%360);
});

test('turn one building on plan and in 3D without moving its neighbour',async({page})=>{
  const {button,field,save,errors}=await site(page);
  await button('3D').click();
  await button('3D Studio').click();
  await button('New building').click();
  await field('X (m)').fill('17');
  await field('Width (m)').fill('8');
  await field('Height above ground (m)').fill('4');
  await button('Add building').click();
  await button('2D Layout').last().click();
  await button('Panel array').click();
  await field('Placement surface').selectOption({label:'Building 2'});
  await button('Apply array').click();
  const before=await save();
  const drag=async(name:string)=>{
    await expect(field('North East South West')).toBeVisible();
    const handle=button('Turn '+name).locator('circle');
    await expect(handle).toBeVisible();
    const b=(await handle.boundingBox())!;
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width/2+35,b.y+b.height/2,{steps:6});
    await page.mouse.up();
  };
  await button('Fit drawing').click();
  await button('Move / turn building').click();
  await drag('Building 2');
  const after=await save();
  expect(after.roof.regions[0].points).not.toEqual(before.roof.regions[0].points);
  expect(after.roof.boundary).toEqual(before.roof.boundary);
  const primary=(d:typeof after)=>d.panels.filter((p:{x:number})=>p.x<1300);
  expect(primary(after)).toEqual(primary(before));
  expect(after.panels).not.toEqual(before.panels);
  await button('3D').click();
  await button('Top').click();
  await button('Move / turn building').click();
  await drag('Main building');
  const last=await save();
  expect(last.roof.regions[0]).toEqual(after.roof.regions[0]);
  expect(last.roof.boundary).toBeDefined();
  expect(primary(last)).not.toEqual(primary(after));
  expect(errors).toEqual([]);
});

test('resize, drag and delete existing text across plan and 3D',async({page})=>{
  const {button,field,save}=await site(page);
  const move=async(x:number,y:number,dx:number)=>{
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y,{steps:6});
    await page.mouse.up();
  };
  await button('Add text').click();
  await field('Interactive roof plan').click();
  await field('Label text').fill('Building');
  await button('Apply text').click();
  await save();
  await page.reload();
  await button('Add text').click();
  const label=page.locator('[data-site-text]');
  await label.click();
  await field('Label text').fill('DEWA Transformer');
  await field('Text size (px)').fill('26');
  await button('Apply text').click();
  const box=(await label.boundingBox())!;
  await move(box.x+box.width/2,box.y+box.height/2,60);
  await expect.poll(async()=> (await label.boundingBox())!.x).toBeGreaterThan(box.x+50);
  await page.keyboard.press('Escape');
  const saved=await save();
  expect(saved.siteTexts[0]).toMatchObject({size:26,text:'DEWA Transformer'});
  await button('3D').click();
  await button('Top').click();
  await button('Add text').click();
  const b=(await field('Place text on site').boundingBox())!;
  const x=b.x+b.width/2,y=b.y+b.height/2;
  await page.mouse.click(x,y);
  // Clear the first label via its plan position, then place one at a known 3D point.
  await button('Cancel').click();
  await button('2D Layout').last().click();
  await button('Add text').click();
  await label.click();
  await button('Delete text').click();
  await expect(label).toHaveCount(0);
  await button('3D').click();
  await button('Top').click();
  await button('Add text').click();
  await field('Place text on site').click();
  await field('Label text').fill('Roof label');
  await button('Preview on site').click();
  await expect(button('End preview')).toBeVisible();
  await button('End preview').click();
  await button('Apply text').click();
  const initial=await save();
  await button('Add text').click();
  await move(x,y,-70);
  const moved=await save();
  expect(moved.siteTexts[0].x).toBeLessThan(initial.siteTexts[0].x);
  await page.mouse.click(x-70,y);
  await expect(field('Label text')).toHaveValue('Roof label');
  expect(moved.siteTexts[0].heightCm).toEqual(expect.any(Number));
  await field('Hide text in 2D and 3D').check();
  await button('Apply text').click();
  expect((await save()).siteTexts[0].hidden).toBe(true);
  await button('Add text').click();
  await field('Manage text').selectOption({index:1});
  await button('Delete text').click();
  expect((await save()).siteTexts).toEqual([]);
});

test('move a building with outside walls in 2D and 3D and keep the other building fixed',async({page})=>{
  const {button,field,save,errors}=await site(page);
  await button('3D').click();
  await button('3D Studio').click();
  await button('New building').click();
  await field('X (m)').fill('18');
  await field('Width (m)').fill('8');
  await field('Height above ground (m)').fill('4');
  await button('Add building').click();
  await button('2D Layout').last().click();
  if(!await button('Wall').isVisible())await button('More').click();
  await button('Wall').click();
  await page.getByRole('combobox',{name:'Wall position'}).selectOption('outside');
  await button('Apply roof walls').click();
  await button('Add text').click();
  await field('Interactive roof plan').click();
  await field('Label text').fill('Roof A');
  await page.getByRole('dialog',{name:'Site text'}).getByLabel('X (cm)').fill('250');
  await page.getByRole('dialog',{name:'Site text'}).getByLabel('Y (cm)').fill('250');
  await button('Apply text').click();
  await page.keyboard.press('Escape');
  const initial=await save();
  const move=async(dx:number,name='Main building')=>{
    const handle=button('Move '+name).locator('circle');
    const box=(await handle.boundingBox())!;
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+21,{steps:8});
    await page.mouse.up();
  };
  const check=(a:typeof initial,b:typeof initial)=>{
    const dx=b.panels[0].x-a.panels[0].x,dy=b.panels[0].y-a.panels[0].y;
    expect(Math.hypot(dx,dy)).toBeGreaterThan(1);
    expect(b.roof.regions[0]).toEqual(a.roof.regions[0]);
    expect(b.roof.regions.length).toBeGreaterThan(1);
    for(const [i,r] of a.roof.regions.entries())if(i)for(const [j,p] of r.points.entries()){
      expect(b.roof.regions[i].points[j].x).toBeCloseTo(p.x+dx);
      expect(b.roof.regions[i].points[j].y).toBeCloseTo(p.y+dy);
    }
    expect(b.siteTexts[0].x).toBeCloseTo(a.siteTexts[0].x+dx);
    expect(b.siteTexts[0].y).toBeCloseTo(a.siteTexts[0].y+dy);
  };
  await button('Fit drawing').click();
  await button('Move / turn building').click();
  await move(-35);
  const first=await save();check(initial,first);
  await button('3D').click();
  await button('Top').click();
  await button('Move / turn building').click();
  await move(-26);
  const second=await save();check(first,second);
  await move(28,'Building 2');
  const third=await save();
  expect(third.roof.regions[0].points).not.toEqual(second.roof.regions[0].points);
  expect(third.roof.boundary).toEqual(second.roof.boundary);
  expect(third.roof.regions.slice(1)).toEqual(second.roof.regions.slice(1));
  expect(third.panels).toEqual(second.panels);
  expect(third.strings).toEqual(second.strings);
  expect(third.siteTexts).toEqual(second.siteTexts);
  await page.reload();
  await button('2D Layout').last().click();
  await expect(page.locator('[data-site-text]')).toHaveAttribute('x',String(second.siteTexts[0].x));
  expect(errors).toEqual([]);
});

test('join a return wall on release and inspect it in 3D',async({page})=>{
  const {button,field,save,errors}=await site(page);
  const plan=field('Interactive roof plan');
  async function draw(x:number,y:number,endX:number,endY:number){
    const [a,b]=await plan.evaluate((s,points)=>points.map(p=>{
      const v=new DOMPoint(p.x,p.y).matrixTransform((s as SVGSVGElement).getScreenCTM()!);
      return {x:v.x,y:v.y};
    }),[{x,y},{x:endX,y:endY}]);
    await page.mouse.move(a.x,a.y);
    await page.mouse.down();
    await page.mouse.move(b.x,b.y,{steps:6});
    await page.mouse.up();
  }
  if(!await button('Wall').isVisible())await button('More').click();
  await button('Wall').click();
  await draw(1150,50,1150,800);
  if(!await button('Wall').isVisible())await button('More').click();
  await button('Wall').click();
  await field('Join touching wall on release').check();
  await draw(850,795,1155,795);
  const walls=(await save()).roof.regions.filter((r:{kind:string})=>r.kind==='Parapet');
  expect(walls).toHaveLength(1);
  expect(walls[0].points).toHaveLength(6);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  expect(errors).toEqual([]);
});

test('build a corner from the 3D villa, edit both clearances and reopen the wall',async({page})=>{
  const {button,field,save,errors}=await site(page);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('Add wall').click();
  const form=field('Add villa wall');
  await button('Side 2').click();
  await expect(form.getByLabel('Villa side')).toHaveValue('1');
  await form.getByLabel('Join next side').check();
  await form.getByLabel('Villa gap (cm)').fill('120');
  await form.getByLabel('Next side gap (cm)').fill('175');
  await button('Create wall').click();
  await button('Side 2 · 120 cm').click();
  await expect(field('Side 2 gap (cm)')).toBeFocused();
  await field('Side 2 gap (cm)').fill('230');
  await button('Set side 2 gap').click();
  await expect(button('Side 3 · 175 cm')).toBeVisible();
  await field('Side 3 gap (cm)').fill('150');
  await button('Set side 3 gap').click();
  await expect(button('Side 2 · 230 cm')).toBeVisible();
  const wall=(await save()).roof.regions.find((r:{kind:string})=>r.kind==='Parapet');
  expect(wall.points).toHaveLength(6);
  await page.reload();
  if(!await field('Interactive 3D site').isVisible())await button('3D').click();
  await button('Add wall').click();
  await page.getByRole('combobox',{name:'Edit existing wall'}).selectOption(wall.id);
  await expect(button('Side 2 · 230 cm')).toBeVisible();
  await expect(button('Side 3 · 150 cm')).toBeVisible();
  expect(errors).toEqual([]);
});

test('join separately placed ground walls and change just the first villa gap in 3D',async({page})=>{
  const {button,field,errors}=await site(page);
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  for(const [side,gap] of [['0','120'],['1','165']]){
    await button('Add wall').click();
    const form=field('Add villa wall');
    await form.getByLabel('Villa side').selectOption(side);
    await form.getByLabel('Villa gap (cm)').fill(gap);
    await button('Create wall').click();
    await button('Side '+(Number(side)+1)+' · '+gap+' cm').click();
    await expect(field('Wall gap (cm)')).toBeFocused();
  }
  await button('Join walls').click();
  await expect(field('Side 1 gap (cm)')).toHaveValue('120');
  await field('Side 1 gap (cm)').fill('185');
  await button('Set side 1 gap').click();
  await expect(button('Side 1 · 185 cm')).toBeVisible();
  await expect(button('Side 2 · 165 cm')).toBeVisible();
  expect(errors).toEqual([]);
});

test('edit a partial roof wall with a gate and retain the opening after save',async({page})=>{
  const {button,field,save,errors}=await site(page);
  await page.goto('/designer?blank');
  await button('3D').click();
  await button('Roof walls').click();
  const form=field('Roof wall settings');
  await form.getByRole('checkbox').first().check();
  await form.getByLabel('Height (cm)',{exact:true}).first().fill('275');
  await form.getByText('Shorten wall or add an opening').click();
  await form.getByLabel('Start gap (cm)').fill('30');
  await form.getByLabel('End gap (cm)').fill('40');
  await form.getByLabel('Door or gate').check();
  await form.getByLabel('From start (cm)').fill('150');
  await form.getByLabel('Width (cm)').fill('120');
  await button('Apply roof wall').click();
  const saved=await save();
  const walls=saved.roof.regions.filter((r:{wallSupport?:string})=>r.wallSupport==='deck');
  expect(walls).toHaveLength(3);
  expect(walls[0].points[0].x).toBe(30);
  expect(walls[1]).toMatchObject({height:65,baseOffset:210});
  expect(walls[2].points[1].x).toBeCloseTo(saved.roof.width-40);
  expect(errors).toEqual([]);
});

test('raise 37 of 54 villa panels, review both roof levels and fit a row in 3D',async({page},info)=>{
  const {button,errors,save}=await site(page);
  const path='/api/v1/drawings/'+randomUUID();
  const panels=[6,6,5,6,6,6,6,5,4,4].flatMap((n,j)=>Array.from({length:n},(_,i)=>({
    id:randomUUID(),x:(j<3?190:j<7?540:850)+i*215,y:j<3?95+j*115:820+(j-3)*115,landscape:true
  })));
  const drawing={name:'Two-level villa',panels,inverters:[],strings:[],roof:{width:2440,height:2680,buildingHeightM:10.7,setback:0}};
  const response=await page.request.put(path,{data:{version:0,drawing}});
  expect(response.status(),await response.text()).toBe(200);
  await page.goto('/designs/'+path.split('/').pop()+'/layout');
  const editor=page.getByRole('dialog',{name:'Roof levels and panels'});
  const capture=async(i:number)=>page.screenshot({path:info.outputPath('raise-area-'+i+'.png')});
  const point=async(x:number,y:number)=>{
    const pt=await editor.getByLabel('Roof plan preview').evaluate((svg,[x,y])=>{
      const p=new DOMPoint(x,y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
      return {x:p.x,y:p.y};
    },[x,y]);
    await page.mouse.click(pt.x,pt.y);
  };
  await button('Roof levels').click();
  await expect(editor).toContainText('54 on this level');
  await capture(1);
  await editor.locator('nav').getByText('Raise area').click();
  await button('Rectangle').click();
  await point(365,740);
  await capture(2);
  await point(2080,1775);
  await editor.getByLabel('Width (m)').fill('17.15');
  await editor.getByLabel('Depth (m)').fill('10.35');
  await expect(editor).toContainText('37 raised · 17 unchanged');
  await capture(3);
  await editor.locator('footer button').last().click();
  await button('3D').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await button('Iso').click();
  await expect(page.getByRole('heading',{name:'Top roof',exact:true})).toBeVisible();
  await capture(4);
  const saved=await save();
  expect(saved.roof.regions[0].height).toBe(400);
  expect(saved.panels.map((p:{id:string})=>p.id)).toEqual(panels.map(p=>p.id));
  await button('Roof levels').click();
  const levels=editor.getByRole('combobox',{name:'Roof level'});
  await levels.selectOption({index:1});
  await expect(editor).toContainText('37 on this level');
  await button('Hide level').click();
  await button('Show level').click();
  await button('Lock outline').click();
  await expect(button('Apply dimensions')).toBeDisabled();
  await button('Unlock outline').click();
  await levels.selectOption({index:0});
  await button('Fit row').click();
  await point(200,2200);await point(1320,2200);
  await editor.getByLabel('Suggest column positions').check();
  await expect(editor).toContainText('10 new panels');
  await button('Add 10 panels').click();
  const result=await save();
  expect(result.panels).toHaveLength(64);
  expect(result.structures[0].postLayout.posts.length).toBeGreaterThan(2);
  await page.reload();
  await button('Roof levels').click();
  await expect(editor).toContainText('64 total');
  expect(errors).toEqual([]);
});

test('fit a short wall and wrap a stepped top roof independently of the main roof',async({page},info)=>{
  const {button,field,errors,save}=await site(page);
  const id=randomUUID(),path='/api/v1/drawings/'+id;
  const points=[[365,740],[2080,740],[2080,1490],[1955,1490],[1955,1775],[750,1775],[750,1490],[365,1490]].map(([x,y])=>({x,y}));
  const level={id:randomUUID(),kind:'Roof face',name:'Upper deck',points,height:400,tilt:0,azimuth:180,margin:0};
  const short={...level,id:randomUUID(),kind:'Parapet',name:'Short wall',height:95,
    points:[{x:515,y:742},{x:1865,y:742},{x:1865,y:757},{x:515,y:757}]};
  const roof={width:2440,height:2680,buildingHeightM:10.7,setback:0,regions:[level,short]};
  const panels=[6,6,5,6,6,6,6,5,4,4].flatMap((count,j)=>Array.from({length:count},(_,i)=>({
    id:randomUUID(),x:(j<3?190:j<7?540:850)+i*215,y:j<3?95+j*115:820+(j-3)*115,landscape:true
  })));
  const drawing={name:'Two-level villa',panels,inverters:[],strings:[],roof};
  const saved=await page.request.put(path,{data:{version:0,drawing}});
  expect(saved.status(),await saved.text()).toBe(200);
  await page.goto('/designs/'+id+'/layout');
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('Top').click();
  const capture=async(name:string)=>page.screenshot({path:info.outputPath(name+'.png')});
  const object=page.getByRole('combobox',{name:'Site object',exact:true});
  await object.selectOption(short.id);
  await expect(button('Fit to roof edge')).toBeVisible();
  await capture('01-short-wall');
  await button('Fit to roof edge').click();
  await expect(button('Top roof')).toHaveAttribute('aria-pressed','true');
  const form=field('Roof wall settings');
  await expect(form.getByRole('radio').first()).toBeChecked();
  await expect(form.getByLabel('Thickness (cm)')).toHaveValue('15');
  await expect(form).toContainText('17.15 m');
  await capture('02-fit-edge');
  await button('Fit wall').click();
  const fitted=await save();
  expect(fitted.roof.regions[1]).toMatchObject({id:short.id,height:95});
  expect(fitted.roof.regions[1].points.slice(0,2)).toEqual(points.slice(0,2));
  await button('Roof walls').click();
  await expect(button('Main roof')).toHaveAttribute('aria-pressed','true');
  await capture('03-main-roof');
  await button('Top roof').click();
  const handles=field('Pick roof edges').getByRole('button');
  await expect(handles).toHaveCount(8);
  await handles.nth(1).click();
  await expect(form.getByRole('checkbox').nth(1)).toBeChecked();
  await expect(form).toContainText('1 selected7.5 m');
  await capture('04-one-edge');
  await button('All edges').click();
  await form.getByLabel('Height (cm)').fill('105');
  await expect(form).toContainText('1 existing wall');
  await capture('05-all-edges');
  await button('Apply roof walls').click();
  await expect(form).toHaveCount(0);
  await button('Iso').click();
  await button('Orbit').click();
  const result=await save();
  expect(result.roof.regions).toHaveLength(9);
  expect(result.roof.regions[1].id).toBe(short.id);
  for(const [i,r] of result.roof.regions.slice(1).entries()){
    expect(r.height).toBe(105);
    expect(r.points.slice(0,2)).toEqual([points[i],points[(i+1)%8]]);
  }
  expect(result.panels).toHaveLength(54);
  await object.selectOption('');
  await capture('06-top-roof');
  await page.reload();
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await button('Roof walls').click();
  await button('All edges').click();
  await button('Apply roof walls').click();
  const both=await save();
  expect(both.roof.regions).toHaveLength(13);
  expect(both.roof.regions.slice(0,9)).toEqual(result.roof.regions);
  expect(both.panels).toEqual(result.panels);
  await object.selectOption('');
  await capture('07-both-roofs');
  await button('2D Layout').last().click();
  if(!await button('Wall').isVisible())await button('More').click();
  await button('Wall').click();
  const twoD=field('Wall settings');
  await twoD.getByRole('button',{name:'Top roof',exact:true}).click();
  await twoD.getByRole('button',{name:'Clear edges'}).click();
  await twoD.getByRole('checkbox',{name:/Edge 2/}).check();
  await twoD.getByLabel('Height (cm)').fill('115');
  await twoD.getByRole('button',{name:'Apply roof walls'}).click();
  const edited=await save();
  expect(edited.roof.regions).toHaveLength(13);
  expect(edited.roof.regions[2]).toMatchObject({id:both.roof.regions[2].id,height:115});
  expect(edited.roof.regions.slice(9)).toEqual(both.roof.regions.slice(9));
  expect(errors).toEqual([]);
});
