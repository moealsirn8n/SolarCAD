import * as T from 'three';
import {offsetPath,trayPoints} from '../../../../api/src/drawings/trayGeometry';
import type {CableTray} from '../model';

// Sweep a continuous U profile around mitered corners. Separate straight
// channels would leave a gap outside each turn and a lip across the lane.
export function trayChannel(root:T.Group,capacity:number){
  const geometry=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(capacity*8*6*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);
  // Match the straight channels' dark bed and silver edges on every turn.
  const colors=new T.BufferAttribute(new Float32Array(positions.count*3),3);
  const bed=new T.Color(0x344b61),steel=new T.Color(0xb3c5d3);
  for(let i=0;i<colors.count;i++){
    const face=Math.floor(i/6)%8;
    const c=face===0||face===4?bed:steel;
    colors.setXYZ(i,c.r,c.g,c.b);
  }
  geometry.setAttribute('color',colors);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,metalness:.22,roughness:.6,flatShading:true
  }));
  mesh.name='Shared tray bends';
  mesh.frustumCulled=false;
  root.add(mesh);
  let count=0;
  function sweep(t:CableTray,center:T.Vector3[]){
    const path=trayPoints(t),normals=offsetPath(path,1);
    const w=t.widthMm/2000,h=t.heightMm/1000,lip=Math.min(.006,w*.12);
    const profile=[[-w,0],[w,0],[w,h],[w-lip,h],[w-lip,.006],[-w+lip,.006],[-w+lip,h],[-w,h]];
    let prev:T.Vector3[]=[];
    for(const [i,p] of path.entries()){
      const nx=normals[i].x-p.x,ny=normals[i].y-p.y;
      const curr=profile.map(([side,z])=>new T.Vector3(p.x/100+nx*side,-p.y/100-ny*side,center[i].z-.023+z));
      if(i)for(let j=0;j<profile.length;j++){
        const k=(j+1)%profile.length;
        for(const v of [prev[j],prev[k],curr[k],prev[j],curr[k],curr[j]])positions.setXYZ(count++,v.x,v.y,v.z);
      }
      prev=curr;
    }
  }
  return {sweep,finish(){
    geometry.setDrawRange(0,count);
    mesh.visible=count>0;
    if(count){positions.clearUpdateRanges();positions.addUpdateRange(0,count*3);positions.needsUpdate=true;}
    count=0;
  }};
}
