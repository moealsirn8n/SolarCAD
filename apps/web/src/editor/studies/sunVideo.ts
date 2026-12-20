import {solarPosition,type Location,type V} from '../../../../api/src/drawings/solar';

export const mp4Mime='video/mp4;codecs=avc1.420028';
export const canMP4=()=>!!globalThis.MediaRecorder?.isTypeSupported(mp4Mime);
export type Sequence='Orbit'|'Daylight'|'Fixed';
export type SunVideo={date:string;zone:string;start:number;end:number;samples:(V|undefined)[]};
export function clock(minutes:number){
  const n=Math.round(minutes);
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}
export function minutes(value:string){
  const [h,m]=value.split(':').map(Number);
  return h*60+m;
}

// Use the same civil clock and solar model as the live study. Invalid local
// minutes (a daylight saving gap) cannot be used as clip boundaries.
export function solarDay(site:Location,date:string,north:number):SunVideo|undefined{
  const zone=site.timezone.trim();
  if(!date||!zone||!(Math.abs(site.latitude)<=90&&Math.abs(site.longitude)<=180))return;
  const location={latitude:site.latitude,longitude:site.longitude,timezone:zone};
  const samples:SunVideo['samples']=[];
  let start=-1,end=-1;
  try{
    for(let t=0;t<1440;t++){
      const sample=solarPosition(location,date,t,north);
      if(!sample.valid)continue;
      samples[t]=sample.direction;
      if(sample.elevation>0){
        if(start<0)start=t;
        end=t;
      }
    }
  }catch{return;}
  if(end>start)return {date,zone,start,end,samples};
}
