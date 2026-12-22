import {simplePolygon,type Region} from '../../../../api/src/drawings/geometry';
import {uid,type Drawing,type Point} from '../model';
import {setFeatures} from './features';
import {distance,traceRoof} from './planCalibration';
import {wallStrip,type PlanItem,type PlanTrace} from './planDetection';

export function setOutline(draft:PlanTrace,roof:Point[]):PlanTrace{
  const items=draft.items.map(item=>{
    if(item.edge==null)return item;
    // A wall stays attached while moving roof corners. Editing the wall itself
    // or changing the number of edges makes the wall independent.
    const {edge,points}=item;
    if(roof.length!==draft.roof.length)return {...item,edge:undefined};
    return {...item,points:wallStrip(roof[edge],roof[(edge+1)%roof.length],distance(points[1],points[2]))};
  });
  return {...draft,roof,items};
}

export function itemName(item:PlanItem,index:number){
  return (item.category??(item.kind==='Parapet'?'Wall':'Obstacle'))+' '+(index+1);
}
export function itemCount(items:PlanItem[]){
  const walls=items.filter(v=>v.kind==='Parapet').length,obs=items.length-walls;
  return walls+' wall'+(walls===1?'':'s')+' · '+obs+' obstacle'+(obs===1?'':'s');
}

export function importProblem(d:Drawing,draft:PlanTrace,scale:number){
  if(draft.items.length+(d.roof.regions?.length??0)>60)return 'Keep at most 60 site features, including existing ones.';
  const shape=traceRoof(draft.roof,scale);
  for(const [i,item] of draft.items.entries()){
    const label=itemName(item,i);
    if(!simplePolygon(item.points)||!traceRoof(item.points,scale))return label+' needs a valid outline with distinct corners.';
    if(!(item.height>0&&item.height<=10000))return 'Enter a height between 0 and 10,000 cm for '+label+'.';
    if(shape&&item.points.some(p=>Math.max(Math.abs(p.x-shape.left),Math.abs(p.y-shape.top))*scale>10000))
      return label+' exceeds the 100 m drawing limit.';
  }
  return '';
}

export function applyPlanObjects(d:Drawing,items:PlanItem[],scale:number,left:number,top:number){
  if(!items.length)return d;
  const regions=d.roof.regions??[];
  const additions:Region[]=items.map(({points,kind,height},index)=>({
    id:uid(),name:itemName(items[index],index+regions.length),kind,height,tilt:0,azimuth:d.roof.loosePanelAzimuth??180,margin:0,
    points:points.map(p=>({x:(p.x-left)*scale,y:(p.y-top)*scale}))
  }));
  return setFeatures(d,additions);
}
