import type {Content,TableCell} from 'pdfmake/interfaces';
import type {Table} from '../../reports/export';
import type {cableReport} from './cableSchedule';

type Report=ReturnType<typeof cableReport>;
export function sheets(report:Report):Table[]{
  const totals=(r:Report['total'])=>[r.count,r.actual,r.slack,r.required];
  let earthIndex=0;
  return [
    {title:'Size and colour',widths:[18,24,14,19,18,20],
      heads:['Size (mm²)','Colour','Cables','Actual (m)','Slack (m)','Required (m)'],
      rows:[...report.groups.map(g=>[g.area,g.color,...totals(g)]),['All sizes','',...totals(report.total)]]},
    {title:'Cable schedule',widths:[30,30,38,15,20,16,14,15,17],
      heads:['Cable','From','To','Size (mm²)','Colour','Actual (m)','Slack (%)','Slack (m)','Required (m)'],
      rows:report.list.map(r=>[r.kind==='earth'?'Earth '+(++earthIndex):r.name,
        r.from,r.to,r.area,r.color,r.actual,r.percent,r.slack,r.required])}
  ];
}

async function pdf(title:string,subtitle:string,sections:Table[],note:string){
  const [{default:make},{default:fonts}]=await Promise.all([import('pdfmake/build/pdfmake'),import('pdfmake/build/vfs_fonts')]);
  make.addVirtualFileSystem(fonts);
  const navy='#15334a',green='#006f64';
  function table(t:Table,summary:boolean):Content{
    const body:TableCell[][]=[t.heads,...t.rows].map((row,i)=>row.map((v,j)=>{
      const total=summary&&i===t.rows.length;
      const text=typeof v==='number'&&t.heads[j].endsWith('(m)')?v.toFixed(3):String(v??'');
      return {text,alignment:typeof v==='number'?'right':'left',bold:!i||total||j===row.length-1,
        color:!i?'#ffffff':total||j===row.length-1?green:navy,
        fillColor:!i?navy:total?'#c6eee6':i%2?'#edf4f7':'#ffffff',
        margin:[2,3,2,3]};
    }));
    return {table:{headerRows:1,dontBreakRows:true,widths:summary?['*','*',70,95,95,105]:[123,113,139,48,69,52,46,51,60],body},layout:'noBorders'};
  }
  return make.createPdf({
    info:{title,author:'SolarCAD'},pageSize:'A4',pageOrientation:'landscape',pageMargins:[30,54,30,36],
    defaultStyle:{fontSize:8.5,color:navy},
    header:{columns:[{text:'SolarCAD   /   CABLE SCHEDULE',bold:true,color:green},{text:subtitle,alignment:'right'}],margin:[30,21,30,0]},
    footer:(page,pages)=>({text:'SolarCAD     •     '+page+' / '+pages,alignment:'right',margin:[30,10,30,0],color:'#456274'}),
    content:[
      {text:title,fontSize:17,bold:true,margin:[0,0,0,10]},
      {text:'Totals by size and colour',fontSize:11,bold:true,color:green,margin:[0,0,0,6]},
      table(sections[0],true),
      {text:note,color:'#456274',margin:[0,7,0,12]},
      {text:'Individual cables',fontSize:11,bold:true,color:green,margin:[0,0,0,6]},
      table(sections[1],false)
    ]
  }).getBlob();
}

export async function downloadCables(name:string,report:Report,extra:{dc:number;earth:number},format:'xlsx'|'pdf'){
  const sections=sheets(report);
  const title=name+' · Cable schedule',subtitle='DC slack '+extra.dc+'%    /    Earth slack '+extra.earth+'%    /    '+new Date().toISOString().slice(0,10);
  const note='Actual = 3D route. Required includes slack. DC includes panel links. Confirm jacket colours and default sizes before ordering.';
  const blob=format==='pdf'?await pdf(title,subtitle,sections,note):new Blob([new Uint8Array(
    (await import('../../reports/export')).workbook({title,subtitle,sections,note})
  )],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a=document.createElement('a');
  a.download=(name.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,80)||'SolarCAD')+' - Cable schedule.'+format;
  a.href=URL.createObjectURL(blob);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
