import type {Page} from '@playwright/test';
import {expect,test} from './authenticated';

async function studio(page:Page){
  await page.setViewportSize({width:1650,height:1000});
  await page.goto('/designer?blank');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const panel=page.getByRole('region',{name:'Precision tools'});
  const tool=(name:string)=>panel.getByRole('button',{name,exact:true});
  const plan=page.getByLabel('Interactive roof plan',{exact:true});
  const move=async(x:number,y:number)=>{
    const p=await plan.evaluate((s,p)=>{
      const v=new DOMPoint(p.x,p.y).matrixTransform((s as SVGSVGElement).getScreenCTM()!);
      return {x:v.x,y:v.y};
    },{x,y});
    await page.mouse.move(p.x,p.y,{steps:4});
  };
  const pick=async(x:number,y:number)=>{await move(x,y);await page.mouse.down();await page.mouse.up();};
  const save=async()=>{
    const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
    await button('Save drawing').click();
    const r=await saved;
    expect(r.status(),await r.text()).toBe(200);
    return (await (await page.request.get(r.url())).json()).drawing;
  };
  return {button,panel,tool,plan,move,pick,save};
}

test('draw and trim lines, edit dimensions, save, reload and invoke a custom shortcut',async({page})=>{
  const {button,panel,tool,plan,move,pick,save}=await studio(page);
  await button('Precision').click();
  await expect(tool('Geometry')).toBeVisible();
  for(const tab of await panel.locator('.pc-tabs button').all()){
    expect(await tab.evaluate(b=>b.scrollWidth<=b.clientWidth+1&&b.clientHeight<42)).toBe(true);
  }
  const lines=plan.getByLabel('CAD path');
  await tool('Line').click();
  await pick(100,100);await pick(450,100);await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(1);
  await tool('Line').click();
  await pick(250,40);await pick(250,300);await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(2);
  const path=lines.first().locator('polyline').first();
  const start=await path.getAttribute('points');
  await tool('Trim').click();
  await pick(250,180);await pick(120,100);
  await expect(path).not.toHaveAttribute('points',start!);
  await page.keyboard.press('Control+z');
  await expect(path).toHaveAttribute('points',start!);
  await tool('Dimensions').click();
  await tool('Distance').click();
  await move(101,101);
  await expect(plan.getByLabel('Endpoint snap')).toBeVisible();
  await pick(101,101);await pick(100,300);
  await button('Save dimension').click();
  await panel.getByLabel('Length (mm)').fill('1550');
  await tool('Set length').click();
  await expect(panel.locator('.pc-result')).toContainText('1.55 m');
  await tool('Shortcuts').click();
  await tool('Shortcut for Line').click();await page.keyboard.press('q');
  await expect(tool('Shortcut for Line')).toHaveText('Q');
  const saved=await save();
  expect(saved.linework).toHaveLength(2);
  expect(saved.dimensions[0].anchors[0].target).toEqual(saved.linework[0].id);
  await page.reload();
  await expect(lines).toHaveCount(2);
  await page.keyboard.press('q');
  await expect(panel).toContainText('Pick the first point');
  await page.keyboard.press('Escape');
  await expect(panel).not.toContainText('Pick the first point');
});

test('Ctrl drags walls and structures in a straight line and Ctrl+Shift copies',async({page})=>{
  const {button,move,plan,save}=await studio(page);
  async function command(name:string){
    await button('Commands · Ctrl+K').click();
    await page.getByLabel('Find command').fill(name);
    await page.keyboard.press('Enter');
  }
  async function drag(x:number,y:number,dx:number,dy:number){
    await move(x,y);await page.mouse.down();await move(x+dx,y+dy);await page.mouse.up();
  }
  await command('Draw structure');
  await drag(100,100,160,250);
  const frames=plan.locator('g[data-object][aria-label^="Structure"] > rect:first-child');
  await expect(frames).toHaveCount(1);
  const initial=await frames.getAttribute('y');
  await page.keyboard.down('Control');
  await drag(150,160,200,62);
  await expect(frames).toHaveCount(1);
  await expect(frames).toHaveAttribute('y',initial!);
  await expect(frames).toHaveAttribute('x','300');
  await page.keyboard.down('Shift');
  await drag(350,160,240,0);
  await page.keyboard.up('Shift');await page.keyboard.up('Control');
  await expect(frames).toHaveCount(2);
  await command('Wall');
  await drag(200,500,410,0);
  await button('Select').first().click();
  const initialWall=(await save()).roof.regions.find((r:{kind:string})=>r.kind==='Parapet');
  await page.keyboard.down('Control');
  await drag(410,500,48,150);
  await page.keyboard.up('Control');
  const after=(await save()).roof.regions.find((r:{kind:string})=>r.kind==='Parapet');
  expect(after.points[0].x).toBe(initialWall.points[0].x);
  expect(after.points[0].y-initialWall.points[0].y).toBeCloseTo(150,0);
});

test('base-point copy, reusable block, distribution, fixed gap, linked drag and undo',async({page})=>{
  const {button,panel,tool,plan,move,pick,save}=await studio(page);
  await button('Commands · Ctrl+K').click();
  const search=page.getByLabel('Find command');
  await search.fill('Draw structure');
  await page.keyboard.press('Enter');
  await move(100,100);await page.mouse.down();await move(260,350);await page.mouse.up();
  const frames=plan.locator('g[data-object][aria-label^="Structure"] > rect:first-child');
  await expect(frames).toHaveCount(1);
  const x=async(i:number)=>Number(await frames.nth(i).getAttribute('x'));
  await button('Precision').click();
  await tool('Copy from base').click();
  await pick(100,100);await pick(350,100);
  await expect(frames).toHaveCount(2);
  await panel.getByLabel('Block name').fill('Roof table');
  await tool('Create block').click();await pick(350,100);
  await tool('Insert').click();await pick(760,100);
  await expect(frames).toHaveCount(3);
  await page.keyboard.down('Control');
  await pick(150,160);await pick(400,160);
  await page.keyboard.up('Control');
  await button('Distribute X').click();
  expect(await x(1)).toBeCloseTo(((await x(0))+(await x(2)))/2,2);
  await page.keyboard.down('Control');await pick(825,160);await page.keyboard.up('Control');
  await button('Lock gap').click();
  await expect(button('Unlock gap')).toBeVisible();
  await pick(600,560);
  const a=await x(0),b=await x(1),c=await x(2);
  await move(160,160);await page.mouse.down();await move(200,200);
  await expect(plan.getByLabel('Temporary movement dimensions')).toBeVisible();
  await page.mouse.up();
  expect(await x(0)).toBeGreaterThan(a);
  expect(await x(1)-await x(0)).toBeCloseTo(b-a,3);
  expect(await x(2)).toBe(c);
  await page.keyboard.press('Control+z');
  await expect(frames.first()).toHaveAttribute('x',String(a));
  expect(await x(1)).toBe(b);
  const d=await save();
  expect(new Set(d.structures.map((s:{id:string})=>s.id)).size).toBe(3);
  expect(d.dimensions[0].lockedCm).toBeGreaterThan(0);
  await page.reload();
  await expect(frames).toHaveCount(3);
  await button('Precision').click();await tool('Blocks').click();
  await expect(panel).toContainText('Roof table');
  await tool('Rename').click();
  await panel.getByLabel('Rename block').fill('Renamed table');
  await tool('Save').click();
  await expect(panel).toContainText('Renamed table');
  await tool('Remove').click();await tool('Confirm removal').click();
  await expect(panel).not.toContainText('Renamed table');
  await expect(frames).toHaveCount(3);
});

test('double-click a permanent measurement and lock the distance between two paths',async({page})=>{
  const {button,panel,tool,plan,pick,move,save}=await studio(page);
  await page.setViewportSize({width:1370,height:850});
  await button('Precision').click();
  for(const x of [150,550]){
    await tool('Line').click();await pick(x,200);await pick(x,500);
    await page.keyboard.press('Enter');
  }
  await tool('Dimensions').click();
  await tool('Distance').click();
  await move(151,350);
  await expect(plan.getByLabel('Midpoint snap')).toBeVisible();
  await pick(151,350);await pick(550,350);await page.keyboard.press('Enter');
  await expect(panel.locator('.pc-result')).toHaveText('4.00 m');
  await tool('Close precision tools').click();
  await plan.getByLabel('Dimension 4.00 m').dblclick();
  await panel.getByLabel('Length (mm)').fill('4500');
  await tool('Set length').click();
  await expect(panel.locator('.pc-result')).toHaveText('4.50 m');
  await tool('Lock distance').click();
  await expect(tool('Unlock distance')).toBeVisible();
  await move(150,255);await page.mouse.down();await move(200,255);await page.mouse.up();
  const d=await save();
  expect(d.linework.map((l:{points:{x:number}[]})=>l.points[0].x)).toEqual([200,650]);
  expect(d.dimensions[0]).toMatchObject({lockedCm:450});
  await tool('Unlock distance').click();await tool('Remove dimension').click();
  await expect(plan.getByLabel('Dimension 4.50 m')).toHaveCount(0);
});

test.describe('Full Home ribbon',()=>{
  test.use({ribbon:'full'});
  test('extend a line, offset an outline, fillet its corner and keep the geometry on reload',async({page})=>{
    const {button,panel,tool,move,pick,save,plan}=await studio(page);
    await button('Precision').click();
    await tool('Line').click();
    await pick(200,100);await pick(200,400);await page.keyboard.press('Enter');
    await tool('Line').click();
    await pick(300,300);await pick(550,300);await page.keyboard.press('Enter');
    await tool('Extend').click();
    await pick(200,210);await move(350,300);
    // A horizontal SVG polyline has a zero-height bounding box. Verify its exact endpoints.
    await expect(plan.getByLabel('Proposed path')).toHaveAttribute('points','200,300 550,300');
    await pick(350,300);
    await tool('Line').click();
    await pick(350,400);await pick(650,400);await pick(650,600);await pick(350,600);
    await tool('Close outline').click();
    await panel.getByLabel('Offset / radius (mm)').fill('300');
    await tool('Offset').click();await pick(450,400);
    await expect(plan.getByLabel('CAD outline')).toHaveCount(2);
    await tool('Fillet').click();await pick(635,400);
    const d=await save();
    expect(d.linework[1].points[0]).toEqual({x:200,y:300});
    expect(d.linework[2].points.length).toBeGreaterThan(4);
    expect(d.linework[3].points[0]).toEqual({x:320,y:370});
    await page.reload();
    await expect(plan.getByLabel('CAD outline')).toHaveCount(2);
    await expect(plan.getByLabel('CAD path')).toHaveCount(2);
  });
});
