import {moveObjects,type Drawing} from '../model';
import {checkEdit,paste,rotatePanels} from '../cad/cad';
import {rotateFeature} from '../cad/featureEdits';
import {featureBox,resizeFeature,setFeatures} from '../cad/features';
import {sizeRoof,roofBox} from '../cad/roofGeometry';
import {alignFrames} from '../layout/spacing';
import {duplicateFrame,turnFrame} from '../layout/structures';
import {onePlanePerFrame} from '../layout/assembly';
import {setFrameColumnHeights,measureFramePosts} from '../studies/columnHeights';
import {buildScene,siteSolids,wallEdges} from '../../../../api/src/drawings/solar';
import {type Action} from './keys';

export type Input={labels:string[];values:number[];axes?:boolean};
export type Result={drawing:Drawing;ids?:string[]};
export function transform(d:Drawing,ids:string[],action:Action){
  const frames=d.structures?.filter(s=>ids.includes(s.id))??[];
  const panels=d.panels.filter(p=>ids.includes(p.id));
  const feature=d.roof.regions?.find(r=>ids.includes(r.id));
  const box=feature?featureBox(feature):roofBox(d.roof);
  const width='w' in box?box.w:box.width,depth='h' in box?box.h:box.height;
  const first=frames[0];
  const input:Input=action==='Move'?{labels:['X mm','Y mm'],values:[0,0],axes:true}:
    action==='Duplicate'?{labels:['Copies'],values:[1]}:
    action==='Rotate'?{labels:['Degrees'],values:[90]}:
    action==='Full tilt'||action==='Tilt'?{labels:['Tilt °'],values:[first?.tilt??panels[0]?.inclination?.tilt??0]}:
    action==='Column heights'?{labels:['Short cm','Long cm (optional)'],values:[first?.clearanceCm??15]}:
    action==='Feature height'?{labels:['Height cm'],values:[feature?.height??100]}:
    action==='Building height'?{labels:['Height cm'],values:[(d.roof.buildingHeightM??0)*100]}:
    action==='Dimensions'?{labels:['Width mm','Depth mm'],values:[width*10,depth*10]}:
    action.endsWith('width')||action==='Width'?{labels:['Width mm'],values:[width*10]}:
    action.endsWith('depth')||action==='Depth'?{labels:['Depth mm'],values:[depth*10]}:
    {labels:['Gap mm'],values:[100]};
  function preview([a,b]:number[]):Result{
    if(!Number.isFinite(a)||input.values.length===2&&!Number.isFinite(b))throw Error('Enter a value in each field.');
    if(panels.some(p=>p.locked)&&action!=='Duplicate')throw Error('Unlock selected panels first.');
    let next=d;
    const frameIds=new Set(frames.map(f=>f.id));
    if(action==='Move'){
      const delta={x:a/10,y:b/10};
      next=feature?setFeatures(d,[resizeFeature(feature,{...featureBox(feature),x:featureBox(feature).x+delta.x,y:featureBox(feature).y+delta.y})]):moveObjects(d,ids,delta);
    }else if(action==='Rotate'){
      if(feature)next=setFeatures(d,[rotateFeature(feature,a)]);
      else{
        if(a%90!==0)throw Error('Use multiples of 90° for modules and frames.');
        for(let i=0;i<((a/90)%4+4)%4;i++){
          if(first)for(const original of frames){
            const f=next.structures!.find(s=>s.id===original.id)!;
            next=turnFrame(next,f,next.panels.filter(p=>p.structureId===f.id));
          }else next=rotatePanels(next,next.panels.filter(p=>ids.includes(p.id)),1);
        }
      }
    }else if(action==='Duplicate'){
      if(!Number.isInteger(a)||a<1||a>100||a*Math.max(1,ids.length)>500)throw Error('Choose 1–100 copies, up to 500 objects.');
      const created:string[]=[];
      for(let i=0;i<a;i++){
        if(first)for(const frame of frames){
          const result=duplicateFrame(next,frame,d.panels.filter(p=>p.structureId===frame.id));
          next=result.drawing;created.push(...result.ids);
        }else{
          const result=paste(next,panels);
          next=result.drawing;created.push(...result.ids);
        }
      }
      checkEdit(d,next);return {drawing:next,ids:created};
    }else if(action==='Full tilt'||action==='Tilt'){
      if(a<0||a>90)throw Error('Tilt must be between 0° and 90°.');
      const planes=new Set(d.structures?.filter(f=>f.plane&&panels.some(p=>p.structureId===f.id)).map(f=>f.id));
      const targets=new Set([...frameIds,...planes]);
      next={...d,structures:d.structures?.map(f=>targets.has(f.id)?{...f,tilt:a}:f),
        panels:d.panels.map(p=>targets.has(p.structureId??'')?{...p,inclination:p.inclination?{reverse:p.inclination.reverse}:undefined}:
          panels.includes(p)?{...p,inclination:{reverse:p.inclination?.reverse??false,tilt:a}}:p)};
    }else if(action==='Column heights'){
      if(Number.isFinite(b)){
        const plane=onePlanePerFrame(d,frames);
        const targets=plane.structures!.filter(f=>frameIds.has(f.id));
        next=setFrameColumnHeights(plane,measureFramePosts(buildScene(plane),targets),a,b);
      }else{
        if(a<5||a>10000)throw Error('Low edge must be 5–10,000 cm.');
        next={...d,structures:d.structures?.map(f=>frameIds.has(f.id)?{...f,clearanceCm:a}:f)};
      }
    }else if(action==='Structure spacing'){
      if(frames.length<2)throw Error('Select two or more frames.');
      const last=frames[frames.length-1];
      next=alignFrames(d,first,frames,Math.abs(first.x-last.x)>=Math.abs(first.y-last.y)?'row':'column',0,a/10);
    }else if(action==='Building height'){
      if(a<0||a>10000)throw Error('Use a height between 0 and 10,000 cm.');
      next={...d,roof:{...d.roof,buildingHeightM:a/100}};
    }else if(feature){
      const value=featureBox(feature);
      if(action==='Feature height'){
        if(a<=0||a>10000)throw Error('Enter a positive height up to 10,000 cm.');
        next=setFeatures(d,[{...feature,height:a}]);
      }else next=setFeatures(d,[resizeFeature(feature,{...value,w:action==='Depth'?value.w:a/10,h:action==='Dimensions'?b/10:action==='Depth'?a/10:value.h})]);
    }else next={...d,roof:sizeRoof(d.roof,action==='Roof width'?'width':'height',a/10)};
    checkEdit(d,next);
    return {drawing:next};
  }
  return {input,preview};
}

export function flipMount(d:Drawing,id:string){
  const inv=d.inverters.find(v=>v.id===id);
  const mount=inv?.wallMount;
  const solid=siteSolids(d.roof).find(s=>s.id===mount?.wallId);
  if(!mount||!solid)throw Error('Mount this inverter on a wall first in 3D Studio.');
  const edges=wallEdges(solid);
  const index=edges.findIndex(e=>e.edge===mount.edge);
  const target=edges[(index+Math.floor(edges.length/2))%edges.length];
  if(index<0||!target||target.length<.9)throw Error('Choose a suitable wall in 3D Studio.');
  return {...d,inverters:d.inverters.map(i=>i!==inv?i:{...i,wallMount:{...mount,edge:target.edge,alongM:Math.max(.45,Math.min(target.length-.45,target.length-mount.alongM))}})};
}
