import {test,expect} from './authenticated';
import {randomUUID} from 'node:crypto';
import {newEngineering} from '../../apps/api/src/drawings/topology';
import {alignBoards} from '../../apps/api/src/drawings/boardMount';
import {locateMount,siteSolids} from '../../apps/api/src/drawings/solar';

test('review affected modules, adjust an edge gap, undo the whole batch and wire the result',async({page},info)=>{
  test.setTimeout(60000);
  page.setDefaultTimeout(6500);
  await page.setViewportSize({width:1680,height:1040});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const path='/api/v1/drawings/'+randomUUID();
  const panels=[[-10,150],[440,130],[800,130],[980,130],[800,350],[1010,350]].map(([x,y])=>({id:randomUUID(),x,y,landscape:true}));
  const roof={width:1500,height:1050,buildingHeightM:8,setback:30,regions:[{
    id:randomUUID(),name:'East wall',kind:'Parapet',points:[{x:650,y:50},{x:675,y:50},{x:675,y:550},{x:650,y:550}],margin:30,tilt:0,azimuth:180,height:110
  }]};
  const drawing={name:'Villa · Layout checks',panels,roof,inverters:[],strings:[]};
  const response=await page.request.put(path,{data:{version:0,drawing}});
  expect(response.status(),await response.text()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(step:number)=>page.screenshot({path:info.outputPath('validation-fixes-'+step+'.png')});
  await expect(page.getByLabel('Interactive roof plan').getByLabel('Module 1',{exact:true})).toBeVisible();
  await btn('Validation').click();
  const review=page.getByRole('region',{name:'Layout and connectivity checks'});
  const preview=page.getByRole('dialog',{name:'Preview corrections'});
  await expect(review.getByRole('checkbox')).toHaveCount(3);
  await shot(1);
  await review.getByText('Locate',{exact:true}).first().click();
  await expect(btn('2D Layout')).toHaveAttribute('aria-pressed','true');
  await btn('Validation').click();
  await btn('Adjust gap').click();
  await preview.getByLabel('Minimum wall gap (cm)').fill('50');
  await btn('Update preview').click();
  await expect(preview).toContainText('10.00 cm → 50.00 cm');
  await expect(preview).toContainText('40.00 cm');
  await shot(5);
  await preview.getByText('Cancel',{exact:true}).click();
  await btn('Select all fixes').click();
  await shot(2);
  await btn('Fix all selected (3)').click();
  await expect(preview.getByRole('img')).toBeVisible();
  await shot(3);
  await btn('Apply 3 panel moves').click();
  await expect(review.getByRole('checkbox')).toHaveCount(0);
  await shot(4);
  await btn('Undo').click();
  await expect(review.getByRole('checkbox')).toHaveCount(3);
  await btn('Redo').click();
  await expect(review.getByRole('checkbox')).toHaveCount(0);
  await btn('Propose strings').click();
  const planner=page.getByRole('dialog',{name:'Plan wiring'});
  await expect(planner.getByLabel('Only selected panels')).toBeChecked();
  await planner.getByText('Cancel',{exact:true}).click();
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
  await btn('Save drawing').click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(page.getByLabel('Interactive roof plan').getByLabel('Module 1',{exact:true})).toBeVisible();
  await btn('Validation').click();
  await expect(review.getByRole('checkbox')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a conflicting inverter and board open on the correct mounting face',async({page})=>{
  page.setDefaultTimeout(7000);
  const path='/api/v1/drawings/'+randomUUID();
  const roof={width:1500,height:1000,buildingHeightM:5,setback:20};
  const mount={wallId:'deck',edge:2,along:400,top:180,width:60,depth:20,height:100,gap:60,flush:false};
  const engineering=alignBoards(roof,{...newEngineering(),boards:[{
    id:randomUUID(),name:'Solar DB',role:'Solar DB',ways:1,source:'',position:{x:0,y:0},mount,inlets:[]
  }]});
  const wallMount={wallId:'deck',edge:2,alongM:4,heightM:.8};
  const {x,y}=locateMount(siteSolids(roof),wallMount)!;
  const drawing={name:'Villa wall conflict',panels:[],strings:[],inverters:[{name:'Inverter 1',id:randomUUID(),wallMount,x,y}],engineering,roof};
  const res=await page.request.put(path,{data:{version:0,drawing}});
  expect(res.status(),await res.text()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(page.getByLabel('Interactive roof plan')).toBeVisible();
  await btn('Validation').click();
  await expect(page.getByText(/overlaps .* on the same wall/)).toBeVisible();
  await btn('Face wall').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await btn('Validation').click();
  await btn('Reposition').click();
  const dialog=page.getByRole('dialog',{name:'Mount equipment'});
  await expect(dialog).toContainText('Wall face 3');
  await dialog.getByLabel('Right (cm)').fill('300');
  await dialog.getByLabel('Right (cm)').press('Enter');
  await btn('Mount 2 selected').click();
  await btn('Validation').click();
  await expect(page.getByText(/overlaps .* on the same wall/)).toHaveCount(0);
});

test('lead crossing opens the affected circuit and compares obstacle hits before a route change',async({page})=>{
  page.setDefaultTimeout(7000);
  const path='/api/v1/drawings/'+randomUUID();
  const inverter={id:randomUUID(),name:'Inverter 1',x:1260,y:440};
  const module={id:randomUUID(),landscape:false,x:100,y:250};
  const drawing={name:'Villa cable check',panels:[module],inverters:[inverter],
    strings:[{id:randomUUID(),name:'String 1',panels:[module.id],inverter:inverter.id,mppt:1,port:1,
      positive:[{x:250,y:650},{x:1000,y:650}]}],
    roof:{width:1500,height:1000,setback:0,regions:[{id:randomUUID(),name:'Tank',kind:'Obstacle',
      points:[{x:600,y:600},{x:800,y:600},{x:800,y:700},{x:600,y:700}],margin:0,height:250,tilt:0,azimuth:180}]}};
  const res=await page.request.put(path,{data:{version:0,drawing}});
  expect(res.status(),await res.text()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(page.getByLabel('Interactive roof plan')).toBeVisible();
  await btn('Validation').click();
  await expect(page.getByText(/crosses Tank/)).toBeVisible();
  await btn('Compare routes').click();
  const dialog=page.getByRole('dialog',{name:'Plan wiring'});
  await expect(dialog.getByText('Keep routes').locator('..').locator('..')).toContainText('Tank');
  await dialog.getByLabel('Replace manual lead bends').check();
  await dialog.getByRole('button',{name:/^Preview /}).click();
  await dialog.getByLabel(/I reviewed/).check();
  await btn('Apply to 1 circuit').click();
  await btn('Validation').click();
  await expect(page.getByText(/crosses Tank/)).toHaveCount(0);
});
