import {inputCount} from './topology';
type Drawing=ReturnType<typeof import('./validation').validateSave>['drawing'];
type Point={x:number;y:number};
type Panel=Drawing['panels'][number];
type Circuit=Drawing['strings'][number];
type Dimension=NonNullable<Drawing['dimensions']>[number];
type Pole='positive'|'negative';
export function dimensions(p:Pick<Panel,'landscape'|'footprint'>){
  const w=(p.footprint?.widthMm??1000)/10,h=(p.footprint?.heightMm??2000)/10;
  return p.landscape?{w:h,h:w}:{w,h};
}
export function terminal(p:Panel,pole:Pole) {
  const {w,h}=dimensions(p);
  const right=(pole==='positive')!==!!p.flipped;
  return {x:p.x+(p.landscape?w/2:right?w-21:21),y:p.y+(p.landscape?(right?h-20:20):h/2)};
}
export function sockets(d:Drawing,id:string){
  return Array.from({length:d.equipment?.trackers??2},(_,i)=>i+1).flatMap(mppt=>{
    const count=inputCount(d,id,mppt);
    return Array.from({length:count},(_,index)=>({mppt,slot:index+1,count}));
  });
}
export function port(p:Point,row:number,pole:Pole) {
  return {x:p.x+(pole==='positive'?83:17),y:p.y+43+32*row};
}
// Offset long jumpers so they do not obscure intervening module contacts.
export function jumper(p:Panel,q:Panel,index=0) {
  const a=terminal(p,'positive'),b=terminal(q,'negative');
  if(Math.abs(a.x-b.x)<90&&Math.abs(a.y-b.y)<90)return [a,{x:b.x,y:a.y},b];
  // Adjacent reverse-row links need alternating lanes so no two share a segment.
  const lane=index%2?-1:1;
  if(Math.abs(p.y-q.y)>1&&Math.abs(p.x-q.x)<1){
    const y=(a.y+b.y)/2;
    return [a,{x:a.x,y},{x:b.x,y},b];
  }
  if(!p.landscape){
    const y=a.y+lane*Math.min(52,dimensions(p).h*.3);
    return [a,{x:a.x,y},{x:b.x,y},b];
  }
  const x=a.x+lane*Math.min(52,dimensions(p).w*.3);
  return [a,{x,y:a.y},{x,y:b.y},b];
}

export function lead(d:Drawing,s:Circuit,pole:Pole) {
  const inv=d.inverters.find(i=>i.id===s.inverter);
  const p=d.panels.find(p=>p.id===s.panels[pole==='positive'?s.panels.length-1:0]);
  if(!inv||!p)return [];
  const inputs=sockets(d,inv.id);
  const lane=Math.max(0,inputs.findIndex(i=>i.mppt===s.mppt&&i.slot===(s.port??1)));
  const bottom=inv.y+Math.max(96,32+inputs.length*32);
  const from=terminal(p,pole),to=port(inv,lane,pole);
  const bends=s[pole];
  if(bends?.length)return [from,...bends,to];
  const x=inv.x-(pole==='positive'?22:38)-(lane+1)*14;
  const y=from.y+(pole==='positive'?1:-1)*(dimensions(p).h/2+8);
  // Approach the positive socket from the outside of the inverter, clear of the negative socket.
  if(pole==='positive'){
    const entry=inv.x+118+12*(lane+1);
    const bypass=y>=inv.y-8&&y<=bottom+7?inv.y-24-(lane+1)*14:y;
    return [from,{x:from.x,y:bypass},{x:entry,y:bypass},{x:entry,y:to.y},to];
  }
  const bypass=y>=inv.y-8&&y<=bottom+7?bottom+10+(lane+1)*14:y;
  // Take the negative lead out beside the panel instead of across its sequence and START labels.
  const edge=p.flipped?p.x+dimensions(p).w+5:p.x-5;
  const exit=p.landscape?[{x:from.x,y:bypass}]:[{x:edge,y:from.y},{x:edge,y:bypass}];
  return [from,...exit,{x,y:bypass},{x,y:to.y},to];
}


export function outline(d:Drawing){
  const {width:x,height:y,boundary}=d.roof;
  return boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}];
}
function area(v:Point[]){
  return Math.abs(v.reduce((n,p,i)=>{const q=v[(i+1)%v.length];return n+p.x*q.y-p.y*q.x},0))/20000;
}

export function resolve(d:Drawing,m:Dimension){
  let broken=false;
  const pts=m.anchors.map(a=>{
    if(a.vertex===undefined)return a;
    const r=d.roof.regions?.find(r=>r.id===a.target);
    const p=d.panels.find(p=>p.id===a.target);
    if(p&&a.vertex<4){
      const {w,h}=dimensions(p);
      return {x:p.x+([1,2].includes(a.vertex)?w:0),y:p.y+(a.vertex>=2?h:0)};
    }
    const v=(a.target?r?.points:outline(d))?.[a.vertex];
    if(!v)broken=true;
    return v??a;
  });
  const [a,b,c]=pts;
  const dist=Math.hypot(a.x-b.x,a.y-b.y);
  const angle=c?Math.abs(Math.atan2(a.y-b.y,a.x-b.x)-Math.atan2(c.y-b.y,c.x-b.x))*180/Math.PI:0;
  const label=broken?'Broken anchor':m.kind==='Distance'?(dist/100).toFixed(2)+' m':m.kind==='Area'?area(pts).toFixed(2)+' m²':Math.min(angle,360-angle).toFixed(1)+'°';
  return {pts,label,broken};
}

