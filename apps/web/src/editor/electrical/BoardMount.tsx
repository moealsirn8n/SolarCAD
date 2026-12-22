import {installation} from '../installation/geometry';
import {WallPosition} from '../installation/WallPosition';
import {faceDirection,fromGap,oppositeFace,validGap,type GapEntry} from '../installation/endGaps';
import {useState,useEffect,useRef} from 'react';
import {siteSolids,wallEdges} from '../../../../api/src/drawings/solar';
import {alignBoards,boardDefaults,boardAnchor} from '../../../../api/src/drawings/boardMount';
import {put,revise,type Board,type Cabinets} from './cabinets';

export function BoardMount({b,c,expanded}:{b:Board;c:Cabinets;expanded?:boolean}){
  const {d,wallStart}=c;
  const defaults=d.engineering?.boardDefaults??boardDefaults;
  const solids=siteSolids(d.roof);
  const walls=solids.filter(s=>['Parapet','Deck','Roof face'].includes(s.kind));
  const [wallId,setWall]=useState(wallStart?.id??b.mount?.wallId??'deck');
  const wall=walls.find(v=>v.id===wallId)??walls[0];
  const edges=wallEdges(wall);
  const [side,setSide]=useState(wallStart?.edge??b.mount?.edge??0);
  const edge=edges[side]??edges[0];
  const [ref,beside]=useState('');
  const others=installation(d).items.filter(v=>v.id!==b.id&&v.wallId===wall.id&&v.edge===edge.edge);
  const neighbor=others.find(v=>v.id===ref);
  const start=b.mount??defaults;
  const fields={height:'Height',width:'Width',depth:'Depth',top:'Top above ground'};
  const [error,fail]=useState('');
  const [open,expand]=useState(!!b.mount||!!expanded||!!c.spatial);
  const [entry,setEntry]=useState<GapEntry>();
  const fitAlong=(cm:number,length:number,w:number)=>String(length<w?length/2:Math.min(length-w/2,Math.max(w/2,+cm.toFixed(2))));
  const [offset,setOffset]=useState<string|undefined>(()=>wallStart?fitAlong(wallStart.along,edge.length*100,start.width):undefined);
  function move(value?:string){setEntry(undefined);setOffset(value);}
  const [width,setWidth]=useState(start.width);
  const [dirty,setDirty]=useState(!!wallStart);
  const [gap,setGap]=useState(start.gap);
  const [before,setBefore]=useState(false);
  const [flush,recess]=useState(start.flush);
  const [depth,setDepth]=useState(start.depth);
  const [height,setHeight]=useState(start.height);
  const [top,setTop]=useState(start.top);
  const setters={width:setWidth,depth:setDepth,height:setHeight,top:setTop};
  const length=edge.length*100;
  const mid=length/2;
  const along=neighbor?neighbor.along+(before?-1:1)*((width+neighbor.width)/2+gap)
    :entry?fromGap(edge,width,entry):offset!=null?Number(offset):b.mount?.wallId===wall.id&&b.mount.edge===edge.edge?b.mount.along:mid;
  const valid=!!neighbor||validGap(edge,width,entry);
  const back=valid&&wall.kind==='Parapet'?oppositeFace(edges,edge,width,along):undefined;
  const size={width,depth,height,top,gap,flush};
  const draft={...size,wallId:wall.id,edge:edge.edge,along};
  const anchor=boardAnchor(solids,draft);
  const {previewMount:preview,mountPick,setMountPick,setMeasure}=c;
  const form=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    if(!c.spatial||!open||!valid||mountPick||!anchor?.fits||(!b.mount&&!dirty))return;
    setMeasure({id:b.id,wallId:wall.id,edge:edge.edge,along,width,height,top,
      edit:neighbor||c.disabled?undefined:side=>{
        const input=form.current?.querySelector<HTMLInputElement>('[data-wall-gap="'+side+'"]');
        input?.focus();input?.select();
      }});
    return ()=>setMeasure(undefined);
  },[c.spatial,open,valid,mountPick,anchor?.fits,b.id,b.mount,dirty,wall.id,edge.edge,along,width,height,top,!!neighbor,c.disabled,setMeasure]);
  useEffect(()=>{
    if(!mountPick)return;
    const cancel=()=>setMountPick(undefined);
    if(!open||c.disabled){cancel();return;}
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();cancel();}
    }
    window.addEventListener('keydown',key,true);
    return ()=>{window.removeEventListener('keydown',key,true);cancel();};
  },[mountPick,open,c.disabled,setMountPick]);
  function pick(){
    if(mountPick){setMountPick(undefined);return;}
    setMountPick({choose:hit=>{
      const surface=walls.find(w=>w.id===hit.id);
      const face=surface&&wallEdges(surface)[hit.edge];
      if(!face)return;
      setMountPick(undefined);
      setWall(hit.id);setSide(hit.edge);beside('');fail('');setDirty(true);
      move(fitAlong(hit.along,face.length*100,width));

    }});
  }
  useEffect(()=>{
    if(open&&dirty&&valid&&anchor&&width>0&&height>0&&depth>0)preview({...anchor,width,depth});
    else preview(undefined);
    return ()=>preview(undefined);
  },[open,dirty,valid,preview,width,depth,height,top,anchor?.x,anchor?.y,anchor?.angle,anchor?.top,anchor?.fits]);
  return <details open={open} onToggle={e=>{if(e.target===e.currentTarget)expand(e.currentTarget.open);}}>
    <summary>DB wall mounting</summary>
    <form ref={form} onChange={()=>{setDirty(true);fail('');}} onSubmit={event=>{
      event.preventDefault();
      if(size.height>size.top)return fail('Top must be at least the DB height.');
      if((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='defaults'){
        if(c.apply(revise(d,{boardDefaults:size})))fail('Drawing defaults updated.');return;
      }
      if(!valid)return;
      const next=put(d,{...b,mount:draft});
      try{
        const engineering=alignBoards(next.roof,next.engineering!);
        fail('');if(c.apply({...next,engineering},b.id))setDirty(false);
      }catch(e){fail((e as Error).message);}
    }}>
      {c.spatial&&<>
        <div className={back&&!mountPick?'cab-pair':undefined}>
          <button type="button" aria-pressed={!!mountPick} onClick={pick}>{mountPick?'Cancel wall pick':'Pick wall in 3D'}</button>
          {back&&!mountPick&&<button type="button" title="Keep the same position on the opposite face" onClick={()=>{
            setSide(back.edge);beside('');move(String(back.along));setDirty(true);fail('');
          }}>Flip side</button>}
        </div>
        <small>{mountPick?'Click the wall where you want the DB. Esc cancels.':wall.name+' · Face '+(edge.edge+1)+' · '+(+edge.length.toFixed(3))+' m'}</small>
      </>}
      <details className="cab-wall-list" open={!c.spatial}>
        <summary>Choose from list</summary>
        <label>DB mounting wall<select value={wall.id} onChange={e=>{setWall(e.target.value);move();setSide(wallEdges(walls.find(w=>w.id===e.target.value)!).sort((a,b)=>b.length-a.length)[0].edge);beside('');}}>
          {walls.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
        </select></label>
        <label>DB wall face<select value={edge.edge} onChange={e=>{setSide(+e.target.value);move();beside('');}}>
          {edges.map(a=><option key={a.edge} value={a.edge}>{a.edge+1} · {a.direction} · {+a.length.toFixed(3)} m</option>)}
        </select></label>
      </details>
      <div role="group" aria-label="Installation" className="cab-pair db-mode">
        <button type="button" aria-pressed={!flush} onClick={()=>{recess(false);setDirty(true);fail('');}}>Surface</button>
        <button type="button" aria-pressed={flush} onClick={()=>{recess(true);setDirty(true);fail('');}}>Flush</button>
      </div>
      {others.length>0&&<label>Place beside<select value={neighbor?ref:''} onChange={e=>beside(e.target.value)}>
        <option value="">Use wall ends</option>
        {others.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
      </select></label>}
      {neighbor?<>
        <label>Order along face<select name="order" value={before?'before':'after'} onChange={e=>setBefore(e.target.value==='before')}>
          <option value="after">{faceDirection(edge)>0?'Right':'Left'} of {neighbor.name}</option>
          <option value="before">{faceDirection(edge)>0?'Left':'Right'} of {neighbor.name}</option>
        </select></label>
        <label>Equipment gap (cm)<input name="gap" type="number" required min="0" max="10000" step="any" defaultValue={gap} onChange={e=>setGap(+e.target.value)}/></label>
      </>:<WallPosition face={edge} width={width} along={along} entry={entry} setGap={setEntry}
        move={cm=>{move(String(cm));setDirty(true);fail('');}}/>}
      {flush&&<small role={back&&depth>back.thickness+.001?'alert':undefined}>{back?
        'Recess '+depth+' cm · Wall '+ +back.thickness.toFixed(2)+' cm'+(depth>back.thickness+.001?' · DB extends through wall.':''):
        'Check the '+depth+' cm recess fits the wall.'}</small>}
      {dirty&&valid&&<small role="status">{anchor?.fits?'Cyan preview · Press Enter to apply.':'Check wall ends and mounting height.'}</small>}
      {error&&<small role="status">{error}</small>}
      <button className="cab-primary" disabled={!!mountPick||!valid||(!neighbor&&!entry&&offset==='')}>{b.mount?'Update DB mount':'Attach DB to wall'}</button>
      <details>
        <summary>Size &amp; height · {width} × {height} cm</summary>
        <div className="cab-pair">{(Object.keys(fields) as (keyof typeof fields)[]).map(k=>
          <label key={k}>{fields[k]} (cm)<input name={k} type="number" required min=".1" max="10000" step="any" defaultValue={start[k]} onChange={e=>setters[k](+e.target.value)}/></label>)}</div>
        {!neighbor&&<label>Centre from face start (cm)<input name="along" type="number" step="any" disabled={!!entry&&!valid}
          value={entry?+along.toFixed(3):offset??+along.toFixed(3)} onChange={e=>move(e.target.value)}/></label>}
        {!wallStart&&<button value="defaults">Save as drawing defaults</button>}
      </details>
      {b.mount&&<button type="button" onClick={()=>{if(c.apply(put(d,{...b,mount:undefined})))setDirty(false);}}>Detach DB</button>}
    </form>
  </details>;
}
