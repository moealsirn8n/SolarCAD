import {useState,useEffect,useRef,type ReactNode} from 'react';
import './ribbon-tabs.css';
import {ribbonTabsWidth,useRibbonWidth} from './useRibbonWidth';
import type {SymbolName} from './Glyph';
import {Key,Group,blue,gold,green} from './RibbonTools';
import type {Tool} from '../cad/Plan';
import {WireBar} from '../electrical/ElectricalControls';
import type {Wiring} from '../electrical/useWiring';

type CommandName='Roof levels'|'Raise area'|'Roof walls'|'Villa wall'|'Fill roof'|'Fit row'|'Move panels'
  |'Mounting presets'|'Match structure'|'Align to edge'|'Optimizers'|'Cable sizing'|'Trace circuits'|'Find inverter'|'Validation center'|'Strings & MPPTs'|'Routes & cables'|'Mount equipment'
  |'Place AC board'|'Place DC box'|'Edit dimensions'|'Saved 2D views'|'Straighten'|'3D views'|'Shade map'
  |'Compare runs'|'Review & fix'|'Compare revisions'|'Export readiness'|'Bill of quantities'|'Installation set'|'Review package';
export type RibbonCommands=Record<CommandName,(()=>void)|undefined>;
type Props={
  commands:RibbonCommands;
  tab:string;setTab:(t:string)=>void;electrical:boolean;mode:(electrical:boolean)=>void;
  tool:Tool;choose:(t:Tool)=>void;wire:Wiring;locked:boolean;flip:()=>void;flipDisabled:boolean;
  importRoof:()=>void;grid:(area:boolean)=>void;planner:()=>void;site:()=>void;roof:()=>void;
  focus:(section:string)=>void;cad:ReactNode;extra:ReactNode;views:ReactNode;output:ReactNode;
  toggleMap:()=>void;map:boolean;user:string;workspace:string;readOnly:boolean;
  engineering:()=>void;fit:()=>void;locate:()=>void;sheet:()=>void;flipOrientation:()=>void;
};
export function Ribbon(p:Props){
  const narrow=useRibbonWidth()<ribbonTabsWidth;
  const track=useRef<HTMLDivElement>(null);

  const [fold,collapse]=useState(false);
  const [overflow,setOverflow]=useState(false);
  useEffect(()=>{
    const element=track.current;
    if(!element)return;
    element.scrollLeft=0;
    const resize=new ResizeObserver(()=>setOverflow(element.scrollWidth>element.clientWidth+1));
    resize.observe(element);
    for(const child of element.children)resize.observe(child);
    return ()=>resize.disconnect();
  },[p.tab,p.electrical,fold,p.wire.enabled]);
  const act=(t:Tool)=>()=>p.choose(t);
  const command=(name:CommandName,icon:SymbolName,color=blue,large=false)=>
    <Key icon={icon} color={color} large={large} text={name} disabled={!p.commands[name]} run={()=>p.commands[name]?.()}/>;
  const tool=(t:Tool,icon:SymbolName,text:string,large=false,color=blue)=><Key icon={icon} text={text} label={t==='Module'||t==='Inverter'?'+ '+t:t} active={p.tool===t} run={act(t)} large={large} color={color} disabled={p.readOnly&&!['Select','Box select','Brush select','Pan','Ruler'].includes(t)}/>;
  const draw=<Group name="Draw">{tool('Draw roof','roof','Roof boundary',true)}
    <div>{tool('Roof face','line','Roof face',false,green)}{tool('Mounting area','rect','Mounting area')}{tool('Exclusion zone','poly','Exclusion',false,gold)}</div></Group>;
  const panels=<Group name="PV layout">
    {tool('Module','panel','Place panel',true)}
    <Key large icon="grid" color={green} text="Generate grid" label="Preview panel grid" run={()=>p.grid(false)} active={p.tool==='Place grid'} disabled={p.readOnly}/>
    <Key large icon="fit" color={gold} text="Fill area" run={()=>p.grid(true)} active={p.tool==='Fill area'} disabled={p.readOnly}/>
    <div><Key icon="mirror" text="Flip sides" disabled={p.flipDisabled} run={p.flip}/>
      <Key icon="rotate" text="Orientation" color={green} run={p.flipOrientation} disabled={p.flipDisabled}/>
      <Key icon="sun" text="Optimize" label="Open layout planner" color={gold} run={p.planner} disabled={p.locked}/></div>
  </Group>;
  const structures=<Group name="Structures">{tool('Draw structure','frame','Mounting frame',true,gold)}
    <div><Key icon="plus" text="Row controls" color={green} run={()=>p.focus('frame')}/>
      <Key icon="layers" text="Structures" label="Browse structures" run={()=>p.focus('structures')}/></div></Group>;
  const electric=<Group name="Electrical"><Key icon="bolt" large color={gold} text="Engineering" run={p.engineering}/>
    <div>{tool('Inverter','inv','Inverter')}<Key icon="bolt" text="MPPT" color={gold} run={()=>p.focus('mppt')}/>
    <Key icon="new" text="SLD" run={p.sheet}/></div></Group>;
  const annotations=<Group name="Annotate">{tool('Add text','cross','Add text',true)}{tool('Distance','dim','Dimension',true)}<div>
    {tool('Area','poly','Area',false,gold)}{tool('Angle','axis','Angle',false,green)}
    <Key icon="cross" text="Ruler" label="Ruler / dimension" active={p.tool==='Ruler'} run={act(p.tool==='Ruler'?'Select':'Ruler')}/></div></Group>;
  const site=<Group name="Site model">{tool('Move / turn building','roof','Move / turn building',true)}<Key large icon="roof" text="Roof settings" run={p.roof}/>
    <div>{tool('Obstacle','rect','Obstacle',false,gold)}{tool('Walkway','line','Walkway')}{tool('Parapet','poly','Parapet',false,green)}</div>
    <div>{tool('Wall','rect','Wall',false,green)}{tool('Box obstacle','rect','Box obstacle',false,gold)}</div>
    <Key icon="layers" text="Site tools" run={p.site} large/></Group>;
  const view=<Group name="Navigate">{tool('Pan','move','Pan',true)}<div>
    <Key icon="fit" text="Reset view" label="100% / Reset" run={p.fit}/>
    <Key icon="zoom" text="Locate" label="Locate selection" run={p.locate}/>
    <Key icon="eye" text={p.map?'Hide map':'Show map'} run={p.toggleMap}/></div></Group>;
  const select=<Group name="Selection"><div>{tool('Select','cursor','Select')}{tool('Box select','rect','Box select',false,green)}{tool('Brush select','panel','Brush select',false,gold)}</div></Group>;
  const wiring=<Group name="String tools"><WireBar wire={p.wire} choose={p.choose}/></Group>;
  const contents:Record<string,ReactNode>={
    Home:<>{select}<Group name="Validation">{command('Review & fix','check',green,true)}</Group></>,
    Site:<><Group name="Plan"><Key large icon="roof" text="Import roof plan" run={p.importRoof} disabled={p.readOnly} color={green}/></Group>
      <Group name="Building">{command('Roof levels','layers',blue,true)}{command('Raise area','raise',green,true)}</Group>
      {draw}<Group name="3D walls"><div>{command('Roof walls','wall',green)}{command('Villa wall','wall')}</div></Group>{site}</>,
    Panels:<>{panels}<Group name="By roof level">{command('Fill roof','grid',green,true)}
      <div>{command('Fit row','row')}{command('Move panels','move')}</div></Group>
      <Group name="Array"><Key icon="grid" text="Panel layout" large run={()=>p.focus('arrays')}/></Group></>,
    Structures:<>{structures}<Group name="Adjust structures">{command('Mounting presets','frame',green,true)}
      <div>{command('Match structure','copy')}{command('Align to edge','axis')}</div></Group></>,
    Electrical:<><Group name="Optimizers">{command('Optimizers','wire',gold)}</Group><Group name="Plan wiring"><div>{command('Strings & MPPTs','wire',green)}{command('Routes & cables','route')}{command('Cable sizing','wire',gold)}</div></Group>
      <Group name="Checks"><div>{command('Trace circuits','wire',green)}{command('Find inverter','compare')}{command('Validation center','check',gold)}</div></Group>
      {wiring}{electric}<Group name="Equipment">{command('Mount equipment','mount',green,true)}
      <div>{command('Place AC board','bolt',gold)}{command('Place DC box','rect')}</div></Group></>,
    Annotate:<>{annotations}<Group name="Dimensions">{command('Edit dimensions','dim',green,true)}</Group></>,
    View:<>{view}<Group name="Views & isolation"><div>{command('Saved 2D views','save')}{command('Straighten','axis')}{command('3D views','cube',green)}</div></Group>
      <Group name="Analysis"><div>{command('Shade map','sun',gold)}{command('Compare runs','compare')}</div></Group>
      <Group name="Layers"><Key icon="layers" text="Layers" run={()=>p.focus('layers')} large/></Group>{p.views}{p.extra}</>,
    Output:<><Group name="Review"><div>{command('Review & fix','check',green)}{command('Compare revisions','compare')}{command('Export readiness','check',gold)}</div></Group>
      <Group name="Installation">{command('Installation set','sheets',green,true)}{command('Bill of quantities','list',blue,true)}{command('Review package','sheets',green,true)}</Group>{p.output}</>
  };
  function activate(t:string){
    collapse(false);
    if(t==='Electrical'&&!p.electrical)p.mode(true);
    if(p.electrical&&!['Electrical','View','Output'].includes(t))p.mode(false);
    p.setTab(t);
    track.current?.scrollTo(0,0);
  }
  return <>
    <nav className="rb-tabs" aria-label="Ribbon">
      {narrow?<select aria-label="Ribbon section" value={p.tab} onChange={e=>activate(e.target.value)}>
        {Object.keys(contents).map(t=><option key={t}>{t}</option>)}
      </select>:Object.keys(contents).map(t=><button key={t} aria-pressed={p.tab===t} onClick={()=>activate(t)}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
          e.preventDefault();e.stopPropagation();
          const tabs=Object.keys(contents);
          const i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(tabs.indexOf(t)+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
          activate(tabs[i]);
          e.currentTarget.parentElement?.querySelectorAll('button')[i]?.focus();
        }}>{t}</button>)}
      <span>{p.workspace}　 /　{p.user}</span>
      {overflow&&!fold&&[-1,1].map(dir=><button key={dir} className="rb-arrow" aria-label={dir===1?'Next ribbon tools':'Previous ribbon tools'} onClick={()=>track.current?.scrollBy({left:dir*track.current.clientWidth*.72,behavior:'smooth'})}>{dir===1?'›':'‹'}</button>)}
      <button aria-label={fold?'Expand ribbon':'Minimize ribbon'} onClick={()=>collapse(!fold)}>{fold?'⌄':'⌃'}</button>
    </nav>
    <div ref={track} className={'rb-track'+(fold?' folded':'')} onWheel={e=>{if(!e.deltaX&&e.currentTarget.scrollWidth>e.currentTarget.clientWidth)e.currentTarget.scrollLeft+=e.deltaY}}>
      {contents[p.tab]}
      {/* Keep keyboard commands and the clipboard mounted across tabs. */}
      <div className="rb-block rb-Modify" hidden={p.tab!=='Home'}>{p.cad}</div>
    </div>
  </>
}
