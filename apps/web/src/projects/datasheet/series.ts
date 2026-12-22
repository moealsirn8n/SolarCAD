import type {Kind} from '../../../../api/src/projects/equipment-types';
import type {Hints,Line,Variant} from './extract';

export const clean=(s:string)=>s.normalize('NFKC').replace(/[−–—‐‑]/g,'-').replace(/(\d),(?=\d)/g,'$1.').replace(/\s+/g,' ').trim();
const alternate=/\b(?:BNPI|NMOT|NOCT|bifacial gain|rear.side (?:power )?gain|equivalent power)\b/i;
const conditions=/\bSTC\b.*\b(?:NOCT|NMOT)\b|\b(?:NOCT|NMOT)\b.*\bSTC\b/i;
const power=/\bpmax\b|(?:nominal|rated|peak|max(?:imum)?\.?) (?:output )?power(?! (?:voltage|current))\b/i;
const digits=(text:string)=>text.match(/\d+(?:\.\d+)?/g)??[];

function moduleFamily(rows:string[]){
  for(const [i,s] of rows.entries()){
    const match=s.match(/\b(JKM)(\d{3})\s*[-~]\s*(\d{3})([A-Z]*-\w+(?:-BDV)?)/i)
      ??s.match(/\b(RSM[\w-]+-)(\d{3})\s*[-~]\s*(\d{3})([A-Z]+)/i)
      ??s.match(/\b(LR\d-\w+)[ -]+(\d{3})\s*[-~]\s*(\d{3})([A-Z]+)/i);
    if(match){
      const [,prefix,min,max,suffix]=match;
      return {i,min:+min,max:+max,model:(w:number)=>prefix+(/^LR/i.test(prefix)?'-':'')+w+suffix};
    }
  }
}

// The nameplate table is authoritative. Never generate intermediate wattages
// from a cover range, or combine front-side ratings with gain/NOCT rows.
function panelColumns(lines:Line[],rows:string[]):Variant[]{
  const family=moduleFamily(rows);
  let secondary=false,dual=0;
  for(const [i,s] of rows.entries()){
    if(conditions.test(s)){dual=/STC.*(?:NOCT|NMOT)/i.test(s)?1:2;secondary=false;continue;}
    if(alternate.test(s))secondary=true;
    if(/\bSTC\b/i.test(s)&&/specifications|electrical|test condition/i.test(s)){secondary=false;dual=0;}
    const m=power.exec(s);
    if(secondary||!m||/temperature|tolerance|coefficient|voltage|current|efficiency/i.test(s))continue;
    const raw=digits(s.slice(m.index+m[0].length));
    const watts=raw.filter((_,j)=>!dual||j%2===dual-1).map(Number);
    if(watts.length<2||watts.length>40||watts.some(w=>w<1||w>2000)||new Set(watts).size!==watts.length)continue;
    const ranged=family&&Math.min(...watts)===family.min&&Math.max(...watts)===family.max?family:undefined;
    if(!ranged&&!dual&&!rows.slice(Math.max(0,i-6),i).some(t=>/\bSTC\b/i.test(t)))continue;
    let names:string[]=[],row=lines[i];
    for(let j=i-1;j>=Math.max(0,i-9);j--){
      const heading=rows[j].replace(/\s*-\s*/g,'-').replace(/^(?:module type|model(?: type)?)\s*[:|]?\s*/i,'');
      const codes=heading.split(/[\s|;]+/).filter(v=>/^[a-z]{2}[\w.-]*\d/i.test(v));
      if(codes.length===watts.length){
        names=codes;row=lines[j];break;
      }
    }
    if(ranged&&(!names.length||row.ocr)){
      names=watts.map(ranged.model);
      if(!row.ocr)row=lines[ranged.i];
    }
    if(names.length!==watts.length||new Set(names).size!==names.length)continue;
    const result=names.map((name,index)=>({name,index,count:names.length,row,
      table:{watts:{...lines[i],value:String(watts[index])}} as Hints}));
    const labels:[string,RegExp][]=[
      ['voc',/\bvoc\b|open.circuit voltage/i],['isc',/\bisc\b|short.circuit current/i],
      ['vmp',/\bvmpp?\b|voltage (?:at|@) max(?:imum)? power|max(?:imum)? power voltage/i],
      ['imp',/\bimpp?\b|current (?:at|@) max(?:imum)? power|max(?:imum)? power current/i],
      ['efficiency',/module efficiency|\befficiency\b/i]
    ];
    for(let j=i+1;j<Math.min(i+24,rows.length)&&lines[j].page===lines[i].page;j++){
      const text=rows[j];
      if(alternate.test(text)||/temperature coefficient|power toler|irradiance/i.test(text))break;
      for(const [key,re] of labels){
        const match=re.exec(text);
        if(!match||result[0].table[key])continue;
        const vs=digits(text.slice(match.index+match[0].length));
        const paired=dual&&vs.length===2*names.length;
        if(!paired&&vs.length!==names.length)continue;
        const decimals=key==='efficiency'?1:2;
        const peers=vs.filter(v=>v.split('.')[1]?.length===decimals).map(Number);
        result.forEach(({index,table})=>{
          const v=vs[paired?index*2+dual-1:index];
          let value=+v;
          // Scans can lose a decimal point. Require nearby values at the
          // same precision, and always flag OCR for explicit confirmation.
          if(lines[j].ocr&&value>100&&/^\d+$/.test(v)&&peers.length>=2){
            const candidate=value/10**decimals;
            if(peers.some(n=>Math.abs(candidate-n)<1))value=candidate;
          }
          table[key]={...lines[j],value:String(value)};
        });
        break;
      }
    }
    return result;
  }
  return [];
}

function inverterColumns(lines:Line[],rows:string[]):Variant[]{
  let best:Variant[]=[];
  for(const [i,s] of rows.entries()){
    const parts=s.match(/(?:ASW\s*)?\d+(?:\.\d+)?K-[\w-]+(?:\s+Pro)?\b/gi);
    const asw=parts&&parts.length>1&&(/ASW/i.test(s)||rows.slice(Math.max(0,i-3),i).some(t=>/\bASW\s+ASW\b/i.test(t)));
    const names=asw?parts.map(v=>'ASW'+v.replace(/^ASW\s*/i,'')):s.match(/\bSE\d+(?:\.\d+)?K\b/gi);
    if(!names||names.length<2||names.length>40||new Set(names).size!==names.length||names.length<best.length)continue;
    best=names.map((name,index)=>({name,index,count:names.length,row:lines[i]}));
  }
  return best;
}

export function series(lines:Line[],kind?:Kind){
  const rows=lines.map(l=>clean(l.line));
  if(!kind||kind==='module'){
    const panels=panelColumns(lines,rows);
    if(panels.length)return panels;
  }
  return !kind||kind==='inverter'?inverterColumns(lines,rows):[];
}
