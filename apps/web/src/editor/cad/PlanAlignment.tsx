import {useMemo} from 'react';
import type {Drawing} from '../model';
import {planAlignment,transformPlan} from './planTransform';

export function PlanAlignment({d,change,disabled}:{d:Drawing;change:(next:Drawing)=>boolean;disabled?:boolean}){
  const plan=d.roofPlan;
  const correction=useMemo(()=>planAlignment(d.roof,plan),[d.roof,plan]);
  if(!plan||!correction)return null;
  return <button type="button" disabled={disabled} title="Move the source plan onto the matching main roof outline. Keep the design in place."
    onClick={()=>{
      if(!window.confirm('Align the imported plan and all CAD layers to the matching main roof corners? The roof, panels and equipment will stay in place.'))return;
      const aligned=transformPlan(plan,correction.move,correction.degrees);
      const beyond=(p:{x:number;y:number})=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000;
      if((aligned.imageOffset&&beyond(aligned.imageOffset))||aligned.layers?.some(l=>l.paths.some(p=>p.points.some(beyond)))){
        window.alert('This would move part of the plan beyond the 100 m drawing limit.');return;
      }
      change({...d,roofPlan:aligned});
    }}>Realign plan to roof</button>;
}
