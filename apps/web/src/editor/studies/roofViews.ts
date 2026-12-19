import type {Point} from '../model';

export type RoofView={pick:(x:number,y:number)=>Point|undefined;project:(point:Point)=>Point};
export const roofViews=new WeakMap<HTMLCanvasElement,RoofView>();

export function drawingView(spatial:boolean){
  if(spatial){
    const target=document.querySelector<HTMLCanvasElement>('.sun-stage canvas');
    const view=target&&roofViews.get(target);
    if(target&&view)return {target,...view};
  }else{
    const target=document.querySelector<SVGSVGElement>('svg.plan');
    if(!target)return;
    return {target,
      pick:(x:number,y:number)=>new DOMPoint(x,y).matrixTransform(target.getScreenCTM()!.inverse()),
      project:({x,y}:Point)=>{
        const p=new DOMPoint(x,y).matrixTransform(target.getScreenCTM()!),b=target.getBoundingClientRect();
        return {x:p.x-b.left,y:p.y-b.top};
      }
    };
  }
}
