import {jacketPalette,type CableSpec} from '../../../../api/src/drawings/passages';
import type {Drawing} from '../model';

const cache=new WeakMap<CableSpec[],Map<string,CableSpec>>();
export function cableSpec(d:Drawing,key:string){
  if(!d.cableSpecs)return;
  let map=cache.get(d.cableSpecs);
  if(!map){
    map=new Map(d.cableSpecs.map(v=>[v.key,v]));
    cache.set(d.cableSpecs,map);
  }
  return map.get(key);
}
export function jacketInk(name:string){
  return jacketPalette[name as keyof typeof jacketPalette]??name;
}
export function cableInk(d:Drawing,key:string,fallback:string){
  const color=cableSpec(d,key)?.color;
  return color?jacketInk(color):fallback;
}
export function withSpec(d:Drawing,s:CableSpec):Drawing{
  const specs=(d.cableSpecs??[]).filter(v=>v.key!==s.key);
  if(s.area||s.color||s.od)specs.push(s);
  return {...d,cableSpecs:specs.length?specs:undefined};
}
