import {expect,type Page} from './authenticated';
import {randomUUID as uuid} from 'node:crypto';

export async function studyAndConnect(page:Page){
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const label=(name:string)=>page.getByLabel(name,{exact:true});
  await page.setViewportSize({width:1536,height:900});
  const id=uuid(),frame=uuid();
  const panels=Array.from({length:12},(_,i)=>({id:uuid(),x:60+i%6*110,y:i<6?60:270,landscape:false,structureId:frame}));
  const drawing={name:'Two rows',roof:{width:1000,height:800,setback:30,regions:[{
    name:'Screen',kind:'Obstacle',id:uuid(),points:[{x:100,y:530},{x:420,y:530},{x:420,y:580},{x:100,y:580}],
    margin:0,height:255,azimuth:180,tilt:0}]},
    structures:[{id:frame,name:'Rack',kind:'Roof',x:55,y:55,w:660,h:420,tilt:0,azimuth:180,columns:6,gapX:10,gapY:10,edge:5,landscape:false,panelsLocked:false}],
    panels,inverters:[{id:uuid(),x:810,y:280}],strings:[{id:uuid(),name:'String 1',inverter:null,mppt:1,
      panels:[...panels.slice(0,6),...panels.slice(6).reverse()].map(p=>p.id)}]};
  const path='/api/v1/drawings/'+id;
  expect((await page.request.put(path,{data:{drawing,version:0}})).status()).toBe(200);
  await page.goto('/designs/'+id+'/layout');
  await button('Electrical Design').click();
  await label('INV-1 MPPT 1 positive').click();
  const cable=label('String 1 positive cable');
  await expect(cable).toBeVisible();
  await expect(button('MPPT 1 · String 1')).toBeVisible();
  await button('Undo').click();
  await expect(cable).toHaveCount(0);
  await label('Module 7 positive').dragTo(label('INV-1 MPPT 1 positive'));
  await expect(cable).toBeVisible();
  const jumper=label('String 1 jumper 8');
  const before=await jumper.getAttribute('points');
  await button('Align string terminals').click();
  await expect(jumper).not.toHaveAttribute('points',before!);
  if(process.env.SC_CAPTURE)await page.screenshot({path:'../aligned9.png'});
  await button('Undo').click();
  await expect(jumper).toHaveAttribute('points',before!);
  const p=await jumper.evaluate((el:SVGPolylineElement)=>{
    const pt=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM()!);
    return {x:pt.x,y:pt.y};
  });
  await page.mouse.move(p.x,p.y);
  await page.mouse.down();await page.mouse.move(p.x+8,p.y+12,{steps:4});await page.mouse.up();
  await expect(jumper).not.toHaveAttribute('points',before!);
  if(process.env.SC_CAPTURE)await page.screenshot({path:'../wiring9.png'});
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const doc=await (await page.request.get(path)).json();
  expect(doc.drawing.strings[0].jumpers).toHaveLength(1);
  await button('2D Layout').click();
  await button('Module 1').click();
  await button('3D').click();
  await expect(label('Interactive 3D site')).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Site object'})).toHaveValue(panels[0].id);
  await label('Frame tilt (°)').fill('20');
  await label('Frame tilt (°)').press('Enter');
  await expect(page.getByText(/500 W · 20°/)).toBeVisible();
  await button('Perspective').click();
  await label('Sun date').fill('2026-12-15');
  await expect(page.locator('.sun-hud')).toContainText(/27\.\d°/);
  await page.waitForFunction(()=>document.querySelector('canvas')?.width!>300);
  if(process.env.SC_CAPTURE)await page.screenshot({path:'../scene9.png'});
  await button('Shade map').click();
  const canvas=label('Interactive 3D site'),box=(await canvas.boundingBox())!;
  const captureScene=()=>canvas.evaluate(async (el:HTMLCanvasElement)=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return el.toDataURL();
  });
  const wired=await captureScene();
  await button('DC wiring').click();
  expect((await captureScene())!==wired).toBeTruthy();
  await button('DC wiring').click();
  expect((await captureScene())===wired).toBeTruthy();
  await page.mouse.move(box.x+box.width*.55,box.y+box.height*.4);
  await page.mouse.down({button:'middle'});
  await page.mouse.move(box.x+box.width*.38,box.y+box.height*.48,{steps:4});
  await page.mouse.up({button:'middle'});
  const panned=await captureScene();
  expect(panned!==wired).toBeTruthy();
  await page.mouse.move(box.x+box.width*.65,box.y+box.height*.4);
  expect((await captureScene())===panned).toBeTruthy();
  await button('Fit site').click();
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.44,box.y+box.height*.52,{steps:6});
  await page.mouse.up();
  if(process.env.SC_CAPTURE)await page.screenshot({path:'../shade9.png'});
  await button('2D Layout').click();
  await expect(page.locator('svg.plan').getByText(/Rack.*20°/)).toBeVisible();
  await button('Analysis').click();
  await button('Save drawing for analysis').click();
  await button('Run simulation').click();
  await expect(page.locator('.sun-chart')).toBeVisible();
  await label('Run name').fill('Clear case');
  await label('Include obstacles and parapets').uncheck();
  await button('Run simulation').click();
  await expect(page.getByText(/Gold · Base case/)).toBeVisible();
  if(process.env.SC_CAPTURE)await page.screenshot({path:'../analysis9.png'});
  const records=await (await page.request.get(path+'/analysis')).json();
  expect(records.length).toBe(2);
  expect(records[0].result.ac).toBeGreaterThan(records[1].result.ac);
  expect(records[1].inputs.obstacles).toBe(true);
  const run=path+'/analysis/'+uuid();
  const data={name:'Retry',version:3,inputs:records[1].inputs};
  expect((await page.request.put(run,{data:{...data,inputs:{...data.inputs,timezone:'Invalid/Zone'}}})).status()).toBe(400);
  const responses=await Promise.all([page.request.put(run,{data}),page.request.put(run,{data})]);
  expect(responses.every(r=>r.ok())).toBe(true);
  expect((await (await page.request.get(path+'/analysis')).json()).length).toBe(3);
  await page.reload();
  await expect(page.locator('.sun-chart')).toBeVisible();
  await button('Archive run').click();
  await expect(page.getByRole('combobox',{name:'Saved run'})).toHaveValue(records[0].id);
}
