import {estimate,type Inputs,type PanelEnergy} from '../../../../api/src/drawings/yield';
import type {Drawing} from '../model';

self.onmessage=async({data}:{data:{drawing:Drawing;input:Inputs}})=>{
  try{
    const panels:PanelEnergy[]=[];
    let month=0;
    await estimate(data.drawing,data.input,async()=>self.postMessage({month:++month}),panels);
    self.postMessage({panels});
  }catch(e){self.postMessage({error:(e as Error).message});}
};
