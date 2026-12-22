import type {Line,Variant} from './extract';

// A merged range may cover several models. Require its centre to agree
// with the column headings rather than repeating the first range blindly.
function ranges(header:Line,row:Line,count:number){
  const pairs=Array.from(row.line.matchAll(/(\d+(?:\.\d+)?)\s*V?\s*(?:-|~|–|to)\s*(\d+(?:\.\d+)?)/gi));
  if(pairs.length===count)return pairs;
  if(pairs.length===1)return Array(count).fill(pairs[0]) as RegExpMatchArray[];
  const models=header.words?.slice(-count),cells=row.words?.filter(w=>/\d[-~–]\d/.test(w.text));
  if(!models||!cells||models.length!==count||cells.length!==pairs.length)return [];
  const result:RegExpMatchArray[]=[];
  const tolerance=(models[count-1].x-models[0].x)/(count-1)*.23;
  for(const [i,cell] of cells.entries()){
    const start=result.length;
    if(start>=count)return [];
    const end=models.findIndex((m,j)=>j>=start&&Math.abs((models[start].x+m.x)/2-cell.x)<tolerance);
    if(end<0)return [];
    while(result.length<=end)result.push(pairs[i]);
  }
  return result.length===count?result:[];
}

function watts(s:string){
  const row=s.replace(/\bB(\d{3,4}W)\b/gi,(token,digits:string)=>{
    const peers=s.split(/\s+/);
    return peers.includes(digits)?digits:peers.includes('8'+digits)?'8'+digits:token;
  });
  return Array.from(row.matchAll(/(?:^|\s)(?:(\d{1,2})\s*[×x*+]\s*)?(\d+(?:\.\d+)?)\s*(k?)Wp?\b/gi),
    m=>Number(m[1]??1)*Number(m[2])/(m[3]?1:1000));
}

// Scanned off-grid inverter sheets often have numeric-first codes and a
// separate set of AC output, PV input and battery charge ratings.
export function scanTable(lines:Line[]):Variant[]{
  const results:Variant[]=[];
  for(const [i,header] of lines.entries()){
    if(!header.ocr||!/^model\s+/i.test(header.line))continue;
    const codes=header.line.replace(/^model\s+/i,'').trim().split(/\s+/);
    if(!codes.length||codes.length>40||codes.some(c=>!/\d/.test(c)||!/^[\w.-]{3,100}$/.test(c)))continue;
    const rows:Line[]=[];
    for(let j=i+1;j<lines.length&&lines[j].page===header.page&&rows.length<150;j++){
      if(/^model\s+/i.test(lines[j].line))break;
      rows.push(lines[j]);
    }
    if(!rows.some(r=>/mppt/i.test(r.line))||!rows.some(r=>/battery/i.test(r.line)))continue;
    const count=codes.length;
    const rated=rows.find(r=>/^rated power\b/i.test(r.line));
    const models:Variant[]=codes.map((code,index)=>{
      // OCR confuses S and 5. Only resolve the kW part with an independent rating.
      const name=rated&&watts(rated.line)[index]===5?code.replace(/SK(?=-|$)/,'5K'):code;
      return {name,index,count,row:header,table:{}};
    });
    function put(key:string,values:(string|number)[],line:Line){
      if(values.length!==count&&values.length!==1)return;
      for(const model of models){
        const v=values[values.length===1?0:model.index];
        if(v!==''&&v!=null)model.table![key]={...line,value:String(v),uncertain:true};
      }
    }
    const peak=rows.findIndex(r=>/peak power/i.test(r.line));
    const output=rows.slice(0,Math.max(0,peak)).filter(r=>watts(r.line).length===count&&!/\b(?:pv|array|input)\b/i.test(r.line));
    const first=output.find(r=>/^rated\b/i.test(r.line));
    if(first)put('acKw',watts(first.line),first);
    const second=output[1]??rows.slice(0,Math.max(0,peak)).find(r=>/photovoltaic/i.test(r.line)&&/\d+W/i.test(r.line));
    if(count>1&&output.length&&second&&rows.some(r=>/pv input power/i.test(r.line))){
      put('acKw',watts(output[0].line),output[0]);
      models.forEach(m=>m.alternateOutput=second);
    }
    for(const [j,row] of rows.entries()){
      const s=row.line.replace(/[_|]/g,' ').trim();
      if(/^max(?:imum)?\.? pv (?:input|array) power/i.test(s)){
        const values=watts(s.replace(/\bS(?=kW\b)/i,'5'));
        if(values.length===count)put('maxKw',values,row);
      }
      if(/^max(?:imum)?\.? (?:pv input|d[ce]) voltage/i.test(s))
        put('maxV',Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*V/gi),m=>m[1]),row);
      if(/mppt (?:tracking|voltage) range/i.test(s)){
        const pairs=ranges(header,row,count);
        put('minMppt',pairs.map(p=>p[1]),row);put('maxMppt',pairs.map(p=>p[2]),row);
      }
      if(/pv charging mode/i.test(s)){
        const modes=s.match(/dual\s+\w+|mppt/gi)??[];
        if(modes.length===count)put('trackers',modes.map(m=>/^dual/i.test(m)?2:1),row);
      }
      if(/^(?:pv )?max(?:imum)?\.? (?:pv )?input current/i.test(s)){
        const values=Array.from(s.matchAll(/(?:^|\s)(\d+(?:\.\d+)?)\s*A(?:\s*\/\s*(\d+(?:\.\d+)?)\s*A)?/gi),m=>m[2]?m[1]+' / '+m[2]:m[1]);
        if(values.length===count)put('maxImp',values,row);
      }
      if(/^max(?:imum)?\.? charg(?:e|ing) current/i.test(s))
        put('chargeA',Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*A/gi),m=>m[1]),row);
      if(/maximum conversion/i.test(s)&&/efficiency/i.test(rows[j+1]?.line??''))
        put('efficiency',Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*%/g),m=>m[1]),row);
      const dims=s.match(/dimensions?\s*\(W.H.D\)\s*(\d+(?:\.\d+)?)\s*[°×*x%]\s*(\d+(?:\.\d+)?)\s*[°×*x%]\s*(\d+(?:\.\d+)?)\s*mm/i);
      if(dims){
        put('widthMm',[dims[1]],row);put('heightMm',[dims[2]],row);put('depthMm',[dims[3]],row);
      }
    }
    results.push(...models);
  }
  return results.slice(0,60);
}
