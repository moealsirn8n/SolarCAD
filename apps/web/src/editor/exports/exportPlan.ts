export async function exportPlan(name:string,format:'png'|'svg'='png'){
  const node=document.querySelector<SVGSVGElement>('svg.plan')!;
  const copy=node.cloneNode(true) as SVGSVGElement;
  const view=node.viewBox.baseVal;
  copy.setAttribute('width','2400');
  copy.setAttribute('height',String(Math.round(2400*view.height/view.width)));
  copy.querySelectorAll('[data-roof-handles]').forEach(el=>el.remove());
  if(format==='svg'){
    copy.querySelectorAll('[data-grip], [data-trace], [data-cable-hit], .port-target').forEach(el=>el.remove());
    copy.style.background='#0d1620';
    copy.style.fontFamily='Segoe UI, Arial, sans-serif';
  }
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));
  try{
    if(format==='svg'){
      const a=document.createElement('a');a.download=name+'.svg';a.href=url;a.click();
      return;
    }
    const img=new Image();
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='white';ctx.fillRect(0,0,img.width,img.height);ctx.drawImage(img,0,0);
    const a=document.createElement('a');a.download=name+'.png';a.href=canvas.toDataURL();a.click();
  }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
