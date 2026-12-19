import * as T from 'three';
import type {Scene,V} from '../../../../api/src/drawings/solar';
import type {Cut} from './director';
import type {Drawing} from '../model';
import {equipmentTargets} from './assets3d';
import {readMesh} from '../../../../api/src/drawings/equipment-model';

export function modelsFor(d:Drawing,group:T.Group){
  const entries=new Map<string,{geometry:T.BufferGeometry;turn:number}>();
  for(const target of equipmentTargets(d)){
    const m=d.models?.find(a=>a.key===target.key);
    if(!m)continue;
    const {xyz}=readMesh(m);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(xyz,3));
    geometry.computeVertexNormals();geometry.center();geometry.computeBoundingBox();
    geometry.translate(0,0,-geometry.boundingBox!.min.z);
    for(const id of target.ids)entries.set(id,{geometry,turn:m.turn});
  }
  return (id:string,origin:T.Vector3,z:number,yaw=0)=>{
    const item=entries.get(id);
    if(!item)return false;
    const color='#d7e3e9';
    const mesh=new T.Mesh(item.geometry,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.55,metalness:.16}));
    mesh.userData={id,color};mesh.position.copy(origin);mesh.position.z+=z;
    mesh.rotation.z=yaw+item.turn*Math.PI/2;
    mesh.receiveShadow=true;group.add(mesh);
    return true;
  };
}

// Instance the two flanges and web separately. Retain the original member
// envelope and a common owner so picking and panel drag still work.
export function profilePieces(kind:string){
  return kind==='rail'||kind==='beam'?section:solid;
}
const section=[[1,.16,-.42],[.15,.68,0],[1,.16,.42]];
const solid=[[1,1,0]];

// Close the cut across the building and solid roof features. Intersect the
// footprint in pairs so concave roof outlines keep their courtyards.
export function cutSurface(model:Scene,cut:Cut){
  const vertices:number[]=[];
  const horizontal=cut.axis==='Z';
  const offset=(cut.flip?1:-1)*.0005;
  function add(p:V){
    vertices.push(p.x+(cut.axis==='X'?offset:0),p.y-(cut.axis==='Y'?offset:0),horizontal?cut.at+offset:p.z);
  }
  const coord=(p:V)=>horizontal?p.z:cut.axis==='X'?p.x:-p.y;
  function crossings(points:V[]){
    const result:V[]=[];
    points.forEach((p,i)=>{
      const q=points[(i+1)%points.length],a=coord(p),b=coord(q);
      if(horizontal&&a>=cut.at)result.push(p);
      if((a>=cut.at)===(b>=cut.at))return;
      const t=(cut.at-a)/(b-a);
      result.push({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y),z:p.z+t*(q.z-p.z)});
    });
    return result;
  }
  for(const {top,base,kind} of model.solids){
    if(!['Deck','Roof face','Parapet','Obstacle'].includes(kind))continue;
    if(horizontal){
      if(base>=cut.at)continue;
      for(const face of T.ShapeUtils.triangulateShape(top.map(p=>new T.Vector2(p.x,p.y)),[])){
        const polygon=crossings(face.map(i=>top[i]));
        for(let i=2;i<polygon.length;i++)[polygon[0],polygon[i-1],polygon[i]].forEach(add);
      }
    }else{
      const hits=crossings(top).sort((a,b)=>cut.axis==='X'?a.y-b.y:a.x-b.x);
      for(let i=1;i<hits.length;i+=2){
        const a=hits[i-1],b=hits[i],lo={...a,z:base},hi={...b,z:base};
        [a,b,hi,hi,lo,a].forEach(add);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color:'#c18659',side:T.DoubleSide}));
}
