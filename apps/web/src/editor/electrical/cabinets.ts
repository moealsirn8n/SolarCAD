import {useState} from 'react';
import {cabinetPaths} from '../../../../api/src/drawings/plan-geometry';
import {networkError,newEngineering,pruneNetwork,type Engineering} from '../../../../api/src/drawings/topology';
import {uid,type Drawing,type Point} from '../model';
import {cardBounds,cardPort} from './cardGeometry';

export type Board=NonNullable<Engineering['boards']>[number];
export type Combiner=Engineering['combiners'][number];
export type Cabinet=Board|Combiner;
export const isBoard=(b:Cabinet):b is Board=>'ways' in b;
export function list(d:Drawing):Cabinet[]{
  return [...d.engineering?.boards??[],...d.engineering?.combiners??[]];
}
export function routes(d:Drawing,compact:boolean){
  const plan=cabinetPaths(d);
  if(!compact||!plan.length)return plan;
  const lengths=new Map(plan.map(r=>[r.feed,r.metres]));
  return cabinetPaths(d,{
    ac:(v,n,left)=>{const box=cardBounds(v,n);return {x:box.x+(left?0:box.width),y:box.y+44};},
    dc:(v,n,i)=>{const a=cardPort(v,n,i,'negative'),b=cardPort(v,n,i,'positive');return {x:a.x,y:(a.y+b.y)/2};}
  }).map(r=>({...r,metres:lengths.get(r.feed)??r.metres}));
}
export function revise(d:Drawing,patch:Partial<Engineering>){
  return pruneNetwork({...d,engineering:{...d.engineering??newEngineering(),...patch,revision:(d.engineering?.revision??0)+1}});
}
export function put(d:Drawing,b:Cabinet):Drawing{
  const replace=<T extends {id:string}>(all:T[],v:T)=>all.some(p=>p.id===v.id)?all.map(p=>p.id===v.id?v:p):[...all,v];
  return revise(d,isBoard(b)?{boards:replace<Board>(d.engineering?.boards??[],b)}:
    {combiners:replace<Combiner>(d.engineering?.combiners??[],b)});
}
export function disconnect(d:Drawing,b:Cabinet,way?:number){
  if(isBoard(b))return put(d,{...b,inlets:b.inlets.filter(a=>way!=null&&a.way!==way)});
  return revise({...d,strings:d.strings.map(s=>s.combiner?.id===b.id&&(way==null||s.combiner.input===way)?
    {...s,inverter:null,combiner:undefined,mppt:1,port:undefined,positive:undefined,negative:undefined}:s)},{});
}
export function removeCabinet(d:Drawing,b:Cabinet){
  const next=disconnect(d,b);
  return revise({...d,strings:next.strings},isBoard(b)?{boards:d.engineering?.boards?.filter(v=>v.id!==b.id)}:
    {combiners:d.engineering?.combiners.filter(v=>v.id!==b.id)});
}
export function reroute(d:Drawing,feed:string,points:Point[]){
  const others=d.engineering?.runs?.filter(r=>r.feed!==feed)??[];
  return revise(d,{runs:points.length?[...others,{feed,points}]:others});
}
export function splitRun(points:Point[],index?:number,at?:Point){
  if(index==null){
    const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
    index=lengths.indexOf(Math.max(...lengths));
  }
  const a=points[index],b=points[index+1];
  const bends=points.slice(1,-1);
  bends.splice(index,0,at??{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  return bends;
}

export type MountMeasure=Pick<NonNullable<Board['mount']>,'wallId'|'edge'|'along'|'width'|'height'|'top'>&{
  id:string;edit?:(side:'left'|'right')=>void;
};
export type WallPick={id:string;edge:number;along:number};
type Props={spatial?:boolean;d:Drawing;id?:string;disabled:boolean;active:boolean;change:(d:Drawing)=>boolean;
  focus:(id:string)=>void;message:(s:string)=>void;compact:boolean};
export type MountPreview=NonNullable<ReturnType<typeof import('../../../../api/src/drawings/boardMount').boardAnchor>>&{kind?:'Inverter';width:number;depth:number};
export function useCabinets(p:Props){
  const [measure,setMeasure]=useState<MountMeasure>();
  const [wallStart,startWall]=useState<WallPick>();
  const [mountPick,setMountPick]=useState<{choose:(face:WallPick)=>void}>();
  const [mountPreview,previewMount]=useState<MountPreview>();
  const [pending,set]=useState<Cabinet>(),[error,fail]=useState('');
  const selected=list(p.d).find(b=>b.id===p.id);
  function cancel(){set(undefined);setMountPick(undefined);startWall(undefined);fail('');}
  function pick(id:string){cancel();p.focus(id);}
  function place(kind:'AC'|'DC'|NonNullable<Board['role']>|Cabinet){
    if(p.disabled)return;
    if(typeof kind==='string'){
      const all=list(p.d).filter(b=>isBoard(b)===(kind!=='DC'));
      if(all.length>=50){fail('Maximum 50 units of this type per drawing.');return;}
      let n=1;
      const tag=kind==='AC'?'ACDB-':kind==='DC'?'CB-':kind+'-';
      while(all.some(b=>b.name===tag+n))n++;
      const common={id:uid(),name:tag+n,source:''};
      pick('');
      const role=kind==='AC'||kind==='DC'?undefined:kind;
      const wanted=role==='Main DB'?'Meter DB':role==='Meter DB'?'Solar DB':undefined;
      const boards=p.d.engineering?.boards??[];
      const free=boards.filter(v=>wanted&&v.role===wanted&&!boards.some(t=>t.upstream===v.id));
      set(kind!=='DC'?{...common,role,upstream:free.length===1?free[0].id:undefined,ways:wanted?1:4,position:{x:0,y:0},inlets:[]}:{...common,inputs:4,mode:'Separate'});
    }else{pick(kind.id);set(kind);}
  }
  function apply(next:Drawing,id=p.id??''){
    if(p.disabled)return false;
    const invalid=(v:Point)=>Math.max(Math.abs(v.x),Math.abs(v.y))>10000;
    if(list(next).some(b=>b.position&&invalid(b.position))||next.engineering?.runs?.some(r=>r.points.some(invalid))){
      fail('Keep cabinets and bends within 100 m of the drawing origin.');return false;
    }
    const issue=networkError(next);
    if(issue){fail(issue);p.message(issue);return false;}
    if(!p.change(next))return false;
    cancel();if(id!==p.id)p.focus(id);
    return true;
  }
  function route(feed:string,points:Point[]){
    if(points.length>60||points.some(v=>Math.max(Math.abs(v.x),Math.abs(v.y))>10000)){
      fail('Keep up to 60 bends within 100 m of the drawing origin.');return;
    }
    apply(reroute(p.d,feed,points));
  }
  return {...p,measure,setMeasure,wallStart,startWall,mountPick,setMountPick,mountPreview,previewMount,selected,pending:p.active?pending:undefined,place,cancel,pick,error,fail,apply,route};
}
export type Cabinets=ReturnType<typeof useCabinets>;
