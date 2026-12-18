import {Vector3} from 'three';
import {inside,type Scene} from '../../../../api/src/drawings/solar';
import type {Point} from '../model';

// The drawing measures horizontal clearances. Lift the endpoints onto the
// supporting deck only for projection, independent of module tilt or height.
export function deckPoint(point:Point,faces:Scene['solids']){
  const p=new Vector3(point.x/100,-point.y/100,0);
  for(const face of faces){
    if(face.kind!=='Roof face'||!inside(p,face.top))continue;
    const n=face.normal,o=face.top[0];
    p.z=Math.max(p.z,o.z-((p.x-o.x)*n.x+(p.y-o.y)*n.y)/n.z);
  }
  return p;
}
