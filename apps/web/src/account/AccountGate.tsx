import {ThemeButton,Loading} from '../workspace/Appearance';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {active,bindWorkspace,call,logout,type Account} from '../session';
import './accounts.css';

export function AccountGate({children}:{children:(user:Account)=>ReactNode}){
  const [me,setMe]=useState<Account|null>();
  const [page,setPage]=useState(location.pathname==='/register'?'register':'login');
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [address,remember]=useState(''),[retry,offer]=useState(''),[inbox,setInbox]=useState('');
  const [restricted,restrict]=useState<boolean>();
  const [link]=useState(()=>new URLSearchParams(location.hash.slice(1)));
  const invite=link.get('invite')||sessionStorage.getItem('sc.invite');
  useEffect(()=>{
    // A second link opened in this tab can change only /account's fragment.
    const follow=()=>{if(/^#(invite|verify|reset)=/.test(location.hash))location.reload();};
    window.addEventListener('hashchange',follow);
    return ()=>window.removeEventListener('hashchange',follow);
  },[]);
  useEffect(()=>{
    if(invite)sessionStorage.setItem('sc.invite',invite);
    if(location.hash)history.replaceState(null,'',location.pathname+location.search);
    if(link.has('verify')||link.has('reset')){
      setPage(link.has('verify')?'verify':'reset');setMe(null);return;
    }
    call<Account>('auth/me').then(user=>{
      bindWorkspace(user.active);
      document.documentElement.style.setProperty('--accent',active(user).color);
      setMe(user);
    }).catch(()=>setMe(null));
  },[]);
  useEffect(()=>{
    if(me!==null||invite)return;
    const controller=new AbortController();
    void fetch('/api/v1/auth/enrollment',{signal:controller.signal,cache:'no-store'})
      .then(r=>r.ok?r.json():Promise.reject()).then(data=>restrict(data.inviteOnly!==false))
      .catch(()=>{if(!controller.signal.aborted)restrict(true);});
    return ()=>controller.abort();
  },[me,invite]);
  function show(value:string){offer('');setInbox('');setPage(value);setNotice('');setError('');}
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError('');setNotice('');
    const data=Object.fromEntries(new FormData(e.currentTarget));
    if(typeof data.email==='string')remember(data.email);
    try{
      if(me&&invite){
        await call('team/accept',{code:invite});
        sessionStorage.removeItem('sc.invite');location.assign('/start');return;
      }
      if(page==='login'){
        const result=await call('auth/login',data);
        if(result.recovered){location.assign('/account?recovered');return;}
        location.assign(invite?'/account':/^\/(start|feedback|designs|projects|locations|catalog|clients|reviews|reports|dashboard|search|drawings|billing|admin)\//.test(location.pathname+'/')?location.pathname:'/workspace');return;
      }
      if(page==='register'&&invite)data.invite=invite;
      const request=['forgot','resend'].includes(page);
      const result=await call('auth/'+(request?'request-link':page),request?{...data,purpose:page==='forgot'?'reset':'verify'}:
        page==='verify'||page==='reset'?{...data,code:link.get(page)}:data);
      show('login');setNotice(result.message);
      if(request||page==='register'){
        offer(page==='forgot'?'forgot':'resend');
        if(/^http:\/\/localhost:\d+\/$/.test(result.localInbox??''))setInbox(result.localInbox);
      }
    }catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  if(me===undefined||(!me&&!invite&&page==='register'&&restricted===undefined))return <div className="account-wait"><Loading>Opening SolarCAD…</Loading></div>;
  if(me&&!invite)return children(me);
  const labels:Record<string,string>={login:'Sign in',register:'Create account',verify:'Verify email',reset:'Set new password',forgot:'Send reset link',resend:'Resend verification'};
  const gated=restricted&&page==='register'&&!invite;
  const title=me?'Accept invitation':gated?'Invitation required':labels[page];
  return <main className="signin"><ThemeButton/>
    <a href="/product" className="signin-brand"><img src="/mark.svg" width="40" alt=""/>SolarCAD</a>
    <section>
      <p className="kicker">Solar engineering workspace</p>
      <h1>{title}</h1>
      {invite&&<p>Workspace invitation · {me?me.email:'Use the invited email address.'}</p>}
      {notice&&<p role="status">{notice} {inbox&&['localhost','127.0.0.1'].includes(location.hostname)&&
        <a href={inbox} target="_blank" rel="noreferrer">Open local inbox</a>}</p>}
      {retry&&<div className="mail-help">
        <p>If eligible, you’ll receive a one-time link valid for 30 minutes. Check spam and use the newest message. We retry temporary delivery failures.</p>
        <button disabled={busy} onClick={()=>show(retry)}>Request another {retry==='forgot'?'reset':'verification'} link</button>
      </div>}
      {error&&<p role="alert">{error}</p>}
      {error&&['verify','reset'].includes(page)&&<button onClick={()=>show(page==='verify'?'resend':'forgot')}>Request a new link</button>}
      {error&&invite&&<p>Check the invited email address or ask your workspace manager to resend the invitation.</p>}
      {['forgot','resend'].includes(page)&&<p>Enter your SolarCAD email. This replaces any previous {page==='forgot'?'reset':'verification'} link.</p>}
      {gated?<p>Open your newest workspace invitation to create an account. If you need an invitation, ask your workspace manager.</p>:<form key={page} onSubmit={submit}>
        {!me&&<>
          {page==='register'&&<>
            <label>Full name<input name="name" autoComplete="name" required maxLength={80}/></label>
            <label>Account type<select name="kind"><option>Individual</option><option>Company</option></select></label>
            <label>Organization name<input name="organization" required maxLength={80}/></label>
          </>}
          {!['verify','reset'].includes(page)&&<label>Email<input name="email" defaultValue={address} type="email" required autoComplete="email"/></label>}
          {['login','register','reset'].includes(page)&&<label>Password<input type="password" name="password" autoComplete={page==='login'?'current-password':'new-password'}
            required minLength={page==='login'?1:12} maxLength={128} placeholder={page==='login'?'':'At least 12 characters'}/></label>}
          {page==='login'&&<label>Authenticator or recovery code <small>if enabled</small><input name="code" autoComplete="one-time-code"/></label>}
          {page==='reset'&&<p>Changing your password signs out your devices and revokes API keys. Your authenticator stays enabled.</p>}
          {page==='verify'&&<p>Confirm your email address to activate your account.</p>}
        </>}
        <button className="primary" disabled={busy}>{busy?'Working…':title}</button>
      </form>}
      {restricted&&page==='login'&&<p>New to SolarCAD? Open the link in your invitation to join the free private beta.</p>}
      {me?<><button onClick={logout}>Switch account</button><button onClick={()=>{sessionStorage.removeItem('sc.invite');location.assign('/workspace');}}>Dismiss invitation</button></>:
      page==='login'?<div className="account-links">{(invite||restricted===false)&&<button onClick={()=>show('register')}>Create account</button>}
        <button onClick={()=>show('forgot')}>Forgot password?</button>
        <button onClick={()=>show('resend')}>Resend verification</button></div>:<button onClick={()=>show('login')}>Back to sign in</button>}
      {!me&&invite&&<button onClick={()=>{sessionStorage.removeItem('sc.invite');location.assign('/login');}}>Dismiss invitation</button>}
    </section>
    <nav className="signin-links" aria-label="SolarCAD information"><a href="/product">Tour</a><a href="/pricing">Pricing</a><a href="/help">Help</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a></nav>
  </main>;
}
