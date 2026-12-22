import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Drawing,Point} from '../model';
import {calibration,cropPlan,metres,traceRoof} from './planCalibration';
import {PlanFeatureEditor,useFeatureEditor} from './PlanFeatureEditor';
import {RoofSideEditor} from './RoofSideEditor';
import {PlanViewport} from './PlanViewport';
import {PlanTraceTools} from './PlanTraceTools';
import {usePlanTrace} from './usePlanTrace';
import {applyPlanObjects,importProblem} from './planObjects';
import {usePlanPage} from './usePlanPage';
import {CadReview} from './import/CadReview';
import {ScaleReview,DimensionChecks,DimensionHints} from './ScaleReview';
import {useDimensionReader} from './useDimensionReader';
import {unitCm,type Dimension} from './planDimensions';
import './roof-plan.css';

type Props={editingLayers?:boolean;drawing:Drawing;close:()=>void;apply:(drawing:Drawing)=>boolean};
const steps=['Set scale','Check scale','Trace roof','Review'];
const validValue=(value:string)=>value!==''&&Number.isFinite(Number(value));
export default function RoofPlanImport({drawing,close,apply,editingLayers}:Props){
  const [cad,setCad]=useState<File>(),[revision,reload]=useState(0);
  const [origin,align]=useState<Point>();
  const [aligning,setAligning]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const pdf=usePlanPage();
  const [crop,box]=useState<Point[]>(),[full,keep]=useState(false);
  const [paper,colour]=useState(false),[enhance,darken]=useState(false);
  const [keepCad,retain]=useState(true);
  const [stage,step]=useState(0),[refs,setRefs]=useState<Point[]>([]);
  const [base,reference]=useState(''),[check,expected]=useState('');
  const lengthInput=useRef<HTMLInputElement>(null);
  const [sideValue,setSide]=useState<string>();
  const [edge,setEdge]=useState(0),[known,measure]=useState('');
  const [north,setNorth]=useState(String(drawing.roof.north??0));
  const [setback,setMargin]=useState(String(drawing.roof.setback));
  const [error,fail]=useState('');
  const [agree,accept]=useState(false);
  const reader=useDimensionReader(pdf.canvas,pdf.labels);
  const autoReview=reader.active&&stage===0;
  const anchors=reader.active?reader.refs:refs;
  const referenceCm=reader.active?reader.base:Number(base)*100;
  const expectedCm=reader.active?reader.check:Number(check)*100;
  const result=calibration(anchors,referenceCm,expectedCm);
  function invalidate(){accept(false);fail('');setEdge(0);measure('');setSide(undefined);}
  function selectSide(index:number){
    setEdge(index);measure('');setSide(undefined);accept(false);
    const input=lengthInput.current;
    if(input){input.focus({preventScroll:true});input.select();input.closest('section')?.scrollIntoView({block:'nearest'});}
  }
  const edit=usePlanTrace(pdf.canvas,result.scale,anchors,invalidate,pdf.roofMarks,pdf.notes);
  const {roof:outline,items}=edit.draft;
  const shape=traceRoof(outline,result.scale);
  const issue=importProblem(drawing,edit.draft,result.scale);
  const {measured,scale,valid}=result;
  const feature=useFeatureEditor(edit,pdf.canvas,scale,()=>accept(false));
  const tracing=stage>=2,review=stage===3;
  const sides=!!shape&&tracing&&(review||edit.closed)&&edit.active<0&&!edit.action&&!edit.busy;
  useEffect(()=>{if(!sides)setSide(undefined);},[sides]);
  const current=tracing?edit.points:anchors;
  const count=current.length-(stage===1?2:0);
  const length=shape?.lengths[edge];
  const diff=known&&length?length-Number(known)*100:0;
  const northValid=validValue(north)&&Number(north)>=0&&Number(north)<=360;
  const marginValid=!!shape&&validValue(setback)&&Number(setback)>=0&&Number(setback)*2<Math.min(shape.width,shape.height);
  const roofCheck=!known||(Number(known)>0&&Math.abs(diff)<=Number(known));
  const pendingEdit=!!edit.preview||tracing&&feature.error||sides&&sideValue!==undefined;
  const ready=pendingEdit?false:autoReview?valid:stage===0?!!scale:stage===1?valid:stage===2?!!shape&&!issue&&!edit.busy&&!edit.action:
    valid&&shape&&!issue&&marginValid&&northValid&&roofCheck&&agree;
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  function reset(){
    box(undefined);keep(false);colour(false);retain(true);reader.setManual(false);setNorth(String(drawing.roof.north??0));
    align(undefined);setAligning(false);
    step(0);setSide(undefined);setRefs([]);edit.reset();reference('');expected('');measure('');setEdge(0);fail('');accept(false);
  }
  function rotate(angle:number){
    if(!Number.isFinite(angle)||edit.busy||pendingEdit)return;
    const value=+((angle%360).toFixed(4)),delta=value-pdf.rotation;
    const map=pdf.turn(value);
    if(anchors.length){
      setRefs(anchors.map(map));
      if(reader.active){reference(String(referenceCm/100));expected(String(expectedCm/100));}
      reader.setManual(true);
    }
    if(stage>=2&&northValid)setNorth(String(+(((Number(north)+delta)%360+360)%360).toFixed(4)));
    edit.turn(map);
  }
  function change(points:Point[],moving=false){
    accept(false);fail('');
    if(tracing)edit.change(points,moving);
    else if(autoReview)reader.move(points);
    else {reader.setManual(true);setRefs(points);}
  }
  function useDistance(line:Dimension){
    change([...(stage?refs.slice(0,2):[]),line.a,line.b]);
    (stage?expected:reference)(String(line.value*unitCm[line.unit]/100));
  }
  function background(bounds:{left:number;top:number;w:number;h:number}){
    const canvas=pdf.canvas!;
    const saved=full?{left:0,top:0,w:canvas.width,h:canvas.height}:bounds;
    const width=saved.w*scale,height=saved.h*scale;
    if(Math.max(width,height)>10000)throw Error('The full plan is over 100 m. Crop the work area or keep the roof only.');
    return {width,height,page:pdf.page,source:pdf.image?'image' as const:undefined,png:cropPlan(canvas,saved),
      imageOffset:full?{x:-bounds.left*scale,y:-bounds.top*scale}:undefined,paper,enhance,
      reference:referenceCm,expected:expectedCm,measured};
  }
  const display=<>
    <label className="rp-confirm"><input type="checkbox" role="switch" checked={full} onChange={e=>{keep(e.target.checked);accept(false);fail('');}}/>Keep full plan around roof</label>
    <small>{full?'The whole visible page, including any notes and title block, will appear in 2D. Crop the work area first to exclude them.':'Only the roof bounds will be saved as a background.'}</small>
    <label className="rp-confirm"><input type="checkbox" role="switch" checked={paper} onChange={e=>{colour(e.target.checked);accept(false);}}/>Original plan colours in 2D</label>
  </>;
  const contrast=<label className="rp-confirm"><input type="checkbox" role="switch" checked={enhance} onChange={e=>darken(e.target.checked)}/>Darken faint lines</label>;
  function next(){
    if(!ready||!pdf.canvas)return;
    if(!review){
      if(stage===2){edit.select(-1);edit.viewport.focus&&edit.focusRoof();}
      step(stage+1);accept(false);return;
    }
    if(!shape)return;
    try{
      const {boundary,width,height}=shape;
      const roof={...drawing.roof,boundary,width,height,north:Number(north),setback:Number(setback)};
      const roofPlan=background(shape);
      if(!apply(applyPlanObjects({...drawing,roof,roofPlan},items,scale,shape.left,shape.top)))fail('Could not update this drawing. Check the edit lock and pending changes.');
    }catch(e){fail((e as Error).message);}
  }
  const source=cad??pdf.file;
  const area=origin&&scale?{left:origin.x,top:origin.y,w:drawing.roof.width/scale,h:drawing.roof.height/scale}:undefined;
  const fits=area&&pdf.canvas&&area.left>=0&&area.top>=0&&area.left+area.w<=pdf.canvas.width+.01&&area.top+area.h<=pdf.canvas.height+.01;
  function replace(){
    if(!area||!pdf.canvas||!fits||!agree||!valid)return;
    try{
      const existing=drawing.roofPlan;
      const roofPlan={...background(area),opacity:existing?.opacity,...(keepCad&&existing?.layers?.length?
        {source:existing.source,layers:existing.layers,cadRotationDeg:existing.cadRotationDeg}:{})};
      if(!apply({...drawing,roofPlan}))fail('Could not replace the plan. Check the edit lock.');
    }catch(e){fail((e as Error).message);}
  }
  const hasObjects=!!(drawing.panels.length||drawing.structures?.length||drawing.roof.regions?.length||
    drawing.inverters.length||drawing.dimensions?.length||drawing.roof.exclusions?.length);
  return createPortal(<dialog ref={dialog} className={'roof-import'+(source||editingLayers?' has-file':'')} aria-labelledby="rp-title"
    onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>e.stopPropagation()}>
    <header><h2 id="rp-title">{editingLayers?'Edit CAD layers':'Import roof plan'}</h2>
      <span title={source?.name}>{source?.name}</span>
      {pdf.pages&&<label>Page <select value={pdf.page} aria-label="PDF page" onChange={e=>{reset();pdf.go(Number(e.target.value));}}>
        {Array.from({length:pdf.pages},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </select> of {pdf.pages}</label>}
      {source&&<button onClick={()=>dialog.current?.querySelector('input')?.click()}>Change file</button>}
      <button aria-label="Close import" onClick={close}>×</button>
    </header>
    <input type="file" hidden aria-label="Roof plan file" accept=".dxf,.dwg,.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={e=>{
      const file=e.target.files?.[0];
      if(file){
        reset();
        const vector=/\.(dxf|dwg)$/i.test(file.name);
        reload(n=>n+1);setCad(vector?file:undefined);pdf.select(vector?undefined:file);e.target.value='';
      }
    }}/>
    {editingLayers||cad?<CadReview key={revision} drawing={drawing} file={cad} apply={apply} close={close}/>:!pdf.file?<div className="rp-start">
      <h3>Use a dimensioned plan</h3>
      <p>Choose a PDF, plan image, DXF or DWG. SolarCAD looks for dimension lines on this device. Confirm the scale, then review the roof, walls and obstacles.</p>
      <button className="rp-primary" onClick={()=>dialog.current?.querySelector('input')?.click()}>Choose PDF, image or CAD</button>
      <small>PDF, PNG, JPEG or WebP up to 64 MB · DXF or DWG up to 32 MB. Only the calibrated crop or converted linework is saved.</small>
    </div>:!pdf.canvas?<div className="rp-start" role="status">{pdf.error||(pdf.image?'Opening image…':'Opening page '+pdf.page+'…')}</div>:
    crop?<><div className="rp-body">
      <PlanViewport {...edit.viewport} page={pdf.canvas} cropping enhance={enhance} closed={false} tracing={false}
        points={crop} change={pts=>box(pts)} scale={0} close={()=>{}} review={false} edge={0} checking={false}/>
      <aside><strong>Crop work area</strong><p>Click two opposite corners around the villa. Include the plot, cables and two printed dimensions for scale. Drag either corner to adjust.</p>
        {contrast}<small>Cropping restarts scale and tracing. The original file stays unchanged.</small>
        <button onClick={()=>box([])}>Clear corners</button></aside>
    </div><footer><button onClick={()=>box(undefined)}>Cancel crop</button>
      <button className="rp-primary" disabled={crop.length!==2||Math.min(Math.abs(crop[0].x-crop[1].x),Math.abs(crop[0].y-crop[1].y))<64}
        onClick={()=>{reset();pdf.crop(crop[0],crop[1]);keep(true);colour(true);}}>Use work area</button></footer></>:
    aligning?<><div className="rp-body">
      <PlanViewport {...edit.viewport} page={pdf.canvas} enhance={enhance} align={drawing} focus={undefined} closed={false} tracing={false}
        points={origin?[origin]:[]} scale={scale} change={pts=>{align(pts.at(-1));accept(false);fail('');}}
        pick={p=>{align(p);accept(false);fail('');}} close={()=>{}} review={false} edge={0} checking={false}/>
      <aside>
        <strong>Align existing design</strong>
        <p>Click the top left of the roof bounds. Drag the point until the existing outline and structures match the plan.</p>
        <div className="rp-result">{metres(drawing.roof.width)} × {metres(drawing.roof.height)}</div>
        {origin&&<div className="rp-pair">{(['x','y'] as const).map(k=><label key={k}>Origin {k} (px)
          <input type="number" value={origin[k]} onChange={e=>{align({...origin,[k]:Number(e.target.value)});accept(false);}}/></label>)}</div>}
        {origin&&!fits&&<small className="rp-warning">The entire roof must fit on this page. Check the origin or scale.</small>}
        <small>Only the background will change. All existing site objects keep their positions.</small>
        {display}{contrast}
        {!!drawing.roofPlan?.layers?.length&&<label className="rp-confirm">
          <input type="checkbox" role="switch" checked={keepCad} disabled={drawing.roofPlan.layers.some(l=>l.locked)}
            onChange={e=>{retain(e.target.checked);accept(false);}}/>Keep editable CAD layers</label>}
        <label className="rp-confirm"><input type="checkbox" disabled={!fits} checked={agree} onChange={e=>accept(e.target.checked)}/>I checked the alignment.</label>
        {error&&<p className="rp-warning">{error}</p>}
      </aside>
    </div><footer><button onClick={close}>Cancel</button><button onClick={()=>{setAligning(false);accept(false);}}>Back</button>
      <button className="rp-primary" onClick={replace} disabled={!fits||!agree}>Replace background</button></footer></>:
    <><div className="rp-body">
      <PlanViewport key={pdf.page+'-'+pdf.rotation} page={pdf.canvas} enhance={enhance} {...edit.viewport} focus={tracing?edit.viewport.focus:undefined}
        feature={tracing&&feature.measurements?{measurements:feature.measurements,side:feature.side,focus:feature.focus}:undefined}
        closed={tracing&&(review||edit.closed)} tracing={tracing} points={current} scale={scale}
        change={change} close={()=>{if(stage===2&&shape)next();}} review={review} edge={edge} onSide={sides?selectSide:undefined} checking={stage===1}/>
      <aside>
        <div className="rp-steps">{steps.map((name,i)=><span key={name} className={i<=(autoReview?1:stage)?'done':''}/>)}</div>
        <small>{autoReview?'STEPS 1–2':'STEP '+(stage+1)} OF 4</small><h3>{autoReview?'Review scale':steps[stage]}</h3>
        {!stage&&<div className="rp-pair"><button onClick={()=>box([])}>Crop work area</button>
          {pdf.cropped&&<button onClick={()=>{reset();pdf.restore();}}>Restore page</button>}</div>}
        {!review&&<>
          <div className="rp-pair">
            <button disabled={edit.busy||!!pendingEdit} onClick={()=>rotate(pdf.rotation-90)}>↶ Left 90°</button>
            <button disabled={edit.busy||!!pendingEdit} onClick={()=>rotate(pdf.rotation+90)}>↷ Right 90°</button>
          </div>
          <details open={!!pdf.suggested} className="rp-list">
          <summary>Page rotation · {pdf.rotation}°</summary>
          <small>Scale points and traces turn with the page. Check north before applying.</small>
          <div className="rp-pair">
            <label>Rotation (°)<input key={pdf.rotation} type="number" min="-360" max="360" step="any" defaultValue={pdf.rotation} disabled={edit.busy||!!pendingEdit}
              onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
              onBlur={e=>{const n=e.target.valueAsNumber;if(Math.abs(n)<=360&&n!==pdf.rotation)rotate(n);else e.target.value=String(pdf.rotation);}}/></label>
            <button disabled={edit.busy||!!pendingEdit} onClick={()=>rotate(pdf.rotation?0:pdf.suggested)}>{pdf.rotation?'Original':'Automatic'}</button>
          </div></details></>}
        {contrast}
        {review&&display}
        {(autoReview||stage===1||review)&&<DimensionChecks lines={reader.lines} scale={scale}/>}
        {autoReview?<ScaleReview page={pdf.canvas} reader={reader} result={result} manual={()=>{
          reader.setManual(true);setRefs([]);reference('');expected('');invalidate();
        }}/>:!tracing?<><DimensionHints reader={reader} use={useDistance} restore={()=>{reader.reset();step(0);invalidate();}}/><p>{stage===0?'Click both ends of a long marked distance. Use the actual corners, then enter the printed length.':
          'Click two more points along a different direction. Check the result against a second marked length.'}</p>
          <strong>{stage===0?'A – B':'C – D'} · {count} of 2 points</strong>
          <label>{stage===0?'Reference length (m)':'Check length (m)'}
            <input type="number" min="0" max="1000" step="any" value={stage===0?base:check} placeholder="Metres"
              onChange={e=>{reader.setManual(true);(stage===0?reference:expected)(e.target.value);accept(false);}}/></label>
          {stage===0&&<small>Page size and zoom can change a printed scale. Use a dimension line.</small>}
          {stage===1&&count===2&&<div role="status" className="rp-result">
            <span>Measured <b>{metres(measured)}</b></span>
            {Number(check)>0&&<span>Difference <b>{((measured-Number(check)*100)*10).toFixed(1)} mm · {(result.error*100).toFixed(2)}%</b></span>}
            {!result.independent?<p className="rp-warning">Use a second line across the plan, ideally perpendicular to the first.</p>:
              Number(check)>0&&(valid?<strong>Within 1% · Check the roof separately</strong>:
                <p className="rp-warning">Over 1% difference. Check points, units and page distortion before tracing.</p>)}
          </div>}
        </>:<>
          <PlanFeatureEditor edit={edit} feature={feature} scale={scale} review={review}/>
          {sides&&<RoofSideEditor edit={edit} page={pdf.canvas} scale={scale} edge={edge} select={selectSide}
            lengths={shape.lengths} lines={reader.lines} input={lengthInput} value={sideValue}
            change={v=>{setSide(v);accept(false);}}/>}
          {edit.item?null:shape?<div className="rp-result">
            <span>Roof width <b>{metres(shape.width)}</b></span>
            <span>Roof depth <b>{metres(shape.height)}</b></span>
            <span>Gross area <b>{shape.area.toFixed(2)} m²</b></span>
          </div>:outline.length>=3&&<p className="rp-warning">Check for crossing edges, repeated corners or a span over 100 m.</p>}
          <PlanTraceTools edit={edit} scale={scale} review={review}/>
          {issue&&<small className="rp-warning">{issue}</small>}
          {review&&shape&&<>
            {(!edit.item||known)&&<><small>Optional cross-check · Side {edge+1}</small>
            <label>Known roof edge (m)<input type="number" min="0" step="any" value={known} placeholder="Optional site measurement"
              onChange={e=>{measure(e.target.value);accept(false);}}/></label>
            {known?<small className={roofCheck?'':'rp-warning'}>Difference {(diff*10).toFixed(1)} mm{!roofCheck&&' · Check the trace or scale (over 1% difference).'}</small>:
              <small>Compare an edge with an architectural plan or site measurement. Scale alone cannot verify the roof.</small>}
            {Number(known)>0&&Math.abs(diff)>.05&&<button onClick={()=>{
              selectSide(edge);setSide(known);
            }}>Use measurement for side {edge+1}</button>}</>}
            <div className="rp-pair">
              <label>Setback (cm)<input type="number" min="0" step="any" value={setback} onChange={e=>{setMargin(e.target.value);accept(false);}}/></label>
              <label>North (° CW)<input type="number" min="0" max="360" step="any" value={north} onChange={e=>{setNorth(e.target.value);accept(false);}}/></label>
            </div>
            {!marginValid&&<small className="rp-warning">Setback must be less than half the smaller span.</small>}
            {!northValid&&<small className="rp-warning">Enter north clockwise from page up, 0–360°.</small>}
            <small>The trace replaces the current roof. {hasObjects?'Existing objects stay at their original coordinates. Check their positions or start in a blank drawing.':'Check setbacks and north before applying.'}</small>
            <label className="rp-confirm"><input type="checkbox" disabled={!!edit.preview} checked={agree} onChange={e=>accept(e.target.checked)}/>I reviewed the outline, dimensions{items.length?' and feature heights':''}.</label>
          </>}
        </>}
        {!tracing&&!autoReview&&<div className="rp-pair">
          <button disabled={!count} onClick={()=>change(current.slice(0,-1))}>Undo point</button>
          <button disabled={!count} onClick={()=>change(stage===1?refs.slice(0,2):[])}>Clear points</button>
        </div>}
        {error&&<p role="alert" className="rp-warning">{error}</p>}
      </aside>
    </div>
    <footer><small>Scroll to zoom · Drag the page to pan{edit.item?' · Drag the object or a square handle':sides?' · Click a side length to edit':' · Drag a point to adjust'}</small>
      <button onClick={close}>Cancel</button>
      {!!stage&&<button disabled={edit.busy} onClick={()=>{
        if(stage===1)setRefs(refs.slice(0,2));
        if(stage===2)edit.begin();
        step(stage===2&&reader.active?0:stage-1);accept(false);fail('');
      }}>Back</button>}
      {(autoReview||stage===1)&&<button disabled={!ready} onClick={()=>{setAligning(true);accept(false);}}>Replace background only</button>}
      {(autoReview||stage===1)&&<button disabled={!ready} onClick={()=>{
        keep(true);colour(true);setAligning(true);accept(false);
        align({x:Math.max(0,(pdf.canvas!.width-drawing.roof.width/scale)/2),y:Math.max(0,(pdf.canvas!.height-drawing.roof.height/scale)/2)});
      }}>Place plan in 2D</button>}
      {(autoReview||stage===1)&&<button disabled={!ready} className="rp-primary" onClick={()=>{step(2);void edit.detect();}}>
        {autoReview?'Confirm scale & trace':'Auto-detect'}</button>}
      <button className={stage===1||autoReview?'':'rp-primary'} disabled={!ready} onClick={()=>autoReview?step(2):next()}>
        {autoReview?(outline.length?'Keep trace':'Trace manually'):['Set scale','Trace roof','Review','Confirm roof'][stage]}</button>
    </footer></>}
  </dialog>,document.body);
}
