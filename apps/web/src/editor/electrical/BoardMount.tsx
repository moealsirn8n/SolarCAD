import {installation} from '../installation/geometry';
import {useState,useEffect} from 'react';
import {siteSolids,wallEdges} from '../../../../api/src/drawings/solar';
import {alignBoards,boardDefaults,boardAnchor} from '../../../../api/src/drawings/boardMount';
import {put,revise,type Board,type Cabinets} from './cabinets';

export function BoardMount({b,c,expanded}:{b:Board;c:Cabinets;expanded?:boolean}){
  const {d}=c;
  const defaults=d.engineering?.boardDefaults??boardDefaults;
  const solids=siteSolids(d.roof);
  const walls=solids.filter(s=>['Parapet','Deck','Roof face'].includes(s.kind));
  const [wallId,setWall]=useState(b.mount?.wallId??'deck');
  const wall=walls.find(v=>v.id===wallId)??walls[0];
  const edges=wallEdges(wall);
  const [side,setSide]=useState(b.mount?.edge??0);
  const edge=edges[side]??edges[0];
  const [ref,beside]=useState('');
  const others=installation(d).items.filter(v=>v.id!==b.id&&v.wallId===wall.id&&v.edge===edge.edge);
  const neighbor=others.find(v=>v.id===ref);
  const start=b.mount??defaults;
  const fields={height:'Height',width:'Width',depth:'Depth',top:'Top above ground',gap:'Clear gap'};
  const [error,fail]=useState('');
  const [open,expand]=useState(!!b.mount||!!expanded);
  const [offset,move]=useState<string>();
  const [width,setWidth]=useState(start.width);
  const [dirty,setDirty]=useState(false);
  const [gap,setGap]=useState(start.gap);
  const [before,setBefore]=useState(false);
  const [flush,recess]=useState(start.flush);
  const [depth,setDepth]=useState(start.depth);
  const [height,setHeight]=useState(start.height);
  const [top,setTop]=useState(start.top);
  const setters={width:setWidth,depth:setDepth,height:setHeight,top:setTop,gap:setGap};
  const length=edge.length*100;
  const mid=length/2;
  const along=neighbor?neighbor.along+(before?-1:1)*((width+neighbor.width)/2+gap)
    :offset!=null?Number(offset):b.mount?.wallId===wall.id&&b.mount.edge===edge.edge?b.mount.along:mid;
  const size={width,depth,height,top,gap,flush};
  const draft={...size,wallId:wall.id,edge:edge.edge,along};
  const anchor=boardAnchor(solids,draft);
  const preview=c.previewMount;
  useEffect(()=>{
    if(open&&dirty&&anchor&&width>0&&height>0&&depth>0)preview({...anchor,width,depth});
    else preview(undefined);
    return ()=>preview(undefined);
  },[open,dirty,preview,width,depth,height,top,anchor?.x,anchor?.y,anchor?.angle,anchor?.top,anchor?.fits]);
  return <details open={open} onToggle={e=>expand(e.currentTarget.open)}>
    <summary>DB wall mounting</summary>
    <form onChange={()=>{setDirty(true);fail('');}} onSubmit={event=>{
      event.preventDefault();
      if(size.height>size.top)return fail('Top must be at least the DB height.');
      if((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='defaults'){
        if(c.apply(revise(d,{boardDefaults:size})))fail('Drawing defaults updated.');return;
      }
      const next=put(d,{...b,mount:draft});
      try{
        const engineering=alignBoards(next.roof,next.engineering!);
        fail('');if(c.apply({...next,engineering}))setDirty(false);
      }catch(e){fail((e as Error).message);}
    }}>
      <label>DB mounting wall<select value={wall.id} onChange={e=>{setWall(e.target.value);move(undefined);setSide(wallEdges(walls.find(w=>w.id===e.target.value)!).sort((a,b)=>b.length-a.length)[0].edge);beside('');}}>
        {walls.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select></label>
      <label>DB wall face<select value={edge.edge} onChange={e=>{setSide(+e.target.value);move(undefined);beside('');}}>
        {edges.map(a=><option key={a.edge} value={a.edge}>{a.edge+1} · {a.direction} · {+(a.length*100).toFixed(2)} cm</option>)}
      </select></label>
      <label>Installation<select aria-label="Installation" name="mode" onChange={e=>recess(e.target.value==='flush')} value={flush?'flush':'surface'}>
        <option value="surface">Outside · surface mounted</option><option value="flush">Flush into wall</option>
      </select></label>
      <div className="cab-pair">{(Object.keys(fields) as (keyof typeof fields)[]).map(k=>
        <label key={k}>{fields[k]} (cm)<input name={k} type="number" required min={k==='gap'?0:.1} max="10000" step="any" defaultValue={start[k]} onChange={e=>setters[k](+e.target.value)}/></label>)}</div>
      <label>Place beside<select value={neighbor?ref:''} onChange={e=>beside(e.target.value)}>
        <option value="">By distance along face</option>
        {others.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
      </select></label>
      {neighbor?<label>Order along face<select name="order" value={before?'before':'after'} onChange={e=>setBefore(e.target.value==='before')}><option value="after">After</option><option value="before">Before</option></select></label>:
        <>
          <label>Slide along wall<input type="range" min={width/2} max={Math.max(width/2,length-width/2)} step="any"
            value={along} onChange={e=>move(String(+Number(e.target.value).toFixed(2)))}/></label>
          <small>Start gap {+(along-width/2).toFixed(1)} cm · End gap {+(length-along-width/2).toFixed(1)} cm</small>
          <button type="button" onClick={()=>{move(String(mid));setDirty(true);fail('');}}>Centre on wall</button>
          <label>Centre from face start (cm)<input name="along" type="number" step="any" min=".1" max="10000" required
            value={offset??+along.toFixed(3)} onChange={e=>move(e.target.value)}/></label>
        </>}
      {dirty&&<small role="status">{anchor?.fits?'Cyan preview · Apply to keep this position.':'Check wall ends and mounting height.'}</small>}
      <small>Face directions follow the plan. Clear gap applies when placing beside equipment on this face. Verify recess depth against actual wall thickness.</small>
      {error&&<small role="status">{error}</small>}
      <button className="cab-primary">{b.mount?'Update DB mount':'Attach DB to wall'}</button>
      <button value="defaults">Save as drawing defaults</button>
      {b.mount&&<button type="button" onClick={()=>{if(c.apply(put(d,{...b,mount:undefined})))setDirty(false);}}>Detach DB</button>}
    </form>
  </details>;
}
