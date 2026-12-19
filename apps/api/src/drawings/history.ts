import type {Weather} from './yield';
export type Archive={year:number;latitude:number;longitude:number};
export function historyUrl({year,latitude,longitude}:Archive){
  return 'https://power.larc.nasa.gov/api/temporal/daily/point?parameters=ALLSKY_SFC_SW_DWN,ALLSKY_SFC_SW_DIFF,T2M_MAX&community=RE&longitude='+
    longitude.toFixed(4)+'&latitude='+latitude.toFixed(4)+'&start='+year+'0101&end='+year+'1231&format=JSON';
}
type PowerFile={geometry?:{coordinates?:number[]};parameters?:Record<string,{units:string}>;properties?:{parameter?:Record<string,Record<string,number>>}};
export function powerMonths(input:Archive,raw:unknown,offset:number):Weather[]{
  const p=raw as PowerFile,values=p?.properties?.parameter;
  const [lon,lat]=p?.geometry?.coordinates??[];
  if(!values||!Number.isFinite(offset)||offset<0||offset>60)throw Error('Check the POWER file and temperature offset.');
  if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(input.longitude-lon)>.01||Math.abs(input.latitude-lat)>.01)
    throw Error('POWER coordinates do not match this site.');
  const global='ALLSKY_SFC_SW_DWN',diff='ALLSKY_SFC_SW_DIFF',temp='T2M_MAX';
  if(![global,diff].every(k=>p.parameters?.[k]?.units==='kW-hr/m^2/day')||p.parameters?.[temp]?.units!=='C')
    throw Error('Select POWER daily JSON with renewable energy units for irradiance and maximum air temperature.');
  const rnd=(n:number)=>Math.round(n*1000)/1000;
  return Array.from({length:12},(_,i)=>{
    const days=new Date(Date.UTC(input.year,i+1,0)).getUTCDate();
    let total=0,sky=0,t=0;
    for(let day=1;day<=days;day++){
      const key=String(input.year)+String(i+1).padStart(2,'0')+String(day).padStart(2,'0');
      const a=values[global]?.[key],b=values[diff]?.[key],c=values[temp]?.[key];
      if(![a,b,c].every(Number.isFinite)||a<0||a>16||b<0||b>a+.02||c< -80||c>65)
        throw Error('Incomplete or invalid historical observations for '+key+'. Choose a complete year.');
      total+=a;sky+=Math.min(a,b);t+=c;
    }
    if(t/days+offset>120||total/days>15)throw Error('Historical inputs exceed the simulation range.');
    return {ghi:rnd(total/days),diffuse:total?rnd(100*sky/total):100,cell:rnd(t/days+offset)};
  });
}
