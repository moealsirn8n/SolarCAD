import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {PinMap} from './PinMap';
import {TraceImage} from './TraceImage';
import {degrees,directions,label,methods,parsePin,planBearing,surveyDirection,type Orientation,type Pin} from './orientation';
import './orientation.css';

function Preview({bearing,front}:{bearing:number;front:Orientation['front']}){
  const a=bearing*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const project=(x:number,y:number,z=0)=>[x*c-y*s,(y*c+x*s)*.72-z].join(',');
  const corners=[[-77,-53],[77,-53],[77,53],[-77,53]];
  const roof=corners.map(([x,y])=>project(x,y,19));
  const floor=corners.map(([x,y])=>project(x,y,-17));
  const side=directions[front]/90;
  return <svg className="bearing-villa" viewBox="-150 -122 300 244" role="img" aria-label={'North-up villa preview. Front faces '+label(bearing+directions[front])}>
    <ellipse rx="121" ry="96" fill="none" stroke="#446477" strokeDasharray="3 5"/>
    {['N','E','S','W'].map((v,i)=><text x={[0,136,0,-136][i]} y={[-110,0,110,0][i]} key={v}
      fontSize="15" textAnchor="middle" dominantBaseline="middle" fill={i?'#eef7ff':'#65efdb'}>{v}</text>)}
    {corners.map((_,i)=>{
      const j=(i+1)%4;
      if(Math.cos(a+i*Math.PI/2)>=0)return null;
      return <polygon key={i} points={[floor[i],floor[j],roof[j],roof[i]].join(' ')} stroke="#182f43" fill={i===side?'#ebad55':i%2?'#688399':'#92a9bc'}/>;
    })}
    <polygon points={roof.join(' ')} fill="#d4e1e7" stroke="#eef7ff" strokeWidth="2"/>
    <g transform={'translate(0 -19) scale(1 .72) rotate('+bearing+')'}>
      {Array.from({length:10},(_,i)=><rect key={i} x={-58+i%5*24} y={i<5?-35:2} width="21" height="33" fill="#21517a" stroke="#4d86b0"/>)}
      <path d="M0 -46L-5 -38H5Z" fill="#096958"/>
    </g>
    <line x1={roof[side].split(',')[0]} y1={roof[side].split(',')[1]} x2={roof[(side+1)%4].split(',')[0]} y2={roof[(side+1)%4].split(',')[1]} stroke="#ffb84e" strokeWidth="5"/>
    <path d="M-6 -87H6V-100H15L0 -119L-15 -100H-6Z" fill="#ffb84e" stroke="#192e44"
      transform={'scale(1 .72) rotate('+(bearing+directions[front])+')'}/>
  </svg>;
}

type Props={initial?:Orientation;pin?:Pin;close:()=>void;apply:(value:Orientation)=>void;designer?:boolean};
export function OrientationDialog({initial,pin,close,apply,designer}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const [method,choose]=useState<Orientation['method']>(initial?'manual':'satellite');
  const [front,face]=useState<Orientation['front']>(initial?.front??'bottom');
  const [manual,enter]=useState(String(initial?.bearing??0)),[offset,adjust]=useState('0');
  const [angle,measure]=useState<number>(),[pins,mark]=useState<Pin[]>([]);
  const [a,start]=useState(''),[b,end]=useState(''),[street,useStreet]=useState(!!pin);
  const [grid,gridMode]=useState(false);
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  const A=parsePin(a),B=parsePin(b);
  const pair=(s:string)=>s.trim().split(/[,\s]+/).map(Number);
  const [x,y]=pair(a),[u,v]=pair(b);
  const surveyed=grid?(pair(a).length===2&&pair(b).length===2&&[x,y,u,v].every(Number.isFinite)&&Math.hypot(x-u,y-v)>=.1?
    Math.atan2(u-x,v-y)*180/Math.PI:undefined):A&&B?surveyDirection(A,B):undefined;
  const map=method==='boundary'&&pin&&street;
  const direction=method==='manual'?(manual!==''&&Number.isFinite(+manual)?+manual:undefined):
    method==='survey'?surveyed:map?(pins.length===2?surveyDirection(pins[0],pins[1]):undefined):angle;
  const ready=direction!==undefined&&offset!==''&&Number.isFinite(+offset);
  const bearing=ready?planBearing(method,direction,front,+offset):0;
  const facing=ready&&method!=='plan'?degrees(bearing+directions[front]):undefined;
  function turn(delta:number){
    const n=degrees((Number(offset)||0)+delta);
    adjust(String(n>180?+(n-360).toFixed(1):n));
  }
  function switchMethod(next:Orientation['method']){
    if(next===method)return;
    if(next==='manual'&&ready)enter(String(bearing));
    measure(undefined);adjust('0');choose(next);mark([]);
  }
  const trace=method==='satellite'||method==='boundary'||method==='plan';
  return createPortal(<dialog ref={ref} className="villa-dialog" aria-label="Set villa orientation"
    onCancel={e=>{e.preventDefault();e.stopPropagation();close();}} onKeyDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <div className="bearing-heading"><div><h2>Set villa orientation</h2>
      <small>{designer?'Preview the bearing before applying the rotation.':'Applies to new drawings at this site. Existing drawings stay in place.'}</small></div>
      <button type="button" aria-label="Close orientation" onClick={close}>×</button></div>
    <div className="bearing-tools" role="group" aria-label="Orientation method">
      {(Object.keys(methods) as Orientation['method'][]).map(k=><button key={k} type="button" aria-pressed={method===k} onClick={()=>switchMethod(k)}>{methods[k]}</button>)}
    </div>
    <div className="bearing-body"><div className="bearing-left">
      {initial&&<small>Current bearing {label(initial.bearing)} · {methods[initial.method]}</small>}
      {method==='satellite'&&<>
        {pin&&<a href={'https://www.google.com/maps/@?api=1&map_action=map&center='+pin.lat+'%2C'+pin.lon+'&zoom=20&basemap=satellite'} target="_blank" rel="noreferrer">Open pin in Google Maps satellite view ↗</a>}
        <p>Use a flat, north-up satellite screenshot. Mark A and B along a straight villa wall.</p>
      </>}
      {method==='boundary'&&<>
        <p>Mark two points on a straight road or plot edge parallel to the planned wall. For a different wall angle, enter the offset below.</p>
        {pin&&<button type="button" onClick={()=>{useStreet(!street);measure(undefined);mark([]);adjust('0');}}>{street?'Use a plot image or PDF':'Use street map'}</button>}
      </>}
      {method==='plan'&&<p>On the drawing, click the base of the true north arrow, then its tip. The top of this page should match the top of your 2D plan.</p>}
      {trace&&method!=='plan'&&<small>The front points to the right as you travel from A to B. Flip if the arrow points into the plot.</small>}
      {map&&pin?<><PinMap points={[{...pin,label:'Villa pin'}]} trace={{pins,change:mark,facing}}/>
        <button type="button" onClick={()=>mark([])}>Redraw line</button></>:trace&&<TraceImage key={method} measure={measure} facing={facing}/>}
      {method==='survey'&&<>
        <p>Enter two corners along the wall or the parallel plot edge. Pick A then B with the street on your right.</p>
        <label>Coordinate system<select value={grid?'grid':'geo'} onChange={e=>{gridMode(e.target.value==='grid');start('');end('');adjust('0');}}>
          <option value="geo">WGS84 · latitude, longitude</option><option value="grid">Survey grid · easting, northing (m)</option></select></label>
        {grid&&<small>For grid north, include the signed correction to true north in the offset.</small>}
        <label>Corner A<input value={a} onChange={e=>start(e.target.value)} placeholder={grid?'Easting, northing':'Latitude, longitude'}/></label>
        <label>Corner B<input value={b} onChange={e=>end(e.target.value)} placeholder={grid?'Easting, northing':'Latitude, longitude'}/></label>
        {a&&b&&surveyed===undefined&&<small role="alert">Check both coordinate pairs. Use distinct corners on the same site.</small>}
        {surveyed!==undefined&&<b>A → B {label(surveyed)}{grid?' · grid':''}</b>}
      </>}
      {method==='manual'&&<><p>Enter the direction of the top of your drawing, clockwise from true north.</p>
        <label>Building bearing (°)<input type="number" step=".1" value={manual} onChange={e=>enter(e.target.value)}/></label></>}
    </div>
    <div className="bearing-right">
      <Preview bearing={bearing} front={front}/>
      <div aria-live="polite" className="bearing-output">{ready?<><b>Building bearing {label(bearing)}</b>
        <span>Front faces {label(bearing+directions[front])}</span></>:<span>{trace?'Mark both points to measure':'Enter the reference values'}</span>}</div>
      <label>Front on the 2D plan<select value={front} onChange={e=>face(e.target.value as Orientation['front'])}>
        <option value="bottom">Bottom edge</option><option value="right">Right edge</option><option value="top">Top edge</option><option value="left">Left edge</option>
      </select></label>
      <div className="bearing-tools"><button type="button" disabled={!ready} onClick={()=>turn(90)}>Rotate 90°</button>
        <button type="button" disabled={!ready} onClick={()=>turn(180)}>Flip 180°</button></div>
      <label>Clockwise offset (°)<input type="number" step=".1" value={offset} onChange={e=>adjust(e.target.value)}/></label>
      <div className="bearing-tools"><button type="button" onClick={()=>turn(-.1)}>−0.1°</button><button type="button" onClick={()=>turn(.1)}>+0.1°</button>
        <button type="button" onClick={()=>adjust('0')}>Reset offset</button></div>
    </div></div>
    <div className="bearing-footer"><button type="button" onClick={close}>{initial||designer?'Cancel':'Set later'}</button>
      <button type="button" className="use-bearing" disabled={!ready} onClick={()=>apply({bearing,front,
        method:method==='manual'&&initial?.bearing===bearing?initial.method:method})}>Use orientation</button></div>
  </dialog>,document.body);
}
