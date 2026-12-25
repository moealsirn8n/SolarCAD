import {createPortal} from 'react-dom';
import {moduleAngles} from '../../../../api/src/drawings/inclination';
import {useLayoutEffect,useEffect,useRef,useState} from 'react';
import {Glyph} from './Glyph';
import {dimensions,type Drawing} from '../model';
import {kw} from '../sizing';
import {outline} from '../cad/Site';

type Command=[string,()=>void];
export function CommandLine({items,tool,commands,message,toolbar}:{toolbar?:React.RefObject<HTMLDivElement>;items:Command[];tool:string;commands:()=>void;message:(s:string)=>void}){
  const last=useRef('');
  const bar=useRef<HTMLFormElement>(null);
  const grab=useRef<{x:number;y:number}>();
  const offset=useRef({x:0,y:0});
  function position(x:number,y:number){
    if(!bar.current)return;
    const width=bar.current.parentElement!.clientWidth-bar.current.offsetWidth;
    const height=bar.current.parentElement!.clientHeight-70;
    offset.current={x:Math.max(-width/2,Math.min(x,width/2)),y:Math.max(-height,Math.min(y,0))};
    bar.current.style.transform='translate3d('+offset.current.x+'px,'+offset.current.y+'px,0)';
  }
  useEffect(()=>{
    const reset=()=>position(0,0);
    window.addEventListener('resize',reset);
    return ()=>window.removeEventListener('resize',reset);
  },[]);
  const aliases:Record<string,string>={z:'Fit',m:'Select',move:'Select',pan:'Pan',h:'Pan',p:'Brush select',s:'Fast string',array:'Generate grid',fill:'Fill area',panel:'Module',save:'Save draft',dim:'Distance',roof:'Draw roof'};
  const [query,setQuery]=useState('');
  const [cursor,highlight]=useState(0);
  const value=query.trim().toLowerCase();
  const tools:Command[]=Array.from(toolbar?.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[],
    b=>[b.textContent?.trim()||b.title,()=>b.click()] as Command);
  const list=[...new Map([...items,...tools].filter(([key])=>key).reverse()).entries()].reverse();
  const name=aliases[value]??value;
  const rank=(label:string)=>label===name.toLowerCase()?0:label.startsWith(value)?1:2;
  const matches=value?list.filter(([key])=>!rank(key.toLowerCase())||value.split(/\s+/).every(word=>key.toLowerCase().includes(word)))
    .sort(([a],[b])=>rank(a.toLowerCase())-rank(b.toLowerCase())).slice(0,6):[];
  const rect=value?bar.current?.getBoundingClientRect():undefined;
  function run(cmd?:Command){
    if(!cmd){message('Unknown command. Use Ctrl+K to browse commands.');return;}
    last.current=cmd[0];setQuery('');highlight(0);bar.current?.querySelector('input')?.blur();message('');cmd[1]();
  }
  return <form ref={bar} className="cad-command" onSubmit={e=>{
    e.preventDefault();
    run(value?matches[cursor]:list.find(([key])=>key===last.current));
  }}>
    {rect&&createPortal(<div className="cad-results" style={{left:rect.left,maxWidth:window.innerWidth-rect.left,
      ...rect.top>250?{bottom:window.innerHeight-rect.top}:{top:rect.bottom}}}>
      {matches.length?matches.map((cmd,i)=><button key={cmd[0]} type="button" aria-pressed={i===cursor}
        onMouseDown={e=>e.preventDefault()} onClick={()=>run(cmd)}>{cmd[0]}</button>):'No matching tools'}
    </div>,document.body)}
    <button type="button" className="cmd-drag" title="Drag command line · Double-click to dock" aria-label="Move command line"
      onPointerDown={e=>{grab.current={x:e.clientX-offset.current.x,y:e.clientY-offset.current.y};e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(grab.current&&e.currentTarget.hasPointerCapture(e.pointerId))position(e.clientX-grab.current.x,e.clientY-grab.current.y)}}
      onPointerUp={e=>{if(grab.current)position(e.clientX-grab.current.x,e.clientY-grab.current.y);grab.current=undefined}}
      onLostPointerCapture={()=>{grab.current=undefined}} onDoubleClick={()=>position(0,0)}><Glyph name="cross"/></button><b>{tool==='Select'?'Command':tool}</b>
    <input aria-label="CAD command" name="cmd" placeholder="Search tools…" autoComplete="off"
      value={query} onChange={e=>{setQuery(e.target.value);highlight(0)}} onBlur={()=>{setQuery('');highlight(0)}}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();e.currentTarget.blur();message('')}
        if(matches.length&&['ArrowUp','ArrowDown'].includes(e.key)){
          e.preventDefault();highlight((cursor+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length);
        }
      }}/>
    <button type="button" onClick={commands} title="Browse commands" aria-label="Browse commands">⌃</button>
  </form>
}
export function ContextMenu({at,close,items}:{at:{x:number;y:number};close:()=>void;items:Command[]}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const node=ref.current!,box=node.getBoundingClientRect();
    node.style.left=Math.max(6,Math.min(at.x,innerWidth-box.width-6))+'px';
    node.style.top=Math.max(6,Math.min(at.y,innerHeight-box.height-6))+'px';
    const before=document.activeElement;
    node.querySelector('button')?.focus({preventScroll:true});
    return ()=>{if(before instanceof HTMLElement||before instanceof SVGElement)before.focus({preventScroll:true});};
  },[at]);
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))close()};
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',esc);
    return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',esc)};
  },[close]);
  return <div ref={ref} className="cad-context" role="menu" onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{
    e.stopPropagation();
    if(e.key==='Escape'||e.key==='Tab'){close();return;}
    const nodes=Array.from(e.currentTarget.querySelectorAll('button'));
    const i=nodes.indexOf(e.target as HTMLButtonElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
      e.preventDefault();
      nodes[e.key==='Home'?0:e.key==='End'?nodes.length-1:(i+(e.key==='ArrowUp'?-1:1)+nodes.length)%nodes.length]?.focus();
    }
  }}>
    {items.map(([name,run])=><button role="menuitem" key={name} onClick={()=>{close();run()}}>{name}</button>)}
  </div>
}
export function LayerList({d,layers,toggle}:{d:Drawing;layers:string[];toggle:(name:string)=>void}){
  const pts=outline(d);
  const area=Math.abs(pts.reduce((n,p,i)=>{const q=pts[(i+1)%pts.length];return n+p.x*q.y-q.x*p.y},0))/20000;
  return <div className="layer-list"><h2>Layers</h2>
    {['Roof boundary','Setbacks','Mounting frames','PV modules','DC wiring','Dimensions'].map((name,i)=>
      <button key={name} aria-label={'Toggle '+name} aria-pressed={!layers.includes(name)} onClick={()=>toggle(name)}>
        <Glyph name="eye" size={15}/><i style={{background:['#d5e6f3','#ffcb70','#ab9bfb','#76caff','#56debb','#b2ccdf'][i]}}/>{name}
        {!layers.includes(name)&&<Glyph name="check" size={13} color="#61beff"/>}
      </button>)}
    <h2>Project totals</h2>
    <dl><dt>DC capacity</dt><dd>{kw(d.panels,d).toFixed(2)} kWp</dd><dt>PV modules</dt><dd>{d.panels.length}</dd><dt>Roof area</dt><dd>{area.toFixed(2)} m²</dd></dl>
  </div>
}
export function Inspector({d,ids}:{d:Drawing;ids:string[]}){
  const p=d.panels.find(p=>p.id===ids[0]);
  if(!p||ids.length!==1)return null;
  const {w,h}=dimensions(p);
  const f=d.structures?.find(f=>f.id===p.structureId),s=d.strings.find(s=>s.panels.includes(p.id));
  const angles=moduleAngles(p,f);
  const mm=(v:number)=>Number((v*10).toFixed(2)).toLocaleString('en-US')+' mm';
  return <div className="geometry-data">
    <h3>General</h3>
    <dl><dt>Module</dt><dd>P{String(d.panels.indexOf(p)+1).padStart(2,'0')}</dd><dt>Layer</dt><dd>{d.layers?.find(l=>l.id===p.layer)?.name??'PV modules'}</dd><dt>Locked</dt><dd>{p.locked?'Yes':'No'}</dd></dl>
    <h3>Geometry</h3>
    <dl><dt>Position X</dt><dd>{mm(p.x)}</dd><dt>Position Y</dt><dd>{mm(p.y)}</dd><dt>Width</dt><dd>{mm(w)}</dd><dt>Length</dt><dd>{mm(h)}</dd>
      <dt>Orientation</dt><dd>{p.landscape?'Landscape':'Portrait'}</dd><dt>Positive side</dt><dd>{p.landscape?p.flipped?'Top':'Bottom':p.flipped?'Left':'Right'}</dd></dl>
    <h3>Mounting</h3>
    <dl><dt>Structure</dt><dd>{f?.name??'Free panel'}</dd>{f&&<><dt>Tilt</dt><dd>{angles.tilt}°</dd><dt>Azimuth</dt><dd>{angles.azimuth}°</dd></>}
      <dt>String</dt><dd>{s?.name??'Unassigned'}</dd></dl>
  </div>
}
