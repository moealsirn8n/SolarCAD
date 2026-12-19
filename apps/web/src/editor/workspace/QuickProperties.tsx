import {useLayoutEffect,useRef,type ReactNode} from 'react';
import {Icon} from '../../workspace/Appearance';

type Props={sheet?:boolean;ids:string[];name:string;children:ReactNode;more:(x:number,y:number)=>void};

// Use the same SVG transforms as the plan, including letterboxing and pan.
// The controls live outside the SVG, so exports and CAD hit testing stay clean.
export function QuickProperties({ids,name,children,more,sheet}:Props){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const bar=ref.current!,board=bar.parentElement!,svg=board.querySelector(sheet?':scope > svg':'svg.plan');
    if(!svg)return;
    const selected=new Set(ids);
    const targets=sheet
      ?svg.querySelectorAll<SVGGraphicsElement>('[data-part="'+CSS.escape(ids[0])+'"],[data-wire="'+CSS.escape(ids[0])+'"]')
      :ids.length===1
      ?svg.querySelectorAll<SVGGraphicsElement>('[data-object="'+CSS.escape(ids[0])+'"],[data-circuit="'+CSS.escape(ids[0])+'"]')
      :Array.from(svg.querySelectorAll<SVGGraphicsElement>('[data-object],[data-circuit]'))
        .filter(el=>selected.has(el.dataset.object??el.dataset.circuit??''));
    function place(){
      const b=board.getBoundingClientRect();
      let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
      for(const node of targets){
        const r=node.getBoundingClientRect();
        if(!r.width&&!r.height||r.bottom<b.top||r.top>b.bottom||r.right<b.left||r.left>b.right)continue;
        x=Math.min(x,r.left);y=Math.min(y,r.top);right=Math.max(right,r.right);bottom=Math.max(bottom,r.bottom);
      }
      bar.hidden=!Number.isFinite(x);
      if(bar.hidden)return;
      const w=bar.offsetWidth,h=bar.offsetHeight;
      const center=(Math.max(x,b.left)+Math.min(right,b.right))/2-b.left;
      const above=y-b.top-h-26,below=bottom-b.top+15;
      const low=below+h+8<b.height&&(above<55||y+bottom<=b.top+b.bottom);
      bar.style.left=Math.max(6,Math.min(b.width-w-6,center-w/2))+'px';
      bar.style.top=Math.max(6,Math.min(b.height-h-6,low?below:Math.max(above,54)))+'px';
    }
    place();
    const resize=new ResizeObserver(place);
    resize.observe(board);resize.observe(bar);resize.observe(svg);
    const view=new MutationObserver(place);
    view.observe(svg,{attributeFilter:['viewBox']});
    return ()=>{resize.disconnect();view.disconnect();};
  });
  return <div ref={ref} className="cad-quick" role="group" aria-label="Selection properties">
    <strong title={name}>{name}</strong>{children}
    <button aria-label="Selection menu" title="Selection menu" aria-haspopup="menu" onClick={e=>{
      const b=e.currentTarget.getBoundingClientRect();more(b.left,b.bottom+6);
    }}>{sheet?'•••':<Icon name="dots"/>}</button>
  </div>;
}
