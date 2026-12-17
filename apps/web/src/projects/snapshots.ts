import {useEffect,useState} from 'react';
import {call} from '../session';
import type {Drawing} from '../editor/model';

export type Revision={version:number;name:string;label:string;status:string;created:string};
export type Snapshot={version:number;drawing:Drawing;presentation:import('../../../api/src/drawings/presentation').Presentation};
export const versionsOf=(id:string)=>call<{revisions:Revision[]}>('drawings/'+id+'/revisions').then(r=>r.revisions);
async function detailOf(id:string,version:number){
  const r=await call<Snapshot>('drawings/'+id+'/revisions/'+version);
  if(r.version!==version||!r.drawing)throw Error('Revision unavailable');
  return r;
}
export async function snapshotOf(id:string,version:number){
  return (await detailOf(id,version)).drawing;
}

// Changing the selection hides the old response immediately, even before the new request starts.
export function useResource<T>(key:string,load:(key:string)=>Promise<T>){
  const [saved,set]=useState<{key:string;value:T|null}>();
  useEffect(()=>{
    if(!key)return;
    let active=true;
    load(key).then(value=>{if(active)set({key,value});},()=>{if(active)set({key,value:null});});
    return ()=>{active=false;};
  },[key,load]);
  return key&&saved?.key===key?saved.value:undefined;
}
const getDetail=(key:string)=>{
  const [id,v]=key.split('/');
  return detailOf(id,Number(v));
};
export function useDetail(id:string,version:number){
  return useResource(id&&version>0?id+'/'+version:'',getDetail);
}
export function useSnapshot(id:string,version:number){
  const result=useDetail(id,version);
  return result&&result.drawing;
}

export const studiesOf=(id:string)=>call<import('../../../api/src/drawings/yield').Run[]>('drawings/'+id+'/analysis');
export function reportLink(id:string,version:number,run?:string){
  return '/reports?'+new URLSearchParams({drawing:id,version:String(version),...(run?{run,type:'energy'}:{})});
}
