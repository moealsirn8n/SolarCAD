import {useEffect,useState} from 'react';
import type {Anchor,Dimension,Drawing,Point} from '../../model';
import type {Tool} from '../Plan';
import {captureBlock,insertBlock,type Block} from './blocks';
import {saveDimension} from './dimensions';
import {addLine,length,proposedPath,snapNames,updateShape,type Segment,type SnapName} from './geometry';

export const actions=['Line','Trim','Extend','Offset','Fillet','Copy from base','Create block','Insert','Pick anchor'] as const;
export type Action=typeof actions[number];
export type Page='Geometry'|'Blocks'|'Dimensions'|'Snaps'|'Shortcuts';
export const commands=['Precision','Line','Trim','Extend','Offset','Fillet','Copy from base','Create block','Blocks','Distance','Area','Angle','Draw structure','Wall','Box obstacle','Box select','Brush select','Pan','Fit view'] as const;
export type Command=typeof commands[number];
export type Bindings=Partial<Record<Command,string>>;
type Props={d:Drawing;ids:string[];scope:string;enabled:boolean;active:boolean;change:(next:Drawing)=>boolean;
  select:(ids:string[])=>void;tool:Tool;choose:(t:Tool)=>void;reveal:()=>void;message:(v:string)=>void;fit:()=>void};

function load<T>(key:string,fallback:T):T{
  try{return JSON.parse(localStorage.getItem(key)??'null')??fallback;}catch{return fallback;}
}
export function keyName(e:Pick<KeyboardEvent,'key'|'shiftKey'|'ctrlKey'|'altKey'|'metaKey'>){
  return [e.ctrlKey||e.metaKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.key.toUpperCase()].filter(Boolean).join('+');
}
export function usePrecision(p:Props){
  const {d,ids}=p;
  const storage='sc.cad.blocks.'+p.scope,key='sc.cad.keys.'+p.scope;
  const [page,setPage]=useState<Page>();
  const [action,run]=useState<Action>();
  const [points,setPoints]=useState<Point[]>([]);
  const [boundary,limit]=useState<Segment>();
  const [value,amount]=useState('100');
  const [snapModes,snaps]=useState<SnapName[]>([...snapNames]);
  const [blocks,store]=useState<Block[]>(()=>load(storage,[]));
  const [bindings,assign]=useState<Bindings>(()=>load(key,{}));
  const [name,rename]=useState('');
  const [block,place]=useState<Block>();
  const [dim,inspect]=useState(''),[index,mark]=useState(0);
  const [error,fail]=useState('');
  const dimension=d.dimensions?.find(m=>m.id===dim)??d.dimensions?.[0];
  const active=p.active&&p.enabled&&p.tool==='Select'?action:undefined;
  function persist<T>(field:string,next:T,update:(value:T)=>void){
    try{localStorage.setItem(field,JSON.stringify(next));update(next);fail('');return true;}
    catch{fail('Browser storage is unavailable or full.');return false;}
  }
  function library(next:Block[]){return persist(storage,next,store);}
  function bind(next:Bindings){return persist(key,next,assign);}
  function reset(){
    run(undefined);place(undefined);setPoints([]);limit(undefined);fail('');
  }
  function show(tab?:Page){
    reset();setPage(tab);
    if(tab)p.reveal();
  }
  function editDimension(m:Dimension){show('Dimensions');inspect(m.id);mark(0);}
  function start(op:Action,item?:Block){
    if(!p.enabled)return;
    const tab=op==='Pick anchor'?'Dimensions':['Insert','Create block','Copy from base'].includes(op)?'Blocks':'Geometry';
    p.choose('Select');show(tab);
    if(op==='Create block'&&!name.trim()){fail('Name the block first.');return;}
    if((op==='Copy from base'||op==='Create block')&&!ids.length){fail('Select the objects to copy first.');return;}
    if(op==='Offset'||op==='Fillet'){
      if(!Number.isFinite(Number(value))||!Number(value)||op==='Fillet'&&Number(value)<0){fail('Enter a valid distance in millimetres.');return;}
    }
    run(op);place(item);
  }
  function command(c:Command){
    if(c==='Precision'||c==='Blocks')show(c==='Precision'?'Geometry':'Blocks');
    else if(c==='Fit view')p.fit();
    else if(c==='Create block'&&!name.trim())show('Blocks');
    else if(actions.some(a=>a===c))start(c as Action);
    else {reset();p.choose(c as Tool);}
  }
  function apply(work:()=>Drawing,after?:()=>void){
    if(!p.enabled){fail('Finish the current edit before applying a precision change.');return false;}
    try{
      if(!p.change(work()))return false;
      reset();after?.();return true;
    }catch(e){fail((e as Error).message);return false;}
  }
  function finish(closed=false){
    if(active!=='Line')return;
    apply(()=>addLine(d,points,closed),()=>p.select([]));
  }
  function pick(at:Anchor,edge?:Segment){
    fail('');
    try{
      if(active==='Line'){
        if(points.length>=3&&length(points[0],at)<.0001){finish(true);return;}
        if(points.length===60||points.length&&length(points.at(-1)!,at)<.0001)throw Error('Choose another point or finish the line.');
        setPoints([...points,{x:at.x,y:at.y}]);return;
      }
      if(active==='Copy from base'||active==='Create block'){
        const item=captureBlock(d,ids,at,name);
        if(active==='Create block'){
          if(blocks.some(b=>b.name.toLowerCase()===item.name.toLowerCase()))throw Error('Use a different block name or rename the existing block.');
          if(library([...blocks,item])){reset();rename('');}
        }else{place(item);run('Insert');}
        return;
      }
      if(active==='Insert'&&block){
        const result=insertBlock(d,block,at);
        apply(()=>result.drawing,()=>p.select(result.selected));return;
      }
      if(active==='Pick anchor'&&dimension){
        apply(()=>saveDimension(d,{...dimension,anchors:dimension.anchors.map((a,i)=>i===index?at:a)}));return;
      }
      if(!edge)throw Error('Click closer to an edge.');
      if((active==='Trim'||active==='Extend')&&!boundary){limit(edge);return;}
      const path=proposedPath(active,edge,at,Number(value)/10,boundary);
      if(path)apply(()=>active==='Offset'?addLine(d,path,edge.shape.closed):updateShape(d,edge.shape,path));
    }catch(e){fail((e as Error).message);}
  }
  const prompt=active==='Line'?(points.length?'Next vertex · Enter finishes · Backspace removes last':'Pick the first point'):
    active==='Trim'||active==='Extend'?(boundary?(active==='Trim'?'Pick the portion to remove':'Pick the edge to extend'):'Pick a cutting boundary'):
    active==='Offset'?'Pick the path to offset':active==='Fillet'?'Pick an edge near the corner to round':
    active==='Insert'?'Pick the insertion point':active==='Pick anchor'?'Pick a replacement point':active?'Pick the base point':'';

  useEffect(()=>{
    store(load(storage,[]));assign(load(key,{}));rename('');setPage(undefined);reset();
  },[storage,key]);
  useEffect(()=>{reset();},[d]);
  useEffect(()=>{if(!p.active)reset();},[p.active]);
  useEffect(()=>{
    if(!p.active)return;
    function keydown(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]')||
         (e.target as Element)?.closest('input,textarea,select,[contenteditable],.precision-key'))return;
      const c=commands.find(cmd=>bindings[cmd]===keyName(e));
      if(active&&e.key==='Escape')reset();
      else if(active==='Line'&&e.key==='Enter')finish();
      else if(active==='Line'&&e.key==='Backspace')setPoints(points.slice(0,-1));
      else if(c&&p.enabled&&!e.repeat)command(c);
      else return;
      e.preventDefault();e.stopImmediatePropagation();
    }
    window.addEventListener('keydown',keydown,true);
    return ()=>window.removeEventListener('keydown',keydown,true);
  });
  return {page,show,active,start,points,boundary,pick,value,amount,snapModes,snaps,blocks,library,bindings,bind,command,
    name,rename,block,error,fail,apply,reset,finish,prompt,dimension,index,mark,editDimension};
}
export type Precision=ReturnType<typeof usePrecision>;
