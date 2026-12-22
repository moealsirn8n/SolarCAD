import type {SiteData} from '../../../api/src/project-fields';

export type Orientation=NonNullable<SiteData['orientation']>;
export type Pin={lat:number;lon:number};
export type XY={x:number;y:number};
export const directions={top:0,right:90,bottom:180,left:270};
export const methods={satellite:'Satellite',boundary:'Road or plot',plan:'Drawing / PDF',survey:'Survey points',manual:'Manual'};
export const degrees=(angle:number)=>Number(((angle%360+360)%360).toFixed(1))%360;
export const label=(angle:number)=>degrees(angle)+'° '+['N','NE','E','SE','S','SW','W','NW'][Math.round(degrees(angle)/45)%8];
export const validPin=({lat,lon}:Pin)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
export function parsePin(text:string):Pin|undefined{
  const pair=text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if(!pair)return;
  const pin={lat:+pair[1],lon:+pair[2]};
  return validPin(pin)?pin:undefined;
}
export function googlePin(url:string){
  try{
    const parsed=new URL(url);
    if(parsed.protocol!=='https:'||!/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(parsed.hostname))return;
    const decoded=decodeURIComponent(parsed.href);
    const pin=decoded.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
    if(pin)return parsePin(pin[1]+','+pin[2]);
    for(const key of ['q','query','ll']){
      const pair=parsePin(parsed.searchParams.get(key)??'');
      if(pair)return pair;
    }
    return parsePin(decoded.split('@')[1]?.split(',').slice(0,2).join(',')??'');
  }catch{return;}
}
const rad=Math.PI/180;
// Clockwise from up in an image. Keep the original aspect ratio.
export function imageDirection(a:XY,b:XY){
  if(Math.hypot(b.x-a.x,b.y-a.y)<1)return;
  return Math.atan2(b.x-a.x,a.y-b.y)/rad;
}
// East and north components of the WGS84 chord in the local tangent plane at A.
// This is a site-scale measurement, not a route between distant coordinates.
export function surveyDirection(a:Pin,b:Pin){
  if(!validPin(a)||!validPin(b)||Math.abs(a.lat)===90)return;
  const f=1/298.257223563,e2=f*(2-f);
  const lat=a.lat*rad,lon=(b.lon-a.lon)*rad,end=b.lat*rad;
  const radius=(phi:number)=>6378137/Math.sqrt(1-e2*Math.sin(phi)**2);
  const east=radius(end)*Math.cos(end)*Math.sin(lon);
  const north=(1-e2)*(radius(end)*Math.sin(end)-radius(lat)*Math.sin(lat))*Math.cos(lat)
    -(radius(end)*Math.cos(end)*Math.cos(lon)-radius(lat)*Math.cos(lat))*Math.sin(lat);
  const length=Math.hypot(east,north);
  if(length<.1||length>10000||Math.cos(lat)*Math.cos(end)*Math.cos(lon)+Math.sin(lat)*Math.sin(end)<0)return;
  return Math.atan2(east,north)/rad;
}
export function planBearing(method:Orientation['method'],direction:number,front:Orientation['front'],offset:number){
  // Front is the right-hand normal of the traced wall. A plan's north arrow
  // instead measures where geographic north lies in drawing coordinates.
  return degrees((method==='plan'?-direction:method==='manual'?direction:direction+90-directions[front])+offset);
}
