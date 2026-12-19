import {featureSize} from './featureMeasurements';
import {distance,metres,traceRoof} from './planCalibration';
import {itemCount,itemName} from './planObjects';
import type {usePlanTrace} from './usePlanTrace';

type Props={edit:ReturnType<typeof usePlanTrace>;scale:number;review:boolean};

export function PlanTraceTools({edit,scale,review}:Props){
  const {draft,active,item,action,start,points,corner,busy}=edit;
  const next=points[(corner+1)%points.length];
  const walls=draft.items.some(o=>o.kind==='Parapet');
  const obstacles=draft.items.some(o=>o.kind==='Obstacle');
  if(review)return !item&&draft.items.length?<details className="rp-list"><summary>{itemCount(draft.items)}</summary>
    {draft.items.map((v,i)=><div key={i}><b>{itemName(v,i)}</b> · {v.height} cm high<br/>{featureSize(v,scale)}</div>)}</details>:null;
  if(busy)return <p role="status">Finding the roof, walls and obstacles…</p>;
  return <>
    {!action&&!!draft.alternatives?.length&&<label>Other buildings or roof levels
      <select value="" onChange={e=>edit.switchRoof(Number(e.target.value))}>
        <option value="" disabled>Switch outline · {draft.alternatives.length+1} candidates</option>
        {draft.alternatives.map((t,i)=>{
          const s=traceRoof(t.roof,scale);
          return <option key={i} value={i}>Option {i+1} · {s?metres(s.width)+' × '+metres(s.height):'Review corners'}</option>;
        })}
      </select><small>Only the active outline will be applied. Check for plot boundaries.</small>
    </label>}
    {action?<><p>{action==='pick'?'Click an empty spot inside the roof you want to trace.':
      action==='Obstacle'?('Click the '+(start?'opposite':'first')+' corner of the obstacle.'):
      ('Click the '+(start?'end':'start')+' of the wall.')}</p>
      <button onClick={()=>edit.begin()}>Cancel tool</button></>:
    <div className="rp-pair">
      <button className="rp-primary" onClick={()=>void edit.detect()}>Auto-detect</button>
      <button onClick={()=>edit.begin('pick')}>Pick inside</button>
    </div>}
    {edit.message&&<small className="rp-warning" role="status">{edit.message}</small>}
    {action?null:<>
      {!edit.closed&&<p>Click the roof corners in order, or use Auto-detect. If it finds the wrong outline, choose Pick inside.</p>}
      {item&&<>
        <button onClick={edit.remove}>Remove selected {item.kind==='Parapet'?'wall':'obstacle'}</button>
      </>}
      {!!points.length&&(!item||edit.editCorners)&&<>
        <strong>{item?itemName(item,active):'Roof'} · {points.length} / 60 corners</strong>
        <small>Drag corners to refine. Click a corner to split its next edge or remove it. Hold Alt for free movement.</small>
        {corner>=0&&next&&<><small>Edge {corner+1} · {metres(distance(points[corner],next)*scale)}</small>
          <div className="rp-pair"><button disabled={points.length>=60} onClick={edit.addCorner}>Split edge</button>
            <button disabled={points.length<=3} onClick={edit.removeCorner}>Remove corner</button></div></>}
      </>}
      {draft.roof.length>=3&&<div className="rp-pair">
        <button onClick={()=>edit.begin('Parapet')}>+ Wall</button>
        <button onClick={()=>edit.begin('Obstacle')}>+ Obstacle</button>
      </div>}
      <div className="rp-pair">
        <button disabled={!edit.canUndo} onClick={edit.undo}>{edit.closed?'Undo edit':'Undo point'}</button>
        <button disabled={!points.length} onClick={edit.clear}>{edit.closed?'Trace manually':'Clear points'}</button>
      </div>
      {(walls||obstacles)&&<details className="rp-list"><summary>Remove by type</summary>
        {walls&&<button onClick={()=>edit.removeKind('Parapet')}>Remove all walls</button>}
        {obstacles&&<button onClick={()=>edit.removeKind('Obstacle')}>Remove all obstacles</button>}
      </details>}
    </>}
  </>;
}
