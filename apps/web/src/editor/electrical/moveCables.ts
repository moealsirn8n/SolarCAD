import type {Drawing, Point} from '../model';
import {sockets,terminal} from '../../../../api/src/drawings/plan-geometry';
import {cardPort} from './cardGeometry';

const shift=(p:Point,by:Point)=>({x:p.x+by.x,y:p.y+by.y});

// Preserve custom corners. Where the far terminal stays put, extend the last leg into it.
function bends(points:Point[],by:Point,fixed?:Point){
  const next=points.map(p=>shift(p,by));
  const tail=points.at(-1),end=next.at(-1);
  if(fixed&&tail&&end){
    if(tail.x===fixed.x)end.x=fixed.x;
    if(tail.y===fixed.y)end.y=fixed.y;
  }
  return next;
}

export function cablePlan(d:Drawing,ids:Set<string>){
  const byId=new Map(d.panels.map(p=>[p.id,p]));
  const plans=d.strings.map(s=>{
    const ends=(['positive','negative'] as const).flatMap(pole=>{
      const id=s.panels[pole==='positive'?s.panels.length-1:0];
      const points=s[pole];
      const inv=d.inverters.find(v=>v.id===s.inverter);
      const panelMoves=ids.has(id),deviceMoves=!!inv&&ids.has(inv.id);
      if(!points?.length||(!panelMoves&&!deviceMoves))return [];
      const inputs=inv?sockets(d,inv.id):[];
      const row=inputs.findIndex(t=>t.mppt===s.mppt&&t.slot===(s.port??1));
      const port=inv&&row>=0?cardPort(inv,inputs.length,row,pole):undefined;
      return [{pole,points,panelMoves,deviceMoves,port}];
    });
    const links=s.jumpers?.map(j=>{
      const a=ids.has(j.from),b=ids.has(j.to);
      if(!a&&!b)return ()=>j;
      const fixed=a&&b?undefined:terminal(byId.get(a?j.to:j.from)!,a?'negative':'positive');
      return (by:Point)=>({...j,points:a?bends(j.points,by,fixed):bends([...j.points].reverse(),by,fixed).reverse()});
    });
    if(!ends.length&&!links)return ()=>s;
    return (by:Point)=>{
      const next={...s};
      if(links)next.jumpers=links.map(f=>f(by));
      for(const {pole,points,panelMoves,deviceMoves,port} of ends){
        if(panelMoves)next[pole]=bends(points,by,deviceMoves?undefined:port);
        else if(port){
          // Moving only the inverter leaves the route in place up to its entry leg.
          const last=points.at(-1)!;
          next[pole]=[...points.slice(0,-1),{
            x:last.x===port.x?last.x+by.x:last.x,
            y:last.y===port.y?last.y+by.y:last.y
          }];
        }
      }
      return next;
    };
  });
  return (by:Point)=>plans.map(f=>f(by));
}
