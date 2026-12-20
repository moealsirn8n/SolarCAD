import {useRef,useState} from 'react';
import {buildings,sharesEdge} from './buildingTurn';
import type {Drawing,Point} from './model';

const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.y-a.y);
const angle=(a:Point,b:Point)=>Math.atan2(b.y-a.y,b.x-a.x);
const path=(points:Point[])=>points.map(p=>p.x+','+p.y).join(' ');
export function wallMatches(d:Drawing){
  const roofs=buildings(d);
  const edges=roofs.flatMap(r=>r.points.map((a,i)=>{
    const b=r.points[(i+1)%r.points.length];
    return {a,b,len:distance(a,b),id:r.id+'/'+i,title:r.name+' · Edge '+(i+1),i};
  }));
  return (d.roof.regions??[]).flatMap(w=>{
    if(w.kind!=='Parapet'||w.detached||roofs.some(r=>sharesEdge(w.points,r)))return [];
    const side=['Wall · Top','Wall · Right','Wall · Bottom','Wall · Left'].indexOf(w.name);
    const index=side>=0?side:Number(/^Wall · Edge (\d+)$/.exec(w.name)?.[1]??0)-1;
    const start=index>=0?0:w.points.reduce((best,_,i)=>{
      const span=(k:number)=>distance(w.points[k],w.points[(k+1)%w.points.length]);
      return span(i)>span(best)?i:best;
    },0);
    const p=w.points[start],q=w.points[(start+1)%w.points.length],length=distance(p,q);
    if(!length)return [];
    const choices=edges.filter(e=>e.len+.1>=length).map(e=>{
      // Perimeter walls store their original directed roof segment first.
      const reverse=index<0&&distance(p,e.b)+distance(q,e.a)<distance(p,e.a)+distance(q,e.b);
      const a=reverse?e.b:e.a,b=reverse?e.a:e.b;
      const theta=angle(a,b)-angle(p,q),cos=Math.cos(theta),sin=Math.sin(theta);
      const t=Math.max(0,Math.min(e.len-length,((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/e.len));
      const points=w.points.map(v=>({
        x:a.x+t*(b.x-a.x)/e.len+cos*(v.x-p.x)-sin*(v.y-p.y),
        y:a.y+t*(b.y-a.y)/e.len+sin*(v.x-p.x)+cos*(v.y-p.y)
      }));
      const score=distance(p,points[0])+distance(q,points[1]);
      const match=Math.abs(length-e.len)<.1&&(e.i===index||(index<0&&score<100));
      return {...e,match,score,wall:{...w,points,azimuth:((w.azimuth+theta*180/Math.PI)%360+360)%360}};
    }).sort((a,b)=>Number(b.match)-Number(a.match)||a.score-b.score);
    const best=choices[0];
    const suggested=best?.match&&!choices[1]?.match?best.id:'';
    return [{w,choices,suggested}];
  });
}
export function WallRepair({d,change,disabled}:{d:Drawing;change:(d:Drawing)=>boolean;disabled?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [selection,set]=useState<Record<string,string>>({});
  const [error,fail]=useState(false);
  const [open,show]=useState(false);
  const rows=open?wallMatches(d):[];
  const roofs=buildings(d);
  const updates=new Map(rows.flatMap(r=>{
    const target=r.choices.find(c=>c.id===selection[r.w.id]);
    return target?[[r.w.id,target.wall] as const]:[];
  }));
  const all=[...roofs,...rows.map(r=>r.w)].flatMap(r=>r.points);
  const xs=all.map(p=>p.x),ys=all.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
  return <>
    <button type="button" disabled={disabled} onClick={()=>{
      const matches=wallMatches(d);
      set(Object.fromEntries(matches.map(r=>[r.w.id,r.suggested])));
      fail(false);show(true);dialog.current?.showModal();
    }}>Realign walls</button>
    <dialog ref={dialog} onClose={()=>show(false)} aria-label="Realign walls" style={{background:'#102334',color:'#e5f7ff',padding:18,border:'1px solid #43647a',borderRadius:12,width:'min(550px,94vw)',whiteSpace:'normal'}}>
      <div style={{display:'grid',gap:10}}>
        <strong>Realign walls · {updates.size} selected</strong>
        <small>Orange shows current walls. Green shows proposed positions. Check the building and edge before applying. Unmatched walls stay in place unless you choose an edge.</small>
        <svg width="100%" height="230" viewBox={[x-60,y-60,Math.max(...xs)-x+120,Math.max(...ys)-y+120].join(' ')}>
          {roofs.map(r=><polygon key={r.id} points={path(r.points)} fill="#213f55" stroke="#91bbd4" vectorEffect="non-scaling-stroke"/>)}
          {rows.map(({w})=><polygon key={w.id} points={path(w.points)} fill="#fc8" stroke="#f98" vectorEffect="non-scaling-stroke"/>)}
          {[...updates.values()].map(w=><polygon key={w.id} points={path(w.points)} fill="#27dfa8" stroke="#27dfa8" vectorEffect="non-scaling-stroke"/>)}
        </svg>
        {!rows.length&&<span>No separated parapets found.</span>}
        <div style={{display:'grid',gap:6,maxHeight:'30vh',overflow:'auto'}}>
          {rows.map(({w,choices})=><label key={w.id} style={{display:'grid',gridTemplateColumns:'1fr 2fr',alignItems:'center'}}>{w.name}
            <select value={selection[w.id]??''} onChange={e=>set({...selection,[w.id]:e.target.value})}>
              <option value="">Keep in place</option>
              {choices.map(c=><option key={c.id} value={c.id}>{c.title} · {(c.len/100).toFixed(2)} m</option>)}
            </select>
          </label>)}
        </div>
        {error&&<span role="alert">Check locked features and drawing warnings.</span>}
        <div style={{display:'flex',justifyContent:'end',gap:8}}>
          <button onClick={()=>dialog.current?.close()}>Cancel</button>
          <button disabled={!updates.size||disabled} onClick={()=>{
            if(change({...d,roof:{...d.roof,regions:d.roof.regions?.map(w=>updates.get(w.id)??w)}}))dialog.current?.close();
            else fail(true);
          }}>Apply wall repair</button>
        </div>
      </div>
    </dialog>
  </>;
}
