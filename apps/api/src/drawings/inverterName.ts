// Keep legacy numbering when an inverter has no custom display name.
export function inverterName(d:{inverters:readonly {id:string;name?:string}[]},ref:number|string|null|undefined){
  const i=typeof ref==='number'?ref:d.inverters.findIndex(v=>v.id===ref);
  return d.inverters[i]?.name||'INV-'+(i+1);
}
