import {test,expect,type Page} from './authenticated';
import {randomUUID} from 'node:crypto';

async function rooftop(page:Page){
  await page.setViewportSize({width:1520,height:920});
  const path='/api/v1/drawings/'+randomUUID();
  const structures=[80,570].map((x,i)=>({id:randomUUID(),kind:'Carport',name:'Rack '+(i+1),x,y:100+30*i,w:410,h:320,
    tilt:15,azimuth:180,clearanceCm:80,columns:2,edge:0,gapX:10,gapY:10,landscape:true,panelsLocked:true}));
  const panels=structures.flatMap(s=>Array.from({length:6},(_,i)=>({id:randomUUID(),x:s.x+i%2*210,y:s.y+Math.floor(i/2)*110,
    landscape:true,structureId:s.id,inclination:{reverse:i===2,tilt:15}})));
  const strings=[{id:randomUUID(),name:'East',panels:panels.slice(0,6).map(p=>p.id),inverter:null,mppt:1}];
  const drawing={name:'Whole structure',roof:{width:1200,height:950,setback:25},panels,structures,strings,inverters:[]};
  expect((await page.request.put(path,{data:{version:0,drawing}})).status()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  async function save(){
    await button('Save drawing').click();
    await expect(page.getByText('Saved · v2')).toBeVisible();
    return (await (await page.request.get(path)).json()).drawing;
  }
  return {drawing,button,field,save};
}

test('shared tilt, exact column lengths, reverse, split and restore a wired table',async({page})=>{
  const {drawing,button,field,save}=await rooftop(page);
  await button('Rack 1').click();
  await button('3D').click();
  await expect(field('Interactive 3D site')).toBeVisible();
  await field('Select structure').selectOption({label:'Rack 2'});
  await expect(page.locator('.assembly-caption')).toContainText('Rack 2');
  await field('Select structure').selectOption({label:'Rack 1'});
  await button('One structure').click();
  const angle=field('Full structure tilt (°)');
  await expect(angle).toHaveValue('15');
  await angle.fill('12');await angle.press('Enter');
  await button('Back').click();
  await expect(button('Back')).toHaveAttribute('aria-pressed','true');
  await field('Short column (cm)').fill('55');
  await field('Long column (cm)').fill('110');
  await button('Apply column heights').click();
  await expect(page.getByText('9 columns · 55–110 cm')).toBeVisible();
  await field('Mounting view').selectOption('Transparent');
  await button('Separate rows').click();
  await expect(angle).toHaveCount(0);
  await button('Undo').click();
  await expect(field('Short column (cm)')).toHaveValue('55');
  const saved=await save();
  const frame=saved.structures.find((s:any)=>s.id===drawing.structures[0].id);
  expect(frame.plane).toBe('back');
  expect(frame.tilt).toBeCloseTo(Math.asin(55/278)*180/Math.PI,4);
  expect(saved.strings).toEqual(drawing.strings);
  expect(saved.panels.slice(6)).toEqual(drawing.panels.slice(6));
  await page.reload();
  await page.getByRole('combobox',{name:'Site object'}).selectOption(frame.id);
  await expect(field('Long column (cm)')).toHaveValue('110');
});

test('double-click structure gap, align on a row and pin dimensions, then merge frames',async({page})=>{
  const {drawing,button,field,save}=await rooftop(page);
  await button('Rack 1').click();
  const gap=button('Rack 1 · Right gap to Rack 2');
  await expect(gap.locator('text')).toHaveText('800 mm');
  await gap.dblclick();
  const dialog=page.getByRole('dialog',{name:'Edit structure spacing'});
  await dialog.getByRole('spinbutton').fill('500');
  await dialog.getByRole('button',{name:'Apply'}).click();
  await expect(gap.locator('text')).toHaveText('500 mm');
  await field('Keep dimensions visible').check();
  await field('Top gap to Roof edge (mm)').fill('100');
  await field('Top gap to Roof edge (mm)').press('Enter');
  await expect(page.locator('.frame-spacing [role=alert]')).toContainText('setback');
  await button('Rack 2').click({modifiers:['Control']});
  await expect(page.locator('.studio-fact').filter({hasText:'Selected'})).toContainText('12 modules');
  await field('Uniform gap (mm)').fill('400');
  await button('Align row').click();
  await expect(gap.locator('text')).toHaveText('400 mm');
  await button('Align column').click();
  await expect(button('Rack 1 · Bottom gap to Rack 2').locator('text')).toHaveText('400 mm');
  await button('Undo').click();
  await expect(gap.locator('text')).toHaveText('400 mm');
  await button('One structure').click();
  await expect(field('Full structure tilt (°)')).toHaveValue('15');
  await expect(button('Rack 2')).toHaveCount(0);
  await button('Undo').click();
  const saved=await save();
  expect(saved.structures).toHaveLength(2);
  expect(saved.structures[0]).toMatchObject({x:110,y:100,showGaps:true});
  expect(saved.structures[1]).toMatchObject({x:560,y:100});
  expect(saved.panels[6]).toMatchObject({x:560,y:100});
  expect(saved.strings[0].panels).toEqual(drawing.strings[0].panels);
  await page.reload();
  await expect(gap.locator('text')).toHaveText('400 mm');
});
