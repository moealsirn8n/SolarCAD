import {useEffect,useRef} from 'react';

// Only paint the newest preview. Releases bypass the queue, using the final pointer coordinates.
export function useFrame(){
  const pending=useRef<number>();
  function clear(){
    if(pending.current!==undefined)cancelAnimationFrame(pending.current);
    pending.current=undefined;
  }
  useEffect(()=>clear,[]);
  return {clear,paint(draw:()=>void){
    clear();
    pending.current=requestAnimationFrame(()=>{pending.current=undefined;draw()});
  }};
}
