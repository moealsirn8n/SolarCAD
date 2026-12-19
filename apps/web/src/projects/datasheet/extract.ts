import type {Kind} from '../../../../api/src/projects/equipment-types';
import {specifications} from '../specifications';

export type Line={page:number;line:string;y:number};
export type Hint=Line&{value:string;uncertain?:boolean};
export type Hints=Record<string,Hint>;
export type Variant={name:string;index:number;count:number;row:Line};
const clean=(s:string)=>s.normalize('NFKC').replace(/[−–—]/g,'-').replace(/(\d),(?=\d)/g,'$1.').replace(/\s+/g,' ').trim();
const identity=/^(?:product\s+)?(?:model\s*(?:no\.?|numbers?|names?|types?|codes?)|models?|module types?|inverter types?|part numbers?|types? designation|product codes?)\s*[:#|]?\s+/i;
function candidates(line:string){
  const s=line.replace(identity,'').trim();
  if(!identity.test(line)&&/^(?:Voc|Vmp|Isc|Imp|MPPT|PV|DC|AC|Pmax)\b/i.test(line))return [];
  const codes=s.split(/\s*[|;]\s*|\s{1,}/).filter(v=>/[0-9]/.test(v)&&v.length<=100&&!/^[()[\]]/.test(v));
  if(!identity.test(line)&&!(codes.length>=2&&codes.every(c=>/^[a-z]{2,}[-\w.]*\d/i.test(c))&&codes.join(' ')===s))return [];
  if(codes.length<=1&&s.length&&s.length<=100&&!/^(?:no\.?|number|type|name)$/i.test(s))return [s];
  return codes;
}
export function variants(lines:Line[]){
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
  ['protectionKv',/protection level/i],['maxOutputV',/max(?:imum)?\.? output voltage/i],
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
  let columns=variant?.count??1,index=variant?.index??0,skip=false,dual=0;
  for(const row of lines){
    const s=clean(row.line);
    if(!s||s.length>560)continue;
    const names=candidates(s);
    if(names.length){
      if(variant){
        skip=!names.includes(variant.name);
        if(!skip){columns=names.length;index=names.indexOf(variant.name);}
      }
      continue;
    }
    const maker=s.match(/^(?:manufacturer|brand|company(?: name)?|manufactured by)\s*[:|]?\s+(.{2,100})$/i);
    if(maker){put('manufacturer',maker[1],row);continue;}
    if(!hints.manufacturer){
      const known=s.match(/\b(Jinko\s*Solar|Trina\s*Solar|LONGi|Canadian Solar|JA Solar|Solplanet|Huawei|GoodWe|Sungrow|SolarEdge|Growatt|Fronius|Solis|Enphase|Pylontech|BYD|Schneider Electric|ABB|DEHN|Prysmian|Nexans)\b/i);
      if(known)put('manufacturer',known[0],row,true);
    }
    if(!skip&&kind==='inverter'&&/\b(?:non[- ]?hybrid|hybrid) (?:solar |pv )?inverter/i.test(s))
      hints.hybrid??={...row,value:/non[- ]?hybrid/i.test(s)?'no':'yes',uncertain:true};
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
    if(kind==='inverter'&&/(?:mppts?|mpp trackers?)\s*\//i.test(s)&&/strings?|inputs?/i.test(s)&&!/(current|voltage|power)/i.test(s)){
      const pairs=Array.from(s.matchAll(/(\d+)\s*\/\s*(\d+(?:\s*\+\s*\d+)*)/g));
      const pair=pairs.length===1?pairs[0]:pairs.length===columns?pairs[index]:undefined;
      if(pair){
        put('trackers',+pair[1],row,true);
        put('mpptInputs',numbers(pair[2]).join(' / '),row,true);continue;
      }
    }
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
      if(key&&s.includes('%'))put(key,pick(numbers(s)),row);
      continue;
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
    let tail=s.slice(m.index+m[0].length).replace(/mm2|(?:at|@)?\s*20\s*°\s*C/gi,' ');
    if(k==='systemV')tail=tail.replace(/\b(?:IEC|UL)\s*\d{4,}/gi,'');
    if(k==='watts'&&/tolerance|coefficient/i.test(s))continue;
    if(k==='capacity'&&/ampere.hour|\bah\b/i.test(s))continue;
    if(k==='resistance'&&!/km/i.test(s))continue;
    if(k==='efficiency'&&!s.includes('%'))continue;
    if((k==='maxIsc'||k==='maxImp')&&/[×*]|[0-9]\s*\+/.test(tail))continue;
    if(k==='maxImp'&&/short.circuit/i.test(s))continue;
    if(k==='capacity'&&kind==='Battery'&&!/Wh/i.test(s))continue;
    if(k==='maxKw'&&/ac output/i.test(s))continue;
    if(['amps','volts','maxV','maxIsc','maxImp'].includes(k)&&/\d\s*(?:to|-|~)\s*\d/i.test(tail))continue;
    let v=pick(numbers(tail));
    if(v===undefined)continue;
    if(['maxKw','acKw','capacity'].includes(k)&&/\d?\s*(?:W|Wp|Wh)\b/i.test(s)&&!/kW/i.test(s))v/=1000;
    if(k==='watts'&&/kW/i.test(s))v*=1000;
    if(k==='volts'&&/kV\b/i.test(s))v*=1000;
    if((k==='interruptKa'||k==='surgeKa')&&!/ka\b/i.test(s)&&/A\b/.test(s))v/=1000;
    if(k==='protectionKv'&&!/kV\b/i.test(s)&&/V\b/.test(s))v/=1000;
    if(k==='weightKg'&&/\blbs?\b/i.test(s)&&!/kg/i.test(s))continue;
    put(k,v,row,columns>1&&numbers(tail).length===1);
  }
  return hints;
}
