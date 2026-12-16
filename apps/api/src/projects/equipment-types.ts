// The first two categories participate in array sizing. Additional records
// supply references for the engineering schedule without changing its equations.
export const maxTrackers=16;
export const devices=['DC isolator','AC protection','Transformer','Battery','Optimizer'] as const;
export const accessoryKinds=['Combiner','Conductor',...devices,'Mounting structure','Other'] as const;
export const equipmentKinds=['module','inverter',...accessoryKinds] as const;
export type Kind=typeof equipmentKinds[number];
export const typeLabel=(kind:Kind)=>kind==='module'?'PV module':kind==='inverter'?'Inverter':kind;

export type MediaFile={id:string;name:string;mime:string;bytes:number};
export type Media=Partial<Record<'thumbnail'|'datasheet',MediaFile>>;
