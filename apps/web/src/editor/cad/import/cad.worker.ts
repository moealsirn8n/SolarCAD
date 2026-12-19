import DxfParser from 'dxf-parser';
import {parseGeometry,type Block} from './cadModel';
import {readDwg} from './dwg';

// Keep both conversion and block expansion off the UI thread.
self.onmessage=async({data:file}:MessageEvent<File>)=>{
  try{
    if(file.size>32*1024*1024)throw Error('Export a CAD file up to 32 MB.');
    if(/\.dwg$/i.test(file.name)){
      self.postMessage(await readDwg(await file.arrayBuffer()));
    }else{
      const text=await file.text();
      if(!/\bSECTION\b/i.test(text)||text.startsWith('AutoCAD Binary'))throw Error('Export an ASCII DXF with model space geometry.');
      const db=new DxfParser().parseSync(text);
      if(!db)throw Error('Cannot read this DXF.');
      self.postMessage(parseGeometry(db.entities as Parameters<typeof parseGeometry>[0],
        new Map(Object.entries(db.blocks??{})) as Map<string,Block>,Number(db.header?.['$INSUNITS']),false));
    }
  }catch(e){self.postMessage({error:e instanceof Error?e.message.slice(0,180):'Cannot read drawing. Export a DXF and try again.'});}
};
