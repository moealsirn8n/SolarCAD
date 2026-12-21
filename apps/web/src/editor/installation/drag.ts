import type {Drawing} from '../model';
import {wallEdges} from '../../../../api/src/drawings/solar';
import {installation,round,sameFace,clearGap,slide,type Slot,type Draft} from './geometry';

type Options={
  drawing:Drawing; selected:string[]; select:(ids:string[])=>void; change:(d:Drawing)=>boolean;
  message:(s:string)=>void; vertical?:boolean;
  project:(item:Slot,x:number,y:number,z:number)=>{x:number;y:number};
  preview:(draft?:Draft)=>void;
};

// Project a centimetre of travel into the current view, independent of zoom and wall angle.
export function dragEquipment(e:PointerEvent,id:string,p:Options){
  const {drawing:d,selected}=p;
  if(e.button!==0||!e.isPrimary)return;
  const {items,walls}=installation(d);
  const first=items.find(a=>a.id===id);
  if(!first)return;
  const face=wallEdges(walls.find(w=>w.id===first.wallId)!)[first.edge];
  const axis=p.project(first,(face.b.x-face.a.x)/face.length,(face.b.y-face.a.y)/face.length,0);
  const square=axis.x**2+axis.y**2;
  const toggle=e.shiftKey||e.ctrlKey||e.metaKey;
  const ids=selected.includes(id)&&selected.every(k=>items.some(b=>b.id===k&&sameFace(first,b)))?selected:[id];
  const locked=items.some(a=>ids.includes(a.id)&&a.locked);
  const ctrl=new AbortController(),options={capture:true,signal:ctrl.signal};
  const tag=document.createElement('div');
  tag.className='installation-readout';
  let draft:Draft|undefined,moving=false;
  function finish(){
    if(ctrl.signal.aborted)return;
    ctrl.abort();tag.remove();
    if(moving)p.preview();
  }
  function update(event:PointerEvent){
    if(event.pointerId!==e.pointerId)return;
    const x=event.clientX-e.clientX,y=event.clientY-e.clientY;
    if(!moving&&Math.hypot(x,y)<4)return;
    moving=true;
    if(!tag.isConnected)document.body.append(tag);
    const issue=locked?'Unlock the selection to slide it.':square<.00001?'Turn the view toward the wall.':'';
    if(!issue)draft=slide(d,[id,...ids.filter(k=>k!==id)],{along:(x*axis.x+y*axis.y)/square,up:p.vertical?-y/Math.sqrt(square):0},!event.altKey,p.vertical);
    if(draft)p.preview(draft);
    const a=draft?.items.find(t=>t.id===id)??first!;
    const near=items.filter(t=>!ids.includes(t.id)&&sameFace(t,a)).sort((b,c)=>Math.abs(clearGap(b,a))-Math.abs(clearGap(c,a)))[0];
    tag.textContent=issue||draft?.error||[a.name,'Along '+round(a.along),'Top '+round(a.bottom+a.height),near?'Gap to '+near.name+' '+round(clearGap(near,a)):''].filter(Boolean).join('  ·  ')+' cm';
    tag.dataset.invalid=String(!!(issue||draft?.error));
    tag.style.left=Math.max(4,Math.min(window.innerWidth-tag.offsetWidth-8,event.clientX+15))+'px';
    tag.style.top=Math.max(6,event.clientY-tag.offsetHeight-13)+'px';
  }
  window.addEventListener('pointermove',update,options);
  window.addEventListener('pointerup',event=>{
    if(event.pointerId!==e.pointerId)return;
    update(event);finish();
    if(!moving){
      p.select(toggle?selected.includes(id)?selected.filter(k=>k!==id):[id,...selected]:[id]);
    }else if(draft?.error)p.message(draft.error);
    else if(draft&&p.change(draft.drawing))p.select(ids);
    else if(locked)p.message('Unlock the selection to slide it.');
  },options);
  window.addEventListener('blur',finish,options);
  window.addEventListener('pointercancel',finish,options);
  window.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.stopImmediatePropagation();event.preventDefault();finish();}
  },options);
  return finish;
}
