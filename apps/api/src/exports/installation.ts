import {buildScene,wallEdges,type Scene} from '../drawings/solar';
import {mountBays,mountGeometry} from '../drawings/mountGeometry';
import {supportFace} from '../drawings/geometry';
import {dimensions,terminal} from '../drawings/plan-geometry';
import {middle,world} from '../drawings/rotation';
import type {electricalReport} from '../drawings/engineering';
import type {Doc} from './source';

type Takeoff=Pick<Doc,'roof'|'panels'|'structures'|'cableTrays'|'engineering'|'inverters'|'strings'|'ratings'|'equipment'>;
type Entry={item:string;quantity:number|null;unit:string;basis:string;source:string};
type Report=ReturnType<typeof electricalReport>;
const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);

export function quantities(d:Takeoff,e:Report,model=buildScene(d)){
  const items:Entry[]=e.bom.map(b=>{
    const key=b.item.split(' · ')[0];
    const basis=['Module','Inverter','Combiner','AC distribution board'].includes(key)?'Counted':
      key==='DC cable'?'2 × route':key==='AC feeder'?'Feeder conductors':key==='AC branch'?'Phase runs':'Entered';
    return {...b,basis,source:b.source||'Missing'};
  });
  const grouped=new Map<string,Entry>();
  function add(item:string,q:number,unit:string,basis:string,source:string){
    const key=[item,unit,basis,source].join('|');
    const row=grouped.get(key)??{item,quantity:0,unit,basis,source};
    row.quantity=(row.quantity??0)+q;
    grouped.set(key,row);
  }
  const kinds=new Map(d.structures?.map(f=>[f.id,f.kind]));
  const bays=mountBays(model,kinds),surfaces=new Map(model.solids.map(s=>[s.id,s]));
  for(const f of d.structures??[])add('Frame · '+f.kind,1,'ea','Counted','Drawn frames');
  for(const p of model.panels){
    const kind=kinds.get(p.mount??'');
    for(const m of mountGeometry(p,kind,surfaces.get(p.surface??''),bays.get(p.id))){
      const part={clamp:'Clamp',beam:'Beam',brace:'Brace',post:'Post',plate:'Base plate',rail:'Rail'}[m.kind];
      const size=m.depth?' · '+Math.round(m.width*1000)+' × '+Math.round(m.depth*1000)+' mm'+(m.wall?' × '+ +(m.wall*1000).toFixed(2)+' mm wall':''):'';
      const linear=['rail','beam','brace'].includes(m.kind);
      const length=Math.hypot(m.a.x-m.b.x,m.a.y-m.b.y,m.a.z-m.b.z);
      if(linear&&length<1e-6)continue;
      add(part+size,linear?length:1,linear?'m':'ea','Model estimate',kind??'Free modules');
    }
  }
  for(const t of d.cableTrays??[]){
    const path=[t.a,...t.bends??[],t.b];
    const length=path.slice(1).reduce((n,p,i)=>n+distance(p,path[i]),0)/100;
    add('Cable tray · '+t.widthMm+' × '+t.heightMm+' mm',length,'m','Plan length','Centre line, no allowance');
  }
  items.push(...grouped.values());
  if(!e.routes.length&&d.panels.length)items.push({item:'DC cable',quantity:null,unit:'m',basis:'Missing',source:'No documented DC circuit'});
  for(const row of e.routes)if(!row.applied||!row.route?.length)
    items.push({item:row.label,quantity:null,unit:'m',basis:'Missing',source:'Route length or conductor missing'});
  if(d.engineering?.installation?.branches?.length){
    for(const b of e.installation.branches)if(!b.applied?.complete||!b.route?.length)
      items.push({item:b.label,quantity:null,unit:'m',basis:'Missing',source:'Incomplete AC branch sizing'});
    for(const p of e.network.outputs)if(!p.reached)
      items.push({item:p.name,quantity:null,unit:'m',basis:'Missing',source:'AC path incomplete'});
  }else if(d.inverters.length&&!items.some(r=>r.item.startsWith('AC feeder · ')))
    items.push({item:'AC feeder',quantity:null,unit:'m',basis:'Missing',source:'Check feeder and phase inputs'});
  return items.map(row=>({...row,quantity:row.quantity===null?null:+row.quantity.toFixed(3)}));
}

export function levels(d:Takeoff){
  const frames=new Map(d.structures?.map(f=>[f.id,f]));
  const decks=[{id:'deck',name:'Main roof'},...(d.roof.regions??[]).filter(r=>r.kind==='Roof face'&&(r.tilt||r.height||r.detached)).map(r=>({id:r.id,name:r.name}))];
  const panels=d.panels.map(p=>{
    const rect={...p,...dimensions(p)},host=frames.get(p.structureId??'')??rect;
    const center=world(middle(rect),host);
    return {level:supportFace(d.roof,center)?.id??'deck',angle:host.rotationDeg??0,center,
      negative:world(terminal(p,'negative'),host),positive:world(terminal(p,'positive'),host)};
  });
  return {decks,panels};
}

export function elevations(d:Takeoff,model:Scene){
  const grade=model.solids[0].base;
  function face(id:string,edge:number){
    const wall=model.solids.find(s=>s.id===id);
    const segment=wall&&wallEdges(wall)[edge];
    if(!wall||!segment)return;
    return {wall:wall.name,edge:edge+1,length:segment.length,left:segment.a.z-grade,right:segment.b.z-grade,
      base:(wall.bottom?.[edge]??wall.base)-grade,endBase:(wall.bottom?.[(edge+1)%wall.top.length]??wall.base)-grade,
      reverse:segment.normal.x*(segment.b.y-segment.a.y)-segment.normal.y*(segment.b.x-segment.a.x)<0};
  }
  const rows=model.inverters.map((inv,i)=>{
    const m=d.inverters[i].wallMount;
    return {name:inv.name,kind:m?'Surface':'Stand',face:m&&face(m.wallId,m.edge),along:m?.alongM,
      bottom:inv.center.z+.38-grade,width:inv.size.width/100,height:inv.size.height/100,depth:inv.size.depth/100,
      reference:!d.equipment?.cabinet?.widthMm||!d.equipment.cabinet.heightMm||!d.equipment.cabinet.depthMm};
  });
  for(const b of d.engineering?.boards??[]){
    const m=b.mount;
    if(m)rows.push({name:b.name,kind:m.flush?'Flush':'Surface',face:face(m.wallId,m.edge),along:m.along/100,
      bottom:(m.top-m.height)/100,width:m.width/100,height:m.height/100,depth:m.depth/100,reference:false});
  }
  return rows;
}
