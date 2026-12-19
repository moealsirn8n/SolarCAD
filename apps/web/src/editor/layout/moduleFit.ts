import {placementIssue,type Roof} from '../../../../api/src/drawings/geometry';
import {panelLimit,SpatialIndex} from '../../../../api/src/drawings/spatial';
import {terminal} from '../../../../api/src/drawings/plan-geometry';
import {bounds,checkEdit,size} from '../cad/cad';
import {roofBox} from '../cad/roofGeometry';
import {dimensions,movesFixedFrame,type Drawing,type Panel,type Point} from '../model';
import {defaults,grid,growRoof,type Slot} from './gridFit';

type Footprint=NonNullable<Drawing['footprint']>;
export type Spacing={gapX:number;gapY:number};
export type FitOptions={spacing?:Spacing;arrange?:boolean;expand?:boolean};
const order=(a:Point,b:Point)=>a.y-b.y||a.x-b.x;
const radius=1e-7;

// Keep manually drawn corners in world coordinates, adjusting the leg attached to a moved terminal.
function reconnect(d:Drawing,panels:Panel[]){
  const before=new Map(d.panels.map(p=>[p.id,p])),after=new Map(panels.map(p=>[p.id,p]));
  function route(points:Point[]|undefined,id:string,pole:'positive'|'negative',tail=false){
    const a=before.get(id),b=after.get(id);
    if(!points?.length||!a||!b||a===b)return points;
    const start=terminal(a,pole),end=terminal(b,pole);
    const i=tail?points.length-1:0,p=points[i];
    const next=points.slice();
    next[i]={x:p.x===start.x?end.x:p.x,y:p.y===start.y?end.y:p.y};
    return next;
  }
  return d.strings.map(s=>({...s,
    positive:route(s.positive,s.panels[s.panels.length-1],'positive'),
    negative:route(s.negative,s.panels[0],'negative'),
    jumpers:s.jumpers?.map(j=>({...j,points:route(route(j.points,j.from,'positive'),j.to,'negative',true)!}))
  }));
}

function refit(d:Drawing,panels:Panel[],roof:Roof,spacing:Spacing){
  const members=new Map<string,Panel[]>();
  for(const p of panels)if(p.structureId){
    if(!members.has(p.structureId))members.set(p.structureId,[]);
    members.get(p.structureId)!.push(p);
  }
  const structures=d.structures?.map(s=>{
    const items=members.get(s.id);
    if(!items?.some(p=>!p.variant))return s;
    const box=bounds(items);
    const columns=Math.min(100,new Set(items.map(p=>p.x)).size);
    return {...s,columns,...spacing,landscape:items.find(p=>!p.variant)!.landscape,
      x:box.x-s.edge,y:box.y-s.edge,w:box.w+2*s.edge,h:box.h+2*s.edge};
  });
  return {...d,panels,roof,structures,strings:reconnect(d,panels)};
}

function fixedProblem(d:Drawing,panels:Panel[]){
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const occupied=new SpatialIndex(d.inverters.map(p=>({...p,...size(p)})));
  for(const p of panels.filter(p=>p.variant))occupied.add({...p,...dimensions(p)});
  for(const p of panels){
    if(p.variant)continue;
    const rect={...p,...dimensions(p)},s=p.structureId&&frames.get(p.structureId);
    if(s&&(p.x<s.x+s.edge-radius||p.y<s.y+s.edge-radius||p.x+rect.w>s.x+s.w-s.edge+radius||p.y+rect.h>s.y+s.h-s.edge+radius))
      return 'The new panel exceeds its mounting frame.';
    if(placementIssue(d.roof,rect))return 'The new panel crosses the roof setback or an exclusion.';
    if(occupied.some(rect,b=>rect.x<b.x+b.w-radius&&rect.x+rect.w>b.x+radius&&rect.y<b.y+b.h-radius&&rect.y+rect.h>b.y+radius))
      return 'The new panels would overlap equipment.';
    occupied.add(rect);
  }
  return '';
}

// Compare two uniform grids with existing individual variants and inverters left in place.
// A proposal always contains the original panel IDs, or the edit is refused in full.
export function moduleFit(d:Drawing,footprint:Footprint,options:FitOptions={}){
  const items=d.panels.filter(p=>!p.variant).sort(order);
  const count=items.length;
  const frameIds=new Set(items.map(p=>p.structureId));
  const frames=d.structures?.filter(s=>frameIds.has(s.id))??[];
  const spacing={
    gapX:frames.length?Math.max(...frames.map(s=>s.gapX)):options.spacing?.gapX??d.roof.gap??10,
    gapY:frames.length?Math.max(...frames.map(s=>s.gapY)):options.spacing?.gapY??d.roof.gap??10
  };
  const {gapX,gapY}=spacing;
  const variants=d.panels.filter(p=>p.variant);
  const free={...d,panels:variants,footprint};
  const box=roofBox(d.roof),margin=d.roof.setback;
  const left=box.left+margin,top=box.top+margin;
  const preferred=items[0]?.landscape??d.roof.landscape??false;
  const columns=count?new Set(items.map(p=>p.x)).size:1;
  const surfaces=d.roof.regions?.filter(f=>f.kind==='Roof face'||f.kind==='Mounting area')??[];
  const surfaceOf=(p:Panel)=>surfaces.find(f=>!placementIssue({...d.roof,boundary:f.points,setback:f.margin},{...p,...dimensions(p)}))?.id;
  const areas=new Set(items.map(surfaceOf));
  const area=areas.size===1?areas.values().next().value:undefined;
  const face=surfaces.find(s=>s.id===area);
  const areaBox=face?roofBox({...d.roof,boundary:face.points}):undefined;
  function available(roof:Roof,landscape:boolean){
    const b=areaBox??roofBox(roof),edge=face?.margin??margin;
    return grid({...free,roof},{...defaults,...spacing,landscape},
      {x:b.left+edge,y:b.top+edge,w:b.width-2*edge,h:b.height-2*edge},true,area).slice(0,panelLimit-variants.length);
  }
  const portrait=available(d.roof,false),landscape=available(d.roof,true);
  const ordered=preferred?[landscape,portrait]:[portrait,landscape];
  const resized=footprint.widthMm!==(d.footprint?.widthMm??1000)||footprint.heightMm!==(d.footprint?.heightMm??2000);
  const fixed=d.panels.map(p=>p.variant||!resized&&p.footprint?p:{...p,footprint});
  const outsideFace=resized&&face&&fixed.some(p=>!p.variant&&
    placementIssue({...d.roof,boundary:face.points,setback:face.margin},{...p,...dimensions(p)}));
  const conflict=outsideFace?'The new panels exceed the mounting area.':resized?fixedProblem(d,fixed):'';
  const arrange=options.arrange??!!conflict;
  // An explicit in-place swap only changes module footprints. Physical clashes
  // remain visible in Validation without rewriting user-authored geometry.
  const warning=options.arrange===false?conflict:'';
  const info={portrait:portrait.length,landscape:landscape.length,spacing,arrange,count,area:face?.name,
    canGrow:!d.roofPlan&&box.rectangle&&!area&&areas.size<=1,capacity:Math.max(portrait.length,landscape.length),
    slots:portrait.length>=landscape.length?portrait:landscape};
  let proposed:Drawing|undefined,problem='',expanded:Roof|undefined;
  function place(roof:Roof,slots:Slot[]){
    const next=new Map(items.map((p,i)=>{
      const {x,y,landscape}=slots[i];
      return [p.id,{...p,x,y,landscape,footprint}];
    }));
    const panels=d.panels.map(p=>next.get(p.id)??p);
    return refit(d,panels,roof,spacing);
  }
  if(resized&&items.some(p=>p.locked))problem='Unlock the affected panels before changing dimensions.';
  else if(!arrange||!count){
    if(conflict&&options.arrange!==false)problem=conflict+' Enable automatic rearrangement to try another layout.';
    else proposed={...d,panels:fixed};
  }else if(areas.size>1||variants.some(p=>p.structureId&&frameIds.has(p.structureId))){
    problem='This array spans different mounting areas or shares a frame with individually assigned panels. Adjust the frames separately.';
  }else{
    const fit=ordered.find(slots=>slots.length>=count);
    if(fit){
      // Keep the original number of columns when possible, even on a much wider roof.
      const pitch=fit[0].w+gapX;
      const origin=areaBox&&face?areaBox.left+face.margin:left;
      const compact=fit.filter(p=>p.x<origin+columns*pitch-radius).slice(0,count);
      const intact=compact.length===count&&compact.every((p,i)=>
        Math.abs(p.x-origin-(i%columns)*pitch)<radius&&
        Math.abs(p.y-compact[0].y-Math.floor(i/columns)*(p.h+gapY))<radius);
      proposed=place(d.roof,intact?compact:fit);
    }else if(info.canGrow){
      const candidates:{roof:Roof;slots:Slot[];area:number}[]=[];
      for(const rotated of [preferred,!preferred]){
        const {w,h}=dimensions({footprint,landscape:rotated});
        const across=Math.max(1,Math.floor((box.width-2*margin+gapX+radius)/(w+gapX)));
        const down=Math.max(1,Math.floor((box.height-2*margin+gapY+radius)/(h+gapY)));
        for(const cols of new Set([columns,across,Math.ceil(count/down)])){
          for(const extra of [0,1]){
            const rows=Math.ceil(count/cols)+extra;
            let roof:Roof;
            try{roof=growRoof(d.roof,left+cols*(w+gapX)-gapX,top+rows*(h+gapY)-gapY);}
            catch{continue;}
            if(roof===d.roof)continue;
            const b=roofBox(roof),area=b.width*b.height;
            if(candidates.some(c=>c.area<=area))continue;
            const slots=available(roof,rotated);
            if(slots.length>=count){candidates.push({roof,slots,area});break;}
          }
        }
      }
      const best=candidates.sort((a,b)=>a.area-b.area)[0];
      if(best){
        expanded=best.roof;
        if(options.expand)proposed=place(best.roof,best.slots);
      }
    }
    if(!proposed)problem=expanded?'Expand the roof to keep all '+count+' panels.':
      'No clear grid fits all '+count+' panels. Check spacing, obstructions and the roof outline.';
  }
  if(proposed){
    proposed.footprint=footprint;
    try{
      if(arrange&&movesFixedFrame(d,proposed))throw Error('Unlock structure positions to rearrange, or turn off Auto-arrange to keep them in place.');
      if(!warning)checkEdit(d,proposed);
    }catch(error){proposed=undefined;problem=(error as Error).message;}
  }
  return {...info,proposed,problem,expanded,warning};
}

export type ModuleFit=ReturnType<typeof moduleFit>;
