import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import type {Drawing} from '../model';
import {sockets,poles} from '../electrical/wiring';
import {siteWiring,socketPosition} from './siteWiring';
import {panelSelection} from './panelSelection';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {expand,mergeSelection} from '../cad/cad';
import {dragSite,type DragProps} from './dragSite';
import {buildScene,sides,rad,type V,type Scene} from '../../../../api/src/drawings/solar';

type Props=DragProps&{boxSelect:boolean;select:(ids:string[])=>void;sun:V;fractions:number[];heat:boolean;perspective:boolean;pose:string;reset:number};
const vec=(p:V)=>new T.Vector3(p.x,p.y,p.z);
const coords=(p:V)=>[p.x,p.y,p.z];
function cellTexture(){
  const c=document.createElement('canvas');c.width=384;c.height=768;
  const g=c.getContext('2d')!;
  g.fillStyle='#d5e1ea';g.fillRect(0,0,384,768);
  g.fillStyle='#0e213a';g.fillRect(5,5,374,758);
  const bg=g.createLinearGradient(0,0,320,768);bg.addColorStop(0,'#386493');bg.addColorStop(.62,'#17385f');bg.addColorStop(1,'#254c79');
  g.fillStyle=bg;
  for(let i=0;i<6;i++)for(let j=0;j<12;j++){
    g.beginPath();g.roundRect(8+61.5*i,8+62.7*j,60,61,4);g.fill();
    g.strokeStyle='#afcee072';g.lineWidth=1.35;g.stroke();
  }
  g.fillStyle='#adc8e06b';
  for(let i=0;i<18;i++)g.fillRect(18+20.5*i,7,1.6,754);
  g.fillRect(7,382,370,4);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}
function build(host:HTMLDivElement,props:()=>Props){
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  const canvas=renderer.domElement;
  host.appendChild(canvas);
  canvas.setAttribute('aria-label','Interactive 3D site');
  renderer.setPixelRatio(Math.min(1.7,devicePixelRatio));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene();
  scene.background=new T.Color('#172330');
  const sun=new T.DirectionalLight('#fff5df',2.1);
  const sky=new T.HemisphereLight(0xe5f1ff,0xa9bed4,1.6);
  sky.position.set(0,0,1);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00018;
  scene.add(sky,sun,sun.target);
  const group=new T.Group();scene.add(group);
  const texture=cellTexture();
  let camera:T.PerspectiveCamera|T.OrthographicCamera,controls:OrbitControls;
  let center=new T.Vector3(),radius=8,model:Scene,parts:T.InstancedMesh<T.BoxGeometry,T.MeshStandardMaterial>;
  let frame=0;
  const draw=()=>{
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera);drag.highlight();});
  };
  function disposeGeometry(){
    group.traverse(o=>{
      if(o instanceof T.Mesh||o instanceof T.Line){
        o.geometry.dispose();
        const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m.dispose());
        if(o instanceof T.InstancedMesh)o.dispose();
      }
    });
    group.clear();
  }
  let cables:ReturnType<typeof siteWiring>,position:(current:Scene)=>void,translate:((next:Drawing)=>void)|undefined;
  function load(m:Scene,d:Drawing,circuit:string){
    model=m;disposeGeometry();
    const box=new T.Box3().setFromPoints([...m.solids,...m.panels].flatMap(p=>p.top.map(vec)));
    for(const v of m.inverters)box.expandByPoint(vec(v.center).add(new T.Vector3(0,0,1.25)));
    center=box.getCenter(new T.Vector3());
    radius=Math.max(1,box.getSize(new T.Vector3()).length()/2);
    const grid=new T.GridHelper(Math.ceil(radius*8),Math.min(160,Math.ceil(radius*8)),0x526f84,0x314355);
    grid.rotation.x=Math.PI/2;grid.position.set(center.x,center.y,-.46);group.add(grid);
    const material=(color:string)=>new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.84});
    for(const s of m.solids){
      const flat=['Walkway','Mounting area'].includes(s.kind);
      const points=s.top.flatMap(coords),index=T.ShapeUtils.triangulateShape(s.top.map(p=>new T.Vector2(p.x,p.y)),[]).flat();
      if(!flat)for(const {points:wall} of sides(s)){
        const i=points.length/3;points.push(...wall.flatMap(coords));index.push(i,i+1,i+2,i,i+2,i+3);
      }
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(index);g.computeVertexNormals();
      const color=s.kind==='Obstacle'?'#cb8052':s.kind==='Parapet'?'#a7917e':s.kind==='Roof face'?'#b6c3d0':flat?'#65b69c':'#899db0';
      const mesh=new T.Mesh(g,material(color));
      mesh.userData={id:s.id,color};mesh.castShadow=!flat;mesh.receiveShadow=true;group.add(mesh);
      group.add(new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({color:'#536a7b'})));
    }
    // Cabinet symbols are visual equipment, separate from the beam-shade geometry.
    for(const cabinet of m.inverters){
      function block(x:number,y:number,z:number,w:number,depth:number,h:number,color:string){
        const mesh=new T.Mesh(new T.BoxGeometry(w,depth,h),material(color));
        mesh.position.copy(vec(cabinet.center)).add(new T.Vector3(x,y,z));
        mesh.userData={id:cabinet.id,color};mesh.receiveShadow=true;group.add(mesh);
      }
      for(const x of [-.28,.28])block(x,0,.32,.06,.14,.72,'#516473');
      block(0,0,.79,.86,.38,.82,'#31465a');
      block(0,-.04,.83,.8,.37,.72,'#d9e5ef');
      block(0,-.234,.93,.38,.025,.16,'#162e43');
      block(0,-.25,.93,.23,.01,.037,cabinet.connected?'#27dfbd':'#82a7ce');
      for(let i=0;i<4;i++){
        block(0,-.236,.57+i*.045,.53,.016,.014,'#587489');
      }
      const count=sockets(d,cabinet.id).length;
      for(let i=0;i<count;i++)for(const pole of poles){
        const {x,y}=socketPosition(count,i,pole);
        block(x,y,.37,Math.min(.05,.26/count),.065,.11,pole==='positive'?'#cf5245':'#1b293d');
      }
    }
    const panelMat=material('#ffffff');panelMat.map=texture;
    parts=new T.InstancedMesh(new T.BoxGeometry(1,1,1),panelMat,m.panels.length);
    parts.castShadow=true;parts.receiveShadow=true;
    const supports=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material('#91a3b4'),m.panels.length*10);
    const starts=new Uint32Array(m.panels.length+1);
    position=(current)=>{
      let count=0;
      function rail(a:T.Vector3,b:T.Vector3,width:number){
        const delta=b.clone().sub(a);
        if(delta.length()<1e-5)return;
        const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),delta.clone().normalize());
        supports.setMatrixAt(count++,new T.Matrix4().compose(a.clone().lerp(b,.5),rotation,new T.Vector3(width,width,delta.length())));
      }
      current.panels.forEach((p,i)=>{
        starts[i]=count;
        const [a,b,,c]=p.top.map(vec);
        const n=vec(p.normal),x=b.sub(a),y=a.clone().sub(c);
        const basis=x.length()>y.length()?new T.Matrix4().makeBasis(y.negate(),x,n.clone().multiplyScalar(.045)):
          new T.Matrix4().makeBasis(x,y,n.clone().multiplyScalar(.045));
        parts.setMatrixAt(i,basis.setPosition(vec(p.center).addScaledVector(n,-.0225)));
        for(const [i,j] of [[0,1],[3,2]]){
          const k=i===0?3:0,l=j===1?2:1;
          const edge=(s:number)=>vec(p.top[i]).lerp(vec(p.top[k]),.21).lerp(vec(p.top[j]).lerp(vec(p.top[l]),.21),s).addScaledVector(n,-.065);
          rail(edge(.02),edge(.98),.044);
          // Schematic end clamps share the rail transforms during a drag.
          for(const side of [.014,.986]){
            const start=edge(side);
            rail(start,start.clone().addScaledVector(n,.079),.046);
          }
          for(const s of [.1,.9]){
            const q=edge(s),foot=vec(p.feet[i]).lerp(vec(p.feet[k]),.21).lerp(vec(p.feet[j]).lerp(vec(p.feet[l]),.21),s);
            rail(q,foot,.042);
          }
        }
      });
      starts[current.panels.length]=count;
      supports.count=count;
      for(const mesh of [parts,supports]){mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;}
    };
    position(m);
    // On a flat deck only translations change. Reuse the original instance transforms on each
    // frame to avoid rebuilding thousands of rails and accumulating rounding errors during drag.
    translate=undefined;
    if(!m.solids.some(s=>s.kind==='Roof face')){
      const panelBase=parts.instanceMatrix.array.slice(),railBase=supports.instanceMatrix.array.slice();
      translate=next=>{
        next.panels.forEach((p,i)=>{
          const dx=(p.x-d.panels[i].x)/100,dy=(d.panels[i].y-p.y)/100;
          const j=i*16+12;
          parts.instanceMatrix.array[j]=panelBase[j]+dx;
          parts.instanceMatrix.array[j+1]=panelBase[j+1]+dy;
          for(let k=starts[i];k<starts[i+1];k++){
            const index=k*16+12;
            supports.instanceMatrix.array[index]=railBase[index]+dx;
            supports.instanceMatrix.array[index+1]=railBase[index+1]+dy;
          }
        });
        for(const mesh of [parts,supports]){mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;}
      };
    }
    cables=siteWiring(d,m,circuit);
    group.add(parts,supports,cables.object);
    const north=m.north*rad;
    const arrow=new T.ArrowHelper(new T.Vector3(Math.sin(north),Math.cos(north),0),new T.Vector3(box.min.x-radius*.12,center.y,0),radius*.32,0x45dcc9,radius*.09,radius*.05);
    group.add(arrow);
    const sc=sun.shadow.camera;
    sc.left=sc.bottom=-radius*1.18;sc.right=sc.top=radius*1.18;sc.near=.02;sc.far=radius*6;
    sc.updateProjectionMatrix();sun.shadow.normalBias=Math.min(.009,radius*.0007);
    sun.target.position.copy(center);
  }
  function resize(){
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight),aspect=w/h;
    renderer.setSize(w,h,false);
    if(!camera)return;
    if(camera instanceof T.OrthographicCamera){
      const r=radius*1.04/Math.min(1,aspect);
      camera.left=-r*aspect;camera.right=r*aspect;camera.top=r;camera.bottom=-r;
    }else camera.aspect=aspect;
    camera.updateProjectionMatrix();draw();
  }
  function view(perspective:boolean,pose:string){
    controls?.dispose();
    camera=perspective?new T.PerspectiveCamera(38,1,.01,radius*100):new T.OrthographicCamera(-1,1,1,-1,.01,radius*100);
    camera.up.set(0,0,1);
    const direction=pose==='Top'?[0,-.0001,1]:pose==='South'?[0,-1,.045]:pose==='East'?[1,0,.045]:[.68,-1,1.12];
    const distance=3.22*radius/Math.min(1,host.clientWidth/Math.max(1,host.clientHeight));
    camera.position.copy(center).addScaledVector(new T.Vector3(...direction).normalize(),distance);
    controls=new OrbitControls(camera,canvas);
    controls.mouseButtons.MIDDLE=T.MOUSE.PAN;
    controls.screenSpacePanning=true;
    controls.zoomToCursor=true;
    controls.target.copy(center);controls.minDistance=.08*radius;controls.maxDistance=40*radius;
    controls.maxPolarAngle=Math.PI/2-.012;controls.minZoom=.12;controls.maxZoom=65;
    controls.addEventListener('change',draw);controls.update();resize();
  }
  const obs=new ResizeObserver(resize);obs.observe(host);
  let start={x:0,y:0};
  canvas.tabIndex=-1;
  canvas.addEventListener('pointerdown',e=>{start={x:e.clientX,y:e.clientY};},true);
  const drag=dragSite(canvas,host,props,()=>camera,()=>cables.runs,hit,(next,movingPanels)=>{
    const p=props();
    const wires=p.wiring&&!!next.strings.length;
    const geometry=movingPanels&&next!==p.drawing&&(!translate||wires)?buildScene(next):model;
    if(movingPanels){
      if(translate)translate(next);
      else position(geometry);
    }
    if(wires)cables.update(next,geometry);
    // The pointer controller already runs on the animation frame.
    cancelAnimationFrame(frame);frame=0;
    renderer.render(scene,camera);
  },()=>{start={x:Infinity,y:Infinity};});
  const destroyBox=panelSelection(canvas,host,()=>props().boxSelect,()=>camera,()=>model,(ids,add)=>{
    start={x:Infinity,y:Infinity};
    const {select,selected}=props();
    const next=new Set(add?selected:[]);
    for(const id of ids)next.add(id);
    select([...next]);
  });
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{canvas.style.cursor='';};
  canvas.onpointerdown=e=>{
    if(e.button===1){e.preventDefault();canvas.style.cursor='grabbing';}
  };
  function hit(e:MouseEvent){
    const b=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),camera);
    const hit=ray.intersectObjects(group.children.filter(x=>x===parts||x instanceof T.Mesh&&x.userData.id),false)[0];
    const id=hit?.instanceId!==undefined?model.panels[hit.instanceId]?.id:hit?.object.userData.id;
    return {id,point:hit?.point};
  }
  canvas.onclick=e=>{
    if(Math.hypot(start.x-e.clientX,start.y-e.clientY)>5||props().editCables)return;
    const {id}=hit(e);
    const {select,selected,drawing}=props(),multi=e.shiftKey||e.ctrlKey||e.metaKey;
    if(!id||id==='deck'){if(!multi)select([]);return;}
    select(mergeSelection(selected,expand(drawing,[id]),false,multi));
  };
  return {load,view,paint(p:Props){
    drag.hide();
    cables.object.visible=p.wiring;
    const ids=new Set(p.selected);
    const dir=vec(p.sun);
    sun.position.copy(center).addScaledVector(dir,radius*3);sun.visible=dir.z>0;
    sky.intensity=dir.z>0?1.62:.64;
    for(const o of group.children)if(o instanceof T.Mesh&&o.userData.id)o.material.color.set(ids.has(o.userData.id)?'#ffd063':o.userData.color);
    if(parts.material.map!==(p.heat?null:texture)){parts.material.map=p.heat?null:texture;parts.material.needsUpdate=true;}
    model.panels.forEach((panel,i)=>{
      const color=ids.has(panel.id)?new T.Color(0xffbb39).multiplyScalar(p.heat?1:9):
        p.heat?new T.Color(0x28c5b4).lerp(new T.Color(0xe26442),p.fractions[i]):new T.Color(0xffffff);
      parts.setColorAt(i,color);
    });
    if(parts.instanceColor)parts.instanceColor.needsUpdate=true;
    draw();
  },dispose(){
    cancelAnimationFrame(frame);drag.dispose();destroyBox();obs.disconnect();controls?.dispose();disposeGeometry();texture.dispose();sun.shadow.dispose();
    renderer.dispose();canvas.remove();
  }};
}
export default function ThreeSite(props:Props){
  const ref=useRef<HTMLDivElement>(null);
  const engine=useRef<ReturnType<typeof build>>(),current=useRef(props);current.current=props;
  const [failed,fail]=useState(false);
  useEffect(()=>{
    try{engine.current=build(ref.current!,()=>current.current);}catch{fail(true);}
    return ()=>engine.current?.dispose();
  },[]);
  useEffect(()=>{engine.current?.load(props.model,props.drawing,props.circuit);},[props.model,props.drawing,props.circuit]);
  useEffect(()=>{engine.current?.view(props.perspective,props.pose);},[props.perspective,props.pose,props.reset]);
  useEffect(()=>engine.current?.paint(props),[props]);
  return <div ref={ref} className={'sun-stage'+(props.boxSelect||props.editCables?' selecting':'')}>{failed&&<p role="alert">WebGL 2 unavailable. Enable hardware acceleration to view 3D. Analysis remains available.</p>}</div>;
}
