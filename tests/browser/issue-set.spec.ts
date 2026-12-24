import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {unzipSync,strFromU8} from 'fflate';
import {expect,test} from './authenticated';
import {pages,reviewZip,verifyPackage} from './issue-helpers';

test.use({ribbon:'full'});
const cases=JSON.parse(gunzipSync(readFileSync('tests/fixtures/sc-4475108.json.gz')).toString());

test('review package from Output freezes only chosen evidence for the selected version',async({page},info)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1600,height:1000});
  const id=randomUUID(),path='/api/v1/drawings/'+id,base=path+'/exports';
  const project=randomUUID(),site=randomUUID(),file=randomUUID();
  const save=async(url:string,data:unknown)=>{
    const response=await page.request.put(url,{data});
    expect(response.ok(),await response.text()).toBe(true);
  };
  await save('/api/v1/projects/'+project,{version:0,data:{name:'Training villa',reference:'QA',client:'',system:'Grid',brief:'',archived:false}});
  await save('/api/v1/locations/'+site,{version:0,project,data:{name:'Roof',address:'',latitude:25,longitude:55,elevation:null,timezone:'',source:'Manual'}});
  const content='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  for(const [uid,name] of [[file,'Roof survey.png'],[randomUUID(),'Field notes.png']])
    await save('/api/v1/files/'+uid,{name,content,parent:{kind:'plan',site}});
  const d={...cases[0],site,name:'Villa rooftop'};
  await save(path,{version:0,drawing:d});
  await save(path,{version:1,drawing:{...d,name:'Villa rooftop PV'}});
  const old=await (await page.request.get(path)).json();
  const review={stage:'Design',records:[],evidence:[{id:file,sha:'0'.repeat(64)}]};
  for(const bad of [review,{...review,evidence:[{id:randomUUID(),sha:createHash('sha256').update(Buffer.from(content,'base64')).digest('hex')}]}])
    expect((await page.request.put(base,{data:{version:2,format:'review',review:bad}})).status()).toBe(409);
  expect((await page.request.put(base,{data:{version:2,format:'handover'}})).status()).toBe(409);
  const shot=(n:number)=>page.screenshot({path:info.outputPath('issue-'+n+'.png'),animations:'disabled'});
  await page.goto('/designs/'+id+'/layout');
  await page.getByRole('button',{name:'Output',exact:true}).click();
  const launch=page.locator('.rb-track').getByRole('button',{name:'Review package'});
  await expect(launch).toBeVisible();
  await shot(1);
  await launch.click();
  const pane=page.locator('.package');
  await expect(pane).toContainText('Changes since v1');
  await expect(pane.getByRole('checkbox')).toHaveCount(2);
  await expect(pane.locator('input:checked')).toHaveCount(0);
  await pane.getByLabel('Document reference').fill('PV-02');
  await pane.getByLabel('Prepared by').fill('Design team');
  await shot(2);
  await pane.getByText('Evidence references',{exact:false}).click();
  await pane.getByLabel('Structural review').fill('ST-09 Rev. B');
  await shot(3);
  await pane.getByText('Evidence references',{exact:false}).click();
  await pane.getByLabel(/Roof survey/).check();
  await pane.locator('.package-source').last().scrollIntoViewIfNeeded();
  await shot(4);
  await page.getByRole('button',{name:'Generate ZIP'}).click();
  const download=page.locator('.export-body aside article').first().getByRole('button',{name:'Download',exact:true});
  await expect(download).toBeEnabled({timeout:35000});
  await shot(5); // The finished version appears in Export history.
  const done=page.waitForEvent('download');
  await download.click();
  const zip=info.outputPath('example.zip');
  await (await done).saveAs(zip);
  const {manifest,parts}=verifyPackage(readFileSync(zip));
  expect(manifest.version).toBe(2);
  expect(manifest.issue.previous).toBe(1);
  expect(manifest.issue.files.map((f:{id:string})=>f.id)).toEqual([file]);
  expect(Object.keys(parts).filter(f=>f.startsWith('Evidence/'))).toEqual(['Evidence/01 Roof_survey.png']);
  const index=(await pages(parts['00 Read first.pdf'])).join(' ');
  expect(index).toContain('ST-09 Rev. B');
  expect(index).toContain('PV-02');
  expect(index).not.toContain('Field notes');
  const book=unzipSync(parts['04 Schedules.xlsx']);
  expect(Object.values(book).some(v=>strFromU8(v).includes('ST-09 Rev. B'))).toBe(true);
  expect((await (await page.request.get(path)).json()).drawing).toEqual(old.drawing);
  const prev=await reviewZip(page,path,1,info.outputPath('first.zip'));
  expect(prev.manifest.name).toBe('Villa rooftop');
  expect(prev.manifest.issue.files).toEqual([]);
  expect(prev.manifest.review.records).toEqual([]);
  expect(Object.keys(prev.parts).some(k=>k.startsWith('Evidence/'))).toBe(false);
});

test('review package paginates the SC-10 circuits without dropping any saved strings',async({page},info)=>{
  test.setTimeout(150000);
  const path='/api/v1/drawings/'+randomUUID(),drawing=cases[9];
  const result=await page.request.put(path,{data:{version:0,drawing}});
  expect(result.ok(),await result.text()).toBe(true);
  const {manifest,parts}=await reviewZip(page,path,1,info.outputPath('large.zip'),'A4');
  const sld=await pages(parts['02 Single-line.pdf']);
  expect(sld.length).toBeGreaterThan(3);
  expect(sld.length).toBe(manifest.documents.find((r:string[])=>r[0]==='02 Single-line.pdf')[2]);
  const labels=sld.slice(1).join(' ').match(/DC-\d+/g)??[];
  // The audit draft has 76 live segments and 10 unconnected strings.
  expect(new Set(labels).size).toBe(76);
  expect(labels.length).toBe(76);
  const open=sld.slice(1).join(' ').match(/Open PV input/g)??[];
  expect(open.length).toBe(10);
  expect(labels.length+open.length).toBe(drawing.strings.length);
});

test('advanced ribbon allows inspection drafts and marks a known DC violation on each PDF',async({page},info)=>{
  test.setTimeout(75000);
  const id=randomUUID(),path='/api/v1/drawings/'+id,drawing=structuredClone(cases[0]);
  drawing.ratings.systemV=600;
  delete drawing.ratings.vmpCoeff;
  const saved=await page.request.put(path,{data:{version:0,drawing}});
  expect(saved.ok(),await saved.text()).toBe(true);
  await page.goto('/designs/'+id+'/layout');
  await page.getByRole('combobox',{name:'Designer workspace'}).selectOption('Advanced');
  await page.getByRole('button',{name:'2D Layout',exact:true}).click();
  await page.getByRole('button',{name:'Output',exact:true}).click();
  await page.locator('.rb-track').getByRole('button',{name:'Review package'}).click();
  const pane=page.locator('.package');
  await expect(pane).toContainText('Resolve the electrical limits');
  await pane.getByLabel('Review stage').selectOption('Inspection');
  await expect(pane.getByLabel('Structural review')).toBeVisible();
  await pane.getByLabel('Structural review').fill('Review requested');
  await page.getByRole('button',{name:'Generate ZIP'}).click();
  const download=page.locator('.export-body aside article').first().getByRole('button',{name:'Download',exact:true});
  await expect(download).toBeEnabled({timeout:35000});
  const done=page.waitForEvent('download');
  await download.click();
  const zip=info.outputPath('inspection.zip');
  await (await done).saveAs(zip);
  const {manifest,parts}=verifyPackage(readFileSync(zip));
  expect(manifest.review.stage).toBe('Inspection');
  expect(manifest.issue.blockers).toBeGreaterThan(0);
  for(const [name,bytes] of Object.entries(parts))if(name.endsWith('.pdf')){
    const text=await pages(bytes);
    expect(text[0],name).toContain('Draft - limits exceeded');
    if(name.startsWith('03'))expect(text.join(' ')).toContain('754.2');
  }
});
