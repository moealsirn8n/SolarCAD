import {panelLimit} from '../../../../api/src/drawings/spatial';
import { bounds, rotatePanels, equipment, size } from '../cad/cad';
import { dimensions, uid, type Drawing, type Panel, type Structure } from '../model';

export const mountingKinds=['Roof mount','Fixed tilt','Ground mount','Carport'];

export function frame(d:Drawing, box:Pick<Structure,'x'|'y'|'w'|'h'>):Structure {
  const gap=d.roof.gap??10, landscape=d.roof.landscape??false;
  const columns=Math.max(1,Math.min(100,Math.floor((box.w+gap)/(dimensions({landscape,footprint:d.footprint}).w+gap))));
  let n=1;
  while(d.structures?.some(s=>s.name==='Structure '+n)) n++;
  return {...box,id:uid(),name:'Structure '+n,kind:'Roof mount',tilt:0,azimuth:d.roof.loosePanelAzimuth??180,
    columns,gapX:gap,gapY:gap,edge:0,landscape,panelsLocked:true};
}

export function mount(d:Drawing,s:Structure,items:Panel[]=[]):Drawing {
  return {...d,structures:[...d.structures??[],s],panels:!items.length?d.panels:d.panels.map(p=>items.includes(p)?{...p,structureId:s.id}:p)};
}

export function updateFrame(d:Drawing,s:Structure):Drawing {
  return {...d,structures:d.structures?.map(f=>f.id===s.id?s:f)};
}

export function fitFrame(d:Drawing,s:Structure,items:Panel[]) {
  const b=bounds(items), e=s.edge;
  return updateFrame(d,{...s,x:b.x-e,y:b.y-e,w:b.w+2*e,h:b.h+2*e});
}

export function layoutFrame(d:Drawing,s:Structure,items:Panel[],addRows:number) {
  const variant=items[0]?.variant;
  if(items.some(p=>p.variant?.id!==variant?.id||p.variant?.version!==variant?.version))throw Error('Reflow one module revision at a time.');
  const footprint=items[0]?.footprint??d.footprint;
  const {w,h}=dimensions({...s,footprint});
  const count=addRows*s.columns;
  if(count+d.panels.length>panelLimit) throw Error('This row count exceeds the '+panelLimit+' module drawing limit.');
  const ordered=[...items].sort((a,b)=>a.y-b.y||a.x-b.x);
  const slots=new Map(ordered.map((p,i)=>[p.id,i]));
  function place(p:Panel,i:number) {
    return {...p,landscape:s.landscape,x:s.x+s.edge+i%s.columns*(w+s.gapX),
      y:s.y+s.edge+Math.floor(i/s.columns)*(h+s.gapY)};
  }
  const panels=d.panels.map(p=>slots.has(p.id)?place(p,slots.get(p.id)!):p);
  for(let i=0;i<count;i++) panels.push(place({id:uid(),variant,footprint,structureId:s.id,x:0,y:0,landscape:s.landscape},items.length+i));
  const members=panels.filter(p=>p.structureId===s.id);
  const b=bounds(members);
  return updateFrame({...d,panels},{...s,w:Math.max(s.w,b.w+2*s.edge),h:Math.max(s.h,b.h+2*s.edge)});
}

export function turnFrame(d:Drawing,s:Structure,items:Panel[],direction:1|-1=1) {
  // Rotate around the frame centre, even when the array is off-centre.
  const turned=items.length?rotatePanels(d,items,direction):d;
  const b=items.length?bounds(items):s;
  const dx=s.x+s.w/2-b.x-b.w/2,dy=s.y+s.h/2-b.y-b.h/2;
  const panels=turned.panels.map(p=>p.structureId===s.id?{...p,x:p.x+dx+direction*dy,y:p.y+dy-direction*dx}:p);
  return updateFrame({...d,panels},{...s,x:s.x+(s.w-s.h)/2,y:s.y+(s.h-s.w)/2,w:s.h,h:s.w,
    landscape:!s.landscape,columns:Math.min(100,Math.max(1,Math.ceil(items.length/s.columns))),
    gapX:s.gapY,gapY:s.gapX,azimuth:(s.azimuth+360+direction*90)%360});
}


export function duplicateFrame(d:Drawing,s:Structure,items:Panel[]) {
  const obstacles=[...d.structures??[],...equipment(d).map(p=>({...p,...size(p)}))];
  const b=items.length?bounds(items):s;
  const left=Math.min(b.x,s.x),top=Math.min(b.y,s.y);
  const w=Math.max(b.x+b.w,s.x+s.w)-left,h=Math.max(b.y+b.h,s.y+s.h)-top;
  for(let n=1;n<=obstacles.length+1;n++) {
    const dx=n*(w+10),dy=n*(h+10);
    for(const [x,y] of [[dx,0],[0,dy],[-dx,0],[0,-dy]]) {
      if(Math.abs(s.x+x)>10000||Math.abs(s.y+y)>10000)continue;
      if(obstacles.some(r=>left+x<r.x+r.w && left+x+w>r.x && top+y<r.y+r.h && top+y+h>r.y))continue;
      const copy={...s,id:uid(),positionLocked:undefined,panelsLocked:true,name:s.name.slice(0,55)+' copy',x:s.x+x,y:s.y+y};
      const groups=new Map<string,string>();
      const clones=items.map(p=>{
        if(p.group&&!groups.has(p.group))groups.set(p.group,uid());
        return {...p,id:uid(),group:p.group?groups.get(p.group):undefined,structureId:copy.id,x:p.x+x,y:p.y+y,locked:false};
      });
      return {drawing:mount({...d,panels:[...d.panels,...clones]},copy),ids:[copy.id]};
    }
  }
  throw Error('No free space for a structure copy within the drawing limits.');
}
