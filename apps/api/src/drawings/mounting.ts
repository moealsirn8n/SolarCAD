// Vertical distance in cm from the supporting surface to the lowest panel top
// corner relative to that surface. Retain the original defaults on legacy drawings.
export const minMountHeight=5;
export const maxMountHeight=10000;
export function mountHeight(kind?:string,clearanceCm?:number){
  return clearanceCm??(kind==='Carport'?240:kind==='Ground mount'?70:15);
}
