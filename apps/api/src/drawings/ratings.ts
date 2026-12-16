// Electrical input model shared by drawing validation and the editor.
export type Ratings={
  watts:number;voc:number;vmp:number;imp:number;isc:number;
  vocCoeff?:number;vmpCoeff?:number;systemV?:number;
  acKw:number;maxV:number;minMppt?:number;maxMppt?:number;
  maxImp?:number;maxIsc?:number;maxKw?:number;
};
export type Climate={coldC:number;hotC:number};
export const reference:Ratings={watts:500,voc:49,vmp:41,imp:13,isc:14,acKw:10,maxV:1000};
export function ratingError(r:Ratings) {
  if(r.vmp>=r.voc)return 'Module Vmp must be lower than Voc.';
  if(r.imp>=r.isc)return 'Module Imp must be lower than Isc.';
  if(r.minMppt!==undefined&&r.maxMppt!==undefined&&r.minMppt>=r.maxMppt)return 'Minimum MPPT voltage must be lower than maximum MPPT voltage.';
  if((r.maxMppt??0)>r.maxV||(r.minMppt??0)>=r.maxV)return 'Check the MPPT range against maximum DC voltage.';
  return '';
}
