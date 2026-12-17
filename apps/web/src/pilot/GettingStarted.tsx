import {useState} from 'react';
import {active,type Account} from '../session';
import type {Index} from '../projects/Projects';
import {Modal} from '../account/Billing';
import './getting-started.css';

export function StartHint({user}:{user:Account}){
  const key=['sc.start',user.id,user.org,user.active].join('.');
  const [hidden,hide]=useState(()=>localStorage.getItem(key)==='1');
  return hidden?null:<section className="pilot-hint">
    <div><b>New to SolarCAD?</b> Try the guided workflow with fictional project data.</div>
    <a href="/start">Get started →</a><button type="button" aria-label="Dismiss getting started" onClick={()=>{localStorage.setItem(key,'1');hide(true);}}>×</button>
  </section>;
}

type Props={user:Account;index:Index;create:()=>void;practice:(name:string)=>Promise<void>};

export default function GettingStarted({user,index,create,practice}:Props){
  const [modal,show]=useState(false),[saving,save]=useState(false),[error,fail]=useState('');
  const projects=index.projects.filter(p=>!p.data.archived);
  const [selected,select]=useState(projects[0]?.id??'');
  const sites=index.sites.filter(site=>site.project===selected);
  const drawings=index.designs.filter(d=>!d.archived&&sites.some(s=>d.site===s.id));
  const drawing=drawings.find(d=>d.primaryFor===selected)??drawings[0];
  const project='/projects/'+selected;
  const member=active(user);
  const steps=[
    {name:'Create a project',done:!!selected,detail:'Start with fictional data. Give your project a name and choose a system type.',url:selected?project:'/projects',label:selected?'View project':'Browse projects'},
    {name:'Add a site',done:!!sites.length,detail:'Enter a sample address or a pair of coordinates for the installation.',url:project+'/sites',label:'Manage sites',disabled:!selected},
    {name:'Choose equipment and save a drawing',done:!!drawing,detail:'Choose a module and inverter, open the designer and place a panel array. Save a revision.',url:drawing?'/designs/'+drawing.id+'/layout':project+'/visual-designer',label:drawing?'Open drawing':'Choose equipment',disabled:!sites.length},
    {name:'Choose a project design',done:!!selected&&drawing?.primaryFor===selected,detail:'Check Electrical and Analysis. Submit a saved version in Revisions. Choose a project design when ready.',url:drawing?'/designs/'+drawing.id+'/revisions':'/reviews',label:'Open revisions',disabled:!drawing}
  ];
  const count=steps.filter(s=>s.done).length;
  return <div className="start-guide">
    <section className="start-welcome">
      <p className="kicker">Private beta · {member.name}</p><h2>Your first solar design</h2>
      <p>{member.write?'Create a practice rooftop or continue an existing project. Use synthetic data throughout the pilot.':'Your role can view shared projects. Ask a manager for design access to create a project.'}</p>
      {member.write&&<div className="actions"><button className="solid" onClick={()=>show(true)}>Create practice project</button>
        <button onClick={create}>Use full project form</button></div>}
    </section>
    <div className="start-columns">
      <section className="card">
        <div className="bar"><h2>Project checklist</h2><span>{count} of {steps.length} complete</span></div>
        <progress aria-label="Project setup" value={count} max={steps.length}/>
        {!!projects.length&&<label>Follow a project<select value={selected} onChange={e=>select(e.target.value)}>
          {projects.map(p=><option value={p.id} key={p.id}>{p.data.name} · {p.data.reference}</option>)}</select></label>}
        <ol>{steps.map((s,i)=><li key={s.name}><span data-complete={s.done} aria-label={s.done?'Complete':'Step '+(i+1)}>{s.done?'✓':i+1}</span>
          <div><h3>{s.name}</h3><p>{s.detail}</p>{!s.disabled&&<a href={s.url}>{s.label} →</a>}</div></li>)}</ol>
      </section>
      <aside className="stack"><section className="card"><h2>Explore a sample</h2>
        <a href="/overview"><img src="/reference/roof-layout.svg" alt="Open a read-only reference rooftop with 24 PV modules"/></a>
        <a href="/overview">View roof plan and single-line diagram →</a></section>
        <section className="card"><h2>Help and testing</h2><p>Check your workspace and role before reporting an access issue.</p>
          <a href="/help">Search the help center →</a><a href="/feedback">Record a beta test →</a>
          <a href="/pricing">Free pilot and pricing →</a><a href="/terms">Pilot terms →</a><a href="/privacy">Privacy notice →</a></section></aside>
    </div>
    {modal&&<Modal title="Create practice project" close={()=>{if(!saving)show(false);}}>
      <form onSubmit={async e=>{
        e.preventDefault();
        if(saving)return;
        const name=String(new FormData(e.currentTarget).get('title')).trim();
        if(!name){fail('Enter a project name.');return;}
        save(true);fail('');
        try{await practice(name);}catch(e){fail((e as Error).message);save(false);}
      }}>
        <p>This saves a draft project and a fictional rooftop site in {member.name}. It uses one project slot. You can archive it from the project overview.</p>
        <label>Project name<input name="title" autoFocus defaultValue="Practice rooftop" required maxLength={100}/></label>
        {error&&<p role="alert">{error}</p>}
        <div className="actions"><button disabled={saving} type="button" onClick={()=>show(false)}>Cancel</button>
          <button className="solid" disabled={saving}>Save and choose equipment</button></div>
      </form>
    </Modal>}
  </div>;
}
