import {useState} from 'react';
import type {SiteData} from '../../../api/src/project-fields';
import {googlePin,parsePin,label,validPin,type Pin as Point} from './orientation';
import {OrientationDialog} from './OrientationDialog';
import {PinMap} from './PinMap';
export {PinMap};

export function SiteFields({site,initial=false}:{site?:SiteData;initial?:boolean}){
  const [lat,setLat]=useState(String(site?.latitude??'')),[lon,setLon]=useState(String(site?.longitude??''));
  const [url,setUrl]=useState(site?.mapUrl??''),[pair,setPair]=useState(''),[picker,setPicker]=useState(false);
  const [source,setSource]=useState(site?.source??'Manual'),[error,setError]=useState('');
  const [orientation,orient]=useState(site?.orientation),[open,show]=useState(false);
  const pin=lat&&lon&&validPin({lat:+lat,lon:+lon})?{lat:+lat,lon:+lon}:undefined;
  function usePoint(p:Point,method:string){
    if(!validPin(p)){setError('Check the latitude and longitude range.');return;}
    setLat(String(+p.lat.toFixed(9)));setLon(String(+p.lon.toFixed(9)));setError('');setSource(method);
  }
  function extract(link:boolean){
    const p=link?googlePin(url):parsePin(pair);
    if(!p){setError(link?'Use a full Google Maps URL with coordinates.':'Paste latitude and longitude as a pair, such as 25.2, 55.3.');return;}
    usePoint(p,link?'Google Maps link':'Pasted coordinates');
  }
  const coords=<>
    <label>Google Maps link<input name="mapUrl" maxLength={1600} value={url} onChange={e=>{
      setUrl(e.target.value);const p=googlePin(e.target.value);
      if(p)usePoint(p,'Google Maps link');
      else if(source==='Google Maps link'){setLat('');setLon('');setSource('Manual');}
    }}/></label>
    <button type="button" disabled={!url} onClick={()=>extract(true)}>Read coordinates from link</button>
    <label>Paste pin coordinates<input value={pair} placeholder="Latitude, longitude" onChange={e=>setPair(e.target.value)}/></label>
    <button type="button" disabled={!pair} onClick={()=>extract(false)}>Use coordinates</button>
    {error&&<p role="alert">{error}</p>}
    <div className="pair">{(['Latitude','Longitude'] as const).map((label,i)=><label key={label}>{label}
      <input name={label.toLowerCase()} type="number" step="any" min={i?-180:-90} max={i?180:90} value={i?lon:lat}
        onChange={e=>{(i?setLon:setLat)(e.target.value);setSource('Manual');}}/></label>)}</div>
    <button type="button" onClick={()=>setPicker(!picker)}>{picker?'Hide map':'Select on map'}</button>
    {picker&&<PinMap points={pin?[{...pin,label:'Site'}]:[]} onPick={p=>usePoint(p,'Map pin')}/>}
    <div className="pair"><label>Elevation (m)<input name="elevation" type="number" step="any" min="-500" max="9000" defaultValue={site?.elevation??''}/></label>
      <label>Coordinate source<input name="source" value={source} onChange={e=>setSource(e.target.value)}/></label></div>
    <label>Time zone<input name="timezone" placeholder="Asia/Dubai" defaultValue={site?.timezone}/></label>
  </>;
  return <section><h3>{initial?'Installation location':'Site details'}</h3>
    <label>{initial?'Site name (defaults to project name)':'Site name'}<input name="siteName" maxLength={100} required={!initial} defaultValue={site?.name}/></label>
    <label>{initial?'Site address':'Address'}<input name="address" maxLength={400} defaultValue={site?.address}/></label>
    <label>Area<input name="area" maxLength={100} defaultValue={site?.area}/></label>
    {initial?<details><summary>Optional map location</summary>{coords}</details>:coords}
    <div className="site-orient"><button type="button" onClick={()=>show(true)}>{orientation?'Edit villa orientation':'Set villa orientation'}</button>
      {orientation?<><b>Building bearing {label(orientation.bearing)}</b><button type="button" onClick={()=>orient(undefined)}>Clear</button>
        <input type="hidden" name="orientation" value={JSON.stringify(orientation)}/></>:<small>Optional · Can be set later</small>}
      {open&&<OrientationDialog pin={pin} initial={orientation} close={()=>show(false)} apply={v=>{orient(v);show(false);}}/>}
    </div>
  </section>;
}
