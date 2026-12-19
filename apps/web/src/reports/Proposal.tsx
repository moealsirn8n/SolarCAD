import {useEffect,useRef,useState} from 'react';
import type {Presentation} from '../../../api/src/drawings/presentation';
import {RoofPreview} from '../editor/revisions/Presentation';
import type {Preview,Table} from './export';

const format=(v:Table['rows'][number][number])=>typeof v==='number'?v.toLocaleString('en-GB',{maximumFractionDigits:4}):v??'—';

export function ReportTable({section:s}:{section:Table}){
  return <section><h3>{s.title}</h3><div className="scroll"><table>
    <thead><tr>{s.heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{s.rows.map((row,i)=><tr key={i}>{row.map((v,k)=><td key={k}>{format(v)}</td>)}</tr>)}</tbody></table></div>
    {!s.rows.length&&<small>No matching records.</small>}</section>;
}

export function ProposalPlan({view}:{view:Presentation}){
  return <div className="proposal-plan"><RoofPreview view={view}/>
    <div>{[[view.dc,'kWp DC'],[view.ac,'kW AC'],[view.modules,view.modules===1?'module':'modules'],[view.inverters.length,view.inverters.length===1?'inverter':'inverters']].map(([v,k])=>
      <div key={k}><b>{format(v)}</b> {k}</div>)}</div>
  </div>;
}

function MonthlyChart({section}:{section:Table}){
  const max=Math.max(...section.rows.map(r=>Number(r[1])));
  return <div className="proposal-chart" aria-hidden="true">
    {section.rows.map(([month,value])=><div key={String(month)}>
      <i style={{height:(max?100*Number(value)/max:0)+'%'}}/><small>{month}</small></div>)}
  </div>;
}

export function ProposalSlides({view,report,logo,close}:{view:Presentation;report:Preview;logo:string;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),body=useRef<HTMLDivElement>(null);
  const [slide,show]=useState(0);
  const section=report.sections[slide-1];
  const last=report.sections.length;
  function step(next:number){
    show(Math.max(0,Math.min(last,next)));
    body.current?.scrollTo(0,0);
  }
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="proposal-slides" ref={ref} aria-label="Customer presentation" onCancel={close} onKeyDown={e=>{
    if(e.key==='ArrowRight')step(slide+1);
    if(e.key==='ArrowLeft')step(slide-1);
  }}>
    <header>{logo&&<img src={logo} alt="Report logo"/>}<strong>{report.title} · v{view.version}</strong>
      <button onClick={close}>Exit presentation</button></header>
    <div ref={body} className="proposal-body" aria-live="polite">
      <p>{report.subtitle}</p>
      {section?<>{section.title==='Monthly production'&&<MonthlyChart section={section}/>}<ReportTable section={section}/></>:
        <ProposalPlan view={view}/>}
      <p>{report.note}</p>
    </div>
    <footer><button disabled={!slide} onClick={()=>step(slide-1)}>Previous</button>
      <span>{slide+1} / {last+1}</span><button disabled={slide===last} onClick={()=>step(slide+1)}>Next</button></footer>
  </dialog>;
}
