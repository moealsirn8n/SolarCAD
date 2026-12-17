import {useMemo} from 'react';
import {longestSection} from '../electrical/cablePaths';
import {CableSection} from '../electrical/CableSection';
import {CableSpacing} from '../electrical/CableSpacing';
import {siteRuns} from './siteWiring';
import {matches,span,editPath} from './cableDrag';
import type {DragProps} from './dragSite';

type Props=Pick<DragProps,'drawing'|'model'|'circuit'|'choice'|'pick'|'change'|'spacing'|'message'>;

export default function SiteCableInspector({drawing:d,model,circuit,choice,pick,change,spacing,message}:Props){
  const all=useMemo(()=>siteRuns(d,model),[d,model]);
  const runs=circuit?all.filter(r=>r.id===circuit):all;
  const names=new Map(d.strings.map(s=>[s.id,s.name]));
  const slot=choice?runs.findIndex(r=>matches(r,choice)):-1;
  const run=runs[slot];
  const count=run?run.path.length-(run.link?1:2):0;
  const index=Math.min(choice?.index??0,count-1);
  function select(i:number,index?:number){
    const r=runs[i];
    pick(r?{id:r.id,pole:r.pole,from:r.link?.from,index:index??longestSection(r.path,r.path.length-(r.link?1:2)),pinned:true}:undefined);
  }
  function apply(points:typeof run.path){
    const {id,pole,link}=run;
    if(points.length>(link?32:64)||points.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000)){
      message('This position would exceed the drawing limits.');
      return;
    }
    const strings=d.strings.map(s=>s.id!==id?s:link?
      {...s,jumpers:[...s.jumpers?.filter(j=>j.from!==link.from)??[],{...link,points}]}:{...s,[pole]:points});
    change({...d,strings});
  }
  const connection=d.strings.find(s=>s.id===run?.id);
  const numbers=new Map<string,number>();
  const labels=new Map(all.map(r=>{
    const num=(numbers.get(r.id)??0)+1;
    if(r.link)numbers.set(r.id,num);
    return [r,names.get(r.id)+' · '+(r.link?'Link '+num:r.pole==='positive'?'Positive +':'Negative −')];
  }));
  return <div className="site-cables">
    <label>DC cable<select aria-label="DC cable" value={slot} onChange={e=>select(+e.target.value)}>
      <option value={-1}>Pick any cable on site</option>
      {runs.map((r,i)=><option key={i} value={i}>{labels.get(r)}</option>)}
    </select></label>
    {run&&choice&&<>
      <label className="sun-check"><input type="checkbox" checked={!!choice.pinned} onChange={e=>pick({...choice,pinned:e.target.checked})}/>Only pick this cable</label>
      {connection&&<small>{connection.inverter?'INV-'+(1+d.inverters.findIndex(v=>v.id===connection.inverter))+' · MPPT '+connection.mppt+' · Port '+(connection.port??1):'Unassigned string'}</small>}
      <CableSection key={slot} path={editPath(run,index)} visible={span(run)} count={count} spacing={spacing.cm}
        neighbors={all.filter(r=>r!==run&&(run.link||!r.link)).map(r=>({
          key:r.id+'/'+(r.link?.from??r.pole),name:labels.get(r)!,path:span(r)
        }))} index={index} select={index=>select(slot,index)} apply={apply}/>
    </>}
    <CableSpacing spacing={spacing} only={run?.id??circuit}/>
    <small>{run?'Drag the highlighted section or set its position in the plan.':'Click a cable or choose one above to reach overlapping runs.'} Socket connections stay fixed.</small>
  </div>;
}
