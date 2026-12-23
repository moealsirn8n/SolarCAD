import type {Capacity} from '../../../../api/src/drawings/capacity';

const kw=(v:number)=>Number(v.toFixed(3)).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
export function ConnectionTotals({c}:{c:Capacity}){
  return <p className="connection-totals">
    Installed <b>{kw(c.installedDc)} kWp</b> · Connected <b>{kw(c.connectedDc)} kWp</b> ({c.completion.toFixed(1)}%) ·
    Disconnected strings {kw(c.disconnectedDc)} kWp · Unassigned {kw(c.unassignedDc)} kWp ·
    AC {kw(c.installedAc)} kW installed / {kw(c.connectedAc)} kW on connected inverters ·
    DC/AC {c.installedRatio?.toFixed(3)??'—'} installed / {c.connectedRatio?.toFixed(3)??'—'} connected
  </p>;
}

export function CapacityBar({c,locate,open}:{c:Capacity;locate:(ids:string[])=>void;open:()=>void}){
  return <div className="capacity-bar" role="group" aria-label="Electrical capacity">
    <button onClick={open} title="Review DC and AC capacity, ratios and limits">Installed {c.installedDc.toFixed(3)} kWp · Connected {kw(c.connectedDc)} kWp · {c.completion.toFixed(1)}%</button>
    {!!c.loose.length&&<button className="unwired" onClick={()=>locate(c.loose)} title={kw(c.disconnectedDc)+' kWp · Highlight panels in disconnected strings'}>{c.loose.length} disconnected</button>}
    {!!c.free.length&&<button className="unwired" onClick={()=>locate(c.free)} title={kw(c.unassignedDc)+' kWp · Highlight unassigned panels'}>{c.free.length} unassigned</button>}
  </div>;
}
