import {useEffect,useState} from 'react';
import {Icon} from '../../workspace/Appearance';
import {resizePanel} from './DesignBar';

export function usePanels(){
  const narrow=()=>matchMedia('(max-width:960px)').matches;
  const [left,setLeft]=useState(()=>!narrow());
  const [right,setRight]=useState(()=>!narrow());
  useEffect(()=>{
    const view=matchMedia('(max-width:960px)');
    function resize(){setLeft(!view.matches);setRight(!view.matches);}
    view.addEventListener('change',resize);
    return ()=>view.removeEventListener('change',resize);
  },[]);
  function showLeft(open:boolean){if(open&&narrow())setRight(false);setLeft(open);}
  function showRight(open:boolean){if(open&&narrow())setLeft(false);setRight(open);}
  return {left,right,showLeft,showRight};
}

export function PanelToggles({left,right,showLeft,showRight}:ReturnType<typeof usePanels>){
  return <div className="cad-toggles">
    <button aria-pressed={left} aria-label="Explorer" title="Explorer" onClick={()=>showLeft(!left)}><Icon name="panel"/><span>Explorer</span></button>
    <button aria-pressed={right} aria-label="Properties" title="Properties" onClick={()=>showRight(!right)}><Icon name="sliders"/><span>Properties</span></button>
  </div>;
}

export function PanelSize(){
  return <div className="cad-panel-size" role="group" aria-label="Panel size">
    <span>Panel size</span>
    {[false,true].map(wide=><button type="button" key={String(wide)} onClick={()=>{
      resizePanel('left',wide?280:206);
      resizePanel('right',wide?316:246);
    }}>{wide?'Wide':'Compact'}</button>)}
  </div>;
}
