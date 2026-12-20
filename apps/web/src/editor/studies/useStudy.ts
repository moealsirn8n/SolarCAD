import {useEffect,useRef,useState} from 'react';
import {example,type Inputs} from '../../../../api/src/drawings/yield';
import type {SiteData} from '../../../../api/src/project-fields';
import {call,scopedFetch} from '../../session';
import type {Drawing} from '../model';

type Site={id:string;project:string;version:number;data:SiteData};
type SiteEdit={record:Site;pending?:string;writing?:boolean};

export function validZone(value:string){
  if(!value?.trim())return false;
  try{new Intl.DateTimeFormat('en',{timeZone:value.trim()});return true;}catch{return false;}
}

export function useStudy(d:Drawing,preferenceKey:string,readOnly:boolean){
  const clockRef=useRef({date:new Date().toLocaleDateString('sv-SE'),time:900});
  const [input,update]=useState(()=>example());
  const [origin,mark]=useState('Example coordinates');
  const [status,report]=useState('');
  const [error,fail]=useState('');
  const site=useRef<SiteEdit>();
  const key=d.site??preferenceKey;
  useEffect(()=>{
    const ac=d.inverters.length*(d.ratings?.acKw??10);
    update(p=>({...p,ac:ac||10}));
  },[d.inverters.length,d.ratings?.acKw]);
  useEffect(()=>{
    site.current=undefined;
    report('');fail('');
    const {latitude,longitude,timezone}=example();
    if(!d.site){
      let local='';
      try{local=localStorage.getItem(preferenceKey)??'';}catch{/* Storage may be disabled. */}
      update(p=>({...p,latitude,longitude,timezone:validZone(local)?local:timezone}));
      mark('Example coordinates');
      if(validZone(local))report('Time zone saved on this browser.');
      return;
    }
    let active=true;
    mark('Loading site…');
    call<{site:Site}>('locations/'+d.site).then(({site:record})=>{
      if(!active)return;
      site.current={record};
      const data=record.data,missing=data.latitude==null||data.longitude==null;
      update(p=>({...p,latitude:data.latitude??latitude,longitude:data.longitude??longitude,timezone:data.timezone??''}));
      mark(missing?'No site coordinates · example':'Project location');
      if(validZone(data.timezone))report('Site time zone · '+data.timezone);
    }).catch(()=>{
      if(!active)return;
      update(p=>({...p,latitude,longitude,timezone:''}));mark('Site unavailable · example');
    });
    return ()=>{active=false;site.current=undefined;};
  },[key]);

  // Serialize intentional field edits using the site's version. Never write
  // coordinates, weather presets or the time zone of a recalled simulation.
  async function flush(edit:SiteEdit){
    if(edit.writing)return;
    edit.writing=true;
    try{
      while(edit.pending){
        const timezone=edit.pending;
        edit.pending=undefined;
        const {id,project,version,data}=edit.record;
        if(data.timezone!==timezone){
          const response=await scopedFetch('/api/v1/locations/'+id,{method:'PUT',keepalive:true,
            headers:{'Content-Type':'application/json'},body:JSON.stringify({project,version,data:{...data,timezone}})});
          if(response.status===409)throw Error('The site changed. Reopen the drawing to check its latest time zone.');
          if(!response.ok)throw Error('Time zone was not saved. Check site access or retry.');
          edit.record=await response.json() as Site;
        }
      }
      if(site.current===edit)report('Time zone saved to site · '+edit.record.data.timezone);
    }catch(e){
      if(site.current===edit){
        report('');
        fail(e instanceof Error&&!(e instanceof TypeError)?e.message:'Time zone was not saved. Check your connection and retry.');
      }
    }finally{edit.writing=false;}
  }

  function setZone(value:string){
    update(p=>({...p,timezone:value}));
    report('');fail('');
    const timezone=value.trim();
    if(!validZone(timezone))return;
    if(!d.site){
      try{localStorage.setItem(preferenceKey,timezone);report('Time zone saved on this browser.');}
      catch{fail('Browser storage unavailable. Time zone applies to this session only.');}
      return;
    }
    if(readOnly||site.current?.record.id!==d.site){
      report('Temporary time zone. This site is unavailable for editing.');
      return;
    }
    report('Saving time zone to site…');
    site.current.pending=timezone;
    void flush(site.current);
  }
  return {clockRef,input,origin,zone:{set:setZone,status,error,loading:origin==='Loading site…'},update:(p:Inputs)=>{
    if(p.latitude!==input.latitude||p.longitude!==input.longitude||p.timezone!==input.timezone)mark('Custom coordinates');
    if(p.timezone!==input.timezone){report('Study inputs only.');fail('');}
    update(p);
  }};
}
