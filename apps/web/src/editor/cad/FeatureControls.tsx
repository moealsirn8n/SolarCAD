import {useState} from 'react';
import {localRoof} from '../../../../api/src/drawings/rotation';
import {conflict,type Region} from '../../../../api/src/drawings/geometry';
import {dimensions,type Drawing} from '../model';
import {mm} from '../layout/spacing';
import {rectangleInfo,rectangle,featureBox,featureGaps,fmt,isFeature,moveForGap,perimeter,resizeFeature,setFeatures,type WallSettings} from './features';
import {cloneFeature,rotateFeature,type useFeatureEdits} from './featureEdits';
import {roofBox} from './roofGeometry';
import {wallGaps,joinWalls} from './wallTools';
import './features.css';

type Props={d:Drawing;change:(d:Drawing)=>boolean;select:(ids:string[])=>void;disabled:boolean};
export function WallBuilder({d,change,select,disabled,settings,set,close}:Props&{
  settings:WallSettings;set:(s:WallSettings)=>void;close:()=>void;
}){
  const [error,fail]=useState('');
  const {points,rectangle}=roofBox(d.roof);
  const [edges,pick]=useState(points.map((_,i)=>i));
  return <form className="feature-panel" aria-label="Wall settings" onSubmit={e=>{
    e.preventDefault();
    try{
      const walls=perimeter(d,settings,edges);
      if(change(setFeatures(d,walls))){close();select([walls[0].id]);}
    }catch(e){fail((e as Error).message);}
  }}>
    <b>Wall</b>
    <div className="feature-fields">{(['thickness','height'] as const).map(k=><label key={k}>{k==='height'?'Height':'Thickness'} (cm)
      <input type="number" min="1" max={k==='height'?10000:1000} step="any" required value={settings[k]||''}
        onChange={e=>set({...settings,[k]:+e.target.value})}/></label>)}</div>
    <small>Drag a line on the plan for a single wall, or choose roof edges below.</small>
    <label className="wall-check"><input type="checkbox" checked={!!settings.join} onChange={e=>set({...settings,join:e.target.checked})}/>Join touching wall on release</label>
    <small>Uses the existing wall’s height. Hold Alt to draw separately.</small>
    <label>Wall position<select value={settings.outside?'outside':'inside'} onChange={e=>set({...settings,outside:e.target.value==='outside'})}>
      <option value="inside">Inside roof edge</option><option value="outside">Outside roof edge</option>
    </select></label>
    <div className="feature-fields">{points.map((_,i)=><label key={i} className="wall-check">
      <input type="checkbox" checked={edges.includes(i)} onChange={e=>pick(e.target.checked?[...edges,i]:edges.filter(j=>j!==i))}/>
      {rectangle?['Top','Right','Bottom','Left'][i]:'Edge '+(i+1)}
    </label>)}</div>
    <button className="feature-action" disabled={disabled||!edges.length}>Apply roof walls</button>
    <small>Matching roof walls are updated in place. Unchecked edges stay unchanged.</small>
    <button type="button" onClick={close}>Cancel</button>
    {error&&<small role="alert">{error}</small>}
  </form>;
}

export function FeatureControls({d,selected,select,change,disabled,edits}:Props&{selected:string[];edits?:ReturnType<typeof useFeatureEdits>}){
  const [error,fail]=useState('');
  const [reference,choose]=useState('');
  const features=d.roof.regions?.filter(isFeature)??[];
  const r=features.find(r=>r.id===selected[0]);
  if(!r)return null;
  const shape=rectangleInfo(r);
  const box=featureBox(r),wall=r.kind==='Parapet',gaps=featureGaps(d,r);
  const refs=wall?wallGaps(d,r):[];
  const target=refs.find(v=>v.id===reference)??refs[0];
  const otherWalls=features.filter(v=>v.kind==='Parapet'&&v.id!==r.id).sort((a,b)=>{
    const distance=(v:Region)=>Math.min(...v.points.flatMap(p=>r.points.map(q=>Math.hypot(q.x-p.x,q.y-p.y))));
    return distance(a)-distance(b);
  });
  const roof={...d.roof,regions:[r]};
  const roofs=new Map(d.structures?.map(s=>[s.id,localRoof(roof,s)]));
  const hit=d.panels.filter(p=>conflict(roofs.get(p.structureId??'')??roof,{...p,...dimensions(p)})).length;
  function apply(work:()=>Region){
    try{fail('');if(!change(setFeatures(d,[work()])))return false;return true;}
    catch(e){fail((e as Error).message);return false;}
  }
  const fields={w:wall?(box.w>box.h?'Length':'Thickness'):'Width',h:wall?(box.w>box.h?'Thickness':'Length'):'Depth',
    height:'Height',margin:'Setback',x:'X',y:'Y'};
  const values={...box,height:r.height,margin:r.margin};
  return <section className="feature-panel" aria-label="Site feature properties">
    <b>{wall?'Wall':'Obstacle'} properties</b>
    {features.length>1&&<select aria-label="Edit site feature" value={r.id} onChange={e=>{fail('');select([e.target.value]);}}>
      {features.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>}
    <fieldset disabled={disabled}>
    <div className="feature-fields">
      {edits&&<><button onClick={edits.copy}>Copy</button><button disabled={!edits.clipboard} onClick={()=>edits.insert()}>Paste</button></>}
      <button onClick={()=>{
        try{const v=cloneFeature(d,r);if(change(setFeatures(d,[v])))select([v.id]);}catch(e){fail((e as Error).message);}
      }}>Duplicate</button>
      <button title="Rotate clockwise (R) or anticlockwise (Shift+R)" onClick={()=>apply(()=>rotateFeature(r,90))}>Rotate 90°</button>
    </div>
    {target&&<form key={r.id+target.id+target.gap} onSubmit={event=>{
      event.preventDefault();
      const offset=Number(new FormData(event.currentTarget).get('gap'))-target.gap;
      apply(()=>({...r,points:r.points.map(p=>({x:p.x+offset*target.dx,y:p.y+offset*target.dy}))}));
    }}>
      <label>Measure from<select value={target.id} onChange={e=>choose(e.target.value)}>
        {refs.map(v=><option key={v.id} value={v.id}>{v.name} · {fmt(v.gap)} cm</option>)}
      </select></label>
      <label>Wall gap (cm)<input name="gap" type="number" min="0" step="any" required defaultValue={fmt(target.gap)}/></label>
      <button className="feature-action">Set wall gap</button>
      <small>Moves the selected wall perpendicular to the reference face. Check clearance at projecting corners.</small>
    </form>}
    {wall&&!!otherWalls.length&&<form key={'join'+r.id} onSubmit={event=>{
      event.preventDefault();
      const v=otherWalls.find(v=>v.id===new FormData(event.currentTarget).get('wall'));
      if(!v)return;
      try{
        fail('');
        const next=joinWalls(d,r,v);
        if(v.height!==r.height&&!window.confirm('Use '+r.name+' height ('+r.height+' cm) for the combined wall?'))return;
        if(change(next))select([r.id]);
      }catch(e){fail((e as Error).message);}
    }}>
      <label>Join with<select name="wall">{otherWalls.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <button>Join walls</button>
      <small>Draw near a wall end to snap. Hold Alt to bypass. Join keeps the selected wall’s name and height.</small>
    </form>}
    {!wall&&<form key={'shape'+JSON.stringify(r)} onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      apply(()=>rectangle(r,Number(data.get('length')),Number(data.get('width')),Number(data.get('angle'))));
    }}>
      <b>{shape.exact?'Rectangle · 4 right angles':'Irregular outline'}</b>
      <small>{shape.exact?'True sides measured along the rectangle.':'Make rectangle replaces this outline with four square corners.'} Centre stays fixed.</small>
      <div className="feature-fields">
        <label>Length (cm)<input type="number" name="length" min="1" max="20000" required step="any" defaultValue={fmt(shape.w)}/></label>
        <label>Side width (cm)<input type="number" name="width" min="1" max="20000" required step="any" defaultValue={fmt(shape.h)}/></label>
      </div>
      <label>Rectangle angle (°)<input type="number" name="angle" required step="any" defaultValue={fmt(shape.angle)}/></label>
      <button className="feature-action">{shape.exact?'Apply rectangle':'Make rectangle'}</button>
    </form>}
    <form key={JSON.stringify(r)} onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget),get=(key:string)=>Number(data.get(key));
      apply(()=>{
        const next=Object.keys(box).every(k=>get(k)===fmt(box[k as keyof typeof box]))?r:
          resizeFeature(r,{x:get('x'),y:get('y'),w:get('w'),h:get('h')});
        if(!wall&&shape.exact&&!rectangleInfo(next).exact)throw Error('Use Length and Side width above to keep right angles.');
        return {...(get('turn')?rotateFeature(next,get('turn')):next),name:String(data.get('name')).trim()||r.name,height:get('height'),margin:get('margin')};
      });
    }}>
      {!wall&&<b>Plan bounds &amp; height</b>}
      <input name="name" aria-label="Feature name" required maxLength={60} defaultValue={r.name}/>
      <div className="feature-fields">{(Object.keys(fields) as (keyof typeof fields)[]).map(key=>
        <label key={key}>{fields[key]} (cm)<input type="number" name={key} required step="any"
          min={key==='x'||key==='y'?-10000:key==='w'||key==='h'?1:0} max={key==='w'||key==='h'?20000:10000}
          defaultValue={fmt(values[key])}/></label>)}</div>
      <label>Rotate by (°)<input type="number" min="-360" max="360" step="any" name="turn" defaultValue={0}/></label>
      <small>Plan bounds · X/Y from the top left. Setback reserves extra space for panels.</small>
      <button className="feature-action">Apply dimensions</button>
    </form>
    {!r.height&&<small role="alert">Height is zero. Enter a height to see it in 3D.</small>}
    {!!hit&&<small role="alert">{hit} panels intersect this feature or its setback.</small>}
    <b>Structure gaps · mm</b>
    <small>{gaps.length?'Edit a gap and press Enter to move this feature. Structures stay fixed.':'No structure faces this feature.'}</small>
    {gaps.map(g=><label key={g.target+g.side+g.distance} className="feature-gap">
      <span>{g.name} · {g.side.toLowerCase()}</span>
      <input type="number" min="0" max="200000" step="any" defaultValue={mm(g.distance)}
        aria-label={'Gap to '+g.name+' '+g.side.toLowerCase()+' (mm)'}
        onKeyDown={e=>{if(e.key==='Escape')e.currentTarget.value=String(mm(g.distance));if(e.key==='Enter'||e.key==='Escape')e.currentTarget.blur();}}
        onBlur={e=>{const el=e.target;if(el.valueAsNumber===mm(g.distance))return;
          if(!el.value||!el.validity.valid||!apply(()=>moveForGap(d,r,g,el.valueAsNumber/10)))el.value=String(mm(g.distance));
        }}/></label>)}
    {error&&<small role="alert">{error}</small>}
    <div className="feature-fields">
      <button onClick={()=>apply(()=>({...r,kind:wall?'Obstacle':'Parapet'}))}>{wall?'Make obstacle':'Make wall'}</button>
      <button onClick={()=>{if(change({...d,roof:{...d.roof,regions:d.roof.regions?.filter(v=>v.id!==r.id)}}))select([]);}}>Delete {wall?'wall':'obstacle'}</button>
    </div>
    </fieldset>
  </section>;
}
