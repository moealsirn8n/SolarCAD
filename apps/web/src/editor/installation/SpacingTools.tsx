import {useState} from 'react';
import type {Drawing} from '../model';
import {wallEdges} from '../../../../api/src/drawings/solar';
import {clearGap,installation,lockEquipment,reposition,round,sameFace,type Shift,type Slot} from './geometry';

type Props={d:Drawing; ids:string[];disabled:boolean;change:(d:Drawing)=>boolean;message:(s:string)=>void};
export function SpacingTools(p:Props){
  const {d,ids}=p;
  if(!ids.length||!d.inverters.some(i=>i.wallMount&&ids.includes(i.id))&&!d.engineering?.boards?.some(b=>b.mount&&ids.includes(b.id)))return null;
  const {items,walls}=installation(d);
  const item=items.find(x=>x.id===ids[0]);
  if(!item)return null;
  const face=wallEdges(walls.find(s=>s.id===item.wallId)!)[item.edge];
  const direction=Math.sign((face.a.x-face.b.x)*face.normal.y+(face.b.y-face.a.y)*face.normal.x);
  const peers=items.filter(x=>x!==item&&sameFace(x,item)).sort((a,b)=>Number(ids.includes(b.id))-Number(ids.includes(a.id))||Math.abs(clearGap(item,a))-Math.abs(clearGap(item,b)));
  return <Spacing key={JSON.stringify([item,peers])} {...p} item={item} peers={peers} direction={direction}/>;
}

function Spacing({d,item,peers,direction,ids,change,disabled,message}:Props&{item:Slot;peers:Slot[];direction:number}){
  const [ref,setRef]=useState(peers[0]?.id);
  const other=peers.find(x=>x.id===ref);
  const [gap,setGap]=useState(String(d.engineering?.boardDefaults?.gap??60));
  const [problem,setProblem]=useState('');
  const group=[item,...peers.filter(t=>ids.includes(t.id))];
  function apply(shifts:Map<string,Shift>){
    const draft=reposition(d,shifts);
    if(draft.error){setProblem(draft.error);message(draft.error);return;}
    if(change(draft.drawing))setProblem('');
  }
  function space(){
    const sorted=group.slice().sort((a,b)=>a.along-b.along),a=sorted[0],b=sorted[sorted.length-1];
    const step=(b.along-a.along+(a.width+b.width)/2-sorted.reduce((s,t)=>s+t.width,0))/(sorted.length-1);
    let edge=a.along+a.width/2;
    const shifts=new Map<string,Shift>();
    for(const t of sorted.slice(1,-1)){
      shifts.set(t.id,{along:edge+step+t.width/2-t.along,up:0});
      edge+=step+t.width;
    }
    apply(shifts);
  }
  const valid=gap.trim()!==''&&Number(gap)>=0&&Number(gap)<=10000;
  return <section className="installation-tools" aria-label="Wall position">
    <div><strong>{group.length>1?group.length+' selected':item.name}</strong>
      <button disabled={disabled} onClick={()=>change(lockEquipment(d,group.map(a=>a.id),!item.locked))}>{item.locked?'Unlock':'Lock'} position</button></div>
    <small>Top {round(item.bottom+item.height)} cm · Bottom {round(item.bottom)} cm</small>
    <small>{item.locked?'Unlock to move.':'Drag along the wall. Shift-click to group. Alt skips snapping.'}</small>
    {!other&&<small>No other devices on this face. Use the mounting controls below to change walls.</small>}
    {other&&<fieldset disabled={disabled||!!item.locked}>
      <label>Position relative to<select value={ref} onChange={e=>{setRef(e.target.value);setProblem('')}}>
        {peers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <small>Current horizontal gap {round(clearGap(item,other))} cm</small>
      <label>Clear gap (cm)<input aria-label="Relative gap (cm)" type="number" min="0" max="10000" step="any" value={gap} onChange={e=>setGap(e.target.value)}/></label>
      <div>{[-1,1].map(sign=><button key={sign} disabled={!valid} onClick={()=>apply(new Map([[item.id,{
        along:other.along+sign*direction*(Number(gap)+(item.width+other.width)/2)-item.along,up:0}]]))}>
        {sign<0?'Place left':'Place right'}</button>)}</div>
      <small>Looking at the wall · Align to {other.name}</small>
      <div>{['Bottom','Centre','Top'].map((title,k)=><button key={title} aria-label={"Align "+title.toLowerCase()} onClick={()=>apply(new Map(group.filter(a=>a.id!==ref).map(a=>[a.id,{
        along:0,up:other.bottom-a.bottom+(other.height-a.height)*k/2}])))}>{title}</button>)}</div>
      {group.length>2&&<button onClick={space}>Equal gaps</button>}
    </fieldset>}
    {problem&&<small role="alert">{problem}</small>}
  </section>;
}
