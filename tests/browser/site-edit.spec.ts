import {randomUUID} from 'node:crypto';
import {test,expect,type Page} from './authenticated';

async function site(page:Page,data:object){
  const id=randomUUID(),path='/api/v1/drawings/'+id;
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const drawing={name:'Site edits',roof:{width:1000,height:800,setback:0},...data};
  expect((await page.request.put(path,{data:{version:0,drawing}})).status()).toBe(200);
  await page.goto('/designs/'+id+'/layout');
  await button('3D').click();
  const canvas=page.getByLabel('Interactive 3D site');
  await expect(canvas).toBeVisible();
  await button('Top').click();
  await button('Perspective').click();
  await expect(button('Orthographic')).toBeVisible();
  const b=(await canvas.boundingBox())!;
  // The test deck fills the orthographic bounds and the cabinet sets the maximum height.
  const scale=Math.min(b.width,b.height)/Math.hypot(1000,800,125)/1.04;
  const xy=(x:number,y:number)=>[b.x+b.width/2+(x-500)*scale,b.y+b.height/2+(y-400)*scale] as const;
  async function drag(x:number,y:number,u:number,v:number){
    await page.mouse.move(...xy(x,y));
    await page.mouse.down();
    await page.mouse.move(...xy(u,v),{steps:5});
    await expect(page.locator('.sun-drag')).toBeVisible();
  }
  async function save(){
    await button('Save drawing').click();
    await expect(page.getByText('Saved · v2')).toBeVisible();
    return (await (await page.request.get(path)).json()).drawing;
  }
  return {button,drag,xy,save};
}

test('3D mounted groups move with their frame, custom leads and jumpers in one undo step',async({page})=>{
  const frame={id:randomUUID(),x:440,y:70,w:120,h:660,name:'Rack',kind:'Fixed tilt',tilt:8,azimuth:180,columns:1,
    gapX:10,gapY:20,edge:10,landscape:false,panelsLocked:true};
  const panels=[80,300,520].map(y=>({id:randomUUID(),x:450,y,landscape:false,structureId:frame.id}));
  const inv={id:randomUUID(),x:850,y:300};
  const strings=[{id:randomUUID(),name:'S1',panels:panels.slice(0,2).map(p=>p.id),mppt:1,inverter:inv.id,
    jumpers:[{from:panels[0].id,to:panels[1].id,points:[{x:580,y:180},{x:580,y:400}]}],
    positive:[{x:590,y:400},{x:590,y:510},{x:680,y:510}]}];
  const {button,drag,xy,save}=await site(page,{structures:[frame],panels,inverters:[inv],strings});
  await page.mouse.click(...xy(500,400));
  await expect(button('Select whole frame')).toBeVisible();
  await button('Select whole frame').click();
  await expect(page.locator('.batch-tilt b')).toHaveText('3 panels selected');
  await button('Select row 1').click();
  await button('Select row 2').click({modifiers:['Control']});
  await button('Group panels').click();
  const name=page.getByLabel('Panel group name');
  await page.keyboard.down('Control');
  await page.mouse.click(...xy(500,400));
  await expect(name).toHaveCount(0);
  await page.mouse.click(...xy(500,400));
  await page.keyboard.up('Control');
  await expect(page.locator('.batch-tilt b')).toHaveText('2 panels selected');
  await name.fill('East pair');await name.press('Enter');
  await button('Tilt').click();
  const tilt=page.getByLabel('Selected panels tilt (°)');
  await expect(tilt).toBeFocused();
  await tilt.fill('17');await button('Apply tilt').click();
  // A locked frame now moves as one unit, even when only a group was picked.
  const linked=page.getByLabel('Lock panels to structure');
  await expect(linked).toBeChecked();
  await drag(500,400,600,400);await page.mouse.up();
  await expect(button('Select whole frame')).toBeVisible();
  await button('Undo').click();
  await linked.uncheck();
  await drag(500,400,600,400);
  await page.keyboard.press('Escape');await page.mouse.up();
  await expect(button('Select whole frame')).toBeVisible();
  await drag(500,400,600,400);await page.mouse.up();
  await expect(button('Select whole frame')).toHaveCount(0);
  await button('Undo').click();
  await expect(button('Select whole frame')).toBeVisible();
  await button('Redo').click();
  await expect(button('Select whole frame')).toHaveCount(0);
  await linked.check();
  await drag(600,400,650,400);await page.mouse.up();
  const saved=await save();
  const by=saved.panels[0].x-450;
  expect(by).toBeCloseTo(150,-1);
  expect(saved.panels[1].x).toBe(450+by);
  expect(saved.panels[2]).toEqual(panels[2]);
  expect(saved.structures).toHaveLength(2);
  expect(saved.structures[1]).toMatchObject({id:saved.panels[1].structureId,x:440+by,tilt:8,panelsLocked:true});
  expect(saved.panels[0].structureId).toBe(saved.panels[1].structureId);
  expect(saved.panels.slice(0,2).map((p:any)=>p.inclination.tilt)).toEqual([17,17]);
  expect(saved.groupNames[saved.panels[0].group]).toBe('East pair');
  expect(saved.strings[0].jumpers[0].points[1]).toEqual({x:580+by,y:400});
  expect(saved.strings[0].positive[0]).toEqual({x:590+by,y:400});
  expect(saved.inverters).toEqual([inv]);
  expect(saved.strings[0].panels).toEqual(strings[0].panels);
  await page.reload();
  await page.getByLabel('Panel groups').selectOption(saved.panels[0].group);
  await expect(name).toHaveValue('East pair');
  await button('Ungroup panels').click();
  await expect(name).toHaveCount(0);
});

test('3D rejects overlap and locked movement without committing a partial drag',async({page})=>{
  const panels=[450,650].map((x,i)=>({id:randomUUID(),x,y:300,landscape:false,locked:!!i}));
  const {button,drag,xy}=await site(page,{panels,inverters:[{id:randomUUID(),x:850,y:500}],strings:[]});
  await page.mouse.click(...xy(500,400));
  await drag(500,400,700,400);await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('Modules would overlap');
  await expect(button('Undo')).toBeDisabled();
  await page.mouse.click(...xy(700,400));
  await page.mouse.down();
  await page.mouse.move(...xy(800,400),{steps:4});await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('Unlock the selected panels');
  await expect(button('Undo')).toBeDisabled();
});

test('mounted rows can be grouped, merged and tilted Front or Back from either view',async({page})=>{
  const frame={id:randomUUID(),x:50,y:50,w:880,h:700,name:'Frame A',kind:'Fixed tilt',tilt:15,azimuth:180,columns:8,
    gapX:10,gapY:20,edge:10,landscape:false,panelsLocked:true};
  const panels=Array.from({length:24},(_,i)=>({id:randomUUID(),x:60+i%8*110,y:80+Math.floor(i/8)*220,
    landscape:false,structureId:frame.id,inclination:{reverse:i<8,tilt:i<8?20:15}}));
  const {button,save}=await site(page,{panels,structures:[frame],strings:[],inverters:[]});
  const tilt=page.getByLabel('Selected panels tilt (°)');
  const groups=page.getByLabel('Panel groups',{exact:true});
  await button('Select row 1').click();await button('Group panels').click();
  const first=await groups.inputValue();
  await button('Select row 2').click();await button('Group panels').click();
  const second=await groups.inputValue();
  expect(first).not.toBe(second);
  await page.getByLabel('Add to selection',{exact:true}).selectOption(first);
  await button('Merge groups').click();
  await expect(page.locator('.batch-tilt b')).toHaveText('16 panels selected');
  await expect(tilt).toHaveValue('');
  await tilt.fill('22.5');await button('Back').click();
  for(const n of [1,2]){
    await expect(button('Reverse row '+n)).toHaveAttribute('aria-pressed','true');
    await expect(page.getByLabel('Row '+n+' tilt (°)')).toHaveValue('22.5');
  }
  const group=await groups.inputValue();
  await button('2D Layout').click();await button('Clear selection').click();
  await groups.selectOption(group);
  await expect(tilt).toHaveValue('22.5');
  await button('Front').click();await tilt.fill('19');await button('Apply tilt').click();
  await button('3D').click();
  await expect(button('Front')).toHaveAttribute('aria-pressed','true');
  await expect(tilt).toHaveValue('19');
  const saved=await save();
  for(const p of saved.panels.slice(0,16))expect(p).toMatchObject({structureId:frame.id,group,inclination:{tilt:19,reverse:false}});
  expect(saved.panels.slice(16)).toEqual(panels.slice(16));
  await page.reload();await groups.selectOption(group);
  await expect(tilt).toHaveValue('19');
});

function cables(){
  const inv={id:randomUUID(),x:850,y:500};
  const panels=[80,440].map(y=>({id:randomUUID(),x:80,y,landscape:false}));
  const strings=panels.map((p,i)=>({id:randomUUID(),name:'String '+(i+1),inverter:inv.id,mppt:i+1,panels:[p.id],
    positive:[{x:220,y:p.y+100},{x:220,y:300+i*100},{x:600+i*100,y:300+i*100},{x:600+i*100,y:640}]}));
  return {panels,strings,inverters:[inv]};
}

test('pick an overlapping DC lead by name in 3D and switch strings by clicking a dimmed 2D cable',async({page})=>{
  const drawing=cables();
  drawing.strings[1].positive=[{x:220,y:540},{x:220,y:300},{x:600,y:300},{x:600,y:640}];
  const {button,save,drag}=await site(page,drawing);
  await button('Edit cables').click();
  const cable=page.getByLabel('DC cable',{exact:true}),section=page.getByLabel('Cable section',{exact:true});
  await cable.selectOption({label:'String 2 · Positive +'});
  await section.selectOption('2');
  await expect(page.locator('.sun-picked')).toBeVisible();
  await expect(page.getByLabel('Only pick this cable')).toBeChecked();
  await drag(500,300,500,355);await page.mouse.up();
  const position=page.getByLabel('Y position (cm)',{exact:true});
  await position.fill('350');await button('Set position').click();
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  const line=page.getByLabel('String 2 positive cable',{exact:true});
  await expect(line).toHaveAttribute('points',/220,350 600,350/);
  const pt=await line.evaluate((el:SVGPolylineElement)=>{
    const v=new DOMPoint(340,350).matrixTransform(el.getScreenCTM()!);
    return {x:v.x,y:v.y};
  });
  await page.mouse.click(pt.x,pt.y);
  await expect(page.getByLabel('Selected string')).toHaveValue(drawing.strings[1].id);
  await expect(section).toHaveValue('2');
  await position.fill('367');await button('Set position').click();
  const saved=await save();
  expect(saved.strings[0]).toEqual(drawing.strings[0]);
  expect(saved.strings[1].positive[2]).toEqual({x:600,y:367});
});

test('tray crossings stay distinct from links on the same structure when routing',async({page})=>{
  const structures=[60,560].map((x,i)=>({id:randomUUID(),name:'Frame '+(i+1),x,y:100,w:320,h:200,kind:'Roof mount',
    tilt:0,azimuth:180,clearanceCm:75,columns:3,edge:0,gapX:10,gapY:10,landscape:false,panelsLocked:true}));
  const panels=structures.flatMap(s=>[0,220].map(dx=>({id:randomUUID(),x:s.x+dx,y:s.y,landscape:false,structureId:s.id})));
  const strings=[{id:randomUUID(),name:'East',panels:panels.map(p=>p.id),inverter:null,mppt:1}];
  const {button,save}=await site(page,{structures,panels,strings,inverters:[]});
  await button('Edit cables').click();
  const cable=page.getByLabel('DC cable',{exact:true});
  await cable.selectOption({label:'East · Link 1'});
  await expect(page.getByText('Panel link · Under modules')).toBeVisible();
  const length=page.locator('.route-lengths strong');
  const first=await length.innerText();
  await cable.selectOption({label:'East · Link 2'});
  await expect(page.getByText('Cable tray · Between structures')).toBeVisible();
  const crossing=parseFloat(await length.innerText());
  await button('Break twice').click();
  await page.getByLabel('Y position (cm)',{exact:true}).fill('325');
  await button('Set position').click();
  expect(parseFloat(await length.innerText())).toBeGreaterThan(crossing);
  await cable.selectOption({label:'East · Link 1'});
  await expect(length).toHaveText(first);
  const saved=await save();
  expect(saved.strings[0].jumpers).toHaveLength(1);
  expect(saved.strings[0].jumpers[0]).toMatchObject({from:panels[1].id,to:panels[2].id});
  expect(saved.structures).toEqual(structures);
});

test('break a lead repeatedly, drag a bypass and check the modelled length in both views',async({page})=>{
  const data=cables();
  const frame={id:randomUUID(),name:'Frame',kind:'Roof mount',x:80,y:80,w:100,h:200,
    tilt:0,azimuth:180,clearanceCm:80,columns:1,edge:0,gapX:10,gapY:10,landscape:false,panelsLocked:true};
  const panels=[{...data.panels[0],structureId:frame.id},data.panels[1]];
  const {button,drag,xy,save}=await site(page,{...data,panels,structures:[frame]});
  await button('Edit cables').click();
  const cable=page.getByLabel('DC cable',{exact:true});
  const section=page.getByLabel('Cable section',{exact:true});
  await cable.selectOption({label:'String 1 · Positive +'});
  await section.selectOption('2');
  const length=page.locator('.route-lengths strong');
  await expect(page.getByText('Cable tray · To inverter')).toBeVisible();
  const before=parseFloat((await length.innerText())!);
  const count=await section.locator('option').count();
  await page.mouse.dblclick(...xy(325,300));
  await expect(section.locator('option')).toHaveCount(count+1);
  await expect(section).toHaveValue('3');
  await expect(length).toHaveText(before.toFixed(3)+' m');
  await page.mouse.dblclick(...xy(495,300));
  await expect(section.locator('option')).toHaveCount(count+2);
  await page.keyboard.down('Alt');
  await drag(410,300,410,245);await page.mouse.up();
  await page.keyboard.up('Alt');
  const y=page.getByLabel('Y position (cm)',{exact:true});
  await y.fill('240');await button('Set position').click();
  await expect(length).toHaveText((before+1.2).toFixed(3)+' m');
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await cable.selectOption({label:'String 1 · Positive +'});
  await expect(length).toHaveText((before+1.2).toFixed(3)+' m');
  await section.selectOption('4');
  await button('Break twice').click();
  await expect(section).toHaveValue('5');
  await y.fill('200');await button('Set position').click();
  await expect(length).toHaveText((before+2).toFixed(3)+' m');
  await button('Undo').click();
  await expect(length).toHaveText((before+1.2).toFixed(3)+' m');
  await button('Redo').click();
  const saved=await save();
  const points=saved.strings[0].positive;
  expect(points).toHaveLength(data.strings[0].positive.length+8);
  for(let i=1;i<points.length;i++)expect(points[i].x===points[i-1].x||points[i].y===points[i-1].y).toBe(true);
  expect(saved.strings[1]).toEqual(data.strings[1]);
  expect(saved.inverters).toEqual(data.inverters);
});

test('3D cable drag spaces parallel runs in X and Y with Alt bypass and fixed ports',async({page})=>{
  const drawing=cables(),{button,drag,save,xy}=await site(page,drawing);
  await button('Edit cables').click();
  await page.mouse.move(...xy(500,300));
  await expect(page.locator('.sun-wire-hover')).toBeVisible();
  const guide=page.locator('.sun-snap');
  await page.keyboard.down('Alt');
  await drag(500,300,500,395);
  await expect(guide).toBeHidden();
  await page.mouse.up();await page.keyboard.up('Alt');
  await button('Undo').click();
  await drag(500,300,500,395);
  await expect(guide).toHaveAttribute('aria-label','Cable aligned on Y');
  await page.mouse.up();
  const spacing=page.getByLabel('Cable spacing (cm)');
  await expect(spacing).toHaveValue('10');
  await spacing.fill('15');
  await button('Apply to String 1 +').click();
  await drag(600,475,695,475);
  await expect(guide).toHaveAttribute('aria-label','Cable aligned on X');
  await page.mouse.up();
  const saved=await save();
  expect(saved.strings[0].positive[2]).toEqual({x:685,y:385});
  expect(saved.strings[1]).toEqual(drawing.strings[1]);
  expect(saved.inverters).toEqual(drawing.inverters);
  await button('Electrical Design').click();
  await expect(page.getByLabel('String 1 positive cable',{exact:true})).toHaveAttribute('points',/685,385/);
});

test('2D cable slide previews alignment and commits the selected spacing on release',async({page})=>{
  const drawing=cables(),{button}=await site(page,drawing);
  await button('Electrical Design').click();
  await button('String 1').click();
  await button('Edit cable').click();
  const path=page.getByLabel('String 1 positive cable',{exact:true});
  const at=async(x:number,y:number)=>path.evaluate((el:SVGPolylineElement,[a,b])=>{
    const v=new DOMPoint(a,b).matrixTransform(el.getScreenCTM()!);
    return {x:v.x,y:v.y};
  },[x,y]);
  await page.getByLabel('Cable spacing (cm)').fill('12');
  const start=await at(355,300),end=await at(355,394);
  await page.mouse.move(start.x,start.y);await page.mouse.down();
  await page.mouse.move(end.x,end.y,{steps:4});
  await expect(page.getByLabel('Cable aligned on Y')).toBeVisible();
  await page.mouse.up();
  await expect(path).toHaveAttribute('points',/220,388 600,388/);
  await button('Undo').click();
  await expect(path).toHaveAttribute('points',/220,300 600,300/);
  const corner=await at(600,300),target=await at(695,396);
  await page.mouse.move(corner.x,corner.y);await page.mouse.down();
  await page.mouse.move(target.x,target.y,{steps:6});
  await expect(page.getByLabel('Cable aligned on X')).toBeVisible();
  await expect(page.getByLabel('Cable aligned on Y')).toBeVisible();
  await page.mouse.up();
  await expect(path).toHaveAttribute('points',/220,388 688,388 688,640/);
});

test('exact placement preserves the chosen anchor, cable and selection across views and undo',async({page})=>{
  const drawing=cables();
  const {button,save,xy}=await site(page,drawing);
  await page.mouse.click(...xy(130,180));
  const move=page.getByText('Move by exact distance');
  await move.click();
  await button('Center anchor').click();
  await button('Position').click();
  await expect(page.getByLabel('Target X (cm)')).toHaveValue('130');
  await page.getByLabel('Target X (cm)').fill('980');
  await expect(page.getByText('1 outside usable roof')).toBeVisible();
  await page.getByLabel('Target X (cm)').fill('250.5');
  await button('Move selection').click();
  await expect(page.getByText('Anchor at 200.5, 80 cm')).toBeVisible();
  await button('Undo').click();
  await button('Redo').click();
  await button('2D Layout').click();
  await move.click();
  await button('Bottom right anchor').click();
  await button('Position').click();
  await expect(page.getByLabel('Target X (cm)')).toHaveValue('300.5');
  await expect(page.getByLabel('Target Y (cm)')).toHaveValue('280');
  const saved=await save();
  expect(saved.panels[0]).toMatchObject({x:200.5,y:80});
  expect(saved.strings[0].positive[0]).toEqual({x:340.5,y:180});
  expect(saved.strings[1]).toMatchObject(drawing.strings[1]);
});

test('route beside a named lead on either side in 3D and 2D, preserving MPPT and string IDs',async({page})=>{
  const data=cables();
  const {button,save}=await site(page,data);
  await button('Edit cables').click();
  const cable=page.getByLabel('DC cable',{exact:true});
  const section=page.getByLabel('Cable section',{exact:true});
  const ref=page.getByLabel('Route beside');
  const y=page.getByLabel('Y position (cm)',{exact:true});
  const choose=async()=>{
    await cable.selectOption({label:'String 2 · Positive +'});
    await section.selectOption('2');
    await ref.selectOption(data.strings[0].id+'/positive/2');
  };
  await choose();
  await expect(page.getByText('INV-1 · MPPT 2 · Port 1')).toBeVisible();
  await page.getByRole('button',{name:/↑ Above/}).click();
  await expect(y).toHaveValue('290');
  await button('Electrical Design').click();await button('String 2').click();await button('Edit cable').click();
  await choose();
  await expect(y).toHaveValue('290');
  await page.getByRole('button',{name:/↓ Below/}).click();
  await expect(y).toHaveValue('310');
  await button('Undo').click();
  await expect(y).toHaveValue('290');
  await button('Redo').click();
  const saved=await save();
  expect(saved.strings[0]).toMatchObject(data.strings[0]);
  expect(saved.strings[1]).toMatchObject({...data.strings[1],positive:data.strings[1].positive.map((p,i)=>
    i===1||i===2?{...p,y:310}:p)});
});

test('pick a short panel link in the plan inspector without hitting a neighboring lead',async({page})=>{
  const {strings,panels,inverters}=cables();
  const a=panels[0],b={...panels[1],x:200,y:a.y};
  const data={panels:[a,b],inverters,strings:[{...strings[0],panels:[a.id,b.id]}]};
  const {button,save}=await site(page,data);
  await button('Electrical Design').click();await button('String 1').click();await button('Edit cable').click();
  await page.getByLabel('DC cable',{exact:true}).selectOption({label:'String 1 · Link 1'});
  await page.getByLabel('Y position (cm)',{exact:true}).fill('205');
  await button('Set position').click();
  await expect(page.locator('[data-selected-section]')).toHaveAttribute('points',/159,205 221,205/);
  const saved=await save();
  expect(saved.strings[0].jumpers).toEqual([{from:a.id,to:b.id,points:[{x:159,y:205},{x:221,y:205}]}]);
  expect(saved.strings[0].positive).toEqual(data.strings[0].positive);
});

test('inspect and change mounting hardware, fit a selection and save without rewriting cable routes',async({page})=>{
  const data=cables();
  const frame={id:randomUUID(),x:50,y:50,w:160,h:650,name:'Canopy A',kind:'Roof mount',tilt:15,azimuth:180,
    columns:1,gapX:10,gapY:160,edge:10,landscape:false,panelsLocked:true};
  const panels=data.panels.map((p,i)=>({...p,structureId:frame.id,inclination:{tilt:15,reverse:i===1}}));
  const {button,save}=await site(page,{...data,panels,structures:[frame]});
  const view=page.getByLabel('Mounting view');
  const kind=page.getByLabel('Mount type',{exact:true});
  const scene=()=>page.getByLabel('Interactive 3D site').evaluate(async(el:HTMLCanvasElement)=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return el.toDataURL();
  });
  const solid=await scene();
  await view.selectOption('Transparent');
  await expect(page.locator('.mount-height')).toContainText('15 cm');
  const transparent=await scene();
  expect(transparent!==solid).toBeTruthy();
  await view.selectOption('Supports only');
  expect((await scene())!==transparent).toBeTruthy();
  await expect(button('Undo')).toBeDisabled();
  await kind.selectOption('Carport');
  await expect(page.locator('.mount-height')).toContainText('240 cm');
  await expect(page.locator('.mount-inspect')).toContainText('4 posts');
  await button('Undo').click();await expect(kind).toHaveValue('Roof mount');
  await button('Redo').click();
  await page.getByLabel('Site object').selectOption(panels[1].id);
  const before=await scene();
  await button('Fit selection').click();
  expect((await scene())!==before).toBeTruthy();
  await view.selectOption('Solid');
  await button('2D Layout').click();
  await expect(page.getByLabel('Structure type',{exact:true})).toHaveValue('Carport');
  const saved=await save();
  expect(saved.structures[0].kind).toBe('Carport');
  expect(saved.panels).toEqual(panels);
  expect(saved.strings).toEqual(data.strings);
});

test('lower a carport with live preview, undo one drag, set exact height and reopen',async({page})=>{
  const data=cables();
  const frame={id:randomUUID(),x:50,y:50,w:160,h:650,name:'Carport A',kind:'Carport',tilt:15,azimuth:180,
    columns:1,gapX:10,gapY:160,edge:10,landscape:false,panelsLocked:true};
  const panels=data.panels.map((p,i)=>({...p,structureId:frame.id,inclination:{tilt:15,reverse:i===1}}));
  const {button,save}=await site(page,{...data,panels,structures:[frame]});
  const view=page.getByLabel('Mounting view');
  await view.selectOption('Transparent');
  const strength=page.getByLabel('Low-edge height (cm)',{exact:true});
  const slider=page.getByLabel('Adjust structure height',{exact:true});
  await slider.scrollIntoViewIfNeeded();
  await expect(strength).toHaveValue('240');
  const box=(await slider.boundingBox())!;
  const canvas=page.getByLabel('Interactive 3D site');
  const read=()=>canvas.evaluate(async(el:HTMLCanvasElement)=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return el.toDataURL();
  });
  const before=await read();
  await page.mouse.move(box.x+.8*box.width,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+.23*box.width,box.y+box.height/2,{steps:6});
  expect((await read())!==before).toBeTruthy();
  await expect(button('Undo')).toBeDisabled();
  await page.mouse.up();
  expect(Number(await strength.inputValue())).toBeLessThan(100);
  await button('Undo').click();
  await expect(strength).toHaveValue('240');
  await expect(button('Undo')).toBeDisabled();
  await strength.fill('32.5');await strength.press('Enter');
  await expect(page.locator('.mount-height')).toContainText('32.5 cm');
  await button('Reset height').click();
  await expect(strength).toHaveValue('240');
  await button('Undo').click();
  await page.getByLabel('Site object').selectOption(panels[0].id);
  await button('2D Layout').click();
  await expect(strength).toHaveValue('32.5');
  await strength.fill('40');await button('Apply properties').click();
  const saved=await save();
  expect(saved.structures[0]).toMatchObject({...frame,clearanceCm:40});
  expect(saved.panels).toEqual(panels);
  expect(saved.strings).toEqual(data.strings);
  await page.reload();
  await button('3D').click();
  await expect(strength).toHaveValue('40');
  await view.selectOption('Supports only');
  await expect(page.locator('.mount-height')).toContainText('40 cm');
});
