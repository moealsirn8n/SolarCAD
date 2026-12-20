import {inverterName} from '../../../../api/src/drawings/inverterName';
import {buildScene} from '../../../../api/src/drawings/solar';
import {panelLabels} from '../../../../api/src/drawings/numbering';
import {feedId,outputId} from '../../../../api/src/drawings/topology';
import {earthFrames} from '../../../../api/src/drawings/passages';
import type {Drawing,Circuit} from '../model';
import {cableSpec} from '../electrical/cableSpecs';
import {defaults} from './cableFit';
import {earthRuns,siteRuns,trunks,routeLength} from './siteWiring';

export const requiredLength=(actual:number,percent=0)=>actual*(1+percent/100);
export const jacketDefaults={positive:'Red',negative:'Black',link:'Black',earth:'Green / yellow'};
export type CableRow={key:string;color?:string;defaultArea:number;name:string;actual:number;from:string;to:string;area:number;kind:keyof typeof jacketDefaults};

export function cableSchedule(d:Drawing){
  const scene=buildScene(d);
  const labels=panelLabels(d.panels,d.numbering);
  const strings=new Map(d.strings.map(s=>[s.id,s]));
  const links=new Map<string,number>();
  const leads:CableRow[]=[],jumpers:CableRow[]=[],outputs:CableRow[]=[];
  function spec(key:string,defaultArea:number){
    const custom=cableSpec(d,key);
    return {key,defaultArea,area:custom?.area??defaultArea,color:custom?.color};
  }
  const fit=d.cableFit??defaults;
  const conductors=new Map(d.engineering?.conductors.map(c=>[c.id,c.area]));
  const overrides=new Map(d.engineering?.routes.map(r=>[r.feed,conductors.get(r.override??'')]));
  const size=(feed:string)=>overrides.get(feed)??fit.area;
  const boxes=new Map(d.engineering?.combiners.map(b=>[b.id,b]));
  const inverter=(id:string|null)=>inverterName(d,id);
  const destination=(s:Circuit)=>inverter(s.inverter)+' / MPPT '+s.mppt+' / Input '+(s.port??1);
  for(const r of siteRuns(d,scene)){
    const s=strings.get(r.id)!,name=s.name,actual=routeLength(r.points),area=size(feedId(s));
    if(r.link){
      const n=(links.get(r.id)??0)+1;
      links.set(r.id,n);
      jumpers.push({name:name+' · Link '+n,actual,...spec(s.id+'/'+r.link.from+'/'+r.link.to,area),kind:'link',
        from:labels.get(r.link.from)+' +',to:labels.get(r.link.to)+' −'});
    }else{
      const pos=r.pole==='positive',sign=pos?' +':' −';
      const box=s.combiner&&boxes.get(s.combiner.id);
      leads.push({name:name+sign,actual,...spec(s.id+'/'+r.pole,area),kind:r.pole,from:labels.get(s.panels[pos?s.panels.length-1:0])+sign,
        to:(box?.position?box.name+' / Input '+s.combiner!.input:destination(s))+sign});
    }
  }
  // Each combined output is drawn once. Its two conductors use that same path.
  const sources=new Map(d.strings.map(s=>[outputId(s,d.engineering),s]));
  for(const r of trunks(d,scene,'')){
    const s=sources.get(r.feed);
    if(!r.feed||!s?.combiner)continue;
    const box=boxes.get(s.combiner.id)!;
    const from=box.name+(box.mode==='Combined'?' / Bus':' / Output '+s.combiner.input);
    for(const kind of ['positive','negative'] as const){
      const sign=kind==='positive'?' +':' −';
      outputs.push({name:r.feedName+sign,actual:routeLength(r.points),...spec('feed/'+r.feed+'/'+kind,size(r.feed)),kind,
        from:from+sign,to:destination(s)+sign});
    }
  }
  const frames=earthFrames(d);
  const earth=earthRuns(d,scene).map((r,i):CableRow=>({name:r.feedName!.replace(/^Earth · /,''),actual:routeLength(r.points),...spec('feed/'+r.feed,fit.earthArea),
    from:frames[i].name,to:frames[i+1]?.name??inverter(fit.inverter!)+' / Earth',kind:'earth'}));
  return {leads,jumpers,outputs,earth};
}

export function cableReport(rows:ReturnType<typeof cableSchedule>,extra:{dc:number;earth:number},colors= jacketDefaults){
  const list=[...rows.leads,...rows.outputs,...rows.jumpers,...rows.earth].map(r=>{
    const percent=extra[r.kind==='earth'?'earth':'dc'];
    return {...r,color:r.color??colors[r.kind],percent,slack:r.actual*percent/100,required:requiredLength(r.actual,percent)};
  }).sort((a,b)=>a.area-b.area||a.color.localeCompare(b.color));
  const groups=new Map<string,typeof list>();
  for(const r of list){
    const key=r.area+' '+r.color;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(r);
  }
  const totals=(items:typeof list)=>items.reduce((out,r)=>({
    count:out.count+1,actual:out.actual+r.actual,slack:out.slack+r.slack,required:out.required+r.required
  }),{count:0,actual:0,slack:0,required:0});
  return {list,groups:[...groups.values()].map(items=>({area:items[0].area,color:items[0].color,...totals(items)})),total:totals(list)};
}
