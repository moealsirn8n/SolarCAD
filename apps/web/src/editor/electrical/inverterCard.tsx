import {world} from '../../../../api/src/drawings/rotation';
import {dimensions,equipmentName,type Drawing,type Device,type Circuit,type Point} from '../model';
import {sockets,terminal,type Pole} from './wiring';
import {combinerLead} from '../../../../api/src/drawings/plan-geometry';
import {wireColor} from './wireColors';

import {cardBounds,cardPort} from './cardGeometry';
export {cardBounds,cardPort} from './cardGeometry';

export function InverterCard({d,v,index,selected}:{d:Drawing;v:Device;index:number;selected:boolean}){
  const inputs=sockets(d,v.id);
  const box=cardBounds(v,inputs.length);
  const name=d.inverters[index]?.name||'INV-'+String(index+1).padStart(2,'0');
  return <g data-object={v.id} data-inverter-card="" transform={'translate('+box.x+' '+box.y+')'} cursor="move">
    <title>{name} · {equipmentName(d,'inverter')} · {d.ratings?.acKw??10} kW AC</title>
    <rect width={box.width} height={box.height} rx="13" fill="#182838" stroke={selected?'#83ceff':'#54708c'} strokeWidth={selected?3:2.4}/>
    <rect x="10" y="10" width="160" height="74" rx="8" fill="#20374a"/>
    <text x="29" y="41" fill="#f4faff" fontSize={Math.min(22,170/name.length)} fontWeight="700">{name}</text>
    <text x="29" y="69" fill="#a9bed5" fontSize="17">Inverter</text>
    <circle cx="144" cy="37" r="5.5" fill="#52dabb"/>
    {inputs.map(({mppt,slot,count},i)=>{
      const matches=d.strings.filter(s=>s.inverter===v.id&&s.mppt===mppt&&(s.port??1)===slot);
      const used=matches.length>0;
      const color=used?wireColor(d.strings.indexOf(matches[0])):'#86a9c6';
      const label=used?matches.map(s=>s.name.replace(/^String (\d)$/,'String 0$1')).join(', '):'Available';
      const font=Math.min(16,box.pitch*.22);
      return <g key={i} transform={'translate(0 '+(102+box.pitch*i)+')'}>
        <rect x="11" y={.08*box.pitch} width="158" height={.84*box.pitch} rx="7" fill="#12202e" stroke={used?'#344e64':'#567791'} strokeWidth="1.6" strokeDasharray={used?undefined:'6 4'}/>
        <text x="28" y={box.pitch*.44} fontWeight="600" fontSize={font+1} fill="#dce9f5">MPPT {mppt}{count>1?' / P'+slot:''}</text>
        <text x="28" y={box.pitch*.75} fontSize={font} fill={color} textLength={label.length*font*.54>132?132:undefined} lengthAdjust="spacingAndGlyphs">{label.length>20?label.slice(0,19)+'…':label}</text>
        {[.355,.645].map(y=><circle key={y} cx="8" cy={box.pitch*y} r="5.8" fill={color}/>)}
      </g>;
    })}
    {Array.from({length:14},(_,i)=><path key={i} d={'M'+(29+i*9.3)+' '+(box.height-48)+'v25'} strokeLinecap="round" stroke="#385368" strokeWidth="4"/>)}
  </g>;
}

// Keep a separate entry lane for each polarity. A saved path owns all its intermediate bends.
export function cardLead(d:Drawing,s:Circuit,pole:Pole):Point[]{
  const inv=d.inverters.find(v=>v.id===s.inverter);
  const positive=pole==='positive';
  const panel=d.panels.find(p=>p.id===s.panels[positive?s.panels.length-1:0]);
  if(!inv||!panel)return [];
  const inputs=sockets(d,inv.id);
  const row=inputs.findIndex(t=>t.mppt===s.mppt&&t.slot===(s.port??1));
  if(row<0)return [];
  const frame=d.structures?.find(f=>f.id===panel.structureId)??{...panel,...dimensions(panel)};
  const from=world(terminal(panel,pole),frame),to=cardPort(inv,inputs.length,row,pole);
  const boxLead=combinerLead(d,s,pole,from);
  if(boxLead)return boxLead;
  const bends=s[pole];
  if(bends?.length)return [from,...bends,to];
  const {w,h}=dimensions(panel);
  const side=positive!==!!panel.flipped;
  const {x:exit,y}=world({x:panel.landscape?terminal(panel,pole).x:panel.x+(side?w+5:-5),
    y:panel.y+((panel.landscape?side:positive)?h+6:-6)},frame);
  const x=to.x-30-(row*2+(positive?0:1))*Math.min(13,51/inputs.length);
  const box=cardBounds(inv,inputs.length);
  // An inverter placed to the left needs the cable to go around its housing.
  const cross=exit>box.x&&y>box.y-8&&y<box.y+box.height+8;
  const track=cross?(y<box.y+box.height/2?box.y-14-row*9:box.y+box.height+14+row*9):y;
  const path=[from,{x:exit,y:from.y},{x:exit,y:track},{x,y:track},{x,y:to.y},to];
  return path.filter((p,i)=>!i||p.x!==path[i-1].x||p.y!==path[i-1].y);
}
