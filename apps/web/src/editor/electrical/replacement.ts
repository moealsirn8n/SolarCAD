import {pvProfile} from '../../../../api/src/projects/equipment-types';
import {casePin} from '../../../../api/src/drawings/inverterCase';
import type {Model} from '../../../../api/src/catalog';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {moduleFit,type FitOptions,type ModuleFit} from '../layout/moduleFit';
import {type Drawing} from '../model';
import {reference} from '../../../../api/src/drawings/ratings';

export function primaryKeys(d:Drawing){
  const pins=d.equipment;
  return {module:pins?.module?keyOf(pins.module):'',inverter:pins?.inverter?keyOf(pins.inverter):''};
}

type ReplacementOptions=FitOptions&{fit?:ModuleFit};
function replaceModule(d:Drawing,mod:Model,options:ReplacementOptions):Drawing{
  if(mod.data.kind!=='module')throw Error('Choose a PV module.');
  const {widthMm,heightMm,watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}=mod.data;
  const {proposed,problem}=options.fit??moduleFit(d,{widthMm,heightMm},options);
  if(!proposed)throw Error(problem);
  return {...proposed,
    equipment:{trackers:2,...d.equipment,module:pinOf(mod),technology:mod.data.technology},
    ratings:{...(d.ratings??reference),watts,voc,vmp,imp,isc,vocCoeff,vmpCoeff,systemV}};
}

// A missing choice keeps that side's exact profile, including legacy ports and manual ratings.
export function replacePrimary(d:Drawing,mod:Model|undefined,inv:Model|undefined,options:ReplacementOptions={}):Drawing{
  if(!mod&&!inv)throw Error('Choose a PV module or an inverter.');
  const current=primaryKeys(d);
  const next=mod&&keyOf(mod)!==current.module?replaceModule(d,mod,options):d;
  if(!inv||keyOf(inv)===current.inverter)return next;
  if(inv.data.kind!=='inverter')throw Error('Choose an inverter.');
  const {acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw,trackers}=inv.data;
  if(d.strings.some(s=>s.inverter&&s.mppt>trackers)||d.engineering?.trackers.some(t=>t.mppt>trackers))
    throw Error('Reassign affected strings and remove tracker profiles above MPPT '+trackers+' first.');
  if(!inv.data.mpptInputs&&d.strings.some(s=>s.inverter&&(s.port??1)>1))
    throw Error('Input unavailable. Confirm the new inverter’s physical input counts before replacing equipment.');
  return {...next,
    equipment:{...next.equipment,...pvProfile(inv.data),inverter:pinOf(inv),cabinet:casePin(inv.data),trackers,mpptImp:inv.data.mpptImp,mpptIsc:inv.data.mpptIsc,mpptInputs:inv.data.mpptInputs},
    strings:d.strings.map(s=>s.mppt>trackers?{...s,mppt:1}:s),
    ratings:{...(next.ratings??reference),acKw,maxV,minMppt,maxMppt,maxImp,maxIsc,maxKw}};
}
