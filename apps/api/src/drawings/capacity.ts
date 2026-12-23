import {reference} from './ratings';
import type {validateSave} from './validation';
type Plant=Pick<ReturnType<typeof validateSave>['drawing'],'panels'|'strings'|'inverters'|'ratings'>;

// Connectivity here ends at the inverter PV input. Validation determines suitability.
export function capacity(d:Plant){
  const rated=d.ratings??reference;
  const hosts=new Set(d.inverters.map(i=>i.id)),active=new Set<string>();
  const wired=new Set<string>(),assigned=new Set<string>();
  for(const s of d.strings){
    const on=!!s.inverter&&hosts.has(s.inverter);
    if(on&&s.panels.length)active.add(s.inverter!);
    for(const id of s.panels){assigned.add(id);if(on)wired.add(id);}
  }
  let connected=0,disconnected=0,unassigned=0;
  const free:string[]=[],loose:string[]=[];
  for(const p of d.panels){
    const watts=p.variant?.watts??rated.watts;
    if(wired.has(p.id))connected+=watts;
    else if(assigned.has(p.id)){loose.push(p.id);disconnected+=watts;}
    else{free.push(p.id);unassigned+=watts;}
  }
  const total=connected+disconnected+unassigned,ac=d.inverters.length*rated.acKw,loaded=active.size*rated.acKw;
  return {installedDc:total/1000,connectedDc:connected/1000,disconnectedDc:disconnected/1000,unassignedDc:unassigned/1000,
    installedAc:ac,connectedAc:loaded,connectedInverters:active.size,connectedCount:wired.size,
    installedRatio:ac?total/1000/ac:undefined,connectedRatio:loaded?connected/1000/loaded:undefined,
    completion:total?100*connected/total:0,free,loose};
}
export type Capacity=ReturnType<typeof capacity>;
