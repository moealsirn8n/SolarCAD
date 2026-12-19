import {Dwg_File_Type,LibreDwg} from '@mlightcad/libredwg-web';
import create from '../../../../../../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.js';
import wasm from '../../../../../../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm?url';
import {parseGeometry,type Block} from './cadModel';

export async function readDwg(bytes:ArrayBuffer){
  if(!/^AC\d{4}/.test(new TextDecoder().decode(bytes.slice(0,6))))throw Error('Unrecognized DWG header.');
  const engine=LibreDwg.createByWasmInstance(await create({locateFile:()=>wasm}));
  const handle=engine.dwg_read_data(bytes,Dwg_File_Type.DWG);
  if(!handle)throw Error('Could not decode this DWG. Try exporting model space to DXF.');
  try{
    const db=engine.convert(handle);
    const blocks=new Map<string,Block>();
    for(const block of db.tables.BLOCK_RECORD.entries)blocks.set(block.name,block as Block);
    return parseGeometry(db.entities as Parameters<typeof parseGeometry>[0],blocks,db.header.INSUNITS??0,true);
  }finally{engine.dwg_free(handle);}
}
