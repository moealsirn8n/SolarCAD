import {pages as pdfPages,reviewZip} from './issue-helpers';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {newEngineering} from '../../apps/api/src/drawings/topology';
import {test,expect} from './authenticated';

// Optional original, private scans and the corresponding photos.
const plate=process.env.SOLARCAD_LABEL_DIR;
if(plate)for(const ext of ['png','pdf'])test('review a photographed off-grid nameplate '+ext,async({page},info)=>{
  await page.setViewportSize({width:1720,height:1020});
  await page.goto('/catalog');
  await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('hybrid');
  await page.getByLabel('Datasheet file').setInputFiles(join(plate,'nameplate.'+ext));
  await page.getByRole('button',{name:'Review datasheet'}).click();
  const dialog=page.getByRole('dialog',{name:'Review datasheet'});
  const field=(name:string)=>dialog.getByRole('textbox',{name,exact:true});
  await expect(field('Model')).toHaveValue('12KL1',{timeout:45000});
  await expect(field('AC rating (kW)')).toHaveValue('12');
  await expect(field('PV max (kWp)')).toHaveValue('16');
  await expect(field('DC max (V)')).toHaveValue('500');
  await expect(field('MPPT Imp (A)')).toHaveValue('27 / 27');
  await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(0);
  await dialog.getByRole('checkbox',{name:'Use Model',exact:true}).check();
  await expect(dialog.getByRole('button',{name:'Apply to form'})).toBeEnabled();
  await page.screenshot({path:info.outputPath('label.png')});
});

const {SOLARCAD_SCAN_DIR:pdfs,SOLARCAD_JPG_DIR:photos,SOLARCAD_VILLA_DIR:plans}=process.env;
for(const [dir,ext] of [[pdfs,'pdf'],[photos,'jpg']] as const)if(dir){
  for(const [index,time] of ['5.00.25 AM','4.55.19 AM'].entries())test('read inverter table '+time+' '+ext,async({page},info)=>{
    test.setTimeout(120000);
    await page.setViewportSize({width:1760,height:1060});
    await page.goto('/catalog');
    await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('hybrid');
    await page.screenshot({path:info.outputPath('equipment.png')});
    const name=ext==='pdf'?'WhatsApp Image 2026-12-21 at '+time+'.pdf':time+'.jpg';
    await page.getByLabel('Datasheet file').setInputFiles(join(dir,name));
    await expect(page.getByRole('button',{name:'Review datasheet'})).toBeVisible({timeout:15000});
    await page.screenshot({path:info.outputPath('uploaded.png')});
    await page.getByRole('button',{name:'Review datasheet'}).click({timeout:15000});
    const dialog=page.getByRole('dialog',{name:'Review datasheet'});
    await expect(dialog.locator('canvas').first()).toBeVisible({timeout:75000});
    await page.screenshot({path:info.outputPath('scan.png')});
    if(!index){
      const models=['3024SMH','3624SMH','4024SMH','5548SMH','6248SMH','11048MH'];
      await expect(dialog.getByRole('checkbox',{name:/^Include /})).toHaveCount(models.length);
      for(const [i,code] of models.entries()){
        const val=(k:string)=>dialog.getByLabel(code+' '+k,{exact:true});
        await expect(val('AC rating (kW)')).toHaveValue(String([3,3.6,4,5.5,6.2,11][i]));
        await expect(val('MPPT min (V)')).toHaveValue(i===5?'90':'60');
        await expect(val('MPPT Imp (A)')).toHaveValue(i===5?'18 / 18':i?'27':'18');
        await expect(val('PV max (kWp)')).toHaveValue(String([5,6.5,6.5,8.5,8.5,11][i]));
        await expect(val('Manufacturer')).toHaveValue('');
        await expect(val('MPPT Isc (A)')).toHaveValue('');
        await expect(val('String inputs per MPPT')).toHaveValue('');
      }
    }else{
      for(const [key,value] of Object.entries({'Model':'SSA-HL5K-P1US','MPPT trackers':'1','String inputs per MPPT':'1',
        'AC rating (kW)':'5','PV max (kWp)':'5','Battery min (V)':'42','Battery max (V)':'60','DC max (V)':'500',
        'MPPT min (V)':'120','MPPT max (V)':'450','MPPT Imp (A)':'22','MPPT Isc (A)':'24','Weight (kg)':'13'})){
        await expect(dialog.getByLabel(key,{exact:true})).toHaveValue(value);
      }
      await expect(dialog.getByRole('button',{name:'Apply to form'})).toBeDisabled();
      await dialog.getByLabel('Use Model',{exact:true}).check();
      if(ext==='jpg'){
        for(const key of ['MPPT trackers','String inputs per MPPT','AC rating (kW)','PV max (kWp)','DC max (V)',
          'MPPT min (V)','MPPT max (V)','MPPT Imp (A)','MPPT Isc (A)'])
          await dialog.getByLabel('Use '+key,{exact:true}).check();
      }
      await dialog.getByRole('button',{name:'Apply to form'}).click();
      await expect(page.locator('input[name=model]')).toHaveValue('SSA-HL5K-P1US');
      if(ext==='jpg'){
        await page.locator('input[name=manufacturer]').fill('Scan test');
        await page.getByRole('button',{name:'Publish model'}).click();
        await expect(page.locator('.eq-detail')).toContainText('SSA-HL5K-P1US',{timeout:10000});
        await page.getByRole('button',{name:'Review datasheet'}).click();
        await expect(dialog.getByLabel('Model',{exact:true})).toHaveValue('SSA-HL5K-P1US',{timeout:45000});
      }
    }
  });
}

if(plans)for(const [i,name] of ['Drawing1.dwg','Wali_Villa_AlMamzar.dwg','R00_AL MAMZAR VILLA (1).dwg'].entries())test('import selected block from '+name,async({page},info)=>{
  test.setTimeout(100000);
  await page.setViewportSize({width:1600,height:1050});
  await page.goto('/designer?blank');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(n:string)=>page.screenshot({path:info.outputPath(n+'.png')});
  await btn('Roof dimensions').click();await shot('start');await btn('Import roof plan').click();
  const modal=page.locator('dialog.roof-import');
  await expect(modal.getByRole('button',{name:'Choose PDF, image or CAD'})).toBeVisible();
  await shot('choose');
  await modal.getByLabel('Roof plan file').setInputFiles(join(plans,name));
  await expect(modal.getByLabel('CAD drawing overview')).toBeVisible({timeout:50000});
  await expect(modal.getByLabel('Source block').locator('option').filter({hasText:/Roof plan/})).toHaveCount(i?2:1);
  await page.screenshot({path:info.outputPath('overview.png')});
  if(i)await modal.getByLabel('Source block').selectOption('1');
  await btn('Review selection').click();
  await expect(modal.getByLabel('Editable CAD preview')).toBeVisible();
  await expect(modal.getByText('24.400 m × 26.800 m')).toBeVisible();
  await shot('second');
  await btn('Back to source selection').click();
  await btn('Use entire drawing').click();
  await expect(btn('Review selection')).toBeDisabled();
  if(!i){
    await modal.getByRole('checkbox',{name:/^TF1/}).uncheck();
    await expect(btn('Review selection')).toBeEnabled();
  }
  await modal.getByLabel('Source block').selectOption('0');
  await btn('Review selection').click();
  await page.screenshot({path:info.outputPath('review.png')});
  await modal.getByLabel('I checked the scale and geometry.').check();
  await shot('confirm');
  await btn('Confirm CAD import').click();
  await expect(modal).toHaveCount(0);
  await shot('cad');
  if(i===2){
    await btn('Replace roof plan').click();
    await modal.getByLabel('Roof plan file').setInputFiles(join(plans,'Wali VIlla.pdf'));
    const canvas=modal.locator('canvas');
    await expect(canvas).toBeVisible({timeout:30000});
    const pick=async(x:number,y:number)=>{
      const b=(await canvas.boundingBox())!;
      await page.mouse.click(b.x+x*b.width,b.y+y*b.height);
    };
    await shot('sideways');
    await modal.getByRole('button',{name:/Left 90/}).click();
    await modal.getByLabel('Darken faint lines').check();
    await shot('turned');
    await btn('Crop work area').click();
    await pick(167/960,38/679);await pick(642/960,655/679);
    await shot('crop');
    await btn('Use work area').click();
    const point=(x:number,y:number)=>pick((x-167)/475,(y-38)/617);
    await point(249,95);await point(580,95);
    await modal.getByLabel('Reference length (m)').fill('30.5');
    await shot('scale');await btn('Set scale').click();
    await point(580,95);await point(580,593);
    await modal.getByLabel('Check length (m)').fill('46');
    await shot('check');await btn('Place plan in 2D').click();
    await point(286,127);
    await expect(modal.getByLabel('Keep editable CAD layers')).toBeChecked();
    await modal.getByLabel('I checked the alignment.').check();
    await shot('align');await btn('Replace background').click();
    await expect(modal).toHaveCount(0);
    await btn('Fit drawing').click();
    await shot('combined');
    // Illustrate placing editable arrays over the architectural sheet with reference modules.
    for(const [n,[rows,columns,x,y]] of [[2,8,390,100],[4,6,600,710],[3,4,810,1180]].entries()){
      await btn('Panel array').click();
      for(const [key,value] of [['Grid rows',rows],['Grid columns',columns]] as const){
        const field=page.getByLabel(key,{exact:true});
        await field.fill(String(value));await field.press('Tab');
      }
      await btn('Landscape').click();
      const at=(x:number,y:number)=>page.locator('g[aria-label="Roof boundary"] > polygon').first().evaluate((el,[x,y])=>{
        const p=new DOMPoint(x,y).matrixTransform((el as SVGPolygonElement).getScreenCTM()!);
        return {x:p.x,y:p.y};
      },[x,y]);
      const start=await at(100,100),end=await at(x+50,y+50);
      await page.mouse.move(start.x,start.y);await page.mouse.down();
      await page.mouse.move(end.x,end.y,{steps:4});await page.mouse.up();
      await shot('array'+n);
      await expect(btn('Apply array')).toBeEnabled();
      await btn('Apply array').click();
      await page.keyboard.press('Escape');
    }
    await btn('Fit drawing').click();
    await shot('placed');
  }
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await btn('Save drawing').click();
  const response=await saved;
  expect(response.status()).toBe(200);
  const {drawing}=await (await page.request.get(response.url())).json();
  expect(drawing.roofPlan.source).toBe('dwg');
  if(i===2){
    expect(drawing.roofPlan.png).toBeTruthy();
    expect(drawing.roofPlan.imageOffset.y).toBeLessThan(-500);
    expect(drawing.roof.boundary).toHaveLength(8);
    expect(drawing.panels).toHaveLength(52);
  }
  expect(drawing.roofPlan.layers.length).toBeGreaterThan(5);
  expect(drawing.roof.width).toBeCloseTo(2440,1);
  await page.waitForURL('**/designs/*/layout');await page.reload();
  await expect(page.getByLabel('CAD layer WIN.',{exact:true})).toBeAttached();
  if(i===2){
    await expect(page.getByLabel('Calibrated roof plan')).toBeVisible();
    const site=page.getByLabel('Interactive roof plan');
    await expect(site.locator('[data-object][aria-label="Module 52"]')).toBeVisible();
    await btn('Fit drawing').click();
    const roof=await site.locator('g[aria-label="Roof boundary"] > polygon').first().boundingBox();
    await page.mouse.move(roof!.x+roof!.width/2,roof!.y+roof!.height*.27);
    for(let i=0;i<8;i++)await page.mouse.wheel(0,-100);
    await shot('detail');
    // A front-wall turn made from 3D must carry the whole DWG and offset PDF.
    await btn('3D').click();await btn('Rotate whole site').click();
    const dialog=page.getByRole('dialog',{name:'Rotate building'});
    await dialog.getByLabel('Rotation target').selectOption('deck');
    await dialog.getByLabel('Front wall').selectOption('1');
    const angle=dialog.getByLabel('Front facing (°)');
    await angle.fill(String((Number(await angle.inputValue())+73.8)%360));
    await btn('Apply rotation').click();
    await expect(dialog).toBeHidden();
    await btn('2D Layout').last().click();
    await btn('Fit drawing').click();
    const updated=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url()===response.url());
    await btn('Save drawing').click();
    expect((await updated).status()).toBe(200);
    const {drawing:turned}=await (await page.request.get(response.url())).json();
    expect(turned.roofPlan.imageRotationDeg).toBeCloseTo(73.8);
    expect(turned.roofPlan.cadRotationDeg).toBeCloseTo(73.8);
    expect(turned.panels).toHaveLength(52);
    const paths=turned.roofPlan.layers.flatMap((l:{paths:unknown[]})=>l.paths);
    expect(paths).toContainEqual(expect.objectContaining({closed:true,points:turned.roof.boundary}));
    await page.reload();
    await expect(page.getByLabel('Calibrated roof plan')).toHaveAttribute('transform',/rotate/);
    await shot('building-turn');
    const sheet=page.getByLabel('Calibrated roof plan');
    const heading=()=>sheet.evaluate(el=>{
      const m=(el as SVGGraphicsElement).getScreenCTM()!;
      return Math.atan2(m.b,m.a)*180/Math.PI;
    });
    await btn('Straighten view').click();
    await btn('Fit drawing').click();
    expect(await heading()).toBeCloseTo(0);
    await expect(site.locator('[data-object][aria-label="Module 52"]')).toBeInViewport();
    await shot('straightened-view');
    await btn('Turn view right 90°').click();
    expect(await heading()).toBeCloseTo(90);
    await btn('Reset view').click();
    expect(await heading()).toBeCloseTo(73.8);
    await expect(page.getByText(/Unsaved changes/)).toHaveCount(0);
  }
});

if(plans)test('turn, calibrate and trace the villa PDF while keeping the plot visible',async({page},info)=>{
  test.setTimeout(180000);
  await page.setViewportSize({width:1620,height:1080});
  await page.goto('/designer?blank');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await btn('Roof dimensions').click();await btn('Import roof plan').click();
  const modal=page.locator('dialog.roof-import');
  await modal.getByLabel('Roof plan file').setInputFiles(join(plans,'Wali VIlla.pdf'));
  const canvas=modal.locator('canvas');
  await expect(canvas).toBeVisible({timeout:30000});
  const pick=async(x:number,y:number)=>{
    const b=(await canvas.boundingBox())!;
    await page.mouse.click(b.x+x*b.width,b.y+y*b.height);
  };
  await modal.getByRole('button',{name:/Left 90/}).click();
  await modal.getByLabel('Darken faint lines').check();
  await btn('Crop work area').click();
  await pick(167/960,38/679);await pick(642/960,655/679);
  await btn('Use work area').click();
  await expect(modal.getByLabel('Reference length (m)')).toBeVisible();
  const point=(x:number,y:number)=>pick((x-167)/475,(y-38)/617);
  await point(249,95);await point(580,95);
  await modal.getByLabel('Reference length (m)').fill('30.50');await btn('Set scale').click();
  await point(580,95);await point(580,593);
  await modal.getByLabel('Check length (m)').fill('46');
  await btn('Trace roof').click();
  await point(286,127);await point(550,127);await point(550,417);
  const trace=modal.locator('polygon[data-item="-1"]');
  const before=await trace.getAttribute('points');
  await modal.getByRole('button',{name:/Right 90/}).click();
  expect(await trace.getAttribute('points')).not.toBe(before);
  await page.screenshot({path:info.outputPath('turn.png')});
  await modal.getByRole('button',{name:/Left 90/}).click();
  for(const [x,y] of [[465,417],[465,360],[374,360],[374,417],[286,417]])await point(x,y);
  await page.screenshot({path:info.outputPath('trace.png')});
  await btn('Review').click();
  await expect(modal.getByLabel('Keep full plan around roof')).toBeChecked();
  await modal.getByLabel(/I reviewed the outline/).check();
  await page.screenshot({path:info.outputPath('roof-review.png')});
  await btn('Confirm roof').click();
  const plan=page.getByLabel('Calibrated roof plan');
  await expect(plan).toBeVisible();
  await btn('Fit drawing').click();
  await page.screenshot({path:info.outputPath('plan.png')});
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await btn('Save drawing').click();
  const response=await saved;
  expect(response.status()).toBe(200);
  const {drawing}=await (await page.request.get(response.url())).json();
  expect(drawing.roofPlan.paper).toBe(true);
  expect(drawing.roofPlan.imageOffset.x).toBeLessThan(-900);
  expect(drawing.roofPlan.width).toBeGreaterThan(drawing.roof.width);
  expect(drawing.roof.width).toBeCloseTo(2440,-2);
  expect(drawing.roof.boundary).toHaveLength(8);
  await page.waitForURL('**/designs/*/layout');await page.reload();
  await expect(plan).toBeVisible();
  await expect(plan).toHaveAttribute('x',String(drawing.roofPlan.imageOffset.x));
  await btn('Roof levels').click();
  const editor=page.getByRole('dialog',{name:'Roof levels and panels'});
  await expect(editor.getByLabel('Roof plan preview').getByLabel('Calibrated roof plan')).toBeVisible();
  await editor.getByLabel('Building height (m)').fill('10.7');
  await editor.getByRole('button',{name:'Apply dimensions'}).click();
  await btn('Roof levels').click();
  await editor.getByRole('button',{name:'Raise area',exact:true}).first().click();
  await editor.getByRole('button',{name:'Rectangle'}).click();
  const preview=editor.getByLabel('Roof plan preview');
  for(const [x,y] of [[365,740],[2080,1775]]){
    const pt=await preview.evaluate((svg,[x,y])=>{
      const point=new DOMPoint(x,y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
      return {x:point.x,y:point.y};
    },[x,y]);
    await page.mouse.click(pt.x,pt.y);
  }
  await editor.getByLabel('Width (m)').fill('17.15');
  await editor.getByLabel('Depth (m)').fill('10.35');
  await page.screenshot({path:info.outputPath('villa-upper-level.png')});
  await editor.locator('footer button').last().click();
  await btn('3D').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await btn('Roof levels').click();
  await editor.getByRole('combobox',{name:'Roof level',exact:true}).selectOption({index:1});
  await expect(editor).toContainText('14.7 m above ground');
  await editor.getByRole('button',{name:'Fill roof'}).click();
  await expect(editor.getByRole('button',{name:/Add [1-9][0-9]* panels/})).toBeEnabled();
  await page.screenshot({path:info.outputPath('villa-fill.png')});
  await editor.locator('footer button').last().click();
  const persisted=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await btn('Save drawing').click();
  const result=await persisted;
  expect(result.status(),await result.text()).toBe(200);
  const updated=(await (await page.request.get(response.url())).json()).drawing;
  expect(updated.roof.buildingHeightM).toBe(10.7);
  expect(updated.roof.regions.find((r:{name:string})=>r.name==='Top roof').height).toBe(400);
  expect(updated.panels.length).toBeGreaterThan(0);
  expect(updated.roofPlan.png).toBe(drawing.roofPlan.png);
  page.setDefaultTimeout(8000);
  await btn('2D Layout').click();
  await btn('2D views').click();
  await btn('Top roof only').click();
  await expect(plan).toBeHidden();
  await page.locator('.plan-orientation').getByText('Show all',{exact:true}).click();
  await expect(plan).toBeVisible();
  await btn('2D views').click();
  await btn('Drawing up').click();
  await btn('Plan wiring').click();
  const wiring=page.getByRole('dialog',{name:'Plan wiring'});
  await expect(wiring).toContainText('Top roof');
  await page.screenshot({path:info.outputPath('villa-wiring-review.png')});
  await wiring.getByRole('button',{name:'Cancel'}).click();
  await btn('3D').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await btn('3D views').click();
  await page.getByLabel('Transparent buildings').check();
  await page.getByLabel('View name').fill('Villa overview');
  await btn('Save view').click();
  await btn('Villa overview').click();
  const saveView=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url()===response.url());
  await btn('Save drawing').click();
  expect((await saveView).status()).toBe(200);
  const final=(await (await page.request.get(response.url())).json()).drawing;
  expect(final.views[0].mode).toBe('3D');
  expect(final.roofPlan.png).toBe(updated.roofPlan.png);
  expect(final.panels).toEqual(updated.panels);
  await page.reload();
  await btn('3D views').click();
  await btn('Villa overview').click();
  await page.screenshot({path:info.outputPath('villa-restored.png')});

  // A separate working copy uses reference equipment. Never write to the source design.
  const id=randomUUID(),inverter={id:randomUUID(),x:100,y:100,name:'Villa inverter'};
  const board={id:randomUUID(),name:'Solar DB',role:'Solar DB',position:{x:200,y:50},inlets:[],ways:1,source:''};
  const copy={...final,name:'Villa workflow check',inverters:[inverter],engineering:{...newEngineering(),boards:[board]}};
  const created=await page.request.put('/api/v1/drawings/'+id,{data:{version:0,drawing:copy}});
  expect(created.status(),await created.text()).toBe(200);
  await page.goto('/designs/'+id+'/3d');
  const site=page.getByLabel('Interactive 3D site');
  await expect(site).toBeVisible();
  await btn('South').click();
  await btn('Mount equipment').click();
  const bounds=(await site.boundingBox())!;
  await page.mouse.click(bounds.x+bounds.width*.40,bounds.y+bounds.height*.55);
  const row=page.getByRole('dialog',{name:'Mount equipment'});
  await row.getByRole('checkbox',{name:/Solar DB/}).check();
  await row.getByLabel('Right (cm)').fill('300');
  await row.getByLabel('Right (cm)').press('Enter');
  await expect(row.getByText('Right 300 cm',{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('villa-mount.png')});
  await btn('Mount 2 selected').click();
  await expect(row).toBeHidden();
  await page.screenshot({path:info.outputPath('villa-mounted.png')});
  await btn('Plan wiring').click();
  await expect(wiring).toContainText('MPPT 1');
  await expect(wiring).toContainText('MPPT 2');
  await page.screenshot({path:info.outputPath('villa-inputs.png')});
  await wiring.getByLabel(/I reviewed/).check();
  await wiring.getByRole('button',{name:/Apply .* strings/}).click();
  const persistedCopy=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(id));
  await btn('Save drawing').click();
  const savedCopy=await persistedCopy;
  expect(savedCopy.status(),await savedCopy.text()).toBe(200);
  const checked=(await (await page.request.get(savedCopy.url())).json()).drawing;
  expect(checked.strings.flatMap((s:{panels:string[]})=>s.panels).sort()).toEqual(checked.panels.map((p:{id:string})=>p.id).sort());
  const occupied=checked.strings.filter((s:{inverter?:string})=>s.inverter===inverter.id);
  expect(occupied.map((s:{mppt:number})=>s.mppt).sort()).toEqual([1,2]);
  expect(checked.inverters[0].wallMount.wallId).toBe(checked.engineering.boards[0].mount.wallId);
  expect(checked.roofPlan.png).toEqual(updated.roofPlan.png);

  // Fit the 17 + 37 example to the imported footprint on another disposable copy.
  const doc=randomUUID(),path='/api/v1/drawings/'+doc;
  const footprint={widthMm:1134,heightMm:2382};
  const modules=[6,6,5,6,6,6,6,5,4,4].flatMap((n,j)=>Array.from({length:n},(_,i)=>({
    id:randomUUID(),footprint,x:(j<3?190:j<7?450:780)+i*245,y:j<3?95+j*120:820+(j-3)*120,landscape:true
  })));
  // Reference inverter. Leave the extra circuits unconnected for the readiness check.
  const villa={...checked,name:'Wali Villa · Installation test',structures:[],panels:modules,footprint,
    ratings:{watts:650,voc:50.28,vmp:41.58,imp:15.64,isc:16.44,vocCoeff:-.25,acKw:10,maxV:1000},
    strings:[modules.slice(0,17),modules.slice(17,29),modules.slice(29,41),modules.slice(41)].map((row,n)=>({name:'Test circuit '+(n+1),id:randomUUID(),
      inverter:n<2?inverter.id:null,panels:row.map(p=>p.id),mppt:n%2+1}))};
  const put=await page.request.put(path,{data:{drawing:villa,version:0}});
  expect(put.status(),await put.text()).toBe(200);
  await page.goto('/designs/'+doc+'/layout');
  await expect(page.getByLabel('Calibrated roof plan')).toBeVisible();
  await btn('All tools').click();
  await btn('Site').click();
  await expect(btn('Roof settings')).toBeInViewport();
  await page.screenshot({path:info.outputPath('villa-ribbon.png')});
  const ribbon=page.locator('.rb-track');
  await ribbon.getByRole('button',{name:'Roof levels',exact:true}).click();
  await expect(editor).toContainText('17 on this level');
  await editor.getByRole('combobox',{name:'Roof level',exact:true}).selectOption({index:1});
  await expect(editor).toContainText('37 on this level');
  await btn('Close roof levels').click();
  await btn('Panels').click();
  await btn('Fit row').click();
  await expect(editor).toContainText('Pick the start and end');
  await btn('Close roof levels').click();
  await btn('Electrical').click();
  await btn('Routes & cables').click();
  await expect(wiring).toContainText('2 circuits');
  await wiring.getByRole('button',{name:'Cancel'}).click();
  await btn('Home').click();
  await btn('Compact ribbon').click();
  await btn('Single-line Diagram').click();
  await page.locator('[data-part="'+inverter.id+'"]').click();
  await btn('Locate in 3D').click();
  await expect(site).toBeVisible();
  await btn('Analysis').click();
  await page.getByLabel('Latitude',{exact:true}).fill('25.303695');
  await page.getByLabel('Longitude',{exact:true}).fill('55.339864');
  await btn('3D').click();
  await page.getByLabel('Sun date').fill('2026-12-15');
  await btn('Shade map').click();
  const shade=page.getByRole('region',{name:'Shade sources'});
  await expect(shade).toContainText('Top roof');
  await shade.getByRole('button',{name:/Top roof/}).click();
  await page.screenshot({path:info.outputPath('villa-shade.png')});
  await btn('Analysis').click();
  await expect(page.getByLabel('Latitude',{exact:true})).toHaveValue('25.303695');
  await expect(page.getByLabel('Longitude',{exact:true})).toHaveValue('55.339864');
  await btn('2D Layout').click();
  await btn('All tools').click();
  await btn('Panels').click();
  await btn('Open layout planner').click();
  const layouts=page.locator('dialog.optimizer');
  await layouts.getByLabel('New panel limit').fill('6');
  await btn('Compare shade').click();
  await expect(layouts).toContainText('12 daytime samples',{timeout:18000});
  await expect(layouts).toContainText('Existing (54)');
  await expect(layouts).toContainText('Existing shade');
  await expect(layouts).toContainText('25.303695, 55.339864');
  await btn('Preview wiring fit').click();
  await expect(layouts).toContainText('Draft wiring only');
  await expect(layouts).toContainText('/60 connected');
  await btn('Compare annual yield').click();
  await expect(layouts.getByText(/kWh\/year whole array/)).toHaveCount(2,{timeout:18000});
  await page.screenshot({path:info.outputPath('villa-shade-comparison.png')});
  await btn('Close planner ×').click();
  await btn('Home').click();
  await btn('Compact ribbon').click();
  await btn('Analysis').click();
  await btn('Run simulation').click();
  await expect(page.locator('.sun-chart')).toBeVisible();
  await page.getByLabel('Run name',{exact:true}).fill('Without obstacles');
  await page.getByLabel('Include obstacles and parapets').uncheck();
  await btn('Run simulation').click();
  const comparison=page.getByRole('region',{name:'Layout comparison'});
  await expect(comparison.getByRole('cell',{name:'37',exact:true})).toHaveCount(2);
  await expect(comparison.getByRole('cell',{name:'17',exact:true})).toHaveCount(2);
  await page.screenshot({path:info.outputPath('villa-comparison.png')});
  await btn('Exports').click();
  await btn('Use installation set').click();
  await btn('Bill of quantities').click();
  await expect(page.locator('.output-review')).toContainText('54 ea');
  await page.screenshot({path:info.outputPath('villa-quantities.png')});
  await btn('Generate PDF').click();
  const file=page.locator('.export-center aside article').filter({hasText:'Drawing set'});
  await expect(file).toContainText('ready',{timeout:20000});
  const [download]=await Promise.all([page.waitForEvent('download'),file.getByText('Download',{exact:true}).click()]);
  await download.saveAs(info.outputPath('villa-installation.pdf'));
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf=await getDocument(info.outputPath('villa-installation.pdf')).promise;
  try{
    expect(pdf.numPages).toBe(6);
    const pages=await Promise.all(Array.from({length:6},async(_,i)=>{
      const content=await (await pdf.getPage(i+1)).getTextContent();
      return content.items.map(t=>'str' in t?t.str:'').join(' ').replace(/\s+/g,' ');
    }));
    expect(pages[0]).toContain('Main roof');
    expect(pages[1]).toContain('Top roof');
    expect(pages[0].match(/\bP\d+\b/g)).toHaveLength(17);
    expect(pages[1].match(/\bP\d+\b/g)).toHaveLength(37);
    expect(pages[2]).toContain('Left / right gap');
    expect(pages[2]).toContain('Solar DB');
    expect(pages[3]).toContain('35.10 kWp');
    expect(pages[4]).toContain('PV STRING');
    expect(pages[5]).toContain('650 W 54 ea');
  }finally{await pdf.destroy();}
  const [job]=(await (await page.request.get(path+'/exports')).json()).items;
  expect(job.manifest.sheets).toEqual(['mainRoof','upperRoofs','elevations','routing','sld','bom']);
  expect((await (await page.request.get(path)).json()).drawing.roofPlan).toEqual(checked.roofPlan);

  // Deliberately straddle both sides of the real top-roof edge on a disposable copy.
  const sampleId=randomUUID(),samplePath='/api/v1/drawings/'+sampleId;
  const upper=final.roof.regions.find((r:{name:string})=>r.name==='Top roof');
  const left=Math.min(...upper.points.map((p:{x:number})=>p.x));
  const sample={...final,name:'Villa · Step check',structures:[],strings:[],panels:[
    {id:randomUUID(),x:left-80,y:850,landscape:false},
    {id:randomUUID(),x:left-30,y:1190,landscape:false}
  ]};
  const res=await page.request.put(samplePath,{data:{version:0,drawing:sample}});
  expect(res.status(),await res.text()).toBe(200);
  await page.goto('/designs/'+sampleId+'/layout');
  await expect(plan).toBeVisible();
  await btn('Validation').click();
  const checks=page.getByRole('region',{name:'Layout and connectivity checks'});
  await expect(checks.getByText(/crosses a roof step/)).toHaveCount(2);
  await btn('Select all fixes').click();
  await btn('Fix all selected (2)').click();
  await expect(btn('Apply 2 panel moves')).toBeEnabled();
  await page.screenshot({path:info.outputPath('villa-validation.png')});
  await btn('Apply 2 panel moves').click();
  await expect(checks.getByText(/crosses a roof step/)).toHaveCount(0);
  const savedRepair=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(samplePath));
  await btn('Save drawing').click();
  expect((await savedRepair).status()).toBe(200);
  const repaired=(await (await page.request.get(samplePath)).json()).drawing;
  expect(repaired.panels[0].x+100).toBeCloseTo(left,2);
  expect(repaired.panels[1].x).toBeCloseTo(left,2);
  expect(repaired.roofPlan).toEqual(final.roofPlan);
  expect(repaired.roof).toEqual(final.roof);
  await btn('2D Layout').click();
  await btn('Fit drawing').click();
  await page.screenshot({path:info.outputPath('villa-repaired.png')});

  await test.step('Wire all 54 panels with a synthetic three-tracker profile',async()=>{
    // Electrical regression on a fresh, unconnected copy of the calibrated 17 + 37 layout.
    // These are synthetic test constraints, not a specification for the installed inverter.
    const wiringId=randomUUID(),wiringPath='/api/v1/drawings/'+wiringId;
    const preview={...villa,strings:[],climate:{coldC:5,hotC:70},
      ratings:{...villa.ratings,vmpCoeff:-.32,systemV:1500,acKw:33,maxV:1100,minMppt:200,maxMppt:1000,maxImp:36,maxIsc:44,maxKw:45},
      engineering:{...villa.engineering,trackerCount:3,trackers:[2,2,1].map((ports,n)=>({
        inverter:inverter.id,mppt:n+1,ports,inputImp:[18],inputIsc:[22],source:'Synthetic regression case'
      }))}};
    const fixture=await page.request.put(wiringPath,{data:{version:0,drawing:preview}});
    expect(fixture.status(),await fixture.text()).toBe(200);
    await page.goto('/designs/'+wiringId+'/layout');
    const capacity=page.getByRole('group',{name:'Electrical capacity'});
    await expect(capacity).toContainText('54 unassigned');
    await btn('All tools').click();
    await btn('Electrical').click();
    await btn('Strings & MPPTs').click();
    await wiring.getByLabel('Maximum panels per string').fill('18');
    await expect(wiring).toContainText('Connected 35.10 kWp');
    await wiring.getByLabel(/I reviewed/).check();
    await page.screenshot({path:info.outputPath('villa-connections.png')});
    await wiring.getByRole('button',{name:/Apply 4 strings/}).click();
    await expect(capacity).toContainText('100.0%');
    await btn('Undo').click();
    await expect(capacity).toContainText('54 unassigned');
    await btn('Redo').click();
    const stored=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(wiringPath));
    await btn('Save drawing').click();
    expect((await stored).ok()).toBe(true);
    await page.reload();
    await expect(capacity).toContainText('100.0%');
    const wired=(await (await page.request.get(wiringPath)).json()).drawing;
    expect(wired.roofPlan).toEqual(checked.roofPlan);
    expect(wired.roof).toEqual(checked.roof);
    expect(wired.engineering.boards).toEqual(checked.engineering.boards);
    expect(wired.strings.map((s:{panels:string[]})=>s.panels.length).sort()).toEqual([12,12,13,17]);
    expect(wired.strings.every((s:{inverter:string})=>s.inverter===inverter.id)).toBe(true);
    expect(new Set(wired.strings.flatMap((s:{panels:string[]})=>s.panels)).size).toBe(54);
    for(const mppt of [1,2,3]){
      const group=wired.strings.filter((s:{mppt:number})=>s.mppt===mppt);
      expect(new Set(group.map((s:{panels:string[]})=>s.panels.length)).size).toBe(1);
    }
    await btn('Electrical').click();
    await btn('Routes & cables').click();
    await expect(wiring).toContainText('4 circuits');
    await expect(wiring).toContainText('8 DC leads');
    await wiring.getByLabel('Roof edge',{exact:true}).check();
    await page.screenshot({path:info.outputPath('villa-cable-comparison.png')});
    await wiring.getByRole('button',{name:'Cancel'}).click();
    await btn('Home').click();
    expect((await (await page.request.get(wiringPath)).json()).drawing).toEqual(wired);
    // Trace a known AC chain on a separate copy. The roof, mounts and wiring stay intact.
    const traceId=randomUUID(),tracePath='/api/v1/drawings/'+traceId;
    const solar={...wired.engineering.boards[0],inlets:[{inverter:inverter.id,way:1}]};
    const meter={id:randomUUID(),name:'Villa meter',role:'Meter DB',position:{x:300,y:50},ways:1,inlets:[],source:'Test',upstream:solar.id};
    const main={...meter,id:randomUUID(),name:'Villa main',role:'Main DB',position:{x:400,y:50},upstream:meter.id};
    const traced={...wired,engineering:{...wired.engineering,boards:[solar,meter,main]}};
    const storedPath=await page.request.put(tracePath,{data:{version:0,drawing:traced}});
    expect(storedPath.status(),await storedPath.text()).toBe(200);
    await page.goto('/designs/'+traceId+'/layout');
    await btn('Electrical').click();
    await page.locator('.rb-track').getByRole('button',{name:'Trace circuits'}).click();
    await expect(page.locator('.path-summary')).toContainText('54 / 54 panels');
    await page.getByRole('combobox',{name:'AC destination',exact:true}).selectOption('Main DB');
    for(let i=0;i<4;i++){
      await page.getByLabel('Trace string').selectOption({index:i});
      const legs=page.locator('.electrical-legs');
      await expect(legs).toContainText('Villa inverter → Solar DB');
      await expect(legs).toContainText('Solar DB → Villa meter');
      await expect(legs).toContainText('Villa meter → Villa main');
      await expect(legs).toContainText('Linked to Main DB');
    }
    await page.screenshot({path:info.outputPath('villa-circuits.png')});
    await btn('Undo').click();
    await expect(page.getByRole('combobox',{name:'AC destination',exact:true})).toHaveValue('');
    await btn('Redo').click();
    await expect(page.getByRole('combobox',{name:'AC destination',exact:true})).toHaveValue('Main DB');
    const savedTrace=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(tracePath));
    await btn('Save drawing').click();
    expect((await savedTrace).status()).toBe(200);
    const reopened=(await (await page.request.get(tracePath)).json()).drawing;
    expect(reopened.engineering.delivery).toBe('Main DB');
    expect(reopened.strings).toEqual(wired.strings);
    expect(reopened.engineering.boards[0].mount).toEqual(solar.mount);
    expect(reopened.roofPlan).toEqual(wired.roofPlan);

    await test.step('Preview three AC cable segments on the isolated villa, preserving mounting, strings and roof',async()=>{
      const copy=randomUUID(),url='/api/v1/drawings/'+copy;
      const source='Training only',cable=randomUUID();
      const branches=[solar,meter,main].map((b,j)=>({feed:'ac/'+b.id+'/'+[inverter.id,solar.id,meter.id][j],
        length:[10,20,30][j],temperature:70,method:'Tray',factor:.9,reactance:.08,protection:63,maxDrop:2,source}));
      const sample={...reopened,engineering:{...reopened.engineering,installation:{branches},acV:400,phases:3,pf:1,
        conductors:[{id:cable,name:'Example',material:'Copper',area:25,amps:90,resistance:.8,alpha:.004,source}]}};
      const result=await page.request.put(url,{data:{version:0,drawing:sample}});
      expect(result.status(),await result.text()).toBe(200);
      await page.goto('/designs/'+copy+'/layout');
      await btn('Electrical').click();
      await page.locator('.rb-track').getByRole('button',{name:'Cable sizing'}).click();
      const panel=page.locator('dialog.eng .inst');
      await panel.getByLabel('Max output per unit (A)').fill('50');
      await panel.getByLabel('Source / revision').fill(source);
      await panel.getByLabel('AC rise or drop (%)').fill('1');
      await panel.getByLabel('DC drop (%)').fill('2');
      await panel.getByRole('button',{name:'Cables',exact:true}).click();
      for(const b of branches){
        await panel.getByRole('combobox',{name:'Circuit',exact:true}).selectOption(b.feed);
        // sqrt(3) × 50 A × 0.96 Ω/km × 0.06 km / 400 V = 1.24708 %
        await expect(panel).toContainText('1.247 % / 1%');
        await expect(panel).toContainText('81 A');
      }
      await page.screenshot({path:info.outputPath('villa-installation.png')});
      await panel.getByRole('button',{name:'Apply to drawing'}).click();
      await page.locator('dialog.eng').getByRole('button',{name:'Close',exact:true}).click();
      const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(url));
      await btn('Save drawing').click();
      expect((await saved).status()).toBe(200);
      const stored=(await (await page.request.get(url)).json()).drawing;
      expect(stored.engineering.installation.maxOutputA).toBe(50);
      expect(stored.engineering.boards).toEqual(reopened.engineering.boards);
      expect(stored.roofPlan).toEqual(reopened.roofPlan);
      expect(stored.panels).toEqual(reopened.panels);
      expect(stored.strings).toEqual(reopened.strings);
      await test.step('Check the review package on the exact saved villa copy',async()=>{
        const snapshot=await (await page.request.get(url)).json();
        const {manifest,parts}=await reviewZip(page,url,snapshot.version,info.outputPath('villa-review.zip'));
        expect(manifest.version).toBe(snapshot.version);
        expect(manifest.issue.reached).toBe(1);
        // The 1% target is a performance check, not a safety violation.
        expect(manifest.issue.blockers).toBe(0);
        expect(manifest.issue.warnings).toBe(1);
        expect(manifest.issue.missing).toBeGreaterThan(0);
        const plans=await pdfPages(parts['01 Installation.pdf']);
        expect(plans[0]).toMatch(/Modules\s+17\b/i);
        expect(plans[1]).toMatch(/Modules\s+37\b/i);
        const sheets=(await pdfPages(parts['02 Single-line.pdf'])).slice(1).join(' ');
        expect(sheets.match(/AC-\d+/g)).toHaveLength(3);
        expect(sheets.match(/DC-\d+/g)).toHaveLength(4);
        expect(sheets).toContain('Villa meter');
        const report=(await pdfPages(parts['03 Calculations.pdf'])).join(' ');
        expect(report).toContain('1.247');
        expect(report).toContain('0.247 %');
        expect(report).toContain('11.05 kWp installed');
        expect(report).toContain('24.05 kWp installed');
        expect(report).toContain('180 m Phase runs');
        expect(report).toContain('Training only');
        expect((await (await page.request.get(url)).json()).drawing).toEqual(stored);
      });
      expect((await (await page.request.get(tracePath)).json()).drawing).toEqual(reopened);
    });

    await test.step('Screen a synthetic 33 kW optimizer profile without inferring any physical wiring',async()=>{
      const opId=randomUUID(),opPath='/api/v1/drawings/'+opId,modelId=randomUUID(),unitId=randomUUID();
      const training='Synthetic example only';
      const rules={pvDesign:'Optimizer',ruleSource:training,optimizerModel:'Training Unit',minSeries:10,maxSeries:18,
        seriesKw:12,modulesPerOptimizer:1,optimizerInputV:60,optimizerInputW:700,optimizerInputIsc:18,trackers:3,mpptInputs:[2,2,1]};
      const data={...rules,kind:'inverter',manufacturer:'Training',model:'Example 33',source:training,
        acKw:33,maxV:1100,minMppt:200,maxMppt:1000,maxImp:36,maxIsc:44,maxKw:45};
      const unit={kind:'Optimizer',manufacturer:'Training',model:'Unit',source:training};
      for(const [key,profile] of [[modelId,data],[unitId,unit]] as const){
        const result=await page.request.put('/api/v1/catalog/'+key,{data:{version:0,data:profile}});
        expect(result.status(),await result.text()).toBe(200);
      }
      const sample={...reopened,name:'Villa · Synthetic optimizer example',equipment:{...rules,inverter:{id:modelId,version:1,label:'Training Example 33'}}};
      const added=await page.request.put(opPath,{data:{version:0,drawing:sample}});
      expect(added.status(),await added.text()).toBe(200);
      await page.goto('/designs/'+opId+'/layout');
      await btn('Electrical').click();
      await page.locator('.rb-track').getByRole('button',{name:'Trace circuits'}).click();
      const summary=page.locator('.optimizer-summary');
      await expect(summary).toContainText('0 scheduled / 54 required');
      await summary.getByText('Add to schedule').click();
      const desk=page.getByRole('dialog',{name:'Electrical engineering'});
      await expect(desk.getByLabel('Quantity',{exact:true})).toHaveValue('54');
      await desk.locator('select[name=catalog]').selectOption(unitId+'/1');
      await expect(desk.getByLabel('Quantity',{exact:true})).toHaveValue('54');
      await desk.getByRole('button',{name:'Add device',exact:true}).click();
      await desk.getByRole('button',{name:'Close',exact:true}).click();
      await expect(summary).toContainText('54 scheduled / 54 required');
      await expect(page.locator('.electrical-legs')).toContainText('Optimizer output · Not verified');
      await expect(page.locator('.path-summary')).toContainText('35.1 kWp · 54 / 54 panels');
      await page.screenshot({path:info.outputPath('villa-optimizer-screening.png')});
      await btn('Undo').click();
      await expect(summary).toContainText('0 scheduled');
      await btn('Redo').click();
      const pending=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(opPath));
      await btn('Save drawing').click();
      expect((await pending).status()).toBe(200);
      const savedExample=(await (await page.request.get(opPath)).json()).drawing;
      expect(savedExample.strings).toEqual(reopened.strings);
      expect(savedExample.panels).toEqual(reopened.panels);
      expect(savedExample.ratings.acKw).toBe(33);
      expect(savedExample.engineering.equipment).toContainEqual(expect.objectContaining({kind:'Optimizer',quantity:54,catalog:expect.objectContaining({id:unitId})}));
      expect((await (await page.request.get(tracePath)).json()).drawing).toEqual(reopened);
    });
  });
});
