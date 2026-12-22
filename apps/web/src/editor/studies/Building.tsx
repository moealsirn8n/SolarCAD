import {inverterName} from '../../../../api/src/drawings/inverterName';
import {localRoof} from '../../../../api/src/drawings/rotation';
import {buildingIssue,mainOutline,placementIssue} from '../../../../api/src/drawings/geometry';
import {followRoofWalls} from '../cad/roofWalls';
import {WallMountEditor} from './WallMount';
import {useState} from 'react';
import {uid,dimensions,type Drawing} from '../model';
import {equipmentTargets} from './assets3d';
import {readMesh,type EquipmentModel} from '../../../../api/src/drawings/equipment-model';

type Props={d:Drawing;change:(d:Drawing)=>boolean;disabled:boolean};
function Models({d,change,disabled}:Props){
  const items=equipmentTargets(d);
  const [selected,pick]=useState(''),[error,fail]=useState('');
  const target=items.find(v=>v.key===selected)??items[0];
  const entries=d.models??[],model=entries.find(v=>v.key===target?.key);
  function save(key:string,next?:EquipmentModel){
    const models=entries.filter(m=>m.key!==key);
    if(next)models.push(next);
    if(models.length>6||models.reduce((n,m)=>n+m.data.length,0)>1400000)return fail('The drawing can hold six meshes up to 1 MB combined.');
    if(change({...d,models}))fail('');
  }
  return <fieldset disabled={disabled}>
    <h3>Manufacturer models</h3>
    <p>Use the manufacturer’s binary STL with Z up and at most 10,000 triangles. Geometry replaces the matching cabinet in this drawing. Electrical ratings and cable anchor points stay fixed.</p>
    {!target?<small>Place equipment in Electrical Design first.</small>:<>
    <label>3D equipment<select value={target.key} onChange={e=>{pick(e.target.value);fail('');}}>
      {items.map(t=><option key={t.key} value={t.key}>{t.name} · {t.ids.length}</option>)}
    </select></label>
    <form key={target.key+(model?.file??'')} onSubmit={async e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget),file=form.get('mesh') as File;
      try{
        if(!file.size||file.size>500084)throw Error('Choose a binary STL with up to 10,000 triangles.');
        const bytes=new Uint8Array(await file.arrayBuffer());
        let text='';
        for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const next:EquipmentModel={key:target.key,file:file.name.slice(-160),unit:form.get('units')==='mm'?'mm':'m',turn:0,data:btoa(text)};
        readMesh(next);save(target.key,next);
      }catch(err){fail((err as Error).message);}
    }}>
      <label>Model units<select name="units"><option value="mm">Millimetres</option><option value="m">Metres</option></select></label>
      <label>Binary STL<input name="mesh" type="file" accept=".stl" required/></label>
      <button>{model?'Replace model':'Attach model'}</button>
    </form>
    {model?<><p>{model.file} · {model.turn*90}°</p><div className="sun-actions">
      <button onClick={()=>save(model.key,{...model,turn:(model.turn+1)%4})}>Rotate 90°</button>
      <button onClick={()=>save(model.key)}>Remove model</button></div></>:<p>Using an illustrative cabinet.</p>}
    </>}
    {entries.filter(m=>!items.some(t=>t.key===m.key)).map(m=><p key={m.key}>Unused · {m.file} <button onClick={()=>save(m.key)}>Remove</button></p>)}
    {error&&<p role="alert">{error}</p>}
  </fieldset>;
}

export function Building(p:Props&{previewMount:import('./WallMount').PreviewMount}){
  const {d,change,disabled}=p,roof=d.roof,regions=roof.regions??[],faces=regions.filter(r=>r.kind==='Roof face');
  const base=roof.buildingHeightM??.45;
  const [error,fail]=useState('');
  const [selected,choose]=useState('');
  const face=faces.find(r=>r.id===selected);
  const [device,setDevice]=useState('');
  const inv=d.inverters.find(i=>i.id===device)??d.inverters[0];
  const separate=selected==='new-building'||!!face?.detached;
  const xs=face?.points.map(p=>p.x)??[],ys=face?.points.map(p=>p.y)??[];
  const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];
  const left=Math.max(...mainOutline(roof).map(v=>v.x),...faces.flatMap(f=>f.points.map(v=>v.x)))/100+2;
  const apply=(patch:Partial<typeof roof>)=>{
    const updated={...roof,...patch},issue=buildingIssue(updated);
    if(face?.detached&&d.panels.some(p=>{
      const rect={...p,...dimensions(p)};
      const frame=d.structures?.find(s=>s.id===p.structureId)??rect;
      return !placementIssue(localRoof(roof,frame),rect)&&placementIssue(localRoof(updated,frame),rect)==='boundary';
    })){
      fail('Move or remove the panels on this building first.');
      return false;
    }
    fail(issue??'');
    if(issue)return false;
    try{return change({...d,roof:face?followRoofWalls(roof,updated,face.id):updated});}
    catch(e){fail((e as Error).message);return false;}
  };
  return <>
    <h3>Building &amp; roof levels</h3>
    <fieldset disabled={disabled}>
      <form key={base} onSubmit={e=>{
        e.preventDefault();apply({buildingHeightM:Number(new FormData(e.currentTarget).get('height'))});
      }}>
        <label>Building height (m)<input type="number" step=".001" name="height" defaultValue={base} required min="0" max="1000"/></label>
        <button>Set building height</button>
      </form>
      <p>Ground to main roof · {base} m. Levels rise from this roof. Separate buildings start at ground.</p>
      <div className="sun-pair"><button type="button" onClick={()=>{choose('new-building');fail('');}}>New building</button>
        <button type="button" onClick={()=>{choose('');fail('');}}>New roof level</button></div>
      <label>Roof level<select value={face?.id??(separate?'new-building':'')} onChange={e=>{choose(e.target.value);fail('');}}>
        <option value="">+ New rectangular level</option>
        <option value="new-building">+ New separate building</option>
        {faces.map(f=><option key={f.id} value={f.id}>{f.name} · {+((f.detached?0:base)+f.height/100).toFixed(3)} m{f.detached?' · Building':''}</option>)}
      </select></label>
      <form key={selected+JSON.stringify(face)}  onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget),value=(k:string)=>Number(data.get(k));
        const x=value('x')*100,y=value('y')*100,w=value('width')*100,h=value('depth')*100;
        const name=String(data.get('name')).trim();
        if(!name)return fail('Enter a roof level name.');
        if((!face&&regions.length>=60)||x+w>10000||y+h>10000)return fail('Check the level extent and the limit of 60 regions.');
        const detached=separate;
        const edited=face?.detached&&[x,y,w,h].some((n,i)=>Math.abs(n-bounds[i])>.00001);
        const polygon=edited?face.points.map(p=>({x:x+(p.x-bounds[0])*w/bounds[2],y:y+(p.y-bounds[1])*h/bounds[3]})):face?.points;
        const next={...face,detached:detached||undefined,id:face?.id??uid(),name,kind:'Roof face' as const,height:value('offset')*100,margin:face?.margin??(detached?roof.setback:0),
          tilt:value('pitch'),azimuth:value('bearing'),points:polygon??[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]};
        if(apply({regions:face?regions.map(r=>r===face?next:r):[...regions,next]})){choose(next.id);fail('');}
      }}>
        {face&&!separate&&<button type="button" onClick={()=>{
          apply({regions:regions.map(r=>r===face?{...r,detached:true}:r)});
        }}>Convert to separate building</button>}
        {separate&&<small>Independent height above ground. Position the footprint outside other buildings. X grows right and Y grows down.</small>}
        <label>{separate?'Building name':'Level name'}<input name="name" maxLength={60} required defaultValue={face?.name??(separate?'Building '+(faces.filter(f=>f.detached).length+2):'Roof '+(faces.length+1))}/></label>
        {(!face||separate)&&<div className="sun-pair">{(['x','y','width','depth'] as const).map((key,j)=><label key={key}>{['X','Y','Width','Depth'][j]} (m)
          <input name={key} type="number" step=".001" min={j<2?-100:.01} max="100" required defaultValue={face?+(bounds[j]/100).toFixed(3):(separate?[+left.toFixed(3),0,roof.width/100,roof.height/100]:[0,0,roof.width/200,roof.height/200])[j]}/></label>)}</div>}
        <label>{separate?'Height above ground (m)':'Low edge above deck (m)'}<input name="offset" type="number" step=".001" min="0" max="100" required defaultValue={face?face.height/100:separate?6:1}/></label>
        <div className="sun-pair"><label>Pitch (°)<input name="pitch" type="number" min="0" step="any" max="89" required defaultValue={face?.tilt??0}/></label>
        <label>Azimuth (°)<input name="bearing" type="number" min="0" step="any" max="360" required defaultValue={face?.azimuth??180}/></label></div>
        <div className="sun-actions"><button className="sun-primary">{separate?(face?'Update building':'Add building'):(face?'Update level':'Add level')}</button>
        {face&&<button type="button" onClick={()=>{
          if(confirm(face.detached?'Delete this building?':'Remove this roof face and lower its equipment onto the surface below?')&&
          apply({regions:regions.filter(r=>r!==face)}))choose('');}}>{separate?'Delete building':'Delete level'}</button>}</div>
      </form>
      <small>For a custom building, draw a roof face outside the main roof in 2D, select it here and convert it to a separate building.</small>
      {error&&<p role="alert">{error}</p>}
    </fieldset>
    {inv&&<><label>Inverter to mount<select value={inv.id} onChange={e=>setDevice(e.target.value)}>
      {d.inverters.map((v,i)=><option value={v.id} key={v.id}>{inverterName(d,i)}</option>)}</select></label>
      <WallMountEditor previewMount={p.previewMount} id={inv.id} d={d} change={change} disabled={disabled||!!inv.locked}/></>}
    <Models {...p}/>
  </>;
}
