import {acFeed,feedId,outputId,newEngineering,type Engineering} from './topology';
import {delta,type Finding,type Sizing,type sizing} from './sizing';

type Board=NonNullable<Engineering['boards']>[number];
type Device=Engineering['equipment'][number];
type Leg={id:string;side:'AC'|'DC';label:string;strings:string[];inverters:string[];devices:string[]};
export type PathTrace={id:string;name:string;modules:number;kw:number;input?:string;inverter?:string;
  legs:string[];boards:string[];stop:string;reached:boolean};
export function deviceSide(a:Pick<Device,'kind'|'circuit'>){
  if(a.kind==='DC isolator')return 'DC';
  if(a.kind==='AC protection'||a.kind==='Transformer')return 'AC';
  if(['Optimizer','Battery','Mounting structure'].includes(a.kind))return;
  return a.circuit;
}

// Stable feed IDs are shared with cabinet runs, conductor schedules and the diagram.
// Only explicit connections count. Proximity, board names and drawn lines never create links.
export function electricalPaths(engineering:Engineering|undefined,base:Sizing){
  const e=engineering??newEngineering(),boards=e.boards??[];
  const issues:Finding[]=[],legs=new Map<string,Leg>(),paths:PathTrace[]=[];
  const boundary=e.delivery??'Main DB';
  function leg(id:string,side:Leg['side'],label:string,inverter:string,strings:string[]){
    let edge=legs.get(id);
    if(!edge){
      edge={id,side,label,strings:[],inverters:[],devices:[]};
      legs.set(id,edge);
    }
    if(!edge.inverters.includes(inverter))edge.inverters.push(inverter);
    for(const s of strings)if(!edge.strings.includes(s))edge.strings.push(s);
    return id;
  }
  const outputs=base.inverters.map(v=>{
    const rows=base.rows.filter(r=>r.s.inverter===v.id&&r.n);
    const ids=rows.map(r=>r.s.id);
    const chain:Board[]=[],edges:string[]=[];
    let next=boards.find(b=>b.inlets.some(a=>a.inverter===v.id));
    let source=v.id,label=v.name;
    while(next&&!chain.includes(next)){
      const way=next.inlets.find(a=>a.inverter===v.id)?.way;
      edges.push(leg(acFeed(next.id,source),'AC',label+' → '+next.name+(way?' · way '+way:''),v.id,ids));
      chain.push(next);
      source=next.id;label=next.name;
      next=boards.find(b=>b.upstream===source);
    }
    const reached=chain.some(b=>(b.role??'Solar DB')===boundary);
    const stop=chain.at(-1)?.name??v.name;
    if(!reached)issues.push({level:e.delivery?'Limit':'Missing',severity:e.delivery?'Error':'Not verified',strings:ids,stringId:ids[0],
      text:v.name+' · '+(chain.length?'AC path stops at '+stop:'AC output unconnected')+' · '+boundary+' not reached.',
      source:e.delivery?'Drawing AC destination':'Trace to Main DB by default',
      fix:'Connect the next board in Electrical Design or set the intended AC destination in Trace circuits.'});
    return {id:v.id,name:v.name,legs:edges,boards:chain.map(b=>b.name),reached,stop,strings:ids};
  });
  for(const {s,n,inv,power} of base.rows){
    const out=outputs[inv];
    if(!out||!s.inverter||!n){
      paths.push({id:s.id,name:s.name,modules:n,kw:power,legs:[],boards:[],stop:n?'No PV input':'Empty string',reached:false});
      continue;
    }
    const input=out.name+' / MPPT '+s.mppt+' / '+String.fromCharCode(64+s.mppt)+(s.port??1);
    const box=e.combiners.find(b=>b.id===s.combiner?.id);
    const first=leg(feedId(s),'DC',s.name+' → '+(box?box.name+' · IN '+s.combiner!.input:input),s.inverter,[s.id]);
    const edges=[first],after=outputId(s,e);
    if(box&&after)edges.push(leg(after,'DC',box.name+(box.mode==='Combined'?' · BUS':' · OUT '+s.combiner!.input)+' → '+input,s.inverter,[s.id]));
    paths.push({id:s.id,name:s.name,modules:n,kw:power,input,inverter:s.inverter,legs:[...edges,...out.legs],
      boards:out.boards,stop:out.stop,reached:out.reached});
  }
  for(const a of e.equipment)if(a.feed){
    const edge=legs.get(a.feed),side=deviceSide(a);
    if(!edge||!side||side!=='AC/DC'&&side!==edge.side){
      issues.push({level:'Limit',severity:'Error',text:a.name+' · '+(!edge?'Assigned circuit no longer exists.':'Device does not match this '+edge.side+' circuit.'),
        strings:edge?.strings,source:'Equipment schedule',fix:'Review the device assignment. Select the correct circuit or return it to the unassigned schedule.'});
    }else edge.devices.push(a.id);
  }
  for(const b of boards){
    if(!outputs.some(out=>out.legs.some(key=>key.startsWith('ac/'+b.id+'/'))))
      issues.push({level:'Missing',text:b.name+' · No path from an inverter.',fix:'Check the upstream connection in Electrical Design.'});
  }
  if(e.delivery&&(base.capacity.free.length||paths.some(p=>!p.input)||!paths.length))
    issues.push({level:'Limit',severity:'Error',source:'Drawing AC destination',
      strings:paths.filter(p=>!p.input).map(p=>p.id),text:'Incomplete PV circuits · '+base.capacity.free.length+' unassigned panels and '+paths.filter(p=>!p.input).length+' open strings.',
      fix:'Complete the PV connections before issuing a design with a declared AC destination.'});
  const reached=paths.filter(p=>p.reached);
  const atDestination=reached.reduce((sum,p)=>sum+p.kw,0);
  return {boundary,declared:!!e.delivery,atDestination,panels:reached.reduce((n,p)=>n+p.modules,0),
    paths,outputs,legs:[...legs.values()],issues};
}

export function acCompatibility(eq:Parameters<typeof sizing>[0]['equipment'],e:Engineering):Finding[]{
  if(!eq?.inverter)return [];
  const findings:Finding[]=[];
  const source=eq.inverter.label+' R'+eq.inverter.version+(eq.ruleSource?' · '+eq.ruleSource:'');
  const fix='Verify inverter output and project AC settings. Select compatible equipment or correct the AC basis.';
  const phases=eq.acPhase==='Single-phase'?1:eq.acPhase==='Three-phase'?3:undefined;
  if(phases&&e.phases&&phases!==e.phases)findings.push({level:'Limit',severity:'Error',source,fix,
    ...delta(e.phases,phases,'phases'),text:source+' · Inverter output does not match the project phase count.'});
  if(e.acV)for(const [limit,low] of [[eq.acMinV,true],[eq.acMaxV,false]] as const){
    if(limit&&(low?e.acV<limit:e.acV>limit))findings.push({level:'Limit',severity:'Error',source,fix,...delta(e.acV,limit,'V'),
      text:source+' · Project AC '+e.acV+' V '+(low?'below':'above')+' output limit '+limit+' V.'});
  }
  if(!phases||!e.phases||!e.acV||!eq.acMinV||!eq.acMaxV)
    findings.push({level:'Missing',source,text:'AC compatibility · Confirm inverter phases, AC range and project line voltage.',fix});
  return findings;
}
