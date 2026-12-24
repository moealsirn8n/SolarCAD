import {inverterName} from './inverterName';
import {feedId,type Sheet,type Part,type Link} from './sheet';
type Drawing=ReturnType<typeof import('./validation').validateSave>['drawing'];
type Point={x:number;y:number};
import {electricalReport} from './engineering';
import {feederText} from './plan-geometry';
import {acFeed,earthFeed,outputId} from './topology';
import {sizing} from './sizing';

export type Block=Point & Omit<Part,'kind'> & {kind:Part['kind']|'PV string'|'Inverter'|'Combiner';source:boolean;warning?:boolean;height?:number};
export type Wire=Link & {source:boolean;points:Point[];cable:string;offset?:number;startOffset?:number};
export const W=252,H=108;
export function blankSheet(d:Drawing):Sheet {
  return {title:d.name,company:'',author:'',number:'SLD-01',notes:'',parts:[],links:[],routes:[],positions:[]};
}

export function sourceReport(d:Drawing){
  const report=sizing(d);
  return {report,engineering:electricalReport(d,report)};
}
export function diagram(d:Drawing,sheet:Sheet,{report,engineering}=sourceReport(d)) {
  const shift=engineering.combiners.some(b=>b.used||b.position)?502:0;
  const outputs=new Set<string>();
  const blocks:Block[]=[];
  const wires:Wire[]=[];
  const positions=new Map(sheet.positions.map(p=>[p.id,p]));
  const routes=new Map(sheet.routes.map(p=>[p.id,p]));
  function block(b:Block){blocks.push({...b,...positions.get(b.id)});}
  function wire(l:Link,source:boolean,description=''){
    const r=routes.get(l.id);
    const edge=engineering.network.legs.find(f=>f.id===l.id);
    const sizing=engineering.routes.find(f=>f.id===l.id)??engineering.installation.branches.find(f=>f.id===l.id);
    const spec=d.engineering?.conductors.find(c=>c.id===sizing?.applied?.conductor);
    const cable=spec&&sizing?.route?.length?spec.material+' '+spec.area+' mm² · '+sizing.route.length+' m':'';
    const tags=d.engineering?.equipment.filter(a=>edge?.devices.includes(a.id)).map(a=>a.name)??[];
    const label=tags.length?l.label+' · '+tags[0]+(tags.length>1?' +'+(tags.length-1):''):l.label;
    wires.push({...l,label,source,points:r?.points??[],cable:r?.cable||description||cable});
  }
  let y=118;
  function string(row:typeof report.rows[number]){
    const {s,n,power,voc,vmp,issues}=row;
    block({id:s.id,kind:'PV string',name:s.name,source:true,x:52,y,
      detail:n?n+' modules · '+Number(power.toFixed(3))+' kWp\nVoc '+Number(voc.toFixed(2))+' V · Vmp '+Number(vmp.toFixed(2))+' V':'Empty string',
      warning:!n||!s.inverter||issues.length>0});
    if(s.inverter){
      const label=inverterName(d,row.inv)+' / MPPT '+s.mppt+(s.port?' P'+s.port:'');
      const out=outputId(s,d.engineering);
      if(s.combiner&&out){
        const id=s.combiner.id;
        wire({id:feedId(s),from:s.id,to:id,label:'IN '+s.combiner.input},true);
        if(!outputs.has(out)){
          const box=engineering.combiners.find(b=>b.id===id)!;
          wire({id:out,from:id,to:s.inverter,label:(box.mode==='Combined'?'BUS':'OUT '+s.combiner.input)+' · '+label},true);
          outputs.add(out);
        }
      }else wire({id:feedId(s),from:s.id,to:s.inverter,label},true);
    }
    y+=148;
  }
  report.inverters.forEach((inv,i)=>{
    const start=y;
    const rows=report.rows.filter(r=>r.inv===i).sort((a,b)=>a.s.mppt-b.s.mppt);
    rows.sort((a,b)=>(a.s.combiner?.id??'').localeCompare(b.s.combiner?.id??'')||(a.s.combiner?.input??0)-(b.s.combiner?.input??0));
    rows.forEach(string);
    for(const box of engineering.combiners){
      const first=rows.findIndex(r=>r.s.combiner?.id===box.id);
      const height=box.mode==='Separate'?Math.max(H,box.used*62):H;
      if(first>=0)block({id:box.id,kind:'Combiner',source:true,name:box.name,x:554,height,y:start+148*(first+(box.used-1)/2)-(height-H)/2,
        detail:box.mode+' · '+box.used+' / '+box.inputs+' inputs\nOutput Isc '+box.isc.toFixed(2)+' A'});
    }
    if(!rows.length)y+=148;
    block({id:inv.id,kind:'Inverter',name:inv.name,x:554+shift,y:(start+y-148)/2,source:true,
      detail:report.r.acKw+' kW AC · '+Number(inv.power.toFixed(3))+' kWp DC\n'+inv.inputs.filter(t=>t.group.length).length+' / '+inv.inputs.length+' MPPT used · '+inv.ratio.toFixed(2)+' DC/AC',
      warning:!rows.length||!!report.r.maxKw&&inv.power>report.r.maxKw});
    y+=26;
  });
  report.rows.filter(row=>row.inv<0).forEach(string);
  const columns=new Map(d.inverters.map(v=>[v.id,0]));
  for(const b of engineering.combiners)if(b.position&&!b.used){
    block({id:b.id,name:b.name,kind:'Combiner',source:true,x:554,y,warning:true,detail:b.mode+' · 0 / '+b.inputs+' inputs'});
    y+=148;
  }
  const boardY=[118,118,118,118];
  let lastBoard=0;
  for(const b of engineering.boards){
    const col=b.role==='Meter DB'?2:b.role==='Main DB'?3:1;
    lastBoard=Math.max(lastBoard,col);
    const height=Math.max(H,b.used*(b.role==='Solar DB'?92:48));
    const breaker=b.role==='Solar DB'||b.role==='Main DB'?'Solar CB '+(b.solarBreaker??'—')+' A':(b.volts??'—')+' V';
    block({id:b.id,kind:'Distribution board',name:b.name,x:1056+shift+(col-1)*502,y:boardY[col],source:true,height,warning:!b.used,
      detail:(b.role??'AC')+' · '+b.used+' / '+b.ways+' ways · '+b.kw+' kW\n'+breaker+' · Board '+(b.amps??'—')+' A'});
    columns.set(b.id,col);
    boardY[col]+=height+40;
    if(b.upstream){
      wire({id:acFeed(b.id,b.upstream),from:b.upstream,to:b.id,label:'AC'},true,feederText(b.cable));
      wire({id:earthFeed(b.id,b.upstream),from:b.upstream,to:b.id,label:'PE · Earth'},true,feederText(b.earth));
    }
    for(const a of [...b.inlets].sort((x,y)=>x.way-y.way)){
      wire({id:acFeed(b.id,a.inverter),from:a.inverter,to:b.id,label:'AC · Way '+a.way},true,feederText(a.cable));
      if(b.role==='Solar DB')wire({id:earthFeed(b.id,a.inverter),from:a.inverter,to:b.id,label:'PE · Earth'},true,feederText(a.earth));
    }
  }
  // Assign downstream columns from the inverter outward, including disconnected symbols.
  for(let i=0;i<sheet.parts.length;i++){
    const prior=columns.size;
    for(const l of sheet.links)if(columns.has(l.from)&&!columns.has(l.to))columns.set(l.to,columns.get(l.from)!+1);
    if(columns.size===prior)break;
  }
  const counts=new Map<number,number>();
  for(const part of sheet.parts){
    const col=Math.min(6,Math.max(lastBoard+1,columns.get(part.id)??1));
    const n=counts.get(col)??0;
    counts.set(col,n+1);
    block({...part,source:false,x:1056+shift+(col-1)*502,y:118+n*148});
  }
  sheet.links.forEach(l=>wire(l,false));
  for(const b of blocks.filter(b=>b.source&&b.kind!=='PV string')){
    const incoming=wires.filter(w=>w.source&&w.to===b.id);
    const spread=(b.height??H)-36;
    incoming.forEach((w,i)=>{w.offset=incoming.length<2?0:spread*(i/(incoming.length-1)-.5);});
    const outgoing=wires.filter(w=>w.source&&w.from===b.id);
    outgoing.forEach((w,i)=>{w.startOffset=outgoing.length<2?0:spread*(i/(outgoing.length-1)-.5);});
  }
  const all=[...blocks.map(b=>({x:b.x+W,y:b.y+(b.height??H)})),...wires.flatMap(l=>l.points)];
  const width=Math.max(900,...all.map(p=>p.x+60));
  const footer=Math.max(410,...all.map(p=>p.y+62));
  const notes=sheet.notes.split('\n').flatMap(line=>line.match(/.{1,85}/gu)??['']);
  if(d.panels.length||d.inverters.length){
    const pin=(x?:{label:string;version:number})=>x?x.label+' R'+x.version:d.ratings?'Manual - unverified':'Reference example';
    for(const name of new Set(d.panels.map(p=>pin(p.variant??d.equipment?.module))))notes.push('PV · '+name);
    if(d.inverters.length)notes.push('Inverter · '+pin(d.equipment?.inverter));
  }
  if(d.engineering){
    notes.push('SC-E1 · Basis R'+d.engineering.revision+' · '+engineering.findings.length+' findings · Screening only');
    if(d.engineering.equipment.length)notes.push('Equipment schedule · Connections require separate review');
    for(const a of d.engineering.equipment){
      const capacity=a.capacity?a.capacity+(a.kind==='Transformer'?' kVA':a.kind==='Battery'?' kWh':' kW'):'';
      const label=[a.quantity+' × '+a.kind,a.name,a.volts?a.volts+' V':'',a.amps?a.amps+' A':'',capacity].filter(Boolean).join(' · ');
      const branch=engineering.network.legs.find(leg=>leg.devices.includes(a.id));
      if(branch)notes.push('Circuit · '+branch.label);
      notes.push(...(label.match(/.{1,70}/gu)??[]));
    }
  }
  return {blocks,wires,width,footer,notes,height:footer+165+Math.max(0,notes.length-3)*16,report:{...report,findings:engineering.findings}};
}
export function pathPoints(blocks:Block[],wire:Wire) {
  const a=blocks.find(b=>b.id===wire.from)!,b=blocks.find(b=>b.id===wire.to)!;
  const right=a.x<=b.x;
  const port=wire.offset??0;
  const start={x:a.x+(right?W:0),y:a.y+(a.height??H)/2+(wire.startOffset??0)};
  const end={x:b.x+(right?0:W),y:b.y+(b.height??H)/2+port};
  if(wire.points.length)return [start,...wire.points,end];
  if(Math.abs(a.x-b.x)<W+40){
    const x=Math.max(a.x,b.x)+W+32;
    return [{x:a.x+W,y:start.y},{x,y:start.y},{x,y:end.y},{x:b.x+W,y:end.y}];
  }
  const inset=wire.id.startsWith('ac/pe/')?54:36;
  const x=end.x+(right?-inset:inset);
  return [start,{x,y:start.y},{x,y:end.y},end];
}
export function lineCenter(points:Point[]){
  const a=points[0],b=points[1];
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
}
