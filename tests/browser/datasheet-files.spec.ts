import {join} from 'node:path';
import {test,expect} from './authenticated';

// Set this directory to run the original manufacturer PDFs without redistributing them.
const dir=process.env.SOLARCAD_DATASHEETS;
if(dir)for(const [name,file,count] of [
  ['Solplanet','Datasheet-ASW-ASW-8-20K-LT-G2-Pro-Series-0322_Global-EN_web.pdf',6],
  ['Risen','RSM110-8-570-595BHDG (3) (4).pdf',6],
  ['Jinko','JKM625-650N-66HL4M-BDV-Z4C3-EN.pdf',6],
  ['LONGi','Hi_MO_6_LR_5_72_HTD_550_580_M.pdf',7]
] as const)test('compare and import the '+name+' PDF',async({page},info)=>{
  test.setTimeout(120000);
  await page.setViewportSize({width:1740,height:980});
  await page.goto('/catalog');
  if(name==='Solplanet')await page.getByRole('combobox',{name:'Category',exact:true}).selectOption('inverter');
  await page.getByLabel('Datasheet file').setInputFiles(join(dir,file));
  await page.getByRole('button',{name:'Review datasheet'}).click();
  const dialog=page.getByRole('dialog',{name:'Review datasheet'});
  await expect(dialog.getByRole('table')).toBeVisible({timeout:80000});
  const field=(k:string)=>dialog.getByLabel(k,{exact:true});
  await expect(dialog.getByRole('checkbox',{name:/^Include /})).toHaveCount(count);
  await expect(dialog.locator('.eq-page canvas')).toBeVisible();
  await page.screenshot({path:info.outputPath(name+'.png')});
  const confirm=field('I checked the selected ratings');
  await expect(confirm).toBeEnabled();
  if(name==='Solplanet'){
    for(const [i,kw] of [8,10,12,15,17,20].entries()){
      const model='ASW'+kw+'K-LT-G2 Pro ';
      await expect(field(model+'AC rating (kW)')).toHaveValue(String(kw));
      await expect(field(model+'PV max (kWp)')).toHaveValue(String(kw*1.5));
      await expect(field(model+'MPPT Imp (A)')).toHaveValue(i<2?'20 / 16':i<4?'32 / 20':'32 / 32');
      await expect(field(model+'MPPT Isc (A)')).toHaveValue(i<2?'30 / 25':i<4?'48 / 30':'48 / 48');
      await expect(field(model+'String inputs per MPPT')).toHaveValue(i<2?'1 / 1':i<4?'2 / 1':'2 / 2');
    }
  }
  await confirm.check();
  await dialog.getByRole('button',{name:'Add '+count+' to private library'}).click();
  await expect(dialog.getByRole('status')).toContainText(count+' added',{timeout:35000});
  const catalog=await (await page.request.get('/api/v1/catalog')).json();
  const saved=catalog.models.filter((m:any)=>m.data.manufacturer===name&&!m.global);
  expect(saved).toHaveLength(count);
  expect(saved.every((m:any)=>m.media.datasheet.name===file)).toBe(true);
  const specs=saved.map((m:any)=>m.data).sort((a:any,b:any)=>name==='Solplanet'?a.acKw-b.acKw:a.watts-b.watts);
  if(name==='Solplanet'){
    expect(specs[2]).toMatchObject({maxV:1100,minMppt:150,maxMppt:1000,mpptInputs:[2,1],mpptImp:[32,20],mpptIsc:[48,30],
      maxImp:20,maxIsc:30,weightKg:17.3,efficiency:98.6,widthMm:503,heightMm:435,depthMm:183});
    return;
  }
  const ratings=specs.map((m:any)=>[m.watts,m.voc,m.vmp,m.imp,m.isc,m.efficiency]);
  expect(ratings).toEqual(name==='LONGi'?[
    [550,51.4,42.95,12.82,13.74,21.3],[555,51.55,43.1,12.88,13.8,21.5],[560,51.7,43.25,12.95,13.87,21.7],
    [565,51.85,43.4,13.02,13.93,21.9],[570,52,43.55,13.09,14,22.1],[575,52.15,43.7,13.16,14.06,22.3],[580,52.3,43.85,13.23,14.13,22.5]
  ]:name==='Risen'?[
    [570,41.27,34.6,16.49,17.57,21.8],[575,41.36,34.68,16.6,17.67,22],[580,41.46,34.76,16.71,17.77,22.2],
    [585,41.55,34.84,16.81,17.88,22.4],[590,41.64,34.92,16.92,17.98,22.6],[595,41.73,34.99,17.03,18.08,22.8]
  ]:[
    [625,49.28,40.88,15.29,16.14,23.1],[630,49.48,41.02,15.36,16.2,23.3],[635,49.68,41.16,15.43,16.26,23.5],
    [640,49.88,41.3,15.5,16.32,23.7],[645,50.08,41.44,15.57,16.38,23.9],[650,50.28,41.58,15.64,16.44,24.1]
  ]);
  for(const m of specs){
    expect(m.vmpCoeff).toBeUndefined();
    expect(m.widthMm).toBe(name==='Risen'?1096:1134);
    expect(m.heightMm).toBe(name==='LONGi'?2278:name==='Risen'?2384:2382);
    expect(m.iscCoeff).toBe(name==='LONGi'?.05:name==='Risen'?.047:.045);
    expect(m.model).toBe(name==='LONGi'?'LR5-72HTD-'+m.watts+'M':name==='Risen'?'RSM110-8-'+m.watts+'BHDG':'JKM'+m.watts+'N-66HL4M-BDV');
    expect(m.vocCoeff).toBe(name==='LONGi'?-.23:name==='Risen'?-.22:-.25);
  }
  if(name==='Risen'){
    const items=saved.map(({id,version})=>({id,version}));
    const bulk=(action:string,selection=items)=>page.request.put('/api/v1/catalog/batch/manage',{data:{action,items:selection}});
    expect((await bulk('retire')).ok()).toBe(true);
    await page.reload();
    await page.getByLabel('Datasheet file').setInputFiles(join(dir,file));
    await page.getByRole('button',{name:'Review datasheet'}).click();
    await expect(dialog.getByText('Deleted · Can restore')).toHaveCount(6);
    await dialog.getByRole('button',{name:'Select all'}).click();
    await confirm.check();
    await dialog.getByRole('button',{name:'Restore 6 to private library'}).click();
    await expect(dialog.getByRole('status')).toContainText('6 added',{timeout:35000});
    const get=async()=>(await (await page.request.get('/api/v1/catalog')).json()).models.filter(m=>!m.global);
    const revisions=await get();
    expect(revisions).toHaveLength(12);
    for(const {id} of items)expect(revisions.filter(m=>m.id===id&&!m.retired).map(m=>m.version).sort()).toEqual([1,2]);
    expect((await bulk('retire')).status()).toBe(409);
    const selection=items.map(({id})=>({id,version:2}));
    expect((await bulk('retire',selection)).ok()).toBe(true);
    expect((await bulk('purge',selection)).ok()).toBe(true);
    expect(await get()).toHaveLength(0);
    const assets=new Set(revisions.map(m=>m.media.datasheet.id));
    for(const id of assets)expect((await page.request.get('/api/v1/catalog/media/'+id)).status()).toBe(404);
  }
});
