import {evidenceTopics,type PackageInfo,type ReviewDetails} from '../../../../api/src/exports/options';

type Props={info:PackageInfo;value:ReviewDetails;previous?:ReviewDetails;notes:string[];upper:number;elevations:boolean;
  change:(v:ReviewDetails)=>void;checks?:()=>void;locked:boolean};
const topics=Object.keys(evidenceTopics) as (keyof typeof evidenceTopics)[];
export function ReviewPackage({info,value,previous,change,notes,checks,upper,elevations,locked}:Props){
  const {version,blockers,missing,warnings,openComments,changes,files}=info;
  const patch=(next:Partial<ReviewDetails>)=>change({...value,...next});
  return <div className="package" aria-label="Package preview" role="region">
    <div className="package-heading">
      <div><small>DOCUMENT CONTROL　/　V{version}</small><h2>Review package</h2></div>
      <span>Preliminary</span>
    </div>
    <div className="package-check">
      <div><b>{info.reached} / {info.inverters}</b>to {info.boundary}</div>
      <div data-alert={!!blockers}><b>{blockers}</b>limits exceeded</div>
      <div><b>{missing}</b>not verified</div>
      <div><b>{warnings}</b>warnings</div>
      <div><b>{openComments}</b>open comments</div>
    </div>
    {(blockers>0||missing>0||warnings>0)&&<p className="package-warning">{blockers?'Resolve the electrical limits before issue.':'Check the outstanding items before issue.'} {checks&&<button onClick={checks}>Open validation</button>}</p>}
    <p>{info.previous?'Changes since v'+info.previous+' · '+(changes.join(', ')||'No drawing changes'):'First available revision'}</p>
    <h3>Included in the ZIP</h3>
    <div className="package-files">
      <div><b>00</b> Revision and evidence register</div>
      <div><b>01</b> Main roof{upper?' + '+upper+' levels':''}{elevations?', elevations':''}, cable routes</div>
      <div><b>02</b> Saved SLD and circuit sheets</div>
      <div><b>03</b> Calculation report and findings</div>
      <div><b>04</b> Excel schedules and quantities</div>
      <div><b>05</b> CAD layout and file checksums</div>
    </div>
    <fieldset disabled={locked}>
      <label>Review stage<select value={value.stage} onChange={ev=>patch({stage:ev.target.value as ReviewDetails['stage']})}>
        <option value="Design">Design review</option><option value="Inspection">Inspection preparation</option>
      </select></label>
      <label>Document reference<input maxLength={100} value={value.reference??''} placeholder="Optional" onChange={ev=>patch({reference:ev.target.value})}/></label>
      <label>Prepared by<input maxLength={100} value={value.prepared??''} placeholder="Optional" onChange={ev=>patch({prepared:ev.target.value})}/></label>
    </fieldset>
    <details open={value.stage==='Inspection'||undefined}>
      <summary>Evidence references · {value.records.length} of {topics.length}</summary>
      <p>Record document numbers, revisions or reasons an item does not apply. A reference does not include a file or confirm approval.</p>
      {previous&&<button disabled={locked} onClick={()=>patch({records:previous.records,prepared:previous.prepared,reference:previous.reference})}>Reuse references from v{version}</button>}
      <fieldset disabled={locked}>{topics.map(topic=><label key={topic}>{evidenceTopics[topic]}<input maxLength={180}
        value={value.records.find(x=>x.topic===topic)?.reference??''} placeholder="No reference"
        onChange={ev=>{
          const reference=ev.target.value;
          const records=value.records.filter(x=>x.topic!==topic);
          patch({records:reference.trim()?[...records,{topic,reference}]:records});
        }}/></label>)}</fieldset>
    </details>
    <details open={!!files.length}><summary>Include source files · {value.evidence.length} selected</summary>
      <p>Only selected files will be copied. Available files belong to this site or a pinned equipment revision. Check their dates and contents for v{version}.</p>
      {files.map(f=>{
        const checked=value.evidence.some(x=>x.id===f.id);
        return <label key={f.id} className="package-source">
          <input type="checkbox" checked={checked} disabled={locked||!checked&&value.evidence.length>=10}
            onChange={()=>patch({evidence:checked?value.evidence.filter(x=>x.id!==f.id):[...value.evidence,{id:f.id,sha:f.sha}]})}/>
          <span>{f.name}<small>{f.scope} · {f.created.slice(0,10)} · {f.sha.slice(0,10)}</small></span>
        </label>;
      })}
      {!files.length&&<p>No linked files available. Add a site file or equipment datasheet first.</p>}
      {!!files.length&&<small>Select up to 10 files within the export size limit.</small>}
    </details>
    {notes.map(note=><p key={note}>{note}</p>)}
    <p>For engineering review only. No authority submission, certification or external sharing takes place.</p>
  </div>;
}
