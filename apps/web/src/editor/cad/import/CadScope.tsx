import {useEffect,useMemo,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import type {Point} from '../../model';
import {bounds,planLimits,planSize,reviewGeometry,units,type Path,type Sheet} from './cadModel';

type Box=ReturnType<typeof bounds>;
const roofName=(s:string)=>/roof|terrace|toit|سطح/i.test(s);
function rectangle(a:Point,b:Point):Box{
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y)};
}
function layerCounts(paths:Path[]){
  const counts=new Map<string,number>();
  for(const p of paths)counts.set(p.layer,(counts.get(p.layer)??0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]);
}

// The overview draws the source once per selection, independent of zoom.
// No source is clipped into a fake closed polygon along the selection box.
function Overview({paths,selected,area,choose}:{paths:Path[];selected:Path[];area?:Box;choose:(b:Box)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null),start=useRef<Point>();
  const [box,mark]=useState<Box>(),[focus,zoom]=useState<Box>();
  const all=useMemo(()=>bounds(paths),[paths]);
  const view=focus??all;
  const [size,resize]=useState({w:1,h:1});
  const scale=.93*Math.min(size.w/Math.max(view.w,.001),size.h/Math.max(view.h,.001));
  const x=(size.w-view.w*scale)/2-view.x*scale,y=(size.h-view.h*scale)/2-view.y*scale;
  useEffect(()=>{
    const el=canvas.current!;
    const observer=new ResizeObserver(()=>resize({w:el.clientWidth,h:el.clientHeight}));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const c=canvas.current!,ctx=c.getContext('2d')!;
    c.width=size.w*2;c.height=size.h*2;
    ctx.scale(2,2);
    const on=new Set(selected);
    for(const active of [false,true]){
      ctx.strokeStyle=active?'#58efd6':'#45607a';ctx.lineWidth=active?1.25:.8;
      ctx.beginPath();
      for(const p of paths){
        if(on.has(p)!==active)continue;
        const [a]=p.points;
        ctx.moveTo(a.x*scale+x,a.y*scale+y);
        for(let i=1;i<p.points.length;i++)ctx.lineTo(p.points[i].x*scale+x,p.points[i].y*scale+y);
        if(p.closed)ctx.closePath();
        if(p.text)ctx.lineTo(a.x*scale+x+2,a.y*scale+y);
      }
      ctx.stroke();
    }
  },[paths,selected,x,y,scale,size]);
  function point(e:PointerEvent){
    const b=canvas.current!.getBoundingClientRect();
    return {x:(e.clientX-b.left-x)/scale,y:(e.clientY-b.top-y)/scale};
  }
  const frame=box??area;
  return <div className="rp-viewport">
    <canvas ref={canvas} className="rp-overview" aria-label="CAD drawing overview" onPointerDown={e=>{
      if(e.button!==0)return;
      start.current=point(e);e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{if(start.current)mark(rectangle(start.current,point(e)));}}
      onLostPointerCapture={()=>{start.current=undefined;mark(undefined);}}
      onPointerUp={e=>{
        if(!start.current)return;
        const rect=rectangle(start.current,point(e));
        if(Math.min(rect.w,rect.h)*scale>5)choose(rect);
      }}/>
    {frame&&<div className="rp-area" style={{left:frame.x*scale+x,top:frame.y*scale+y,width:frame.w*scale,height:frame.h*scale}}/>}
    <div className="rp-zoom">
      <button onClick={()=>zoom(undefined)}>Fit drawing</button>
      <button disabled={!selected.length} onClick={()=>zoom(bounds(selected))}>Fit selection</button>
    </div>
  </div>;
}

export function CadScope({sheet,close,editor}:{sheet:Sheet;close:()=>void;editor:(s:Sheet,back:()=>void)=>ReactNode}){
  const blocks=useMemo(()=>sheet.blocks!.filter(b=>roofName(b.name)||b.to-b.from>=10)
    .sort((a,b)=>Number(roofName(b.name))-Number(roofName(a.name))||(b.to-b.from)-(a.to-a.from)).slice(0,200),[sheet]);
  const [block,setBlock]=useState(blocks.findIndex(b=>roofName(b.name)));
  const [area,crop]=useState<Box>(),[excluded,omit]=useState(new Set<string>()),[query,search]=useState('');
  const [review,set]=useState<Sheet>();
  const paths=useMemo(()=>{
    if(area)return sheet.paths.filter(p=>p.points.every(a=>a.x>=area.x&&a.y>=area.y&&a.x<=area.x+area.w&&a.y<=area.y+area.h));
    const b=blocks[block];
    return b?sheet.paths.slice(b.from,b.to):sheet.paths;
  },[area,block,blocks,sheet]);
  const counts=useMemo(()=>layerCounts(paths),[paths]);
  const selected=useMemo(()=>paths.filter(p=>!excluded.has(p.layer)),[paths,excluded]);
  const size=planSize(selected),extent=bounds(selected),scale=units[sheet.units]?.[1];
  const large=scale&&Math.max(extent.w,extent.h)*scale>10000;
  function change(index:number,box?:Box){
    setBlock(index);crop(box);omit(new Set());search('');
  }
  if(review)return <>{editor(review,()=>set(undefined))}</>;
  return <><div className="rp-body">
    <Overview key={block} paths={sheet.paths} selected={selected} area={area??(blocks[block]?bounds(paths):undefined)} choose={b=>change(-1,b)}/>
    <aside>
      <strong>Choose the roof area</strong>
      <small>{sheet.paths.length.toLocaleString()} source paths. Pick a block or drag a box around the villa. Only complete paths inside the box are included.</small>
      {blocks.length>0&&<label>Source block<select value={block} onChange={e=>change(Number(e.target.value))}>
        <option value={-1}>{area?'Custom area':'Entire drawing'}</option>
        {blocks.map((b,i)=><option key={i} value={i}>{b.name} · {i+1} ({b.to-b.from} paths)</option>)}
      </select></label>}
      <button onClick={()=>change(-1)}>Use entire drawing</button>
      <div className="rp-result" role="status">
        <b>{selected.length.toLocaleString()} paths · {size.layers} layers</b>
        <span>{size.vertices.toLocaleString()} vertices</span>
        {!!scale&&!!selected.length&&<span>{(extent.w*scale/100).toFixed(2)} × {(extent.h*scale/100).toFixed(2)} m</span>}
        {!selected.length?<small>Select a layer or drag a larger area.</small>:!size.fits?
          <small className="rp-warning">Narrow the area or uncheck detail layers. Keep up to {planLimits.paths.toLocaleString()} paths, {planLimits.vertices.toLocaleString()} vertices and {planLimits.layers} layers.</small>:
          large?<small className="rp-warning">Over 100 m. Narrow the area or check the units in review.</small>:<small>Only the highlighted linework will continue to review.</small>}
      </div>
      <div className="rp-pair"><button onClick={()=>omit(new Set())}>All layers</button>
        <button onClick={()=>omit(new Set(counts.map(([name])=>name)))}>Clear layers</button></div>
      <input type="search" placeholder="Find layer" aria-label="Find layer" value={query} onChange={e=>search(e.target.value)}/>
      {counts.filter(([name])=>name.toLowerCase().includes(query.toLowerCase())).map(([name,n])=>
        <label key={name} className="rp-confirm rp-scope-layer">
          <input type="checkbox" checked={!excluded.has(name)} onChange={e=>{
            const next=new Set(excluded);if(e.target.checked)next.delete(name);else next.add(name);omit(next);
          }}/>{name}<small>{n.toLocaleString()}</small></label>)}
    </aside>
  </div><footer><small>Drag a new box to change the area · The source file stays unchanged</small>
    <button onClick={close}>Cancel</button>
    <button className="rp-primary" disabled={!size.fits} onClick={()=>set(reviewGeometry(selected,sheet.units,sheet.skipped))}>Review selection</button>
  </footer></>;
}
