import {useMemo,useState} from 'react';
import {cabinetPaths} from '../../../../api/src/drawings/plan-geometry';
import type {Drawing} from '../model';
import type {WallPick} from '../electrical/cabinets';
import {Workflow} from '../Workflow';
import {assembly,devices,recall,type Preset,type Layout} from './assembly';
import {endGaps} from './endGaps';
import {round} from './geometry';
import {cableSchedule} from '../studies/cableSchedule';

const key='solarcad.mounting.v1';
function stored():Preset[]{
  try{const list=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(list)?list:[];}catch{return [];}
}
function runs(d:Drawing,ids:string[]){
  const rows=new Map<string,{name:string;m:number}>();
  for(const r of cabinetPaths(d))if(ids.includes(r.inverter)||ids.includes(r.cabinet))
    rows.set(r.feed,{name:r.label,m:r.metres});
  const feeds=d.strings.filter(s=>s.inverter&&ids.includes(s.inverter));
  if(feeds.length)for(const r of cableSchedule(d).leads)if(feeds.some(s=>r.key.startsWith(s.id+'/')))
    rows.set(r.key,{name:r.name,m:r.actual});
  return rows;
}
export function Assembly({d,hit,selected,close,apply}:{d:Drawing;hit:WallPick;selected:string[];close:()=>void;apply:(next:Drawing,ids:string[])=>void}){
  const all=devices(d),initial=all.filter(x=>!x.locked&&selected.includes(x.id));
  const [row,setRow]=useState(initial.length?initial:all.filter(x=>!x.locked).slice(0,1));
  const [presets,save]=useState(stored),[name,rename]=useState(''),[notice,notify]=useState('');
  const [layout,set]=useState<Layout>({side:'centre',offset:hit.along,bottom:80,gap:30,align:'bottom'});
  const p=useMemo(()=>assembly(d,hit,row,layout),[d,hit,row,layout]);
  const cables=useMemo(()=>{
    if(p.errors.size||!row.length)return [];
    const ids=row.map(x=>x.id),before=runs(d,ids);
    return [...runs(p.next,ids)].map(([id,r])=>({...r,id,was:before.get(id)?.m}));
  },[p,d,row]);
  const field=(label:string,n:number,update:(value:number)=>void)=><label>{label}
    <input key={round(n)} type="number" step="any" defaultValue={round(n)} onBlur={e=>{
      if(e.target.value==='')e.target.value=String(round(n));
      else if(Number(e.target.value)!==round(n))update(Number(e.target.value));
    }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>;
  const scale=760/Math.max(1,p.length),h=Math.min(170,Math.max(70,p.ceiling*scale)),sy=h/Math.max(.1,p.ceiling);
  const patch=(values:Partial<Layout>)=>set({...layout,...values});
  return <Workflow title="Mount equipment" close={close} footer={<button className="primary"
    disabled={!row.length||!!p.errors.size} onClick={()=>apply(p.next,row.map(x=>x.id))}>Mount {row.length} selected</button>}>
    <div className="row"><strong>Wall face {hit.edge+1} · {round(p.length)} × {round(p.ceiling)} cm</strong>
      <button onClick={()=>patch({side:'centre',offset:p.length/2})}>Centre on wall</button>
      <button onClick={()=>patch({side:'centre',offset:hit.along})}>At click</button>
      {!!presets.length&&<select aria-label="Load assembly" value="" onChange={e=>{
        const item=presets[+e.target.value],match=recall(item.parts,all);
        if(match.missing.length){notify('Add or unlock '+match.missing.join(', ')+' first.');return;}
        setRow(match.row);set(item.layout.side==='centre'?{...item.layout,offset:p.length/2}:item.layout);notify('Loaded '+item.name);
      }}><option value="" disabled>Load assembly…</option>{presets.map((x,i)=><option key={i} value={i}>{x.name}</option>)}</select>}
    </div>
    <svg role="img" aria-label="Wall elevation preview" viewBox={'0 0 840 '+(h+55)}>
      <rect x="40" y="28" width="760" height={h} fill="#263e54" stroke="#7792a5"/>
      {[...p.others,...p.slots].map(x=>{
        const i=row.findIndex(y=>x.id===y.id),left=endGaps(p.face,x.width,x.along).left;
        const u=40+left*scale,v=28+h-(x.bottom+x.height-p.base)*sy;
        return <g key={x.id}><title>{x.name}</title>
          <rect x={u} y={v} width={Math.max(1,x.width*scale)} height={Math.max(1,x.height*sy)}
            stroke="#fff" fill={p.errors.has(x.id)?'#c64135':i<0?'#75889a':'#079c90'}/>
          {i>=0&&<text x={u+x.width*scale/2} y={v-4} textAnchor="middle" fill="white" fontSize="12">{i+1}</text>}</g>;
      })}
      <g fill="#94e6ed" fontSize="13"><text x={40} y={h+46}>Left {round(p.left)} cm</text>
        <text x={420} y={h+46} textAnchor="middle">Row {round(p.width)} cm</text>
        <text x={800} y={h+46} textAnchor="end">Right {round(p.right)} cm</text></g>
    </svg>
    <div className="row">{all.map(x=>{
      const n=row.findIndex(y=>y.id===x.id);
      return <label key={x.id}><input type="checkbox" disabled={x.locked} checked={n>=0}
        onChange={()=>setRow(n<0?[...row,x]:row.filter(y=>y.id!==x.id))}/>{n>=0?(n+1)+' · ':''}{x.name}{x.locked?' (locked)':''}</label>;
    })}</div>
    {!all.length&&<p>Add an inverter or a distribution board to the drawing first.</p>}
    <div className="fields">
      {field('Left (cm)',p.left,offset=>patch({side:'left',offset}))}
      {field('Right (cm)',p.right,offset=>patch({side:'right',offset}))}
      {field('Bottom (cm)',layout.bottom,bottom=>patch({bottom}))}
      {field('Top gap (cm)',p.top,top=>patch({bottom:p.ceiling-p.height-top}))}
      {field('Between (cm)',layout.gap,gap=>patch({gap}))}
      <label>Align<select value={layout.align} onChange={e=>patch({align:e.target.value as Layout['align']})}><option value="bottom">Bottoms</option><option value="top">Tops</option></select></label>
    </div>
    <p className="flow-hint">Gaps use the outside edges of the row, facing the wall. Bottom is measured from the wall base. Enter or Tab updates the preview.</p>
    {!!p.others.length&&<label>Position beside<select value="" onChange={e=>{
      const [id,side]=e.target.value.split('/'),x=p.others.find(x=>x.id===id)!;
      const left=endGaps(p.face,x.width,x.along).left;
      patch({side:'left',offset:side==='left'?left-layout.gap-p.width:left+x.width+layout.gap,bottom:x.bottom-p.base,align:'bottom'});
    }}><option disabled value="">Use current gap…</option>{p.others.flatMap(x=>['left','right'].map(s=>
      <option key={x.id+s} value={x.id+'/'+s}>{s} of {x.name}</option>))}</select></label>}
    {row.map((x,i)=>{
      const edit=(part:Partial<typeof x>)=>setRow(row.map(y=>y.id===x.id?{...y,...part}:y));
      return <div className="row" key={x.id}><b>{i+1} · {x.name}</b>
        {i>0&&<button className="order" onClick={()=>{const copy=[...row];copy.splice(i,1);copy.splice(i-1,0,x);setRow(copy);}}>← Move left</button>}
        <span>{x.width} × {x.height} × {x.depth} cm</span>
        {x.role==='Inverter'?<small>{d.equipment?.cabinet?'Catalog':'Default size'} · Surface</small>:<>
          <select aria-label={x.name+' installation'} value={x.flush?'Flush':'Surface'} onChange={e=>edit({flush:e.target.value==='Flush'})}><option>Surface</option><option>Flush</option></select>
          <details><summary>Size</summary><div className="fields">{(['width','height','depth'] as const).map(k=>
            <div key={k}>{field(k+' (cm)',x[k],v=>edit({[k]:v}))}</div>)}</div></details></>}
      </div>;
    })}
    {row.some(x=>x.flush)&&<p className="warn">Check recess depth and wall construction before installation.</p>}
    {!!p.errors.size&&<p role="alert" className="warn">{[...new Set(p.errors.values())].join(' ')}</p>}
    {!!cables.length&&<details open><summary>{cables.length} connected cables · manual bends retained</summary>
      <small>Board runs use plan distances. String leads include drops. Check clearances after moving.</small>
      {cables.map(r=><div key={r.id}>{r.name} · {r.was?.toFixed(2)} → {r.m.toFixed(2)} m</div>)}</details>}
    <div className="row"><input aria-label="Assembly name" value={name} placeholder="Name this assembly" maxLength={50} onChange={e=>rename(e.target.value)}/>
      <button disabled={!name.trim()||!row.length||!!p.errors.size} onClick={()=>{
        const item={name:name.trim(),layout,parts:row.map(({role,width,height,depth,flush})=>({role,width,height,depth,flush}))};
        const list=[item,...presets.filter(x=>x.name!==item.name)].slice(0,30);
        try{localStorage.setItem(key,JSON.stringify(list));save(list);notify('Saved '+item.name+' on this browser.');rename('');}
        catch{notify('Browser storage is unavailable.');}
      }}>Save assembly</button><small>Reuse with matching devices in other projects.</small></div>
    {notice&&<p role="status">{notice}</p>}
  </Workflow>;
}
