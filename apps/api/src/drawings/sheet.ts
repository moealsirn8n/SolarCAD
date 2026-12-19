export const symbols = ['Isolator','Circuit breaker','Fuse','Surge protection','Meter','Distribution board','Grid','Earth','Note'] as const;
export type SymbolKind = typeof symbols[number];
export type SheetPoint = {x:number;y:number};
export type Part = {id:string;kind:SymbolKind;name:string;detail:string};
export type Link = {id:string;from:string;to:string;label:string};
export type Route = {id:string;cable:string;points:SheetPoint[]};
export type Sheet = {
  title:string;company:string;number:string;author:string;notes:string;
  parts:Part[];links:Link[];positions:(SheetPoint & {id:string})[];routes:Route[];
};
import {acFeed,feeds,type Network as Source} from './topology';
export {feedId} from './topology';

// Generated objects always come from the source. Retire annotations on disconnected feeds.
export function reconcile(sheet:Sheet,d:Source):Sheet {
  const manual=new Set(sheet.parts.map(p=>p.id));
  const boards=d.engineering?.boards??[];
  const starts=new Set([...manual,...d.inverters.map(i=>i.id),...boards.map(b=>b.id)]);
  const nodes=new Set([...starts,...d.strings.map(s=>s.id),...d.engineering?.combiners.map(b=>b.id)??[]]);
  const links=sheet.links.filter(l=>starts.has(l.from)&&manual.has(l.to)&&l.from!==l.to);
  const edges=new Set([...links.map(l=>l.id),...feeds(d)]);
  for(const b of boards)for(const a of b.inlets)edges.add(acFeed(b.id,a.inverter));
  return {...sheet,links,positions:sheet.positions.filter(p=>nodes.has(p.id)),routes:sheet.routes.filter(r=>edges.has(r.id))};
}
