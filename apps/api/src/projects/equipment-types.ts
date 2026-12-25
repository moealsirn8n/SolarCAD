// The first two categories participate in array sizing. Additional records
// supply references for the engineering schedule without changing its equations.
export const maxTrackers=16;
export const pvKeys=['dcInputs','dcMinV','dcOperatingMaxV','dcTotalA','startupV','inputImp','inputIsc','gridMode','pvDesign','minSeries','maxSeries','seriesKw','unequalAllowed','ruleSource','maxRatio','parallelLimit','trackerKw','totalIsc','sameFacing','acPhase','acMinV','acMaxV','optimizerModel','modulesPerOptimizer','optimizerInputV','optimizerInputW','optimizerInputIsc'] as const;
export function pvProfile(data:Extract<import('./equipment-schema').Equipment,{kind:'inverter'}>){
  // Include undefined values so a replacement clears the previous revision's optional limits.
  return Object.fromEntries(pvKeys.map(k=>[k,data[k]])) as Pick<typeof data,typeof pvKeys[number]>;
}
export const protectionKinds=['Breaker','Fuse','Isolator','SPD'] as const;
export const devices=['DC isolator','AC protection','Transformer','Battery','Optimizer',...protectionKinds] as const;
export const accessoryKinds=['Combiner','Conductor',...devices,'Mounting structure','Other'] as const;
export const equipmentKinds=['module','inverter',...accessoryKinds] as const;
export type Kind=typeof equipmentKinds[number];
export const typeLabel=(kind:Kind,hybrid?:boolean)=>kind==='module'?'PV module':kind==='inverter'?(hybrid?'Hybrid inverter':hybrid===false?'Non-hybrid inverter':'Inverter'):kind;

// Retain decimal points, + and / since they can distinguish model variants.
export function modelKey(d:{kind:Kind;manufacturer:string;model:string}){
  const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s_\u2010-\u2015-]+/gu,'');
  return JSON.stringify([d.kind,normalize(d.manufacturer),normalize(d.model)]);
}

export type MediaFile={id:string;name:string;mime:string;bytes:number};
export type Media=Partial<Record<'thumbnail'|'datasheet',MediaFile>>;
