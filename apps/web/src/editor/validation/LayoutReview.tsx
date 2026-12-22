import {useEffect,useMemo,useState} from 'react';
import {mainOutline} from '../../../../api/src/drawings/geometry';
import {Workflow} from '../Workflow';
import {boundsOf,panelShapes} from '../cad/levels';
import type {Drawing,LayoutCheck,Point} from '../model';
import {canSuggest,corrections,correctionSteps,wallClearance} from './corrections';
import './review.css';

export type ReviewAction='show'|'face'|'mount'|'wiring'|'dimension'|'place'|'route'|'inspect'|'wall';
export type ReviewProps={
  drawing:Drawing;layout:LayoutCheck[];disabled:boolean;
  change:(next:Drawing)=>boolean;act:(item:LayoutCheck,action:ReviewAction)=>void;
};
const points=(path:Point[])=>path.map(p=>p.x+','+p.y).join(' ');
function Preview({drawing,items,close,apply}:{drawing:Drawing;items:LayoutCheck[];close:()=>void;apply:(next:Drawing)=>boolean}){
  const wall=useMemo(()=>items.length===1?wallClearance(drawing,items[0]):undefined,[drawing,items]);
  const margin=wall?.margin??0;
  const [range,setRange]=useState('300'),[gap,setGap]=useState(String(margin)),[failed,fail]=useState(false);
  const extra=+gap-margin;
  const [options,search]=useState({range:300,extra:0});
  const [result,finish]=useState<ReturnType<typeof corrections>>();
  const [progress,tick]=useState(0);
  // Large imports can have thousands of conflicts. Yield between batches so
  // cancel still works and never commit an unfinished or outdated preview.
  useEffect(()=>{
    finish(undefined);tick(0);
    const steps=correctionSteps(drawing,items,options);
    let count=0;
    function advance(){
      const stop=performance.now()+20;
      do{
        const step=steps.next();
        if(step.done){finish(step.value);return;}
        count++;
      }while(performance.now()<stop);
      tick(count);timer=window.setTimeout(advance,0);
    }
    let timer=window.setTimeout(advance,0);
    return ()=>window.clearTimeout(timer);
  },[drawing,items,options]);
  const {next,moves,skipped}=result??{next:drawing,moves:[],skipped:[]};
  const before=useMemo(()=>panelShapes(drawing),[drawing]);
  const ids=new Set(moves.map(m=>m.id));
  const roof=drawing.roof;
  const box=boundsOf(moves.length?moves.flatMap(m=>[...m.from,...m.to]):mainOutline(roof),120);
  const valid=+range>=1&&+range<=1000&&gap!==''&&extra>=0&&extra<=1000;
  const current=valid&&options.range===+range&&options.extra===extra;
  const afterWall=useMemo(()=>wall?wallClearance(next,items[0]):undefined,[next,wall,items]);
  const zone=items.some(i=>i.reference);
  return <Workflow title="Preview corrections" close={close} footer={<button className="primary" disabled={!moves.length||!current}
    onClick={()=>{if(!apply(next))fail(true);}}>Apply {moves.length} panel {moves.length===1?'move':'moves'}</button>}>
    <form className="row" onSubmit={e=>{e.preventDefault();if(valid){finish(undefined);search({range:+range,extra});fail(false);}}}>
      <label>Search up to (cm)<input type="number" step="any" min="1" max="1000" required value={range} onChange={e=>setRange(e.target.value)}/></label>
      {zone&&<label>{wall?'Minimum wall gap (cm)':'Extra gap beyond setback (cm)'}<input type="number" step="any" min={margin} max={margin+1000} required value={gap} onChange={e=>setGap(e.target.value)}/></label>}
      <button disabled={current}>Update preview</button>
    </form>
    {!result&&<p role="status">Checking positions · {progress} of {items.length}</p>}
    {result&&wall&&afterWall&&<strong>{wall.name} · {wall.gap.toFixed(2)} cm → {afterWall.gap.toFixed(2)} cm · required setback {margin} cm</strong>}
    {!current&&<p className="warn">Update the preview to use the new distances.</p>}
    {!!moves.length&&<>
      <div className="row"><b>{moves.length} {moves.length===1?'panel':'panels'} affected</b><span className="warn">Orange dashed · original</span><span className="ok">Teal · proposed</span></div>
      <svg className="repair-preview" aria-label="Panel positions before and after" role="img" viewBox={[box.x,box.y,box.w,box.h].join(' ')}>
        <polygon points={points(mainOutline(roof))} fill="#20394d" stroke="#b6cddd"/>
        {roof.regions?.map(r=><polygon key={r.id} points={points(r.points)} stroke="#afc7dd" fill={r.kind==='Roof face'?'#49618266':'#9f786699'}><title>{r.name}</title></polygon>)}
        {roof.exclusions?.map((r,i)=><polygon key={i} points={points(r)} fill="#ad605d"/>)}
        {before.filter(s=>!ids.has(s.p.id)).map(s=><polygon key={s.p.id} points={points(s.points)} fill="#416384" stroke="#7295ac"/>)}
        {moves.map(m=><polygon key={m.id} points={points(m.to)} fill="#008977" stroke="#6cf8e0" strokeWidth="2"><title>{m.name}</title></polygon>)}
        {moves.map(m=><polygon key={m.id} points={points(m.from)} fill="none" stroke="#ffbd65" strokeWidth="2" strokeDasharray="6 4"/>)}
      </svg>
      <div className="scroll">{moves.map(m=><div key={m.id}>{m.name} · {m.cm.toFixed(2)} cm</div>)}</div>
      <small>Frames and groups stay together. String assignments stay in place. Check cable lengths and clearances afterwards. Undo reverses this batch in one step.</small>
    </>}
    {!!skipped.length&&<div className="warn" role="status"><strong>Left unchanged · {skipped.length}</strong>
      {skipped.map((s,i)=><p key={i}>{s}</p>)}</div>}
    {failed&&<p role="alert" className="warn">The drawing rejected this change. Close the preview and check the editor message.</p>}
  </Workflow>;
}

export function LayoutReview({drawing,layout,disabled,act,change}:ReviewProps){
  const [chosen,set]=useState<LayoutCheck[]>([]),[draft,preview]=useState<LayoutCheck[]>([]);
  const repairable=layout.filter(canSuggest);
  const selected=chosen.filter(i=>repairable.includes(i));
  const [page,go]=useState(0),start=page*20<layout.length?page*20:0;
  const visible=draft.filter(i=>layout.includes(i));
  const batch=!!selected.length;
  return <section className="layout-review" aria-label="Layout and connectivity checks">
    <div className="review-bar"><h3>Layout and connectivity checks · {layout.length}</h3>
      {!disabled&&!!repairable.length&&<>
        <button onClick={()=>set(selected.length===repairable.length?[]:repairable)}>{selected.length===repairable.length?'Clear selection':'Select all fixes'}</button>
        <button className="apply" disabled={!batch} onClick={()=>preview(selected)}>Fix all selected ({selected.length})</button>
      </>}
    </div>
    {!layout.length&&<p>No layout or connectivity findings.</p>}
    <ul style={{padding:0,margin:0}}>{layout.slice(start,start+20).map((item,i)=>{
      const {kind,ids}=item;
      const button=(label:string,action:ReviewAction)=><button onClick={()=>act(item,action)}>{label}</button>;
      const wire=kind==='unwired'||kind==='string';
      const string=drawing.strings.find(s=>ids.includes(s.id));
      const wall=drawing.roof.regions?.find(r=>r.id===item.reference&&r.kind==='Parapet');
      const fix=canSuggest(item)&&!disabled;
      return <li key={start+i} className="review-item">
        <label>{fix&&<input type="checkbox" checked={selected.includes(item)} onChange={e=>set(e.target.checked?[...selected,item]:selected.filter(x=>item!==x))}/>}
          <span>{item.text}</span></label>
        <div>
          {kind==='empty'?button(disabled?'Open layout':'Place module','place'):
           kind==='dimension'?button('Check anchors','dimension'):
           kind==='mount'?button('Face wall','face'):
           kind==='string'?button('Inspect','inspect'):
           button(kind==='unwired'?'Select panels':'Locate','show')}
          {wall&&button('Show wall','wall')}
          {fix&&<button onClick={()=>preview([item])}>{wall?'Adjust gap':'Preview correction'}</button>}
          {!disabled&&wire&&(!string||!!string.panels.length)&&button(string?'Propose input':'Propose strings','wiring')}
          {!disabled&&kind==='mount'&&button('Reposition','mount')}
          {!disabled&&kind==='cable'&&button(item.cable==='link'?'Edit cable':string?.inverter?'Compare routes':'Review in engineering','route')}
        </div>
      </li>;
    })}</ul>
    {layout.length>20&&<div className="review-bar"><button disabled={!start} onClick={()=>go(page-1)}>Previous checks</button>
      {start+1}–{Math.min(start+20,layout.length)} of {layout.length}<button disabled={start+20>=layout.length} onClick={()=>go(page+1)}>More checks</button></div>}
    {!disabled&&visible.length===draft.length&&!!draft.length&&<Preview drawing={drawing} items={draft} close={()=>preview([])} apply={next=>{
      if(!change(next))return false;
      set([]);preview([]);go(0);return true;
    }}/>}
  </section>;
}
