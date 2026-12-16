import {useEffect,useRef,useState} from 'react';
import type {Drawing,Point} from '../model';
import type {Pole} from './wiring';
import {beside,freeLane,type Alignment,type Target} from './cableSnap';
import {slideCorner,slideSection} from './cablePaths';

const storageKey='sc.cad.cable-spacing-cm';
function initialSpacing(){
  try{
    const cm=Number(localStorage.getItem(storageKey));
    if(cm>=5&&cm<=100)return cm;
  }catch{/* Private browsing can disable storage. */}
  return 10;
}

type Snap={
  id:string;pole:Pole;link?:{from:string;to:string};path:Point[];index:number;
  targets:Target[];guides:Alignment[];points:Point[];corner?:Point;
};

export function useCableSpacing(d:Drawing,change:(next:Drawing)=>boolean,message:(text:string)=>void){
  const [cm,set]=useState(initialSpacing);
  const pending=useRef<Snap>();
  const [last,save]=useState<Snap&{drawing:Drawing}>();
  // Keep the adjustment attached to just the edit that produced these bends.
  // Undo, a different edit or changing drawings invalidates the saved targets.
  useEffect(()=>{
    const snap=pending.current;
    pending.current=undefined;
    const s=snap&&d.strings.find(s=>s.id===snap.id);
    const points=snap&&s&&(snap.link?s.jumpers?.find(j=>j.from===snap.link!.from)?.points:s[snap.pole]);
    save(snap&&points===snap.points?{...snap,drawing:d}:undefined);
  },[d]);
  function update(value:number){
    set(value);
    try{localStorage.setItem(storageKey,String(value));}catch{/* Retain the session setting. */}
  }
  function remember(snap:Snap){
    pending.current=snap;
  }
  const edit=last?.drawing===d?last:undefined;
  const s=edit&&d.strings.find(c=>c.id===edit.id);
  function apply(){
    if(!edit||!s)return;
    const {index,path,targets,link,pole,guides}=edit;
    const vertex=edit.corner&&{...edit.corner};
    if(vertex)for(const g of guides)vertex[g.axis]=beside(g,cm);
    for(const g of guides){
      const before=vertex&&path[index-1][g.axis]===path[index][g.axis];
      const a=vertex?path[before?index-1:index+1]:path[index];
      if(!freeLane(a,vertex??path[index+1],g.axis,beside(g,cm),targets,cm)){
        message('Another cable occupies that space. Choose a smaller spacing or drag to the other side.');
        return;
      }
    }
    const points=vertex?slideCorner(path,index,vertex):slideSection(path,index,{x:0,y:0},beside(guides[0],cm));
    if(points.length>(link?32:64)||points.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000)){
      message('This spacing would exceed the drawing limits.');
      return;
    }
    const next=link?{...s,jumpers:[...s.jumpers?.filter(j=>j.from!==link.from)??[],{...link,points}]}:{...s,[pole]:points};
    if(change({...d,strings:d.strings.map(c=>c===s?next:c)})){
      remember({...edit,points,guides:guides.map(g=>({...g,spacing:cm}))});
    }
  }
  return {cm,update,remember,apply,id:s?.id,
    label:s&&edit?s.name+(edit.link?' link':edit.pole==='positive'?' +':' −'):undefined,
    adjusted:edit?.guides[0].spacing};
}
export type Spacing=ReturnType<typeof useCableSpacing>;

export function CableSpacing({spacing,only}:{spacing:Spacing;only?:string}){
  const {cm,update,apply,id,label,adjusted}=spacing;
  return <div className="cable-spacing">
    <label title="Distance between parallel cable centerlines. Drag close to another run to snap.">
      Cable spacing (cm)
      <input type="number" defaultValue={cm} min={5} max={100} step={0.1} required
        onChange={e=>{if(e.target.validity.valid)update(e.target.valueAsNumber);}}
        onBlur={e=>{e.currentTarget.value=String(cm);}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>
    </label>
    <small>Center to center · 5–100 cm</small>
    {label&&(!only||id===only)&&adjusted!==cm&&<button type="button" onClick={apply}>Apply to {label}</button>}
  </div>;
}
