import {useEffect,useRef,useState} from 'react';
import {dimensions,uid,type Drawing,type Point} from '../../model';
import {setFeatures} from '../features';
import {distance,metres,traceRoof} from '../planCalibration';
import {LayerSettings,Linework} from './PlanLayers';
import {svgTurn} from '../../../../../api/src/drawings/rotation';
import {CadScope} from './CadScope';
import {bounds,units,type Path,type Sheet,type Role} from './cadModel';
import {categories} from './recognition';
import {footprintsOverlap,mainOutline,type PlanLayer,type Region} from '../../../../../api/src/drawings/geometry';

type Props={file?:File;drawing:Drawing;close:()=>void;apply:(drawing:Drawing)=>boolean};
function Coordinate({value,update}:{value:number;update:(n:number)=>void}){
  const [entry,change]=useState<string>();
  return <input type="number" step="any" value={entry??value} onChange={e=>{
    change(e.target.value);
    if(Number.isFinite(e.target.valueAsNumber))update(e.target.valueAsNumber);
  }} onBlur={()=>change(undefined)}/>;
}

function saved(layers:PlanLayer[]):Sheet{
  return {units:5,skipped:0,layers:layers.map(({paths,...style})=>style),
    paths:layers.flatMap(l=>l.paths.map(p=>({...p,layer:l.name,role:'Linework' as const,height:100})))};
}
export function CadReview(props:Props){
  const {file,drawing}=props;
  const [sheet,set]=useState<Sheet>(()=>saved(file?[]:drawing.roofPlan?.layers??[]));
  const [error,fail]=useState('');
  useEffect(()=>{
    if(!file)return;
    const worker=new Worker(new URL('./cad.worker.ts',import.meta.url),{type:'module'});
    const stop=()=>{worker.terminate();clearTimeout(timeout);};
    const timeout=setTimeout(()=>{stop();fail('Conversion timed out. Export a smaller roof area.');},45000);
    worker.onerror=()=>{stop();fail('Conversion failed. Try an ASCII DXF export.');};
    worker.onmessage=({data})=>{stop();if(data.error)fail(data.error);else set(data);};
    worker.postMessage(file);
    return stop;
  },[file]);
  if(sheet.blocks)return <CadScope sheet={sheet} close={props.close} editor={(initial,back)=><Editor initial={initial} back={back} {...props}/>}/>;
  return sheet.paths.length?<Editor initial={sheet} {...props}/>:<div className="rp-start" role="status">
    {error||'Reading CAD layers on this device…'}</div>;
}

export function DesignOverlay({drawing:d}:{drawing:Drawing}){
  const {width,height,boundary,regions}=d.roof;
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const outline=boundary??[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}];
  return <g fill="none" stroke="#00bda1" strokeWidth={2} pointerEvents="none">
    <polygon points={outline.map(p=>p.x+','+p.y).join(' ')} fill="#24e3c311" vectorEffect="non-scaling-stroke"/>
    {d.structures?.map(r=><rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} transform={svgTurn(r)} stroke="#ff9600"/>)}
    {d.panels.map(p=>{
      const size=dimensions(p),frame=frames.get(p.structureId??'')??{...p,...size};
      return <rect key={p.id} x={p.x} y={p.y} width={size.w} height={size.h} transform={svgTurn(frame)} fill="#0090ff40" stroke="#007acc"/>;
    })}
    {regions?.map(r=><polygon key={r.id} points={r.points.map(p=>p.x+','+p.y).join(' ')} stroke="#ec5682"/>)}
  </g>;
}

function Editor({drawing:d,file,initial,apply,close,back}:Props&{initial:Sheet;back?:()=>void}){
  const editing=!file;
  const first=Math.max(0,initial.paths.findIndex(p=>p.role==='Roof'));
  const [index,select]=useState(first),[vertex,mark]=useState(0);
  const [roof,choose]=useState(first),[paths,set]=useState(initial.paths),[layers,style]=useState(initial.layers);
  const [unit,convert]=useState(initial.units),[agree,accept]=useState(false),[error,fail]=useState('');
  const [background,replace]=useState(editing||!initial.paths.some(p=>p.role==='Roof')),[offset,shift]=useState({x:0,y:0});
  const [zoom,magnify]=useState(1),[camera,aim]=useState(()=>bounds(initial.paths));
  const [drawingRoof,trace]=useState(false),[outline,sketch]=useState<Point[]>([]);
  const [objects,include]=useState(!back);
  const [focusPoint,center]=useState<Point>();
  const [fitPath,fit]=useState(false);
  const drag=useRef<{p:Point;original:Path;point:number}>();
  const svg=useRef<SVGSVGElement>(null);
  const path=paths[index],layer=layers.find(l=>l.name===path.layer)!;
  const scale=units[unit]?.[1]??0;
  const shape=outline.length?traceRoof(outline,scale):paths[roof].role==='Roof'?traceRoof(paths[roof].points,scale):undefined;
  const valid=(outline.length||paths[roof].closed&&paths[roof].role==='Roof')&&shape;
  const visible=(p:Path)=>!layers.find(l=>l.name===p.layer)?.hidden;
  const origin=editing?{x:0,y:0}:shape?{x:shape.left,y:shape.top}:bounds(initial.paths);
  const box=camera;
  const size=Math.max(1,box.w,box.h),r=size*.009/zoom;
  const focus=focusPoint??{x:box.x+box.w/2,y:box.y+box.h/2};
  const side=size*1.13/zoom;
  const view=[focus.x-side/2,focus.y-side/2,side,side].join(' ');
  function changed(){accept(false);fail('');}
  function pick(i:number){select(i);mark(0);if(fitPath)aim(bounds([paths[i]]));magnify(1);center(undefined);}
  function patch(data:Partial<Path>){
    if(layer.locked)return;
    set(paths.map((p,i)=>i===index?{...p,...data}:p));changed();
  }
  function locate(e:React.PointerEvent){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return {x:p.x,y:p.y};
  }
  function begin(e:React.PointerEvent,i:number,point=-1){
    if(e.button!==0)return;
    if(i!==index){pick(i);return;}
    if(layer.locked)return;
    if(point>=0)mark(point);
    svg.current!.setPointerCapture(e.pointerId);
    drag.current={p:locate(e),original:path,point};
  }
  const mismatch=paths.filter(p=>p.printed&&Math.abs(distance(p.points[0],p.points[1])-p.printed)>p.printed*.01);
  const features=objects?paths.filter((p,i)=>i!==roof&&p.closed&&p.role!=='Linework'&&visible(p)):[];
  function save(){
    try{
      const norm=(p:Point)=>({x:(p.x-origin.x)*scale+offset.x,y:(p.y-origin.y)*scale+offset.y});
      const output=layers.map(l=>({...l,paths:paths.filter(p=>p.layer===l.name)
        .map(p=>({points:p.points.map(norm),closed:p.closed,text:p.text}))})).filter(l=>l.paths.length);
      if(output.some(l=>l.paths.some(p=>p.points.some(v=>!(Math.max(Math.abs(v.x),Math.abs(v.y))<=10000)))))
        throw Error('Keep all geometry within 100 m of the roof origin. Check units or remove distant paths.');
      if(editing){
        if(!apply({...d,roofPlan:{...d.roofPlan!,layers:output}}))fail('Could not save the layer edits.');
        return;
      }
      const site=background?d.roof:{...d.roof,boundary:shape!.boundary,width:shape!.width,height:shape!.height};
      if(!background&&site.setback*2>=Math.min(site.width,site.height))throw Error('The roof is smaller than the current setback. Check units or reduce the setback.');
      const roofPlan={page:1,source:/\.dwg$/i.test(file.name)?'dwg' as const:'dxf' as const,layers:output,
        width:site.width,height:site.height,reference:site.width,expected:site.height,measured:site.height};
      const regions:Region[]=background?[]:features.map((p,i)=>({
        id:uid(),name:(p.role+' '+(i+1)+' · '+p.layer).slice(0,60),height:p.height,tilt:0,azimuth:site.loosePanelAzimuth??180,margin:0,
        detached:p.role==='Roof'&&!footprintsOverlap(mainOutline(site),p.points.map(norm))||undefined,
        kind:p.role==='Wall'?'Parapet':p.role==='Roof'?'Roof face':'Obstacle',points:p.points.map(norm)
      }));
      if(!apply(setFeatures({...d,roof:site,roofPlan},regions)))fail('Check the edit lock and try again.');
    }catch(e){fail((e as Error).message);}
  }
  const current=path.points[vertex];
  const choices=paths.map((p,i)=><option key={i} value={i}>{i+1} · {p.layer} · {p.role}</option>);
  return <><div className="rp-body">
    <svg ref={svg} aria-label="Editable CAD preview" className="rp-vectors" viewBox={view}
      onPointerDownCapture={e=>{
        if(!drawingRoof)return;
        e.stopPropagation();
        if(e.button!==0||outline.length>=60)return;
        const at=locate(e);
        let next=at,nearest=9/Math.abs(svg.current!.getScreenCTM()!.a);
        if(!e.altKey)for(const p of paths)if(visible(p))for(const v of p.points){
          const gap=distance(at,v);
          if(gap<nearest){nearest=gap;next=v;}
        }
        if(outline.length>=3&&distance(next,outline[0])<r&&shape){trace(false);return;}
        sketch([...outline,next]);changed();
      }}
      onPointerMove={e=>{
        if(!drag.current)return;
        const {p,original,point}=drag.current,v=locate(e);
        patch({points:original.points.map((a,k)=>point<0||point===k?{x:a.x+v.x-p.x,y:a.y+v.y-p.y}:a)});
      }} onLostPointerCapture={()=>drag.current=undefined}
      onPointerCancel={()=>{if(drag.current)patch(drag.current.original);drag.current=undefined;}}
      onPointerUp={()=>drag.current=undefined}>
      {layers.map(l=>!l.hidden&&<g key={l.name} opacity={l.opacity}>
        {paths.map((p,i)=>l.name===p.layer&&<g key={i} onPointerDown={e=>begin(e,i)}
          color={index===i?'#ffcd62':p.role==='Roof'?'#48dfc2':p.role==='Linework'?'#92b9d8':'#ec8789'}>
          <Linework path={p} angle={editing?d.roofPlan?.cadRotationDeg:undefined}/>
          {!p.text&&<polyline points={[...p.points,...(p.closed?[p.points[0]]:[])].map(v=>v.x+','+v.y).join(' ')}
            fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke"/>}
        </g>)}
      </g>)}
      {scale>0&&background&&<g transform={'translate('+(origin.x-offset.x/scale)+' '+(origin.y-offset.y/scale)+') scale('+1/scale+')'}><DesignOverlay drawing={d}/></g>}
      {!!outline.length&&<g pointerEvents="none" stroke="#ffcd62" strokeWidth={r*.25} fill="#ffcd6220">
        <polygon points={outline.map(p=>p.x+','+p.y).join(' ')}/>
        {outline.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={r*.55} fill={i?'#ffcd62':'#fff'}/>)}
      </g>}
      {!drawingRoof&&!layer.hidden&&path.points.map((p,i)=>{
        const b=path.points[i+1]??(path.closed?path.points[0]:undefined);
        return <g key={i}>
          {b&&scale>0&&path.points.length<=12&&<text x={(p.x+b.x)/2} y={(p.y+b.y)/2-r*1.3} fontSize={r*2} textAnchor="middle" fill="#fff" pointerEvents="none">{metres(distance(p,b)*scale)}</text>}
          {!layer.locked&&<circle cx={p.x} cy={p.y} r={r} fill={i===vertex?'#fff':'#ffcd62'} onPointerDown={e=>begin(e,index,i)}/>}
        </g>;
      })}
    </svg>
    <aside>
      <strong>{paths.length} paths · {layers.length} layers</strong>
      {initial.skipped>0&&<small className="rp-warning">{initial.skipped} unsupported objects skipped. Verify the outlines.</small>}
      {!editing&&<>
        <label>Drawing units<select value={scale?unit:''} onChange={e=>{convert(Number(e.target.value));changed();}}>
          <option value="">Check source units</option>
          {Object.entries(units).map(([id,u])=><option key={id} value={id}>{u[0]}</option>)}
        </select></label>
        <label className="rp-confirm"><input type="checkbox" disabled={drawingRoof} checked={background} onChange={e=>{replace(e.target.checked);shift({x:0,y:0});changed();}}/>Replace background only</label>
        {!background&&<>
          <label className="rp-confirm"><input type="checkbox" checked={objects} onChange={e=>{include(e.target.checked);changed();}}/>Import suggested site features</label>
          {!drawingRoof?<button onClick={()=>{trace(true);changed();}}>{outline.length?'Edit trace':'Trace roof on CAD'}</button>:<>
            <small>Click corners in order. Points snap to visible vertices. Hold Alt for free placement. {outline.length} / 60 corners.</small>
            <div className="rp-pair"><button disabled={!outline.length} onClick={()=>{sketch(outline.slice(0,-1));changed();}}>Undo point</button>
              <button disabled={!outline.length||!shape} onClick={()=>{trace(false);changed();}}>Finish trace</button></div>
          </>}
          {(drawingRoof||!!outline.length)&&<button onClick={()=>{trace(false);sketch([]);changed();}}>Clear trace</button>}
        </>}
        {!background&&!outline.length&&!drawingRoof&&<label>Primary roof<select value={paths[roof].role==='Roof'&&paths[roof].closed?roof:''} onChange={e=>{const i=Number(e.target.value);choose(i);pick(i);changed();}}>
          <option value="" disabled>Select a roof outline</option>
          {choices.filter((_,i)=>paths[i].closed&&paths[i].role==='Roof')}
        </select></label>}
        {background?<small>Only the linework will change. Use the offsets to align it with your current roof.</small>:valid?<div className="rp-result"><b>{metres(shape.width)} × {metres(shape.height)}</b>
          {features.length+' site features · separate roofs use heights above ground'}</div>:
          <small className="rp-warning">Check units and assign Roof to a closed outline with 3–60 corners, up to 100 m.</small>}
        {background&&<div className="rp-pair">{(['x','y'] as const).map(k=><label key={k}>Offset {k} (cm)<Coordinate value={offset[k]} update={n=>{shift({...offset,[k]:n});changed();}}/></label>)}</div>}
      </>}
      {!!mismatch.length&&<details className="rp-warning" open><summary>{mismatch.length} dimensions differ by over 1%</summary>
        {mismatch.map((p,i)=><button key={i} onClick={()=>pick(paths.indexOf(p))}>Printed {p.printed} · measured {distance(p.points[0],p.points[1]).toFixed(2)}</button>)}</details>}
      <label>Source layer<select value={layer.name} onChange={e=>pick(paths.findIndex(p=>p.layer===e.target.value))}>
        {layers.map(l=><option key={l.name}>{l.name}</option>)}</select></label>
      <LayerSettings layer={layer} name="layer" change={v=>{style(layers.map(l=>l===layer?{...l,...v}:l));changed();}}/>
      <label>Selected path<select value={index} onChange={e=>pick(Number(e.target.value))}>{choices.filter((_,i)=>paths[i].layer===layer.name)}</select></label>
      <div className="rp-pair"><button onClick={()=>{
          aim(bounds(fitPath?paths:[path]));fit(!fitPath);center(undefined);magnify(1);
        }}>{fitPath?'Fit all':'Fit path'}</button>
        <button onClick={()=>{center(zoom===8?undefined:path.points[vertex]);magnify(zoom===8?1:zoom*2);}}>Zoom · {zoom}×</button></div>
      {!editing&&!background&&!drawingRoof&&path.closed&&<>
        <label>Import as<select disabled={layer.locked} value={path.role} onChange={e=>{
          const role=e.target.value as Role;patch({role});if(role==='Roof')choose(index);
          else if(index===roof)choose(Math.max(0,paths.findIndex((p,i)=>i!==index&&p.role==='Roof')));
        }}>{['Linework','Roof','Wall','Obstacle',...categories].map(k=><option key={k}>{k}</option>)}</select></label>
        {index!==roof&&path.role!=='Linework'&&<label>Height (cm)<input type="number" disabled={layer.locked} value={path.height} min={0} max={10000} onChange={e=>patch({height:Number(e.target.value)})}/></label>}
      </>}
      {!drawingRoof&&!layer.locked&&<>
        <label>Vertex<select value={vertex} onChange={e=>mark(Number(e.target.value))}>
          {path.points.map((_,i)=><option key={i} value={i}>{i+1}</option>)}</select></label>
        <div className="rp-pair">{(['x','y'] as const).map(k=><label key={k}>{k.toUpperCase()} {editing?'(cm)':'(source units)'}
          <Coordinate value={current[k]} update={n=>patch({points:path.points.map((p,i)=>i===vertex?{...p,[k]:n}:p)})}/></label>)}</div>
        {!editing&&<small>Plan coordinates use positive Y down. Values are in the chosen drawing units.</small>}
        {path.text&&<label>Text<input value={path.text} maxLength={120} onChange={e=>patch({text:e.target.value})}/></label>}
        {path.points.length>=3&&<button onClick={()=>patch({closed:!path.closed})}>{path.closed?'Open path':'Close path'}</button>}
        <button disabled={paths.length===1} onClick={()=>{
          const next=paths.filter(p=>p!==path);set(next);pick(0);
          style(layers.filter(l=>next.some(p=>p.layer===l.name)));fit(false);aim(bounds(next));
          choose(roof===index?Math.max(0,next.findIndex(p=>p.role==='Roof')):roof>index?roof-1:roof);changed();
        }}>Remove path</button>
      </>}
      <small>{editing?'Edits affect source linework only. Site objects stay in place.':background?'Existing site geometry stays in place. This replaces the previous background.':'Hidden layers stay editable. Only visible features become site objects. Review the suggested types and heights.'}</small>
      <label className="rp-confirm"><input type="checkbox" checked={agree} onChange={e=>accept(e.target.checked)}/>I checked the scale and geometry.</label>
      {error&&<p role="alert" className="rp-warning">{error}</p>}
    </aside>
  </div><footer><small>Click a path to select · Drag it or a vertex to adjust</small>
    {back&&<button onClick={back}>Back to source selection</button>}
    <button onClick={close}>Cancel</button>
    <button className="rp-primary" disabled={drawingRoof||!agree||!scale||(!background&&(!valid||!outline.length&&!visible(paths[roof])))} onClick={save}>{editing?'Save layer edits':background?'Replace background':'Confirm CAD import'}</button>
  </footer></>;
}
