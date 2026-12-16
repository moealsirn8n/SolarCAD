import type {CadEntry} from '../../../../api/src/drawings/geometry';
import type {Drawing} from '../model';

// Record the affected sets in the same snapshot as the geometry. Undo restores both.
export function recordEdit(d:Drawing,next:Drawing){
  const entries:CadEntry[]=[];
  const time=Date.now();
  function diff(action:CadEntry['action'],a:{id:string}[]=[],b:{id:string}[]=[]){
    if(a===b)return;
    const before=new Map(a.map(item=>[item.id,item]));
    let added=0,modified=0;
    for(const item of b){
      const original=before.get(item.id);
      if(!original)added++;
      else if(original!==item&&JSON.stringify(original)!==JSON.stringify(item))modified++;
      before.delete(item.id);
    }
    const removed=before.size;
    if(added+removed+modified)entries.push({time,action,added,removed,modified});
  }
  diff('Panel layout',d.panels,next.panels);
  diff('Equipment',d.inverters,next.inverters);
  diff('Structures',d.structures,next.structures);
  diff('Strings',d.strings,next.strings);
  diff('Dimensions',d.dimensions,next.dimensions);
  diff('Layers',d.layers,next.layers);
  if(d.groupNames!==next.groupNames)entries.push({time,action:'Groups',added:0,removed:0,modified:1});
  if(d.roof!==next.roof){
    const n=entries.length;
    diff('Site geometry',d.roof.regions,next.roof.regions);
    if(n===entries.length)entries.push({time,action:'Site geometry',added:0,removed:0,modified:1});
  }
  return entries.length?{...next,cadHistory:[...d.cadHistory??[],...entries].slice(-60)}:next;
}
