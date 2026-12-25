import type {Kind} from '../../../../api/src/projects/equipment-types';
import {clean,series} from './series';
import {scanTable} from './scanTable';
import {specifications} from '../specifications';

export type Line={page:number;line:string;y:number;ocr?:boolean;words?:{text:string;x:number}[]};
export type Hint=Line&{value:string;uncertain?:boolean};
export type Hints=Record<string,Hint>;
export type Variant={name:string;index:number;count:number;row:Line;table?:Hints;alternateOutput?:Line};
const identity=/^(?:product\s+)?(?:model\s*(?:no\.?|numbers?|names?|types?|codes?)|models?|module types?|inverter types?|part numbers?|types? designation|product codes?)\s*[:#|]?\s+/i;
function candidates(line:string){
  const s=line.replace(identity,'').trim();
  if(!identity.test(line)&&/^(?:Voc|Vmp|Isc|Imp|MPPT|PV|DC|AC|Pmax)\b/i.test(line))return [];
  const codes=s.split(/\s*[|;]\s*|\s{1,}/).filter(v=>/[0-9]/.test(v)&&v.length<=100&&!/^[()[\]]/.test(v));
  if(!identity.test(line)&&!(codes.length>=2&&codes.every(c=>/^[a-z]{2,}[-\w.]*\d/i.test(c))&&codes.join(' ')===s))return [];
  if(codes.length<=1&&s.length&&s.length<=100&&!/^(?:no\.?|number|type|name)$/i.test(s))return [s];
  return codes;
}
export function variants(lines:Line[],kind?:Kind){
  const columns=series(lines,kind);
  if(columns.length)return columns;
  if(kind==='inverter'){
    const scanned=scanTable(lines);
    if(scanned.length)return scanned;
  }
  const found=new Map<string,Variant>();
  for(const row of lines){
    const names=candidates(clean(row.line));
    if(names.length>40)continue;
    names.forEach((name,index)=>{
      const previous=found.get(name);
      if(!previous||previous.count<names.length)found.set(name,{name,index,count:names.length,row});
    });
  }
  return Array.from(found.values()).slice(0,60);
}

const patterns:[string,RegExp][]=[
  ['maxIsc',/(?:max(?:imum)?\.?\s*)?(?:input )?(?:short.circuit (?:input )?current|isc)\b/i],
  ['maxImp',/(?:max(?:imum)?\.?\s*)?(?:operating |pv |dc |mppt )*(?:input|mppt) (?:operating )?current\b/i],
  ['voc',/open.circuit voltage|\bvoc\b/i],['isc',/short.circuit current|\bisc\b/i],
  ['vmp',/voltage (?:at|@) (?:pmax|max(?:imum)?\.? power|mpp)|max(?:imum)?\.? power voltage|\bvmpp?\b/i],
  ['imp',/current (?:at|@) (?:pmax|max(?:imum)?\.? power|mpp)|max(?:imum)?\.? power current|\bimpp?\b/i],
  ['systemV',/(?:max(?:imum)?\.? )?system voltage/i],
  ['efficiency',/(?:module |round.trip |max(?:imum)?\.? |peak |inverter )?efficiency/i],
  ['chargeA',/(?:max(?:imum)?\.? )?charg(?:e|ing) current/i],['dischargeA',/discharg(?:e|ing) current/i],
  ['batteryMinV',/min(?:imum)?\.? battery voltage/i],['batteryMaxV',/max(?:imum)?\.? battery voltage/i],
  ['maxKw',/(?:max(?:imum)?\.? |recommended )(?:recommended |input |dc |pv |array |generator |installed )*power\b/i],
  ['acKw',/(?:nominal |rated |max(?:imum)?\.? )*(?:ac |output )+(?:rated |nominal |active )*power\b/i],
  ['watts',/(?:nominal|rated|peak|maximum|max\.?) (?:output )?power\b|\bpmax\b|^power\b/i],
  ['maxV',/(?:max(?:imum)?\.? )?(?:dc input|input dc|dc|input) voltage\b/i],
  ['minMppt',/min(?:imum)?\.? mppt voltage|mppt min/i],['maxMppt',/max(?:imum)?\.? mppt voltage|mppt max/i],
  ['trackers',/(?:number|no\.?|quantity|count) (?:of )?(?:independent )?(?:mppts?|mpp trackers?)\b|mppt (?:trackers|count|number)/i],
  ['inputs',/(?:number of )?(?:string )?inputs/i],
  ['performanceYears',/(?:linear |power )?(?:performance|power output|output power|power) warranty/i],
  ['warrantyYears',/(?:product |equipment |standard |limited )?warranty/i],
  ['weightKg',/(?:net )?(?:weight|mass)\b/i],
  ['widthMm',/^width\b/i],['heightMm',/^(?:length|height)\b/i],['depthMm',/^(?:depth|thickness)\b/i],
  ['usableKwh',/(?:usable|useable|available) (?:battery )?(?:energy|capacity)/i],
  ['capacity',/(?:nominal |rated |total |battery )*(?:energy|capacity)\b/i],
  ['cycles',/cycle life|number of cycles/i],['poles',/(?:number of )?poles/i],
  ['interruptKa',/breaking capacity|interrupt(?:ing)? rating/i],['surgeKa',/(?:maximum|max\.?) discharge current|imax/i],
  ['protectionKv',/protection level/i],['standbyV',/safety output voltage per (?:power )?optimizer/i],['maxOutputV',/max(?:imum)?\.? output voltage/i],
  ['volts',/(?:rated |nominal |operating |working |continuous |maximum |max\.? )+(?:dc |ac |battery )?voltage|^voltage\b/i],
  ['amps',/ampacity|current.carrying capacity|(?:rated |nominal |operating |maximum |max\.? )+(?:continuous |dc |ac )?current/i],
  ['area',/cross.section(?:al)?|conductor size|nominal section|^area\b/i],
  ['resistance',/resistance/i],['alpha',/temperature coefficient of resistance|^alpha/i],
  ['cores',/(?:number of )?cores/i],['maxTempC',/(?:max\.?|maximum) (?:operating |conductor )?temperature/i]
];
const numbers=(s:string)=>Array.from(s.matchAll(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g),m=>Number(m[0]));
const temperature=/coeff|temperature|% *\/ *[°℃K]/i;
export function extract(kind:Kind,lines:Line[],variant?:Variant):Hints{
  const hints:Hints={};
  const allowed=new Set(['manufacturer','model','mpptInputs',...specifications(kind).map(s=>s.key)]);
  function put(key:string,v:string|number|undefined,row:Line,uncertain=false){
    if(!allowed.has(key)||v==null||v===''||typeof v==='number'&&!Number.isFinite(v))return;
    const value=String(v),prev=hints[key];
    if(prev){
      if(value!==prev.value)prev.uncertain=true;
      return;
    }
    hints[key]={...row,value,uncertain};
  }
  if(variant)put('model',variant.name,variant.row);
  let batterySection=false;
  let columns=variant?.count??1,index=variant?.index??0,skip=false,dual=0;
  for(const [i,row] of lines.entries()){
    if(variant?.table&&variant.row.ocr&&kind==='inverter'&&row.page!==variant.row.page)continue;
    const s=clean(row.line);
    if(!s||s.length>560)continue;
    const names=candidates(s);
    if(names.length&&!variant?.table){
      if(variant){
        skip=!names.includes(variant.name);
        if(!skip){columns=names.length;index=names.indexOf(variant.name);}
      }
      continue;
    }
    const maker=s.match(/^(?:manufacturer|brand|company(?: name)?|manufactured by)\s*[:|]?\s+(.{2,100})$/i);
    if(maker){put('manufacturer',maker[1],row);continue;}
    if(!hints.manufacturer){
      const known=s.match(/\b(Risen(?: Energy)?|Jinko\s*Solar|Trina\s*Solar|LONGi|Canadian Solar|JA Solar|Solplanet|Huawei|GoodWe|Sungrow|SolarEdge|Growatt|Fronius|Solis|Enphase|Pylontech|BYD|Schneider Electric|ABB|DEHN|Prysmian|Nexans)\b/i);
      if(known)put('manufacturer',/^(?:Risen|Jinko)/i.test(known[0])?(/Risen/i.test(known[0])?'Risen':'Jinko'):/longi/i.test(known[0])?'LONGi':/solplanet/i.test(known[0])?'Solplanet':known[0],row,true);
    }
    if(!skip&&kind==='inverter'&&/\b(?:non[- ]?hybrid|hybrid) (?:solar |pv )?inverter/i.test(s))
      hints.hybrid??={...row,value:/non[- ]?hybrid/i.test(s)?'no':'yes',uncertain:true};
    if(!skip&&kind==='inverter'&&/\b(?:on|off)[ -]grid (?:solar |pv )?inverter\b/i.test(s))
      put('gridMode',/off[ -]grid/i.test(s)?'Off-grid':'On-grid',row,true);
    if(!skip&&kind==='module'&&/(?:cell type|solar cells|module technology)/i.test(s)){
      const tech=s.match(/\b(TOPCon|HJT|PERC|IBC|CdTe|CIGS|heterojunction)\b/i);
      if(tech)put('technology',tech[0],row,true);
    }
    // Keep the STC column when operating-temperature values are interleaved.
    if(kind==='module'&&/\bSTC\b/i.test(s)&&/\b(?:NMOT|NOCT)\b/i.test(s)){
      dual=/STC.*(?:NMOT|NOCT)/i.test(s)?1:2;continue;
    }
    if(skip||/\b(?:noct|nmot|bifacial gain)\b/i.test(s))continue;
    function pick(ns:number[]){
      if(ns.length===1)return ns[0];
      if(ns.length===columns)return ns[index];
      if(dual&&ns.length===2*columns)return ns[2*index+dual-1];
    }
    if(kind==='inverter'){
      if(/^(?:battery(?: input| data| specifications?| parameters?| side)?|ac charger(?: mode)?|input data \(battery\))\s*[:|]?\s*$/i.test(s))batterySection=true;
      else if(/\b(?:pv|mppt|solar charger|solar input|inverter mode|ac output)\b/i.test(s))batterySection=false;
      if(batterySection&&!/battery|discharg|charg(?:ing|e) current/i.test(s)&&/current|voltage|power|inputs?/i.test(s))continue;
      // Battery and AC charger ratings must never populate the PV input side.
      if(/battery|discharg|charging current|charge current/i.test(s)&&!/\bpv\b|mppt/i.test(s)){
        const range=s.match(/(\d+(?:\.\d+)?)\s*V?\s*(?:-|~|to)\s*(\d+(?:\.\d+)?)/i);
        if(/volt/i.test(s)&&range){put('batteryMinV',+range[1],row);put('batteryMaxV',+range[2],row);}
        else if(/current/i.test(s))put(/discharg/i.test(s)?'dischargeA':'chargeA',pick(numbers(s)),row,true);
        else if(/volt/i.test(s)&&/min|max/i.test(s))put(/min/i.test(s)?'batteryMinV':'batteryMaxV',pick(numbers(s)),row,true);
        continue;
      }
      if(/\bstart(?:[\s-]?up|ing)? (?:pv |dc |input )*voltage\b/i.test(s)){
        put('startupV',pick(numbers(s)),row,true);continue;
      }
      if(/current|\bisc\b|\bimp\b/i.test(s)&&/(?:per|\/|each)\s*(?:physical |pv |dc |string )*(?:input|connector|socket|string)\b/i.test(s)&&!/per mppt/i.test(s)){
        const ns=numbers(s);
        put(/short|isc/i.test(s)?'inputIsc':'inputImp',columns===1?ns.join(' / '):pick(ns),row,true);continue;
      }
      if(/power optimiz(?:er|ers)|optimizer.based/i.test(s))put('pvDesign','Optimizer',row,true);
    }
    if(kind==='inverter'&&/(?:mppts?(?: trackers?)?|mpp trackers?)\s*\//i.test(s)&&/strings?|inputs?/i.test(s)&&!/(current|voltage|power)/i.test(s)){
      const pairs=Array.from(s.matchAll(/(\d+)\s*\/\s*(\d+(?:\s*\+\s*\d+)*)/g));
      const pair=pairs.length===1?pairs[0]:pairs.length===columns?pairs[index]:undefined;
      if(pair){
        put('trackers',+pair[1],row,true);
        put('mpptInputs',numbers(pair[2]).join(' / '),row,true);continue;
      }
    }
    if(kind==='inverter'){
      // Nameplates often combine VA/W, or label the PV circuit as Solar.
      // A solar voltage limit is not an MPPT range. Likewise, paired current
      // values do not give a tracker count or a short-circuit rating.
      if(columns===1){
        const volts=s.match(/^max(?:imum)?\.?\s*(?:solar|pv(?: input)?)\s*voltage\s*[:|]?\s*(\d+(?:\.\d+)?)\s*V(?:V?dc)?\b/i);
        if(volts){put('maxV',+volts[1],row);continue;}
        const current=s.match(/^max(?:imum)?\.?\s*solar\s*current\s*[:|]?\s*(\d+(?:\.\d+)?\s*A(?:\s*[+/]\s*\d+(?:\.\d+)?\s*A)*)$/i);
        if(current){put('maxImp',numbers(current[1].replace(/[+/]/g,' ')).join(' / '),row,true);continue;}
        const power=s.match(/^max(?:imum)?\.?\s*(?:pv|solar)\s*(?:input\s*)?power\s*[:|]?\s*(\d+(?:\.\d+)?)\s*(k?)Wp?\b/i);
        if(power){put('maxKw',+power[1]/(power[2]?1:1000),row);continue;}
      }
      if(/^rated input voltage|(?:pv|ac|mppt) (?:max(?:imum)?\.? )?charg(?:e|ing) current/i.test(s))continue;
      const ports=Array.from(s.matchAll(/(\d+)\s*\/\s*((?:[A-Z]\s*:\s*\d+\s*;?\s*)+)/gi));
      const port=ports.length===columns?ports[index]:ports.length===1?ports[0]:null;
      if(port){
        const counts=numbers(port[2]);
        if(counts.length===+port[1]){
          put('trackers',+port[1],row);
          put('mpptInputs',counts.join(' / '),row);
        }
        continue;
      }
      if(/apparent (?:AC )?power|nominal (?:AC )?voltage/i.test(s))continue;
      if(columns===1&&/(?:operating input|short.circuit(?: input)?|per mppt|mppt) current|current (?:per|\/)\s*mppt/i.test(s)&&/\d\s*A?\s*\/\s*\d/i.test(s)){
        put(/short|isc/i.test(s)?'maxIsc':'maxImp',numbers(s).join(' / '),row,true);
        continue;
      }
      if(/(?:operating input|short.circuit(?: input)?) current/i.test(s)){
        const pairs=Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*A\s*\/\s*(\d+(?:\.\d+)?)\s*A\b/gi));
        const pair=pairs.length===columns?pairs[index]:pairs.length===1?pairs[0]:null;
        if(pair){
          put(/short/i.test(s)?'maxIsc':'maxImp',pair[1]+' / '+pair[2],row);
          continue;
        }
      }
      if(/^(?:max(?:imum)?\.? PV array power|rated power)\b/i.test(s)){
        const pv=/array/i.test(s);
        for(const source of [row,lines[i-1],lines[i+1]]){
          if(source?.page!==row.page)continue;
          const values=Array.from(clean(source.line).matchAll(/(\d+(?:\.\d+)?)\s*(k?)Wp?\b/gi));
          if(values.length!==columns)continue;
          const m=values[index];
          put(pv?'maxKw':'acKw',+m[1]/(m[2]?1:1000),source);
          break;
        }
        continue;
      }
      const dims=s.match(/dimensions? *\(W *\/ *H *\/ *D\) *(\d+) *\/ *(\d+) *\/ *(\d+) *mm/i);
      if(dims){
        put('widthMm',+dims[1],row);put('heightMm',+dims[2],row);put('depthMm',+dims[3],row);
        continue;
      }
      const peak=s.match(/max(?:imum)?\.? efficiency *\/ *European efficiency *([\d.]+) *%/i);
      if(peak){put('efficiency',+peak[1],row);continue;}
      if(/\bmin(?:imum)?\.? (?:dc )?input voltage/i.test(s))continue;
    }
    if(kind==='module'&&/pallet|(?:packaging|gross) (?:box |weight)|box dimensions/i.test(s))continue;
    if(/dimensions?|(?:length|L|W)\s*[x×*]\s*(?:width|W|H)\b/i.test(s)){
      const sets=Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?/gi));
      const dims=sets.length===1?sets[0]:sets.length===columns?sets[index]:undefined;
      if(!dims||/\b(?:inch|inches|in)\b/i.test(s))continue;
      const unit=/\bcm\b/i.test(s)?10:/\bm\b/i.test(s)?1000:1;
      const widthFirst=/(?:width|W)\s*[x×*]\s*(?:height|H)\b/i.test(s);
      const longFirst=/(?:length|L|H)\s*[x×*]\s*(?:width|W)\b/i.test(s);
      const swap=longFirst||!widthFirst&&kind==='module';
      put('widthMm',+dims[swap?2:1]*unit,row,!widthFirst&&!longFirst);
      put('heightMm',+dims[swap?1:2]*unit,row,!widthFirst&&!longFirst);
      if(dims[3])put('depthMm',+dims[3]*unit,row);
      continue;
    }
    for(const [key,re] of [
      ['chemistry',/^(?:cell type|battery (?:type|chemistry)|chemistry)/i],
      ['insulation',/^(?:insulation(?: material)?|insulating material)/i],
      ['deviceClass',/^(?:device class|protection class|spd type|class)/i]
    ] as const){
      const v=s.match(re)?.[0];
      if(v)put(key,s.slice(v.length).replace(/^\s*[:|]?\s*/,'').slice(0,100),row);
    }
    if(kind==='Conductor'){
      if(/\b(?:cu|copper)\b/i.test(s))put('material','Copper',row);
      else if(/\b(?:al|alumin[i]?um)\b/i.test(s))put('material','Aluminium',row);
    }
    if(/circuit|rated voltage/i.test(s)){
      const circuit=s.match(/\b(AC\/DC|AC|DC)\b/i);
      if(circuit)put('circuit',circuit[1].toUpperCase(),row);
    }
    if(temperature.test(s)&&kind==='module'){
      const key=/voc|open.circuit/i.test(s)?'vocCoeff':/vmp|voltage at pmax/i.test(s)?'vmpCoeff':
        /isc|short.circuit/i.test(s)?'iscCoeff':/pmax|power/i.test(s)?'powerCoeff':'';
      const coefficientText=s.slice(Math.max(0,s.search(/(?:temperature )?coeff/i)));
      const coefficients=Array.from(coefficientText.matchAll(/([+-]?\s*(?:\d*\.\d+|\d+))\s*%/g),m=>Number(m[1].replace(/\s/g,'')));
      if(key&&!/bifaciality coeff/i.test(s))put(key,pick(coefficients.length?coefficients:s.includes('%')?numbers(s):[]),row);
      continue;
    }
    if(/degradation over|(?:\d+)\s*-\s*\d+\s*years?/i.test(s)&&/warranty/i.test(s))continue;
    const years=s.match(/^(\d+)\s*years?\s+(\d+)\s*years?\b/i);
    if(years&&/product warranty.*linear power/i.test(lines[i+1]?.line??'')){
      put('warrantyYears',+years[1],row,true);put('performanceYears',+years[2],row,true);continue;
    }
    if(/(?:years?|yrs?)\b/i.test(s)&&/warranty/i.test(s)){
      for(const m of s.matchAll(/(\d+)\s*[- ]?\s*(?:years?|yrs?)\s*(?:limited )?(product|linear|performance|power|equipment)?/gi)){
        put(/linear|performance|power/i.test(m[2]??s)?'performanceYears':'warrantyYears',+m[1],row);
      }
      continue;
    }
    if(/(?:voltage|mppt|mpp |battery)/i.test(s)&&/battery|mppt|mpp /i.test(s)&&!/current/i.test(s)){
      const ranges=Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*V?\s*(?:-|~|to|…)\s*(\d+(?:\.\d+)?)/gi));
      const pair=ranges.length===1?ranges[0]:ranges.length===columns?ranges[index]:undefined;
      if(pair){
        const battery=/battery/i.test(s);
        put(battery?'batteryMinV':'minMppt',+pair[1],row);
        put(battery?'batteryMaxV':'maxMppt',+pair[2],row);
        continue;
      }
    }
    if(kind==='inverter'&&/(?:strings?|inputs?) (?:per|\/)\s*(?:mppt|mpp tracker)|(?:strings?|inputs?)\/mppt|mppt inputs/i.test(s)&&!/voltage|current/i.test(s)){
      const ns=numbers(s);
      if(/trackers?\s*\/|mppts?\s*\/|number of mppts?.*strings/i.test(s)&&ns.length===2){
        put('trackers',ns[0],row);put('mpptInputs',ns[1],row);
      }else if(ns.length)put('mpptInputs',columns===1||/[+/]/.test(s)?ns.join(' / '):pick(ns),row);
      continue;
    }
    const match=patterns.filter(([k])=>allowed.has(k)).map(([k,re])=>({k,m:re.exec(s)}))
      .filter(x=>x.m).sort((a,b)=>a.m!.index-b.m!.index)[0];
    if(!match)continue;
    const k=match.k,m=match.m!;
    if(variant?.table&&kind==='module'&&['watts','voc','isc','vmp','imp','efficiency'].includes(k))continue;
    if(variant?.table&&row.ocr&&kind==='inverter'&&columns>1&&['maxKw','maxImp','acKw'].includes(k))continue;
    let tail=s.slice(m.index+m[0].length).replace(/mm2|(?:at|@)?\s*20\s*°\s*C/gi,' ');
    if(k==='systemV')tail=tail.replace(/\b(?:IEC|UL)\s*\d{4,}/gi,'');
    if(kind==='module'&&['widthMm','heightMm'].includes(k)&&(/tolerance|[±£]/i.test(s)||numbers(tail)[0]<100))continue;
    if(k==='watts'&&/tolerance|coefficient/i.test(s))continue;
    if(k==='capacity'&&/ampere.hour|\bah\b/i.test(s))continue;
    if(k==='resistance'&&!/km/i.test(s))continue;
    if(k==='efficiency'&&!s.includes('%'))continue;
    if(k==='efficiency'&&/[<>]\s*\d/.test(tail))continue;
    if((k==='maxIsc'||k==='maxImp')&&/[×*]|[0-9]\s*\+/.test(tail))continue;
    if(k==='maxImp'&&/short.circuit/i.test(s))continue;
    if(k==='acKw'&&/apparent|power factor/i.test(s))continue;
    if(k==='capacity'&&kind==='Battery'&&!/Wh/i.test(s))continue;
    if(k==='maxKw'&&/ac output/i.test(s))continue;
    if(['amps','volts','maxV','maxIsc','maxImp'].includes(k)&&/\d\s*(?:to|-|~)\s*\d/i.test(tail))continue;
    if(k==='weightKg'&&/\bkg\s*\(/i.test(tail))tail=tail.split(/\bkg\s*\(/i)[0];
    let v=pick(numbers(tail));
    if(v===undefined)continue;
    if(['maxKw','acKw','capacity'].includes(k)&&/\d?\s*(?:W|Wp|Wh)\b/i.test(s)&&!/kW/i.test(s))v/=1000;
    if(k==='watts'&&/kW/i.test(s))v*=1000;
    if(k==='volts'&&/kV\b/i.test(s))v*=1000;
    if((k==='interruptKa'||k==='surgeKa')&&!/ka\b/i.test(s)&&/A\b/.test(s))v/=1000;
    if(k==='protectionKv'&&!/kV\b/i.test(s)&&/V\b/.test(s))v/=1000;
    if(k==='weightKg'&&/\blbs?\b/i.test(s)&&!/kg/i.test(s))continue;
    put(k,v,row,columns>1&&numbers(tail).length===1||k==='maxImp'&&!/mppt|tracker/i.test(s));
  }
  if(variant?.table)Object.assign(hints,variant.table);
  if(variant&&!hints.manufacturer){
    const brand=[['LR','LONGi'],['JKM','Jinko'],['RSM','Risen'],['ASW','Solplanet'],['SE','SolarEdge']].find(([code])=>new RegExp('^'+code+'\\d','i').test(variant.name));
    if(brand)put('manufacturer',brand[1],variant.row,true);
  }
  // SolarEdge SetApp tables specify one inverter DC range and total current.
  const brand=lines.find(r=>/solar\s*edge/i.test(r.line));
  if(kind==='inverter'&&brand&&/^SE\d+(?:\.\d+)?K$/i.test(hints.model?.value??'')){
    const rows=lines.filter(r=>!variant||r.page===variant.row.page);
    const range=rows.find(r=>/^Operating Voltage Range\s+/i.test(clean(r.line)));
    const ports=rows.find(r=>/^DC Input\s*(?:\(\d+\))?\s*\d+\s*MC4 pairs/i.test(clean(r.line)));
    const current=rows.find(r=>/^Maximum Input Current\s+/i.test(clean(r.line)));
    if(range||ports||current){
      put('pvDesign','Optimizer',brand,true);
      const volts=range&&clean(range.line).match(/Range\s+(\d+)\s*-\s*(\d+)\s*V/i);
      if(volts){put('dcMinV',volts[1],range);put('dcOperatingMaxV',volts[2],range);}
      if(ports)put('dcInputs',clean(ports.line).match(/(\d+)\s*MC4/i)?.[1],ports,true);
      const amps=current?numbers(clean(current.line)):[];
      if(current&&amps.length===(variant?.count??1))put('dcTotalA',amps[variant?.index??0],current);
      const phase=lines.find(r=>/three phase inverter/i.test(r.line));
      if(phase)put('acPhase','Three-phase',phase);
      for(const k of ['trackers','mpptInputs','minMppt','maxMppt','maxImp','maxIsc'])delete hints[k];
    }
  }
  for(const h of Object.values(hints))if(h.ocr)h.uncertain=true;
  return hints;
}
