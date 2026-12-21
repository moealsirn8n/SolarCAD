import {test,expect} from './authenticated';
import {randomUUID} from 'node:crypto';
import {alignBoards,boardDefaults} from '../../apps/api/src/drawings/boardMount';
import {siteSolids,locateMount} from '../../apps/api/src/drawings/solar';
import {acFeed,earthFeed,newEngineering} from '../../apps/api/src/drawings/topology';
import {cabinetPaths} from '../../apps/api/src/drawings/plan-geometry';

test('villa inverter, side wall Solar and Meter DBs and a separate Main DB keep independent routes',async({page})=>{
  await page.setViewportSize({width:1620,height:980});
  page.setDefaultTimeout(6000);
  const path='/api/v1/drawings/'+randomUUID();
  const wall=(name:string,x:number,y:number,w:number,h:number)=>({
    name,id:randomUUID(),kind:'Parapet' as const,height:240,tilt:0,azimuth:180,margin:0,
    points:[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
  });
  const side=wall('Side wall',1300,0,20,1450),front=wall('Front wall',0,1450,1320,20);
  const roof={width:1000,height:800,buildingHeightM:5,setback:20,regions:[side,front]};
  const wallMount={wallId:'deck',edge:1,alongM:4,heightM:1.2};
  const {x,y}=locateMount(siteSolids(roof),wallMount)!;
  const inv={id:randomUUID(),name:'Inverter',x,y,wallMount};
  const base={ways:1,source:'',position:{x:0,y:0}};
  const cable={containment:'Underground sleeve' as const,depthCm:40,area:25},earth={...cable,area:16};
  const solar={...base,id:randomUUID(),name:'Solar DB-1',role:'Solar DB' as const,
    mount:{...boardDefaults,wallId:side.id,edge:3,along:400},inlets:[{inverter:inv.id,way:1,cable,earth}]};
  const meter={...base,id:randomUUID(),name:'Meter DB',role:'Meter DB' as const,
    mount:{...solar.mount,along:280},inlets:[],upstream:solar.id,cable,earth};
  const main={...base,id:randomUUID(),name:'Main DB-1',role:'Main DB' as const,
    mount:{...boardDefaults,wallId:front.id,edge:0,along:540},inlets:[],upstream:meter.id,cable,earth};
  const runs=[acFeed,earthFeed].flatMap((feed,n)=>[
    {feed:feed(solar.id,inv.id),points:[{x:1190+n*6,y:400},{x:1190+n*6,y:1050}]},
    {feed:feed(main.id,meter.id),points:[{x:1100,y:1170+n*6},{x:620,y:1360+n*6}]}
  ]);
  const engineering=alignBoards(roof,{...newEngineering(),boards:[solar,meter,main],runs});
  const drawing={name:'Villa and compound walls',roof,inverters:[inv],engineering,strings:[],panels:[]};
  const initial=await page.request.put(path,{data:{version:0,drawing}});
  expect(initial.status(),await initial.text()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/layout');
  const workspace=page.getByRole('combobox',{name:'Designer workspace'});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const choose=(name:string)=>page.locator('.project-tree').getByRole('button',{name,exact:true}).click();
  async function save(){
    const done=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(path));
    await button('Save drawing').click();
    const response=await done;
    expect(response.status(),await response.text()).toBe(200);
    return (await (await page.request.get(path)).json()).drawing;
  }
  async function drag(selector:ReturnType<typeof field>,dx:number,dy:number,offsetX=0){
    const pos=(await selector.boundingBox())!;
    await page.mouse.move(pos.x+pos.width/2+offsetX,pos.y+pos.height/2);
    await page.mouse.down();
    await page.mouse.move(pos.x+pos.width/2+offsetX+dx,pos.y+pos.height/2+dy,{steps:5});
    await expect(page.locator('.installation-readout')).toBeVisible();
    await page.mouse.up();
  }
  await workspace.selectOption('Advanced');
  await choose('Meter DB');
  await expect(field('Elevation wall')).toHaveValue(side.id);
  await expect(page.locator('[data-installation]')).toHaveCount(2);
  await expect(page.locator('[data-feed]')).not.toHaveCount(0);
  await expect(page.getByText('Current horizontal gap 60 cm')).toBeVisible();
  const link=page.locator('.route-links button').filter({hasText:'Main DB-1'});
  await expect(link).toContainText(/Front wall.*AC .* m.*Earth .* m/);
  await link.click();
  await expect(field('Elevation wall')).toHaveValue(front.id);
  await expect(page.locator('[data-installation]')).toHaveCount(1);
  await expect(button('Place left')).toHaveCount(0);
  await button('Face device in 3D').click();
  const slide=button('Slide equipment on wall');
  await expect(slide).toBeVisible();
  await expect(slide).toHaveCSS('position','absolute');
  await drag(slide,62,0);
  const after=await save();
  expect(after.engineering.boards[2].mount.along).not.toBe(main.mount.along);
  expect(after.engineering.boards[2].mount.wallId).toBe(front.id);
  expect(after.engineering.boards.slice(0,2)).toEqual(engineering.boards!.slice(0,2));
  expect(after.inverters[0].wallMount).toEqual(wallMount);
  expect(after.engineering.runs).toEqual(runs);
  const mains=(d:typeof drawing)=>cabinetPaths(d).filter(f=>f.cabinet===main.id).map(f=>f.points.at(-1));
  expect(mains(after)[0]).not.toEqual(mains(drawing)[0]);
  expect(mains(after)[1]).not.toEqual(mains(drawing)[1]);
  await choose('Solar DB-1');
  await expect(field('Elevation wall')).toHaveValue(side.id);
  await page.locator('.route-links button').filter({hasText:'Inverter'}).click();
  await expect(field('Elevation wall')).toHaveValue('deck');
  await button('Face device in 3D').click();
  await expect(slide).toBeVisible();
  // Pick the case itself. An intervening compound wall would block this hit.
  await drag(field("Interactive 3D site"),48,0,36);
  const shifted=await save();
  expect(shifted.inverters[0].wallMount.alongM).not.toBe(wallMount.alongM);
  expect(shifted.engineering.boards).toEqual(after.engineering.boards);
  expect(shifted.engineering.runs).toEqual(runs);
  await button('Electrical Design').click();
  await button('Wall elevation').click();
  await expect(field('Equipment on wall')).toBeVisible();
  await page.getByRole('combobox',{name:'Find mounted equipment'}).selectOption(solar.id);
  await expect(field('Elevation wall')).toHaveValue(side.id);
  await expect(field('Equipment on wall').locator('[data-installation]')).toHaveCount(2);
  const db=page.locator('[data-cabinet="'+solar.id+'"] rect').first();
  await expect(db).toBeVisible();
  await drag(db,0,-27);
  const plan=await save();
  expect(plan.engineering.boards[0].mount.along).not.toBe(solar.mount.along);
  expect(plan.engineering.boards.slice(1)).toEqual(after.engineering.boards.slice(1));
  expect(plan.engineering.runs).toEqual(runs);
  const card=page.locator('[data-inverter-card] text').first();
  await drag(card,0,-23);
  const moved=await save();
  expect(moved.inverters[0].wallMount.alongM).not.toBe(shifted.inverters[0].wallMount.alongM);
  expect(moved.engineering.boards).toEqual(plan.engineering.boards);
  expect(moved.engineering.runs).toEqual(runs);
  await button('Wall elevation').click();
  await button('Lock position').click();
  const locked=await save();
  expect(locked.inverters[0].locked).toBe(true);
  await page.reload();
  await expect(workspace).toHaveValue('Classic');
});

test('Classic and Advanced share wall equipment, routes and elevation dimensions',async({page})=>{
  await page.setViewportSize({width:1620,height:980});
  page.setDefaultTimeout(5200);
  await page.goto('/');
  const workspace=page.getByRole('combobox',{name:'Designer workspace'});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(workspace).toHaveValue('Classic');
  await button('3D').click();
  await button('3D Studio').click();
  await field('Building height (m)').fill('5');
  await button('Set building height').click();
  await button('2D Layout').last().click();
  const card=page.locator('[data-inverter-card]').first();
  await card.locator('text').first().click({force:true});
  await page.getByRole('combobox',{name:'Wall side',exact:true}).selectOption('2');
  await field('Distance along wall (m)').fill('2');
  await button('Mount on wall').click();
  await button('Electrical Design').click();
  const plan=field('Interactive roof plan');
  const cabinet=page.getByRole('region',{name:'Boards and combiners'});
  for(const role of ['Solar DB','Meter DB','Main DB']){
    await button('+ '+role).click();
    await plan.click({position:{x:370,y:230}});
    if(role==='Solar DB')await button('Connect inverter').click();
    await cabinet.getByText('DB wall mounting',{exact:true}).click();
    await page.getByRole('combobox',{name:'DB wall face',exact:true}).selectOption('2');
    await page.getByRole('combobox',{name:'Place beside',exact:true}).selectOption({index:role==='Solar DB'?1:role==='Meter DB'?1:2});
    await button('Attach DB to wall').click();
    await expect(button('Update DB mount')).toBeVisible();
  }
  await workspace.selectOption('Advanced');
  const elevation=field('Equipment on wall');
  await expect(elevation.locator('[data-installation]')).toHaveCount(4);
  await expect(page.getByLabel('Interactive 3D site',{exact:true})).toBeVisible();
  await expect(elevation.locator('[data-feed]')).not.toHaveCount(0);
  const main=field('Main DB-1 on wall');
  const pos=await main.boundingBox();
  await page.mouse.move(pos!.x+pos!.width/2,pos!.y+pos!.height/2);
  await page.mouse.down();
  await page.mouse.move(pos!.x+pos!.width/2,pos!.y+pos!.height/2-10,{steps:4});
  await expect(page.locator('.installation-readout')).toBeVisible();
  await page.mouse.up();
  await expect(field('Top above ground (cm)')).not.toHaveValue('180');
  await button('Edit top of Main DB-1').click();
  await elevation.locator('..').getByLabel('Top (cm)').fill('192');
  await elevation.locator('..').getByRole('button',{name:'Apply',exact:true}).click();
  await expect(field('Top above ground (cm)')).toHaveValue('192');
  await button('Lock position').click();
  await expect(button('Unlock position')).toBeVisible();
  await button('Unlock position').click();
  await page.locator('.project-tree').getByRole('button',{name:'INV-1',exact:true}).click();
  const tools=page.getByRole('region',{name:'Wall position'});
  await tools.getByLabel('Relative gap (cm)').fill('110');
  await button('Place right').click();
  await expect(tools.getByText('Current horizontal gap 110 cm')).toBeVisible();
  await tools.getByRole('button',{name:'Align top',exact:true}).click();
  await expect(tools.getByText('Top 180 cm · Bottom 98 cm')).toBeVisible();
  await page.locator('.project-tree').getByRole('button',{name:'Main DB-1',exact:true}).click();
  const download=page.waitForEvent('download');
  await button('Export SVG').click();
  expect((await download).suggestedFilename()).toMatch(/\.svg$/);
  await workspace.selectOption('Classic');
  await expect(elevation).toHaveCount(0);
  await expect(field('Top above ground (cm)')).toHaveValue('192');
  const done=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/v1/drawings/'));
  await button('Save drawing').click();
  const response=await done;
  expect(response.status(),await response.text()).toBe(200);
  const {drawing}=await (await page.request.get(response.url())).json();
  expect(drawing.engineering.boards[2].mount.top).toBe(192);
  expect(drawing.engineering.boards[0].inlets[0].inverter).toBe(drawing.inverters[0].id);
});
