import type {Doc,Alternative} from './optimize';
import type {Proposal,Slot} from '../layout-types';

export function frameGroups(p:Pick<Proposal,'options'|'slots'>){
  const groups=new Map<string,Slot[]>();
  for(const slot of p.slots){
    const key=[slot.area,slot.landscape,slot.secondary,p.options.mount==='East-west'?slot.y:''].join(':');
    const group=groups.get(key)??[];group.push(slot);groups.set(key,group);
  }
  return groups;
}

// One placement routine for shadow geometry, connection previews and the saved version.
// Panels are grouped by frame, so keep a map back to the original preview slots.
export function placement(d:Pick<Doc,'structures'|'footprint'|'roof'>,p:Pick<Proposal,'options'|'slots'>,alt:Alternative|undefined,uid:()=>string){
  const o=p.options,structures:NonNullable<Doc['structures']>=[],panels:Doc['panels']=[];
  const order=new Map<Slot,number>();
  const groups=frameGroups(p);
  for(const group of groups.values()){
    const first=group[0],area=d.roof.regions?.find(a=>a.id===first.area);
    const x=Math.min(...group.map(s=>s.x)),y=Math.min(...group.map(s=>s.y));
    const frame=uid(),east=o.mount==='East-west',side=first.row%2;
    const label=(area?.name??o.mount).slice(0,40);
    structures.push({id:frame,name:label+' · '+((d.structures?.length??0)+structures.length+1),kind:o.mount,x,y,clearanceCm:o.clearanceCm,
      w:Math.max(...group.map(s=>s.x+s.w))-x,h:Math.max(...group.map(s=>s.y+s.h))-y,
      columns:Math.min(100,new Set(group.map(s=>s.x)).size),gapX:o.gapX,gapY:o.gapY,edge:0,landscape:first.landscape,panelsLocked:true,
      tilt:o.mount==='Pitched roof'?area?.tilt??o.tilt:o.tilt,azimuth:east?(side?270:90):o.mount==='Pitched roof'?area?.azimuth??o.azimuth:o.azimuth});
    for(const s of group){
      order.set(s,panels.length);
      panels.push({id:uid(),x:s.x,y:s.y,landscape:s.landscape,flipped:o.alternate&&s.row%2===1,
      structureId:frame,variant:s.secondary?alt!.variant:undefined,footprint:s.secondary?{widthMm:alt!.widthMm,heightMm:alt!.heightMm}:d.footprint});
    }
  }
  return {panels,structures,order};
}
