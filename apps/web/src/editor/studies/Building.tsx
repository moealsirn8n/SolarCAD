import {useState} from 'react';
import {uid,type Drawing} from '../model';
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

export function Building(p:Props){
  const {d,change,disabled}=p,roof=d.roof,regions=roof.regions??[],faces=regions.filter(r=>r.kind==='Roof face');
  const base=roof.buildingHeightM??.45;
  const [error,fail]=useState('');
  const [selected,choose]=useState('');
  const face=faces.find(r=>r.id===selected);
  const apply=(patch:Partial<typeof roof>)=>change({...d,roof:{...roof,...patch}});
  return <>
    <h3>Building &amp; roof levels</h3>
    <fieldset disabled={disabled}>
      <form key={base} onSubmit={e=>{
        e.preventDefault();apply({buildingHeightM:Number(new FormData(e.currentTarget).get('height'))});
      }}>
        <label>Building height (m)<input type="number" step=".001" name="height" defaultValue={base} required min="0" max="1000"/></label>
        <button>Set building height</button>
      </form>
      <p>Ground to main roof · {base} m. Level offsets start at this deck. Panels and supports follow the highest containing face.</p>
      <label>Roof level<select value={face?.id??''} onChange={e=>{choose(e.target.value);fail('');}}>
        <option value="">+ New rectangular level</option>
        {faces.map(f=><option key={f.id} value={f.id}>{f.name} · {+(base+f.height/100).toFixed(3)} m</option>)}
      </select></label>
      <form key={face?.id+JSON.stringify(face)} onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget),value=(k:string)=>Number(data.get(k));
        const x=value('x')*100,y=value('y')*100,w=value('width')*100,h=value('depth')*100;
        const name=String(data.get('name')).trim();
        if(!name)return fail('Enter a roof level name.');
        if(!face&&(regions.length>=60||x+w>10000||y+h>10000))return fail('Check the level extent and the limit of 60 regions.');
        const next={...face,id:face?.id??uid(),name,kind:'Roof face' as const,height:value('offset')*100,margin:face?.margin??0,
          tilt:value('pitch'),azimuth:value('bearing'),points:face?.points??[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]};
        if(apply({regions:face?regions.map(r=>r===face?next:r):[...regions,next]})){choose(next.id);fail('');}
      }}>
        <label>Level name<input name="name" maxLength={60} required defaultValue={face?.name??'Roof '+(faces.length+1)}/></label>
        {!face&&<div className="sun-pair">{(['x','y','width','depth'] as const).map((key,j)=><label key={key}>{['X','Y','Width','Depth'][j]} (m)
          <input name={key} type="number" step=".001" min={j<2?-100:.01} max="100" required defaultValue={[0,0,roof.width/200,roof.height/200][j]}/></label>)}</div>}
        <label>Low edge above deck (m)<input name="offset" type="number" step=".001" min="0" max="100" required defaultValue={face?face.height/100:1}/></label>
        <div className="sun-pair"><label>Pitch (°)<input name="pitch" type="number" min="0" step="any" max="89" required defaultValue={face?.tilt??0}/></label>
        <label>Azimuth (°)<input name="bearing" type="number" min="0" step="any" max="360" required defaultValue={face?.azimuth??180}/></label></div>
        <div className="sun-actions"><button className="sun-primary">{face?'Update level':'Add level'}</button>
        {face&&<button type="button" onClick={()=>{if(confirm('Remove this roof face and lower its equipment onto the surface below?')&&
          apply({regions:regions.filter(r=>r!==face)}))choose('');}}>Delete level</button>}</div>
      </form>
      <small>For a custom footprint, draw a roof face in 2D and select it here.</small>
      {error&&<p role="alert">{error}</p>}
    </fieldset>
    <Models {...p}/>
  </>;
}
