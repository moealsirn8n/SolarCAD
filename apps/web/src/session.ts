export type Membership={org:string;workspace:string;organization:string;name:string;kind:string;color:string;role:string;review?:boolean;owner:boolean;manage:boolean;write:boolean};
export type Account={id:string;email:string;name:string;active:string;org:string;mfa:boolean;workspaces:Membership[]};
export const active=(account:Account)=>account.workspaces.find(w=>w.workspace===account.active&&w.org===account.org)!;
let scope='';
export function bindWorkspace(id:string){scope=id;}
let refreshing:Promise<boolean>|undefined;
async function renew(){
  const work=async()=>{
    if((await fetch('/api/v1/auth/me')).ok)return true;
    return (await fetch('/api/v1/auth/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).ok;
  };
  return navigator.locks?navigator.locks.request('solarcad-renew',work):work();
}
export async function scopedFetch(input:RequestInfo|URL,init?:RequestInit){
  const request=new Request(input,init);
  if(scope)request.headers.set('X-Workspace-Id',scope);
  const res=await fetch(request.clone());
  if(res.status!==401)return res;
  refreshing??=renew().finally(()=>refreshing=undefined);
  if(await refreshing)return fetch(request);
  return res;
}
export class RequestError extends Error{
  constructor(message:string,readonly status:number){super(message);}
}
export async function call<T=Record<string,string>>(path:string,body?:unknown):Promise<T>{
  const send=['login','logout','register','request-link','verify','reset'].includes(path.split('/')[1])?fetch:scopedFetch;
  const res=await send('/api/v1/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await res.json().catch(()=>{
    const message=res.status===504?'The server took too long to respond. Please try again.':
      res.status>=500?'SolarCAD is temporarily unavailable. Please try again.':'Unexpected server response. Please try again.';
    throw new RequestError(message,res.status);
  });
  if(!res.ok)throw new RequestError(result?.error?.message??'Request failed',res.status);
  return result;
}
export async function logout(){
  await call('auth/logout',{});
  location.assign('/login');
}
