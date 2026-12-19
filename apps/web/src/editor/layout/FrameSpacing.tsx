import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Drawing,Structure,Point} from '../model';
import {gapAxis,type Grip,type FramePreview} from './frameDrag';
import {gapLock} from '../cad/precision/dimensions';
import {alignFrames,distributeFrames,chosenFrames,measureGaps,mm,setGap,type Gap} from './spacing';

type Props={d:Drawing;selected:string[];change:(d:Drawing)=>boolean;disabled:boolean};
export function FrameSpacing({d,selected,change,disabled}:Props){
  const frames=chosenFrames(d,selected);
  const [other,pick]=useState(''),[error,fail]=useState('');
  const s=frames[0];
  if(!s)return null;
  const measured=measureGaps(d,s);
  const choices=d.structures?.filter(f=>f.id!==s.id)??[];
  const target=choices.find(f=>f.id===other)??choices.find(f=>measured.some(g=>g.target===f.id))??choices[0];
  const multi=frames.length>1;
  const lock=frames.length===2?gapLock(d,s,frames[1]):!multi&&target?gapLock(d,s,target):undefined;
  const pinned=(multi?frames.slice(1):frames).some(f=>f.positionLocked);
  function edit(work:()=>Drawing){
    try{fail('');const next=work();if(next!==d)change(next);}
    catch(e){fail((e as Error).message);}
  }
  return <details className="frame-spacing" open={multi||selected.includes(s.id)}>
    <summary>Spacing &amp; alignment</summary>
    <fieldset disabled={disabled}>
      <small>Outer edges · roof setback {mm(d.roof.setback)} mm. Drag a dimension to move the frame or double-click for an exact gap. Alt bypasses alignment.</small>
      <label className="assembly-lock"><input type="checkbox" checked={!!s.showGaps} onChange={e=>change({...d,
        structures:d.structures?.map(f=>frames.includes(f)?{...f,showGaps:e.target.checked||undefined}:f)})}/> Keep dimensions visible</label>
      {lock&&<button onClick={()=>edit(lock.run)}>{lock.label}</button>}
      {frames.length>2&&<>
        <small>Distribute keeps both outer structures fixed.</small>
        <div className="assembly-actions">{(['x','y'] as const).map(axis=>
          <button key={axis} onClick={()=>edit(()=>distributeFrames(d,frames,axis))}>Distribute {axis.toUpperCase()}</button>)}</div>
      </>}
      {pinned&&<small>Unlock the moving frames to adjust spacing.</small>}
      <fieldset disabled={pinned}>
      {multi?<small>{s.name} stays fixed. {frames.length===2?frames[1].name+' moves.':'The other '+(frames.length-1)+' frames move.'}</small>:<>
        {measured.map(g=><label key={g.side+g.target+g.distance} className="gap-field">
          <span>{g.side} · {g.name}</span>
          <input type="number" step="any" min="0" aria-label={g.side+' gap to '+g.name+' (mm)'} defaultValue={mm(g.distance)}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=String(mm(g.distance));e.currentTarget.blur();}}}
            onBlur={e=>{
              const field=e.currentTarget;
              if(field.value&&field.valueAsNumber!==mm(g.distance))edit(()=>setGap(d,s,g,field.valueAsNumber/10));
              field.value=String(mm(g.distance));
            }}/><small>mm</small>
        </label>)}
        {!!choices.length&&<small>Ctrl-click more structures to align several. The first stays fixed.</small>}
        {!!choices.length&&<label>Align to<select value={target.id} onChange={e=>pick(e.target.value)}>{choices.map(f=>
          <option value={f.id} key={f.id}>{f.name}</option>)}</select></label>}
      </>}
      {!!choices.length&&<form key={s.id} onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        const row=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='row';
        const gap=form.get('gap');
        edit(()=>alignFrames(d,multi?s:target,multi?frames.slice(1):[s],row?'row':'column',Number(form.get('alignment')),
          gap===''?undefined:Number(gap)/10));
      }}>
        <label>Match edges<select name="alignment"><option value="0">Top / Left</option>
          <option value="0.5">Centers</option><option value="1">Bottom / Right</option></select></label>
        <label>Uniform gap (mm)<input type="number" min="0" step="any" name="gap" placeholder="Keep positions"/></label>
        <div className="assembly-actions"><button value="row">Align row</button><button value="column">Align column</button></div>
      </form>}
      {error&&<small role="alert">{error}</small>}
      </fieldset>
    </fieldset>
  </details>;
}

function ExactGap({s,g,d,change,close}:{s:Structure;g:Gap;d:Drawing;change:Props['change'];close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [error,fail]=useState('');
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();el.querySelector('input')?.select();
    return ()=>el.close();
  },[]);
  return createPortal(<dialog ref={ref} className="roof-exact" aria-label="Edit structure spacing"
    onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onCancel={close}>
    <form onSubmit={e=>{
      e.preventDefault();
      const size=Number(new FormData(e.currentTarget).get('size'));
      try{
        if(mm(g.distance)!==size&&!change(setGap(d,s,g,size/10))){fail('Check the drawing lock.');return;}
        close();
      }catch(e){fail((e as Error).message);}
    }}>
      <label>{g.side} gap to {g.name} (mm)<input type="number" required min="0" step="any" name="size" defaultValue={mm(g.distance)}/></label>
      <small>Move {s.name} and its panels. Roof setback {mm(d.roof.setback)} mm.</small>
      {error&&<div role="alert">{error}</div>}
      <div><button type="button" onClick={close}>Cancel</button><button>Apply</button></div>
    </form>
  </dialog>,document.body);
}

type DimensionProps=Props&{
  pixel:number;preview?:FramePreview;project?:(p:Point)=>Point|undefined;
  grab:(e:React.PointerEvent<SVGGElement>,grip:Grip)=>void;
};

export function FrameDimensions({d,selected,disabled,change,pixel,preview,project,grab}:DimensionProps){
  const [active,edit]=useState<{s:Structure;g:Gap;d:Drawing}>();
  const picked=preview?d.structures?.filter(s=>preview.ids.has(s.id))??[]:chosenFrames(d,selected);
  const pins=preview?[]:d.structures?.filter(s=>s.showGaps&&!picked.includes(s))??[];
  const pos=project??((p:Point)=>p);
  const seen=new Set<string>();
  return <g className="frame-dimensions" data-dragging={!!preview}>
    {preview?.guides.map(g=>{
      const a=pos(g.from),b=pos(g.to);
      if(!a||!b)return null;
      return <g key={g.axis} data-frame-snap={g.axis} aria-label={g.label} pointerEvents="none" stroke="#73deff" strokeWidth={2*pixel}>
        <path d={'M'+a.x+' '+a.y+'L'+b.x+' '+b.y} strokeDasharray={6*pixel+' '+4*pixel}/>
        {[a,b].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={3*pixel} fill="#142936"/>)}
      </g>;
    })}
    {[...picked,...pins].map(s=>{
      const nearest=new Set<string>();
      return measureGaps(d,s).map(g=>{
        if(nearest.has(g.side))return null;
        nearest.add(g.side);
        const key=g.frame?[s.id,g.target].sort().join('/'):s.id+g.side;
        if(seen.has(key))return null;
        seen.add(key);
        const a=pos(g.from),b=pos(g.to);
        if(!a||!b)return null;
        const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
        const vertical=gapAxis(g)==='y';
        const grabbed=preview?.grip?.frame===s.id&&preview.grip.gap.side===g.side;
        const color=preview?.issue?'#ff9683':g.frame?'#6cf4d0':'#ffcd7a';
        const text=mm(g.distance)+' mm';
        const width=7*text.length+12;
        const angle=project?0:vertical===(g.distance/pixel>=width+6)?-90:0;
        const fixed=disabled||s.positionLocked;
        const label=s.name+' · '+g.side+' gap to '+g.name;
        return <g key={key} stroke={color} pointerEvents="none" strokeWidth={1.25*pixel}>
          <path d={'M'+a.x+' '+a.y+'L'+b.x+' '+b.y}/>
          {[a,b].map((p,i)=><path key={i} d={'M'+(p.x-5*pixel)+' '+(p.y+5*pixel)+'l'+10*pixel+' '+(-10*pixel)}/>)}
          <g transform={'translate('+x+' '+y+') scale('+pixel+') rotate('+angle+')'}
            aria-label={label} role={fixed?undefined:'button'} tabIndex={fixed?undefined:0} pointerEvents={fixed?'none':'all'}
            data-gap-axis={gapAxis(g)}
            onPointerDown={e=>{if(!fixed&&e.button===0){e.stopPropagation();grab(e,{frame:s.id,gap:g});}}}
            onDoubleClick={e=>{e.stopPropagation();if(!fixed)edit({s,g,d});}}
            onKeyDown={e=>{if(!fixed&&e.key==='Enter'){e.stopPropagation();edit({s,g,d});}}}>
            <title>{label} · {fixed?'Read only':'Drag to move '+s.name+' · Double-click to edit'}</title>
            <rect x={-width/2} y="-10" width={width} height="20" fill={grabbed?'#275477':'#102634'} rx="4" strokeWidth=".85"/>
            <text y="4" stroke="none" fill={color} fontSize="12" fontWeight="600" textAnchor="middle">{text}</text>
          </g>
        </g>;
      });
    })}
    {active&&active.d===d&&!disabled&&<ExactGap {...active} change={change} close={()=>edit(undefined)}/>}
  </g>;
}
