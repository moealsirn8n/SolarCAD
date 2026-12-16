import type {Tool} from '../cad/Plan';
import {StudioIcon,type StudioSymbol} from './StudioIcon';

type Command={icon:StudioSymbol;label:string;run:()=>void;name?:string;key?:string;active?:boolean;disabled?:boolean};
type Props={
  tool:Tool; choose:(t:Tool)=>void; grid:(fill:boolean)=>void; tilt?:()=>void;rotate:()=>void; flip:()=>void;
  fast:()=>void; inverter:()=>void; editCable:()=>void; fit:()=>void; undo?:()=>void; redo?:()=>void;
  connecting:boolean;readOnly:boolean; locked:boolean; pending:boolean; hasStrings:boolean; toggle:()=>void;
};
export function StudioToolbar(p:Props){
  const groups:Command[][]=[
    [{icon:'select',label:'Select',key:'V',active:p.tool==='Select'&&!p.connecting,run:()=>p.choose('Select')},
     {icon:'brush',label:'Brush',name:'Brush select',key:'P',active:p.tool==='Brush select',run:()=>p.choose('Brush select')},
     {icon:'pan',label:'Pan',key:'H',active:p.tool==='Pan',run:()=>p.choose('Pan')}],
    [{icon:'array',label:'Panel array',key:'A',active:p.tool==='Place grid',disabled:p.readOnly,run:()=>p.grid(false)},
     {icon:'area',label:'Fill area',active:p.tool==='Fill area',disabled:p.readOnly,run:()=>p.grid(true)},
     {icon:'rotate',label:'Orientation',disabled:p.locked,run:p.rotate},
     {icon:'tilt',label:'Tilt',disabled:!p.tilt,run:()=>p.tilt?.()},
     {icon:'flip',label:'Flip ±',disabled:p.locked,run:p.flip}],
    [{icon:'string',label:'Fast string',key:'S',active:p.tool==='Quick connect',disabled:p.readOnly,run:p.fast},
     {icon:'connect',label:'Inverter',key:'I',active:p.tool==='Inverter'||p.connecting,run:p.inverter},
     {icon:'cable',label:'Edit cable',key:'C',active:p.tool==='Drag cables',disabled:p.readOnly||!p.hasStrings,run:p.editCable}],
    [{icon:'fit',label:'Fit view',key:'F2',run:p.fit},
     {icon:'undo',label:'Undo',key:'Ctrl+Z',disabled:!p.undo,run:()=>p.undo?.()},
     {icon:'redo',label:'Redo',key:'Ctrl+Y',disabled:!p.redo,run:()=>p.redo?.()}]
  ];
  return <nav className="studio-toolbar" aria-label="CAD tools" onWheel={e=>{
    if(!e.deltaX&&e.currentTarget.scrollWidth>e.currentTarget.clientWidth)e.currentTarget.scrollLeft+=e.deltaY;
  }}>
    {groups.map(group=><div key={group[0].icon}>{group.map(c=><button key={c.icon} type="button"
      title={(c.name??c.label)+(c.key?' · '+c.key:'')} aria-label={c.name} aria-pressed={c.active}
      data-action={c.icon} disabled={c.disabled||(p.pending&&c.icon!=='fit')} onClick={c.run}>
      <StudioIcon name={c.icon} size={25}/>{c.label}</button>)}</div>)}
    <button className="studio-more" title="Show all ribbon tools and drawing settings" onClick={p.toggle}>
      <StudioIcon name="adjust" size={23}/>All tools</button>
  </nav>;
}
