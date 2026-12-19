import {cableSpec} from '../electrical/cableSpecs';
import {earthSlots} from '../../../../api/src/drawings/passages';
import {feedId} from '../../../../api/src/drawings/topology';
import type {CableFit} from '../../../../api/src/drawings/passages';
import type {Drawing} from '../model';

// Nominal examples for Nexans H1Z2Z2-K. Earth OD is an independent estimate.
export const defaults:CableFit={area:6,earthArea:6,od4:5.62,od6:6.13,earthOD:6.13,wall:2,gap:3,fill:40};

export function sizeOpening(d:Drawing,owners:string[],sleeve:number,hole:number){
  const fit=d.cableFit??defaults;
  const sizes:number[]=[];
  let earth=0,unknown=false;
  function add(owner:string){
    const spec=cableSpec(d,owner);
    if(owner.startsWith('feed/earth/')){
      earth++;
      const area=spec?.area??fit.earthArea;
      if(!spec?.od&&area!==4&&area!==6)unknown=true;
      sizes.push(spec?.od??(area===fit.earthArea?fit.earthOD:area===4?fit.od4:fit.od6));return;
    }
    const string=d.strings.find(s=>owner.startsWith(s.id+'/'));
    const feed=string?feedId(string):owner.slice(5).replace(/\/(positive|negative)$/, '');
    const engineering=d.engineering;
    const override=engineering?.routes.find(r=>r.feed===feed)?.override;
    const area=spec?.area??engineering?.conductors.find(c=>c.id===override)?.area??fit.area;
    if(!spec?.od&&area!==4&&area!==6||feed.startsWith('ac/'))unknown=true;
    sizes.push(spec?.od??(area===4?fit.od4:fit.od6));
  }
  for(const owner of owners){
    const tray=d.cableTrays?.find(t=>'tray/'+t.id===owner);
    if(tray){
      tray.members.forEach(m=>add(m.stringId+'/'+(m.from?m.from+'/'+m.to:m.pole)));
      earthSlots(d,tray.id).forEach(r=>add('feed/'+r.feed));
    }
    else if(owner.startsWith('feed/')&&!owner.startsWith('feed/earth/')&&!owner.startsWith('feed/ac/')){
      add(owner+'/positive');add(owner+'/negative');
    }else add(owner);
  }
  const n=sizes.length,max=Math.max(0,...sizes),sum=sizes.reduce((a,v)=>a+v*v,0);
  // A ring or a centred rectangular grid of circles gives a conservative packing bound.
  const cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols);
  const grid=max*(1+Math.hypot(cols-1,rows-1));
  const ring=n===1?max:n===2?sizes[0]+sizes[1]:max*(1+1/Math.sin(Math.PI/n));
  const bore=Math.max(Math.sqrt(sum*100/fit.fill),Math.min(grid,ring));
  const outer=Math.ceil(bore+2*fit.wall),opening=Math.ceil(outer+2*fit.gap);
  const inner=sleeve-2*fit.wall;
  const warning=unknown?'Check outside diameters manually for AC or unsupported conductor sizes.':
    inner<bore-1e-8?'Sleeve too small for this bundle at the selected fill and packing allowance.':
    hole<sleeve+2*fit.gap-1e-8?'Hole too small for the sleeve and radial clearance.':'';
  return {n,earth,inner,outer,opening,unknown,warning,percent:inner>0?sum*100/(inner*inner):Infinity};
}
