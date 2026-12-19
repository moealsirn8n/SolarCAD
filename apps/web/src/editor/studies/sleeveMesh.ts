import * as T from 'three';
import {wallEdges,type Scene} from '../../../../api/src/drawings/solar';
import {openingFrame,passageKey} from '../../../../api/src/drawings/passages';
import type {Drawing} from '../model';
import type {Run} from './siteWiring';

// Draw a dark bore, metal rim and projecting sleeve at each face. The
// cylindrical mouths follow real dimensions, independent of UI handle size.
export function sleeveMesh(group:T.Group,capacity:number){
  const disk=new T.CircleGeometry(1,36);
  const ring=new T.RingGeometry(.84,1,36);
  const shell=new T.CylinderGeometry(1,1,1,36,1,true).rotateX(Math.PI/2);
  function batch(geometry:T.BufferGeometry,color:number){
    const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({color,side:T.DoubleSide}),capacity*2);
    mesh.frustumCulled=false;mesh.count=0;
    group.add(mesh);
    return mesh;
  }
  const bore=batch(disk,0x0c1520),lip=batch(ring,0xc9dae4),tube=batch(shell,0x728b9c);
  const matrix=new T.Matrix4(),axis=new T.Vector3(0,0,1);
  return (d:Drawing,scene:Scene,runs:Run[])=>{
    const visible=new Set(runs.flatMap(r=>[...r.openings??[]]));
    const built=new Set<string>();
    let index=0;
    for(const p of d.wallPassages??[]){
      const sleeve=p.sleeve;
      if(!sleeve||built.has(sleeve.id)||!visible.has(passageKey(p)))continue;
      const wall=scene.solids.find(v=>v.id===p.wallId);
      if(!wall)continue;
      built.add(sleeve.id);
      const sides=wallEdges(wall);
      for(const end of [p.entry,p.exit]){
        const side=sides[end.edge];if(!side)continue;
        const f=openingFrame(scene.solids,wall,side,end.alongM);
        const pos=new T.Vector3(f.x,f.y,f.base+end.heightM);
        const normal=new T.Vector3().copy(side.normal);
        const rotation=new T.Quaternion().setFromUnitVectors(axis,normal);
        const r=sleeve.sleeveMm/2000,hole=sleeve.holeMm/2000;
        const length=Math.min(.035,r*.7);
        function place(mesh:T.InstancedMesh,z:number,radius:number){
          const point=pos.clone().addScaledVector(normal,z);
          mesh.setMatrixAt(index,matrix.compose(point,rotation,new T.Vector3(radius,radius,length)));
        }
        place(bore,.001,hole);place(tube,.001+length/2,r);place(lip,.001+length,r);
        index++;
      }
    }
    for(const mesh of [bore,lip,tube]){mesh.count=index;mesh.instanceMatrix.needsUpdate=true;}
  };
}
