import type {Point} from '../model';
import type {PlanTrace,Scan} from './planDetection';

// Work on a bounded copy. The original page and calibration remain at source resolution.
export function scanPlan(page:HTMLCanvasElement,scale:number,refs:Point[],seed:Point|undefined,signal:AbortSignal,roofMarks:Point[]=[],notes:Scan['notes']=[]){
  const ratio=Math.min(1,2800/Math.max(page.width,page.height));
  const canvas=document.createElement('canvas');
  const width=canvas.width=Math.ceil(page.width*ratio),height=canvas.height=Math.ceil(page.height*ratio);
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(page,0,0,page.width*ratio,page.height*ratio);
  const rgba=ctx.getImageData(0,0,width,height).data;
  const gray=new Uint8Array(width*height);
  for(let i=0;i<gray.length;i++)gray[i]=(rgba[4*i]*3+rgba[4*i+1]*6+rgba[4*i+2])/10;
  const input:Scan={width,height,gray,ratio,scale,refs,seed,roofMarks,notes};
  return new Promise<PlanTrace|undefined>((resolve,reject)=>{
    const worker=new Worker(new URL('./planDetection.worker.ts',import.meta.url),{type:'module'});
    const cancel=()=>{worker.terminate();resolve(undefined);};
    signal.addEventListener('abort',cancel,{once:true});
    function done(){signal.removeEventListener('abort',cancel);worker.terminate();}
    worker.onerror=()=>{done();reject(Error('Detection failed. You can still trace the roof manually.'));};
    worker.onmessage=({data})=>{done();resolve(data);};
    worker.postMessage(input,[gray.buffer]);
  });
}
