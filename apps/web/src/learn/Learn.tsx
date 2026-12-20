import {useEffect,useRef,useState} from 'react';
import guides from './guides.json';
import {topics} from './topics';
import './learn.css';

type Guide=typeof guides[number];
const groups=['Workspace','Projects & sites','Drawings & CAD','Roofs & buildings','Electrical','Cable routing','3D & simulation','Equipment','Reports & reviews','Account & team','Administration'];
const featured=['start','import','two-roofs','choose','geometry','earth','villa-gap','db-mount','db-ports'];
const library=[...featured.map(id=>guides.find(g=>g.id===id)!),...guides.filter(g=>!featured.includes(g.id))];
const terms=(s:string)=>s.toLowerCase().replace(/\b(?:how|to|can|i|a|the|my|do|in|an|of|for|with|is|where|want|on|and)\b/g,' ')
  .replace(/\b(?:multiple|multi)\b/g,'multi').replace(/\b(?:raise|taller)\b/g,'height').replace(/\b(?:colour|colours|colors)\b/g,'color').replace(/\b(?:heights|taller|elevate)\b/g,'height')
  .replace(/\b(?:roofs|panels|buildings|cables|modules|walls|inverters|drawings|structures|projects|strings)\b/g,w=>w.slice(0,-1))
  .replace(/\b(?:change|adjust|set|make|edit|increase|add|create|new|raise)\b/g,' ')
  .split(/[^a-z0-9]+/).filter(Boolean);
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ');
const index=library.map(g=>({g,title:normalize(g.title),tags:normalize(g.tags+' '+g.path),body:normalize([g.category,g.intro,g.steps.flat().join(' '),g.note,g.caption].join(' '))}));
const rich=(text:string)=>text.split('**').map((s,i)=>i%2?<strong key={i}>{s}</strong>:s);
const storage='solarcad.help.steps.v1';
function read():string[]{
  try{const a=JSON.parse(localStorage.getItem(storage)||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[]}catch{return []}
}
function photo(g:Guide,step=0){return '/learn/'+(g.screens?.[step]??g.img)+'.png'}
function key(g:Guide,i:number){return g.id+'-'+i}
function Lesson({g,back,done,toggle,open}:{g:Guide;back:()=>void;done:string[];toggle:(id:string)=>void;open:(g:Guide)=>void}){
  const zoom=useRef<HTMLDialogElement>(null);
  const [step,select]=useState(Math.max(0,g.steps.findIndex((_,i)=>!done.includes(key(g,i)))));
  const sequence=guides.filter(x=>x.screens);
  const next=sequence.indexOf(g)+1;
  const related=g.screens?[...sequence.slice(next),...sequence.slice(0,next-1)]:library.filter(x=>x.category===g.category&&x!==g).sort((a,b)=>Number(!!b.screens)-Number(!!a.screens));
  const box=g.boxes[step];
  const frame=<><img alt={g.screens?g.steps[step][0]:g.title} src={photo(g,step)}/>
          {box&&<span style={{left:box[0]+'%',top:box[1]+'%',width:box[2]+'%',height:box[3]+'%'}}/>}</>;
  return <article className="lr-lesson">
    <button className="lr-back" onClick={back}>← Back to guides</button>
    <small>{g.category}</small><h2 tabIndex={-1}>{g.title}</h2>
    <p>{rich(g.intro)}</p><div className="lr-path">{g.path.split(' / ').join('  ›  ')}</div>
    <div className="lr-columns">
      <div className={g.screens?"lr-walkthrough":undefined}>
        <button className="lr-picture" aria-label="Enlarge screenshot" onClick={()=>zoom.current?.showModal()}>
          {frame}
          <b>⤢ Zoom</b>
        </button>
        <p className="lr-caption">{rich(g.caption)}</p>
        {['tour','two-roofs','height','level'].includes(g.id)&&<video controls preload="none" poster={photo(g)} aria-label="Two-level roof video" src="/learn/Two-level-roof.webm"/>}
        {['import','two-roofs','height','level','arrays','tour'].includes(g.id)&&<a download href="/learn/Two-level-roof.dxf">↓ Practice roof drawing · DXF</a>}
        {['slack','schedule','colours'].includes(g.id)&&['xlsx','pdf'].map(ext=><a key={ext} download href={'/learn/'+(g.id==='slack'?'cable-schedule':'individual-cables')+'.'+ext}>↓ Sample schedule · {ext.toUpperCase()}</a>)}
      </div>
      <div>
        {g.steps.map(([title,body],i)=><div className="lr-step" key={i}>
          <button aria-expanded={step===i} onClick={()=>select(i)}><b>{done.includes(key(g,i))?'✓':i+1}</b>{title}</button>
          {step===i&&<><p>{rich(body)}</p>
          <label><input type="checkbox" checked={done.includes(key(g,i))} onChange={e=>{toggle(key(g,i));if(e.target.checked&&i+1<g.steps.length)select(i+1)}}/> Step complete</label></>}
        </div>)}
        <p className="lr-note">{rich(g.note)}</p>
      </div>
    </div>
    {related.length>0&&<section><h3>Related guides</h3>{related.slice(0,4).map(x=><button className="lr-link" key={x.id} onClick={()=>open(x)}>{x.title} →</button>)}</section>}
    <dialog className="lr-zoom" ref={zoom} aria-label="Screenshot" onClick={e=>{if(e.target===zoom.current)zoom.current.close()}}>
      <button onClick={()=>zoom.current?.close()}>Close ×</button><div className="lr-picture">{frame}</div>
    </dialog>
  </article>
}
export default function Learn({embedded=false,context='',onGuide}:{embedded?:boolean;context?:string;onGuide?:(id:string)=>void}){
  const [query,search]=useState('');
  const [category,filter]=useState('');
  const fromHash=()=>guides.find(g=>'#'+g.id===location.hash);
  const [active,setActive]=useState<Guide|undefined>(()=>embedded?undefined:fromHash());
  const [done,save]=useState(read);
  const root=useRef<HTMLDivElement>(null);
  const last=useRef<HTMLElement|null>(null);
  const first=useRef(true);
  useEffect(()=>{
    const sync=()=>setActive(fromHash());
    if(!embedded)window.addEventListener('popstate',sync);
    return ()=>window.removeEventListener('popstate',sync)
  },[embedded]);
  useEffect(()=>{
    if(active){root.current?.querySelector<HTMLElement>('h2')?.focus({preventScroll:true});root.current?.scrollIntoView({block:'start'})}
    else if(!first.current)last.current?.focus();
    first.current=false;
  },[active]);
  function open(g?:Guide){
    if(!active)last.current=document.activeElement as HTMLElement;
    if(!embedded)history.pushState(null,'',location.pathname+location.search+(g?'#'+g.id:''));
    onGuide?.(g?.id??"");
    setActive(g)
  }
  function toggle(id:string){
    const next=done.includes(id)?done.filter(x=>x!==id):[...done,id];save(next);
    try{localStorage.setItem(storage,JSON.stringify(next))}catch{/* Session only */}
  }
  const tokens=terms(query);
  const words=tokens.length?tokens:normalize(query).split(' ').filter(Boolean);
  const matches=index.map(({g,title,tags,body})=>{
    const scores=words.map(w=>title.includes(w)?7:tags.includes(w)?4:body.includes(w)?1:0);
    return {g,score:scores.includes(0)?-1:scores.reduce<number>((a,b)=>a+b,0)}
  }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||Number(b.g.category===context)-Number(a.g.category===context));
  const results=matches.filter(({g})=>!category||g.category===category);
  const quick=category?[]:topics.filter(t=>words.every(w=>normalize(t.join(' ')).includes(w)));
  const count=(g:Guide)=>g.steps.filter((_,i)=>done.includes(key(g,i))).length;
  return <div className="lr" ref={root}>
    {active?<Lesson key={active.id} g={active} back={()=>open()} open={open} done={done} toggle={toggle}/>:<>
    <header className="lr-head">
      <div><small>SolarCAD learning library</small><h1>Help center</h1></div>
      <span title="Progress on this browser">{guides.filter(g=>count(g)===g.steps.length).length} of {guides.length} guides completed</span>
      <input type="search" autoFocus={embedded} aria-label="Search the guides" placeholder="What do you want to do? Try “building height” or “invite a teammate”" value={query} onChange={e=>{search(e.target.value);filter('')}}/>
    </header>
    <div className="lr-layout">
      <nav aria-label="Guide categories">{['',...groups].map(c=><button key={c} aria-pressed={category===c} onClick={()=>filter(c)}>{c||'All guides'}<span>{matches.filter(x=>!c||c===x.g.category).length}</span></button>)}</nav>
      <div>
        <h2 role="status">{query?results.length+' matching guides':category||'Explore guides'}</h2>
        {query&&quick.length>0&&<Quick items={quick}/>}
        {!results.length&&<div><p>No illustrated guides match. Try a shorter phrase or another category.</p><button className="lr-link" onClick={()=>{search('');filter('')}}>Show all guides</button></div>}
        <div className="lr-grid">{results.map(({g})=><button key={g.id} className="lr-card" onClick={()=>open(g)}>
          <img loading="lazy" alt="" src={photo(g)}/><small>{g.category}</small><strong>{g.title}</strong><span>{count(g)===g.steps.length?'✓ Completed':count(g)?count(g)+' of '+g.steps.length+' steps complete':g.steps.length+' steps'} →</span>
        </button>)}</div>
        {!query&&quick.length>0&&<Quick items={quick}/>}
        <p>Still stuck? <a target="_blank" rel="noreferrer" href="/feedback">Report a problem ↗</a></p>
      </div>
    </div></>}
  </div>
}
function Quick({items}:{items:string[][]}){
 return <section className="lr-quick"><h3>Quick answers</h3>{items.map(([title,copy,label,href])=><details open={items.length<=3} key={title}><summary>{title}</summary><p>{copy}</p><a target="_blank" rel="noreferrer" href={href}>{label} ↗</a></details>)}</section>
}
