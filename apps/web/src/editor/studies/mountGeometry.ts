import {add,mul,sub,v,planeHeight,type Module3D,type Scene,type Solid,type V} from '../../../../api/src/drawings/solar';

export type MountView='Solid'|'Transparent'|'Supports only'|'Panels only'|'Wiring only';
export const memberColor={
  rail:'#d1dee9',clamp:'#eef3f6',post:'#93aabd',plate:'#637e93',beam:'#a2bccc',brace:'#80a6b8'
};
export type Member={kind:keyof typeof memberColor;a:V;b:V;width:number;depth?:number;wall?:number};
export const maxMembers=22;
const mix=(a:V,b:V,t:number)=>add(a,mul(sub(b,a),t));

type Post=import('../../../../api/src/drawings/validation').PostLayout['posts'][number];
type Bay={custom?:{post:Post;u:number;t:number}[];first:Module3D;last:Module3D;carrier:boolean;next?:Module3D;above?:Module3D;below?:Module3D};

// A contiguous run on a single raised frame shares the supports under its rails.
// Keep rows separate at changes in tilt, surface, setback gaps or elevation.
export function mountBays(model:Scene,kinds:Map<string,string>){
  const bays=new Map<string,Bay>();
  const rows=new Map<string,Module3D[]>();
  const horizontal=new Map<string,Module3D[]>(),vertical=new Map<string,Module3D[]>();
  for(const p of model.panels){
    if(p.table){
      bays.set(p.id,{first:p,last:p,carrier:true});
      const {x,y,w,h}=p.table;
      const row=[p.mount,y.toFixed(4),h.toFixed(4)].join('/');
      const col=[p.mount,x.toFixed(4),w.toFixed(4)].join('/');
      if(!horizontal.has(row))horizontal.set(row,[]);
      if(!vertical.has(col))vertical.set(col,[]);
      horizontal.get(row)!.push(p);vertical.get(col)!.push(p);
      continue;
    }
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
  // Connect matching edges in plan coordinates, before the common rotation.
  for(const run of horizontal.values()){
    run.sort((a,b)=>a.table!.x-b.table!.x);
    run.forEach((p,i)=>{
      const q=run[i+1];
      if(q&&q.table!.x-p.table!.x-p.table!.w<=.8)bays.get(p.id)!.next=q;
    });
  }
  for(const run of vertical.values()){
    run.sort((a,b)=>a.table!.y-b.table!.y);
    run.forEach((p,i)=>{
      const q=run[i+1];
      if(q&&q.table!.y-p.table!.y-p.table!.h<=.8){
        bays.get(p.id)!.below=q;
        bays.get(q.id)!.above=p;
      }
    });
  }
  // Attach each user post to one panel, using the unprojected array bounds.
  // The same local basis works for gaps and for any of the four downhill edges.
  const tables=new Map<string,Module3D[]>();
  for(const p of model.panels)if(p.mount&&p.table?.layout){
    if(!tables.has(p.mount))tables.set(p.mount,[]);
    tables.get(p.mount)!.push(p);
  }
  for(const panels of tables.values()){
    const cells=panels.map(p=>p.table!);
    const left=Math.min(...cells.map(c=>c.x)),top=Math.min(...cells.map(c=>c.y));
    const w=Math.max(...cells.map(c=>c.x+c.w))-left,h=Math.max(...cells.map(c=>c.y+c.h))-top;
    for(const post of cells[0].layout!.posts){
      const x=left+w*post.x,y=top+h*post.y;
      let best=Infinity,index=0;
      cells.forEach((c,i)=>{
        const dist=Math.max(c.x-x,0,x-c.x-c.w)**2+Math.max(c.y-y,0,y-c.y-c.h)**2;
        if(dist<best){best=dist;index=i;}
      });
      const c=cells[index],bay=bays.get(panels[index].id)!;
      (bay.custom??=[]).push({post,u:(x-c.x)/c.w,t:(y-c.y)/c.h});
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
  const up=face?.normal??v(0,0,1);
  const contact=(q:V)=>v(q.x,q.y,face?planeHeight(face,q):p.feet[0].z);
  // A very low frame has less space beneath the 45 mm panel body.
  const room=Math.max(.005,(p.table?.clearance??Math.min(...p.top.map((q,i)=>q.z-p.feet[i].z)))-.045);
  const railWidth=Math.min(.044,room*.65),depth=.045+railWidth/2;
  const rows=[.21,.79].map(t=>{
    const a=mix(p.top[0],p.top[3],t),b=mix(p.top[1],p.top[2],t);
    const edge=(u:number)=>add(mix(a,b,u),mul(p.normal,-depth));
    member('rail',edge(.015),edge(.985),railWidth);
    for(const u of [.016,.984]){
      const start=edge(u);
      member('clamp',start,add(start,mul(p.normal,depth+.012)),.047);
    }
    if(p.table)return [];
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
  if(p.table){
    // A common rafter follows each aligned column through all rows. The last
    // column also carries the outer edge. Posts stop at the sloping rafter.
    const at=(m:Module3D,u:number,t:number)=>add(mix(mix(m.top[0],m.top[1],u),mix(m.top[3],m.top[2],u),t),mul(p.normal,-depth));
    const right=bay?.next;
    if(right)for(const t of [.21,.79])member('rail',at(p,.985,t),at(right,.015,t),railWidth);
    const beam=Math.min(room*.65,carport?.087:raised?.068:.048);
    for(const u of right?[.1]:[.1,.9]){
      const start=at(p,u,.21),end=at(p,u,.79);
      member('beam',start,end,beam);
      if(bay?.below)member('beam',end,at(bay.below,u,.21),beam);
      if(p.table.layout)continue;
      const positions=bay?.above&&bay.below?[.5]:bay?.above?[.79]:bay?.below?[.21]:[.21,.79];
      for(const t of positions){
        const top=at(p,u,t),foot=contact(top);
        if(top.z<=foot.z)continue;
        member('plate',foot,add(foot,mul(up,Math.min(room*.32,.035))),carport?.26:raised?.19:.12);
        member('post',foot,top,carport?.11:raised?.078:.046);
        if(top.z-foot.z>.48)member('brace',mix(foot,top,.78),t>.5?start:end,carport?.054:.032);
      }
    }
    for(const {post,u,t} of bay?.custom??[]){
      const top=at(p,u,t),foot=contact(top);
      const width=post.widthMm/1000,section=post.depthMm/1000;
      const plate=Math.max(width,section)+.1;
      member('plate',foot,add(foot,mul(up,Math.min(room*.32,.035))),plate);
      members.push({kind:'post',a:foot,b:top,width,depth:section,wall:(post.wallMm??0)/1000});
      const rail=at(p,u,t<.5 ? .21 : .79);
      member('beam',top,rail,beam);
      if(top.z-foot.z>.48)member('brace',mix(foot,top,.78),rail,carport?.054:.032);
    }
    return members;
  }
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
