const outlines=['#43ddbf','#ffb958','#7fbdff','#d2a0ff','#ef7da1'];
const surfaces=['#0e514e','#614525','#214b79','#463663','#653653'];
export const wireColor=(index:number)=>index<0?'#7eb6f7':outlines[index%outlines.length];
export const wireSurface=(index:number)=>index<0?'#173452':surfaces[index%surfaces.length];
