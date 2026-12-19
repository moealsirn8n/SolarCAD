import {Vector3} from 'three';
import {roofAt,type Scene} from '../../../../api/src/drawings/solar';
import type {Point} from '../model';

export function deckPoint(point:Point,faces:Scene['solids']){
  const p=new Vector3(point.x/100,-point.y/100,0);
  p.z=roofAt(faces,p).z;
  return p;
}
