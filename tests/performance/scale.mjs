import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cpus,platform} from 'node:os';
import {mailCode} from '../integration/identity.mjs';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const settings={surface:'roof',orientation:'Portrait',mount:'Roof',objective:'Panels',
  gapX:5,gapY:5,edge:0,alternate:false,tilt:0,azimuth:180};

export function scene(count){
  const footprint={widthMm:900,heightMm:1800};
  const panels=Array.from({length:count},(_,i)=>({id:randomUUID(),x:10+i%100*95,
    y:10+Math.floor(i/100)*185,landscape:false,footprint}));
  const strings=Array.from({length:count/50},(_,n)=>({id:randomUUID(),name:'Circuit '+(n+1),
    panels:panels.slice(n*50,n*50+50).map(p=>p.id),inverter:null,mppt:1}));
  return {name:'Performance '+count,roof:{width:10000,height:10000,setback:0},footprint,panels,strings,inverters:[]};
}
async function client(browser,url,mail){
  const ctx=await browser.newContext({baseURL:url,viewport:{width:1600,height:960}});
  const email=randomUUID()+'@example.test',password=randomUUID();
  async function call(path,data,status=200,method=data?'PUT':'GET'){
    const response=await ctx.request.fetch('/api/v1/'+path,{method,data:data??undefined});
    if(response.status()!==status)throw Error(path+' returned '+response.status()+' '+(await response.text()).slice(0,190));
    return response.json();
  }
  const post=(path,data)=>call('auth/'+path,data,201,'POST');
  await post('register',{email,password,name:'Acceptance',organization:'Perf fixture',kind:'Company'});
  await post('verify',{code:await mailCode(mail,email,'verify')});
  await post('login',{email,password});
  return {ctx,call};
}
const summary=samples=>{
  const a=[...samples].sort((a,b)=>a-b);
  const p=n=>+a[Math.ceil(a.length*n)-1].toFixed(1);
  return {n:a.length,p50:p(.50),p95:p(.95)};
};
async function waitFor(read,done){
  for(let attempt=0;attempt<300;attempt++){
    const status=await read();
    if(done(status))return status;
    await pause(100);
  }
  throw Error('Background task timed out');
}
async function measure(samples,task){
  const start=performance.now();
  const result=await task();
  samples.push(performance.now()-start);
  return result;
}

// Invoked only by the isolated Compose acceptance runner.
export async function scale(url,mail){
  const browser=await chromium.launch();
  try{
    console.log('Performance host',platform(),cpus()[0].model,'Chromium',browser.version(),'1600x960');
    const a=await client(browser,url,mail),b=await client(browser,url,mail);
    const own='drawings/'+randomUUID(),other='drawings/'+randomUUID(),sample=scene(100);
    await Promise.all([a.call(own,{version:0,drawing:sample}),b.call(other,{version:0,drawing:sample})]);
    await Promise.all([a.call(other,null,404),b.call(own,null,404)]);
    const save=(c,key)=>c.call(key,{version:1,drawing:sample});
    await Promise.all([save(a,own),save(b,other)]);
    await a.call(own,{version:1,drawing:sample},409);
    const jobs=await Promise.all([[a,own],[b,other]].map(async([c,key])=>{
      const out=key+'/exports';
      await c.call(out,{version:2,format:'json'});
      const {items}=await waitFor(()=>c.call(out),r=>r.items[0]?.state==='ready');
      return items[0].id;
    }));
    assert.notEqual(jobs[0],jobs[1]);
    await b.call(own+'/exports',null,404);
    console.log('Concurrent tenant saves, optimistic conflict and parallel isolated exports passed.');
    for(const count of [100,500,1000,5000]){
      const drawing=scene(count),id=randomUUID(),path='drawings/'+id;
      const samples={save:[],reload:[],open:[],reviewList:[],reviewOpen:[],pan:[],drag:[],planner:[],export:[],heapMiB:[]};
      for(let version=0;version<3;version++){
        await measure(samples.save,()=>a.call(path,{version,drawing}));
        const data=await measure(samples.reload,()=>a.call(path));
        assert.equal(data.drawing.panels.length,count);
        assert.equal(data.drawing.strings.length,count/50);
        const queue=await measure(samples.reviewList,()=>a.call('reviews?latest=1'));
        assert.ok(queue.items.some(item=>item.id===id&&item.version===version+1));
        assert.ok(queue.items.every(item=>!('snapshot' in item)&&!('drawing' in item)));
        const review=await a.ctx.newPage();
        try{
          await measure(samples.reviewOpen,async()=>{
            await review.goto('/designs/'+id+'/revisions?version=1');
            await review.getByRole('heading',{name:'Review · v1',exact:true}).waitFor();
            await review.getByRole('img',{name:'Roof plan · '+count+' modules'}).waitFor();
          });
        }finally{await review.close();}
        const preview=path+'/layout/'+randomUUID();
        await measure(samples.planner,async()=>{
          await a.call(preview,{version:version+1,options:[settings]});
          if(!version)await b.call(preview,null,404);
          const result=await waitFor(()=>a.call(preview),r=>r.state!=='running');
          assert.equal(result.state,'ready');
          await a.call(preview+'/cancel',{});
        });
        const page=await a.ctx.newPage();
        try{
          const plan=page.locator('svg.plan');
          await measure(samples.open,async()=>{
            await page.goto('/designs/'+id+'/layout');
            await plan.locator('[aria-label="Module '+count+'"]').waitFor();
          });
          const cdp=await a.ctx.newCDPSession(page);
          samples.heapMiB.push((await cdp.send('Runtime.getHeapUsage')).usedSize/1048576);
          for(const gesture of ['pan','drag']){
            const panel=plan.locator('[aria-label="Module '+(count-50)+'"]');
            const position=()=>panel.evaluate(node=>{const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
            const times=await position();
            const initialView=await plan.getAttribute('viewBox');
            const button=gesture==='pan'?'middle':'left';
            await page.mouse.move(times.x,times.y);
            await page.mouse.down({button});
            await page.evaluate(()=>{window.frameTimes=[];window.measuring=true;
              requestAnimationFrame(function tick(t){if(window.measuring){window.frameTimes.push(t);requestAnimationFrame(tick);}});
            });
            for(let i=1;i<=14;i++){
              await page.mouse.move(times.x+Math.sin(i*Math.PI/7)*15,times.y);
              if(i===4){
                await pause(60);
                const moved=await position();
                assert.ok(Math.abs(moved.x-times.x)>3,gesture+' did not move the plan object');
                assert.equal(initialView===await plan.getAttribute('viewBox'),gesture==='drag');
              }
            }
            await page.mouse.up({button});
            const frames=await page.evaluate(()=>{window.measuring=false;return window.frameTimes;});
            for(let n=1;n<frames.length;n++)samples[gesture].push(frames[n]-frames[n-1]);
          }
        }finally{await page.close();}
        await measure(samples.export,async()=>{
          const out=path+'/exports';
          const job=await a.call(out,{version:version+1,format:'json'});
          const jobState=r=>r.items.find(x=>x.id===job.id)?.state;
          const result=await waitFor(()=>a.call(out),r=>['ready','failed'].includes(jobState(r)));
          assert.equal(jobState(result),'ready');
        });
      }
      for(const values of Object.values(samples))assert.ok(values.length);
      console.log('Benchmark',count,JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,summary(v)]))));
    }
  }finally{await browser.close();}
}
