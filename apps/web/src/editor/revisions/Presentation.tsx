import {memo,useEffect,useState} from 'react';
import type {Presentation as View} from '../../../../api/src/drawings/presentation';
import type {cabinets as planCabinets} from '../../../../api/src/drawings/plan-geometry';
import './reviews.css';

const points=(list:View['outline'])=>list.map(p=>p.x+','+p.y).join(' ');
export const RoofPreview=memo(function RoofPreview({view:v,cabinets=[]}:{view:View;cabinets?:ReturnType<typeof planCabinets>}){
  const xy=[...v.outline,...cabinets,...cabinets.map(p=>({x:p.x+p.w,y:p.y+p.h})),...v.panels,...v.panels.map(p=>({x:p.x+p.w,y:p.y+p.h})),
    ...v.inverters,...v.inverters.map(p=>({x:p.x+100,y:p.y+96}))];
  const xs=xy.map(p=>p.x),ys=xy.map(p=>p.y),l=Math.min(...xs),t=Math.min(...ys);
  const w=Math.max(...xs)-l,h=Math.max(...ys)-t,pad=Math.max(w,h)*.06;
  return <svg className="rev-roof" role="img" aria-label={'Roof plan · '+v.modules+' modules'} viewBox={[l-pad,t-pad,w+pad*2,h+pad*2].join(' ')}>
    <polygon points={points(v.outline)} fill="#25394a" stroke="#afc6dc" strokeWidth="2"/>
    {v.exclusions.map((zone,i)=><polygon key={i} points={points(zone)} fill="#986a40" stroke="#ffbd70"/>)}
    {v.panels.map((p,i)=><g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.w/100} ${p.h/100})`}>
      <rect width="100" height="100" rx="2" fill="#225880" stroke="#8dd6ff" strokeWidth="1.6"/>
      <path d="M25 2V98M50 2V98M75 2V98M2 25H98M2 50H98M2 75H98" stroke="#4a89b4"/>
    </g>)}
    {v.inverters.map((p,i)=><g key={i} transform={`translate(${p.x} ${p.y})`}>
      <rect width="100" height="96" rx="6" fill="#dce9f3" stroke="#44e5c1" strokeWidth="3"/>
      <path d="M21 38q15-36 30 0t30 0" fill="none" stroke="#254563" strokeWidth="7"/>
      <text x="50" y="81" textAnchor="middle" fontSize={p.name?Math.min(21,135/p.name.length):21} fontWeight="700" fill="#183249">{p.name||'INV-'+(i+1)}</text>
    </g>)}
    {cabinets.map(b=><g key={b.id} transform={`translate(${b.x} ${b.y})`}>
      <title>{b.name}</title>
      <rect width={b.w} height={b.h} rx="6" fill={b.ac?'#e3daff':'#a4f0e6'} stroke="#142537" strokeWidth="3"/>
      <text x={b.w/2} y={b.h/2-4} textAnchor="middle" fontSize="21" fontWeight="700" fill="#183249">{b.ac?'AC BOARD':'DC BOX'}</text>
      <text x={b.w/2} y={b.h/2+22} textAnchor="middle" fontSize="17" fill="#183249">{b.name.length>12?b.name.slice(0,11)+'…':b.name}</text>
    </g>)}
  </svg>;
});
export function Metrics({view:v}:{view:View}){
  return <div className="rev-metrics">
    {[[v.dc.toFixed(2),'kWp DC'],[v.ac.toFixed(2),'kW AC'],[v.modules,'Modules'],[v.inverters.length,'Inverters'],[v.strings,'Strings']].map(([value,label])=>
      <div key={label}><strong>{value}</strong><small>{label}</small></div>)}
  </div>;
}
export function Presentation({view,close}:{view:View;close?:()=>void}){
  return <main className="client-plan">
    <header><b>☀　SolarCAD</b><span>DESIGN PRESENTATION　 /　 V{view.version}</span>
      {close&&<button onClick={close}>Exit presentation</button>}</header>
    <section><div><h1>{view.name}</h1><p>{view.label||'Solar PV layout'}　·　{new Date(view.saved).toLocaleDateString()}</p></div>
      <Metrics view={view}/></section>
    <RoofPreview view={view}/>
    <footer>●　PV array　　◇　Inverter<span>Read only　 /　 Preliminary capacity estimates</span></footer>
  </main>;
}
export function ClientLink(){
  const [view,set]=useState<View>(),[error,fail]=useState(false);
  useEffect(()=>{
    const key=location.hash.slice(1);
    const abort=new AbortController();
    fetch('/api/v1/presentations/open',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',signal:abort.signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
      .then(async r=>{if(!r.ok)throw Error();return r.json();}).then(set)
      .catch(()=>{if(!abort.signal.aborted)fail(true);});
    return ()=>abort.abort();
  },[]);
  return view?<Presentation view={view}/>:<main className="client-plan"><header>SolarCAD</header>
    <h1>{error?'This link is invalid, expired or revoked.':'Opening presentation…'}</h1></main>;
}
