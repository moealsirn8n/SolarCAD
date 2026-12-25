import {uid,type Drawing,type Panel} from '../model';
import {expand} from './cad';

export function panelGroups(d:Drawing){
  const members=new Map<string,string[]>();
  for(const p of d.panels)if(p.group){
    if(!members.has(p.group))members.set(p.group,[]);
    members.get(p.group)!.push(p.id);
  }
  return Array.from(members,([id,ids],i)=>({id,ids,name:d.groupNames?.[id]??'Group '+(i+1)}));
}

// Grouping is independent of physical mounting and circuit order. A merge includes whole groups.
export function groupPanels(d:Drawing,items:Panel[],join:boolean){
  const ids=new Set(expand(d,items.map(p=>p.id)));
  const members=d.panels.filter(p=>ids.has(p.id));
  if(!members.length||members.some(p=>p.locked)||join&&members.length<2)return d;
  const names={...d.groupNames};
  for(const p of members)if(p.group)delete names[p.group];
  const group=join?uid():undefined;
  if(group){
    const taken=new Set(panelGroups(d).map(g=>g.name));
    let n=1;
    while(taken.has('Group '+n))n++;
    names[group]='Group '+n;
  }
  return {...d,groupNames:names,panels:d.panels.map(p=>ids.has(p.id)?{...p,group}:p)};
}

/** Remove just the clicked member, preserving electrical and mounting IDs. */
export function leavePanelGroup(d:Drawing,item:Panel){
  if(!item.group)return d;
  const members=d.panels.filter(p=>p.group===item.group);
  if(members.some(p=>p.locked))return d;
  const dissolve=members.length<=2;
  const groupNames={...d.groupNames};
  if(dissolve)delete groupNames[item.group];
  return {...d,groupNames,panels:d.panels.map(p=>
    p.id===item.id||dissolve&&p.group===item.group?{...p,group:undefined}:p)};
}
