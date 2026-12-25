import {test,expect,type Page} from './authenticated';
import {randomUUID} from 'node:crypto';

async function rooftop(page:Page,wall=false){
  await page.setViewportSize({width:1520,height:920});
  const path='/api/v1/drawings/'+randomUUID();
  const structures=[80,570].map((x,i)=>({id:randomUUID(),kind:'Carport',name:'Rack '+(i+1),x,y:100+30*i,w:410,h:320,
    tilt:15,azimuth:180,clearanceCm:80,columns:2,edge:0,gapX:10,gapY:10,landscape:true,panelsLocked:true}));
  const panels=structures.flatMap(s=>Array.from({length:6},(_,i)=>({id:randomUUID(),x:s.x+i%2*210,y:s.y+Math.floor(i/2)*110,
    landscape:true,structureId:s.id,inclination:{reverse:i===2,tilt:15}})));
  const strings=[{id:randomUUID(),name:'East',panels:panels.slice(0,6).map(p=>p.id),inverter:null,mppt:1}];
  const drawing={name:'Whole structure',roof:{width:1200,height:950,setback:25,
    ...(wall&&{regions:[{id:randomUUID(),kind:'Parapet',name:'DEWA wall',height:250,margin:0,tilt:0,azimuth:180,
      points:[{x:100,y:550},{x:600,y:800},{x:590,y:820},{x:90,y:570}]}]})},panels,structures,strings,inverters:[]};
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

test('3D post labels focus the height controls and the shift preserves the chosen tilt',async({page})=>{
  const {button,field,save,drawing}=await rooftop(page);
  await button('Rack 1').click();
  await button('3D').click();
  await field('Select structure').selectOption({label:'Rack 1'});
  await button('One structure').click();
  const mode=page.locator('.column-editor select');
  await mode.selectOption('tilt');
  await field('Front (cm)').fill('55');
  await field('Tilt (°)').fill('10');
  await button('Apply column heights').click();
  await button('Front 55 cm').click();
  const low=field('Short column (cm)');
  await expect(low).toBeFocused();
  await mode.selectOption('shift');
  await field('Change in height (cm)').fill('10');
  await button('Apply column heights').click();
  await expect(low).toHaveValue('65');
  await expect(field('Full structure tilt (°)')).toHaveValue('10');
  await button('Undo').click();
  await expect(low).toHaveValue('55');
  await button('Redo').click();
  await expect(low).toHaveValue('65');
  expect((await save()).strings).toEqual(drawing.strings);
});

test('apply tilt, facing and position lock to separate structures, then reload',async({page})=>{
  const {drawing,button,field,save}=await rooftop(page);
  await button('Rack 1').click();
  await button('One structure').click();
  const angle=field('Full structure tilt (°)');
  await angle.fill('10');await angle.press('Enter');
  await button('Rack 2').click({modifiers:['Control']});
  await expect(angle).toHaveAttribute('placeholder','Mixed');
  await expect(angle).toHaveValue('');
  await button('One structure').click();
  await button('Lock position').click();
  await angle.fill('18.5');await button('Back').click();
  await expect(button('Back')).toHaveAttribute('aria-pressed','true');
  await button('Undo').click();
  await expect(angle).toHaveValue('');
  await button('Redo').click();
  await expect(angle).toHaveValue('18.5');
  await button('3D').click();
  await field('Select structure').selectOption({label:'All 2 frames'});
  await expect(button('Unlock position')).toBeVisible();
  await button('Front').click();
  await expect(button('Front')).toHaveAttribute('aria-pressed','true');
  await angle.fill('21');await angle.press('Enter');
  const saved=await save();
  expect(saved.structures).toHaveLength(2);
  for(const s of drawing.structures){
    expect(saved.structures.find((f:{id:string})=>f.id===s.id)).toMatchObject({...s,positionLocked:true,plane:'front',tilt:21});
  }
  expect(saved.strings).toEqual(drawing.strings);
  await page.reload();
  await field('Select structure').selectOption({label:'All 2 frames'});
  await expect(button('Unlock position')).toBeVisible();
  await expect(angle).toHaveValue('21');
  await button('Unlock position').click();
  await expect(button('Lock position')).toBeVisible();
});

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
  const rows=field('Row tilt across frames (°)');
  await rows.fill('8');await button('Front').click();
  await expect(rows).toHaveValue('8');
  await expect(button('Front')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.assembly-caption')).toContainText('3 frames');
  await button('Undo').click();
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

test('3D applies independent planes and column heights across different spans in one edit each',async({page})=>{
  await page.setViewportSize({width:1520,height:920});
  const path='/api/v1/drawings/'+randomUUID();
  const structures=[6,6,3,3].map((rows,i)=>({
    id:randomUUID(),name:'Frame '+(i+1),kind:'Roof mount',x:60+i%2*520,y:i<2?60:800,w:410,h:rows*110-10,
    tilt:0,azimuth:180,clearanceCm:60+i*5,columns:2,edge:0,gapX:10,gapY:10,landscape:true,panelsLocked:true,
    ...(i===1?{plane:'back'}:{})
  }));
  const panels=structures.flatMap(s=>Array.from({length:(s.h+10)/110*2},(_,i)=>({
    id:randomUUID(),x:s.x+i%2*210,y:s.y+Math.floor(i/2)*110,landscape:true,structureId:s.id
  })));
  const strings=structures.map((s,i)=>({id:randomUUID(),name:'String '+(i+1),
    panels:panels.filter(p=>p.structureId===s.id).map(p=>p.id),inverter:null,mppt:1}));
  const drawing={name:'Independent frames',roof:{width:1100,height:1250,setback:25},structures,panels,strings,inverters:[]};
  expect((await page.request.put(path,{data:{version:0,drawing}})).status()).toBe(200);
  await page.goto('/designs/'+path.split('/').at(-1)+'/3d');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  const frames=field('Select structure'),short=field('Short column (cm)'),long=field('Long column (cm)');
  const canvas=field('Interactive 3D site');
  await expect(canvas).toBeVisible();
  await button('Top').click();
  await button('Perspective').click();
  await button('Box select').click();
  const box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+box.width*.06,box.y+box.height*.05);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.48,box.y+box.height*.95,{steps:4});
  await page.mouse.up();
  await expect(page.locator('.assembly-caption')).toContainText('2 frames');
  await button('One structure').click();
  await short.fill('55');await long.fill('80');
  await button('Apply column heights').click();
  await expect(page.locator('.column-editor summary')).toContainText('55–80 cm');
  await frames.selectOption({label:'Frame 2'});
  await expect(short).toHaveValue('58.3');
  await frames.selectOption({label:'Frame 4'});
  await expect(button('One structure')).toBeEnabled();
  await button('Undo').click();
  await button('Undo').click();
  await frames.selectOption({label:'All 4 frames'});
  await expect(page.locator('.assembly-caption')).toContainText('36 panels');
  await button('One structure').click();
  await expect(button('One structure')).toHaveAttribute('aria-pressed','true');
  await expect(short).toHaveAttribute('placeholder','Mixed');
  await expect(long).toHaveAttribute('placeholder','Mixed');
  await short.fill('75');await long.fill('400');
  await button('Apply column heights').click();
  await expect(page.locator('.column-editor [role=alert]')).toContainText('Frame 3');
  await expect(page.locator('.column-editor summary')).toContainText('Mixed heights');
  await long.fill('100');
  await button('Apply column heights').click();
  await expect(page.locator('.column-editor summary')).toContainText('75–100 cm');
  await button('Undo').click();
  await expect(short).toHaveAttribute('placeholder','Mixed');
  await button('Undo').click();
  await expect(button('One structure')).toBeEnabled();
  await expect(button('Undo')).toBeDisabled();
  await button('Redo').click();
  await button('Redo').click();
  await expect(short).toHaveValue('75');
  await button('Save drawing').click();
  await expect(page.getByText('Saved · v2')).toBeVisible();
  const saved=(await (await page.request.get(path)).json()).drawing;
  expect(saved.strings).toEqual(strings);
  expect(saved.panels).toEqual(panels);
  expect(saved.structures).toHaveLength(4);
  for(const [i,s] of structures.entries()){
    expect(saved.structures[i]).toMatchObject({id:s.id,x:s.x,y:s.y,name:s.name,plane:i===1?'back':'front'});
    expect(saved.structures[i].tilt).toBeCloseTo(Math.asin(25/(s.h-42))*180/Math.PI,4);
  }
  await page.reload();
  for(const s of structures){
    await frames.selectOption({label:s.name});
    await expect(short).toHaveValue('75');
    await expect(long).toHaveValue('100');
  }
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
  await expect(button('Rack 2')).toBeVisible();
  await expect(button('One structure')).toHaveAttribute('aria-pressed','true');
  await button('Undo').click();
  await button('Merge frames').click();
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

for(const view of ['2D','3D'])test(view+' drag a structure, snap its row and column and pull a wall or aisle dimension',async({page})=>{
  const {button,field,save,drawing}=await rooftop(page);
  let scale:number,origin:{x:number;y:number};
  async function calibrate(){
    if(view==='3D'){
      const b=(await field('Interactive 3D site').boundingBox())!;
      scale=Math.min(b.width,b.height)/Math.hypot(1200,950,106)/1.04;
      origin={x:b.x+b.width/2-600*scale,y:b.y+b.height/2-475*scale};
    }else{
      const matrix=await field('Interactive roof plan').evaluate(el=>{
        const m=(el as SVGSVGElement).getScreenCTM()!;
        return {x:m.e,y:m.f,scale:m.a};
      });
      origin=matrix;scale=matrix.scale;
    }
  }
  if(view==='3D'){
    await button('3D').click();
    await expect(field('Interactive 3D site')).toBeVisible();
    await button('Top').click();
    await button('Perspective').click();
    await expect(button('Orthographic')).toBeVisible();
  }
  await calibrate();
  const gap=(name:string)=>page.locator('.frame-dimensions [aria-label="Rack 2 · '+name+'"]');
  const guides=page.locator('[data-frame-snap]');
  const aisle=gap('Left gap to Rack 1'),top=gap('Top gap to Roof edge');
  async function drag(x:number,y:number,dx:number,dy:number){
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx*scale,y+dy*scale,{steps:6});
    await expect(page.locator('.frame-dimensions[data-dragging=true]')).toBeVisible();
  }
  async function grip(item:ReturnType<typeof gap>,dx:number,dy:number){
    const box=(await item.boundingBox())!;
    await drag(box.x+box.width/2,box.y+box.height/2,dx,dy);
  }
  const move=(x:number,y:number,dx:number,dy:number)=>drag(origin.x+x*scale,origin.y+y*scale,dx,dy);
  if(view==='3D')await field('Select structure').selectOption({label:'Rack 2'});
  else await button('Rack 2').click();
  await button('Lock position').click();
  await page.mouse.move(origin.x+670*scale,origin.y+180*scale);
  await page.mouse.down();
  await page.mouse.move(origin.x+700*scale,origin.y+230*scale,{steps:5});
  await page.mouse.up();
  await expect(top.locator('text')).toHaveText('1300 mm');
  await expect(aisle.locator('text')).toHaveText('800 mm');
  await expect(top).not.toHaveAttribute('role','button');
  await button('Unlock position').click();
  await move(670,180,0,-25);
  await expect(guides).toHaveAttribute('data-frame-snap','y');
  await expect(top.locator('text')).toHaveText('1000 mm');
  await page.mouse.up();
  await expect(guides).toHaveCount(0);
  await expect(aisle.locator('text')).toHaveText('800 mm');
  await grip(aisle,40,70);
  await expect(aisle.locator('text')).toHaveText('1200 mm');
  await expect(top.locator('text')).toHaveText('1000 mm');
  await page.mouse.up();
  await expect(aisle.locator('text')).toHaveText('1200 mm');
  await grip(top,15,50);
  await expect(top.locator('text')).toHaveText('1500 mm');
  await page.keyboard.press('Escape');await page.mouse.up();
  await expect(top.locator('text')).toHaveText('1000 mm');
  await grip(top,0,-90);
  await expect(page.locator('.blocked').filter({hasText:'setback'})).toBeVisible();
  await page.mouse.up();
  await expect(top.locator('text')).toHaveText('1000 mm');
  // A rejected drop displays a notice, resizing the plan viewport.
  await calibrate();
  await move(710,150,-525,405);
  await expect(guides).toHaveAttribute('data-frame-snap','x');
  await expect(gap('Left gap to Roof edge').locator('text')).toHaveText('800 mm');
  await page.mouse.up();
  await button('Undo').click();
  await expect(aisle.locator('text')).toHaveText('1200 mm');
  await page.keyboard.down('Alt');
  await grip(top,0,10);
  await expect(guides).toHaveCount(0);
  await page.mouse.up();await page.keyboard.up('Alt');
  const saved=await save();
  expect(saved.structures[1].x).toBe(610);
  expect(saved.structures[1].y).toBeCloseTo(110,-1);
  expect(saved.panels[6].y).toBe(saved.structures[1].y);
  expect(saved.panels[6].x).toBe(610);
  expect(saved.strings).toEqual(drawing.strings);
});

test('custom carport posts follow all four low edges and persist',async({page})=>{
  const {drawing,button,field,save}=await rooftop(page);
  await button('Rack 1').click();
  await button('One structure').click();
  await button('Tilt toward top edge').click();
  await page.getByText('Support columns · Auto').click();
  await button('Apply post layout').click();
  await expect(page.locator('.post-plan circle')).toHaveCount(8);
  const dot=page.locator('.post-plan circle').first();
  await dot.scrollIntoViewIfNeeded();
  const box=(await dot.boundingBox())!;
  await page.mouse.move(box.x+6,box.y+6);
  await page.mouse.down();
  await page.mouse.move(box.x+20,box.y+6,{steps:4});
  await page.mouse.up();
  await expect(field('Left (cm)')).not.toHaveValue('41');
  await field('Left (cm)').fill('35');
  await button('Update post').click();
  await button('3D').click();
  await field('Select structure').selectOption({label:'Rack 1'});
  for(const edge of ['right','bottom','left','top']){
    await button('Tilt toward '+edge+' edge').click();
    await expect(button('Tilt toward '+edge+' edge')).toHaveAttribute('aria-pressed','true');
    await field('Short column (cm)').fill('270');
    await field('Long column (cm)').fill('300');
    await button('Apply column heights').click();
    await expect(page.getByText('8 columns · 270–300 cm')).toBeVisible();
  }
  const saved=await save();
  const frame=saved.structures.find((s:{id:string})=>s.id===drawing.structures[0].id);
  expect(frame.azimuth).toBe(0);
  expect(frame.postLayout).toMatchObject({front:'top',frontCount:4});
  expect(frame.postLayout.posts).toHaveLength(8);
  expect(frame.postLayout.posts[0]).toMatchObject({widthMm:80,depthMm:80,x:35/410});
  expect(saved.panels.map(({id,x,y}:any)=>[id,x,y])).toEqual(drawing.panels.map(p=>[p.id,p.x,p.y]));
  await page.reload();
  await field('Select structure').selectOption({label:'Rack 1'});
  await expect(page.getByText('Support columns · 8')).toBeVisible();
});

test('rotate a whole frame in 2D and 3D while retaining the local low edge',async({page})=>{
  const {drawing,button,field,save}=await rooftop(page);
  await button('Rack 1').click();
  await button('One structure').click();
  await field('Structure rotation (°)').fill('-45');
  await button('Rotate frame').click();
  await expect(field('Structure rotation (°)')).toHaveValue('315');
  await expect(page.locator('[data-object="'+drawing.panels[0].id+'"]').first()).toHaveAttribute('transform',/^rotate\(315 /);
  await expect(button('Tilt toward bottom edge')).toHaveAttribute('aria-pressed','true');
  await button('3D').click();
  await field('Select structure').selectOption({label:'Rack 1'});
  await field('Structure rotation (°)').fill('28.5');
  await button('Rotate frame').click();
  await expect(page.getByText('Panel facing · 208.5° SW true')).toBeVisible();
  const saved=await save();
  expect(saved.structures.find((s:{name:string})=>s.name==='Rack 1')).toMatchObject({rotationDeg:28.5,azimuth:208.5,tilt:15});
  expect(saved.strings).toEqual(drawing.strings);
});

for(const mode of ['2D','3D'])test(mode+' rotation handle previews, cancels and snaps parallel to a wall',async({page})=>{
  const {button,field,save}=await rooftop(page,true);
  await button('Rack 1').click();
  await button('One structure').click();
  if(mode==='3D'){
    await button('3D').click();
    await field('Select structure').selectOption({label:'Rack 1'});
    await button('Top').click();
  }
  const handle=field('Drag to rotate structure');
  const angle=field('Live structure angle');
  async function drag(){
    await expect(handle).toBeVisible();
    await handle.hover();
    const box=(await handle.boundingBox())!;
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await expect(angle).toBeVisible();
    const pivot=await handle.evaluate(node=>{
      const line=node.parentElement!.parentElement!.querySelector('line')!;
      const pos=new DOMPoint(line.x1.baseVal.value,line.y1.baseVal.value).matrixTransform(line.getScreenCTM()!);
      return {x:pos.x,y:pos.y};
    });
    const a=28*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=x-pivot.x,dy=y-pivot.y;
    await page.mouse.move(pivot.x+dx*c-dy*s,pivot.y+dx*s+dy*c,{steps:6});
  }
  await page.keyboard.down('Alt');
  await drag();
  await expect(angle).not.toContainText('DEWA wall');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(field('Structure rotation (°)')).toHaveValue('0');
  await drag();
  await expect(angle).toContainText('26.57° · ∥ DEWA wall');
  await page.mouse.up();
  await expect(angle).toHaveCount(0);
  await button('Undo').click();
  await expect(field('Structure rotation (°)')).toHaveValue('0');
  await button('Redo').click();
  const frame=(await save()).structures.find((s:{name:string})=>s.name==='Rack 1');
  expect(frame.rotationDeg).toBeCloseTo(Math.atan(.5)*180/Math.PI,6);
  expect(frame.azimuth).toBeCloseTo(180+frame.rotationDeg,6);
});

test('search tools in plan and start and cancel a single module transfer in 3D',async({page})=>{
  const {drawing,field,button}=await rooftop(page);
  await button('Command').click();
  const search=field('CAD command');
  await search.fill('bru sel');
  await expect(page.locator('.cad-results button').first()).toHaveText('Brush select');
  await search.press('Escape');
  await button('3D').click();
  await page.locator('select').filter({hasText:'Select an object'}).selectOption(drawing.panels[0].id);
  await search.fill('atta fra');
  await search.press('Enter');
  await expect(button('Cancel attach')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('Attach to frame')).toBeVisible();
});
