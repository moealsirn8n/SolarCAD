import {useEffect,useRef,useState} from 'react';
import type {SiteData} from '../../../api/src/project-fields';

type Point={lat:number;lon:number};
const valid=(lat:number,lon:number)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
const clamp=(v:number,low:number,high:number)=>Math.max(low,Math.min(high,v));
function project({lat,lon}:Point){
  const rad=clamp(lat,-85.0511,85.0511)*Math.PI/180;
  return {x:(180+lon)/360,y:(1-Math.asinh(Math.tan(rad))/Math.PI)/2};
}
function unproject(x:number,y:number){
  return {lat:Math.atan(Math.sinh(Math.PI*(1-2*clamp(y,0,1))))*180/Math.PI,lon:clamp(x,0,1)*360-180};
}
export function PinMap({points,onPick}:{points:(Point&{label:string;url?:string})[];onPick?:(p:Point)=>void}){
  const [failed,setFailed]=useState(false);
  const [zoom,setZoom]=useState(points.length===1?14:1);
  const [center,setCenter]=useState(()=>project(points[0]??{lat:0,lon:0}));
  const n=2**zoom,scale=n*256;
  function fit(){
    const list=points.map(project);
    const xs=list.map(p=>p.x),ys=list.map(p=>p.y);
    const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys);
    setCenter({x:(l+r)/2,y:(t+b)/2});
    setZoom(clamp(Math.floor(Math.log2(.8/Math.max(r-l,b-t))),0,16));
  }
  const [width,setWidth]=useState(1200);
  const grid=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));
    observer.observe(grid.current!);return ()=>observer.disconnect();
  },[]);
  const images=[];
  if(!failed){
    for(let x=Math.max(0,Math.floor(center.x*n-width/512));x<=Math.min(n-1,Math.floor(center.x*n+width/512));x++)
      for(let y=Math.max(0,Math.floor(center.y*n)-1);y<=Math.min(n-1,Math.floor(center.y*n)+1);y++)
        images.push(<img key={[zoom,x,y].join('/')} alt="" draggable={false} referrerPolicy="strict-origin-when-cross-origin" onError={e=>{e.currentTarget.hidden=true;setFailed(true);}}
          style={{left:'calc(50% + '+(x*256-center.x*scale)+'px)',top:'calc(50% + '+(y*256-center.y*scale)+'px)'}}
          src={'https://tile.openstreetmap.org/'+zoom+'/'+x+'/'+y+'.png'}/>);
  }
  return <div className="pin-map">
    <div className="actions">
      <button type="button" disabled={zoom===18} aria-label="Zoom in" onClick={()=>setZoom(zoom+1)}>+</button>
      <button type="button" disabled={!zoom} aria-label="Zoom out" onClick={()=>setZoom(zoom-1)}>−</button>
      <button type="button" disabled={!points.length} onClick={fit}>Fit locations</button>
      {failed&&<button type="button" onClick={()=>setFailed(false)}>Retry street map</button>}
    </div>
    <div className="pin-grid" ref={grid} onClick={e=>{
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
    </div>
    <small>{failed?'Street map unavailable. ':''}
      {onPick?'Click to place a pin. ':'Click to recenter. '}Center {unproject(center.x,center.y).lat.toFixed(5)}, {unproject(center.x,center.y).lon.toFixed(5)} · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small>
  </div>;
}

export function SiteFields({site,initial=false}:{site?:SiteData;initial?:boolean}){
  const [lat,setLat]=useState(String(site?.latitude??'')),[lon,setLon]=useState(String(site?.longitude??''));
  const [url,setUrl]=useState(site?.mapUrl??''),[pair,setPair]=useState(''),[picker,setPicker]=useState(false);
  const [source,setSource]=useState(site?.source??'Manual'),[error,setError]=useState('');
  function usePoint(p:Point,method:string){
    if(!valid(p.lat,p.lon)){setError('Check the latitude and longitude range.');return;}
    setLat(String(+p.lat.toFixed(9)));setLon(String(+p.lon.toFixed(9)));setError('');setSource(method);
  }
  function extract(link:boolean){
    let input=pair;
    if(link){
      try{
        const parsed=new URL(url);
        if(parsed.protocol!=='https:'||!/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(parsed.hostname))throw Error();
        const decoded=decodeURIComponent(parsed.href);
        const pin=decoded.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
        input=pin?pin[1]+','+pin[2]:parsed.searchParams.get('q')||parsed.searchParams.get('query')||parsed.searchParams.get('ll')||decoded.split('@')[1]?.split(',').slice(0,2).join(',')||'';
      }catch{setError('Use a full Google Maps URL with coordinates.');return;}
    }
    const parts=input.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if(!parts){setError('Paste latitude and longitude as a pair, such as 25.2, 55.3.');return;}
    usePoint({lat:Number(parts[1]),lon:Number(parts[2])},link?'Google Maps link':'Pasted coordinates');
  }
  const coords=<>
    <label>Google Maps link<input name="mapUrl" maxLength={1600} value={url} onChange={e=>setUrl(e.target.value)}/></label>
    <button type="button" disabled={!url} onClick={()=>extract(true)}>Read coordinates from link</button>
    <label>Paste pin coordinates<input value={pair} placeholder="Latitude, longitude" onChange={e=>setPair(e.target.value)}/></label>
    <button type="button" disabled={!pair} onClick={()=>extract(false)}>Use coordinates</button>
    {error&&<p role="alert">{error}</p>}
    <div className="pair">{(['Latitude','Longitude'] as const).map((label,i)=><label key={label}>{label}
      <input name={label.toLowerCase()} type="number" step="any" min={i?-180:-90} max={i?180:90} value={i?lon:lat}
        onChange={e=>{(i?setLon:setLat)(e.target.value);setSource('Manual');}}/></label>)}</div>
    <button type="button" onClick={()=>setPicker(!picker)}>{picker?'Hide map':'Select on map'}</button>
    {picker&&<PinMap points={lat&&lon&&valid(+lat,+lon)?[{lat:+lat,lon:+lon,label:'Site'}]:[]} onPick={p=>usePoint(p,'Map pin')}/>}
    <div className="pair"><label>Elevation (m)<input name="elevation" type="number" step="any" min="-500" max="9000" defaultValue={site?.elevation??''}/></label>
      <label>Coordinate source<input name="source" value={source} onChange={e=>setSource(e.target.value)}/></label></div>
    <label>Time zone<input name="timezone" placeholder="Asia/Dubai" defaultValue={site?.timezone}/></label>
  </>;
  return <section><h3>{initial?'Installation location':'Site details'}</h3>
    <label>{initial?'Site name (defaults to project name)':'Site name'}<input name="siteName" maxLength={100} required={!initial} defaultValue={site?.name}/></label>
    <label>{initial?'Site address':'Address'}<input name="address" maxLength={400} defaultValue={site?.address}/></label>
    <label>Area<input name="area" maxLength={100} defaultValue={site?.area}/></label>
    {initial?<details><summary>Optional map location</summary>{coords}</details>:coords}
  </section>;
}
