import type {Ref,PointerEvent} from 'react';
import type {Sheet} from '../../../../api/src/drawings/sheet';
import {W,H,pathPoints,lineCenter,type Block,type diagram} from '../diagram';

const symbols:Record<Block['kind'],string>={
  'PV string':'M4 5H40V37H4Z M16 5V37 M28 5V37 M4 16H40 M4 27H40',
  Combiner:'M2 4H42V40H2Z M6 12H22V32H6 M6 22H38',
  Inverter:'M2 2H42V42H2Z M2 42L42 2 M8 10H21 M8 15H17 M22 33Q26 25 30 33T38 33',
  Isolator:'M0 26H10 M10 26L34 9 M34 26H44 M10 23a3 3 0 1 0 .1 0 M34 23a3 3 0 1 0 .1 0',
  'Circuit breaker':'M0 29H10L32 8 M32 29H44 M28 25L36 33 M36 25L28 33 M16 9H24V17',
  Fuse:'M1 22H43 M10 14H34V30H10Z',
  'Surge protection':'M22 2V9 M10 9H34V35H10Z M27 13L17 23H26L17 32 M22 35V42',
  Meter:'M41 22A19 19 0 1 1 3 22A19 19 0 1 1 41 22 M10 27L16 16L22 27L28 16L34 27',
  'Distribution board':'M4 10H40 M12 10V34 M22 10V34 M32 10V34',
  Grid:'M7 40L22 3L37 40 M6 14H38 M1 24H43 M14 24L31 37 M30 24L13 37',
  Earth:'M22 4V25 M3 25H41 M9 32H35 M16 39H28',
  Note:'M7 3H28L37 12V41H7Z M28 3V12H37 M13 20H31 M13 27H31 M13 34H25'
};
function short(text:string,n:number){return text.length>n?text.slice(0,n-1)+'…':text;}
type Props={graph:ReturnType<typeof diagram>;sheet:Sheet;selected:string;stamp:string;svg:Ref<SVGSVGElement>;
  pick:(id:string)=>void;start:(e:PointerEvent,id:string,index?:number)=>void;
  move:(e:PointerEvent,finish:boolean)=>void;cancel:()=>void;readonly:boolean};
export function SheetCanvas({graph:g,sheet:t,selected,stamp,svg,pick,start,move,cancel,readonly}:Props){
  const ink='#183b43',teal='#097465',muted='#536e75',amber='#a4560d';
  const {notes,height}=g;
  return <svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${g.width} ${height}`}
    aria-label="Editable single-line diagram" fontFamily="Arial, sans-serif" fontSize="14" fill={ink}
    onPointerMove={e=>move(e,false)} onPointerUp={e=>move(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onPointerDown={()=>pick('')}>
    <rect width="100%" height="100%" fill="white"/>
    <rect x="20" y="20" width={g.width-40} height={height-40} stroke={ink} fill="none"/>
    <path d={`M20 88H${g.width-20} M20 ${g.footer}H${g.width-20}`} stroke={ink}/>
    <text x="42" y="47" fontWeight="bold" letterSpacing="2" fontSize="12" fill={teal}>SOLARCAD  /  SINGLE-LINE DIAGRAM</text>
    <text x="42" y="74" fontSize="21" fontWeight="bold">{short(t.title,46)}</text>
    <text x={g.width-42} y="48" textAnchor="end" fontWeight="bold">{short(t.number,26)}</text>
    <text x={g.width-42} y="71" textAnchor="end" fill={muted}>{stamp}</text>
    {g.wires.map(l=>{
      const pts=pathPoints(g.blocks,l),mid=lineCenter(pts),coords=pts.map(p=>p.x+','+p.y).join(' ');
      const color=l.id.startsWith('ac/pe/')?'#108453':l.source?teal:'#466b91';
      return <g key={l.id} data-wire={l.id} aria-label={'Connection '+l.label} cursor="pointer"
        onPointerDown={e=>{e.stopPropagation();pick(l.id);}}>
        <title>{l.label+' '+l.cable}</title>
        <polyline points={coords} fill="none" stroke={color} strokeWidth="2.6"/>
        <polyline points={coords} fill="none" stroke="transparent" strokeWidth="20"/>
        {selected===l.id&&<polyline data-ui="" points={coords} fill="none" stroke="#eb9f29" strokeWidth="4"/>}
        <text x={mid.x} y={mid.y-10} textAnchor="middle" fill={color} fontWeight="bold">{short(l.label,24)}</text>
        <text x={mid.x} y={mid.y+20} textAnchor="middle" fontSize="13" textLength={l.cable.length>28?200:undefined} lengthAdjust="spacingAndGlyphs">{l.cable}</text>
        {[pts[0],pts[pts.length-1]].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="5" fill={color}/>)}
      </g>;
    })}
    {g.blocks.map(b=>{
      const color=b.source?teal:'#466b91';
      const details=b.detail.split('\n').flatMap(line=>line.match(/.{1,32}/gu)??['']);
      return <g key={b.id} data-part={b.id} aria-label={b.name} transform={`translate(${b.x} ${b.y})`}
        cursor={readonly?'pointer':'move'} onPointerDown={e=>start(e,b.id)}>
        <title>{b.name+' · '+b.detail}</title>
        <rect width={W} height={b.height??H} rx="5" fill="#fff" stroke={color} strokeWidth="2"/>
        {selected===b.id&&<rect data-ui="" x="-4" y="-4" width={W+8} height={(b.height??H)+8} fill="none" rx="7" stroke="#eb9f29" strokeWidth="3"/>}
        <path d={symbols[b.kind]} transform="translate(13 14) scale(.88)" fill="none" stroke={color} strokeLinejoin="round" strokeWidth="2.5"/>
        <text x="64" y="25" fontSize="12" letterSpacing=".9" fontWeight="bold" fill={color}>{b.kind.toUpperCase()}</text>
        <text x="64" y="49" fontSize="17" fontWeight="bold">{short(b.name,19)}</text>
        <text x="15" y="76">{details[0]}</text>
        {details[1]?.startsWith('Solar CB')?<g>
          <path d={symbols['Circuit breaker']} transform="translate(12 78) scale(.51)" fill="none" stroke={color} strokeWidth="3"/>
          <text x="42" y="96" fontSize="12">{details.slice(1).join(' ')}</text>
        </g>:<text x="15" y="96">{short(details.slice(1).join(' '),32)}</text>}
        {b.warning&&<text x={W-17} y="27" fill={amber} fontSize="19" fontWeight="bold">!</text>}
        {b.kind==='PV string'&&!g.wires.some(l=>l.from===b.id)&&<text x={W+14} y="57" fill={amber}>Unconnected</text>}
      </g>;
    })}
    {!g.blocks.length&&<text x={g.width/2} y="235" textAnchor="middle">Create a string in Electrical Design or add a component.</text>}
    {!readonly&&g.wires.find(l=>l.id===selected)?.points.map((p,i)=><circle data-ui="" key={i} aria-label={'Bend '+(i+1)}
      cx={p.x} cy={p.y} r="9" fill="#e9a139" stroke={ink} cursor="move" onPointerDown={e=>start(e,selected,i)}/>)}
    <g transform={`translate(42 ${g.footer+26})`}>
      <text fontSize="12" fontWeight="bold" fill={teal}>ENGINEERING NOTES</text>
      {notes.map((line,i)=><text key={i} y={24+i*16} fontSize="13">{line}</text>)}
      <text x={g.width-84} textAnchor="end" fontWeight="bold">{short(t.company,29)}</text>
      <text x={g.width-84} y="24" textAnchor="end">{'By '+short(t.author||'—',26)}</text>
      <text x={g.width-84} y="48" textAnchor="end">{g.report.rows.length} string{g.report.rows.length===1?'':'s'} · {g.report.inverters.length} inverter{g.report.inverters.length===1?'':'s'}</text>
      <text y={height-g.footer-65} fontSize="12" fill={muted}>Green · Drawing circuits     Blue · Manual additions     ! · Review source     /     Preliminary schematic · Verify before use</text>
    </g>
  </svg>;
}
