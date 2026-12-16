type Cell=string|number|null|undefined;
export function downloadCsv(file:string,rows:Cell[][]){
  function cell(value:Cell){
    let text=String(value??'');
    if(typeof value==='string'&&/^[\s\uFEFF]*[=+@-]/.test(value))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }
  const data=rows.map(row=>row.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download=file+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
