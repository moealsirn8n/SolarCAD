import type {Index} from './Projects';

function SolarArray(){
  return <svg className="portfolio-art" aria-hidden="true" viewBox="0 0 300 126" fill="none">
    <circle cx="221" cy="42" r="23" fill="#ffd17b"/>
    <circle cx="221" cy="42" r="29" stroke="#ffe5a3" strokeDasharray="2 4"/>
    <path d="M10 82 60 54 93 65 134 38 163 55 193 50 260 77 299 66V126H0Z" fill="#73cbbb" opacity=".13"/>
    <path d="M0 100 60 72 100 87 151 70 165 76 218 59 288 87 300 83" stroke="#87d6bd" opacity=".52"/>
    <g stroke="#8cd8c7" strokeWidth="1.35">
      <path d="M51 116h218M96 85v31M210 85v31M75 116l21-24 22 24M190 116l20-24 21 24"/>
      <path d="M78 42h151l23 50H55z" fill="#164851"/>
      <path d="M78 42h151l23 50H55zM116 42l-12 50m50-50v50m37-50 12 50M67 64h172"/>
      <path opacity=".45" d="M96 42 79 92m56-50-6 50m44-50 5 50m32-50 17 50M73 53h161M61 77h184"/>
      <path d="M55 92v4h197v-4" fill="#32756a"/>
    </g>
  </svg>;
}

type Props={index:Index;projects:number;running:number;designated:number;dc:number;create?:()=>void};
export function PortfolioOverview({index,projects,running,designated,dc,create}:Props){
  const metrics=[
    ['Projects',projects,'/projects','M3 6h7l2 3h9v11H3zM3 11h18'],
    ['Active projects',running,'/projects?status=ACTIVE','M2 12h5l3-8 4 16 3-8h5'],
    ['Locations',index.sites.length,'/locations','M19 10q0 5-7 12-7-7-7-12a7 7 0 0 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
    ['Drawings',index.designs.filter(d=>!d.archived).length,'/drawings','M20 13v7H4V4h9M10 14l1-4 7-7 3 3-7 7z']
  ] as const;
  return <>
    <section className="portfolio-hero">
      <div><span>Workspace portfolio</span><h2>Design overview</h2>
        <p>{projects?<>Project design selected for {designated} of {projects} {projects===1?'project':'projects'}</>:'Create a project to start tracking design capacity.'}</p>
        {!!projects&&<progress aria-label="Projects with a designated design" value={designated} max={projects}/>}
      </div>
      <SolarArray/>
      <div className="portfolio-total"><small>Designated DC capacity</small>
        <strong>{designated?dc.toLocaleString(undefined,{maximumFractionDigits:3}):'—'} <small>kWp</small></strong></div>
      {create&&<button onClick={create}>+ New project</button>}
    </section>
    <div className="metrics portfolio-metrics">{metrics.map(([name,n,url,path])=>
      <a key={name} href={url}><i><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg></i>
        <small>{name}</small><strong>{n}</strong><span aria-hidden="true">↗</span></a>)}</div>
  </>;
}
