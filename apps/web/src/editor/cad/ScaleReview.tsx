import {useEffect,useRef} from 'react';
import {metres,type calibration} from './planCalibration';
import {unitCm,type Unit,type Dimension} from './planDimensions';
import type {useDimensionReader} from './useDimensionReader';

type Reader=ReturnType<typeof useDimensionReader>;
type Check=ReturnType<typeof calibration>;
const label=(line:Dimension)=>line.value+' '+line.unit+' · '+(Math.abs(line.a.x-line.b.x)>Math.abs(line.a.y-line.b.y)?'horizontal':'vertical');

// Show the source label at a readable size, independently of page zoom and edits.
function PrintedLabel({line,page}:{line:Dimension;page:HTMLCanvasElement}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const {axis,center,width,height}=line.label;
    const ctx=ref.current!.getContext('2d')!;
    const factor=Math.min(38/height,420/width);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,460,78);
    ctx.translate(230,39);
    ctx.scale(factor,factor);
    ctx.rotate(-Math.atan2(axis.y,axis.x));
    ctx.drawImage(page,-center.x,-center.y);
  },[page,line]);
  return <canvas ref={ref} width={460} height={78} aria-label="Original dimension label"/>;
}

function confidence(line:Dimension){
  if(!line.explicit||line.score<.5*Math.sqrt(line.pixels))return 'Low confidence · verify units and endpoints';
  return line.source==='Image'?'Image estimate · verify digits':'High confidence · verify against page';
}

export function DimensionChecks({lines,scale}:{lines:Dimension[];scale:number}){
  if(!lines.length||!scale)return null;
  const checks=lines.map(line=>{
    const printed=line.value*unitCm[line.unit],measured=line.pixels*scale;
    return {line,printed,measured,delta:100*(measured/printed-1)};
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  const count=checks.filter(v=>Math.abs(v.delta)>1).length;
  return <details className="rp-list" open={count>0}>
    <summary className={count?'rp-warning':''}>Printed dimensions · {count?count+' differ by over 1%':lines.length+' within 1%'}</summary>
    {checks.map(({line,printed,measured,delta},i)=><div key={i} className={Math.abs(delta)>1?'rp-warning':''}>
      {metres(printed)} printed · {metres(measured)} measured ({delta.toFixed(1)}%)<br/>
      <small>{confidence(line)}</small>
    </div>)}
  </details>;
}

export function ScaleReview({reader,result,manual,page}:{reader:Reader;result:Check;manual:()=>void;page:HTMLCanvasElement}){
  const {pair,lines,update,select}=reader;
  const delta=result.measured-reader.check;
  return <>
    <p>These lines set the scale. Drag endpoints or correct the units here. Next, review each side of the roof.</p>
    {pair.map(({line,text,unit},i)=>{
      const title=i?'C – D':'A – B';
      return <div className="rp-reference" key={title}>
        <span><b>{title}</b> {i?'Check':'Reference'} <small>{line.source==='PDF'?'PDF text':'Image recognition'}</small></span>
        {lines.length>2&&<select aria-label={title+' detected line'} value={lines.indexOf(line)} onChange={e=>select(i,lines[Number(e.target.value)])}>
          {lines.map((v,k)=><option key={k} value={k} disabled={v===pair[1-i].line}>{label(v)}</option>)}
        </select>}
        <small className={confidence(line).startsWith('High')?'':'rp-warning'}>{confidence(line)}</small>
        <PrintedLabel line={line} page={page}/>
        <div><input aria-label={title+' length'} type="number" min="0" step="any" value={text} onChange={e=>update(i,{text:e.target.value})}/>
          <select aria-label={title+' units'} value={unit} onChange={e=>update(i,{unit:e.target.value as Unit})}>
            <option>m</option><option>cm</option><option>mm</option>
          </select></div>
      </div>;
    })}
    {pair.some(p=>!p.line.explicit)&&<small>Check assumed units for unmarked lengths. Below 100 defaults to m, 100 or more to mm.</small>}
    <div className="rp-result" role="status">
      <span>Plan scale <b>{result.scale?(10*result.scale).toFixed(3)+' mm/px':'—'}</b></span>
      <span>Measured C – D <b>{result.scale?metres(result.measured):'—'}</b></span>
      {reader.check>0&&<span>Difference <b>{(delta*10).toFixed(1)} mm · {(result.error*100).toFixed(2)}%</b></span>}
      {result.valid?<strong>Scale agrees within 1%</strong>:<span className="rp-warning">
        {!result.scale||!(reader.check>0)?'Enter two positive distances up to 1,000 m.':!result.independent?'Use two lines in different directions.':'Check values, units and endpoints. The scale must agree within 1%.'}</span>}
    </div>
    <div className="rp-pair"><button onClick={reader.reset}>Reset lines</button><button onClick={manual}>Set manually</button></div>
  </>;
}

export function DimensionHints({reader,use,restore}:{reader:Reader;use:(line:Dimension)=>void;restore:()=>void}){
  if(reader.reading)return <small role="status">Reading dimensions… You can also click points to calibrate manually.</small>;
  return <>
    {reader.pair.length===2?<button onClick={restore}>Review detected scale</button>:
      <small>No matching pair of dimensions found. Use two known distances to set the scale.</small>}
    {reader.lines.length>0&&<label>Use a detected distance
      <select value="" onChange={e=>{if(e.target.value)use(reader.lines[Number(e.target.value)]);}}>
        <option value="">Choose a line…</option>
        {reader.lines.map((line,i)=><option value={i} key={i}>{label(line)}</option>)}
      </select>
    </label>}
  </>;
}
