import {WallPosition} from '../installation/WallPosition';
import {fromGap,validGap,type GapEntry} from '../installation/endGaps';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {useEffect,useMemo,useState} from 'react';
import {inverterCase} from '../../../../api/src/drawings/inverterCase';
import {siteSolids,locateMount,wallEdges,type Solid} from '../../../../api/src/drawings/solar';
import type {WallMount} from '../../../../api/src/drawings/geometry';
import type {Drawing} from '../model';
import './wallMount.css';

export type PreviewMount=import('../electrical/cabinets').Cabinets['previewMount'];
type Props={picker?:Pick<import('../electrical/cabinets').Cabinets,'mountPick'|'setMountPick'|'disabled'>;section?:"General"|"Mounting";previewMount:PreviewMount;d:Drawing;id:string;change:(d:Drawing)=>boolean;disabled:boolean};
const round=(n:number)=>Math.round(n*1000)/1000;

// Re-anchor after a wall edit, independently of CAD symbol dimensions.
export function anchoredDrawing(before:Drawing,next:Drawing){
  if(!next.inverters.some(i=>i.wallMount))return next;
  const solids=siteSolids(next.roof);
  const inverters=next.inverters.map(i=>{
    if(!i.wallMount)return i;
    const prev=before.inverters.find(v=>v.id===i.id);
    if(prev?.wallMount===i.wallMount&&(prev.x!==i.x||prev.y!==i.y))
      throw Error('Use Distance along wall to move a wall-mounted inverter, or detach it first.');
    const at=locateMount(solids,i.wallMount,next.equipment);
    if(!at||at.maxHeight+1e-7<i.wallMount.heightM||Math.max(Math.abs(at.x),Math.abs(at.y))>10000)
      throw Error('This change would remove the inverter support. Move or detach it in Inverter mounting first.');
    return i.x===at.x&&i.y===at.y?i:{...i,x:at.x,y:at.y};
  });
  return inverters.every((i,j)=>i===next.inverters[j])?next:{...next,inverters};
}

export function WallMountEditor(props:Props){
  const inv=props.d.inverters.find(v=>v.id===props.id);
  if(!inv)return null;
  const {d,id,change,disabled}=props;
  return <>
    {props.section!=="Mounting"&&<form className="wall-mount" key={id+inv.name} onSubmit={e=>{
      e.preventDefault();
      const input=e.currentTarget.elements.namedItem('inverterName') as HTMLInputElement;
      const name=input.value.trim();
      if(d.inverters.some((v,i)=>v.id!==id&&inverterName(d,i).toLowerCase()===name.toLowerCase())){
        input.setCustomValidity('Choose a different inverter name.');input.reportValidity();return;
      }
      change({...d,inverters:d.inverters.map(v=>v.id===id?{...v,name:name||undefined}:v)});
    }}>
      <label>Inverter name<input name="inverterName" maxLength={40} disabled={disabled} defaultValue={inverterName(d,id)}
        onInput={e=>e.currentTarget.setCustomValidity('')}/></label>
      <button disabled={disabled}>Rename inverter</button>
    </form>}
    {props.section!=="General"&&<Mount key={inv.id+JSON.stringify(inv.wallMount)} {...props} current={inv.wallMount}/>}
  </>;
}
function Mount({picker,d,id,change,disabled,current,previewMount}:Props&{current?:WallMount}){
  const solids=useMemo(()=>siteSolids(d.roof),[d.roof]);
  const walls=solids.filter(s=>['Deck','Roof face','Parapet'].includes(s.kind));
  const [target,setTarget]=useState(current?.wallId??'deck');
  const wall=walls.find(s=>s.id===target)??walls[0];
  const {width,height:caseHeight,depth}=inverterCase(d.equipment),margin=(width/2+2)/100;
  const edges=(s:Solid)=>wallEdges(s).filter(e=>e.length>=2*margin);
  const options=edges(wall);
  const [side,setSide]=useState(current?.edge??options[0]?.edge);
  const edge=options.find(e=>e.edge===side)??options[0];
  const [entry,setEntry]=useState<GapEntry>();
  const [distance,offset]=useState(current?String(current.alongM):'');
  function setDistance(value:string){setEntry(undefined);offset(value);}
  const [height,setHeight]=useState(String(current?.heightM??1.2));
  const [dirty,mark]=useState(false);
  const [manual,setManual]=useState(false);
  const [picked,setPicked]=useState(false);
  const [error,fail]=useState('');
  const picking=!!picker?.mountPick,request=picker?.setMountPick;
  useEffect(()=>{
    if(!picking||!request)return;
    if(disabled||picker?.disabled){request(undefined);return;}
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'){e.stopImmediatePropagation();request?.(undefined);}
    }
    window.addEventListener('keydown',escape,true);
    return ()=>{window.removeEventListener('keydown',escape,true);request(undefined);};
  },[picking,request,disabled,picker?.disabled]);
  function pick(){
    fail('');
    if(picking){request?.(undefined);return;}
    request?.({choose:hit=>{
      const s=walls.find(w=>w.id===hit.id);
      const face=s&&edges(s).find(e=>e.edge===hit.edge);
      if(!face){fail('This face is too narrow. Click a longer wall.');return;}
      request(undefined);fail('');setTarget(hit.id);setSide(hit.edge);
      setDistance(String(Math.max(margin,Math.min(face.length-margin,hit.along/100))));
      setPicked(true);mark(true);setManual(false);
    }});
  }
  const alongM=entry&&edge?fromGap(edge,width,entry)/100:distance===''?(edge?.length??0)/2:Number(distance);
  const mount={edge:edge?.edge,wallId:wall.id,heightM:Number(height),alongM};
  const at=edge&&locateMount(solids,mount,d.equipment);
  const max=at?Math.floor((at.maxHeight+1e-8)*1000)/1000:0;
  const valid=at&&max>=mount.heightM&&mount.heightM>=.1&&validGap(edge,width,entry,2);
  useEffect(()=>{
    if(!dirty||disabled)return;
    if(!at){previewMount(undefined);return;}
    const bottom=at.base+mount.heightM;
    previewMount({kind:'Inverter',x:at.center.x*100,y:-at.center.y*100,
      width,depth,bottom,top:bottom+caseHeight/100,angle:at.angle,normal:at.normal,fits:!!valid});
    return ()=>previewMount(undefined);
  },[dirty,disabled,previewMount,at?.center.x,at?.center.y,at?.angle,at?.base,mount.heightM,valid]);
  function reset(){
    setPicked(false);setManual(false);fail('');
    setTarget(current?.wallId??'deck');setSide(current?.edge??0);
    setDistance(current?String(current.alongM):'');setHeight(String(current?.heightM??1.2));mark(false);
  }
  function save(wallMount?:WallMount){
    if(change({...d,inverters:d.inverters.map(v=>v.id===id?{...v,wallMount}:v)}))mark(false);
  }
  return <fieldset className="wall-mount" disabled={disabled} onChange={()=>mark(true)}>
    <legend>Inverter mounting</legend>
    <small>{current?'Wall mounted · '+inverterName(d,id):'On a stand at roof or ground level'}</small>
    {picker&&<>
      <button className="sun-primary" type="button" disabled={picker.disabled} aria-pressed={picking} onClick={pick}>
        {picking?'Cancel wall pick':current||picked?'Pick another wall':'Pick wall in 3D'}
      </button>
      {error&&<small role="alert">{error}</small>}
      {!picking&&<button type="button" aria-expanded={manual} onClick={()=>setManual(!manual)}>{manual?'Hide wall list':'Choose from list'}</button>}
    </>}
    {!picking&&(!picker||manual||picked||current)&&<>
    {picker&&!manual&&edge&&<strong>{wall.name} · {round(edge.length)} m</strong>}
    {(!picker||manual)&&<><label>Mounting wall<select value={wall.id} onChange={e=>{
      const s=walls.find(v=>v.id===e.target.value)!;
      setTarget(s.id);setSide(edges(s)[0]?.edge);setDistance('');
    }}>{walls.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    {edge&&<label>Wall side<select value={edge.edge} onChange={e=>{setSide(+e.target.value);setDistance('');}}>
      {options.map(e=><option key={e.edge} value={e.edge}>{e.edge+1} · {e.direction} · {round(e.length)} m</option>)}
    </select></label>}</>}
    {edge&&<>
    <small>Surface mounted · {width} × {caseHeight} × {depth} cm{!d.equipment?.cabinet?.widthMm||!d.equipment.cabinet.heightMm||!d.equipment.cabinet.depthMm?' · includes default dimensions':''}</small>
    <WallPosition face={edge} width={width} margin={2} along={alongM*100} entry={entry} setGap={setEntry}
      move={cm=>{setDistance(String(cm/100));mark(true);}}/>
    {(!picker||manual)&&<><label>Distance along wall (m)<input type="number" min={margin} step="any" max={edge.length-margin} value={entry?+alongM.toFixed(5):distance} placeholder={String(round(edge.length/2))} onChange={e=>setDistance(e.target.value)}/></label>
    <small>From X {round(edge.a.x)}, Y {round(-edge.a.y)} m. Leave blank to centre.</small></>}
    <label>Inverter bottom height (m)<input type="number" min=".1" max={Math.max(.1,max)} step="any" value={height} onChange={e=>setHeight(e.target.value)}/></label></>}
    <small role="status">{!edge?'This wall is too narrow. Choose a wall at least '+round(2*margin)+' m long.':!at?'Leave at least '+round(margin)+' m at each end.':max<.1?
      'No exposed wall here. Check building height or choose a taller wall.':
      'Above the wall base · 0.1 to '+max+' m. Bottom at '+round(at.base-solids[0].base+mount.heightM)+' m above ground.'}</small>
    {dirty&&at&&<small>{valid?'Cyan preview · Apply to keep this position.':'Red preview · Check the inverter height.'}</small>}
    {dirty&&<button type="button" onClick={reset}>Cancel preview</button>}
    <button type="button" className="sun-primary" disabled={!valid} onClick={()=>save(mount)}>{current?'Update wall mount':'Mount on wall'}</button>
    {current&&<button type="button" onClick={()=>save()}>Detach to stand</button>}
    </>}
    {!picker&&<small>To add a wall, use Add wall in 3D or Wall in 2D Layout.</small>}
  </fieldset>;
}
