import {LayerSettings} from './import/PlanLayers';
import {PlanAlignment} from './PlanAlignment';
import { fillRoof, type Drawing } from '../model';
import {roofBox,sizeRoof} from './roofGeometry';
import type { Roof } from '../../../../api/src/drawings/geometry';

type Props = {
  importRoof?:()=>void;
  editLayers?:()=>void;
  drawing: Drawing;
  change: (next: Drawing) => boolean;
  fit:()=>void;
  message: (text: string) => void;
};

export function RoofControls({drawing,change,message,fit,importRoof,editLayers}: Props) {
  const roof = drawing.roof;
  const shape=roof.boundary;
  const size=roofBox(roof);
  function resize(axis:'width'|'height',value:number){
    try{return update(sizeRoof(roof,axis,value));}
    catch(error){message((error as Error).message);return false;}
  }
  function update(patch: Partial<Roof>) {
    const next = {...roof,...patch};
    const bounds=roofBox(next);
    if (bounds.rectangle && Math.min(bounds.width,bounds.height)<=2*next.setback) {
      message('The setback must be smaller than half the shortest roof dimension.');
      return false;
    }
    message('');
    if(!change({...drawing,roof:next}))return false;
    if('width' in patch||'height' in patch||'boundary' in patch)requestAnimationFrame(fit);
    return true;
  }

  function field(key: 'width'|'height'|'setback'|'gap'|'clearance', label: string) {
    const dimension=key==='width'||key==='height';
    const value=dimension?Number(size[key].toFixed(4)):roof[key]??(key==='gap'?10:0);
    const maximum=shape&&dimension?20000:10000;
    return <label>{label} (cm)
      <input key={key+value} type="number" step="any" min="0" max={maximum} defaultValue={value}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={event=>{
        const number=event.target.valueAsNumber;
        if (!Number.isFinite(number) || number<0 || number>maximum) {
          message('Enter a distance from 0 to '+maximum+' cm.');
          event.target.value=String(value);
        } else if (number!==value && !(dimension?resize(key,number):update({[key]:number}))) event.target.value=String(value);
      }}/>
    </label>;
  }

  return <details className="roof-settings"><summary>Roof and array</summary>
    {importRoof&&<button disabled={drawing.roofPlan?.locked} onClick={importRoof}>{drawing.roofPlan?'Replace roof plan':'Import roof plan'}</button>}
    {drawing.roofPlan&&<div style={{display:'grid',gap:8,marginBlock:8}}>
      {!!drawing.roofPlan.layers?.length&&<small>{drawing.roofPlan.source?.toUpperCase()} · {drawing.roofPlan.layers.length} source layers</small>}
      {drawing.roofPlan.png&&<small>{drawing.roofPlan.source==='image'||drawing.roofPlan.layers?'Image':'PDF · Page '+drawing.roofPlan.page} · Scale check {(drawing.roofPlan.measured/100).toFixed(3)} m / {drawing.roofPlan.expected/100} m</small>}
      <small>The plan moves and turns with the main building. Editing individual corners keeps it fixed.</small>
      {importRoof&&<>
        <PlanAlignment d={drawing} change={change}/>
        <LayerSettings name="plan" layer={drawing.roofPlan} change={v=>change({...drawing,roofPlan:{...drawing.roofPlan!,...v}})}/>
        {drawing.roofPlan.png&&<>
          <label style={{display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={!!drawing.roofPlan.paper}
            onChange={e=>change({...drawing,roofPlan:{...drawing.roofPlan!,paper:e.target.checked}})}/> Original plan colours</label>
          <label style={{display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={!!drawing.roofPlan.enhance}
            onChange={e=>change({...drawing,roofPlan:{...drawing.roofPlan!,enhance:e.target.checked}})}/> Darken faint lines</label>
        </>}
        {!!drawing.roofPlan.layers?.length&&<button disabled={drawing.roofPlan.locked} onClick={editLayers}>Edit CAD layers</button>}
        <button disabled={drawing.roofPlan.locked||drawing.roofPlan.layers?.some(l=>l.locked)} onClick={()=>change({...drawing,roofPlan:undefined})}>Remove plan, keep roof</button>
      </>}
    </div>}
    <div className="coords">{field('width','Roof width')}{field('height','Roof height')}</div>
    <small>{(size.width/100).toFixed(2)} × {(size.height/100).toFixed(2)} m · {shape?'Scales the outline from the top left. ':''}Equipment stays in place.</small>
    {shape&&!size.rectangle&&<button onClick={()=>update({boundary:undefined})}>Restore rectangular roof</button>}
    {field('setback','Roof setback')}
    {roof.exclusions?.length ? <>
      {field('clearance','Exclusion clearance')}
      {roof.exclusions.map((_,i)=><button key={i} onClick={()=>update({exclusions:roof.exclusions?.filter((_,index)=>index!==i)})}>Remove zone {i+1}</button>)}
    </> : null}
    <label>Array orientation<select value={roof.landscape?'landscape':'portrait'} onChange={event=>update({landscape:event.target.value==='landscape'})}>
      <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
    </select></label>
    {field('gap','Module gap')}
    <button onClick={()=>{
      const next=fillRoof(drawing);
      if(next.panels.length===drawing.panels.length) {
        message('No free grid positions within the setback and module limit.');
        return;
      }
      change(next);
      message('');
    }}>Fill available roof</button>
  </details>;
}
