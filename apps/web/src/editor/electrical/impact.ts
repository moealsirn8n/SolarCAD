import type {Model} from '../../../../api/src/catalog';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {networkError,newEngineering} from '../../../../api/src/drawings/topology';
import type {FitOptions} from '../layout/moduleFit';
import type {Drawing} from '../model';
import {kw,sizing} from '../sizing';
import {replacePrimary} from './replacement';

export function checkDrawing(d:Drawing){
  const sized=sizing(d);
  const {range}=sized;
  const {ac,findings,routes,strings}=electricalReport(d,sized);
  const dc=kw(d.panels,d);
  const drops=routes.flatMap(r=>r.applied?[r.applied.percent]:[]);
  const limits=findings.filter(f=>f.level==='Limit').length;
  const missing=findings.filter(f=>f.level==='Missing').length;
  const trackers=d.equipment?.trackers??2;
  const metrics={
    'Array · kWp':+dc.toFixed(3),
    'Inverters · kW AC':ac.acKw,
    'DC / AC':ac.acKw?(dc/ac.acKw).toFixed(2):'—',
    'MPPTs / inputs per inverter':trackers+' / '+(d.equipment?.mpptInputs?.reduce((a,b)=>a+b,0)??trackers),
    'Primary modules per string':range?range.min+'–'+range.max+(range.thermal?' · thermal':' · STC'):'—',
    'Connected strings':strings.filter(r=>r.inv>=0&&r.n>0).length+' / '+strings.length,
    'Max applied DC drop':drops.length?Math.max(...drops).toFixed(2)+'%':'—',
    'Limit / missing / review':[limits,missing,findings.length-limits-missing].join(' / ')
  };
  return {metrics,limits,missing,issues:findings.map(f=>f.level+' · '+f.text)};
}

export function previewReplacement(d:Drawing,module?:Model,inverter?:Model,options:FitOptions={}){
  try{
    const candidate=replacePrimary(d,module,inverter,options);
    const next={...candidate,engineering:candidate.engineering??newEngineering()};
    const problem=networkError(next);
    if(problem)return {problem};
    return {next,check:checkDrawing(next)};
  }catch(e){return {problem:(e as Error).message};}
}

export type Screening=ReturnType<typeof checkDrawing>;
export type Replacement=ReturnType<typeof previewReplacement>;
