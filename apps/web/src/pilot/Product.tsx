import {ThemeButton} from '../workspace/Appearance';
import {useEffect,useState} from 'react';
import './product.css';

const pages={product:'Product',pricing:'Pricing',help:'Help center',privacy:'Privacy notice',terms:'Pilot terms'};
const current=location.pathname.split('/')[1] as keyof typeof pages;
const topics=[
  ['Join a workspace','Open the newest invitation in your email. Sign in with the invited address or create an account through that link. Verify your address and accept the invitation. If verification opened a different tab, reopen the invitation there. Invitations last seven days.','Sign in','/login'],
  ['Find a missing email','Check spam, then request a fresh verification or password reset link on the sign-in page. Only the latest link works. It lasts 30 minutes. For an expired invitation, ask your workspace manager to choose Resend invitation in Team.','Account help','/login'],
  ['Create a first project','Choose Get started and create a practice project or use the full project form. Add a site with a sample address or a pair of coordinates. The project’s Visual Designer page lets you choose a module and inverter before opening a drawing.','Get started','/start'],
  ['Select panels and route strings','Use Panel array for rows and columns or Fill area for a boundary. Drag a selection box and hold Ctrl to toggle individual modules. Use Fast string, release, then confirm. Assign each string to a free MPPT input in Electrical.','Open drawings','/drawings'],
  ['Review and export a drawing','Save your version and use Revisions to submit it for review. Resolve comments before approval. In Exports, check the revision, equipment and units. Treat every calculation as preliminary.','Open reviews','/reviews'],
  ['Recover access to a locked design','Check the active workspace and the editor shown in Reviews. Ask the editor to release the lock, then reopen the latest revision. If your role is read only, contact your workspace manager.','Check team access','/team'],
  ['Report a problem','In Beta feedback, choose the workflow and severity. Include the steps, expected outcome and what happened. Your workspace can see these entries. For access or privacy issues, contact your inviter privately. Never include credentials, customer data or private links.','Open beta feedback','/feedback'],
];
const notices={
  terms:[
    ['Who can participate','Access is for invited testers evaluating SolarCAD. Use your own account, work only in authorized workspaces and keep invitations and shared links private.'],
    ['What to use for testing','Use fictional sites, sample drawings and files you are allowed to use. Keep a separate copy of any work you need. The pilot can change or end, and test data may be reset.'],
    ['Engineering limits','Use the output for evaluation only. Drawings, energy estimates and equipment checks are preliminary. A workspace approval records a team decision. Obtain independent professional review before relying on a design.'],
    ['Cost and participation','The private beta is free. No payment method is required and there is no automatic purchase. Stop at any time by signing out and asking your workspace manager to remove your access.']
  ],
  privacy:[
    ['What is stored','SolarCAD stores account and membership details, sign-in and security events, project records, uploaded files, drawings, revisions, simulations and feedback. Session cookies keep you signed in. Browser storage holds preferences and can contain draft drawings.'],
    ['Who can see it','Workspace members can see shared project records and feedback. Roles control edits and approvals. Equipment may be available across your organization. Operators handle account and service administration. Anyone with a valid presentation link can view its published summary.'],
    ['Maps and email','Street maps can request tiles from OpenStreetMap for the area in view. Those requests include network information. The local test inbox is shared on this installation. Use test addresses and keep access to that inbox private.'],
    ['Retention and requests','Stored work can remain after sign-out. Archiving a project keeps its records. Feedback changes keep a review history. Ask your inviter or workspace manager privately about access, corrections, removal or retention before sharing personal data.']
  ]
};

function Sample(){
  const [wiring,show]=useState(true);
  const panels=Array.from({length:24},(_,i)=>({x:52+i%8*52,y:60+Math.floor(i/8)*90}));
  return <figure className="tour-sample">
    <header><strong>Reference rooftop</strong><div>{['Layout','Wiring'].map((s,i)=>
      <button key={s} aria-pressed={wiring===!!i} onClick={()=>show(!!i)}>{s}</button>)}</div></header>
    <svg viewBox="0 0 560 358" role="img" aria-label={'Example roof with 24 modules'+(wiring?' connected in two strings':' in three rows')}>
      <defs>
        <pattern id="draft" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" fill="none" stroke="#2e4854"/></pattern>
        <pattern id="cells" width="11" height="14" patternUnits="userSpaceOnUse"><rect width="11" height="14" fill="#174969"/><path d="M11 0H0V14" stroke="#5285a0" fill="none"/></pattern>
      </defs>
      <rect width="560" height="358" fill="url(#draft)"/>
      <path d="M25 32H486V341H25Z" fill="#1a3342" stroke="#bacfdc" strokeWidth="1.5"/>
      <path d="M42 49H469V330H42Z" strokeDasharray="6 5" fill="none" stroke="#f0b458"/>
      <path d="M25 24V13m0 6h198m69 0h194m0-6v11" stroke="#96b1bf"/>
      <text x="257" y="22" fontSize="11" fill="#c2d6df" textAnchor="middle">10 000 mm</text>
      {panels.map(({x,y},i)=><rect key={i} x={x} y={y} width="44" height="80" fill="url(#cells)" stroke="#93cbe3" rx="1"/>)}
      <rect x="501" y="125" width="47" height="112" rx="6" stroke="#729caf" fill="#203c4c"/>
      <text x="524" y="143" textAnchor="middle" fontSize="10" fill="#fff">INV-1</text>
      {wiring&&[['#45dfbf',[0,1,2,3,4,5,6,7,15,14,13,12]],['#ffbc5a',[11,10,9,8,16,17,18,19,20,21,22,23]]].map(([color,order],i)=>{
        const points=(order as number[]).map(n=>[panels[n].x+22,panels[n].y+40]);
        return <g key={i} fill={String(color)}><polyline points={points.join(' ')+(i?' 480,280 480,207 504,207':' 282,145 476,145 476,162 504,162')} stroke={String(color)} fill="none" strokeWidth="3"/>
          {points.map(([x,y],j)=><circle key={j} cx={x} cy={y} r="4"/>)}
          <circle cx="504" cy={162+45*i} r="4"/><text x="516" y={166+45*i} fontSize="11">M{i+1}</text></g>;
      })}
    </svg>
    <figcaption><span>24 modules</span><span>2 strings</span><strong>12.0 kWp DC</strong></figcaption>
  </figure>;
}

function Help(){
  const [query,search]=useState('');
  const results=topics.filter(row=>row.join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="tour-reading">
    <p className="tour-label">SolarCAD support</p><h1>Help center</h1>
    <label>Search the guides<input type="search" placeholder="Try invitation, MPPT or export" value={query} onChange={e=>search(e.target.value)}/></label>
    <small role="status">{results.length} matching {results.length===1?'guide':'guides'}</small>
    {results.map(([title,copy,label,href])=><details key={title+query} open={!!query.trim()}><summary>{title}</summary><p>{copy}</p><a href={href}>{label} →</a></details>)}
    {!results.length&&<button onClick={()=>search('')}>Show all guides</button>}
    <section><h2>Still stuck?</h2><p>For sign-in issues, contact the person who invited you. Signed-in testers can send a report to their workspace managers and track the result.</p><a className="tour-action" href="/feedback">Report a problem →</a></section>
  </div>;
}

export default function Product(){
  useEffect(()=>{document.title=pages[current]+' · SolarCAD';},[]);
  const nav=(name:keyof typeof pages)=><a key={name} href={'/'+name} aria-current={current===name?'page':undefined}>{pages[name]}</a>;
  return <div className="tour">
    <header className="tour-nav"><a className="tour-brand" href="/product"><img src="/mark.svg" width="32" alt=""/>SolarCAD</a>
      <nav>{(['product','pricing','help'] as const).map(nav)}</nav><ThemeButton/><a className="tour-action" href="/login">Sign in ↗</a></header>
    <main>
      {current==='product'?<>
        <section className="tour-intro"><div><p className="tour-label">Private beta　 /　 Solar design</p>
          <h1>From roof plan to <em>wired array.</em></h1>
          <p>Lay out modules, connect strings and compare energy estimates with your team. Keep every drawing and review in the same project.</p>
          <div className="tour-buttons"><a className="tour-action" href="/start">Open workspace →</a><a href="/overview">Explore sample sheets ↗</a></div>
          <small>Free for invited teams. Start with sample data.</small>
        </div><Sample/></section>
        <div className="tour-features">{[
          ['Plan a rooftop','Map the site, draw roof boundaries and place panel arrays with setbacks.'],
          ['Check the design','Trace DC cables, connect MPPT inputs and review the single-line diagram.'],
          ['Compare revisions','Compare alternatives, capture approvals and export preliminary reports.']
        ].map(([label,text],i)=><section key={label}><span>0{i+1}</span><h2>{label}</h2><p>{text}</p></section>)}</div>
      </>:current==='help'?<Help/>:current==='pricing'?<div className="tour-reading">
        <p className="tour-label">Invitation only</p><h1>Private beta pricing</h1>
        <section className="tour-price"><h2>SolarCAD pilot</h2><strong>AED 0</strong>
          <p>Free throughout the pilot. No card, recurring charge or automatic upgrade.</p>
          <ul><li>Project management and visual design</li><li>Electrical checks, simulation and reports</li><li>Team reviews and beta feedback</li></ul>
          <p>Available features and quotas depend on your workspace. Billing screens simulate plan changes. No production prices or launch date have been announced here.</p>
          <a href="/billing" className="tour-action">Review workspace limits →</a></section>
        <h2>Joining the pilot</h2><p>Ask your workspace manager for an invitation. Use the newest invitation link to create your account or sign in.</p>
      </div>:<article className="tour-reading"><p className="tour-label">SolarCAD　 /　 Private beta</p><h1>{pages[current]}</h1>
        {notices[current].map(([title,copy])=><section key={title}><h2>{title}</h2><p>{copy}</p></section>)}
        <a href="/help">Open the help center →</a></article>}
    </main>
    <footer><strong>SolarCAD</strong>{nav('terms')}{nav('privacy')}<a href="/feedback">Beta feedback</a></footer>
  </div>;
}
