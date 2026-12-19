import {useEffect,useState} from 'react';
import {conflict,type Region} from '../../../../api/src/drawings/geometry';
import {dimensions,uid,type Drawing} from '../model';
import {featureBox,fmt,isFeature,resizeFeature,setFeatures} from './features';

export function rotateFeature(r:Region,angle:number){
  const b=featureBox(r),cx=b.x+b.w/2,cy=b.y+b.h/2;
  const s=Math.sin(angle*Math.PI/180),c=Math.cos(angle*Math.PI/180);
  return {...r,points:r.points.map(p=>({
    x:fmt(cx+(p.x-cx)*c-(p.y-cy)*s),y:fmt(cy+(p.x-cx)*s+(p.y-cy)*c)
  }))};
}

export function cloneFeature(d:Drawing,r:Region){
  const b=featureBox(r),regions=d.roof.regions??[];
  const shift=(dx:number,dy:number)=>resizeFeature(r,{...b,x:b.x+dx,y:b.y+dy});
  let copy:Region|undefined;
  for(let n=1;n<=regions.length+1&&!copy;n++){
    for(const [x,y] of [[b.w+10,0],[0,b.h+10],[-b.w-10,0],[0,-b.h-10],[20,20]]){
      const next=shift(x*n,y*n),box=featureBox(next);
      if(box.x<0||box.y<0||box.x+box.w>d.roof.width||box.y+box.h>d.roof.height)continue;
      if(regions.some(v=>isFeature(v)&&conflict({...d.roof,regions:[v]},box)))continue;
      if(d.panels.some(p=>conflict({...d.roof,regions:[next]},{...p,...dimensions(p)})))continue;
      copy=next;break;
    }
  }
  const fallback=shift(20,20);
  let n=1,name:string;
  do{name=r.name.slice(0,49)+' copy '+n++;}while(regions.some(v=>v.name===name));
  return {...copy??fallback,id:uid(),name};
}

export function useFeatureEdits(d:Drawing,selected:string[],enabled:boolean,change:(d:Drawing)=>boolean,
  select:(ids:string[])=>void,message:(s:string)=>void){
  const [clipboard,store]=useState<Region>();
  const active=d.roof.regions?.find(r=>isFeature(r)&&r.id===selected[0]);
  function copy(){if(active){store(active);message(active.name+' copied. Press Ctrl+V to paste.');}}
  function insert(source=clipboard){
    if(!source||!enabled)return;
    try{
      const r=cloneFeature(d,source);
      if(change(setFeatures(d,[r]))){select([r.id]);message('Copy selected. Drag it into place or enter X and Y.');}
    }catch(e){message((e as Error).message);}
  }
  function rotate(angle:number){
    if(active&&enabled)try{change(setFeatures(d,[rotateFeature(active,angle)]));}catch(e){message((e as Error).message);}
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(!enabled||e.altKey||document.querySelector('dialog[open]')||(e.target as Element)?.closest('input,textarea,select,[contenteditable]'))return;
      const k=e.key.toLowerCase();
      if(e.ctrlKey||e.metaKey){
        if(k==='c'&&!active){store(undefined);return;}
        if(k==='c'&&active)copy();
        else if(k==='v'&&clipboard)insert();
        else if(k==='d'&&active)insert(active);
        else return;
      }else if(k==='r'&&active)rotate(e.shiftKey?-90:90);else return;
      e.preventDefault();e.stopImmediatePropagation();
    }
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });
  return {active,clipboard,copy,insert,rotate,clear:()=>store(undefined)};
}
