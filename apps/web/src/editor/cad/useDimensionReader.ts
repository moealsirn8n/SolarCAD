import {useEffect,useState} from 'react';
import type {Point} from '../model';
import {suggestScale,type Dimension,type Label,type Unit,unitCm} from './planDimensions';

type Choice={line:Dimension;text:string;unit:Unit};
const choice=(line:Dimension):Choice=>({line,text:String(line.value),unit:line.unit});

export function useDimensionReader(canvas:HTMLCanvasElement|undefined,labels:Label[]){
  const [lines,found]=useState<Dimension[]>([]);
  const [pair,choose]=useState<Choice[]>([]);
  const [manual,setManual]=useState(false);
  const [reading,scan]=useState(false);
  const [adjusted,move]=useState<Point[]>();
  useEffect(()=>{
    found([]);choose([]);move(undefined);scan(!!canvas);
    if(!canvas)setManual(false);
    if(!canvas)return;
    let live=true,worker:Worker|undefined;
    const finish=(lines:Dimension[])=>{
      worker?.terminate();
      if(!live)return;
      found(lines);choose(suggestScale(lines).map(choice));scan(false);
    };
    createImageBitmap(canvas).then(image=>{
      if(!live){image.close();return;}
      worker=new Worker(new URL('./dimensionReader.worker.ts',import.meta.url),{type:'module'});
      worker.onmessage=({data}:MessageEvent<Dimension[]>)=>finish(data);
      worker.onerror=()=>finish([]);
      worker.postMessage({image,labels},[image]);
    }).catch(()=>finish([]));
    return ()=>{live=false;worker?.terminate();};
  },[canvas,labels]);
  const active=!manual&&pair.length===2;
  const refs=adjusted??pair.flatMap(({line})=>[line.a,line.b]);
  const [base,check]=pair.map(v=>Number(v.text)*unitCm[v.unit]);
  function update(index:number,edit:Partial<Choice>){
    choose(pair.map((v,i)=>i===index?{...v,...edit}:v));
  }
  function select(index:number,line:Dimension){
    update(index,choice(line));
    const next=refs.slice();
    next.splice(index*2,2,line.a,line.b);
    move(next);
  }
  function reset(){choose(suggestScale(lines).map(choice));move(undefined);setManual(false);}
  return {lines,pair,reading,manual,setManual,active,base,check,refs,move,update,select,reset};
}
