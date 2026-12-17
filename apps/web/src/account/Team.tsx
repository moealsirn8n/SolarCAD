import {useState,useEffect,type ReactNode,type FormEvent} from 'react';
import {active,call,type Account} from '../session';

import {ConfirmAccess,RoleSummary,rightsOf,type Role,type AccessChange,type Member} from './MemberAccess';

type Team={roles:Role[];
  members:Member[];invites:{email:string;role:string;expires:string;delivery:string}[];
  keys:{id:string;name:string;can_write:boolean;expires:string}[]};
type Device={id:string;device:string;current:boolean;created:string};

export function Settings({user}:{user:Account}){
  const w=active(user),account=location.pathname==='/account';
  const [query,filter]=useState('');
  const [pending,stage]=useState<AccessChange>();
  const [inviteRole,choose]=useState('');
  const matches=(email:string)=>email.toLowerCase().includes(query.trim().toLowerCase());
  const [team,setTeam]=useState<Team>();
  const [devices,setDevices]=useState<Device[]>([]);
  const [feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false);
  const [seed,setSeed]=useState(''),[issued,setIssued]=useState('');
  function load(){
    Promise.all([call<Team>('team'),call<Device[]>('auth/devices')]).then(([t,d])=>{setTeam(t);setDevices(d);})
      .catch(()=>setFeedback('Could not load settings. Refresh to sign in again.'));
  }
  useEffect(load,[]);
  const waiting=team?.invites.some(i=>['Queued','Sending or retrying'].includes(i.delivery));
  useEffect(()=>{
    if(!waiting||busy||account)return;
    let live=true;
    const timer=setInterval(()=>{
      if(!document.hidden)void call<Team>('team').then(t=>{if(live)setTeam(t);}).catch(()=>clearInterval(timer));
    },4000);
    return ()=>{live=false;clearInterval(timer);};
  },[waiting,busy,account]);
  async function run(path:string,values:object,redirect=false){
    setBusy(true);setIssued('');setFeedback('');
    try{
      const result=await call(path,values);
      if(redirect){location.assign('/workspace');return;}
      if(result.seed)setSeed(result.seed);
      if(result.value||result.recovery){setIssued(result.value||result.recovery);setSeed('');}
      setFeedback(path==='team/invite'&&result.queued?'Invitation queued. Only the newest link works.':'Changes saved.');load();
      if(path==='auth/mfa'&&!result.seed&&!result.recovery)location.reload();
    }catch(e){setFeedback((e as Error).message);}
    finally{setBusy(false);}
  }
  function form(title:string,path:string,fields:ReactNode,submit:string,redirect=false){
    function send(e:FormEvent<HTMLFormElement>){
      e.preventDefault();
      const data=Object.fromEntries(new FormData(e.currentTarget));
      const values=Object.fromEntries(Object.entries(data).map(([key,val])=>[key,['write','manage','review'].includes(key)?val==='yes':val]));
      if(path==='team/transfer'&&!confirm('Transfer ownership of this entire organization? Your role in this workspace will become Viewer.'))return;
      void run(path,values,redirect);
    }
    return <form className="card" onSubmit={send}><h2>{title}</h2>{fields}<button disabled={busy} className="primary">{submit}</button></form>;
  }
  const pass=<label>Confirm password<input name="password" type="password" autoComplete="current-password" required/></label>;
  const name=(label:string,initial='')=><label>{label}<input required maxLength={80} name="name" defaultValue={initial}/></label>;
  const toggle=(key:string,label:string)=><label>{label}<select name={key}><option value="no">No</option><option value="yes">Yes</option></select></label>;
  const allowed=team?.roles.filter(r=>w.owner||!r.can_manage&&(!r.can_write||w.write)&&(!r.can_review||w.review))??[];
  const invited=allowed.find(r=>r.id===inviteRole)??allowed.find(r=>r.name==='Viewer')??allowed[0];
  const current=team?.roles.find(r=>r.id===pending?.member.role);
  const roleOptions=allowed.map(r=><option key={r.id} value={r.id}>{r.name}</option>);
  return <><main className="settings">
    <div className="page-heading"><div><p className="kicker">{w.organization} / {w.name} · {w.role}</p>
      <h1>{account?'Account settings':'Organization and team'}</h1></div></div>
    {account&&!user.mfa&&location.search==='?recovered'&&<p className="feedback">Recovery code used. Other sessions and API keys have been revoked. Set up your authenticator again.</p>}
    {feedback&&<p className="feedback" role="status">{feedback}</p>}
    {issued&&<div className="card">Save this value now. It is shown once.<pre>{issued}</pre><button onClick={()=>location.reload()}>Done</button></div>}
    <div className="account-summary">{account?<><span>Two-factor authentication <b>{user.mfa?'Enabled':'Off'}</b></span>
      <span>Signed-in devices <b>{devices.length}</b></span><span>Workspace keys <b>{team?.keys.length??'—'}</b></span></>:
      <><span>Access <b>{w.role}</b></span><span>Workspaces <b>{user.workspaces.length}</b></span>{w.manage&&<span>Pending invitations <b>{team?.invites.length??'—'}</b></span>}</>}</div>
    {!account&&w.manage&&team&&team.roles.length>0&&<RoleSummary roles={team.roles} members={team.members}/>}
    {pending&&current&&<div className="billing" style={{display:'contents'}}><ConfirmAccess current={current} change={pending} workspace={w.organization+' / '+w.name}
      cancel={()=>stage(undefined)} apply={()=>{
        stage(undefined);
        void run('team/member',{account:pending.member.id,role:pending.next?.id??null,expectedRole:pending.member.role});
      }}/></div>}
    <div className="settings-grid">
    {account?<><section className="card"><h2>{user.name}</h2><p>{user.email}</p><h3>Signed-in devices</h3>
      {devices.map(d=><div className="team-row" key={d.id}>{d.device}<br/>{new Date(d.created).toLocaleString()}
        {d.current?' · Current device':<button disabled={busy} onClick={()=>run('auth/revoke',{id:d.id})}>Revoke session</button>}</div>)}</section>
      {!issued&&form('Two-factor authentication','auth/mfa',<>
        <input type="hidden" name="action" value={user.mfa?'disable':seed?'enable':'begin'}/>
        {seed&&<p>Add SolarCAD in your authenticator with this setup key<code>{seed}</code></p>}
        {pass}{(seed||user.mfa)&&<label>Authenticator code<input required name="code" autoComplete="one-time-code"/></label>}
      </>,user.mfa?'Disable two-factor authentication':seed?'Enable two-factor authentication':'Set up authenticator')}
      {form('Workspace API key','team/key',<>{name('Key name')}{w.write?toggle('write','Allow drawing edits'):<input type="hidden" name="write" value="no"/>}{pass}<p>Applies to {w.name} for 90 days.</p></>,'Create API key')}
      <section className="card"><h2>API keys</h2>{!team?.keys.length&&<p>No active keys in this workspace.</p>}
      {team?.keys.map(k=><div className="team-row" key={k.id}>{k.name} · {k.can_write?'Edit':'Read'} · {new Date(k.expires).toLocaleDateString()}
        <button onClick={()=>run('team/revoke',{id:k.id})}>Revoke key</button></div>)}</section>
    </>:<>
      {w.manage&&team&&<>
        {form('Invite to '+w.name,'team/invite',<><label>Email<input type="email" required name="email"/></label>
          <label>Workspace role<select required name="role" value={invited?.id??''} onChange={e=>choose(e.target.value)}>{roleOptions}</select></label>
          {invited&&<p className="member-permissions">{Object.entries(rightsOf(invited)).filter(([,enabled])=>enabled).map(([name])=>name).join(' · ')}</p>}
          <p>This invitation grants access only to this workspace.</p></>,'Send invitation')}
        <section className="card"><h2>Workspace members</h2><div className="team-tools"><input type="search" placeholder="Find a member or invite" aria-label="Search members and invitations" value={query} onChange={e=>filter(e.target.value)}/><button disabled={busy} onClick={load}>Refresh team</button></div><p>{user.email} · {w.role}</p>
          {team.members.filter(m=>matches(m.email)&&m.id!==user.id&&allowed.some(r=>r.id===m.role)).map(m=><div className="team-row" key={m.id}><span>{m.email}</span>
            <select aria-label={'Role for '+m.email} value={m.role} disabled={busy} onChange={e=>stage({member:m,next:allowed.find(r=>r.id===e.target.value)})}>
              {!allowed.some(r=>r.id===m.role)&&<option value={m.role} disabled>{team.roles.find(r=>r.id===m.role)?.name}</option>}{roleOptions}</select>
            <button disabled={busy} onClick={()=>stage({member:m})}>Remove</button></div>)}
          {team.invites.filter(i=>matches(i.email)&&allowed.some(r=>r.id===i.role)).map(i=><div className="team-row" key={i.email}><span>{i.email} · Pending · {team.roles.find(r=>r.id===i.role)?.name} · Expires {new Date(i.expires).toLocaleDateString()}<small className="mail-state">{i.delivery}</small></span>
            <button disabled={busy} onClick={()=>void run('team/invite',{email:i.email,role:i.role,expectedExpiry:i.expires})}>Resend invitation</button>
            <button disabled={busy} onClick={()=>{if(confirm('Cancel the invitation for '+i.email+'?'))void run('team/invite',{email:i.email,role:null,expectedExpiry:i.expires});}}>Cancel invitation</button></div>)}
        </section>
      </>}
      {w.owner&&<>
        {form('New workspace','team/workspace',name('Workspace name'),'Create workspace',true)}
        {form('Organization branding','team/branding',<>{name('Organization name',w.organization)}<label>Accent color<input type="color" name="color" defaultValue={w.color}/></label></>,'Save branding',true)}
        {form('Custom role','team/role',<>{name('Role name')}{toggle('write','Edit drawings')}{toggle('manage','Manage members')}{toggle('review','Review and approve designs')}<small>Managers who can edit designs always have approval rights.</small></>,'Create role')}
        {!!team?.members.length&&form('Transfer organization ownership','team/transfer',<><label>New owner<select name="account">{team.members.map(m=><option value={m.id} key={m.id}>{m.email}</option>)}</select></label>{pass}</>,'Transfer ownership',true)}
      </>}
      {form('New organization','team/organization',<>{name('Organization name')}<label>Type<select name="kind"><option>Company</option><option>Individual</option></select></label></>,'Create organization',true)}
    </>}
    </div>
  </main></>;
}
