import {useMemo,useState} from 'react';
import type {Model} from '../../../../api/src/catalog';
import {keyOf} from '../../../../api/src/projects/catalog-links';
import {dimensions,type Drawing} from '../model';
import {roofBox} from '../cad/roofGeometry';
import {roofDimensions} from './gridFit';
import {moduleFit,type Spacing,type ModuleFit} from './moduleFit';
import './module-fit.css';

export function useModulePreview(d:Drawing,model?:Model,spacing?:Spacing){
  const key=model?keyOf(model):'';
  const [choice,set]=useState<{key:string;arrange?:boolean;expand?:boolean}>({key:''});
  const arrange=key===choice.key?choice.arrange:undefined,expand=key===choice.key&&!!choice.expand;
  const fit=useMemo(()=>{
    if(model?.data.kind!=='module')return;
    const {widthMm,heightMm}=model.data;
    return moduleFit(d,{widthMm,heightMm},{spacing,arrange:arrange??false,expand});
  },[d,model,spacing,arrange,expand]);
  return {fit,preview:fit&&<ModuleFitPreview d={d} fit={fit} expand={expand}
    arrange={on=>set({key,arrange:on,expand:false})} grow={on=>set({key,arrange,expand:on})}/>};
}

function Sketch({d,fit}:{d:Drawing;fit:ModuleFit}){
  const roof=fit.proposed?.roof??d.roof;
  const {left,top,width,height,points}=roofBox(roof);
  const vertices=(path:typeof points)=>path.map(p=>p.x+','+p.y).join(' ');
  const placed=fit.count&&fit.proposed?fit.proposed.panels.filter(p=>!p.variant).map(p=>({...p,...dimensions(p)})):fit.slots;
  const edge=Math.max(width,height)*.009;
  const blockers=[...roof.exclusions??[],...roof.regions?.filter(r=>r.kind!=='Roof face'&&r.kind!=='Mounting area').map(r=>r.points)??[]];
  return <svg viewBox={[left,top,width,height].join(' ')} role="img" aria-label={fit.count&&fit.proposed?'Proposed layout':'Current roof grid preview'}>
    <polygon points={vertices(points)} fill="#1a3246" stroke="#8eacbe" strokeWidth={edge}/>
    {blockers.map((p,i)=><polygon key={i} points={vertices(p)} fill="#bc8054"/>)}
    <path fill="#52cfbe" stroke="#143343" strokeWidth={edge*.55} d={placed.map(p=>'M'+p.x+' '+p.y+'h'+p.w+'v'+p.h+'h-'+p.w+'Z').join(' ')}/>
    {d.panels.filter(p=>p.variant).map(p=><rect key={p.id} x={p.x} y={p.y} width={dimensions(p).w} height={dimensions(p).h} fill="#9aaff8"/>)}
    {d.inverters.map(v=><rect key={v.id} x={v.x} y={v.y} width={100} height={96} fill="#ffbb66"/>)}
    {roof!==d.roof&&<polygon points={vertices(roofBox(d.roof).points)} stroke="#fff" strokeDasharray={edge*2} strokeWidth={edge} fill="none"/>}
  </svg>;
}

function ModuleFitPreview({d,fit,arrange,expand,grow}:{
  d:Drawing;fit:ModuleFit;expand:boolean;arrange:(value:boolean)=>void;grow:(value:boolean)=>void
}){
  const {count,spacing,portrait,landscape,capacity,proposed,expanded,problem}=fit;
  return <section className="module-fit" aria-label="Panel fit preview">
    <Sketch d={d} fit={fit}/>
    <div className="fit-details">
      {!!count&&!fit.arrange&&<div className="fit-heading"><strong>Keep current arrangement</strong>
        <span>{count} panels · {d.structures?.length??0} structures · Wiring unchanged</span></div>}
      <details open={!count||fit.arrange}><summary>Grid capacity estimate · {capacity} panels</summary>
      <div className="fit-heading"><strong>{capacity} {capacity===1?'panel fits':'panels fit'} on {fit.area??'current roof'}</strong>
        <span>Portrait {portrait} · Landscape {landscape}</span></div>
      <small>Grid estimate · {spacing.gapX} cm column gap · {spacing.gapY} cm row gap</small></details>
      {!!count&&<div className="fit-options">
        <label><input type="checkbox" name="arrange" checked={fit.arrange} onChange={e=>arrange(e.target.checked)}/> Auto-arrange panels</label>
        {expanded&&<label><input type="checkbox" name="expand" checked={expand} onChange={e=>grow(e.target.checked)}/> Expand roof to {roofDimensions(expanded)}</label>}
      </div>}
      {fit.warning&&<small role="alert">{fit.warning} Applying keeps the original positions and frame sizes. Review clearances in Validation.</small>}
      {problem?<small role="alert">{problem}</small>:!!count&&proposed&&<small className="fit-result">
        {fit.arrange?'Rearrange '+count+' · '+(proposed.panels.find(p=>!p.variant)?.landscape?'Landscape':'Portrait'):'Keep existing positions'}
        {proposed.roof===d.roof?' · Roof unchanged':' · All panels retained'}
      </small>}
    </div>
  </section>;
}
