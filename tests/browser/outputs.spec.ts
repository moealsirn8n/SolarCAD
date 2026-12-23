import {randomUUID} from 'node:crypto';
import {test,expect} from './authenticated';

test('follow a diagram, inspect shade, compare saved layouts and review a drawing set',async({page},info)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1540,height:945});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const shot=(n:number)=>page.screenshot({path:info.outputPath('outputs-'+n+'.png')});
  const id=randomUUID(),path='/api/v1/drawings/'+id,inv=randomUUID(),frame=randomUUID();
  const panels=Array.from({length:12},(_,i)=>({id:randomUUID(),x:60+i%6*110,y:i<6?60:270,landscape:false,structureId:frame}));
  const drawing={name:'Garden villa',roof:{width:1000,height:800,setback:30,regions:[{
    name:'Screen wall',kind:'Obstacle',id:randomUUID(),points:[{x:30,y:530},{x:840,y:530},{x:840,y:580},{x:30,y:580}],
    margin:0,height:500,azimuth:180,tilt:0}]},
    structures:[{id:frame,name:'Rack',kind:'Roof',x:55,y:55,w:660,h:420,tilt:0,azimuth:180,columns:6,gapX:10,gapY:10,edge:5,landscape:false,panelsLocked:false}],
    panels,inverters:[{id:inv,x:810,y:280}],strings:[{id:randomUUID(),name:'String 1',inverter:inv,mppt:1,panels:panels.map(p=>p.id)}]};
  const save=async(version:number)=>{
    const r=await page.request.put(path,{data:{drawing,version}});
    expect(r.status(),await r.text()).toBe(200);
    await page.goto('/designs/'+id+'/layout');
  };
  await save(0);
  await button('Single-line Diagram').click();
  await page.locator('[data-part="'+inv+'"]').click();
  await expect(button('Locate in 3D')).toBeVisible();
  await shot(1);
  await button('Locate in 3D').click();
  await expect(page.getByLabel('Interactive 3D site')).toBeVisible();
  await button('Fit site').first().click();
  await page.getByLabel('Sun date').fill('2026-12-15');
  await button('Shade map').click();
  const shade=page.getByRole('region',{name:'Shade sources'});
  await expect(shade).toContainText('Screen wall');
  await shade.getByRole('button',{name:/Screen wall/}).click();
  await expect(shade.getByRole('combobox')).toBeVisible();
  await shot(2);
  await button('Single-line Diagram').click();
  await page.locator('[data-part][aria-label="String 1"]').click();
  await expect(button('Locate in 2D')).toBeVisible();
  await page.locator('[data-wire]').first().click();
  await expect(page.locator('.sheet-locate')).toBeVisible();
  await button('Locate in 2D').click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await button('Analysis').click();
  await button('Run simulation').click();
  await expect(page.locator('.sun-chart')).toBeVisible();
  drawing.structures[0].tilt=15;
  drawing.inverters[0].x=755;
  drawing.inverters[0].y=80;
  drawing.roof.regions[0].points.forEach(p=>p.y+=140);
  await save(1);
  await button('Analysis').click();
  await page.getByLabel('Run name',{exact:true}).fill('Tilted array');
  await button('Run simulation').click();
  const compare=page.getByRole('region',{name:'Layout comparison'});
  await expect(compare).toContainText('15°');
  await expect(compare.getByText('0°',{exact:true})).toBeVisible();
  await shot(3);
  await button('2D Layout').click();
  await button('All tools').click();
  await button('View').click();
  await button('Compare runs').click();
  await expect(compare).toContainText('15°');
  await button('2D Layout').click();
  await button('Output').click();
  await button('Compare revisions').click();
  await expect(page.getByRole('button',{name:/Moved · 2/})).toBeVisible();
  await shot(4);
  for(const [name,panel] of [['Export readiness',/^Review findings/],['Bill of quantities',/^Bill of quantities$/]] as const){
    await button('2D Layout').click();
    await button('Output').click();
    await button(name).click();
    await expect(page.locator('.output-review').getByRole('button',{name:panel,pressed:true})).toBeVisible();
  }
  await button('2D Layout').click();
  await button('Output').click();
  await button('Installation set').click();
  await expect(page.getByLabel('Equipment elevations',{exact:true})).toBeChecked();
  await expect(page.getByLabel('Upper roofs · one per level')).not.toBeChecked();
  await shot(5);
  await button('Bill of quantities').click();
  await expect(page.locator('.output-review')).toContainText('Clamp');
  await shot(6);
  await button('Generate PDF').click();
  const job=page.locator('.export-center aside article').filter({hasText:'Drawing set'});
  await expect(job).toContainText('ready',{timeout:20000});
  await job.getByText('Preview',{exact:true}).click();
  await expect(page.getByLabel('Report preview')).toBeVisible();
  await button('Next page').click();
  await expect(page.getByText(/Page 2 of/)).toBeVisible();
  await expect(page.getByLabel('Report preview')).toBeVisible();
  await shot(7);
  await button('Close preview').click();
  await page.getByLabel('Source revision').selectOption('1');
  await expect(page.locator('.output-review')).toContainText('Older revision');
});
