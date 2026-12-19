import {useEffect,useMemo,useRef,useState} from 'react';
import type {usePlanTrace} from './usePlanTrace';
import type {PlanItem} from './planDetection';
import {categories,type Category} from './import/recognition';
import {itemName,itemCount} from './planObjects';
import {metres} from './planCalibration';
import {adjustFeature,featureSize,measureFeature,type FeatureField} from './featureMeasurements';

type Edit=ReturnType<typeof usePlanTrace>;
type Pending={item:PlanItem;field:FeatureField;text:string};
export function useFeatureEditor(edit:Edit,page:HTMLCanvasElement|undefined,scale:number,invalidate:()=>void){
  const {item,draft,active}=edit;
  const [pending,type]=useState<Pending>();
  const [chosen,choose]=useState<number>();
  const fields=useRef<Partial<Record<FeatureField,HTMLInputElement|null>>>({});
  const measurements=useMemo(()=>item&&measureFeature(item,draft.roof),[item,draft.roof]);
  // Keep the reference side stable even when another edge becomes closer during a drag.
  useEffect(()=>{choose(measurements?.nearest);type(undefined);},[active]);
  const side=chosen!==undefined&&measurements?.gaps[chosen]?chosen:measurements?.nearest??0;
  function focus(field:FeatureField,index?:number){
    if(index!==undefined){choose(index);type(undefined);}
    const input=fields.current[field];
    if(input){
      input.focus({preventScroll:true});
      input.closest('section')?.scrollIntoView({block:'nearest'});
      input.select();
      if(index!==undefined)requestAnimationFrame(()=>{if(input===document.activeElement)input.select();});
    }
  }
  const current=pending&&pending.item===item?pending:undefined;
  function candidate(){
    if(!item||!page||!current)return;
    const {field,text}=current;
    const inMetres=field==='gap'||field==='length'||field==='depth'&&item.kind==='Obstacle';
    const cm=text===''?NaN:Number(text)*(inMetres?100:1);
    return adjustFeature(item,draft.roof,scale,field,cm,side,page);
  }
  const result=candidate();
  const error=result&&'error' in result?result.error:undefined;
  function commit(){
    if(result&&'item' in result){
      choose(side);
      edit.patch(result.item);
      type(undefined);
    }
  }
  function field(key:FeatureField,label:string,value:number){
    const number=value.toFixed(key==='height'||key==='depth'&&item?.kind==='Parapet'?2:3);
    const editing=current?.field===key;
    return <label>{label}<input type="number" step="any" min={key==='gap'?0:key==='height'?1:.001}
      ref={el=>{fields.current[key]=el;}} value={editing?current.text:String(Number(number))} aria-invalid={editing&&!!error}
      onChange={e=>{if(item){type({item,field:key,text:e.target.value});invalidate();}}}
      onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
        if(e.key==='Escape'){e.preventDefault();type(undefined);}
      }}
      onBlur={()=>{if(editing)commit();}}/></label>;
  }
  return {measurements,side,focus,field,choose,commit,error,reset:()=>type(undefined)};
}

type Props={edit:Edit;feature:ReturnType<typeof useFeatureEditor>;scale:number;review:boolean};
export function PlanFeatureEditor({edit,feature,scale,review}:Props){
  const {draft,active,item}=edit;
  const {measurements:m,side,field,error}=feature;
  if(!draft.items.length||edit.busy||edit.action)return null;
  const wall=item?.kind==='Parapet';
  return <section className="rp-feature-editor" aria-label="Walls and obstacles">
    <label>Selected outline<select value={active} onChange={e=>{feature.commit();edit.select(Number(e.target.value));}}>
      <option value={-1}>Roof boundary</option>
      {edit.viewport.draft.items.map((v,i)=><option key={i} value={i}>{itemName(v,i)} · {featureSize(v,scale)}</option>)}
    </select></label>
    {item&&m?<><div className="rp-drag-help">
      <small>{edit.editCorners?'Drag a single corner or click it to split an edge.':
        'Drag the shape to move it. Drag a square to resize. Esc cancels.'}</small>
      {!review&&<button aria-pressed={edit.editCorners} onClick={edit.toggleCorners}>
        {edit.editCorners?'Move & resize':'Edit corners'}</button>}
    </div>
    <div className="rp-pair">
      {field('length',wall?'Length (m)':'Width (m)',m.length.size*scale/100)}
      {field('depth',wall?'Thickness (cm)':'Depth (m)',m.depth.size*scale/(wall?1:100))}
    </div>
    <div className="rp-pair">
      <label>Type<select disabled={review} value={item.category??item.kind} onChange={e=>edit.patch({kind:e.target.value==='Parapet'?'Parapet':'Obstacle',
          category:categories.find((v:Category)=>v===e.target.value),edge:undefined})}>
        <option value="Parapet">Wall</option><option value="Obstacle">Obstacle</option>
        {categories.map(c=><option key={c}>{c}</option>)}
      </select></label>
      {item.category&&<small>Check the suggested equipment type and height.</small>}
      {field('height','Height (cm)',item.height)}
    </div>
    <small>Verify height separately. New features start at 100 cm.</small>
    {!!m.gaps.length&&<div className="rp-clearance">
      <label>Measure to roof side<select value={side} onChange={e=>{feature.commit();feature.reset();feature.choose(Number(e.target.value));}}>
        {m.gaps.map(g=><option key={g.side} value={g.side}>Side {g.side+1} · {metres(g.gap*scale)}{g.side===m.nearest?' · Nearest':''}</option>)}
      </select></label>
      {field('gap','Clearance (m)',m.gaps[side].gap*scale/100)}
      <small>Set the shortest gap to move the entire {wall?'wall':'obstacle'}. Press Enter or click away to update.</small>
    </div>}
    {error&&<><small className="rp-warning" role="alert">{error}</small><button onClick={feature.reset}>Reset value</button></>}
    {m.outside&&<small className="rp-warning">Part of this outline extends beyond the roof. Check its size and position.</small>}
    {item.edge!=null&&<small>Attached to side {item.edge+1}. Changing length or position detaches the wall.</small>}
    <div className="rp-pair">
      <button onClick={()=>edit.select(-1)}>Roof boundary</button>
      <button disabled={!!edit.preview||!edit.canUndoFeature} onClick={edit.undo}>Undo change</button>
    </div>
    </>:<small>{itemCount(draft.items)}. Select a wall or obstacle to edit its dimensions and roof clearances.</small>}
  </section>;
}
