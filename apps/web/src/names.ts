export const isLink=(value:string)=>/^https?:\/\//i.test(value.trim());
export function cleanLabel(value:string|null|undefined,fallback:string){
  const v=value?.trim();
  return !v||isLink(v)||/^(null|undefined)$/i.test(v)?fallback:v;
}
export function siteLabel(value:string,project:string){
  if(!isLink(value))return cleanLabel(value,project);
  try{
    const place=new URL(value).pathname.match(/\/place\/([^/]+)/)?.[1];
    if(place){
      const decoded=decodeURIComponent(place.replaceAll('+',' ')).replace(/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,3}\s*/i,'').trim();
      if(decoded&&!decoded.includes('%'))return decoded;
    }
  }catch{}
  return project+' site';
}
