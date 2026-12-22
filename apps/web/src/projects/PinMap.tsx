import {useEffect,useRef,useState} from 'react';
import type {Pin as Point} from './orientation';
import {TraceHandles} from './TraceHandles';

const clamp=(v:number,low:number,high:number)=>Math.max(low,Math.min(high,v));
function project({lat,lon}:Point){
  const rad=clamp(lat,-85.0511,85.0511)*Math.PI/180;
  return {x:(180+lon)/360,y:(1-Math.asinh(Math.tan(rad))/Math.PI)/2};
}
function unproject(x:number,y:number){
  return {lat:Math.atan(Math.sinh(Math.PI*(1-2*clamp(y,0,1))))*180/Math.PI,lon:clamp(x,0,1)*360-180};
}
export function PinMap({points,onPick,trace}:{points:(Point&{label:string;url?:string})[];onPick?:(p:Point)=>void;
  trace?:{pins:Point[];change:(p:Point[])=>void;facing?:number}}){
  const [failed,setFailed]=useState(false);
  const [zoom,setZoom]=useState(trace?18:points.length===1?14:1);
  const [center,setCenter]=useState(()=>project(points[0]??{lat:0,lon:0}));
  const pin=onPick&&points[0];
  useEffect(()=>{if(pin)setCenter(project(pin));},[pin?.lat,pin?.lon]);
  const n=2**zoom,scale=n*256;
  function fit(){
    const list=points.map(project);
    const xs=list.map(p=>p.x),ys=list.map(p=>p.y);
    const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys);
    setCenter({x:(l+r)/2,y:(t+b)/2});
    setZoom(clamp(Math.floor(Math.log2(.8/Math.max(r-l,b-t))),0,16));
  }
  const [width,setWidth]=useState(0),[height,setHeight]=useState(0);
  const grid=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{setWidth(entry.contentRect.width);setHeight(entry.contentRect.height);});
    observer.observe(grid.current!);return ()=>observer.disconnect();
  },[]);
  const images=[];
  if(!failed&&width){
    for(let x=Math.max(0,Math.floor(center.x*n-width/512));x<=Math.min(n-1,Math.floor(center.x*n+width/512));x++)
      for(let y=Math.max(0,Math.floor(center.y*n-height/512));y<=Math.min(n-1,Math.floor(center.y*n+height/512));y++)
        images.push(<img key={[zoom,x,y].join('/')} alt="" draggable={false} referrerPolicy="strict-origin-when-cross-origin" onError={e=>{e.currentTarget.hidden=true;setFailed(true);}}
          style={{left:'calc(50% + '+(x*256-center.x*scale)+'px)',top:'calc(50% + '+(y*256-center.y*scale)+'px)'}}
          src={'https://tile.openstreetmap.org/'+zoom+'/'+x+'/'+y+'.png'}/>);
  }
  return <div className="pin-map">
    <div className="actions">
      <button type="button" disabled={zoom>=19} aria-label="Zoom in" onClick={()=>setZoom(zoom+1)}>+</button>
      <button type="button" disabled={!zoom} aria-label="Zoom out" onClick={()=>setZoom(zoom-1)}>−</button>
      {trace?<>{['←','↑','↓','→'].map((arrow,i)=><button type="button" key={arrow} aria-label={'Pan '+['west','north','south','east'][i]}
        onClick={()=>setCenter({x:clamp(center.x+[-1,0,0,1][i]*120/scale,0,1),y:clamp(center.y+[0,-1,1,0][i]*120/scale,0,1)})}>{arrow}</button>)}
        <button type="button" onClick={()=>{setCenter(project(points[0]));setZoom(18);}}>Centre on pin</button></>:
        <button type="button" disabled={!points.length} onClick={fit}>Fit locations</button>}
      {failed&&<button type="button" onClick={()=>setFailed(false)}>Retry street map</button>}
    </div>
    <div className="pin-grid" ref={grid} onClick={e=>{
      if(trace)return;
      const box=e.currentTarget.getBoundingClientRect();
      const x=center.x+(e.clientX-box.left-box.width/2)/scale,y=center.y+(e.clientY-box.top-box.height/2)/scale;
      if(x<0||x>1||y<0||y>1)return;
      setCenter({x,y});onPick?.(unproject(x,y));
    }}>
      {images}
      {points.map((p,i)=>{
        const pos=project(p);
        return <a key={i} title={p.label} href={p.url} onClick={e=>e.stopPropagation()}
          style={{left:'calc(50% + '+(pos.x-center.x)*scale+'px)',top:'calc(50% + '+(pos.y-center.y)*scale+'px)'}}>{i+1}</a>;
      })}
      {trace&&width>0&&!failed&&<TraceHandles facing={trace.facing} points={trace.pins.map(p=>{
        const pt=project(p);return {x:.5+(pt.x-center.x)*scale/width,y:.5+(pt.y-center.y)*scale/height};
      })} change={pts=>trace.change(pts.map(p=>unproject(center.x+(p.x-.5)*width/scale,center.y+(p.y-.5)*height/scale)))}/>}
    </div>
    <small>{failed?'Street map unavailable. ':''}
      {trace?'North up. ':onPick?'Click to place a pin. ':'Click to recenter. '}Center {unproject(center.x,center.y).lat.toFixed(5)}, {unproject(center.x,center.y).lon.toFixed(5)} · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small>
  </div>;
}
