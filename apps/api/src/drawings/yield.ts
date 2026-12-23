import {energyFlow,flowScope,type FlowSettings} from './energy-flow';
import {buildScene,dot,shade,solarPosition,type Location} from './solar';
export type PanelEnergy={id:string;dc:number;lost:number};
export type Weather={ghi:number;diffuse:number;cell:number};
export type Inputs=Location&{flow?:FlowSettings;year:number;source:string;weather:Weather[];loss:number;efficiency:number;gamma:number;ac:number;albedo:number;obstacles:boolean};
export const method='SC-Y1';
export const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function example(ac=10):Inputs{
  return {latitude:25.2,longitude:55.27,timezone:'Asia/Dubai',year:2026,source:'Synthetic monthly example · SC-Y1',
    weather:[4,4.8,5.6,6.2,6.8,7.1,6.7,6.5,6.1,5.4,4.6,3.9].map((ghi,i)=>({ghi,diffuse:25,cell:[32,34,37,40,45,50,52,52,48,42,36,32][i]})),
    loss:12,efficiency:96,gamma:-.35,ac,albedo:.2,obstacles:true};
}
export const scope='Preliminary whole-array estimate · Representative days, isotropic sky, geometric beam shade and a shared AC limit. Excludes terrain, bifacial gain, string mismatch, bypass diodes and dispatch.';
type Study=Parameters<typeof buildScene>[0]&Parameters<typeof energyFlow>[0];
export async function estimate(doc:Study,input:Inputs,pause:()=>Promise<void>=async()=>{},detail?:PanelEnergy[]){
  return calculate(doc,input,pause,detail);
}

// Preview only. Preserve every physical shadow caster, but dispatch power only
// from complete strings. The normal saved simulation still requires full wiring.
export async function connectedPreview(doc:Study,input:Inputs){
  const hosts=new Set(doc.inverters.map(v=>v.id));
  const strings=doc.strings.filter(s=>s.inverter&&hosts.has(s.inverter)&&s.panels.length);
  if(!strings.length)return 0;
  const ids=new Set(strings.flatMap(s=>s.panels));
  const flow={series:true,cables:false,feeder:false,demand:Array<number>(24).fill(0)};
  return (await calculate({...doc,strings},{...input,obstacles:true,flow},async()=>{},undefined,ids)).ac;
}
async function calculate(doc:Study,input:Inputs,pause:()=>Promise<void>,detail?:PanelEnergy[],ids?:Set<string>){
  const all=buildScene(doc);
  const active=ids?all.panels.flatMap((p,i)=>ids.has(p.id)?[i]:[]):undefined;
  const scene=active?{...all,panels:active.map(i=>all.panels[i])}:all;
  const kw=scene.panels.reduce((s,p)=>s+p.watts,0)/1000;
  if(detail)for(const p of scene.panels)detail.push({id:p.id,dc:0,lost:0});
  if(!kw)throw Error('Place at least one module before running analysis.');
  const flow=input.flow?energyFlow(doc,scene,input.flow,input.ac,input.efficiency):undefined;
  const monthly:{month:string;date:string;days:number;ac:number;dc:number;poa:number;clipping:number;shadeLoss:number}[]=[];
  for(const [month,w] of input.weather.entries()){
    const date=input.year+'-'+String(month+1).padStart(2,'0')+'-15';
    const days=new Date(Date.UTC(input.year,month+1,0)).getUTCDate();
    const sun=Array.from({length:24},(_,h)=>({...solarPosition(input,date,h*60+30,scene.north),hour:h}))
      .filter(s=>s.valid&&s.direction.z>0);
    const scale=sun.reduce((s,p)=>s+p.direction.z,0);
    if(!scale&&w.ghi)throw Error(months[month]+' has no representative daylight. Review the location and weather.');
    let ac=0,dc=0,clipping=0,poa=0,shadeLoss=0;
    for(const {direction,hour} of sun){
      const dni=w.ghi*(1-w.diffuse/100)/scale;
      const ghi=w.ghi*direction.z/scale;
      const fractions=shade(all,direction,input.obstacles);
      let raw=0;
      const powers:number[]=[];
      scene.panels.forEach((p,i)=>{
        const beam=dni*Math.max(0,dot(p.normal,direction));
        const sky=ghi*w.diffuse/100*(1+p.normal.z)/2;
        const reflected=ghi*input.albedo*(1-p.normal.z)/2;
        const irradiance=beam+sky+reflected,blocked=beam*fractions[active?active[i]:i];
        poa+=irradiance*p.watts/1000/kw;
        const factor=p.watts/1000*Math.max(0,1+input.gamma/100*(w.cell-25))*(1-input.loss/100);
        const power=(irradiance-blocked)*factor;
        if(detail){detail[i].dc+=power*days;detail[i].lost+=blocked*factor*days;}
        raw+=power;
        if(flow)powers.push(power);
        shadeLoss+=blocked*factor;
      });
      dc+=raw;
      const output=raw*input.efficiency/100;
      const wired=flow?.generate(hour,powers,days);
      ac+=wired?.ac??Math.min(input.ac,output);
      clipping+=wired?.clipping??Math.max(0,output-input.ac);
    }
    flow?.month(days);
    monthly.push({month:months[month],date,days,ac:ac*days,dc:dc*days,poa:poa*days,
      clipping:clipping*days,shadeLoss:shadeLoss*days});
    await pause();
  }
  const sum=(key:'ac'|'dc'|'poa'|'clipping'|'shadeLoss')=>monthly.reduce((s,m)=>s+m[key],0);
  const ac=sum('ac'),poa=sum('poa');
  return {method:flow?'SC-Y2':method,scope:flow?flowScope:scope,...(flow?{flow:flow.result()}:{}),monthly,kw,ac,dc:sum('dc'),poa,clipping:sum('clipping'),shadeLoss:sum('shadeLoss'),
    specific:ac/kw,pr:poa>0?ac/(kw*poa):null,panels:scene.panels.length};
}
export type Result=Awaited<ReturnType<typeof estimate>>;
export type Run={id:string;name:string;archived:boolean;created:string;version:number;inputs:Inputs;result:Result};
