import {Vector3,type Camera} from 'three';
import type {Scene} from '../../../../api/src/drawings/solar';

type Start={id:number;x:number;y:number;add:boolean;moving:boolean};

// Take ownership before OrbitControls only for selection gestures. Never hijack pan or zoom.
export function panelSelection(canvas:HTMLCanvasElement,host:HTMLElement,enabled:()=>boolean,
  camera:()=>Camera,model:()=>Scene,commit:(ids:string[],add:boolean)=>void){
  const box=document.createElement('div');
  box.className='sun-marquee';box.hidden=true;host.append(box);
  let start:Start|undefined;
  const stop=new AbortController(),options={capture:true,signal:stop.signal};
  function clear(){
    const id=start?.id;
    start=undefined;box.hidden=true;
    if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||!(enabled()||e.ctrlKey||e.metaKey))return;
    e.stopImmediatePropagation();
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    start={x:e.clientX,y:e.clientY,id:e.pointerId,add:e.ctrlKey||e.metaKey||e.shiftKey,moving:false};
  },options);
  function update(e:PointerEvent){
    if(!start||start.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    const finish=e.type==='pointerup';
    const width=Math.abs(start.x-e.clientX),height=Math.abs(start.y-e.clientY);
    if(!start.moving&&Math.hypot(width,height)<5){if(finish)clear();return;}
    start.moving=true;
    const b=canvas.getBoundingClientRect();
    const left=Math.min(start.x,e.clientX)-b.left,top=Math.min(start.y,e.clientY)-b.top;
    if(!finish){
      box.hidden=false;
      Object.assign(box.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      return;
    }
    const view=camera(),point=new Vector3();
    view.updateMatrixWorld();
    const ids:string[]=[];
    for(const panel of model().panels){
      const {x,y,z}=point.copy(panel.center).project(view);
      const px=(x+1)*b.width/2,py=(1-y)*b.height/2;
      if(z>=-1&&z<=1&&px>=left&&px<=left+width&&py>=top&&py<=top+height)ids.push(panel.id);
    }
    const add=start.add;
    clear();
    commit(ids,add);
  }
  canvas.addEventListener('pointermove',update,options);
  canvas.addEventListener('pointerup',update,options);
  for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,clear,options);
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&start){e.stopPropagation();clear();}},options);
  window.addEventListener('blur',clear,options);
  return ()=>{stop.abort();clear();box.remove();};
}
