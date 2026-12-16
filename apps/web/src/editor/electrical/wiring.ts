import { uid, type Circuit, type Drawing, type Panel, type Point } from '../model';

export const wireTools=['Connect + / −','Quick connect','Route +','Route −','Drag cables'] as const;
export type WireTool=typeof wireTools[number];
export type Pole='positive'|'negative';
export const poles:Pole[]=['negative','positive'];
export type Contact={id:string;pole:Pole};
export const symbol=(pole:Pole)=>pole==='positive'?'+':'−';

export {terminal,port,sockets,lead,jumper} from '../../../../api/src/drawings/plan-geometry';
export function newCircuit(strings:Circuit[],panels:string[]):Circuit {
  let n=1;
  while(strings.some(s=>s.name==='String '+n))n++;
  return {id:uid(),name:'String '+n,panels,inverter:null,mppt:1};
}
export const owner=(d:Drawing,id:string)=>d.strings.find(s=>s.panels.includes(id));
export function freeEnd(d:Drawing,a:Contact) {
  const s=owner(d,a.id);
  return !s || s.panels[a.pole==='positive'?s.panels.length-1:0]===a.id;
}
export function join(d:Drawing,a:Contact,b:Contact) {
  if(a.pole===b.pole)throw Error('Choose opposite polarities to connect modules.');
  const [first,last]=a.pole==='positive'?[a,b]:[b,a];
  const left=owner(d,first.id),right=owner(d,last.id);
  if(first.id===last.id || (left&&left===right))throw Error('A string cannot loop back on itself.');
  if(!freeEnd(d,a)||!freeEnd(d,b))throw Error('That terminal is already linked. Choose a free string end.');
  if(left?.inverter&&right?.inverter)throw Error('Disconnect one inverter input before joining two assigned strings.');
  const base=left?.inverter?left:right?.inverter?right:left??right??newCircuit(d.strings,[]);
  const circuit={...base,panels:[...left?.panels??[first.id],...right?.panels??[last.id]]};
  const strings=d.strings.filter(s=>s===base || (s!==left&&s!==right));
  return {circuit,strings:strings.includes(base)?strings.map(s=>s===base?circuit:s):[...strings,circuit]};
}

export function snake(panels:Panel[],vertical:boolean) {
  const main=vertical?'x':'y',cross=vertical?'y':'x';
  const lines=new Map<number,Panel[]>();
  for(const p of panels) {
    const k=Math.round(p[main]);
    if(!lines.has(k))lines.set(k,[]);
    lines.get(k)!.push(p);
  }
  return [...lines.entries()].sort(([a],[b])=>a-b).flatMap(([,line],i)=>
    line.sort((a,b)=>(a[cross]-b[cross])*(i%2?-1:1)).map(p=>p.id));
}
