import type {Equipment} from '../../../api/src/catalog';
import {protectionKinds,type Kind} from '../../../api/src/projects/equipment-types';
export const batteryInputs=['batteryMinV','batteryMaxV','chargeA','dischargeA'];
export const busFields=['dcMinV','dcOperatingMaxV','dcTotalA','dcInputs'];
export const trackerFields=['trackers','mpptInputs','minMppt','maxMppt','maxImp','maxIsc','trackerKw','inputImp','inputIsc'];
export const applicable=(key:string,bus:boolean)=>!(bus?trackerFields:busFields).includes(key);
export const requiredRatings=['watts','voc','vmp','imp','isc','systemV','vocCoeff','trackers','acKw','maxV','minMppt','maxMppt','maxImp','maxIsc','maxKw'];
export const words=['technology','optimizerModel','ruleSource','inputImp','inputIsc','description','chemistry','deviceClass','insulation'];
export const choices:Record<string,string[]>={
  acPhase:['Single-phase','Three-phase'],sameFacing:['Required','Advisory'],gridMode:['On-grid','Off-grid','Grid and backup'],pvDesign:['String','Optimizer'],unequalAllowed:['Yes','No'],material:['Copper','Aluminium'],circuit:['AC','DC','AC/DC']
};
export const labels:Record<string,string>={
  dcInputs:'Physical DC inputs',dcMinV:'DC operating min (V)',dcOperatingMaxV:'DC operating max (V)',dcTotalA:'Total DC input current (A)',
  parallelLimit:'Max parallel strings per MPPT',trackerKw:'Max PV per MPPT (kWp)',totalIsc:'Total PV short-circuit limit (A)',
  acPhase:'AC output phases',acMinV:'AC minimum (V)',acMaxV:'AC maximum (V)',sameFacing:'Matching tilt and azimuth per MPPT',
  modulesPerOptimizer:'Exact modules per optimizer (if fixed)',optimizerInputIsc:'Max Isc per optimizer module input (A)',
  optimizerModel:'Required optimizer (manufacturer and model)',optimizerInputV:'Max Voc per optimizer module input (V)',optimizerInputW:'Max watts per optimizer module input (W)',
  technology:'Module technology',startupV:'PV startup (V)',inputImp:'Operating limit per input (A)',inputIsc:'Short-circuit limit per input (A)',
  gridMode:'Inverter operation',pvDesign:'PV architecture',minSeries:'Minimum modules per string',maxSeries:'Maximum modules per string',seriesKw:'Maximum string power (kWp)',
  unequalAllowed:'Unequal optimizer strings permitted',ruleSource:'Design rule document and model',maxRatio:'Maximum DC/AC ratio',
  manufacturer:'Manufacturer',model:'Model',mpptInputs:'String inputs per MPPT',hybrid:'Hybrid inverter',
  depthMm:'Depth (mm)',weightKg:'Weight (kg)',efficiency:'Efficiency (%)',warrantyYears:'Product warranty (years)',
  performanceYears:'Performance warranty (years)',powerCoeff:'Pmax (%/°C)',
  batteryMinV:'Battery min (V)',batteryMaxV:'Battery max (V)',chargeA:'Max charge (A)',dischargeA:'Max discharge (A)',
  chemistry:'Chemistry',usableKwh:'Usable energy (kWh)',cycles:'Cycle life',maxInputV:'Max input (V)',maxInputA:'Max input (A)',standbyV:'Standby output (V)',maxOutputV:'Max output (V)',
  circuit:'Circuit',poles:'Poles',interruptKa:'Breaking capacity (kA)',surgeKa:'Max discharge (kA)',protectionKv:'Protection level (kV)',deviceClass:'Device class',
  cores:'Cores',insulation:'Insulation',maxTempC:'Max temperature (°C)',
  watts:'Power (W)',widthMm:'Width (mm)',heightMm:'Height (mm)',voc:'Voc (V)',vmp:'Vmp (V)',imp:'Imp (A)',isc:'Isc (A)',
  systemV:'Max system voltage (V DC)',vocCoeff:'Voc (%/°C)',vmpCoeff:'Vmp (%/°C)',iscCoeff:'Isc (%/°C)',
  acKw:'AC rating (kW)',maxV:'DC max (V)',minMppt:'MPPT min (V)',maxMppt:'MPPT max (V)',
  maxImp:'MPPT Imp (A)',maxIsc:'MPPT Isc (A)',maxKw:'PV max (kWp)',trackers:'MPPT trackers',
  volts:'Rated voltage (V)',amps:'Rated current (A)',inputs:'Inputs',area:'Area (mm²)',material:'Material',
  resistance:'Resistance (Ω/km)',alpha:'Alpha (/°C)',description:'Specification notes'
};
export function specifications(kind:Kind,hybrid=true){
  const storage=batteryInputs.join(' ');
  const physical='widthMm heightMm depthMm weightKg';
  const keys=kind==='module'?'widthMm heightMm watts voc vmp imp isc systemV vocCoeff vmpCoeff iscCoeff powerCoeff technology depthMm weightKg efficiency performanceYears':
    kind==='inverter'?'pvDesign acKw maxV dcMinV dcOperatingMaxV dcTotalA dcInputs trackers minMppt maxMppt maxImp maxIsc maxKw startupV inputImp inputIsc gridMode minSeries maxSeries seriesKw maxRatio unequalAllowed ruleSource parallelLimit trackerKw totalIsc sameFacing acPhase acMinV acMaxV optimizerModel modulesPerOptimizer optimizerInputV optimizerInputW optimizerInputIsc efficiency '+storage+' '+physical:
    kind==='Battery'?'volts amps capacity usableKwh chemistry cycles '+storage+' efficiency '+physical+' description':
    kind==='Optimizer'?'volts amps capacity maxInputV maxInputA maxOutputV standbyV efficiency '+physical+' description':
    protectionKinds.some(k=>k===kind)?'circuit volts amps poles deviceClass '+(kind==='SPD'?'surgeKa protectionKv ':kind==='Isolator'?'':'interruptKa ')+physical+' description':
    kind==='Combiner'?'inputs volts amps description':
    kind==='Conductor'?'material area resistance alpha amps volts cores insulation maxTempC description':
    kind==='Mounting structure'||kind==='Other'?'description':'volts amps capacity description';
  return (keys+' warrantyYears').split(' ').filter(key=>kind!=='inverter'||hybrid||!batteryInputs.includes(key)).map(key=>({key,label:labels[key]??('Capacity ('+(kind==='Battery'?'kWh':kind==='Transformer'?'kVA':'kW')+')')}));
}

export const currentFields=['maxImp','maxIsc'];
export const trackerValues=(s:string)=>s.trim().split(/\s*\/\s*/).map(Number);
export function validCurrent(s:string,n:number){
  const values=trackerValues(s);
  return (values.length===1||values.length===n)&&values.every(v=>v>=.001&&v<=100000);
}

export function specValue(data:Equipment|undefined,key:string){
  if(data?.kind==='inverter'&&(key==='inputImp'||key==='inputIsc'))return data[key]?.map(x=>x??'?').join(' / ');
  if(data?.kind==='inverter'&&key==='maxImp'&&data.mpptImp)return data.mpptImp.join(' / ');
  if(data?.kind==='inverter'&&key==='maxIsc'&&data.mpptIsc)return data.mpptIsc.join(' / ');
  if(key==='hybrid'&&data?.kind==='inverter')return data.hybrid==null?'Unclassified':data.hybrid?'Hybrid':'Non-hybrid';
  if(key==='mpptInputs'&&data?.kind==='inverter')return data.mpptInputs?.join(' / ');
  return data?Reflect.get(data,key) as string|number|undefined:undefined;}
export function rating(data:Equipment){
  if(data.kind==='module')return data.watts+' W';
  if(data.kind==='inverter')return data.acKw+' kW';
  return [data.area&&data.area+' mm²',data.volts&&data.volts+' V',data.amps&&data.amps+' A',
    data.capacity&&data.capacity+(data.kind==='Battery'?' kWh':data.kind==='Transformer'?' kVA':' kW')].filter(Boolean).join(' · ')||'—';
}

export function equipmentValues(f:FormData,kind:Kind){
  const str=(k:string)=>String(f.get(k)??'').trim();
  const specs:[string,string|number|(number|null)[]][]=specifications(kind,str('hybrid')==='yes').filter(({key})=>str(key)).map(({key})=>[key,words.includes(key)||choices[key]?str(key):Number(str(key))]);
  if(kind==='inverter'){
    // The drawing connection API indexes ports by group. One bus does not imply one physical MPPT.
    if(str('pvDesign')==='Optimizer'&&str('dcInputs'))specs.push(['trackers',1]);
    for(const k of ['inputImp','inputIsc'])if(str(k))
      specs.push([k,str(k).split(/\s*[/,;]\s*/).map(n=>n==='?'?null:Number(n))]);
    for(const [k,perMppt] of [['maxImp','mpptImp'],['maxIsc','mpptIsc']]){
      const values=trackerValues(str(k));
      if(values.length>1){
        specs.push([k,Math.min(...values)],[perMppt,values]);
      }
    }
  }
  const sourcePages=JSON.parse(str('verifiedPages')||'{}') as Record<string,number>;
  return {kind,...(Object.keys(sourcePages).length?{sourcePages}:{}),model:str('model'),manufacturer:str('manufacturer'),source:str('source'),...Object.fromEntries(specs),
    ...(kind==='inverter'?{...(str('hybrid')?{hybrid:str('hybrid')==='yes'}:{}),mpptInputs:str('dcInputs')?[Number(str('dcInputs'))]:f.getAll('mpptInputs').map(Number)}:{})};
}
