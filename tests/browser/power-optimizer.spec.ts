import {expect,test} from './authenticated';
import {randomUUID} from 'node:crypto';
test.use({ribbon:'full'});
test('plan groups across views and preserve circuit order',async({page})=>{
 const panels=Array.from({length:30},(_,i)=>({id:randomUUID(),x:60+(i%6)*220,y:60+Math.floor(i/6)*120,landscape:true}));
 const strings=[panels.slice(0,17),panels.slice(17)].map((items,i)=>({id:randomUUID(),name:'String '+(i+1),panels:items.map(p=>p.id),mppt:1,inverter:null}));
 const d={name:'Optimizer test',roof:{width:1500,height:900,setback:25},panels,strings,inverters:[]};
 const path='/api/v1/drawings/'+randomUUID();
 const res=await page.request.put(path,{data:{drawing:d,version:0}});expect(res.status(),(await res.text()).slice(0,250)).toBe(200);
 await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
 const btn=(name:string)=>page.getByRole('button',{name,exact:true});

 page.setDefaultTimeout(6000);
 await page.getByText('Electrical',{exact:true}).first().click();
 await btn('Optimizers').first().click();
 await page.getByPlaceholder('Manufacturer and model').fill('SolarEdge S1200');
 await page.getByLabel('Standby output (V)').fill('1');
 await page.getByLabel('Panels per optimizer').selectOption('2');
 await expect(btn('Apply optimizer plan')).toBeDisabled();
 await page.getByLabel('Panels per optimizer').selectOption('1');
 await btn('Apply optimizer plan').click();
 await expect(page.locator('[aria-label="Optimizer wiring"] rect')).toHaveCount(30);
 await btn('3D').click();await btn('Top').click();
 await btn('Optimizers').first().click();
 await page.getByLabel('String to optimize').selectOption(d.strings[0].id);
 await btn('Manual').click();
 for(let i=0;i<8;i++)await btn('Pair next two').click();
 await btn('Use next panel').click();
 await expect(page.getByText('9 V nominal standby only',{exact:true})).toBeVisible();
 await btn('Replace plan').click();
 await btn('Undo').click();await btn('Redo').click();
 await btn("Save drawing").click();await expect(page.getByText("Saved · v2")).toBeVisible();
 const saved=(await (await page.request.get(path)).json()).drawing;
 expect(saved.strings[0].optimizers.standbyV).toBe(1);
 expect(saved.strings[0].optimizers.groups).toHaveLength(9);
 expect(saved.strings.map(({optimizers,...s})=>s)).toEqual(d.strings);
 await page.reload();await btn('2D Layout').click();
 await expect(page.locator('[aria-label="Optimizer wiring"] rect')).toHaveCount(22);
});
test('examples',async({page})=>{
 page.setDefaultTimeout(7000);
 await page.goto('/catalog');
 const form=page.locator('.equipment-fields').first();
 for(const kind of ['module','inverter','hybrid','Battery','Optimizer']){
 await form.locator('.eq-identity select').selectOption(kind);
 const hint=form.getByText('Hint · Show filled example');await hint.click();
 await expect(form.locator('details[open]').first()).toBeVisible();
 await hint.click();
 }
 await expect(form.locator('[name="standbyV"]')).toBeVisible();
});
