import {inverterName} from '../../../../api/src/drawings/inverterName';
import {equipmentName} from '../model';
import {ModelReference} from '../../projects/EquipmentMedia';
import type {Sizing} from '../sizing';
import type {Drawing,Device} from '../model';
import {InverterCard} from './inverterCard';
import {sockets} from './wiring';

export function Inverter({compact,d,v,index,selected,wiring}:{compact?:boolean;d:Drawing;v:Device;index:number;selected:boolean;wiring:boolean}){
  if(compact)return <InverterCard d={d} v={v} index={index} selected={selected}/>;
  const links=d.strings.filter(s=>s.inverter===v.id);
  const inputs=sockets(d,v.id);
  const used=inputs.filter(i=>links.some(s=>s.mppt===i.mppt&&(s.port??1)===i.slot)).length;
  const color=selected?'#ffca58':used?'#45dbc3':'#8baad0';
  const height=wiring?Math.max(96,inputs.length*32+32):96;
  const ac=d.ratings?.acKw??10;
  return <g data-object={v.id} transform={`translate(${v.x} ${v.y})`} cursor="move">
    <title>{inverterName(d,index)} · {equipmentName(d,'inverter')} · {ac} kW AC · {used}/{inputs.length} inputs connected</title>
    <rect width="100" height={height} rx="8" fill="#243344" stroke={color} strokeWidth={selected?4:2}/>
    <path d="M2 24V8Q2 2 8 2H92Q98 2 98 8V24Z" fill="#101e2d"/>
    <circle cx="12" cy="13" r="4" fill={color}/>
    <text x="21" y="18" fontSize={Math.min(14,90/inverterName(d,index).length)} fontWeight="700" fill="#f2faff">{inverterName(d,index)}</text>
    <text x="94" y="17" fontSize="11" textAnchor="end" fill={color}>{used}/{inputs.length}</text>
    {wiring?inputs.length===1&&<text x="50" y="82" fill="#cee3f8" textAnchor="middle" fontSize="13">{ac} kW AC</text>:
    <g>
      <rect x="4" y="26" width="92" height="65" rx="5" fill="#cddce8"/>
      <path d="M9 31H90L9 72Z" fill="#e5eef5"/>
      {[12,82].map(x=><path key={x} d={`M${x} 38h6m-6 6h6m-6 6h6m-6 6h6m-6 6h6`} stroke="#6a8196" strokeWidth="2"/>)}
      <rect x="23" y="32" width="54" height="35" rx="4" fill="#192e43"/>
      <path d="M31 42h15m-15 6h15" stroke="#bdd7f3" strokeWidth="2" fill="none"/>
      <path d="M44 62L57 36M54 54q5-12 9 0t9 0" fill="none" stroke="#57e4d2" strokeWidth="2"/>
      <text x="50" y="84" textAnchor="middle" fontWeight="700" fontSize="13" fill="#193045">{ac} kW AC</text>
      {[18,30,67,79].map((x,i)=><rect key={x} x={x} y="89" width="7" height="7" fill={i%2?'#bc4a3a':'#284872'}/>)}
    </g>}
  </g>;
}

export function InverterInspector({d,ids,report,select,focus,configure}:{d:Drawing;ids:string[];report:Sizing;select:(ids:string[])=>void;focus:(id:string)=>void;configure:()=>void}){
  const v=report.inverters.find(v=>v.id===ids[0]);
  if(!v||ids.length!==1)return null;
  const pin=d.equipment?.inverter;
  return <div className="geometry-data">
    <h3>{v.name} · Inverter</h3>
    {pin?<ModelReference kind="inverter" pin={pin}/>:<p>{equipmentName(d,'inverter')}</p>}
    <dl><dt>AC rating</dt><dd>{report.r.acKw} kW</dd>
      <dt>Connected DC</dt><dd>{v.power.toFixed(2)} kWp</dd>
      <dt>DC / AC ratio</dt><dd>{v.ratio.toFixed(2)}</dd>
      <dt>PV inputs</dt><dd>{sockets(d,v.id).length}</dd></dl>
    {v.inputs.map(t=>{
      const ids=t.group.flatMap(r=>r.s.panels);
      return <section className="inv-bank" key={t.mppt}>
        <header><b>MPPT {t.mppt}</b><span>{ids.length} modules</span></header>
        {t.group.map(({s})=><button key={s.id} className="port-slot occupied" onClick={()=>focus(s.id)}>PV {s.port??1} · {s.name} ↗</button>)}
        <button disabled={!ids.length} onClick={()=>select(ids)}>Select MPPT {t.mppt} panels</button>
      </section>;
    })}
    <button onClick={configure}>Configure inverter inputs</button>
  </div>;
}
