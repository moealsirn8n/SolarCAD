import {locateMount,siteSolids} from '../../apps/api/src/drawings/solar';
import {test,expect} from './authenticated';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {replacePrimary} from '../../apps/web/src/editor/electrical/replacement';
const file=process.env.SOLARCAD_SETAPP_PDF;
if(file)test('SolarEdge SetApp PDF imports three DC bus profiles',async({page},info)=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:1900,height:1050});
 await page.goto('/catalog');
 await page.locator('.equipment-fields .eq-identity select').first().selectOption('inverter');
 await page.getByLabel('Datasheet file').setInputFiles(file);
 await page.getByRole('button',{name:'Review datasheet'}).click();
 const dialog=page.getByRole('dialog',{name:'Review datasheet'});
 await expect(dialog.getByRole('table')).toBeVisible({timeout:45000});
 await page.screenshot({path:info.outputPath('setapp.png')});
 await expect(dialog.getByText('MPPT trackers',{exact:false})).toHaveCount(0);
 await dialog.getByLabel('I checked the selected ratings').check({timeout:5000});
 await dialog.getByRole('button',{name:'Add 3 to private library'}).click();
 await expect(dialog.getByRole('status')).toContainText('3 added',{timeout:25000});
 const catalog=(await (await page.request.get('/api/v1/catalog')).json()).models;
 for(const [model,acKw,maxKw,dcTotalA] of [['SE25K',25,43.75,36.25],['SE30K',29.99,52.5,43.5],['SE33.3K',33.3,58.275,48.25]]){
   const inv=catalog.find((m:any)=>!m.global&&m.data.model===model);
   expect(inv.data).toMatchObject({manufacturer:'SolarEdge',model,acKw,maxKw,maxV:1000,efficiency:98.3,dcMinV:680,dcOperatingMaxV:1000,dcTotalA,dcInputs:4,pvDesign:'Optimizer',mpptInputs:[4],widthMm:317,heightMm:550,depthMm:273,weightKg:32});
   for(const k of ['maxImp','maxIsc','minMppt','maxMppt'])expect(inv.data[k]).toBeUndefined();
   if(!process.env.SOLARCAD_VILLA_COPY)continue;
   const d=JSON.parse(readFileSync(process.env.SOLARCAD_VILLA_COPY,'utf8')).drawing;
   expect(d.panels).toHaveLength(54);
   expect(()=>replacePrimary(d,undefined,inv)).toThrow(/Reassign/);
   d.engineering.trackers=[];
   const drawing=replacePrimary(d,undefined,inv);
   // The designer re-anchors the cabinet centre to the same wall offsets when depth changes.
   drawing.inverters=drawing.inverters.map(v=>{
     if(!v.wallMount)return v;
     const at=locateMount(siteSolids(drawing.roof),v.wallMount,drawing.equipment)!;
     return {...v,x:at.x,y:at.y};
   });
   const path='/api/v1/drawings/'+randomUUID();
   const res=await page.request.put(path,{data:{version:0,drawing}});
   expect(res.status(),(await res.text()).slice(0,200)).toBe(200);
   const saved=(await (await page.request.get(path)).json()).drawing;
   expect(saved.panels).toEqual(d.panels);
   expect(saved.strings.filter((s:any)=>s.inverter)).toEqual(d.strings.filter((s:any)=>s.inverter));
   await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
   await page.getByRole('button',{name:'Validation',exact:true}).click({timeout:8000});
   await expect(page.getByText('Optimizer inverter · 4 DC inputs')).toBeVisible();
   await page.screenshot({path:info.outputPath(model+'.png')});
 }
});

test('manual optimizer form reopens without invented MPPT ratings',async({page})=>{
  await page.goto('/catalog');
  const form=page.locator('.equipment-fields').first();
  const field=(key:string)=>form.locator('[name="'+key+'"]');
  await form.locator('.eq-identity select').selectOption('inverter');
  await field('pvDesign').selectOption('Optimizer');
  await expect(field('trackers')).toHaveCount(0);
  for(const [key,value] of Object.entries({manufacturer:'SolarEdge',model:'SE33.3K',source:'DS-000053-EU',maxKw:'58.275',
    acKw:'33.3',maxV:'1000',dcMinV:'680',dcOperatingMaxV:'1000',dcInputs:'4',dcTotalA:'48.25'}))
    await field(key).fill(value);
  await page.getByRole('button',{name:'Publish model',exact:true}).click();
  await page.waitForURL(/catalog\/[a-f0-9-]+$/,{timeout:6000});
  await expect(field('dcTotalA')).toHaveValue('48.25');
  await expect(field('maxImp')).toHaveCount(0);
  await field('pvDesign').selectOption('String');
  await expect(field('maxImp')).toBeVisible();
  await expect(field('dcInputs')).toHaveCount(0);
});
