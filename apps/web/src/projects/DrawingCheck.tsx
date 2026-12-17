import {useMemo,useState} from 'react';
import type {Model} from '../../../api/src/catalog';
import {pinOf} from '../../../api/src/projects/catalog-links';
import {call} from '../session';
import {checkDrawing,previewReplacement} from '../editor/electrical/impact';
import {ImpactTable} from '../editor/electrical/ImpactTable';
import {useResource,useSnapshot} from './snapshots';
import type {Index} from './Projects';

const projects=()=>call<Index>('projects');
export default function DrawingCheck({models}:{models:Model[]}){
  const data=useResource('projects',projects);
  const [id,select]=useState('');
  const [filter,hide]=useState(false);
  const choices=data?.designs.filter(d=>!d.archived);
  const design=choices?.find(d=>d.id===id);
  const drawing=useSnapshot(id,design?.version??0);
  const checks=useMemo(()=>drawing&&({
    base:checkDrawing(drawing),
    options:models.map(m=>({name:pinOf(m).label+' · R'+m.version,
      result:previewReplacement(drawing,m.data.kind==='module'?m:undefined,m.data.kind==='inverter'?m:undefined,{expand:false})}))
  }),[drawing,models]);
  if(!choices)return <p>{data===null?'Drawing list unavailable.':'Loading drawings…'}</p>;
  if(!choices.length)return <p>Save a drawing to screen replacements.</p>;
  const visible=checks?.options.filter(o=>!filter||o.result.check?.limits===0);
  return <section>
    <div className="bar"><label>Check against drawing<select value={id} onChange={e=>select(e.target.value)}>
      <option value="">Select a saved drawing</option>
      {choices.map(d=>{
        const site=data?.sites.find(s=>s.id===d.site);
        const project=data?.projects.find(p=>p.id===site?.project);
        return <option key={d.id} value={d.id}>{[project?.data.name,site?.data.name,d.name+' · v'+d.version].filter(Boolean).join(' / ')}</option>;
      })}
    </select></label>
    {drawing&&<label className="inline"><input type="checkbox" checked={filter} onChange={e=>hide(e.target.checked)}/> Hide blocked models and limit violations</label>}
    </div>
    {design&&(checks?<><p>Screening v{design.version} with the existing roof. No changes saved. <a href={'/designs/'+id+'/layout'}>Open designer</a></p>
      {visible?.length?<ImpactTable base={checks.base} options={visible}/>:<p>No models match this filter.</p>}</>:<p>{drawing===null?'Revision unavailable.':'Checking drawing…'}</p>)}
  </section>;
}
