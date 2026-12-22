import assert from 'node:assert/strict';
import {randomUUID as uuid,createHash} from 'node:crypto';

function design(site){
  const panels=Array.from({length:24},(_,i)=>({id:uuid(),x:60+(i%8)*110,y:60+Math.floor(i/8)*210,landscape:false}));
  const inverters=[0,1].map(i=>({id:uuid(),x:1100,y:150+i*250}));
  const combiners=['Separate','Combined'].map((mode,i)=>({id:uuid(),name:'CB-'+i,inputs:2,mode,source:'fixture'}));
  const strings=Array.from({length:4},(_,i)=>({id:uuid(),name:'String '+(i+1),panels:panels.slice(i*6,i*6+6).map(p=>p.id),
    inverter:inverters[i>>1].id,mppt:i<2?i+1:1,combiner:{id:combiners[i>>1].id,input:1+i%2}}));
  const regions=[0,500].map(x=>({id:uuid(),name:'Roof '+x,kind:'Roof face',margin:0,height:300,tilt:10,azimuth:180,
    points:[{x,y:0},{x:x+500,y:0},{x:x+500,y:800},{x,y:800}]}));
  const note=uuid();
  return {site,name:'Handover test',numbering:{prefix:'QA-',start:10,digits:3,order:'Columns'},panels,strings,inverters,roof:{width:1000,height:800,setback:50,regions},
    dimensions:[{id:uuid(),kind:'Distance',anchors:[0,1].map(vertex=>({...regions[0].points[vertex],target:regions[0].id,vertex}))}],
    engineering:{schema:1,revision:1,trackers:[],combiners,equipment:[],conductors:[],routes:[]},
    sheet:{title:'Rooftop generation',company:'Test',author:'Designer',number:'D-01',notes:'Check equipment',
      parts:[{id:note,kind:'Note',name:'Review',detail:'Check access'}],links:[],positions:[{id:note,x:420,y:890}],routes:[]}};
}

// Called against a disposable Compose project only. Exercise the public JSON contract
// and compare the persisted associations instead of inspecting the renderer's input.
export async function checkExports(base,cookie,compose){
  const project=uuid(),site=uuid(),file='files/'+uuid(),drawing=design(site);
  const path='drawings/'+uuid(),out=path+'/exports';
  const request=(key,data,method=data?'PUT':'GET')=>fetch(base+'/'+key,{method,
    headers:{cookie,'content-type':'application/json',connection:'close'},body:JSON.stringify(data)});
  async function call(key,data,method){
    const r=await request(key,data,method);
    const body=await r.json();
    assert.ok(r.ok,key+' '+JSON.stringify(body.error));return body;
  }
  const content='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await call('projects/'+project,{version:0,data:{name:'Test',reference:'QA',client:'',system:'Grid',brief:'',archived:false}});
  await call('locations/'+site,{version:0,project,data:{name:'Roof',address:'',latitude:25,longitude:55,elevation:null,timezone:'',source:'Manual'}});
  const meta=await call(file,{name:'survey.png',content,parent:{kind:'plan',site}});
  await call(path,{version:0,drawing});
  const saved=(await call(path)).drawing;
  assert.equal((await request(out,{format:'handover',version:1})).status,409);
  for(const action of ['In review','Approved'])await call(path+'/revisions',{version:1,action},'POST');
  const formats=['json','dxf','xlsx','report','proposal','pdf','svg','png','handover'];
  for(const format of formats)await call(out,{version:1,format,sheets:format==='pdf'?['physical','wiring','mainRoof','upperRoofs','elevations','routing','sld','panels','bom']:['physical'],
    ...format==='proposal'?{logo:'data:image/png;base64,'+content}:{}});
  await call(path,{version:1,drawing:{...drawing,name:'Later draft'}});
  let jobs;
  for(let i=0;i<100;i++){
    jobs=(await call(out)).items;
    if(jobs.every(j=>j.state!=='running'&&j.state!=='queued'))break;
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert.equal(jobs.length,formats.length);
  for(const job of jobs){
    assert.equal(job.state,'ready',job.name+' '+job.message);
    assert.equal(job.version,1);
    assert.equal(job.manifest.status,'Approved');
    assert.equal(job.progress,100);
    assert.match(job.manifest.imagery,/No third-party/);
    const {url}=await call(out+'/'+job.id+'/link',{},'POST');
    const download=await fetch(new URL(url,base),{headers:{cookie}});
    assert.equal(download.status,200);
    const data=Buffer.from(await download.arrayBuffer());
    assert.equal(createHash('sha256').update(data).digest('hex'),job.sha);
    assert.equal(job.manifest.engineeringStatus,'Preliminary');
    if(job.manifest.format==='xlsx'){
      // Read the delivered workbook, not the payload used to create it.
      const verify=`
from io import BytesIO
from openpyxl import load_workbook
import sys
book=load_workbook(BytesIO(sys.stdin.buffer.read()))
assert book['Panel schedule']['A2'].value=='QA-010'
assert book['Panel schedule']['A3'].value=='QA-013'
assert book['String schedule']['I2'].value=='QA-010 > QA-013 > QA-016 > QA-019 > QA-022 > QA-025'
assert book['Electrical calculations']['B2'].value==294
assert book['String schedule']['C2'].value==3
assert all('Preliminary' in sheet.oddFooter.center.text for sheet in book)
assert any(row[0]=='Clamp' and row[1]==96 and row[3]=='Model estimate' for row in book['Bill of materials'].values)
`;
      compose(['exec','-T','exporter','python','-c',verify],data);
    }
    if(['svg','dxf'].includes(job.manifest.format)){
      assert.match(data.toString(),/QA-013/);
      assert.match(data.toString(),/Preliminary/);
    }
    if(job.manifest.format==='svg')assert.doesNotMatch(data.toString(),/https?:\/\/(?:tile|[^/]+\.tile)\./);
    if(job.manifest.format!=='json')continue;
    const archive=JSON.parse(data);
    assert.equal(archive.checksum,job.manifest.archiveHash);
    assert.deepEqual(archive.drawing,saved);
    assert.equal(archive.attachments[0].sha,meta.sha);
    const preview=await call(out+'/import',{archive,apply:false});
    assert.deepEqual(preview.problems,[]);
    assert.deepEqual([preview.attachments,preview.dimensions,preview.regions,preview.strings],[1,1,2,4]);
    const copy=await call(out+'/import',{archive,apply:true});
    assert.deepEqual((await call('drawings/'+copy.id)).drawing,saved);
    await call(file+'/manage',{action:'delete'});
    assert.match((await call(out+'/import',{archive,apply:false})).problems[0],/Attachment missing/);
    assert.equal((await request(out+'/import',{archive,apply:true})).status,409);
  }
  console.log('Nine export formats, frozen source, content hashes, two roof faces, both combiner modes, SLD notes and attachment checks passed.');
}
