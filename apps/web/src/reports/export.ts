import {strToU8,zipSync} from 'fflate';

export type Table={widths?:number[];title:string;heads:string[];rows:(number|string|null|undefined)[][]};
export type Preview={title:string;subtitle:string;sections:Table[];note:string};

function save(name:string,blob:Blob){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}

export function saveHtml(node:HTMLElement){
  // Only React-rendered report text and tables are serialized.
  const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SolarCAD report</title>'+
    '<style>body{margin:3%;color:#153536;font:14px system-ui}table{border-collapse:collapse;width:100%;font-size:12px}td,th{text-align:left;border:1px solid #cbdada;padding:7px;overflow-wrap:anywhere}th{background:#edf6f3}h3{margin-top:24px;break-after:avoid}tr{break-inside:avoid}p{white-space:pre-line}img{max-height:56px;max-width:180px}.proposal-plan svg{width:100%;height:340px;background:#15202c}.proposal-plan>div{display:flex;flex-wrap:wrap;justify-content:space-around;margin:12px;color:#076957;font-size:18px}.proposal-plan{break-inside:avoid}@page{size:A4 landscape}</style><body>'+node.outerHTML+'</body></html>';
  save('SolarCAD-report.html',new Blob([html],{type:'text/html;charset=utf-8'}));
}

// Inline strings keep user values literal, including leading spreadsheet operators.
const xml=(s:string)=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function workbook(report:Preview){
  const ns='http://schemas.openxmlformats.org/';
  const relationships=ns+'officeDocument/2006/relationships';
  const office='application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files:Record<string,Uint8Array>={};
  const write=(file:string,body:string)=>{files[file]=strToU8('<?xml version="1.0" encoding="UTF-8"?>'+body);};
  const rel=(id:number,type:string,path:string)=>'<Relationship Id="rId'+id+'" Type="'+relationships+'/'+type+'" Target="'+path+'"/>';
  const rels=(rows:string)=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+rows+'</Relationships>';
  const mime=(p:string,type:string)=>'<Override PartName="/xl/'+p+'" ContentType="'+office+type+'+xml"/>';
  const sections=report.sections;
  let parts=mime('workbook.xml','sheet.main'),links='',sheets='';
  const main=ns+'spreadsheetml/2006/main';
  if(sections.some(t=>t.widths)){
    links+=rel(sections.length+1,'styles','styles.xml');parts+=mime('styles.xml','styles');
    write('xl/styles.xml','<styleSheet xmlns="'+main+'">'+
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts>'+
      '<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'+
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      ['142F48','007864'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/></patternFill></fill>').join('')+'</fills>'+
      '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="5"><xf/>'+[2,3].map(n=>'<xf fontId="1" fillId="'+n+'" applyFont="1" applyFill="1"/>').join('')+
      '<xf applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" applyNumberFormat="1"/></cellXfs>'+
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  }
  sections.forEach((t,i)=>{
    const id=i+1,path='worksheets/sheet'+id+'.xml';
    links+=rel(id,'worksheet',path);parts+=mime(path,'worksheet');
    sheets+='<sheet name="'+xml(t.title.slice(0,31))+'" sheetId="'+id+'" r:id="rId'+id+'"/>';
    const cols=t.heads.map((h,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+(t.widths?.[j]??(j===0?34:Math.max(19,h.length+4)))+'" customWidth="1"/>').join('');
    const rows=[[report.title],[report.subtitle],t.heads,...t.rows,[],[report.note]].map((row,j)=>
      '<row r="'+(j+1)+'"'+(t.widths&&j<3?' ht="22" customHeight="1"':'')+'>'+row.map((value,k)=>{
        const style=j<2?1:j===2?2:typeof value==='number'?(t.heads[k].endsWith('(m)')?4:0):3;
        const a=String.fromCharCode(65+k)+(j+1)+(t.widths?'" s="'+style:'');
        return typeof value==='number'&&Number.isFinite(value)?'<c r="'+a+'"><v>'+value+'</v></c>':
          '<c r="'+a+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value==null?'':String(value))+'</t></is></c>';
      }).join('')+'</row>').join('');
    const end=String.fromCharCode(64+t.heads.length);
    const view=t.widths?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>':'';
    const after=t.widths?'<autoFilter ref="A3:'+end+(3+t.rows.length)+'"/><mergeCells count="3">'+
      [1,2,5+t.rows.length].map(r=>'<mergeCell ref="A'+r+':'+end+r+'"/>').join('')+'</mergeCells><pageSetup orientation="landscape"/>':'';
    write('xl/'+path,'<worksheet xmlns="'+main+'">'+view+'<cols>'+cols+'</cols><sheetData>'+rows+'</sheetData>'+after+'</worksheet>');
  });
  write('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+parts+'</Types>');
  write('_rels/.rels',rels(rel(1,'officeDocument','xl/workbook.xml')));
  write('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+relationships+'"><sheets>'+sheets+'</sheets></workbook>');
  write('xl/_rels/workbook.xml.rels',rels(links));
  return zipSync(files);
}
export function saveExcel(report:Preview){
  save('SolarCAD-report.xlsx',new Blob([new Uint8Array(workbook(report))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
}
