import {wallEdges,roofAt,type Solid} from './solar';

export type Opening={edge:number;alongM:number;heightM:number};
export type Sleeve={id:string;holeMm:number;sleeveMm:number;reverse:boolean};
export type WallPassage={sleeve?:Sleeve;owner:string;wallId:string;occurrence:number;entry:Opening;exit:Opening};
export type Side=ReturnType<typeof wallEdges>[number];
export const passageKey=(p:WallPassage)=>[p.owner,p.wallId,p.entry.edge,p.exit.edge,p.occurrence].join('|');
export const roundM=(n:number)=>Math.round(n*1000)/1000;

// Wall dimensions are local to the exposed face. Raising the whole building
// moves rooftop openings with it, while ground-level openings stay at grade.
export function openingFrame(solids:Solid[],wall:Solid,side:Side,alongM:number){
  const {a,b,length,normal}=side,t=alongM/length;
  const x=a.x+t*(b.x-a.x),y=a.y+t*(b.y-a.y),top=a.z+t*(b.z-a.z);
  const base=Math.max(wall.base,roofAt(solids,{x:x+normal.x*.012,y:y+normal.y*.012,z:0}).z);
  return {x,y,base,top,maxHeight:Math.floor((top-base)*1000+1e-6)/1000};
}

export type EarthRoute={feed:string;points?:{x:number;y:number}[];trayId?:string;reverse?:boolean};
export type CableFit={anchors?:{structure:string;u:number;v:number}[];order?:string[];routes?:EarthRoute[];area:4|6;earthArea:4|6;od4:number;od6:number;earthOD:number;wall:number;gap:number;fill:number;inverter?:string};
type EarthSite={cableFit?:CableFit;structures?:{id:string}[];inverters?:{id:string}[]};
export function earthFrames<T extends {id:string}>(d:{structures?:T[];cableFit?:CableFit}){
  const map=new Map(d.structures?.map(s=>[s.id,s]));
  const list:T[]=[];
  for(const id of d.cableFit?.order??[]){
    const frame=map.get(id);
    if(frame){list.push(frame);map.delete(id);}
  }
  return list.concat([...map.values()]);
}
export function earthSlots(d:EarthSite,id:string){
  return d.cableFit?.routes?.filter(r=>r.trayId===id)??[];
}
export function earthIssue(d:EarthSite&{cableTrays?:{id:string;widthMm:number;members:unknown[]}[]}){
  const frames=new Set(d.structures?.map(s=>s.id));
  for(const a of d.cableFit?.anchors??[])if(!frames.delete(a.structure))return 'Choose one earth point per existing structure.';
  const routes=d.cableFit?.routes??[],feeds=new Set(earthLinks(d).map(l=>l.feed));
  for(const r of routes){
    if(!feeds.delete(r.feed))return 'Check the earth route endpoints.';
    if(!r.trayId)continue;
    const t=d.cableTrays?.find(t=>t.id===r.trayId);
    if(!t)return 'Select an existing cable tray.';
    const width=20+30*(t.members.length+2*Math.ceil(earthSlots(d,t.id).length/2));
    if(t.widthMm<width)return 'Widen the tray to at least '+width+' mm for the earth lane.';
  }
}
export function earthLinks(d:EarthSite){
  const inv=d.cableFit?.inverter,frames=earthFrames(d);
  if(!inv||!d.inverters?.some(i=>i.id===inv))return [];
  return frames.map((s,i)=>({feed:'earth/'+s.id+'/'+(frames[i+1]?.id??inv),index:i}));
}
export const jacketPalette={
  Red:'#ef4444',Black:'#101113',Blue:'#388bff',Brown:'#ad6944',Grey:'#94a3b8',White:'#f8fafc',
  Orange:'#ff902e',Yellow:'#facc15',Green:'#00bc62','Green / yellow':'#00bc62',Purple:'#b084ff',Pink:'#fa80ad'
} as const;
export type CableSpec={key:string;area?:number;color?:string;od?:number};
export function specKeys(d:Parameters<typeof passageOwners>[0],feeds:string[]){
  const keys=passageOwners(d,[]);
  for(const t of d.cableTrays??[])keys.delete('tray/'+t.id);
  for(const feed of feeds)if(!feed.startsWith('ac/')){
    keys.add('feed/'+feed+'/positive');keys.add('feed/'+feed+'/negative');
  }
  return keys;
}

export function passageOwners(d:EarthSite & {strings:{id:string;panels:string[];inverter:string|null}[];cableTrays?:{id:string}[]},feeds:string[]){
  const owners=new Set([...feeds,...earthLinks(d).map(l=>l.feed)].map(f=>'feed/'+f));
  for(const t of d.cableTrays??[])owners.add('tray/'+t.id);
  for(const s of d.strings){
    if(s.inverter&&s.panels.length){
      owners.add(s.id+'/positive');
      owners.add(s.id+'/negative');
    }
    for(let i=1;i<s.panels.length;i++)owners.add(s.id+'/'+s.panels[i-1]+'/'+s.panels[i]);
  }
  return owners;
}

export function aligned(p:WallPassage,reverse:boolean){
  return reverse?{entry:p.exit,exit:p.entry}:{entry:p.entry,exit:p.exit};
}
export function passageIssue(passes:WallPassage[],solids:Solid[],owners:Set<string>){
  const seen=new Set<string>(),groups=new Map<string,WallPassage>();
  if(passes.length>400)return 'This drawing supports up to 400 custom wall crossings.';
  for(const p of passes){
    const wall=solids.find(s=>s.id===p.wallId);
    if(!owners.has(p.owner)||!wall||!['Deck','Roof face','Parapet'].includes(wall.kind))
      return 'Choose an existing cable and wall.';
    const key=passageKey(p);
    if(seen.has(key))return 'Duplicate cable crossing.';
    seen.add(key);
    if((p.entry.edge===p.exit.edge)===(wall.kind==='Parapet'))return 'Check the entry and exit sides of the wall.';
    const sleeve=p.sleeve;
    if(sleeve){
      if(sleeve.sleeveMm>sleeve.holeMm)return 'The sleeve diameter cannot exceed the hole diameter.';
      const first=groups.get(sleeve.id);
      if(first?.sleeve){
        const ref=aligned(first,first.sleeve.reverse!==sleeve.reverse);
        if(first.wallId!==p.wallId||first.sleeve.holeMm!==sleeve.holeMm||first.sleeve.sleeveMm!==sleeve.sleeveMm||
          (['entry','exit'] as const).some(k=>ref[k].edge!==p[k].edge||ref[k].heightM!==p[k].heightM||ref[k].alongM!==p[k].alongM))
          return 'Cables in one sleeve must use the same wall openings and diameters.';
      }else groups.set(sleeve.id,p);
    }
    const sides=wallEdges(wall);
    const radius=(sleeve?.holeMm??0)/2000;
    for(const end of [p.entry,p.exit]){
      const edge=sides[end.edge];
      if(!edge||end.alongM<radius-1e-7||end.alongM+radius>edge.length+1e-7||end.heightM<radius-1e-7||
        end.heightM+radius>openingFrame(solids,wall,edge,end.alongM).maxHeight+1e-7)
        return 'A cable opening would be outside its wall. Move or reset the wall crossing first.';
    }
  }
}
