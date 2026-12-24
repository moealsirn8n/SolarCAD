import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
import {expect,type Page} from './authenticated';

export function verifyPackage(content:Buffer){
  const parts=unzipSync(content),manifest=JSON.parse(strFromU8(parts['Manifest.json']));
  expect(Object.keys(parts).sort()).toEqual([...Object.keys(manifest.files),'Manifest.json'].sort());
  for(const [name,bytes] of Object.entries(parts))if(name!=='Manifest.json'){
    expect(bytes.length).toBeGreaterThan(0);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.files[name]);
  }
  for(const file of ['00 Read first.pdf','01 Installation.pdf','02 Single-line.pdf','03 Calculations.pdf','04 Schedules.xlsx','05 Layout.dxf'])
    expect(parts[file]?.length,file).toBeGreaterThan(100);
  return {manifest,parts};
}
export async function pages(bytes:Uint8Array){
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc=await getDocument({data:Uint8Array.from(bytes),verbosity:0}).promise;
  const result:string[]=[];
  try{
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n);
      result.push((await page.getTextContent()).items.map(i=>'str' in i?i.str:'').join(' ').replace(/\s+/g,' '));
    }
  }finally{await doc.destroy();}
  return result;
}
export async function reviewZip(page:Page,path:string,version:number,file:string,paper='A3'){
  const base=path+'/exports';
  const response=await page.request.put(base,{data:{version,format:'review',paper}});
  expect(response.ok(),await response.text()).toBe(true);
  const {id}=await response.json();
  await expect.poll(async()=>{
    const result=await (await page.request.get(base)).json();
    const job=result.items.find((j:{id:string})=>j.id===id);
    if(job?.state==='failed')throw Error(job.message);
    return job?.state;
  },{timeout:90000,intervals:[300,500,1000]}).toBe('ready');
  const {url}=await (await page.request.post(base+'/'+id+'/link',{data:{}})).json();
  const content=await (await page.request.get(url)).body();
  await writeFile(file,content);
  return verifyPackage(content);
}
