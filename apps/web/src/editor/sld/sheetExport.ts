export async function exportSheet(svg:SVGSVGElement,name:string,png:boolean){
  const clone=svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-ui]').forEach(el=>el.remove());
  const {width,height}=svg.viewBox.baseVal;
  clone.setAttribute('width',String(width));
  clone.setAttribute('height',String(height));
  const xml=new XMLSerializer().serializeToString(clone);
  const vector=new Blob([xml],{type:'image/svg+xml;charset=utf-8'});
  let file=vector;
  if(png){
    const image=new Image();
    image.src=URL.createObjectURL(vector);
    try{
      await image.decode();
      const scale=Math.min(2,8192/Math.max(width,height),Math.sqrt(16000000/(width*height)));
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(width*scale);
      canvas.height=Math.ceil(height*scale);
      canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
      file=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject()));
    }finally{URL.revokeObjectURL(image.src);}
  }
  const a=document.createElement('a');
  a.href=URL.createObjectURL(file);
  a.download=(name||'SolarCAD')+(png?'.png':'.svg');
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
