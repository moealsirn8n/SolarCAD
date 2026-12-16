import {BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {name} from './fields';

export const filename=name.regex(/^[^/\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+\.(pdf|png|jpe?g)$/i);
const safeSize=(w:number,h:number)=>w>0&&h>0&&w<=16000&&h<=16000&&w*h<=40_000_000;

function image(bytes:Buffer,png:boolean){
  if(png)return bytes.length>=45&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&
    bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&
    safeSize(bytes.readUInt32BE(16),bytes.readUInt32BE(20))&&bytes.subarray(-12).toString('hex')==='0000000049454e44ae426082';
  if(bytes.subarray(0,3).toString('hex')!=='ffd8ff'||bytes.subarray(-2).toString('hex')!=='ffd9')return false;
  // Inspect the frame dimensions before handing any compressed data to the renderer.
  for(let i=2;i+4<=bytes.length;){
    if(bytes[i++]!==255)return false;
    while(bytes[i]===255)i++;
    if(i+3>bytes.length)return false;
    const marker=bytes[i++],len=bytes.readUInt16BE(i);
    if(len<2||i+len>bytes.length||marker===0xda)return false;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))
      return len>=8&&safeSize(bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+3));
    i+=len;
  }
  return false;
}

export function attachmentBytes(label:string,content:string){
  const bytes=Buffer.from(content,'base64');
  const valid=/\.pdf$/i.test(label)?bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-1024).includes('%%EOF'):
    image(bytes,/\.png$/i.test(label));
  if(!valid||bytes.toString('base64')!==content)throw new BadRequestException('Check file format and image dimensions (16,000 px per side, 40 megapixels maximum).');
  return bytes;
}
