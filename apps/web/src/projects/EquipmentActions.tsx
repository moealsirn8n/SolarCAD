import {useContext,useEffect,useRef,useState} from 'react';
import {OperatorContext} from '../account/Billing';
import {call,scopedFetch} from '../session';
import type {Model} from '../../../api/src/catalog';
import {modelKey,typeLabel} from '../../../api/src/projects/equipment-types';
import './equipment.css';

type Item=Pick<Model,'id'|'data'|'version'|'retired'|'media'> & {global?:boolean};
const labels={retire:'Delete selected',restore:'Restore selected',purge:'Delete permanently',share:'Publish to shared library'};
type Action=keyof typeof labels;

export function useModelSelection(admin=false){
  const [ids,set]=useState<string[]>([]);
  const [action,ask]=useState<Action>();
  const operator=useContext(OperatorContext);
  const eligible=(m:Item)=>admin||!m.global;
  const checkbox=(m:Item)=>eligible(m)&&<label className="eq-select">
    <input type="checkbox" checked={ids.includes(m.id)} aria-label={'Select '+m.data.manufacturer+' '+m.data.model}
      onChange={e=>set(e.target.checked?[...ids,m.id]:ids.filter(id=>id!==m.id))}/>Select</label>;
  function bar(shown:Item[],deleted:boolean,manage:boolean,all:Item[]=shown,single=false){
    const choices=shown.filter(eligible);
    if(!choices.length)return null;
    const selected=single?choices:choices.filter(m=>ids.includes(m.id));
    const sharedKeys=new Set(all.filter(m=>m.global).map(m=>modelKey(m.data)));
    const exists=selected.some(m=>sharedKeys.has(modelKey(m.data)));
    const publish=!admin&&operator&&manage;
    if(single&&!publish)return null;
    const button=(a:Action)=><button type="button" disabled={selected.length>100} className={a==='purge'?'danger':''}
      onClick={()=>ask(a)}>{labels[a]}</button>;
    return <div className="eq-bulk">
      {!single&&<><label className="eq-select"><input type="checkbox" checked={selected.length===choices.length}
        onChange={e=>set(e.target.checked?choices.map(m=>m.id):[])}/>Select all {admin?'shared':'private'} models</label>
        <small>{selected.length} selected{selected.length>100?' · Filter to 100 or fewer':''}</small>
        {!!selected.length&&<>{button(deleted?'restore':'retire')}{deleted&&manage&&button('purge')}</>}</>}
      {publish&&!!selected.length&&(exists?<small>A matching shared model already exists. Check active and deleted models in Administration.</small>:button('share'))}
      {action&&!!selected.length&&<Confirm models={selected} action={action} admin={admin} close={()=>ask(undefined)}/>}
    </div>;
  }
  return {checkbox,bar};
}

function Confirm({models,action,admin,close}:{models:Item[];action:Action;admin:boolean;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [files,include]=useState(false),[busy,lock]=useState(false),[error,fail]=useState('');
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  async function apply(){
    if(busy)return;
    lock(true);
    const items=models.map(({id,version})=>({id,version}));
    try{
      if(admin)await call('platform/manage',{action:'sharedBatch',operation:action,items});
      else if(action==='share')await call('platform/manage',{action:'shareEquipment',items,includeFiles:files});
      else{
        const r=await scopedFetch('/api/v1/catalog/batch/manage',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,items})});
        if(!r.ok)throw Error((await r.json()).error?.message??'Could not update equipment.');
      }
      if(admin)location.reload();else location.assign('/catalog');
    }catch(e){fail((e as Error).message);lock(false);}
  }
  return <dialog ref={ref} className="eq-bulk-confirm" aria-label={labels[action]} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <h2>{labels[action]}</h2>
    <p>{models.length} {admin?'shared':'private'} {models.length===1?'model':'models'} · {admin||action==='share'?'All organizations':'This organization'}</p>
    <ul>{models.map(m=><li key={m.id}><b>{m.data.manufacturer} {m.data.model}</b> · {typeLabel(m.data.kind)} · R{m.version}
      {action==='share'&&<small>{'description' in m.data&&m.data.description} {files&&[m.data.source,m.media?.datasheet?.name,m.media?.thumbnail?.name].filter(Boolean).join(' · ')}</small>}</li>)}</ul>
    {action==='share'?<>
      <p>Every organization will see these specifications. The private originals stay in Deleted equipment for existing drawings.</p>
      <label className="eq-select"><input type="checkbox" checked={files} disabled={busy} onChange={e=>include(e.target.checked)}/>Include datasheets, images and specification sources</label>
    </>:action==='purge'?<p>All revisions and their equipment files will be erased. This cannot be undone. Models used in saved drawings or their history are protected.</p>:
      <p>{action==='retire'?'Remove from new drawings. You can restore these models later.':'Make these revisions available for new drawings again.'}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="eq-bulk"><button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" disabled={busy} className={action==='purge'?'danger':'primary'} onClick={apply}>{busy?'Saving…':labels[action]}</button></div>
  </dialog>;
}
