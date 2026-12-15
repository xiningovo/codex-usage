import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

// Only numeric calendar rows or a bounded PNG. The renderer cannot choose a path.
export async function exportReport({format,rows,image}={},base=homedir()){
  if(!['csv','json','png'].includes(format))throw Error('不支持的格式');
  let content;
  if(format==='png'){
    if(typeof image!=='string'||image.length>3000000)throw Error('图片过大');
    content=Buffer.from(image,'base64');
    if(content.length<32||content.toString('hex',0,8)!=='89504e470d0a1a0a'||
       content.toString('ascii',12,16)!=='IHDR'||content.toString('hex',content.length-8)!=='49454e44ae426082')throw Error('图片格式不符');
  }else{
    if(!Array.isArray(rows)||!rows.length||rows.length>4000||rows.some(r=>!Array.isArray(r)||r.length!==8||
       typeof r[0]!=='string'||!/^\d{4}-\d\d-\d\d$/.test(r[0])||!r.slice(1).every(x=>Number.isSafeInteger(x)&&x>=0)))throw Error('统计数据格式不符');
    const header=['日期','Token','消息','有缓存记录的输入','缓存命中','未命中','完成轮数','活跃秒数'];
    content=format==='json'?JSON.stringify(rows.map(row=>Object.fromEntries(header.map((k,i)=>[k,row[i]]))),null,2):
      '\uFEFF'+[header,...rows].map(r=>r.join(',')).join('\r\n')+'\r\n';
  }
  const folder=join(base,'Downloads','Codex-Usage');
  await mkdir(folder,{recursive:true});
  const name='Codex-'+new Date().toISOString().slice(0,10)+'-'+randomUUID().slice(0,8)+'.'+format;
  await writeFile(join(folder,name),content,{flag:'wx'});
  return {name};
}
