import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {strFromU8,unzipSync} from 'fflate';
import {expect,test,type Page} from './authenticated';
import type {Drawing} from '../../apps/web/src/editor/model';
import {propose} from '../../apps/web/src/editor/electrical/proposal';

test.use({ribbon:'default'});
const cases:Drawing[]=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')).toString());
async function save(page:Page,drawing:Drawing){
  const id=randomUUID(),path='/api/v1/drawings/'+id;
  const response=await page.request.put(path,{data:{version:0,drawing}});
  expect(response.status(),await response.text()).toBe(200);
  return {id,path};
}

test('SC-02 inspect disconnected panels, rebalance with consent, undo, redo and reopen',async({page},info)=>{
  test.setTimeout(75000);
  await page.setViewportSize({width:1540,height:960});
  const {id,path}=await save(page,cases[1]);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(n:number)=>page.screenshot({path:info.outputPath('connections-'+n+'.png')});
  const bar=page.getByRole('group',{name:'Electrical capacity'});
  await page.goto('/designs/'+id+'/layout');
  await expect(bar).toContainText('Connected 20.23');
  await button('16 disconnected').click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await shot(1);
  await page.reload();
  await page.getByRole('navigation',{name:'Ribbon'}).getByRole('button',{name:'Electrical',exact:true}).click();
  await expect(page.locator('.rb-track')).toContainText('Strings & MPPTs');
  await shot(2);
  await page.locator('.rb-track').getByRole('button',{name:'Strings & MPPTs'}).click();
  const dlg=page.getByRole('dialog',{name:'Plan wiring'});
  await expect(dlg).toContainText('Existing connections stay fixed');
  await shot(3);
  await dlg.getByRole('button',{name:'Assisted'}).click();
  await dlg.getByLabel('Maximum panels per string').fill('18');
  await dlg.getByLabel(/Preview reassignment/).check();
  await expect(dlg).toContainText('100.0%');
  const apply=dlg.getByRole('button',{name:/^Apply \d+ strings/});
  await expect(apply).toBeDisabled();
  await dlg.getByLabel(/I reviewed/).check();
  await shot(4);
  await apply.click();
  await expect(bar).toContainText('Connected 29.75');
  await shot(5);
  await button('Undo').click();
  await expect(bar).toContainText('16 disconnected');
  await button('Redo').click();
  await expect(bar).toContainText('100.0%');
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
  await button('Save drawing').click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(bar).toContainText('Connected 29.75');
  const d=(await (await page.request.get(path)).json()).drawing;
  expect(d.strings.map((s:Drawing['strings'][number])=>s.panels)).toEqual(cases[1].strings.map(s=>s.panels));
  await bar.getByRole('button').first().click();
  await expect(page.getByText('Validation center',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Not verified \(/}).click();
  await shot(6);
  await button('Electrical engineering').click();
  const desk=page.getByRole('dialog',{name:'Electrical engineering'});
  await desk.getByRole('button',{name:'Strings & MPPT',exact:true}).click();
  await desk.getByLabel('Independent MPPTs per inverter').fill('2');
  await shot(7);
  await desk.getByRole('button',{name:'Set MPPT count'}).click();
  await desk.getByRole('button',{name:'INV-1 / MPPT 1',exact:true}).click();
  await desk.getByLabel('Input Imp (A)').fill('18 / 18');
  await desk.getByLabel('Input Isc (A)').fill('22 / 22');
  await desk.getByRole('button',{name:'Apply tracker'}).scrollIntoViewIfNeeded();
  await shot(8);
  await desk.getByRole('button',{name:'Apply tracker'}).click();
  await desk.getByRole('button',{name:'Review findings'}).click();
  await expect(desk).toContainText('29.75 kWp');
  await shot(9);
});
test('SC-01 incomplete critical draft can be saved but cannot be approved',async({page},info)=>{
  const draft=structuredClone(cases[0]);
  draft.ratings!.systemV=600;
  delete draft.ratings!.vocCoeff;
  const {id,path}=await save(page,draft);
  const reviews=path+'/revisions';
  expect((await page.request.post(reviews,{data:{version:1,action:'In review'}})).ok()).toBe(true);
  const blocked=await page.request.post(reviews,{data:{version:1,action:'Approved'}});
  expect(blocked.status()).toBe(409);
  expect(await blocked.text()).toContain('754.20');
  await page.setViewportSize({width:1540,height:960});
  await page.goto('/designs/'+id+'/layout');
  await page.getByRole('group',{name:'Electrical capacity'}).getByRole('button').first().click();
  await page.getByRole('button',{name:/Critical \(/}).click();
  const finding=page.locator('.finding.Limit').filter({hasText:'754.20'});
  await finding.getByText('View calculation').click();
  await expect(finding).toContainText('Difference 154.200 V');
  await finding.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('connections-10.png')});
  await finding.getByRole('button',{name:'Inspect'}).click();
  await expect(page.locator('.string-readout').first()).toContainText('754.20 V');
});

test('manual mode traces a circuit and blocks an unequal second input without rewiring the first string',async({page},info)=>{
  await page.setViewportSize({width:1540,height:960});
  const drawing=structuredClone(cases[1]);
  drawing.strings=[drawing.strings[0],drawing.strings[2]];
  const {id}=await save(page,drawing);
  const shot=(n:number)=>page.screenshot({path:info.outputPath('connections-'+n+'.png')});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/designs/'+id+'/layout');
  await button('Electrical').click();
  await page.locator('.rb-track').getByRole('button',{name:'Strings & MPPTs'}).click();
  await page.getByRole('dialog',{name:'Plan wiring'}).getByRole('button',{name:'Manual'}).click();
  await expect(page.locator('.wire-bar')).toBeVisible();
  await shot(15);
  await page.keyboard.press('Escape');
  await page.getByRole('group',{name:'Electrical capacity'}).getByRole('button').first().click();
  await button('Electrical engineering').click();
  const desk=page.getByRole('dialog',{name:'Electrical engineering'});
  await desk.getByRole('button',{name:'String 3',exact:true}).click();
  const target=desk.locator('select[name=target]');
  await target.selectOption({index:2});
  await desk.getByRole('button',{name:'Apply connection'}).click();
  await expect(desk.getByRole('alert')).toContainText('Equal panel counts');
  await shot(16);
  await target.selectOption({index:3});
  await shot(17);
  await desk.getByRole('button',{name:'Apply connection'}).click();
  await expect(desk.getByRole('status')).toContainText('Applied to drawing');
  await shot(18);
  await desk.getByRole('button',{name:'Close',exact:true}).click();
  const bar=page.getByRole('group',{name:'Electrical capacity'});
  await expect(bar).toContainText('17 unassigned');
  await expect(bar).not.toContainText('disconnected');
});

test('catalog keeps three hybrid MPPTs, five physical input limits and battery values on separate fields',async({page},info)=>{
  await page.setViewportSize({width:1540,height:960});
  await page.goto('/catalog');
  const shot=(n:number)=>page.screenshot({path:info.outputPath('connections-'+n+'.png')});
  await page.getByLabel('Category').selectOption('hybrid');
  const form=page.locator('.equipment-fields');
  const fill=async(values:Record<string,string>)=>{
    for(const [key,value] of Object.entries(values))await form.locator('input[name="'+key+'"]').fill(value);
  };
  await fill({manufacturer:'Example',model:'Hybrid 30',source:'Training example only'});
  await form.getByLabel('MPPT trackers').selectOption('3');
  await fill({acKw:'30',maxV:'1000',minMppt:'180',maxMppt:'900',maxImp:'36 / 25 / 18',maxIsc:'44 / 35 / 20',maxKw:'40',startupV:'250'});
  await shot(11);
  for(const [i,v] of ['2','2','1'].entries())await form.getByLabel('MPPT '+(i+1)+' inputs').fill(v);
  await fill({batteryMinV:'40',batteryMaxV:'60',chargeA:'100',inputImp:'19 / 19 / 18 / 18 / 17',inputIsc:'22'});
  await form.getByLabel('MPPT 3 inputs').scrollIntoViewIfNeeded();
  await shot(12);
  await form.getByText('Manufacturer restrictions and optimizer rules').click();
  await form.getByLabel('Inverter operation').selectOption('Grid and backup');
  await form.getByLabel('PV architecture').selectOption('String');
  await form.getByLabel('Maximum string power (kWp)').fill('15');
  await fill({parallelLimit:'2',trackerKw:'25',totalIsc:'88',acMinV:'350',acMaxV:'440'});
  await form.getByLabel('AC output phases').selectOption('Three-phase');
  await form.getByLabel('PV architecture').scrollIntoViewIfNeeded();
  await shot(13);
  await page.getByRole('button',{name:'Publish model'}).click();
  await expect(page.getByText(/MPPT 3.*Port 1/)).toBeVisible();
  await page.getByText(/MPPT 3.*Port 1/).scrollIntoViewIfNeeded();
  await shot(14);
  const models=(await (await page.request.get('/api/v1/catalog')).json()).models;
  const entry=models.find((m:{data:{model:string}})=>m.data.model==='Hybrid 30');
  expect(entry.data).toMatchObject({trackers:3,mpptInputs:[2,2,1],mpptImp:[36,25,18],mpptIsc:[44,35,20],
    hybrid:true,gridMode:'Grid and backup',pvDesign:'String',batteryMinV:40,batteryMaxV:60,chargeA:100,seriesKw:15,startupV:250,
    inputImp:[19,19,18,18,17],inputIsc:[22],parallelLimit:2,trackerKw:25,totalIsc:88,acPhase:'Three-phase',minMppt:180,maxMppt:900,maxV:1000});
  const drawing=structuredClone(cases[1]);
  drawing.engineering!.trackers=[];
  const {id,path}=await save(page,drawing);
  await page.goto('/designs/'+id+'/layout');
  await page.getByRole('button',{name:'Change inverter',exact:true}).click();
  const picker=page.getByRole('dialog',{name:'Project Equipment'});
  await picker.getByRole('button',{name:'Select Example Hybrid 30 R1',exact:true}).click();
  await picker.getByRole('button',{name:'Apply equipment',exact:true}).click();
  await expect(picker).toBeHidden();
  await page.getByRole('button',{name:'Save drawing',exact:true}).click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const stored=(await (await page.request.get(path)).json()).drawing;
  expect(stored.equipment).toMatchObject({inputImp:entry.data.inputImp,mpptInputs:[2,2,1],mpptImp:[36,25,18]});
  expect(stored.ratings.maxV).toBe(1000);
  const wrongRule=structuredClone(stored);
  wrongRule.equipment.parallelLimit=5;
  expect((await page.request.put(path,{data:{version:2,drawing:wrongRule}})).status()).toBe(400);
  stored.equipment.inputImp=[1000];
  const forged=await page.request.put(path,{data:{version:2,drawing:stored}});
  expect(forged.status()).toBe(400);
});

test('an open required AC path is visible in both workspaces and blocks approval of a saved draft',async({page})=>{
  const d=structuredClone(cases[0]);
  d.engineering!.delivery='Main DB';
  const {id,path}=await save(page,d);
  const reviews=path+'/revisions';
  expect((await page.request.post(reviews,{data:{version:1,action:'In review'}})).ok()).toBe(true);
  const blocked=await page.request.post(reviews,{data:{version:1,action:'Approved'}});
  expect(blocked.status()).toBe(409);
  expect(await blocked.text()).toContain('Main DB not reached');
  await page.goto('/designs/'+id+'/layout');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  for(const mode of ['Classic','Advanced']){
    await page.getByRole('combobox',{name:'Designer workspace'}).selectOption(mode);
    await button('2D Layout').click();
    await button('Electrical').click();
    for(const name of ['Trace circuits','Validation center','Find inverter'])
      await expect(page.locator('.rb-track').getByRole('button',{name,exact:true})).toBeInViewport();
    await button('Trace circuits').click();
    await expect(page.locator('.path-summary')).toContainText('0 / 15 panels');
    await page.getByLabel('Open paths only').check();
    await expect(page.locator('.electrical-legs')).toContainText('Open');
    await button('Checks').click();
    await page.getByRole('button',{name:/Error \(/}).click();
    await expect(page.locator('.finding.Limit')).toContainText('Main DB not reached');
  }
});

test('trace a circuit to the main board, assign an isolator and reopen without changing the wiring',async({page},info)=>{
  await page.setViewportSize({width:1580,height:980});
  const d=structuredClone(cases[0]),e=d.engineering!;
  const solar=randomUUID(),meter=randomUUID(),main=randomUUID();
  const board={ways:2,position:{x:200,y:-100},source:'Example',inlets:[]};
  e.boards=[{...board,id:solar,name:'Solar DB',role:'Solar DB',inlets:[{inverter:d.inverters[0].id,way:1}]},
    {...board,id:meter,name:'Meter DB',role:'Meter DB',position:{x:350,y:-100},upstream:solar},
    {...board,id:main,name:'Main DB',role:'Main DB',position:{x:500,y:-100},upstream:meter}];
  e.equipment=[{id:randomUUID(),name:'PV switch',kind:'DC isolator',quantity:1,source:'Example',volts:600,amps:30}];
  const {id,path}=await save(page,d),button=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(n:number)=>page.screenshot({path:info.outputPath('circuits-'+n+'.png')});
  await page.goto('/designs/'+id+'/layout');
  await button('Electrical').click();
  await expect(button('Trace circuits')).toBeVisible();
  await shot(1);
  await button('Trace circuits').click();
  await expect(page.locator('.path-summary')).toContainText('15 / 15 panels');
  await page.getByRole('combobox',{name:'AC destination',exact:true}).selectOption('Main DB');
  await expect(page.locator('.electrical-legs')).toContainText('Meter DB → Main DB');
  await shot(2);
  await page.getByLabel('Circuit for PV switch').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await expect(page.getByLabel('Circuit for PV switch')).toBeInViewport({ratio:1});
  await shot(10);
  await page.getByLabel('Circuit for PV switch').selectOption({index:1});
  await expect(page.locator('.electrical-legs')).toContainText('PV switch');
  await expect(page.locator('.path-issue').filter({hasText:'754.20 V'})).toHaveCount(1);
  await page.locator('.path-issue').filter({hasText:'754.20 V'}).locator('summary').click();
  await expect(page.locator('.path-issue').filter({hasText:'754.20 V'})).toContainText('154.2 V');
  await page.getByRole('heading',{name:'Validation center'}).scrollIntoViewIfNeeded();
  await shot(3);
  await button('Checks').click();
  await page.getByRole('button',{name:/Critical \(/}).click();
  const finding=page.locator('.finding.Limit').filter({hasText:'754.20 V'});
  await finding.getByText('View calculation').click();
  await shot(4);
  await finding.getByText('Highlight').click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await shot(5);
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
  await button('Save drawing').click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await button('Electrical').click();
  await button('Trace circuits').click();
  await expect(page.locator('.electrical-legs')).toContainText('PV switch');
  const stored=(await (await page.request.get(path)).json()).drawing;
  expect(stored.strings).toEqual(d.strings);
  expect(stored.engineering.equipment[0].feed).toContain(d.strings[0].id);
  await page.locator('.electrical-legs').getByRole('button',{name:'PV switch'}).click();
  await expect(page.getByLabel('Assigned circuit')).toHaveValue(stored.engineering.equipment[0].feed);
});

test('rank active inverter revisions, preview a replacement, undo it and preserve manual circuits',async({page},info)=>{
  await page.setViewportSize({width:1580,height:980});
  const d=structuredClone(cases[0]);
  const base={kind:'inverter',manufacturer:'Training',source:'Example',trackers:2,mpptInputs:[1,1],acKw:10,maxV:1000,
    minMppt:170,maxMppt:900,maxImp:19,maxIsc:22,maxKw:14,inputImp:[19],inputIsc:[22],pvDesign:'String',gridMode:'On-grid',
    acMinV:350,acMaxV:440,acPhase:'Three-phase',parallelLimit:1,trackerKw:12,totalIsc:44};
  for(const [name,maxV] of [['Bright 10',1000],['Compact 10',600]] as const){
    const resp=await page.request.put('/api/v1/catalog/'+randomUUID(),{data:{version:0,data:{...base,model:name,maxV,maxMppt:maxV-50}}});
    expect(resp.status(),await resp.text()).toBe(200);
  }
  Object.assign(d.engineering!,{acV:400,phases:3,pf:1});
  const {id,path}=await save(page,d),button=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(n:number)=>page.screenshot({path:info.outputPath('circuits-'+n+'.png')});
  await page.goto('/designs/'+id+'/layout');
  await button('Electrical').click();
  await expect(button('Find inverter')).toBeVisible();
  await shot(6);
  await button('Find inverter').click();
  const best=page.locator('.inverter-match').filter({hasText:'Training Bright 10'});
  const blocked=page.locator('.inverter-match').filter({hasText:'Training Compact 10'});
  await expect(best).toContainText('15 / 15 panels');
  await expect(blocked).toContainText('Blocked');
  await expect(blocked).toContainText('600 V');
  await expect(blocked.getByRole('button')).toHaveCount(0);
  await shot(7);
  await best.getByRole('button',{name:/Preview/}).click();
  const picker=page.getByRole('dialog',{name:'Project Equipment'});
  await expect(picker.getByRole('button',{name:'Apply equipment'})).toBeEnabled();
  await shot(8);
  await picker.getByRole('button',{name:'Apply equipment'}).click();
  await expect(picker).toBeHidden();
  await expect(best).toContainText('Current');
  await button('Undo').click();
  await expect(best).toBeVisible();
  await expect(best).not.toContainText('Current');
  await button('Redo').click();
  await expect(best).toContainText('Current');
  await shot(9);
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
  await button('Save drawing').click();
  expect((await saved).status()).toBe(200);
  const stored=(await (await page.request.get(path)).json()).drawing;
  expect(stored.strings).toEqual(d.strings);
  expect(stored.equipment.inverter.label).toBe('Training Bright 10');
});

test('compare the downloaded PDFs and Excel workbooks across the audited plants',async({page})=>{
  test.setTimeout(240000);
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const totals=[9.75,29.75,49.77,50.05,99.96,100.17,250.25,499.8,800.1,999.7];
  const linked=structuredClone(cases[0]);
  linked.engineering!.delivery='Solar DB';
  linked.engineering!.boards=[{id:randomUUID(),name:'Solar DB',role:'Solar DB',ways:2,position:{x:200,y:-100},source:'Example',
    inlets:[{inverter:linked.inverters[0].id,way:1}]}];
  for(const [i,original] of [...cases,cases[9],linked].entries()){
    const drawing=i===10?original:propose(original,[],18,{rebalance:true}).next;
    const {path}=await save(page,drawing);
    const base=path+'/exports';
    const total=i===11?9.75:totals[Math.min(i,9)],connected=i===10?889.2:total;
    for(const format of ['xlsx','pdf']){
      const response=await page.request.put(base,{data:{version:1,format,sheets:['electrical','bom']}});
      expect(response.ok(),await response.text()).toBe(true);
      const {id}=await response.json();
      await expect.poll(async()=>{
        const result=await (await page.request.get(base)).json();
        const job=result.items.find((j:{id:string})=>j.id===id);
        if(job?.state==='failed')throw Error(job.message);
        return job?.state;
      },{timeout:30000,intervals:[250,500]}).toBe('ready');
      const {url}=await (await page.request.post(base+'/'+id+'/link',{data:{}})).json();
      const artifact=await (await page.request.get(url)).body();
      if(format==='xlsx'){
        const sheets=unzipSync(artifact);
        const summary=strFromU8(sheets['xl/worksheets/sheet1.xml']);
        const number=(key:string)=>Number(summary.split(key+'</t>')[1]?.split('<v>')[1]?.split('</v>')[0]);
        expect(number('DC kWp traced to destination')).toBe(i===11?9.75:0);
        expect(number('Panels traced to destination')).toBe(i===11?15:0);
        expect(number('Installed DC kWp')).toBeCloseTo(total,6);
        expect(number('Connected DC kWp')).toBeCloseTo(connected,6);
        expect(number('Disconnected strings kWp')).toBeCloseTo(total-connected,6);
        expect(number('Connection %')).toBeCloseTo(100*connected/total,6);
        expect(strFromU8(sheets['xl/workbook.xml'])).toContain('PV inputs');
        const sheetIndex=strFromU8(sheets['xl/workbook.xml']).match(/name="Circuit paths" sheetId="(\d+)"/)?.[1];
        expect(sheetIndex).toBeDefined();
        const paths=strFromU8(sheets['xl/worksheets/sheet'+sheetIndex+'.xml']);
        const sum=(column:string)=>[...paths.matchAll(new RegExp('<c r="'+column+'[0-9]+"[^>]*><v>([^<]+)</v>', 'g'))]
          .reduce((value,match)=>value+Number(match[1]),0);
        expect(sum('B')).toBe(drawing.strings.reduce((n,s)=>n+s.panels.length,0));
        expect(sum('F')).toBeCloseTo(total,6);
        if(i===11)expect(paths).toContain('Solar DB');
      }else{
        const pdf=await getDocument({data:new Uint8Array(artifact)}).promise;
        try{
          for(let p=1;p<=pdf.numPages;p++){
            const content=await (await pdf.getPage(p)).getTextContent();
            const text=content.items.map(t=>'str' in t?t.str:'').join(' ').replace(/\s+/g,' ');
            expect(text).toContain('DC traced to '+(i===11?'Solar DB 9.75':'Main DB 0')+' kWp');
            expect(text).toContain('Installed '+total+' Connected '+connected);
            expect(text).toContain('Disconnected strings '+(i===10?'110.5':'0'));
          }
        }finally{await pdf.destroy();}
      }
    }
  }
});
