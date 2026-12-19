import {trayFor} from './trays';
import type {CableChoice} from './CableSection';
import {useCableSpacing} from './CableSpacing';
import {useFrame} from '../cad/useFrame';
import { useEffect,useMemo,useState,useRef } from 'react';
import {crossed} from '../cad/sweep';
import { type Drawing,type Point,type Circuit } from '../model';
import { freeEnd,join,newCircuit,owner,wireTools,type Contact,type Pole } from './wiring';

export function useWiring(d:Drawing,tool:string,current:Circuit|undefined,commit:(d:Drawing)=>boolean,
  focus:(id:string)=>void,message:(s:string)=>void) {
  const [passage,editPassage]=useState('');
  const [section,selectSection]=useState<CableChoice>();
  const spacing=useCableSpacing(d,commit,message);
  const [cablePart,selectPart]=useState<'all'|'positive'|'negative'|'jumpers'>('all');
  const [insertBend,setInsertBend]=useState(false);
  useEffect(()=>{selectPart('all');setInsertBend(false);},[tool,current?.id]);
  const [selectedLink,pickLink]=useState('');
  const link=current?.panels.slice(0,-1).includes(selectedLink)?selectedLink:undefined;
  const [review,setReview]=useState(false);
  const seed=useRef<string[]>([]);
  const [trace,setTrace]=useState<string[]>([]);
  const [start,setStart]=useState<Contact>();
  useEffect(()=>editPassage(''),[tool,current?.id,cablePart,section?.pole,section?.from]);
  const enabled=wireTools.some(t=>t===tool);
  const assigned=useMemo(()=>new Set(d.strings.flatMap(s=>s.panels)),[d.strings]);
  const paint=useFrame();
  const pendingHits=useRef<string[]>([]);
  const last=useRef<Point>();
  const tracing=()=>last.current!==undefined;
  function reset(){paint.clear();last.current=undefined;pendingHits.current=[];setReview(false);setTrace([]);setStart(undefined);}
  function preview(ids:string[]){
    const free=ids.filter(id=>!owner(d,id));
    if(!free.length)return;
    if(tool==='Quick connect'){setTrace(free);setReview(true);}
    else seed.current=free;
  }
  useEffect(()=>{
    reset();
    if(tool==='Quick connect'&&seed.current.length){
      setTrace(seed.current);setReview(true);
    }
    seed.current=[];
  },[tool,d]);
  function save(strings:Circuit[],s:Circuit) {
    if(strings.length>100)return message('Drawing limit reached (100 strings).');
    if(commit({...d,strings})) {focus(s.id);reset();}
  }
  function patch(s:Circuit,values:Partial<Circuit>) {
    save(d.strings.map(c=>c===s?{...c,...values}:c),s);
  }
  function confirm() {
    if(!review||!trace.length)return;
    const s=newCircuit(d.strings,trace);
    save([...d.strings,s],s);
  }
  function backtrack(){setTrace(ids=>ids.slice(0,-1));}
  function beginTrace(pt:Point){last.current=pt;visit(pt);}
  function visit(pt:Point,finish=false){
    // Escape clears the active stroke even if the pointer is still captured.
    const from=last.current;
    if(!from)return;
    last.current=finish?undefined:pt;
    // Capture every segment in traversal order, but publish at most once per frame.
    for(const id of crossed(d.panels,from,pt))if(!assigned.has(id))pendingHits.current.push(id);
    if(finish){paint.clear();flush(true);}
    else paint.paint(()=>flush(false));
  }
  function flush(finish:boolean){
    const hits=pendingHits.current;
    pendingHits.current=[];
    setTrace(ids=>{
      const next=[...ids];
      for(const id of hits){
        if(next[next.length-2]===id)next.pop();
        else if(!next.includes(id))next.push(id);
      }
      return next.length===ids.length&&next.every((id,i)=>id===ids[i])?ids:next;
    });
    setReview(finish);
  }
  function touch(a:Contact) {
    if(!freeEnd(d,a))return message('That terminal is already linked. Choose a free string end.');
    message('');
    if(!start)return setStart(a);
    if(start.id===a.id&&start.pole===a.pole)return setStart(undefined);
    try {
      const {strings,circuit}=join(d,start,a);
      save(strings,circuit);
    }catch(error){message((error as Error).message);}
  }
  function assign(inverter:string,mppt:number,pole?:Pole,target=current,port=1) {
    if(trace.length)return message('Confirm or cancel the new string first.');
    let s=target;
    if(!s&&inverter&&!start){
      const loose=d.strings.filter(c=>!c.inverter&&c.panels.length);
      if(loose.length===1)s=loose[0];
    }
    if(start&&pole){
      if(start.pole!==pole)return message('Choose the matching inverter polarity.');
      s=owner(d,start.id)??newCircuit(d.strings,[start.id]);
    }
    if(!s)return message('Select a string or a free panel terminal first.');
    if(s.inverter===inverter&&s.mppt===mppt&&(s.port??1)===port){focus(s.id);reset();return;}
    if(d.strings.some(c=>c!==s&&c.inverter===inverter&&c.mppt===mppt&&(c.port??1)===port))
      return message('That MPPT input is occupied. Choose a free input.');
    const next={...s,combiner:undefined,port:inverter&&port>1?port:undefined,inverter:inverter||null,mppt,positive:undefined,negative:undefined};
    save(d.strings.includes(s)?d.strings.map(c=>c===s?next:c):[...d.strings,next],next);
  }
  function jumperRoute(s:Circuit,from:string,to:string,points:Point[]){
    if(trayFor(d,{stringId:s.id,pole:'positive',from}))return message('Remove this link from its tray to route it separately.');
    if(points.length>32||points.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000))
      return message('Use up to 32 bends within 100 m of the origin.');
    const other=s.jumpers?.filter(j=>j.from!==from)??[];
    patch(s,{jumpers:points.length?[...other,{from,to,points}]:other});
  }
  function route(pole:Pole,points:Point[],s=current) {
    if(!s?.inverter||!s.panels.length)return message('Select a string with modules and an inverter input first.');
    if(trayFor(d,{stringId:s.id,pole}))return message('Remove this lead from its tray to route it separately.');
    if(points.length>64||points.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000))
      return message('Use up to 64 bends within 100 m of the origin.');
    patch(s,{[pole]:points});
  }
  const choice=section?.id===current?.id?section:undefined;
  const pole=cablePart==='positive'||cablePart==='negative'?cablePart:choice?.pole;
  const tray=current&&(link||pole)?trayFor(d,{stringId:current.id,pole:pole??'positive',from:link}):undefined;
  const [free,setFree]=useState(false),[axis,setAxis]=useState<'x'|'y'>();
  const origin=useRef<Point[]>();
  useEffect(()=>{origin.current=pole?current?.[pole]:undefined;setFree(false);setAxis(undefined)},[tool,current?.id]);
  function keyboard(action:string){
    if(action==='Free routing'){setFree(!free);setAxis(undefined);message(free?'Cable snapping on':'Free routing');return}
    if(action==='Horizontal route'||action==='Vertical route'){setFree(false);setAxis(action==='Horizontal route'?'x':'y');message(action);return}
    if(!current||!pole)return;
    if(action==='Cancel cable')patch(current,{[pole]:origin.current});
    if(action==='Undo bend'&&current[pole]?.length)route(pole,current[pole]!.slice(0,-1));
  }
  return {free,axis,keyboard,passage,editPassage,tray,commit,enabled,tool,current,section,selectSection,spacing,cablePart,selectPart,insertBend,setInsertBend,link,pickLink,trace,review:tool==='Quick connect'&&review&&trace.length>0,preview,start,confirm,backtrack,beginTrace,tracing,visit,touch,assign,route,jumperRoute,reset,patch,focus,message};
}
export type Wiring=ReturnType<typeof useWiring>;
