import {useRef,type KeyboardEvent} from 'react';
import {useRibbonWidth} from './useRibbonWidth';
import './context-tools.css';
import type {Tool} from '../cad/Plan';
import {StudioIcon,type StudioSymbol} from './StudioIcon';

type Command={icon:StudioSymbol;label:string;run:()=>void;name?:string;key?:string;active?:boolean;disabled?:boolean};
import type {Action} from '../shortcuts/keys';
type Props={shortcut:(a:Action)=>string|undefined;precision:()=>void;precisionOpen:boolean;panels:React.ReactNode;
  electrical:boolean; placing:boolean; selection:number;
  tool:Tool; choose:(t:Tool)=>void; grid:(fill:boolean)=>void; tilt?:()=>void;rotate:()=>void; flip:()=>void;
  fast:()=>void; inverter:()=>void; editCable:()=>void; fit:()=>void; undo?:()=>void; redo?:()=>void;
  connecting:boolean;readOnly:boolean; locked:boolean; pending:boolean; hasStrings:boolean; toggle:()=>void;
};
export function StudioToolbar(p:Props){
  const groups:Command[][]=[
    [{icon:'select',label:'Select',key:'V',active:p.tool==='Select'&&!p.connecting,run:()=>p.choose('Select')},
     {icon:'brush',label:'Brush',name:'Brush select',key:'P',active:p.tool==='Brush select',run:()=>p.choose('Brush select')},
     {icon:'dimension',label:'Precision',active:p.precisionOpen,disabled:p.readOnly,run:p.precision},
     {icon:'pan',label:'Pan',key:'H',active:p.tool==='Pan',run:()=>p.choose('Pan')}],
    [{icon:'array',label:'Panel array',key:'A',active:p.tool==='Place grid',disabled:p.readOnly,run:()=>p.grid(false)},
     {icon:'area',label:'Fill area',active:p.tool==='Fill area',disabled:p.readOnly,run:()=>p.grid(true)},
     {icon:'rotate',label:'Orientation',disabled:p.locked,run:p.rotate},
     {icon:'tilt',label:'Tilt',disabled:!p.tilt,run:()=>p.tilt?.()},
     {icon:'flip',label:'Flip ±',disabled:p.locked,run:p.flip}],
    [{icon:'string',label:'Fast string',key:'S',active:p.tool==='Quick connect',disabled:p.readOnly,run:p.fast},
     {icon:'connect',label:'Inverter',key:'I',active:p.tool==='Inverter'||p.connecting,run:p.inverter},
     {icon:'cable',label:'Edit cable',key:'C',active:p.tool==='Drag cables',disabled:p.readOnly||!p.hasStrings,run:p.editCable}],
    [{icon:'turnBuilding',label:'Move / turn building',disabled:p.readOnly,active:p.tool==='Move / turn building',run:()=>p.choose('Move / turn building')},
     {icon:'labelText',label:'Add text',disabled:p.readOnly,active:p.tool==='Add text',run:()=>p.choose('Add text')},
     {icon:'wall',label:'Wall',disabled:p.readOnly,active:p.tool==='Wall',run:()=>p.choose('Wall')},
     {icon:'obstacle',label:'Obstacle',name:'Box obstacle',disabled:p.readOnly,active:p.tool==='Box obstacle',run:()=>p.choose('Box obstacle')}],
    [{icon:'fit',label:'Fit view',key:'F2',run:p.fit},
     {icon:'undo',label:'Undo',key:'Ctrl+Z',disabled:!p.undo,run:()=>p.undo?.()},
     {icon:'redo',label:'Redo',key:'Ctrl+Y',disabled:!p.redo,run:()=>p.redo?.()}]
  ];
  const width=useRibbonWidth();
  const more=useRef<HTMLDialogElement>(null);
  const current:StudioSymbol[]=p.placing?['rotate','flip']:p.electrical?['string','connect','cable']:
    p.selection?['rotate','tilt','flip']:['array','area'];
  const actionsByIcon:Partial<Record<StudioSymbol,Action>>={
    select:'Select',brush:'Brush select',pan:'Pan',array:'Panel array',string:'Fast string',
    connect:'Inverter',cable:'Edit cable',flip:p.placing?'Flip array':'Flip polarity',
    rotate:p.placing?'Rotate array':'Orientation',tilt:'Tilt'
  };
  for(const item of groups.flat()){
    const action=actionsByIcon[item.icon];
    if(action)item.key=p.shortcut(action);
  }
  const priority:StudioSymbol[]=['select','pan',...current,'dimension','undo','fit','brush','turnBuilding','labelText','array','area','string','connect','cable','tilt','redo','rotate','flip','wall','obstacle'];
  const order=[...new Set(priority)];
  // Keep both directions of a pending history edit within reach.
  if(p.redo){
    order.splice(order.indexOf('redo'),1);
    order.splice(order.indexOf('undo')+1,0,'redo');
  }
  // Keep the active command visible as the available space changes.
  const active=groups.flat().find(c=>c.active);
  if(active)order.unshift(...order.splice(order.indexOf(active.icon),1));
  const count=width>=1560?order.length:Math.max(2,Math.floor((width-(width>=1290?405:width>=700?270:165))/(width>=1290?79:73)));
  // Only commands applicable to this mode consume a slot on the ribbon.
  const applicable=(c:Command)=>{
    if(c.active)return true;
    if(p.placing)return ['select','pan','rotate','flip','fit','undo','redo'].includes(c.icon);
    if(p.electrical&&['dimension','wall','obstacle','area','array','flip','rotate','tilt'].includes(c.icon))return false;
    if(c.icon==='cable'&&!p.hasStrings)return false;
    if(c.icon==='tilt'&&!p.tilt)return false;
    if(['flip','rotate'].includes(c.icon)&&!p.selection)return false;
    return true;
  };
  const primary=new Set(groups.flat().filter(applicable).sort((a,b)=>order.indexOf(a.icon)-order.indexOf(b.icon)).slice(0,count));
  const visible=(c:Command)=>primary.has(c);
  const labels=['Selection','Panel layout','Electrical','Site','View and history'];
  function actions(extra:boolean){
    return groups.map((group,i)=>{
      const items=group.filter(c=>visible(c)!==extra);
      if(!items.length)return null;
      return <div key={i} role="group" aria-label={labels[i]} data-group={i}>
        {extra&&<strong>{labels[i]}</strong>}
        {items.map(c=><button key={c.icon} type="button"
          title={(c.name??c.label)+(c.key?' · '+c.key:'')} aria-label={c.name??c.label} aria-pressed={c.active}
          data-action={c.icon} disabled={c.disabled||(p.pending&&c.icon!=='fit')} onClick={()=>{
            if(extra)more.current?.close();
            c.run();
          }}>
          <StudioIcon name={c.icon} size={22}/>{c.label}{extra&&c.key&&<kbd>{c.key}</kbd>}</button>)}
      </div>;
    });
  }
  function navigate(e:KeyboardEvent<HTMLElement>){
    if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
    const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
    const index=items.indexOf(e.target as HTMLButtonElement);
    if(index<0)return;
    e.stopPropagation();e.preventDefault();
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:index+(e.key==='ArrowRight'?1:-1);
    items[(next+items.length)%items.length].focus();
  }
  const hidden=groups.flat().some(c=>!visible(c));
  return <>
    <nav className="studio-toolbar" aria-label="CAD tools" onKeyDown={navigate}>
      {p.panels}
      {actions(false)}
      {hidden&&<button type="button" aria-haspopup="dialog" className="overflow-toggle" onClick={()=>more.current?.showModal()}>
        <StudioIcon name="down"/>More</button>}
      <button className="studio-more" title="Show all ribbon tools and drawing settings" onClick={p.toggle}>
        <StudioIcon name="adjust" size={23}/>All tools</button>
    </nav>
    <dialog ref={more} className="tool-overflow" aria-label="More CAD tools" onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Escape'){e.preventDefault();more.current?.close();}
        else navigate(e);
      }}
      onClick={e=>{if(e.target===e.currentTarget)more.current?.close();}}>
      <section><header>More CAD tools<button aria-label="Close tool menu" onClick={()=>more.current?.close()}>×</button></header>
        {hidden?actions(true):<p>All commands are on the ribbon.</p>}
      </section>
    </dialog>
  </>;
}
