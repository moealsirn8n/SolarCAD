import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

export const apiVersion='1.0';
const folder=resolve(__dirname,'../../drizzle');
const journal:{entries:{tag:string;when:number}[]}=JSON.parse(readFileSync(resolve(folder,'meta/_journal.json'),'utf8'));
const expected=journal.entries.map(({tag,when})=>{
  const sql=readFileSync(resolve(folder,tag+'.sql'),'utf8').replaceAll('\r\n','\n');
  const hashes=['\n','\r\n'].map(eol=>createHash('sha256').update(sql.replaceAll('\n',eol)).digest('hex'));
  return {tag,stamp:String(when),hashes};
});
type Row={stamp:string;checksum:string};
export function matchesPrefix(rows:Row[]){
  return rows.length<=expected.length&&rows.every((r,i)=>String(r.stamp)===expected[i].stamp&&expected[i].hashes.includes(r.checksum));
}
export function releaseInfo(rows:Row[]){
  return {build:process.env.SOLARCAD_BUILD_ID||'local',api:apiVersion,schema:expected.at(-1)!.tag,
    applied:rows.length,expected:expected.length,compatible:rows.length===expected.length&&matchesPrefix(rows)};
}
