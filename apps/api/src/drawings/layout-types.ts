export const orientations=['Portrait','Landscape','Optimize','Mixed'] as const;
export const mounts=['Roof','Pitched roof','Ground mount','Carport','East-west'] as const;
export type Options={
  clearanceCm?:number;
  orientation:typeof orientations[number];mount:typeof mounts[number];surface:string;
  objective:'Panels'|'DC capacity';gapX:number;gapY:number;edge:number;
  tilt:number;azimuth:number;alternate:boolean;secondary?:{id:string;version:number};
};
export type Variant={technology?:string;id:string;version:number;label:string;watts:number;voc:number;vmp:number;imp:number;isc:number;systemV:number;vocCoeff:number;vmpCoeff?:number};
export type Slot={x:number;y:number;w:number;h:number;landscape:boolean;secondary:boolean;row:number;area:string};
export type Proposal={options:Options;slots:Slot[];kw:number;usable:number;approximate:boolean;tries:number;checks:number;limited:boolean;limit:number;excluded:string[];variant?:Variant};
export type Accepted={id:string;version:number;option:number;options:Options;added:string[];structures:string[];usable:number;kw:number;excluded:string[];approximate:boolean;limit:number;checks:number;tries:number;limited:boolean};
