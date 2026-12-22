import {useEffect,useRef,useState} from 'react';
import type {Point} from '../model';
import {distance} from './planCalibration';
import {wallStrip,type PlanItem,type PlanTrace} from './planDetection';
import type {FeaturePreview} from './featureDrag';
import {scanPlan} from './scanPlan';
import {setOutline} from './planObjects';

type Action='pick'|'Parapet'|'Obstacle';
type Draft=PlanTrace&{closed:boolean};
const empty:Draft={roof:[],items:[],closed:false};

export function usePlanTrace(page:HTMLCanvasElement|undefined,scale:number,refs:Point[],invalidate:()=>void,roofMarks:Point[]=[],notes?:import('./import/recognition').Annotation[]){
  const [draft,set]=useState<Draft>(empty);
  const [active,activate]=useState(-1),[corner,mark]=useState(-1);
  const [focus,frame]=useState<Point[]>();
  const [action,mode]=useState<Action>(),[start,first]=useState<Point>();
  const [busy,loading]=useState(false),[message,say]=useState('');
  const scan=useRef<AbortController>();
  const featureEdits=useRef(new WeakMap<Draft,number>());
  const resized=useRef(new WeakSet<Draft>());
  const history=useRef<Draft[]>([]);
  const drag=useRef<Draft>();
  const [preview,previewFeature]=useState<FeaturePreview>();
  const [editCorners,setCorners]=useState(false);
  const item=preview?.item??draft.items[active],points=item?.points??draft.roof;
  const visible=preview?{...draft,items:draft.items.map((v,i)=>i===active?preview.item:v)}:draft;
  const closed=draft.closed||!!item;

  useEffect(()=>()=>scan.current?.abort(),[]);
  function select(i:number){
    activate(i);mark(-1);setCorners(false);previewFeature(undefined);first(undefined);mode(undefined);say('');
  }
  function reset(){
    scan.current?.abort();loading(false);history.current=[];drag.current=undefined;
    set(empty);select(-1);frame(undefined);
  }
  function update(value:Draft,track=true){
    if(track)history.current=[...history.current.slice(-39),draft];
    set(value);say('');invalidate();
  }
  function switchRoof(index:number){
    const {alternatives=[],roof,items}=draft,next=alternatives[index];
    if(!next)return;
    update({...next,alternatives:alternatives.map((r,i)=>i===index?{roof,items}:r),closed:true});
    select(-1);frame(next.roof);
  }
  function resize(roof:Point[]){
    const next={...setOutline(draft,roof),closed:draft.closed};
    resized.current.add(next);
    update(next);select(-1);
  }
  function undo(){
    const last=history.current.pop();
    if(last){update(last,false);select(featureEdits.current.get(draft)??-1);}
  }
  function turn(map:(p:Point)=>Point){
    const move=(t:PlanTrace):PlanTrace=>({...t,roof:t.roof.map(map),
      items:t.items.map(item=>({...item,points:item.points.map(map)})),
      alternatives:t.alternatives?.map(move)});
    function reproject(d:Draft){
      const next={...move(d),closed:d.closed},edited=featureEdits.current.get(d);
      if(edited!==undefined)featureEdits.current.set(next,edited);
      if(resized.current.has(d))resized.current.add(next);
      return next;
    }
    history.current=history.current.map(reproject);
    set(reproject(draft));frame(focus?.map(map));first(start&&map(start));
    drag.current=undefined;invalidate();
  }
  function change(next:Point[],moving=false){
    const value=item?{...draft,items:draft.items.map((v,i)=>i===active?{...v,edge:undefined,points:next}:v)}:
      {...setOutline(draft,next),closed:draft.closed};
    update(value,!moving||drag.current===draft);
    if(!moving)mark(-1);
  }
  function finishFeature(index:number,value:PlanItem){
    const next={...draft,items:draft.items.map((v,i)=>i===index?value:v)};
    featureEdits.current.set(next,index);
    update(next);
  }
  function patch(values:Partial<PlanItem>){
    finishFeature(active,{...draft.items[active],...values});
  }
  function addCorner(){
    const a=points[corner],b=points[(corner+1)%points.length];
    if(!a||!b||points.length===60)return;
    const next=points.slice();
    next.splice(corner+1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    change(next);mark(corner+1);
  }
  function remove(){
    update({...draft,items:draft.items.filter((_,i)=>i!==active)});select(-1);
  }
  async function detect(seed?:Point){
    if(!page||!scale||busy)return;
    scan.current?.abort();
    const controller=scan.current=new AbortController();
    loading(true);select(-1);
    try{
      const value=await scanPlan(page,scale,refs,seed,controller.signal,roofMarks,notes);
      if(controller.signal.aborted)return;
      if(!value){say('No closed roof found. Pick a clear spot inside the roof or trace its corners manually.');return;}
      update({...value,closed:true});frame(value.roof);
    }catch{
      if(!controller.signal.aborted)say('Could not detect this drawing. Try tracing the roof manually.');
    }finally{
      if(!controller.signal.aborted)loading(false);
    }
  }
  function begin(next?:Action){
    select(-1);mode(next);
  }
  function pick(p:Point){
    if(busy||!action)return;
    if(action==='pick'){void detect(p);return;}
    if(!start){first(p);return;}
    const wall=action==='Parapet';
    if((wall?distance(start,p):Math.min(Math.abs(p.x-start.x),Math.abs(p.y-start.y)))*scale<1){
      say('Choose a different end point.');return;
    }
    const polygon=wall?wallStrip(start,p,15/scale):[start,{x:p.x,y:start.y},p,{x:start.x,y:p.y}];
    update({...draft,closed:true,items:[...draft.items,{kind:action,height:100,points:polygon}]});
    select(draft.items.length);
  }
  const viewport={active,select,draft:visible,actions:{preview,previewFeature,finishFeature,editCorners},points,focus,start,corner,mark,closed,
    pick:action||busy?pick:undefined,beginEdit:()=>{drag.current=draft;}};
  return {draft,switchRoof,active,select,item,points,preview,editCorners,toggleCorners:()=>{mark(-1);setCorners(!editCorners);},closed,action,start,busy,message,viewport,begin,detect,reset,undo,turn,
    canUndo:!!history.current.length,resize,canUndoResize:resized.current.has(draft)&&!!history.current.length,change,patch,addCorner,remove,corner,
    canUndoFeature:!!history.current.length&&featureEdits.current.get(draft)===active,
    clear:()=>{update(empty);select(-1);},
    focusRoof:()=>frame([...draft.roof]),
    removeCorner:()=>change(points.filter((_,i)=>i!==corner)),
    removeKind:(kind:PlanItem['kind'])=>{update({...draft,items:draft.items.filter(v=>v.kind!==kind)});select(-1);}
  };
}
