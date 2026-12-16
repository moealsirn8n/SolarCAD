import {preparePanelMove} from './panelMove';
import type {Drawing} from '../model';

export function PanelOffset({drawing,ids,change,message}:{drawing:Drawing;ids:string[];change:(next:Drawing)=>boolean;message:(text:string)=>void}){
  return <details className="panel-offset">
    <summary>Move by exact distance</summary>
    <form onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      const by={x:Number(form.get('x')),y:Number(form.get('y'))};
      if(!by.x&&!by.y)return;
      try{
        const next=preparePanelMove(drawing,ids).finish(by);
        if(change(next))e.currentTarget.reset();
      }catch(error){message((error as Error).message);}
    }}>
      <div className="coords">{['x','y'].map(axis=><label key={axis}>Δ{axis.toUpperCase()} (cm)
        <input type="number" name={axis} required step="any" defaultValue="0" min={-10000} max={10000}/></label>)}</div>
      <p>Positive X moves right. Positive Y moves down. Partial rows split their supporting frame.</p>
      <button type="submit">Move selection</button>
    </form>
  </details>;
}
