import type {Screening,Replacement} from './impact';

export function ImpactTable({base,options}:{base:Screening;options:{name:string;result:Replacement}[]}){
  const rows=Object.keys(base.metrics) as (keyof Screening['metrics'])[];
  const before=new Set(base.issues);
  return <>
    <div style={{overflowX:'auto'}}><table aria-label="Engineering comparison">
      <thead><tr><th>SC-E1</th><th>Current</th>{options.map(o=><th key={o.name}>{o.name}</th>)}</tr></thead>
      <tbody>{rows.map(k=><tr key={k}><th>{k}</th><td>{base.metrics[k]}</td>
        {options.map(({name,result:{check}})=><td key={name}>{!check?'—':check.metrics[k]===base.metrics[k]?check.metrics[k]:<strong>{check.metrics[k]}</strong>}</td>)}</tr>)}</tbody>
    </table></div>
    {options.map(({name,result:{check,problem}})=>{
      if(!check)return <p key={name}>{name} · {problem}</p>;
      const after=new Set(check.issues);
      const added=check.issues.filter(x=>!before.has(x)),removed=base.issues.filter(x=>!after.has(x));
      return <details key={name}>
        <summary>{name} · {added.length} new · {removed.length} cleared · {check.issues.length} total findings</summary>
        {added.map((x,i)=><div key={'a'+i}>New · {x}</div>)}
        {removed.map((x,i)=><div key={'r'+i}>Cleared · {x}</div>)}
        {check.issues.filter(x=>before.has(x)).map((x,i)=><div key={i}>{x}</div>)}
      </details>;
    })}
    <small>Preliminary screening only. Individually assigned modules stay in place. Review limits and missing inputs before use.</small>
  </>;
}
