import type {Circuit} from '../model';

// A wiring edit invalidates an old plan until the engineer reviews it.
export function optimizerPaths<T>(strings:Circuit[],centres:Map<string,T>,only=''){
  const nodes:{point:T;label:string;model:string}[]=[];
  const inputs:[T,T][]=[],outputs:[T,T][]=[];
  for(const s of strings){
    const plan=s.optimizers;
    if(!plan||only&&only!==s.id||plan.groups.flat().join('/')!==s.panels.join('/'))continue;
    let previous:T|undefined;
    plan.groups.forEach((g,i)=>{
      const point=centres.get(g[0]);
      if(!point){previous=undefined;return;}
      nodes.push({point,label:'OP'+(i+1),model:plan.model});
      const second=centres.get(g[1]);
      if(second)inputs.push([second,point]);
      if(previous)outputs.push([previous,point]);
      previous=point;
    });
  }
  return {nodes,inputs,outputs};
}
