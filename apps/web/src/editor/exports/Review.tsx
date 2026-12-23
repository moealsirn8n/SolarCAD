import {useMemo,useState} from 'react';
import {ConnectionTotals} from '../electrical/Capacity';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {resolve} from '../../../../api/src/drawings/plan-geometry';
import {quantities} from '../../../../api/src/exports/installation';
import {layoutChecks,type Drawing} from '../model';
import {cableChecks,mountChecks} from '../validation/siteChecks';
import {cableReport,cableSchedule} from '../studies/cableSchedule';
import {PlanOverlay} from '../revisions/Overlay';

export function reviewSource(d:Drawing){
  const report=electricalReport(d);
  const items=quantities(d,report);
  const issues=[...layoutChecks(d),...mountChecks(d),...cableChecks(d),...report.findings].map(r=>r.text);
  for(const dim of d.dimensions??[])if(resolve(d,dim).broken)issues.push(dim.kind+' · Broken anchor');
  for(const row of items)if(row.quantity===null)issues.push(row.item+' · '+row.source);
  if(!d.panels.length)issues.push('No panels on this revision.');
  if(d.engineering?.boards?.some(b=>!b.mount))issues.push('Only mounted boards have wall elevations.');
  if(d.inverters.length&&(!d.equipment?.cabinet?.widthMm||!d.equipment.cabinet.heightMm||!d.equipment.cabinet.depthMm))
    issues.push('Inverter elevations use one or more reference dimensions.');
  return {capacity:report.capacity,blocked:report.findings.some(f=>f.level==='Limit'),items,issues:[...new Set(issues)]};
}
function CableLengths({d}:{d:Drawing}){
  const report=useMemo(()=>cableReport(cableSchedule(d),d.installationSlack??{dc:0,earth:0}),[d]);
  return <><p>3D cable lengths include the drawing’s slack allowance. Compare with the engineering routes above. Do not add these totals together.</p>
    <table><thead><tr><th>Cable</th><th>Runs</th><th>Routed</th><th>With slack</th></tr></thead>
      <tbody>{report.groups.map((g,i)=><tr key={i}><td>{g.area} mm² · {g.color}</td><td>{g.count}</td><td>{g.actual.toFixed(2)} m</td><td>{g.required.toFixed(2)} m</td></tr>)}</tbody>
    </table>{!report.list.length&&<p>No 3D cable routes.</p>}</>;
}
const pages=['Source plan','Review findings','Bill of quantities'] as const;
export type ReviewPage=typeof pages[number];
export function Review({d,version,notes,openChecks,start='Source plan'}:{start?:ReviewPage;d:Drawing;version:number;notes:string[];openChecks?:()=>void}){
  const [page,choose]=useState<ReviewPage>(start);
  const {capacity,blocked,items,issues}=useMemo(()=>reviewSource(d),[d]);
  const warnings=[...notes,...issues];
  return <section className="output-review" aria-label="Export readiness">
    <div className="output-tabs">{pages.map(t=>
      <button key={t} aria-pressed={page===t} onClick={()=>choose(t)}>{t}{t==='Review findings'?' ('+warnings.length+')':''}</button>)}</div>
    <div className="output-readiness" data-review={!!warnings.length}>
      <strong>Export readiness · v{version}{blocked?' · Blocked for issue · Draft only':''}</strong><ConnectionTotals c={capacity}/>
      <p>{warnings[0]??'No issues detected by these checks. Verify the saved design before issue.'}</p>
      {warnings.length>1&&page!=='Review findings'&&<button onClick={()=>choose('Review findings')}>Review all {warnings.length} items</button>}
    </div>
    {page==='Source plan'?<><PlanOverlay after={d}/><p>Generate a file and choose Preview to inspect the finished pages.</p></>:
    page==='Review findings'?<>
      {openChecks&&<button onClick={openChecks}>Open Validation</button>}
      {warnings.slice(1).map((text,i)=><p className="export-finding" key={i}>{text}</p>)}
    </>:<>
      <h3>Bill of quantities · {items.length} items</h3>
      <p>Included in Bill of materials on PDF and Excel. Model estimates describe the displayed supports. Verify hardware and cutting allowances before ordering.</p>
      <table><thead><tr><th>Item</th><th>Quantity</th><th>Basis</th><th>Source</th></tr></thead>
        <tbody>{items.map((r,i)=><tr key={i}><td>{r.item}</td><td>{r.quantity===null?'Missing':r.quantity+' '+r.unit}</td><td>{r.basis}</td><td>{r.source}</td></tr>)}</tbody>
      </table>
      <h3>3D cable cross-check</h3><CableLengths d={d}/>
    </>}
  </section>;
}
