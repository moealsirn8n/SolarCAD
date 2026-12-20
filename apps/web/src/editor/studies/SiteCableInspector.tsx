import {inverterName} from '../../../../api/src/drawings/inverterName';
import {useMemo} from 'react';
import {longestSection} from '../electrical/cablePaths';
import {TrayEditor} from '../electrical/TrayEditor';
import {CableSection} from '../electrical/CableSection';
import {CableSpacing} from '../electrical/CableSpacing';
import PassageControls from './PassageControls';
import {RouteLengths} from './RouteLengths';
import {siteRuns} from './siteWiring';
import {matches,span,editPath,routeDrawing} from './cableDrag';
import type {DragProps} from './dragSite';

type Props=Pick<DragProps,'drawing'|'model'|'circuit'|'choice'|'pick'|'change'|'spacing'|'message'>&{passage:string;editPassage:(key:string)=>void};

export default function SiteCableInspector({drawing:d,model,circuit,choice,pick,change,spacing,message,passage,editPassage}:Props){
  const all=useMemo(()=>siteRuns(d,model),[d,model]);
  const runs=circuit?all.filter(r=>r.id===circuit):all;
  const names=new Map(d.strings.map(s=>[s.id,s.name]));
  const slot=choice?runs.findIndex(r=>matches(r,choice)):-1;
  const run=runs[slot];
  const count=run?run.path.length-(run.link?1:2):0;
  const index=Math.min(choice?.index??0,count-1);
  function select(i:number,index?:number){
    if(passage.startsWith('earth/'))editPassage('');
    const r=runs[i];
    pick(r?{id:r.id,pole:r.pole,from:r.link?.from,index:index??r.shared?.index??longestSection(r.path,r.path.length-(r.link?1:2)),pinned:true}:undefined);
  }
  function apply(points:typeof run.path){
    try{change(routeDrawing(d,run,points));}
    catch(error){message((error as Error).message);}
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
    <PassageControls spacing={spacing.cm} spatial d={d} active={passage} select={editPassage} current={choice} only={circuit} change={change}/>
    {run&&choice&&!passage.startsWith('earth/')&&<>
      <label className="sun-check"><input type="checkbox" checked={!!choice.pinned} onChange={e=>pick({...choice,pinned:e.target.checked})}/>Only pick this cable</label>
      {connection&&<small>{connection.inverter?inverterName(d,connection.inverter)+' · MPPT '+connection.mppt+' · Port '+(connection.port??1):'Unassigned string'}</small>}
      <small>{run.link?(run.tray?'Cable tray · Between structures':'Panel link · Under modules'):run.tray?'Cable tray · To inverter':'Direct inverter lead'}</small>
      <RouteLengths slack={d.installationSlack?.dc} run={run} runs={all} index={index}/>
      {run.tray&&<TrayEditor d={d} run={{stringId:run.id,pole:run.pole,...run.link}} path={span(run)} sourcePath={editPath(run,index)} index={index} change={change}
        pick={i=>select(slot,i)}/>}
      {!run.shared&&<CableSection plan={run.plan} limit={run.link?32:64} key={slot} path={editPath(run,index)} visible={span(run)} count={count} spacing={spacing.cm}
        neighbors={all.filter(r=>r!==run&&(run.link||!r.link)).map(r=>({
          key:r.id+'/'+(r.link?.from??r.pole),name:labels.get(r)!,path:span(r)
        }))} index={index} select={index=>select(slot,index)} apply={apply}/>}
    </>}
    <CableSpacing spacing={spacing} only={run?.id??circuit}/>
    <small>{run?.shared?'Drag any tray section to move its cables.':run?'Double-click a section to break it here. Drag each part separately.':'Click a cable or choose one above to reach overlapping runs.'} Socket connections stay fixed.</small>
  </div>;
}
