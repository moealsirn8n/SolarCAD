type Dimensions={widthMm?:number;heightMm?:number;depthMm?:number};
export function casePin({widthMm,heightMm,depthMm}:Dimensions){
  return widthMm||heightMm||depthMm?{widthMm,heightMm,depthMm}:undefined;
}
// Preserve the original envelope for drawings with no pinned dimensions.
export function inverterCase(equipment?:{cabinet?:Dimensions}){
  const size=equipment?.cabinet;
  return {width:(size?.widthMm??860)/10,height:(size?.heightMm??820)/10,depth:(size?.depthMm??380)/10};
}
