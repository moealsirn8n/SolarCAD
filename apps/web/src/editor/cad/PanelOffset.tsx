import {useState} from 'react';
import {outline} from '../../../../api/src/drawings/plan-geometry';
import {placementIssue} from '../../../../api/src/drawings/geometry';
import {bounds} from './cad';
import {preparePanelMove,movingPanels} from './panelMove';
import {fixedFrame,dimensions,type Drawing,type Panel} from '../model';
import './precision.css';

type Props={drawing:Drawing;ids:string[];change:(next:Drawing)=>boolean;message:(text:string)=>void};
const round=(n:number)=>+n.toFixed(7);
const axes=['x','y'] as const;

export function PanelOffset(props:Props){
  const [open,toggle]=useState(false);
  if(fixedFrame(props.drawing,new Set(props.ids)))return null;
  const panels=open?movingPanels(props.drawing,props.ids):[];
  const box=bounds(panels);
  return <details className="panel-offset" onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Move by exact distance</summary>
    {!!panels.length&&<Position key={[box.x,box.y,box.w,box.h].join('/')} {...props} panels={panels} box={box}/>}
  </details>;
}

function Position({drawing,ids,change,message,panels,box}:Props&{panels:Panel[];box:ReturnType<typeof bounds>}){
  const [absolute,mode]=useState(false);
  const [anchor,pick]=useState(0);
  const [value,set]=useState({x:'0',y:'0'});
  const origin=(i:number)=>({x:round(box.x+i%3*box.w/2),y:round(box.y+Math.floor(i/3)*box.h/2)});
  const base=origin(anchor);
  const valid=axes.every(a=>value[a]!==''&&Number.isFinite(+value[a]));
  const by={x:valid?round(+value.x-(absolute?base.x:0)):0,y:valid?round(+value.y-(absolute?base.y:0)):0};
  function update(abs:boolean,i:number){
    const p=origin(i);
    mode(abs);pick(i);
    set({x:String(round(by.x+(abs?p.x:0))),y:String(round(by.y+(abs?p.y:0)))});
  }
  const {roof}=drawing;
  const x=box.x+by.x,y=box.y+by.y;
  const left=Math.min(0,x),top=Math.min(0,y);
  const w=Math.max(roof.width,x+box.w)-left,h=Math.max(roof.height,y+box.h)-top;
  const blocked=valid?panels.filter(p=>placementIssue(roof,{x:p.x+by.x,y:p.y+by.y,...dimensions(p)})).length:0;
  const pad=Math.max(w,h)*.06;
  return <form onSubmit={e=>{
    e.preventDefault();
    if(!valid||(!by.x&&!by.y))return;
    try{change(preparePanelMove(drawing,ids).finish(by));}
    catch(error){message((error as Error).message);}
  }}>
    <div className="precision-pair">
      <button type="button" aria-pressed={!absolute} onClick={()=>update(false,anchor)}>Offset</button>
      <button type="button" aria-pressed={absolute} onClick={()=>update(true,anchor)}>Position</button>
    </div>
    <div className="precision-map">
      <svg viewBox={[left-pad,top-pad,w+pad*2,h+pad*2].join(' ')} role="img" aria-label="Proposed selection bounds on roof">
        <polygon points={outline(drawing).map(p=>p.x+','+p.y).join(' ')} fill="#26394d" stroke="#97afc6"/>
        <rect {...{x:box.x,y:box.y,width:box.w,height:box.h}} fill="none" stroke="#ced8e4" strokeDasharray="3 2"/>
        <rect x={x} y={y} width={box.w} height={box.h} stroke={blocked?'#ffb554':'#55dace'} fill={blocked?'#ffb55444':'#55dace44'}/>
        <circle cx={base.x+by.x} cy={base.y+by.y} r={pad*.49} fill="#fff"/>
      </svg>
      <div className="precision-anchor" role="group" aria-label="Selection anchor">
        {['Top left','Top center','Top right','Middle left','Center','Middle right','Bottom left','Bottom center','Bottom right'].map((label,i)=>
          <button key={label} type="button" aria-label={label+' anchor'} title={label} aria-pressed={anchor===i} onClick={()=>update(absolute,i)}>•</button>)}
      </div>
    </div>
    <div className="precision-pair">{axes.map(axis=><label key={axis}>{absolute?'Target ':'Δ'}{axis.toUpperCase()} (cm)
      <input type="number" name={axis} required step="any" value={value[axis]} min={absolute?-30000:-10000} max={absolute?30000:10000}
        onChange={e=>set({...value,[axis]:e.target.value})}/></label>)}</div>
    <small aria-live="polite">{valid?'Anchor at '+round(base.x+by.x)+', '+round(base.y+by.y)+' cm':'Enter both coordinates'}
      {!!blocked&&<strong>{blocked} outside usable roof</strong>}</small>
    <small>X increases right, Y down. Moving part of a frame splits its supports.</small>
    <button className="precision-apply" disabled={!valid||(!by.x&&!by.y)}>Move selection</button>
  </form>;
}
