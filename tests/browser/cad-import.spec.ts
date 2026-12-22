import {test,expect} from './authenticated';
import type {Page} from '@playwright/test';

const rectangle=(layer:string,x:number,y:number,w:number,h:number)=>[
  0,'LWPOLYLINE',8,layer,90,4,70,1,10,x,20,y,10,x+w,20,y,10,x+w,20,y+h,10,x,20,y+h
];
const dxf=Buffer.from([0,'SECTION',2,'HEADER',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES',
  ...rectangle('Roof',0,0,12000,8000),...rectangle('Internal Wall',500,500,150,3000),
  ...rectangle('AC',4000,5000,1000,800),...rectangle('Upper Roof',6000,3000,3000,3000),
  0,'ENDSEC',0,'EOF',''].join('\n'));

async function open(page:Page){
  await page.setViewportSize({width:1600,height:1050});
  await page.goto('/designer?blank');
  await page.getByRole('button',{name:'Roof dimensions',exact:true}).click();
  await page.getByRole('button',{name:'Import roof plan',exact:true}).click();
  return page.locator('dialog.roof-import');
}

test('DXF review imports levels and equipment, with editable source layers after save',async({page})=>{
  const modal=await open(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await modal.getByLabel('Roof plan file').setInputFiles({name:'sample.dxf',mimeType:'application/dxf',buffer:dxf});
  await expect(modal.getByLabel('Drawing units')).toHaveValue('4',{timeout:15000});
  await expect(modal.getByText('12.000 m × 8.000 m')).toBeVisible();
  await expect(button('Confirm CAD import')).toBeDisabled();
  await modal.getByLabel('Source layer').selectOption('AC');
  await expect(modal.getByLabel('Import as')).toHaveValue('AC unit');
  await button('Lock layer').click();
  await expect(modal.getByLabel('Vertex')).toHaveCount(0);
  await modal.getByRole('checkbox',{name:/checked the scale/}).check();
  await button('Confirm CAD import').click();
  const layer=page.getByLabel('CAD layer AC',{exact:true});
  await expect(layer).toBeAttached();
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await button('Save drawing').click();
  const response=await saved;
  expect(response.status()).toBe(200);
  const data=await (await page.request.get(response.url())).json();
  expect(data.drawing.roofPlan.layers).toHaveLength(4);
  expect(data.drawing.roofPlan.layers[2].locked).toBe(true);
  expect(data.drawing.roof.regions.map((r:{kind:string})=>r.kind)).toEqual(['Parapet','Obstacle','Roof face']);
  await page.waitForURL('**/designs/*/layout');await page.reload();
  await expect(layer).toBeAttached();
  await button('Roof dimensions').click();
  await button('Edit CAD layers').click();
  await modal.getByLabel('Source layer').selectOption('AC');
  await button('Unlock layer').click();
  await modal.getByLabel('X (cm)',{exact:true}).fill('405');
  await button('Hide layer').click();
  await modal.getByRole('checkbox',{name:/checked the scale/}).check();
  await button('Save layer edits').click();
  await expect(layer).toHaveCount(0);
});

test('locked background follows turns, with live preview, cancel, undo and reload',async({page})=>{
  const modal=await open(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1000;c.height=800;
    const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,1000,800);
    ctx.strokeRect(100,100,500,400);return c.toDataURL().split(',')[1];
  });
  await modal.getByLabel('Roof plan file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  const plan=modal.locator('canvas');
  await expect(plan).toBeVisible();
  const b=(await plan.boundingBox())!;
  const pick=(x:number,y:number)=>page.mouse.click(b.x+b.width*x,b.y+b.height*y);
  await pick(.1,.125);await pick(.6,.125);
  await modal.getByLabel('Reference length (m)').fill('10');await button('Set scale').click();
  await pick(.1,.125);await pick(.1,.625);
  await modal.getByLabel('Check length (m)').fill('8');await button('Replace background only').click();
  await pick(.1,.125);
  await modal.getByLabel('I checked the alignment.').check();
  await button('Replace background').click();
  await expect(page.getByLabel('Calibrated roof plan')).toBeVisible();
  await button('Lock plan').click();
  await expect(button('Remove plan, keep roof')).toBeDisabled();
  await expect(button('Replace roof plan')).toBeDisabled();
  const image=page.getByLabel('Calibrated roof plan');
  const corners=()=>image.evaluate(el=>{
    const node=el as SVGImageElement;
    // Escape can resize the workspace. Compare in drawing coordinates.
    const matrix=node.ownerSVGElement!.getScreenCTM()!.inverse().multiply(node.getScreenCTM()!);
    const p=new DOMPoint(node.x.baseVal.value,node.y.baseVal.value).matrixTransform(matrix);
    return [p.x,p.y,matrix.a,matrix.b];
  });
  await button('Fit drawing').click();
  await button('Move / turn building').click();
  const drag=async()=>{
    const handle=button('Turn Main building').locator('circle');
    const box=(await handle.boundingBox())!;
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+45,y-12,{steps:5});
  };
  const before=(await corners()).map(value=>expect.closeTo(value,6));
  await drag();
  await expect.poll(corners).not.toEqual(before);
  await page.keyboard.press('Escape');await page.mouse.up();
  await expect.poll(corners).toEqual(before);
  if(!await button('Turn Main building').count())await button('Move / turn building').click();
  await drag();
  const preview=await corners();
  await page.mouse.up();
  await expect(image).toHaveAttribute('transform',/rotate/);
  (await corners()).forEach((value,i)=>expect(value).toBeCloseTo(preview[i],3));
  await page.keyboard.press('Control+z');await expect.poll(corners).toEqual(before);
  await page.keyboard.press('Control+y');await expect(image).toHaveAttribute('transform',/rotate/);
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await button('Save drawing').click();
  const response=await saved;
  expect(response.status()).toBe(200);
  const {drawing}=await (await page.request.get(response.url())).json();
  expect(drawing.roofPlan.locked).toBe(true);
  expect(drawing.roofPlan.imageRotationDeg).toBeGreaterThan(0);
  expect(drawing.roofPlan.imageOffset).toEqual(drawing.roof.boundary[0]);
  const transform=await image.getAttribute('transform');
  await page.waitForURL('**/designs/*/layout');await page.reload();
  await expect(image).toHaveAttribute('transform',transform!);
});

test('read a local DWG fixture with the production WebAssembly converter',async({page})=>{
  test.skip(!process.env.SOLARCAD_DWG_TEST_FILE,'Provide a DWG file containing model space geometry');
  const modal=await open(page);
  await modal.getByLabel('Roof plan file').setInputFiles(process.env.SOLARCAD_DWG_TEST_FILE!);
  await expect(modal.getByLabel('Editable CAD preview').or(modal.getByLabel('CAD drawing overview'))).toBeVisible({timeout:50000});
  if(await modal.getByLabel('CAD drawing overview').isVisible())await modal.getByRole('button',{name:'Review selection'}).click();
  await expect(modal.getByLabel('Editable CAD preview')).toBeVisible({timeout:20000});
});

test('deskew a scanned drawing, review the suggested angle and restore the original',async({page})=>{
  const modal=await open(page);
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=900;c.height=700;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,900,700);
    ctx.translate(450,350);ctx.rotate(12*Math.PI/180);ctx.lineWidth=2;
    ctx.strokeRect(-300,-200,600,400);ctx.strokeRect(-285,-185,570,370);
    ctx.strokeRect(-240,-150,120,140);ctx.strokeRect(100,20,60,60);
    return c.toDataURL().split(',')[1];
  });
  await modal.getByLabel('Roof plan file').setInputFiles({name:'scan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  const angle=modal.getByLabel('Rotation (°)');
  await expect(angle).toBeVisible();
  expect(Math.abs(Number(await angle.inputValue())+12)).toBeLessThan(.5);
  await modal.getByRole('button',{name:'Original',exact:true}).click();
  if(!await angle.isVisible())await modal.getByText('Page rotation · 0°').click();
  await expect(angle).toHaveValue('0');
  await modal.getByRole('button',{name:'Automatic',exact:true}).click();
  expect(Math.abs(Number(await angle.inputValue())+12)).toBeLessThan(.5);
});
