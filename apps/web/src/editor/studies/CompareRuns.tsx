import {useEffect,useState} from 'react';
import type {Run} from '../../../../api/src/drawings/yield';
import {buildScene} from '../../../../api/src/drawings/solar';
import {call} from '../../session';
import type {Drawing} from '../model';
import {PlanOverlay} from '../revisions/Overlay';

type Snapshot={drawing:Drawing};
export function levelSummary(d:Drawing){
  const m=buildScene(d);
  const rows=new Map<string,{name:string;n:number;tilt:number;watts:number}>();
  for(const p of m.panels){
    const key=[p.surface,p.tilt].join('/');
    const row=rows.get(key)??{name:m.solids.find(s=>s.id===p.surface)?.name??'Main roof',n:0,tilt:p.tilt,watts:0};
    row.n++;row.watts+=p.watts;
    rows.set(key,row);
  }
  return [...rows.values()];
}
export function CompareRuns({id,a,b,same}:{id:string;a:Run;b:Run;same:boolean}){
  const [plans,show]=useState<{view:Drawing;levels:ReturnType<typeof levelSummary>}[]>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    const load=async(v:number)=>{
      const r=await call<Snapshot>('drawings/'+id+'/revisions/'+v);
      return {view:r.drawing,levels:levelSummary(r.drawing)};
    };
    const first=load(a.version);
    Promise.all([first,b.version===a.version?first:load(b.version)]).then(rows=>{if(live)show(rows);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[a.version,b.version,id]);
  return <section className="run-comparison" aria-label="Layout comparison">
    <strong>Layouts and roof levels</strong> · {a.result.ac>b.result.ac?'+':''}{(a.result.ac-b.result.ac).toFixed(1)} kWh AC vs {b.name}
    <p>{a.version===b.version?'Both runs use the same saved drawing. ':''}{same?'Simulation inputs match.':'Simulation inputs differ. Check weather, losses and AC limits when comparing output.'}</p>
    {failed?<p>Could not load saved layouts.</p>:!plans?<p>Loading layouts…</p>:<div>{[a,b].map((r,i)=><article key={r.id}>
      <strong>{r.name} · v{r.version}</strong>
      <PlanOverlay after={plans[i].view}/>
      <b>{r.result.ac.toFixed(1)} kWh AC</b> · {r.result.shadeLoss.toFixed(1)} kWh DC shade loss
      <p>{r.inputs.obstacles?'Includes obstacles':'Excludes obstacles'} · {r.inputs.loss}% other loss · {r.inputs.ac} kW AC limit</p>
      <table><thead><tr><th>Roof</th><th>Tilt</th><th>Panels</th><th>kWp</th></tr></thead>
        <tbody>{plans[i].levels.map((l,j)=><tr key={j}><td>{l.name}</td><td>{+l.tilt.toFixed(2)}°</td><td>{l.n}</td><td>{+(l.watts/1000).toFixed(3)}</td></tr>)}</tbody>
      </table>
    </article>)}</div>}
  </section>;
}
