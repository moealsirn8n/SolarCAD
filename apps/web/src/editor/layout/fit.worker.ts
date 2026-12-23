import type {Inputs} from '../../../../api/src/drawings/yield';
import {wiringFit} from './fit';
import type {Drawing} from '../model';
import type {Proposal} from '../../../../api/src/drawings/layout-types';

self.onmessage=async({data}:{data:{drawing:Drawing;options:Proposal[];weather?:Inputs}})=>{
  const results=await Promise.all(data.options.map(async p=>{
    try{return await wiringFit(data.drawing,p,data.weather);}
    catch{return {error:'Wiring fit unavailable. Review the strings in Electrical.'};}
  }));
  self.postMessage(results);
};
