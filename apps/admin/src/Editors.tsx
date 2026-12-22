import {call} from '../../web/src/session';
import {EquipmentFields,equipmentValues} from '../../web/src/projects/EquipmentFields';
import {useMediaDraft} from '../../web/src/projects/EquipmentMedia';
import type {Media} from '../../api/src/projects/equipment-types';
import {useState,type FormEvent} from 'react';
import {OrganizationLimits} from './OrganizationLimits';
import {Modal,money,resources,units,type Usage,type Feature,type Plan} from '../../web/src/Billing';
import type {Equipment} from '../../api/src/catalog';

export type Organization={created:string;id:string;name:string;owner:string;status:string;cycle:string;offer:string;version:number;revision:number;
  plan:string;suspended:boolean;due:string;pending:string;limits:Usage;usage:Record<keyof typeof units,number>};
export type Announcement={updated:string;id:string;title:string;body:string;visible:boolean};
export type Model={media?:Media;id:string;data:Equipment;version:number;retired:boolean};
export type Editor={kind:'plan';data?:Plan}|{kind:'subscription';data:Organization}|{kind:'equipment';data?:Model}|{kind:'message';data?:Announcement};

export function Edit({records,editor,close,submit,busy,error,plans,features}:{records:Model[];editor:Editor;close:()=>void;submit:(data:unknown)=>void;busy:boolean;error:string;plans:Plan[];features:Feature[]}){
  const files=useMediaDraft();
  const [kind,select]=useState<Equipment['kind']>(editor.kind==='equipment'&&editor.data?editor.data.data.kind:'module');
  const plan=editor.kind==='plan'?editor.data:undefined;
  const message=editor.kind==='message'?editor.data:undefined;
  const model=editor.kind==='equipment'?editor.data:undefined;
  const t=plan?.terms;
  const [offer,choose]=useState(editor.kind==='subscription'&&plans.some(p=>p.active&&p.id===editor.data.offer)?editor.data.offer:'');
  const proposed=plans.find(p=>p.id===offer&&p.active);
  const subject={equipment:'shared equipment',subscription:'subscription',plan:'plan',message:'announcement'}[editor.kind];
  function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)??'').trim(),num=(k:string)=>Number(str(k));
    const action=editor.kind;
    if(editor.kind==='plan')submit({action,id:plan?.plan,version:plan?.version??0,terms:{
      name:str('name'),monthly:Math.round(num('monthly')*100),annual:Math.round(num('annual')*100),trial:num('trial'),
      limits:Object.fromEntries(resources.map(k=>[k,num(k)])),features:f.getAll('features')}});
    if(editor.kind==='subscription')submit({action,id:editor.data.id,data:{action:'subscribe',offer:str('offer'),cycle:str('cycle'),revision:editor.data.revision}});
    if(editor.kind==='message')submit({action,id:message?.id,title:str('title'),body:str('body'),visible:f.has('visible')});
    if(editor.kind==='equipment'&&!files.blocked)submit({action,id:model?.id,version:model?.version??0,data:equipmentValues(f,kind),media:files.changes});
  }
  return <Modal title={(editor.data?'Edit ':'Add ')+subject} close={close}>
    <form onSubmit={send} className={editor.kind==='equipment'?'eq-form':undefined}>
      {editor.kind==='plan'&&<>
        <label>Plan name<input name="name" required maxLength={60} defaultValue={t?.name}/></label>
        <div className="op-form">{(['monthly','annual','trial'] as const).map(k=><label key={k}>{k==='trial'?'Trial days':k==='annual'?'Annual (AED)':'Monthly (AED)'}
          <input name={k} type="number" required min={0} step={k==='trial'?1:0.01} max={k==='trial'?365:1000000} readOnly={plan?.baseline} defaultValue={t?t[k]/(k==='trial'?1:100):0}/></label>)}</div>
        <h3>Organization limits</h3><div className="op-form">{resources.map(k=><label key={k}>{units[k]}{k==='storage'?' (MB)':k==='api'?' / month':''}
          <input type="number" name={k} min={k==='seats'?1:0} required step={1} defaultValue={t?.limits[k]}/></label>)}</div>
        <h3>Feature access</h3><div className="op-form">{features.map(f=><label className="op-check" key={f.key}>
          <input type="checkbox" name="features" value={f.key} defaultChecked={!t||t.features.includes(f.key)}/>{f.title}</label>)}</div>
        <small>Publishing creates v{(plan?.version??0)+1}. Current subscribers keep their agreed revision until they switch.</small>
      </>}
      {editor.kind==='subscription'&&<>
        <b>{editor.data.name} · {editor.data.plan} v{editor.data.version}</b>
        <label>Plan revision<select name="offer" required value={offer} onChange={e=>choose(e.target.value)}>
          <option value="" disabled>Select an active plan revision</option>{plans.filter(p=>p.active).map(p=>
          <option key={p.id} value={p.id}>{p.terms.name} v{p.version} · {money(p.terms.monthly)} / {money(p.terms.annual)}</option>)}</select></label>
        <label>Interval<select name="cycle" defaultValue={editor.data.cycle}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>
        {proposed&&<OrganizationLimits org={editor.data} proposed={proposed.terms.limits}/>}
        <p>This operator action replaces any scheduled change immediately. Paid tiers create a sandbox invoice. No money will be collected.</p>
      </>}
      {editor.kind==='message'&&<>
        <label>Title<input name="title" required maxLength={90} defaultValue={message?.title}/></label>
        <label>Announcement<textarea name="body" rows={6} required maxLength={900} defaultValue={message?.body}/></label>
        <label className="op-check"><input type="checkbox" name="visible" defaultChecked={message?.visible}/>Publish to all customer workspaces</label>
      </>}
      {editor.kind==='equipment'&&<>
        <fieldset disabled={busy} className="eq-body"><EquipmentFields records={records} shared model={model} kind={kind} change={select} files={files} publishNew={(id,body)=>call('platform/manage',{action:'equipment',id:body.restore?id:undefined,...body})}/></fieldset>
        <small>Revision {(model?.version??0)+1} will be shared with all organizations. Earlier drawings keep their specifications and files.</small>
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="bill-tools"><button type="button" onClick={close}>Cancel</button>
        <button className="bill-primary" disabled={busy||files.blocked||editor.kind==='subscription'&&!proposed}>{editor.kind==='plan'?'Publish plan':editor.kind==='equipment'?'Publish equipment':editor.kind==='subscription'?'Apply now':'Save announcement'}</button></div>
    </form>
  </Modal>;
}
