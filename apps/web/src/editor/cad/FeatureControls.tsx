import {useEffect,useRef,useState} from 'react';
import {localRoof} from '../../../../api/src/drawings/rotation';
import {conflict,type Region} from '../../../../api/src/drawings/geometry';
import {dimensions,type Drawing} from '../model';
import {mm} from '../layout/spacing';
import {rectangleInfo,rectangle,featureBox,featureGaps,fmt,isFeature,moveForGap,perimeter,resizeFeature,setFeatures,type WallSettings} from './features';
import {cloneFeature,rotateFeature,type useFeatureEdits} from './featureEdits';
import {fittedEdge,metres,wallLevels} from './roofWalls';
import {RoofSelector,RoofEdgePicker} from './RoofEdgePicker';
import {wallGaps,joinWalls} from './wallTools';
import {villaGaps,adjustVillaGap} from './villaWalls';
import './features.css';

type Props={d:Drawing;change:(d:Drawing)=>boolean;select:(ids:string[])=>void;disabled:boolean};
export function WallBuilder({d,change,select,disabled,settings,set,close}:Props&{
  settings:WallSettings;set:(s:WallSettings)=>void;close:()=>void;
}){
  const [error,fail]=useState('');
  const levels=wallLevels(d.roof);
  const [id,choose]=useState('deck');
  const level=levels.find(l=>l.id===id)??levels[0];
  const {points}=level;
  const [edges,pick]=useState(points.map((_,i)=>i));
  return <form className="feature-panel" aria-label="Wall settings" onSubmit={e=>{
    e.preventDefault();
    try{
      const walls=perimeter(d,settings,edges,level.id);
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
    <RoofSelector levels={levels} level={level} choose={id=>{
      choose(id);fail('');pick(levels.find(l=>l.id===id)!.points.map((_,i)=>i));
    }}/>
    <label>Wall position<select value={settings.outside?'outside':'inside'} onChange={e=>set({...settings,outside:e.target.value==='outside'})}>
      <option value="inside">Inside roof edge</option><option value="outside">Outside roof edge</option>
    </select></label>
    <RoofEdgePicker level={level} edges={edges} pick={pick}/>
    <button className="feature-action" disabled={disabled||!edges.length}>Apply roof walls</button>
    <small>Full edges meet at corners. Existing walls on those edges update in place.</small>
    <button type="button" onClick={close}>Cancel</button>
    {error&&<small role="alert">{error}</small>}
  </form>;
}

export function FeatureControls({d,selected,select,change,disabled,edits,gapFocus,fitRoof}:Props&{fitRoof?:(wall:Region)=>void;selected:string[];edits?:ReturnType<typeof useFeatureEdits>;gapFocus?:{edge:number;face:number}}){
  const [error,fail]=useState('');
  const [reference,choose]=useState('');
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!gapFocus)return;
    choose('deck/'+gapFocus.face);
    const frame=requestAnimationFrame(()=>{
      const input=panel.current?.querySelector<HTMLInputElement>('[data-villa-gap="'+gapFocus.edge+'"]');
      input?.scrollIntoView({block:'nearest'});input?.focus();input?.select();
    });
    return ()=>cancelAnimationFrame(frame);
  },[gapFocus]);
  const features=d.roof.regions?.filter(isFeature)??[];
  const r=features.find(r=>r.id===selected[0]);
  if(!r)return null;
  const shape=rectangleInfo(r),fitted=fittedEdge(d.roof,r);
  const box=featureBox(r),wall=r.kind==='Parapet',gaps=featureGaps(d,r);
  const sides=wall?villaGaps(d,r):[];
  const refs=wall&&sides.length<2?wallGaps(d,r):[];
  const target=refs.find(v=>v.id===reference)??refs.find(v=>v.id==='deck/'+sides[0]?.face)??refs[0];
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
  const straight=wall&&shape.exact;
  const fields={w:straight?(shape.w>shape.h?'Length':'Thickness'):'Width',h:straight?(shape.w>shape.h?'Thickness':'Length'):'Depth',
    height:'Height',margin:'Setback',x:'X',y:'Y'};
  const values={...box,...(straight?{w:shape.w,h:shape.h}:{}),height:r.height,margin:r.margin};
  return <section ref={panel} className="feature-panel" aria-label="Site feature properties">
    <b>{wall?'Wall':'Obstacle'} properties</b>
    {fitted&&<div><b>{fitted.level.label} · {fitted.edge.label}</b>
      <div>Length {metres(fitted.edge.length)} · {fmt(Math.abs(fitted.thickness))} cm thick</div>
    </div>}
    {features.length>1&&<select aria-label="Edit site feature" value={r.id} onChange={e=>{fail('');select([e.target.value]);}}>
      {features.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>}
    <fieldset disabled={disabled}>
    {wall&&r.points.length===4&&fitRoof&&<button type="button" className="feature-action" onClick={()=>fitRoof(r)}>Fit to roof edge</button>}
    <div className="feature-fields">
      {edits&&<><button onClick={edits.copy}>Copy</button><button disabled={!edits.clipboard} onClick={()=>edits.insert()}>Paste</button></>}
      <button onClick={()=>{
        try{const v=cloneFeature(d,r);if(change(setFeatures(d,[v])))select([v.id]);}catch(e){fail((e as Error).message);}
      }}>Duplicate</button>
      <button title="Rotate clockwise (R) or anticlockwise (Shift+R)" onClick={()=>apply(()=>rotateFeature(r,90))}>Rotate 90°</button>
    </div>
    {sides.length>1&&<><b>Villa gaps · cm</b>
      <small>Each gap is measured from the villa to the inside wall face. The corner stays joined.</small>
      {sides.map(g=><form key={r.id+'/'+g.inner+'/'+g.gap} className="feature-fields" onSubmit={e=>{
        e.preventDefault();fail('');
        try{change(adjustVillaGap(d,r,g,Number(new FormData(e.currentTarget).get('gap'))));}
        catch(e){fail((e as Error).message);}
      }}>
        <label>Side {g.face+1} gap (cm)<input data-villa-gap={g.inner} type="number" min="0" step="any" name="gap" required defaultValue={fmt(g.gap)}/></label>
        <button className="feature-action" style={{alignSelf:'end'}}>Set side {g.face+1} gap</button>
      </form>)}
    </>}
    {error&&<small role="alert">{error}</small>}
    {target&&<form key={r.id+target.id+target.gap} onSubmit={event=>{
      event.preventDefault();
      const value=Number(new FormData(event.currentTarget).get('gap')),offset=value-target.gap;
      const g=sides.find(g=>target.id==='deck/'+g.face);
      if(g&&g.distance>0){
        try{fail('');change(adjustVillaGap(d,r,g,value));}
        catch(e){fail((e as Error).message);}
        return;
      }
      apply(()=>({...r,points:r.points.map(p=>({x:p.x+offset*target.dx,y:p.y+offset*target.dy}))}));
    }}>
      <label>Measure from<select value={target.id} onChange={e=>choose(e.target.value)}>
        {refs.map(v=><option key={v.id} value={v.id}>{v.name} · {fmt(v.gap)} cm</option>)}
      </select></label>
      <label>Wall gap (cm)<input data-villa-gap={sides[0]?.inner} name="gap" type="number" min="0" step="any" required
        defaultValue={fmt(sides.find(g=>target.id==='deck/'+g.face)?.gap??target.gap)}/></label>
      <button className="feature-action">Set wall gap</button>
      <small>Moves the selected wall perpendicular to the reference face. Check clearance at projecting corners.</small>
    </form>}
    {wall&&!!otherWalls.length&&<form key={'join'+r.id} onSubmit={event=>{
      event.preventDefault();
      const v=otherWalls.find(v=>v.id===new FormData(event.currentTarget).get('wall'));
      if(!v)return;
      try{
        fail('');
        const next=joinWalls(d,r,v,true);
        if(v.height!==r.height&&!window.confirm('Use '+r.name+' height ('+r.height+' cm) for the combined wall?'))return;
        if(change(next))select([r.id]);
      }catch(e){fail((e as Error).message);}
    }}>
      <label>Join with<select name="wall">{otherWalls.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <button>Join walls</button>
      <small>Adjacent villa walls extend to meet at the corner. Join keeps the selected wall’s name and height.</small>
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
        const dw=get('w')-fmt(values.w),dh=get('h')-fmt(values.h);
        const dx=get('x')-fmt(box.x),dy=get('y')-fmt(box.y);
        let next=r;
        if(straight&&(dw||dh||dx||dy)){
          const [a,b,,c]=r.points;
          next={...r,points:r.points.map((p,i)=>{
            const u=(i===1||i===2?1:0)*dw/shape.w,v=(i>=2?1:0)*dh/shape.h;
            return {x:p.x+dx+u*(b.x-a.x)+v*(c.x-a.x),y:p.y+dy+u*(b.y-a.y)+v*(c.y-a.y)};
          })};
        }else if(dw||dh||dx||dy){
          if(sides.length>1&&(dw||dh))throw Error('Adjust the villa gaps to resize a joined corner.');
          next=resizeFeature(r,{x:box.x+dx,y:box.y+dy,w:box.w+dw,h:box.h+dh});
        }
        if(!wall&&shape.exact&&!rectangleInfo(next).exact)throw Error('Use Length and Side width above to keep right angles.');
        return {...(get('turn')?rotateFeature(next,get('turn')):next),name:String(data.get('name')).trim()||r.name,height:get('height'),margin:get('margin')};
      });
    }}>
      {!wall&&<b>Plan bounds &amp; height</b>}
      <input name="name" aria-label="Feature name" required maxLength={60} defaultValue={r.name}/>
      <div className="feature-fields">{(Object.keys(fields) as (keyof typeof fields)[]).map(key=>
        sides.length>1&&(key==='w'||key==='h')?<input key={key} name={key} type="hidden" value={fmt(values[key])}/>:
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
    <div className="feature-fields">
      <button onClick={()=>apply(()=>({...r,kind:wall?'Obstacle':'Parapet'}))}>{wall?'Make obstacle':'Make wall'}</button>
      <button onClick={()=>{if(change({...d,roof:{...d.roof,regions:d.roof.regions?.filter(v=>v.id!==r.id)}}))select([]);}}>Delete {wall?'wall':'obstacle'}</button>
    </div>
    </fieldset>
  </section>;
}
