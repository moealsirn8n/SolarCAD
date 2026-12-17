import {add,mul,sub,v,type Module3D,type Scene,type Solid,type V} from '../../../../api/src/drawings/solar';

export type MountView='Solid'|'Transparent'|'Supports only'|'Panels only';
export const memberColor={
  rail:'#d1dee9',clamp:'#eef3f6',post:'#93aabd',plate:'#637e93',beam:'#a2bccc',brace:'#80a6b8'
};
export type Member={kind:keyof typeof memberColor;a:V;b:V;width:number};
export const maxMembers=18;
const mix=(a:V,b:V,t:number)=>add(a,mul(sub(b,a),t));

type Bay={first:Module3D;last:Module3D;carrier:boolean;next?:Module3D};

// A contiguous run on a single raised frame shares the supports under its rails.
// Keep rows separate at changes in tilt, surface, setback gaps or elevation.
export function mountBays(model:Scene,kinds:Map<string,string>){
  const bays=new Map<string,Bay>();
  const rows=new Map<string,Module3D[]>();
  for(const p of model.panels){
    const kind=kinds.get(p.mount??'');
    if(kind!=='Carport'&&kind!=='Ground mount')continue;
    const key=[p.mount,p.surface,p.tilt,p.azimuth,p.top[0].y.toFixed(3),p.top[3].y.toFixed(3)].join('/');
    if(!rows.has(key))rows.set(key,[]);
    rows.get(key)!.push(p);
  }
  for(const row of rows.values()){
    row.sort((a,b)=>a.center.x-b.center.x);
    let start=0;
    for(let i=0;i<row.length;i++){
      const p=row[i],q=row[i+1],gap=q&&q.top[0].x-p.top[1].x;
      const connected=q&&gap>=-.001&&gap<=.5&&Math.abs(q.top[0].z-p.top[1].z)<.015;
      if(connected&&q.top[1].x-row[start].top[0].x<=3.8)continue;
      for(let j=start;j<=i;j++){
        bays.set(row[j].id,{first:row[start],last:p,carrier:j===Math.floor((start+i)/2),
          next:j<i||connected?row[j+1]:undefined});
      }
      start=i+1;
    }
  }
  return bays;
}

// Display geometry in metres. Only the existing site model determines tilt,
// deck elevation, mounting height and solar calculations.
export function mountGeometry(p:Module3D,kind?:string,face?:Solid,bay?:Bay){
  const members:Member[]=[];
  function member(kind:Member['kind'],a:V,b:V,width:number){
    members.push({kind,a,b,width});
  }
  const carport=kind==='Carport',raised=carport||kind==='Ground mount';
  const up=face?.normal??v(0,0,1),origin=face?.top[0]??v(0,0,0);
  const contact=(q:V)=>v(q.x,q.y,Math.max(0,origin.z-
    (up.x*(q.x-origin.x)+up.y*(q.y-origin.y))/Math.max(1e-6,up.z)));
  // A very low frame has less space beneath the 45 mm panel body.
  const room=Math.max(.005,Math.min(...p.top.map((q,i)=>q.z-p.feet[i].z))-.045);
  const railWidth=Math.min(.044,room*.65),depth=.045+railWidth/2;
  const rows=[.21,.79].map(t=>{
    const a=mix(p.top[0],p.top[3],t),b=mix(p.top[1],p.top[2],t);
    const edge=(u:number)=>add(mix(a,b,u),mul(p.normal,-depth));
    member('rail',edge(.015),edge(.985),railWidth);
    for(const u of [.016,.984]){
      const start=edge(u);
      member('clamp',start,add(start,mul(p.normal,depth+.012)),.047);
    }
    if(bay?.next){
      const next=mix(bay.next.top[0],bay.next.top[3],t);
      member('rail',edge(.985),add(next,mul(bay.next.normal,-depth)),railWidth);
    }
    if(bay&&!bay.carrier)return [];
    const span=(u:number)=>bay?add(mix(mix(bay.first.top[0],bay.first.top[3],t),
      mix(bay.last.top[1],bay.last.top[2],t),u),mul(p.normal,-depth)):edge(u);
    const legs=(raised?[.5]:[.1,.9]).map(u=>{
      const top=span(u),foot=contact(top);
      member('plate',foot,add(foot,mul(up,Math.min(room*.32,raised?.04:.022))),carport?.26:raised?.19:.12);
      member('post',foot,top,carport?.11:raised?.078:.042);
      if(raised&&top.z-foot.z>.15){
        const joint=mix(foot,top,carport?.79:.6);
        for(const end of [.1,.9])member('brace',joint,span(end),carport?.054:.039);
      }
      return {foot,top};
    });
    return legs;
  });
  rows[0].forEach((a,i)=>{
    const b=rows[1][i];
    member('beam',a.top,b.top,Math.min(room*.65,carport?.087:raised?.058:.034));
    const [high,low]=a.top.z-a.foot.z>b.top.z-b.foot.z?[a,b]:[b,a];
    if(high.top.z-high.foot.z>.28){
      member('brace',mix(high.foot,high.top,carport?.72:.16),low.top,carport?.055:.032);
    }
  });
  return members;
}
