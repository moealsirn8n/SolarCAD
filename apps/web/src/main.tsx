import {HelpButton} from './learn/HelpButton';
import {Loading,ThemeButton} from './workspace/Appearance';
import {Billing} from './account/Billing';
import {AccountGate} from './account/AccountGate';
import {Settings} from './account/Team';
import { Workspace } from './workspace/Workspace';
import { lazy, Suspense, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/ibm-plex-mono/latin-400.css';
import summary from '../../../.local/reference-summary.json';
import { StatusPanel } from './workspace/StatusPanel';
import './style.css';
import {Shell} from './Shell';
const Projects=lazy(()=>import('./projects/Projects'));
import {ClientLink} from './editor/revisions/Presentation';
import Designer from './editor/Designer';
import './platform.css';

const sheets = {
  layout: { label: 'Roof layout', file: 'roof-layout', alt: 'Dimensioned roof plan with three rows of eight PV modules and the edge setback.' },
  singleLine: { label: 'Single-line', file: 'single-line', alt: 'Single-line diagram connecting the two PV strings to the inverter.' },
} as const;

function App() {
  const [view, setView] = useState<keyof typeof sheets>('layout');
  const sheet = sheets[view];
  const url = '/reference/' + sheet.file + '.svg';
  return <>
    <header className="mast"><div className="mast-inner">
      <span className="brand"><img src="/mark.svg" width="36" height="36" alt="" />Solar<span>CAD</span></span>
      <HelpButton/><ThemeButton/><span className="environment"><i aria-hidden="true" />Local environment</span>
    </div></header>
    <main>
      <div className="page-heading"><div><p className="kicker">Solar engineering</p><h1>Workspace overview</h1><a href="/">Open Visual Designer</a></div>
        </div>
      <div className="workspace-grid">
        <section className="card drawing" aria-label="Reference drawing">
          <header className="sheet-head"><div><span className="kicker">Reference drawing</span><h2>{summary.title}</h2></div>
            <div className="tabs" role="group" aria-label="Drawing view">
              {(Object.keys(sheets) as (keyof typeof sheets)[]).map(key => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{sheets[key].label}</button>)}
            </div>
          </header>
          <div className={'drawing-board ' + view}>
            <span className="sheet-stamp">{summary.drawing} / {view === 'layout' ? 'PLAN' : 'SLD'}</span>
            <img className="sheet-image" src={url} alt={sheet.alt} />
          </div>
          <div className="sheet-foot"><span>{view === 'layout' ? <><i className="swatch"/> PV module <i className="setback"/> Edge setback</> : 'Electrical connection schedule'}</span>
            <a href={url} target="_blank" rel="noreferrer">Open sheet <span aria-hidden="true">↗</span></a></div>
        </section>
        <aside><section className="card record">
          <div className="card-title"><h2>Drawing details</h2><span className="rev">Rev {String(summary.revision).padStart(2, '0')}</span></div>
          <p className="capacity">{summary.dcKwp.toFixed(1)} <span>kWp</span></p><p className="capacity-label">Installed DC capacity</p>
          <dl><div><dt>PV modules</dt><dd>{summary.panels}</dd></div><div><dt>Strings</dt><dd>{summary.strings}</dd></div><div><dt>Edge setback</dt><dd>{summary.setbackMm} mm</dd></div></dl>
          <p className="fixture-note">Read-only SolarCAD sample drawing.</p>
        </section><StatusPanel /></aside>
      </div>
    </main>
  </>;
}

const Product=lazy(()=>import('./pilot/Product'));
const Feedback=lazy(()=>import('./pilot/Feedback'));
const Reviews=lazy(()=>import('./workspace/ReviewQueue'));
const Reports=lazy(()=>import('./reports/Reports').then(m=>({default:m.Reports})));
const path=location.pathname;
createRoot(document.getElementById('root')!).render(<StrictMode>
  {/^\/(product|help|pricing|terms|privacy)\/?$/.test(path)?<Suspense fallback={<Loading>Opening SolarCAD…</Loading>}><Product/></Suspense>:path==='/present'?<ClientLink/>:path==='/overview'?<App/>:<AccountGate>{user=>
    /^\/(start|feedback|projects|locations|catalog|reviews|reports|dashboard|clients|search|workspace|drawings|login|register|billing|team|account)(\/|$)/.test(path)?
      <Shell user={user}>
        {path.replace(/\/$/,'')==='/billing'?<Billing user={user}/>:path==='/team'||path==='/account'?<Settings user={user}/>:
          /^\/feedback\/?$/.test(path)?<Suspense fallback={<Loading>Loading feedback…</Loading>}><Feedback user={user}/></Suspense>:
          /^\/reviews\/?$/.test(path)?<Suspense fallback={<Loading>Loading reviews…</Loading>}><Reviews user={user}/></Suspense>:
          /^\/reports\/?$/.test(path)?<Suspense fallback={<Loading>Loading reports…</Loading>}><Reports user={user}/></Suspense>:
          path==='/drawings'?<Workspace user={user}/>:<Suspense fallback={<Loading>Opening projects…</Loading>}><Projects user={user}/></Suspense>}
      </Shell>:
    <Designer user={user} existing={path.match(/^\/designs\/([^/]+)\/(?:layout|3d|analysis|revisions|exports)\/?$/)?.[1]}/>
  }</AccountGate>}
</StrictMode>);
