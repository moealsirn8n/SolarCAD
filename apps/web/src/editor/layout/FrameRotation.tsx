import type {Drawing,Structure} from '../model';
import {checkEdit} from '../cad/cad';
import {useState} from 'react';
import {moduleAngles} from '../../../../api/src/drawings/inclination';

import {normalize as norm,rotateFrame,wallAxes} from './rotationDrag';
export const compass=(a:number)=>+norm(a).toFixed(2)+'° '+['N','NE','E','SE','S','SW','W','NW'][Math.round(norm(a)/45)%8];

export function FrameRotation({d,frame:s,disabled,change}:{d:Drawing;frame:Structure;disabled:boolean;change:(d:Drawing)=>boolean}){
  const [error,fail]=useState('');
  const current=s.rotationDeg??0;
  const angles=d.panels.filter(p=>p.structureId===s.id).map(p=>moduleAngles(p,s));
  const faces=[...new Set(angles.filter(a=>a.tilt>0).map(a=>compass(a.azimuth)))];
  const walls=wallAxes(d,s);
  function rotate(angle:number){
    if(disabled||s.positionLocked||!Number.isFinite(angle))return;
    const next=rotateFrame(d,s,angle);
    try{
      checkEdit(d,next);
      fail('');
      change(next);
    }catch(e){fail((e as Error).message);}
  }
  return <div className="frame-turn">
    <form key={s.id+'/'+current} onSubmit={e=>{e.preventDefault();rotate(Number(new FormData(e.currentTarget).get('rotation')));}}>
      <label>Structure rotation (°)<input name="rotation" type="number" required step="any" disabled={disabled||s.positionLocked} defaultValue={current}/></label>
      <button disabled={disabled||s.positionLocked}>Rotate frame</button>
    </form>
    <small>{s.positionLocked?'Unlock position to rotate.':'Drag the circular arrow to rotate. Snaps parallel within 4°. Hold Alt to rotate freely.'}</small>
    {!!walls.length&&<label>Align long side to<select disabled={disabled||s.positionLocked} value="" onChange={e=>rotate(+e.target.value.split('/')[0])}>
      <option value="" disabled>Choose roof, wall or obstacle edge…</option>
      {walls.map(edge=>{
        const nearest=edge.nearest(current);
        return <option key={edge.id+'/'+edge.i} value={nearest+'/'+edge.id+'/'+edge.i}>{edge.name} · {edge.i+1} · {(edge.length/100).toFixed(2)} m · {+norm(nearest).toFixed(2)}°</option>;
      })}
    </select></label>}
    <strong>Panel facing · {faces.join(' / ')||'Flat'}{faces.length?' true':''}</strong>
    {error&&<small role="alert">{error}</small>}
  </div>;
}
