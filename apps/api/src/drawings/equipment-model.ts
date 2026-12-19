// Binary STL has fixed length records. Accept self-contained geometry only.
export type EquipmentModel={key:string;file:string;unit:'mm'|'m';turn:number;data:string};
export function readMesh(model:EquipmentModel){
  const bytes=Uint8Array.from(atob(model.data),s=>s.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  const count=bytes.length>=84?view.getUint32(80,true):0;
  if(!count||count>10000||bytes.length!==84+50*count)throw Error('Use binary STL with 1–10,000 triangles.');
  const xyz=new Float32Array(count*9),lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
  for(let i=0;i<count;i++)for(let j=0;j<9;j++){
    const k=j%3,n=view.getFloat32(96+i*50+j*4,true)/(model.unit==='mm'?1000:1);
    if(!Number.isFinite(n)||Math.abs(n)>1e5)throw Error('Invalid model coordinates.');
    lo[k]=Math.min(lo[k],n);hi[k]=Math.max(hi[k],n);xyz[i*9+j]=n;
  }
  const sizes=hi.map((n,k)=>n-lo[k]);
  if(sizes.some(n=>n<.002||n>12))throw Error('Check the model units. Each dimension must be between 2 mm and 12 m.');
  return {xyz,sizes};
}
export function validMesh(m:EquipmentModel){
  try{readMesh(m);return true;}catch{return false;}
}
