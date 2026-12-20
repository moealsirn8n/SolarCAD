import * as T from 'three';
import {mp4Mime,clock,type Sequence,type SunVideo} from './sunVideo';
import type {Scene} from '../../../../api/src/drawings/solar';
import {deckPoint} from './deckPoint';

export type Cut={axis:'None'|'X'|'Y'|'Z';at:number;flip:boolean};
export type Status={mode:'preview'|'record'|'saving'|'idle';message:string;progress?:number};
export type Camera=T.PerspectiveCamera|T.OrthographicCamera;
type Environment={
  renderer:T.WebGLRenderer;scene:T.Scene;host:HTMLDivElement;sun:T.DirectionalLight;sky:T.HemisphereLight;dome:T.Group;markers:T.Object3D[];
  current:()=>{camera:Camera;model:Scene;center:T.Vector3;radius:number;title:string};
  resize:()=>void;draw:()=>void;status:(s:Status)=>void;exit:()=>void;
};
function download(blob:Blob,name:string){
  const a=document.createElement('a'),url=URL.createObjectURL(blob);
  a.href=url;a.download=name.replace(/[^a-zA-Z0-9 ._()-]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function director(env:Environment){
  const {renderer,scene,host,current,draw,resize,sun,sky,dome}=env;
  const canvas=renderer.domElement;
  let stopTour:(()=>void)|undefined;
  let walk:T.PerspectiveCamera|undefined,removeWalk:(()=>void)|undefined;
  let yaw=0,pitch=-.18,eye=1.65;
  const idle=(message='')=>env.status({mode:'idle',message});
  const position=()=>{
    if(!walk)return;
    const p=walk.position;
    p.z=deckPoint({x:p.x*100,y:-p.y*100},current().model.solids).z+eye;
    walk.lookAt(p.x+Math.sin(yaw),p.y+Math.cos(yaw),p.z+Math.tan(pitch));
    draw();
  };
  function step(forward:number,side:number){
    if(!walk)return;
    walk.position.x+=Math.sin(yaw)*forward+Math.cos(yaw)*side;
    walk.position.y+=Math.cos(yaw)*forward-Math.sin(yaw)*side;
    position();
  }
  function setWalk(enabled:boolean,height:number){
    eye=height;
    if(!enabled){removeWalk?.();return;}
    if(walk){position();return;}
    const {model,center}=current();
    const edge=Math.min(...model.solids[0].top.map(v=>v.y));
    walk=new T.PerspectiveCamera(67,host.clientWidth/Math.max(1,host.clientHeight),.025,5000);
    walk.up.set(0,0,1);walk.position.set(center.x,edge+.22,eye);yaw=0;pitch=-.18;
    const layer=document.createElement('div');
    layer.className='study-look';layer.tabIndex=0;layer.setAttribute('aria-label','Walkthrough navigation');
    host.appendChild(layer);layer.focus({preventScroll:true});
    const keys=new Set<string>();
    let pointer:{x:number;y:number}|undefined,frame=0,last=0;
    layer.onpointerdown=e=>{layer.focus();layer.setPointerCapture(e.pointerId);pointer={x:e.clientX,y:e.clientY};};
    layer.onpointermove=e=>{
      if(!pointer)return;
      yaw+=(e.clientX-pointer.x)*.005;
      pitch=T.MathUtils.clamp(pitch-(e.clientY-pointer.y)*.005,-1.45,1.45);
      pointer={x:e.clientX,y:e.clientY};position();
    };
    layer.onlostpointercapture=()=>{pointer=undefined;};
    layer.onwheel=e=>{e.preventDefault();step(-Math.sign(e.deltaY)*.4,0);};
    function animate(t:number){
      frame=0;
      if(!keys.size)return;
      const dt=Math.min(.06,(t-last)/1000);last=t;
      const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b));
      const speed=dt*(keys.has('ShiftLeft')?5:1.8);
      step((down('KeyW','ArrowUp')-down('KeyS','ArrowDown'))*speed,(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'))*speed);
      frame=requestAnimationFrame(animate);
    }
    layer.onkeydown=e=>{
      if(e.code==='Escape'){e.stopPropagation();env.exit();return;}
      if(!/^(Key[WASD]|Arrow(Up|Down|Left|Right)|ShiftLeft)$/.test(e.code))return;
      e.preventDefault();e.stopPropagation();keys.add(e.code);
      if(!frame){last=performance.now();frame=requestAnimationFrame(animate);}
    };
    layer.onkeyup=e=>keys.delete(e.code);
    layer.onblur=()=>keys.clear();
    removeWalk=()=>{cancelAnimationFrame(frame);walk=undefined;layer.remove();removeWalk=undefined;draw();};
    position();
  }
  function camera(){
    if(!walk)return current().camera;
    walk.aspect=host.clientWidth/Math.max(1,host.clientHeight);walk.updateProjectionMatrix();
    return walk;
  }
  function still(width:number){
    if(stopTour)return;
    const aspect=host.clientWidth/Math.max(1,host.clientHeight);
    const height=Math.min(4096,Math.round(width/aspect));
    const name=current().title;
    try{
      renderer.setPixelRatio(1);renderer.setSize(width/aspect>4096?Math.round(height*aspect):width,height,false);
      renderer.render(scene,camera());
      if(canvas.width!==renderer.getContext().drawingBufferWidth||canvas.height!==renderer.getContext().drawingBufferHeight)throw Error();
      const size=canvas.width+' × '+canvas.height;
      canvas.toBlob(b=>{
        if(!b){idle('Image unavailable. Try the smaller size.');return;}
        download(b,name+' - 3D.png');idle('PNG ready · '+size+' px');
      },'image/png');
    }catch{idle('Render failed. Try the smaller size.');}
    finally{renderer.setPixelRatio(Math.min(1.7,devicePixelRatio));resize();}
  }
  function tour(record:boolean,seconds:number,style:Sequence,width:number,video?:SunVideo,mp4=false){
    if(stopTour)return;
    const {center,radius,title,model}=current();
    const film=document.createElement('canvas');
    film.width=width;film.height=width*9/16;film.className='study-film';
    const ctx=film.getContext('2d');
    if(!ctx){idle('Canvas export unavailable.');return;}
    // Preserve the exact projection, pan and zoom. Fit the source viewport
    // inside the video frame without stretching or cropping the project.
    const fixed=style==='Fixed';
    const view=fixed?camera().clone():new T.PerspectiveCamera(39,16/9,.02,radius*80);
    if(!fixed)view.up.set(0,0,1);
    const aspect=fixed?host.clientWidth/Math.max(1,host.clientHeight):16/9;
    const w=Math.max(1,Math.round(Math.min(width,film.height*aspect)));
    const h=Math.max(1,Math.round(Math.min(film.height,width/aspect)));
    const markers=env.markers.map(m=>({m,position:m.position.clone(),visible:m.visible}));
    const chunks:Blob[]=[];
    let recorder:MediaRecorder|undefined,stream:MediaStream|undefined;
    let frame=0,start=0,last=-1,aborted=false;
    const initial={pos:sun.position.clone(),visible:sun.visible,sky:sky.intensity,dome:dome.visible};
    const finish=(cancel=false,reason='')=>{
      if(!stopTour)return;
      stopTour=undefined;cancelAnimationFrame(frame);aborted=cancel;
      for(const {m,position,visible} of markers){m.position.copy(position);m.visible=visible;}
      film.remove();sun.position.copy(initial.pos);sun.visible=initial.visible;sky.intensity=initial.sky;dome.visible=initial.dome;
      if(recorder?.state==='recording'){if(!cancel)env.status({mode:'saving',message:'Finalizing video…'});recorder.stop();}
      stream?.getTracks().forEach(t=>t.stop());
      renderer.setPixelRatio(Math.min(1.7,devicePixelRatio));resize();
      if(cancel||!record)idle(reason||(cancel?'Presentation stopped.':'Preview complete.'));
    };
    stopTour=()=>finish(true);
    try{
      if(record){
        const mime=mp4?mp4Mime:['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>window.MediaRecorder?.isTypeSupported(m));
        if(!mime||!film.captureStream){finish(true,'Video capture is unavailable in this browser.');return;}
        stream=film.captureStream(30);
        recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:width>=1920?10000000:6000000});
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onerror=()=>finish(true,'Recording failed. Try HD.');
        recorder.onstop=()=>{
          if(aborted)return;
          const blob=new Blob(chunks,{type:mime});
          if(!blob.size){idle('No video recorded. Keep the tab visible while recording.');return;}
          download(blob,title+' - SolarCAD.'+(mime.startsWith('video/mp4')?'mp4':'webm'));
          idle('Video ready · '+(blob.size/1e6).toFixed(1)+' MB');
        };
      }
      host.appendChild(film);
      renderer.setPixelRatio(1);renderer.setSize(w,h,false);dome.visible=fixed&&initial.dome;
      const capacity=model.panels.reduce((n,p)=>n+p.watts,0)/1000;
      const angle=new T.Vector3();
      function tick(now:number){
        if(!stopTour)return;
        if(!start)start=now;
        const t=Math.min(1,(now-start)/(seconds*1000));
        if(!fixed){
          const a=.58+Math.PI*2*t;
          const elev=.58+.37*Math.cos(2*Math.PI*(t-.25));
          const dist=radius*(3.08+.35*Math.cos(t*Math.PI*2));
          view.position.copy(center).addScaledVector(angle.set(Math.sin(a)*Math.cos(elev),-Math.cos(a)*Math.cos(elev),Math.sin(elev)),dist);
          view.lookAt(center);
        }
        let time='';
        if(video){
          const f=video.start+(video.end-video.start)*t;
          const p=video.samples[Math.floor(f)]!,q=video.samples[Math.ceil(f)]!;
          const dir=angle.set(p.x,p.y,p.z).lerp(new T.Vector3(q.x,q.y,q.z),f%1).normalize();
          sun.visible=dir.z>0;
          sun.position.copy(center).addScaledVector(dir,radius*3);
          sky.intensity=dir.z>0?1.15+dir.z*.55:.64;
          for(const {m} of markers){m.position.copy(dir);m.visible=sun.visible;}
          time=clock(f);
        }
        renderer.render(scene,view);
        const g=ctx!;
        g.fillStyle='#0b141f';g.fillRect(0,0,width,film.height);
        g.drawImage(canvas,(width-w)/2,(film.height-h)/2,w,h);
        g.save();g.scale(width/1280,width/1280);
        if(video){
          g.fillStyle='#081723e8';g.fillRect(32,28,306,90);
          g.fillStyle='#ffcf70';g.font='bold 38px monospace';g.fillText(time,49,73);
          g.fillStyle='#deedf6';g.font='18px Segoe UI, sans-serif';
          g.fillText(video.date+'   ·   '+video.zone,50,101,270);
          film.setAttribute('aria-label','Solar simulation · '+time+' · '+video.zone);
        }
        const right=view.matrixWorld.elements;
        const bearing=model.north*Math.PI/180+Math.atan2(right[1],right[0]);
        g.save();g.translate(1204,78);
        g.fillStyle='#0e2239df';g.beginPath();g.arc(0,0,50,0,Math.PI*2);g.fill();
        g.textAlign='center';g.textBaseline='middle';g.font='bold 18px Segoe UI, sans-serif';
        for(let i=0;i<4;i++){
          const a=bearing+i*Math.PI/2;
          g.fillStyle=i?'#fff':'#40efd1';g.fillText('NESW'[i],36*Math.sin(a),-36*Math.cos(a));
        }
        g.restore();
        const fade=g.createLinearGradient(0,565,0,720);
        fade.addColorStop(0,'#07142200');fade.addColorStop(1,'#071422ed');
        g.fillStyle=fade;g.fillRect(0,565,1280,155);
        g.fillStyle='#ffffff';g.font='600 31px Segoe UI, sans-serif';g.fillText(title,40,648,1020);
        g.fillStyle='#b8e6e5';g.font='18px Segoe UI, sans-serif';
        g.fillText(model.panels.length+' modules   /   '+capacity.toFixed(2)+' kWp DC   /   '+(fixed?'Sun simulation':style),40,682);
        g.fillStyle='#50e4c1';g.font='600 23px Segoe UI, sans-serif';g.fillText('SolarCAD',1125,681);
        g.fillRect(0,716,1280*t,4);g.restore();
        if(recorder?.state==='inactive'&&last===-1)recorder.start(1000);
        const pct=Math.floor(t*100);
        if(pct!==last){env.status({mode:record?'record':'preview',message:record?'Recording video':'Previewing tour',progress:pct});last=pct;}
        // Give captureStream a paint with the exact end time before stopping.
        if(t>=1)frame=requestAnimationFrame(()=>finish());else frame=requestAnimationFrame(render);
      }
      function render(now:number){try{tick(now);}catch{finish(true,'Rendering failed. Try the smaller video size.');}}
      frame=requestAnimationFrame(render);
    }catch{finish(true,'Could not start a presentation on this device.');}
  }
  return {camera,still,setWalk,step,tour,busy:()=>!!stopTour,cancel:()=>stopTour?.(),dispose:()=>{removeWalk?.();stopTour?.();}};
}
export type Director=ReturnType<typeof director>;
