import {SiteTextEditor,grabText,TextList,withPreview} from '../SiteTextEditor';
import {onSurface,planeHeight} from '../../../../api/src/drawings/solar';
import {director} from './director';
import type {StudioState} from './Studio';
import {cutSurface,modelsFor,profilePieces} from './sceneDetail';
import {cabinets} from '../../../../api/src/drawings/plan-geometry';
import {deckPoint} from './deckPoint';
import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import type {Drawing} from '../model';
import {SiteDimensions,type DimensionDisplay} from './SiteDimensions';
import type {FramePreview} from '../layout/frameDrag';
import {sockets,poles} from '../electrical/wiring';
import {siteWiring,socketPosition,socketPitch} from './siteWiring';
import type {HeightPreview} from './FrameHeight';
import {mountBays,mountGeometry,memberColor,maxMembers,type MountView} from './mountGeometry';
import {panelSelection} from './panelSelection';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {expand,mergeSelection} from '../cad/cad';
import {caseFront} from '../installation/cases';
import {dragEquipment} from '../installation/drag';
import {dragSite,type DragProps} from './dragSite';
import {wallEdges,buildScene,sides,rad,type V,type Scene} from '../../../../api/src/drawings/solar';

type Props=DragProps&{attachError?:string;attachPick?:(id?:string)=>void;postLabels?:React.ReactNode;transparent:boolean;focusObject:()=>void;restoreView?:import('../model').SiteCamera;assembly?:boolean;measure?:import('../electrical/cabinets').MountMeasure;startWall?:(hit:import('../electrical/cabinets').WallPick)=>void;mountPick?:import('../electrical/cabinets').Cabinets['mountPick'];wallDraft?:import('./VillaWall').WallDraft;roofDraft?:import('./RoofWalls').RoofDraft;editGap:(edge:number,face:number)=>void;slidePreview?:(d?:import('../installation/geometry').Draft)=>void;cameraTools:React.MutableRefObject<import("../installation/Explorer").CameraTools|undefined>;mountPreview?:import("../electrical/cabinets").MountPreview;placeDB?:(x:number,y:number)=>void;turning:boolean;placingText:boolean;finishText:()=>void;hiddenPanels:Set<string>;shadows:boolean;passage:string;studio:StudioState;quick:React.ReactNode;context:(x:number,y:number)=>void;path?:V[];heightPreview:HeightPreview;mountView:MountView;focus:number;sun:V;fractions:number[];heat:boolean;perspective:boolean;pose:string;reset:number};
import {roofViews} from './roofViews';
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
function build(host:HTMLDivElement,props:()=>Props,overlay:React.RefObject<DimensionDisplay>){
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
  // A scaled sky dome shares the light direction, but is excluded from
  // camera fitting, picking, shadows and irradiance.
  const dome=new T.Group();
  const arc=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0xffcc65,dashSize:.032,gapSize:.014,
    transparent:true,opacity:.84,depthWrite:false,depthTest:false}));
  const orb=new T.Mesh(new T.SphereGeometry(.033,24,16),new T.MeshBasicMaterial({color:0xffdf76,depthTest:false,depthWrite:false}));
  const halo=new T.Mesh(new T.SphereGeometry(.062,24,16),new T.MeshBasicMaterial({color:0xffb222,transparent:true,opacity:.28,depthTest:false,depthWrite:false}));
  let sampled:V[]|undefined;
  dome.add(arc,orb,halo);scene.add(dome);dome.visible=false;
  const group=new T.Group();scene.add(group);
  const texture=cellTexture();
  let camera:T.PerspectiveCamera|T.OrthographicCamera,controls:OrbitControls;
  let center=new T.Vector3(),radius=8,model:Scene,parts:T.InstancedMesh<T.BoxGeometry,T.MeshStandardMaterial|T.MeshBasicMaterial>;
  let surface:T.MeshStandardMaterial;
  const flatMap=new T.MeshBasicMaterial({side:T.DoubleSide});
  let supports:typeof parts,owners:Uint32Array,viewRadius=radius;
  let highlightSupports:(ids:Set<string>)=>void;
  let outlineMap:(ids:Set<string>|undefined)=>void;
  let frame=0;
  let sliding:Drawing|undefined;
  function dimensions(d:Drawing,preview?:FramePreview){
    overlay.current?.show({d,sliding,camera,bounds:canvas.getBoundingClientRect(),preview});
  }
  // Project the selection bounds after camera updates. Keep controls out of WebGL exports.
  const selectedBox=new T.Box3();
  const scratch=new T.Vector3();
  function placeTools(){
    let previous:{x:number;y:number}|undefined;
    host.querySelectorAll<HTMLElement>('.post-dimension').forEach(label=>{
      const {x,y,z}=label.dataset;
      const p=scratch.set(Number(x),Number(y),Number(z)).project(camera);
      label.hidden=Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>1;
      if(label.hidden)return;
      const left=Math.max(62,Math.min(host.clientWidth-62,(1+p.x)*host.clientWidth/2));
      let top=Math.max(18,Math.min(host.clientHeight-20,(1-p.y)*host.clientHeight/2));
      if(previous&&Math.abs(previous.x-left)<126&&Math.abs(previous.y-top)<32)
        top=previous.y+(previous.y>host.clientHeight-56?-34:34);
      label.style.left=left+'px';label.style.top=top+'px';
      previous={x:left,y:top};
    });
    const slide=host.querySelector<HTMLElement>('.slide-handle');
    if(slide){
      const mesh=group.children.find(o=>o instanceof T.Mesh&&o.userData.id===slide.dataset.id);
      if(mesh){
        const pt=scratch.copy(mesh.position).project(camera);
        slide.hidden=Math.abs(pt.x)>1||Math.abs(pt.y)>1||Math.abs(pt.z)>1;
        slide.style.left=(1+pt.x)*host.clientWidth/2+'px';
        slide.style.top=(1-pt.y)*host.clientHeight/2+'px';
      }else slide.hidden=true;
    }
    const bar=host.querySelector<HTMLElement>('.cad-quick');
    if(!bar)return;
    if(selectedBox.isEmpty()){bar.hidden=true;return;}
    const {min,max}=selectedBox;
    const w=host.clientWidth,h=host.clientHeight;
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
      const point=scratch.set(x,y,z).project(camera);
      if(point.z>1||point.z< -1)continue;
      const px=(1+point.x)*w/2,py=(1-point.y)*h/2;
      left=Math.min(left,px);top=Math.min(top,py);right=Math.max(right,px);bottom=Math.max(bottom,py);
    }
    bar.hidden=left>w||top>h||right<0||bottom<0;
    if(bar.hidden)return;
    const bw=bar.offsetWidth,bh=bar.offsetHeight;
    bar.style.left=Math.max(6,Math.min(w-bw-6,(left+right-bw)/2))+'px';
    bar.style.top=Math.max(55,Math.min(h-bh-42,bottom+bh+65<h?bottom+18:top-bh-18))+'px';
  }
  const lens=director({host,renderer,scene,sun,sky,dome,markers:[orb,halo],draw:()=>draw(),resize,
    current:()=>({camera,model,center,radius,title:props().drawing.name}),
    status:s=>props().studio.report(s),exit:()=>props().studio.enter(false)});
  props().studio.engine.current=lens;
  const draw=()=>{
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(lens.busy())return;renderer.render(scene,lens.camera());placeTools();drag.highlight();dimensions(props().drawing);});
  };
  function disposeGeometry(){
    group.traverse(o=>{
      if(o instanceof T.Sprite&&(o.userData.siteText||o.userData.boardTag)){o.material.map?.dispose();o.material.dispose();}
      if(o instanceof T.Mesh||o instanceof T.Line){
        o.geometry.dispose();
        const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m.dispose());
        if(o instanceof T.InstancedMesh)o.dispose();
      }
    });
    if(surface&&parts.material!==surface)surface.dispose();
    group.clear();
  }
  let cables:ReturnType<typeof siteWiring>,position:(current:Scene,next?:Drawing)=>void,translate:((next:Drawing)=>void)|undefined;
  function load(m:Scene,d:Drawing,circuit:string){
    lens.cancel();drag.hide();
    sliding=undefined;wallOrigins.clear();model=m;disposeGeometry();lastClip='';section=undefined;
    const box=new T.Box3().setFromPoints([...m.solids,...m.panels].flatMap(p=>p.top.map(vec)));
    for(const v of m.inverters)box.expandByPoint(vec(v.center).add(new T.Vector3(0,0,1.25)));
    for(const b of cabinets(d)){
      box.expandByPoint(deckPoint(b,m.solids));
      box.expandByPoint(deckPoint({x:b.x+b.w,y:b.y+b.h},m.solids).add(new T.Vector3(0,0,1.25)));
    }
    const grade=m.solids[0].base;
    if(d.roof.buildingHeightM!=null||d.roof.regions?.some(f=>f.detached)||d.inverters.length)box.min.z=grade;
    center=box.getCenter(new T.Vector3());
    radius=Math.max(1,box.getSize(new T.Vector3()).length()/2);
    const grid=new T.GridHelper(Math.ceil(radius*8),Math.min(160,Math.ceil(radius*8)),0x526f84,0x314355);
    grid.rotation.x=Math.PI/2;grid.position.set(center.x,center.y,grade-.01);group.add(grid);
    if(d.roof.buildingHeightM!=null){
      const floor=new T.Mesh(new T.PlaneGeometry(radius*8,radius*8),new T.ShadowMaterial({opacity:.35}));
      floor.position.set(center.x,center.y,grade-.005);floor.receiveShadow=true;group.add(floor);
    }
    const material=(color:string)=>new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.84});
    for(const s of m.solids){
      if(props().hiddenPanels.has(s.id))continue;
      const flat=['Walkway','Mounting area'].includes(s.kind);
      const points=s.top.flatMap(coords),index=T.ShapeUtils.triangulateShape(s.top.map(p=>new T.Vector2(p.x,p.y)),[]).flat();
      const wallStart=index.length/3;
      if(!flat)for(const {points:wall} of sides(s)){
        const i=points.length/3;points.push(...wall.flatMap(coords));index.push(i,i+1,i+2,i,i+2,i+3);
      }
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(index);g.computeVertexNormals();
      const color=s.kind==='Obstacle'?'#cb8052':s.kind==='Parapet'?'#a7917e':s.kind==='Roof face'?'#b6c3d0':flat?'#65b69c':'#899db0';
      const mesh=new T.Mesh(g,material(color));
      if(props().transparent&&['Deck','Parapet','Roof face'].includes(s.kind)){
        mesh.material.transparent=true;mesh.material.opacity=.22;mesh.material.depthWrite=false;
      }
      mesh.userData={id:s.id,color,wallStart};mesh.castShadow=!flat;mesh.receiveShadow=true;group.add(mesh);
      const outline=new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({color:'#536a7b'}));
      outline.userData.wallOutline=s.id;group.add(outline);
    }
    const tags=cabinets(d).filter(b=>!props().hiddenPanels.has(b.id)).map(b=>({x:b.x+b.w/2,y:b.y+b.h/2,text:b.name,size:14,boardTag:b.id,top:b.anchor?.top}));
    for(const inv of m.inverters)if(!props().hiddenPanels.has(inv.id)&&d.inverters.find(v=>v.id===inv.id)?.name)
      tags.push({x:inv.center.x*100,y:-inv.center.y*100,text:inv.name,size:14,boardTag:inv.id,top:inv.center.z+1.2});
    const isolated=[...props().hiddenPanels].some(id=>id.startsWith('isolate:'));
    for(const label of [...d.siteTexts?.filter(t=>!isolated&&!t.hidden)??[],...tags]){
      const point=deckPoint(label,m.solids);
      for(const solid of m.solids)if(onSurface(point,solid.top))point.z=Math.max(point.z,planeHeight(solid,point));
      for(const panel of m.panels)if(Math.abs(panel.normal.z)>1e-6&&onSurface(point,panel.top))
        point.z=Math.max(point.z,planeHeight(panel,point));
      const c=document.createElement('canvas'),ctx=c.getContext('2d')!;
      ctx.font='bold 36px Segoe UI, sans-serif';
      c.width=Math.min(2048,Math.ceil(ctx.measureText(label.text).width)+44);c.height=68;
      ctx.fillStyle='#0b2135ed';ctx.beginPath();ctx.roundRect(0,0,c.width,c.height,14);ctx.fill();
      ctx.fillStyle='#ffffff';ctx.font='bold 36px Segoe UI, sans-serif';ctx.textBaseline='middle';
      ctx.fillText(label.text,22,33,c.width-44);
      const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
      const tag=new T.Sprite(new T.SpriteMaterial({map,depthTest:false,depthWrite:false}));
      if('boardTag' in label){tag.userData.boardTag=label.boardTag;point.z=label.top==null?point.z+1.4:label.top+.12;}
      else {
        tag.userData.siteText=label;
        if(label.heightCm!=null)point.z=grade+label.heightCm/100-.06;
      }
      tag.renderOrder=10000;tag.frustumCulled=false;
      tag.position.copy(point);tag.position.z+=.06;
      tag.onBeforeRender=(r,_scene,cam)=>{
        const depth=cam instanceof T.PerspectiveCamera?-tag.position.clone().applyMatrix4(cam.matrixWorldInverse).z:1;
        const h=(label.size??16)/16*Math.max(.001,depth)*2*Math.min(34,r.domElement.height*.045)/(cam.projectionMatrix.elements[5]*r.domElement.height);
        tag.scale.set(h*c.width/c.height,h,1);tag.updateMatrixWorld();
      };
      group.add(tag);
    }
    // Cabinet symbols are visual equipment, separate from the beam-shade geometry.
    const custom=modelsFor(d,group);
    const up=new T.Vector3(0,0,1);
    for(const cabinet of m.inverters){
      if(props().hiddenPanels.has(cabinet.id))continue;
      function block(x:number,y:number,z:number,w:number,depth:number,h:number,color:string){
        const mesh=new T.Mesh(new T.BoxGeometry(w,depth,h),material(color));
        mesh.rotation.z=cabinet.angle;
        mesh.position.copy(vec(cabinet.center)).add(new T.Vector3(x,y,z).applyAxisAngle(up,cabinet.angle));
        mesh.userData={id:cabinet.id,color};mesh.receiveShadow=true;group.add(mesh);
      }
      const cw=cabinet.size.width/100,ch=cabinet.size.height/100,cd=cabinet.size.depth/100;
      if(cabinet.mount){
        for(const z of [.38+ch*.2,.38+ch*.8])block(0,cd/2+.013,z,cw*.86,.09,.075,'#53687d');
      }else{
        for(const x of [-cw*.32,cw*.32]){
          const foot=deckPoint({x:(cabinet.center.x+x)*100,y:-cabinet.center.y*100},m.solids);
          const bottom=Math.min(foot.z-cabinet.center.z,0);
          block(x,0,bottom+.022,.16,.23,.044,'#657a8c');
          block(x,0,(bottom+.49)/2,.065,.14,.49-bottom,'#516473');
        }
      }
      if(!custom(cabinet.id,vec(cabinet.center),.38,cabinet.angle)){
        block(0,cd*.037,.38+ch/2,cw,cd*.926,ch,'#42596a');
        caseFront('Inverter',(x,z,w,h,r,c)=>block(x*cw,-cd*.426-r/2,.38+z*ch,w*cw,r,h*ch,c));
      }
      if(d.cableFit?.inverter===cabinet.id){
        const lug=Math.min(.045,cw*.14,cd*.2);
        block(cw*.4,-cd/2,.3525,lug,lug,.075,'#00b45b');
        block(cw*.4,-cd/2,.35,lug*1.02,lug*1.02,.018,'#ffea14');
      }
      const count=sockets(d,cabinet.id).length;
      for(let i=0;i<count;i++)for(const pole of poles){
        const {x,y}=socketPosition(count,i,pole,cabinet.size);
        const radius=Math.min(.018,socketPitch(count,cabinet.size)*.19,cd*.13);
        // Keep the cable termination and socket in the same local frame.
        for(const collar of [false,true]){
          const color=collar?(pole==='positive'?'#e45141':'#101827'):'#273443';
          const r=collar?radius*1.18:radius;
          const mesh=new T.Mesh(new T.CylinderGeometry(r,r,collar?.022:.065,12),material(color));
          mesh.rotation.x=Math.PI/2;
          mesh.position.copy(vec(cabinet.center)).add(new T.Vector3(x,y,collar?.361:.3475).applyAxisAngle(up,cabinet.angle));
          mesh.userData={id:cabinet.id,color};group.add(mesh);
        }
      }
    }
    for(const b of cabinets(d)){
      const origin=deckPoint({x:b.x+b.w/2,y:b.y+b.h/2},m.solids);
      if(props().hiddenPanels.has(b.id))continue;
      const anchor=b.anchor;
      if(anchor)origin.set(anchor.x/100,-anchor.y/100,anchor.bottom);
      const part=(x:number,y:number,z:number,w:number,depth:number,h:number,color:string)=>{
        const mesh=new T.Mesh(new T.BoxGeometry(w,depth,h),material(color));
        mesh.userData={id:b.id,color};
        mesh.rotation.z=anchor?.angle??0;
        mesh.position.copy(origin).add(new T.Vector3(x,y,z).applyAxisAngle(up,mesh.rotation.z));mesh.receiveShadow=true;group.add(mesh);
      };
      const w=anchor?b.w/100:b.ac?.95:.78,h=anchor?anchor.top-anchor.bottom:.92,t=anchor?b.h/100:.42;
      const offset=anchor?0:.30;
      if(!anchor)part(0,0,.18,w-.14,.30,.36,'#42596a');
      if(!anchor&&custom(b.id,origin,.36))continue;
      part(0,0,offset+h/2,w,t,h,'#53687d');
      const role=d.engineering?.boards?.find(v=>v.id===b.id)?.role??(b.ac?'AC board':'DC combiner');
      caseFront(role,(x,z,width,height,r,color)=>{
        part(w*x,-t/2-r/2,offset+z*h,width*w,r,height*h,color);
      },b.ways);
    }
    const panelMat=material('#ffffff');panelMat.map=texture;surface=panelMat;
    parts=new T.InstancedMesh(new T.BoxGeometry(1,1,1),panelMat,m.panels.length);
    parts.castShadow=true;parts.receiveShadow=true;
    const steel=material('#ffffff');
    steel.roughness=.54;steel.metalness=.22;
    const capacity=m.panels.length*maxMembers*3+(d.structures??[]).reduce((n,s)=>n+9*(s.postLayout?.posts.length??0),0);
    supports=new T.InstancedMesh(new T.BoxGeometry(1,1,1),steel,capacity);
    supports.receiveShadow=true;supports.castShadow=true;
    const starts=new Uint32Array(m.panels.length+1);
    owners=new Uint32Array(capacity);
    const kinds=new Map(d.structures?.map(s=>[s.id,s.kind]));
    const surfaces=new Map(m.solids.map(s=>[s.id,s]));
    const delta=new T.Vector3(),unit=new T.Vector3(0,0,1),middle=new T.Vector3(),scale=new T.Vector3();
    const rotation=new T.Quaternion(),transform=new T.Matrix4();
    const colors=Object.fromEntries(Object.entries(memberColor).map(([k,c])=>[k,new T.Color(c)]));
    const flange=new T.Vector3(),piece=new T.Vector3();
    const metals:T.Color[]=[];
    const gold=new T.Color('#ffbb46');
    // Outline picked cells without changing the energy value encoded by their fill.
    const outlines=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffffff}));
    group.add(outlines);
    let lastOutline:Set<string>|undefined;
    outlineMap=ids=>{
      outlines.visible=!!ids?.size;
      if(!ids||!ids.size||lastOutline?.size===ids.size&&[...ids].every(id=>lastOutline!.has(id)))return;
      lastOutline=ids;
      const vertices:T.Vector3[]=[];
      for(const panel of m.panels)if(ids.has(panel.id)){
        const points=panel.top.map(v=>vec(v).addScaledVector(vec(panel.normal),.006));
        points.forEach((v,i)=>vertices.push(v,points[(i+1)%points.length]));
      }
      outlines.geometry.dispose();
      outlines.geometry=new T.BufferGeometry().setFromPoints(vertices);
    };
    let highlighted=new Set<string>();
    highlightSupports=ids=>{
      if(ids.size===highlighted.size&&[...ids].every(id=>highlighted.has(id)))return;
      highlighted=ids;
      for(let i=0;i<supports.count;i++){
        supports.setColorAt(i,ids.has(m.panels[owners[i]].id)?gold:metals[i]);
      }
      if(supports.instanceColor)supports.instanceColor.needsUpdate=true;
    };
    position=(current,next)=>{
      const frames=next?new Map(next.structures?.map(s=>[s.id,s.kind])):kinds;
      const bays=mountBays(current,frames);
      let count=0;
      current.panels.forEach((p,i)=>{
        starts[i]=count;
        if(props().hiddenPanels.has(p.id)&&!props().hiddenPanels.has("isolate:Structures")){parts.setMatrixAt(i,new T.Matrix4().makeScale(0,0,0));return}
        const [a,b,,c]=p.top.map(vec);
        const n=vec(p.normal),x=b.sub(a),y=a.clone().sub(c);
        const basis=x.length()>y.length()?new T.Matrix4().makeBasis(y.negate(),x,n.clone().multiplyScalar(.045)):
          new T.Matrix4().makeBasis(x,y,n.clone().multiplyScalar(.045));
        parts.setMatrixAt(i,basis.setPosition(vec(p.center).addScaledVector(n,-.0225)));
        if(props().hiddenPanels.has('isolate:Panels'))return;
        for(const member of mountGeometry(p,frames.get(p.mount??''),surfaces.get(p.surface??''),bays.get(p.id))){
          const {a,b,width,kind}=member;
          delta.set(b.x-a.x,b.y-a.y,b.z-a.z);
          const length=delta.length();
          if(length<1e-5)continue;
          rotation.setFromUnitVectors(unit,delta.normalize());
          middle.set((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
          flange.set(0,1,0).applyQuaternion(rotation);
          const depth=member.depth??width,wall=member.wall;
          const sections=wall?[
            [width,wall,(depth-wall)/2,0],[width,wall,-(depth-wall)/2,0],
            [wall,depth-2*wall,0,(width-wall)/2],[wall,depth-2*wall,0,-(width-wall)/2]
          ]:profilePieces(kind);
          for(const [wide,thick,offset,side] of sections){
            scale.set(wall?wide:width*wide,wall?thick:depth*thick,length);
            piece.copy(middle).addScaledVector(flange,wall?offset:depth*offset);
            if(side)piece.x+=side;
            owners[count]=i;
            metals[count]=colors[kind];
            supports.setColorAt(count,highlighted.has(p.id)?gold:metals[count]);
            supports.setMatrixAt(count++,transform.compose(piece,rotation,scale));
          }
        }
      });
      if(supports.instanceColor)supports.instanceColor.needsUpdate=true;
      starts[current.panels.length]=count;
      supports.count=count;
      for(const mesh of [parts,supports]){mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;}
    };
    position(m);
    // On a flat deck only translations change. Reuse the original instance transforms on each
    // frame to avoid rebuilding thousands of rails and accumulating rounding errors during drag.
    translate=undefined;
    if(!m.solids.some(s=>s.kind==='Roof face')){
      let base=d,panelBase=parts.instanceMatrix.array.slice(),railBase=supports.instanceMatrix.array.slice();
      const shared=m.panels.some(p=>p.table)||[...kinds.values()].some(k=>k==='Ground mount'||k==='Carport');
      translate=next=>{
        // Rebuild shared bays once when a gesture splits a frame, and on cancellation.
        if(shared&&base.structures?.length!==next.structures?.length){
          position(next===d?m:buildScene(next),next);
          base=next;
          panelBase=parts.instanceMatrix.array.slice();
          railBase=supports.instanceMatrix.array.slice();
          return;
        }
        next.panels.forEach((p,i)=>{
          const dx=(p.x-base.panels[i].x)/100,dy=(base.panels[i].y-p.y)/100;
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
    if(lens.busy())return;
    drag.hide();
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight),aspect=w/h;
    renderer.setSize(w,h,false);
    if(!camera)return;
    if(camera instanceof T.OrthographicCamera){
      const r=viewRadius*1.04/Math.min(1,aspect);
      camera.left=-r*aspect;camera.right=r*aspect;camera.top=r;camera.bottom=-r;
    }else camera.aspect=aspect;
    camera.updateProjectionMatrix();draw();
  }
  let focusSide:{id:string;edge:number}|undefined;
  function view(perspective:boolean,pose:string,focus=false){
    controls?.dispose();
    viewRadius=radius;
    const target=center.clone();
    let facing:V|undefined,frontOffset=0;
    if(focus){
      const ids=new Set(props().selected);
      const pts=model.panels.filter(p=>ids.has(p.id)).flatMap(p=>[...p.top,...p.feet].map(vec));
      for(const solid of model.solids)if(ids.has(solid.id)){
        const edges=wallEdges(solid);
        const side=focusSide?.id===solid.id?edges[focusSide.edge]:
          solid.kind==='Parapet'?edges.sort((a,b)=>b.length-a.length)[0]:undefined;
        if(side&&ids.size===1)facing=side.normal;
        for(const p of side?[side.a,side.b]:solid.top)pts.push(vec(p),vec(p).setZ(solid.base));
      }
      for(const i of model.inverters)if(ids.has(i.id)&&!i.mount)pts.push(vec(i.center),vec(i.center).add(new T.Vector3(0,0,1.4)));
      for(const b of cabinets(props().drawing))if(ids.has(b.id)&&!b.anchor)
        pts.push(deckPoint(b,model.solids),deckPoint({x:b.x+b.w,y:b.y+b.h},model.solids).add(new T.Vector3(0,0,1)));
      for(const i of model.inverters)if(ids.has(i.id)&&i.mount){
        if(ids.size===1){facing=i.mount.normal;frontOffset=.19;}
        pts.push(vec(i.center).add(new T.Vector3(0,0,.38)),vec(i.center).add(new T.Vector3(0,0,1.2)));
      }
      for(const b of cabinets(props().drawing))if(ids.has(b.id)&&b.anchor){
        const a=b.anchor;
        if(ids.size===1){facing=a.normal;frontOffset=b.h/200;}
        pts.push(new T.Vector3(a.x/100,-a.y/100,a.bottom),new T.Vector3(a.x/100,-a.y/100,a.top));
      }
      if(pts.length){
        const bounds=new T.Box3().setFromPoints(pts);
        bounds.getCenter(target);
        viewRadius=Math.max(facing?1.4:.25,bounds.getSize(new T.Vector3()).length()/2);
      }
    }
    camera=perspective?new T.PerspectiveCamera(38,1,.01,radius*100):new T.OrthographicCamera(-1,1,1,-1,.01,radius*100);
    camera.up.set(0,0,1);
    const elevation=pose.endsWith(' elevation');
    const bearing=(model.north+90*['North','East','South','West'].indexOf(pose.split(' ')[0]))*rad;
    const direction=elevation?[Math.sin(bearing),Math.cos(bearing),0]:pose==='Top'?[0,-.0001,1]:pose==='South'?[0,-1,.045]:pose==='East'?[1,0,.045]:[.68,-1,1.12];
    const distance=3.22*viewRadius/Math.min(1,host.clientWidth/Math.max(1,host.clientHeight));
    camera.position.copy(target).addScaledVector(new T.Vector3(...direction).normalize().applyAxisAngle(new T.Vector3(0,0,1),elevation?0:-model.north*rad),distance);
    if(facing){
      // Stop before an opposing wall, even in the narrow space beside a villa.
      // Start just beyond the case so flush mounts clear their own wall face.
      const outward=vec(facing).setZ(.16).normalize();
      const start=frontOffset/Math.hypot(outward.x,outward.y)+.01;
      const solids=new Set(model.solids.map(s=>s.id));
      const ray=new T.Raycaster(target,outward,start,distance);
      const obstacle=ray.intersectObjects(group.children.filter(o=>solids.has(o.userData.id)),false)[0];
      const reach=obstacle?Math.max(start,obstacle.distance-.05):distance;
      camera.position.copy(target).addScaledVector(outward,reach);
      if(perspective)camera.zoom=reach/distance;
    }
    controls=new OrbitControls(camera,canvas);
    controls.mouseButtons.MIDDLE=T.MOUSE.PAN;
    controls.screenSpacePanning=true;
    controls.zoomToCursor=true;
    controls.target.copy(target);controls.minDistance=.08*viewRadius;controls.maxDistance=40*radius;
    controls.maxPolarAngle=elevation?Math.PI/2:Math.PI/2-.012;controls.minZoom=.12;controls.maxZoom=65;
    controls.addEventListener('change',draw);controls.update();resize();
  }
  props().cameraTools.current={
    capture:()=>({mode:'3D',position:camera.position.toArray(),target:controls.target.toArray(),
      zoom:camera.zoom,radius:viewRadius,perspective:camera instanceof T.PerspectiveCamera}),
    restore:s=>{
      view(s.perspective,'Iso');
      camera.position.fromArray(s.position);controls.target.fromArray(s.target);
      viewRadius=s.radius;controls.minDistance=.08*viewRadius;camera.zoom=s.zoom;controls.update();resize();
    },
    save:()=>{
    const position=camera.position.clone(),target=controls.target.clone(),zoom=camera.zoom;
    return ()=>{camera.position.copy(position);controls.target.copy(target);camera.zoom=zoom;
      camera.updateProjectionMatrix();controls.update();draw();};
  }};
  roofViews.set(canvas,{
    pick(x,y){
      const b=canvas.getBoundingClientRect(),ray=new T.Raycaster();
      ray.setFromCamera(new T.Vector2(2*(x-b.left)/b.width-1,1-2*(y-b.top)/b.height),camera);
      const decks=new Set(model.solids.filter(s=>s.kind==='Deck'||s.kind==='Roof face').map(s=>s.id));
      const p=ray.intersectObjects(group.children.filter(o=>decks.has(o.userData.id)),false)[0]?.point;
      return p&&{x:p.x*100,y:-p.y*100};
    },
    project(point){
      const b=canvas.getBoundingClientRect(),p=deckPoint(point,model.solids);p.z+=.055;p.project(camera);
      return {x:(1+p.x)*b.width/2,y:(1-p.y)*b.height/2};
    }
  });
  const obs=new ResizeObserver(resize);obs.observe(host);
  let start={x:0,y:0};
  canvas.tabIndex=-1;
  canvas.addEventListener('pointerdown',e=>{start={x:e.clientX,y:e.clientY};},true);
  let spacePan=false;
  function panKey(e:KeyboardEvent){
    if(e.code!=='Space')return;
    if(e.type==='keyup'){releasePan();return}
    if(!controls||props().studio.walk||document.querySelector('dialog[open]')||
       (e.target as Element)?.closest?.('button,input,textarea,select,[contenteditable]'))return;
    e.preventDefault();spacePan=true;
    controls.mouseButtons.LEFT=T.MOUSE.PAN;
  }
  function releasePan(){
    if(spacePan&&controls)controls.mouseButtons.LEFT=T.MOUSE.ROTATE;
    spacePan=false;
  }
  window.addEventListener('keydown',panKey);
  window.addEventListener('keyup',panKey);
  window.addEventListener('blur',releasePan);
  let releaseSlide:(()=>void)|undefined;
  function slideStart(e:PointerEvent){
    const p=props();
    const handle=(e.target as HTMLElement).closest<HTMLElement>('.slide-handle');
    if(!handle&&e.target!==canvas||spacePan||p.attachPick||p.readOnly||p.editCables||p.boxSelect||p.placingText||p.placeDB||p.mountPick||
      p.turning||p.studio.busy||p.studio.walk||p.studio.annual.kind||p.studio.cut.axis!=='None'||e.button!==0)return;
    const {id,point}=handle?{id:handle.dataset.id,point:group.children.find(o=>o.userData.id===handle.dataset.id)?.position}:hit(e);
    if(!point||!id||!(p.drawing.inverters.some(i=>i.id===id&&i.wallMount)||
      p.drawing.engineering?.boards?.some(b=>b.id===id&&b.mount)))return;
    const equipment=new Set([...p.drawing.inverters,...p.drawing.engineering?.boards??[]].map(a=>a.id));
    const origins=new Map(group.children.filter(o=>equipment.has(o.userData.id??o.userData.boardTag)).map(o=>[o,o.position.clone()]));
    const original=p.drawing;
    const before=cabinets(original);
    releaseSlide=dragEquipment(e,id,{...p,spatial:true,project:(_,x,y,z)=>{
      const a=point.clone().project(camera),b=point.clone().add(new T.Vector3(x/100,y/100,z/100)).project(camera);
      return {x:(b.x-a.x)*canvas.clientWidth/2,y:(a.y-b.y)*canvas.clientHeight/2};
    },preview:draft=>{
      if(props().drawing!==original||!canvas.isConnected)return;
      sliding=draft?.drawing;
      p.slidePreview?.(draft);
      const next=draft?.drawing??original,after=cabinets(next),m=buildScene(next);
      for(const [o,origin] of origins){
        const key=o.userData.boardTag??o.userData.id;
        if(!key)continue;
        const a=before.find(b=>b.id===key)?.anchor,b=after.find(b=>b.id===key)?.anchor;
        const i=model.inverters.find(i=>i.id===key),j=m.inverters.find(i=>i.id===key);
        if(a&&b)o.position.copy(origin).add(new T.Vector3((b.x-a.x)/100,(a.y-b.y)/100,b.bottom-a.bottom));
        if(i&&j)o.position.copy(origin).add(vec(j.center).sub(vec(i.center)));
        if((a||i)&&o instanceof T.Mesh)o.material.color.set(draft?.error?'#ff515e':o.userData.color);
      }
      if(p.wiring)cables.update(next,m);
      draw();
    }});
    if(releaseSlide){start={x:Infinity,y:Infinity};e.stopPropagation();e.preventDefault();}
  }
  host.addEventListener('pointerdown',slideStart,true);
  canvas.addEventListener('dblclick',event=>{
    const p=props();
    if(p.editCables||p.placingText||p.turning||p.studio.walk||p.studio.busy)return;
    const {id}=hit(event);
    if(!id||p.roofDraft||p.wallDraft||p.mountPick||p.placeDB)return;
    focusSide=wallAt(event);p.select([id]);p.focusObject();
  });
  const wallOrigins=new Map<T.Object3D,T.Vector3>();
  const drag=dragSite(canvas,host,()=>spacePan||props().attachPick||props().mountPick||props().turning||props().wallDraft||props().roofDraft||props().placingText?{...props(),readOnly:true}:props(),()=>camera,()=>cables.runs,hit,(next,movingPanels,feature)=>{
    const p=props();
    if(feature){
      const first=(d:Drawing)=>d.roof.regions?.find(r=>r.id===feature)?.points[0];
      const a=first(p.drawing),b=first(next);
      if(a&&b){
        const shift=new T.Vector3((b.x-a.x)/100,(a.y-b.y)/100,0);
        const ids=new Set([feature,...next.inverters.filter(i=>i.wallMount?.wallId===feature).map(i=>i.id),
          ...(next.engineering?.boards??[]).filter(item=>item.mount?.wallId===feature).map(item=>item.id)]);
        for(const o of group.children){
          if(!ids.has(o.userData.wallOutline??o.userData.boardTag??o.userData.id))continue;
          const origin=wallOrigins.get(o)??o.position.clone();
          wallOrigins.set(o,origin);o.position.copy(origin).add(shift);
        }
        if(p.wiring)cables.update(next,next===p.drawing?model:buildScene(next));
      }
      if(next===p.drawing)wallOrigins.clear();
      draw();return;
    }
    const wires=p.wiring&&!!next.strings.length;
    const geometry=movingPanels&&next!==p.drawing&&(!translate||wires)?buildScene(next):model;
    if(movingPanels){
      if(translate)translate(next);
      else position(geometry,next);
    }
    if(wires)cables.update(next,geometry);
    // The pointer controller already runs on the animation frame.
    cancelAnimationFrame(frame);frame=0;
    renderer.render(scene,camera);
  },()=>{start={x:Infinity,y:Infinity};},dimensions);
  const destroyBox=panelSelection(canvas,host,()=>!spacePan&&props().mountView!=='Wiring only'&&props().boxSelect,()=>camera,()=>model,(ids,add)=>{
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
  // The roof triangles precede two triangles per side, in wallEdges order.
  const faceTint=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    color:'#10edd4',transparent:true,opacity:.35,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  }));
  faceTint.visible=false;scene.add(faceTint);
  function wallAt(e:MouseEvent){
    const b=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),camera);
    const contact=ray.intersectObjects(group.children.filter(o=>o.visible&&o.userData.wallStart!=null),false)[0];
    if(contact?.faceIndex==null)return;
    const {wallStart,id}=contact.object.userData;
    const solid=model.solids.find(s=>s.id===id);
    if(!solid||!['Deck','Parapet','Roof face'].includes(solid.kind)||contact.faceIndex<wallStart)return;
    const edge=Math.floor((contact.faceIndex-wallStart)/2);
    const {a,b:end,length}=wallEdges(solid)[edge];
    const along=100*((contact.point.x-a.x)*(end.x-a.x)+(contact.point.y-a.y)*(end.y-a.y))/length;
    return {id,edge,along,points:sides(solid)[edge].points};
  }
  function tintFace(e?:MouseEvent){
    const target=e&&wallAt(e);
    if(target){
      faceTint.geometry.setFromPoints(target.points.map(vec)).setIndex([0,1,2,0,2,3]);
      faceTint.geometry.computeBoundingSphere();
    }else if(!faceTint.visible)return;
    faceTint.visible=!!target;draw();
  }
  canvas.addEventListener('pointermove',e=>{if(props().mountPick)tintFace(e);});
  canvas.addEventListener('pointerleave',()=>tintFace());
  function hit(e:MouseEvent){
    const b=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),camera);
    const label=ray.intersectObjects(group.children.filter(o=>o.userData.boardTag),false)[0];
    if(label)return {id:label.object.userData.boardTag,point:label.point};
    const pickMesh=parts.visible?parts:supports;
    const hit=ray.intersectObjects(group.children.filter(x=>x===pickMesh&&x.visible||x instanceof T.Mesh&&x.userData.id),false).find(hit=>renderer.clippingPlanes.every(plane=>plane.distanceToPoint(hit.point)>=0));
    const index=hit?.instanceId;
    const id=index!==undefined?model.panels[pickMesh===parts?index:owners[index]]?.id:hit?.object.userData.id;
    return {id,point:hit?.point};
  }
  canvas.addEventListener('contextmenu',e=>{
    e.preventDefault();
    if(Math.hypot(start.x-e.clientX,start.y-e.clientY)>5)return;
    const p=props();
    if(p.attachPick||p.roofDraft)return;
    if(!p.editCables&&!p.mountPick){
      const {id}=hit(e);
      if(!id||id==='deck')p.select([]);
      else if(!p.selected.includes(id))p.select(expand(p.drawing,[id]));
    }
    p.context(e.clientX,e.clientY);
  });
  canvas.onclick=e=>{
    if(Math.hypot(start.x-e.clientX,start.y-e.clientY)>5||props().editCables)return;
    const p=props();
    if(p.attachPick){if(!p.readOnly)p.attachPick(hit(e).id);return;}
    if(p.roofDraft){
      const {id}=hit(e);
      if(id&&!p.readOnly)p.roofDraft.choose(id);
      return;
    }
    if(p.mountPick){
      const wall=wallAt(e);
      if(wall&&!p.readOnly)p.mountPick.choose(wall);
      else p.message('Click a vertical wall surface. Drag to orbit the view.');
      return;
    }
    const {id}=hit(e);
    focusSide=wallAt(e);
    const {select,selected,drawing}=props(),multi=e.shiftKey||e.ctrlKey||e.metaKey;
    if(!id||id==='deck'){if(!multi)select([]);return;}
    select(mergeSelection(selected,props().studio.annual.kind||props().heat?[id]:expand(drawing,[id]),false,multi));
  };
  let previewing=false;
  function height(draft?:Drawing){
    if(!draft&&!previewing)return;
    previewing=!!draft;
    const current=draft??props().drawing;
    const next=draft?buildScene(draft):model;
    position(next,current);
    if(props().wiring)cables.update(current,next);
    draw();
  }
  let lastClip='',section:ReturnType<typeof cutSurface>|undefined;
  function pickText(x:number,y:number,dragging?:import("../model").SiteText|true){
    const b=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(x-b.left)/b.width-1,1-2*(y-b.top)/b.height),camera);
    const tag=ray.intersectObjects(group.children.filter(o=>o.userData.siteText),false)[0];
    if(tag&&!dragging)return tag.object.userData.siteText;
    // Drag in a plane parallel to the screen through the original label.
    // This keeps a label beside a cabinet even across the roof silhouette.
    const grade=model.solids[0].base;
    const original=dragging&&dragging!==true&&group.children.find(o=>o.userData.siteText?.id===dragging.id);
    let point=original?ray.ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(
      camera.getWorldDirection(new T.Vector3()),original.position),new T.Vector3()):null;
    if(!point){
      const hit=ray.intersectObjects(group.children.filter(o=>o instanceof T.Mesh&&o.userData.id||o===parts&&o.visible),false)[0];
      point=hit?.point??ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-grade),new T.Vector3());
    }
    if(point)return {id:crypto.randomUUID(),text:'',x:point.x*100,y:-point.y*100,heightCm:(point.z-grade)*100};
  }
  function previewMount(p:NonNullable<Props['mountPreview']>){
    const geometry=new T.BoxGeometry(p.width/100,p.depth/100,p.top-p.bottom);
    const color=p.fits?0x12ffe4:0xff6655;
    const body=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,opacity:.48,depthTest:false,depthWrite:false}));
    const outline=new T.LineSegments(new T.EdgesGeometry(geometry),new T.LineBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false}));
    body.add(outline);
    body.position.set(p.x/100,-p.y/100,(p.top+p.bottom)/2);
    body.rotation.z=p.angle;
    body.renderOrder=10001;outline.renderOrder=10002;
    scene.add(body);draw();
    return ()=>{
      scene.remove(body);geometry.dispose();body.material.dispose();outline.geometry.dispose();outline.material.dispose();
      if(renderer.domElement.isConnected)draw();
    };
  }
  return {previewMount,wallAt,tintFace,pickText,load,view,height,grab:drag.begin,previewPassage(d:Drawing){
    cables.update(d,model);
    renderer.render(scene,camera);
  },paint(p:Props){
    if(lens.busy())return;
    const {walk,eye,cut,annual}=p.studio;
    const tint=annual.tint;
    const key=JSON.stringify(cut);
    if(key!==lastClip){
      const n=cut.axis==='X'?new T.Vector3(-1,0,0):cut.axis==='Y'?new T.Vector3(0,1,0):new T.Vector3(0,0,-1);
      const plane=new T.Plane(n,cut.at);
      renderer.clippingPlanes=cut.axis==='None'?[]:[cut.flip?plane.negate():plane];
      if(section){group.remove(section);section.geometry.dispose();section.material.dispose();}
      section=cut.axis==='None'?undefined:cutSurface(model,cut);
      if(section)group.add(section);
      lastClip=key;
    }
    lens.setWalk(walk,eye);
    // A sidebar rerender can arrive after pointermove but before the hover frame.
    if(!p.editCables||!p.wiring||p.readOnly)drag.hide();
    cables.object.visible=p.wiring&&![...p.hiddenPanels].some(id=>id.startsWith('isolate:'));
    parts.material=tint?flatMap:surface;
    const ghost=!tint&&p.mountView==='Transparent';
    supports.visible=p.mountView!=='Wiring only'&&p.mountView!=='Panels only';
    parts.visible=!p.hiddenPanels.has('isolate:Structures')&&p.mountView!=='Wiring only'&&(!!tint||p.mountView!=='Supports only');
    parts.castShadow=!ghost;
    if(parts.material.transparent!==ghost){
      parts.material.transparent=ghost;
      parts.material.opacity=ghost?.24:1;
      parts.material.depthWrite=!ghost;
      parts.material.needsUpdate=true;
    }
    const ids=new Set(p.selected);
    highlightSupports(ids);
    outlineMap(tint?ids:undefined);
    selectedBox.makeEmpty();
    if(p.quick){
      for(const obj of model.solids)if(ids.has(obj.id))for(const v of obj.top)selectedBox.expandByPoint(vec(v));
      for(const inv of model.inverters)if(ids.has(inv.id))selectedBox.expandByPoint(vec(inv.center));
    }
    renderer.shadowMap.enabled=p.shadows;
    sun.castShadow=p.shadows;
    const dir=vec(p.sun);
    dome.visible=!!p.path?.length;
    if(p.path&&sampled!==p.path){
      sampled=p.path;arc.geometry.dispose();
      arc.geometry=new T.BufferGeometry().setFromPoints(p.path.map(vec));arc.computeLineDistances();
    }
    dome.position.copy(center);dome.position.z=Math.max(0,center.z);dome.scale.setScalar(radius*.89);
    orb.visible=halo.visible=dir.z>0;
    orb.position.copy(dir);halo.position.copy(dir);
    sun.position.copy(center).addScaledVector(dir,radius*3);sun.visible=dir.z>0;
    sky.intensity=dir.z>0?1.62:.64;
    for(const o of group.children)if(o instanceof T.Mesh&&o.userData.id){
      o.material.color.set(o.userData.color);
      if(ids.has(o.userData.id))o.material.color.lerp(new T.Color('#ffd063'),.32);
    }
    if(!p.mountPick&&!(p.placeDB&&p.startWall))faceTint.visible=false;
    const map=p.heat||tint?null:texture;
    if(parts.material.map!==map){parts.material.map=map;parts.material.needsUpdate=true;}
    const production=tint?.kind==='Panel production';
    const low=new T.Color(production?0x37468e:0x24cdb9),high=new T.Color(production?0xffda54:0xf86c42);
    model.panels.forEach((panel,i)=>{
      if(p.quick&&ids.has(panel.id))for(const v of panel.top)selectedBox.expandByPoint(vec(v));
      const color=tint?low.clone().lerp(high,(tint.values[i]-tint.min)/(tint.max-tint.min||1)):
        ids.has(panel.id)?new T.Color(0xffbb39).multiplyScalar(p.heat?1:9):
        p.heat?new T.Color(0x28c5b4).lerp(new T.Color(0xe26442),p.fractions[i]):new T.Color(0xffffff);
      parts.setColorAt(i,color);
    });
    if(parts.instanceColor)parts.instanceColor.needsUpdate=true;
    draw();
  },dispose(){
    window.removeEventListener('keydown',panKey);
    window.removeEventListener('keyup',panKey);
    window.removeEventListener('blur',releasePan);
    host.removeEventListener("pointerdown",slideStart,true);releaseSlide?.();
    roofViews.delete(canvas);lens.dispose();props().studio.engine.current=undefined;
    cancelAnimationFrame(frame);drag.dispose();destroyBox();obs.disconnect();controls?.dispose();disposeGeometry();texture.dispose();sun.shadow.dispose();
    for(const mesh of [arc,orb,halo,faceTint]){mesh.geometry.dispose();mesh.material.dispose();}
    flatMap.dispose();renderer.dispose();canvas.remove();
  }};
}
export default function ThreeSite(props:Props){
  const ref=useRef<HTMLDivElement>(null);
  const overlay=useRef<DimensionDisplay>(null);
  const engine=useRef<ReturnType<typeof build>>(),current=useRef(props);current.current=props;
  const [textPreview,previewText]=useState<import('../model').SiteText>();
  const [note,setNote]=useState<import('../model').SiteText>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const refPreview=props.heightPreview;
    try{engine.current=build(ref.current!,()=>current.current,overlay);refPreview.current=engine.current.height;}catch{fail(true);}
    return ()=>{refPreview.current=undefined;engine.current?.dispose();};
  },[]);
  useEffect(()=>props.mountPreview&&engine.current?.previewMount(props.mountPreview),[props.mountPreview]);
  useEffect(()=>{engine.current?.load(props.model,textPreview?{...props.drawing,siteTexts:withPreview(props.drawing,textPreview)}:props.drawing,props.circuit);},[textPreview,props.model,props.drawing,props.circuit,props.hiddenPanels,props.transparent]);
  useEffect(()=>{engine.current?.view(props.perspective,props.pose,props.focus>0);},[props.perspective,props.pose,props.reset,props.focus,props.drawing.roof.buildingHeightM,props.model.north]);
  useEffect(()=>{if(props.restoreView)props.cameraTools.current?.restore(props.restoreView);},[props.restoreView]);
  useEffect(()=>engine.current?.paint(props),[props]);
  const slideId=props.selected[0];
  const attached=props.drawing.inverters.some(i=>i.id===slideId&&i.wallMount&&!i.locked)||
    props.drawing.engineering?.boards?.some(b=>b.id===slideId&&b.mount&&!b.locked);
  return <div ref={ref} className={'sun-stage'+(props.mountPick?' pick-db-wall':'')+(props.boxSelect||props.editCables?' selecting':'')}>
    {props.attachPick&&<div className="db-pick-hint" role="status">{props.attachError||'Click a panel on the destination frame'} · Esc cancels</div>}
    {props.mountPick&&<div className="db-pick-hint" role="status">{props.assembly?'Click a wall to mount equipment':'Click a wall to position the selected equipment'} · Drag to orbit · Esc cancels</div>}
    {attached&&!props.mountPick&&!props.hiddenPanels.has(slideId)&&!props.readOnly&&!props.placeDB&&!props.placingText&&!props.editCables&&!props.turning&&!props.boxSelect&&
      <button type="button" hidden className="slide-handle" data-id={slideId} aria-label="Slide equipment on wall" title="Drag along the wall · Alt for free movement">↔</button>}
    {props.postLabels}
    {props.quick&&<div className="cad-quick" hidden role="group" aria-label="3D selection properties">{props.quick}</div>}
    <SiteDimensions measure={props.measure} wallDraft={props.wallDraft} roofDraft={props.roofDraft} editGap={props.editGap} turning={props.turning} previewRotation={d=>engine.current?.height(d)} message={props.message} passage={props.editCables&&props.wiring&&!props.readOnly?props.passage:''}
      previewPassage={d=>engine.current?.previewPassage(d)} ref={overlay} selected={props.selected} model={props.model} readOnly={props.readOnly}
      hidden={props.editCables||props.boxSelect||props.studio.walk||props.studio.busy||!!props.studio.annual.kind||props.studio.cut.axis!=='None'} change={props.change} start={(e,grip)=>engine.current?.grab(e,grip)}/>
    {props.placeDB&&<div aria-label="Place DB on site" style={{position:'absolute',inset:0,zIndex:10,cursor:'crosshair'}}
      onPointerMove={e=>{if(props.startWall)engine.current?.tintFace(e.nativeEvent);}}
      onPointerLeave={()=>engine.current?.tintFace()}
      onClick={e=>{
        const wall=props.startWall&&engine.current?.wallAt(e.nativeEvent);
        if(wall){props.startWall?.(wall);return;}
        const p=engine.current?.pickText(e.clientX,e.clientY,true);if(p)props.placeDB?.(p.x,p.y);
      }}/>}
    {props.placingText&&!props.readOnly&&<div style={{position:'absolute',inset:0,zIndex:10,cursor:'crosshair'}} aria-label="Place text on site"
      onPointerDown={e=>{
        const label=engine.current?.pickText(e.clientX,e.clientY);
        if(label)grabText(e,label,props.drawing,props.change,setNote,(x,y)=>engine.current?.pickText(x,y,label));
        else props.message('Choose a surface or switch to Top view.');
      }}>
      <span style={{position:'absolute',left:'30%',top:12,background:'#102438',color:'white',padding:8,borderRadius:6}}>Click to add or edit text · Drag a label to move</span>
    </div>}
    {props.placingText&&!props.readOnly&&<TextList drawing={props.drawing} edit={setNote}/>}
    {note&&!props.readOnly&&<SiteTextEditor preview={previewText} drawing={props.drawing} change={props.change} item={note} close={()=>{setNote(undefined);props.finishText();}}/>}
    {failed&&<p role="alert">WebGL 2 unavailable. Enable hardware acceleration to view 3D. Analysis remains available.</p>}</div>;
}
