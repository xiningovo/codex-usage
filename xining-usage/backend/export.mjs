import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

// Only bounded, validated statistics. The renderer cannot supply headers or a file path.
const schemas={
 accounts:['本地日期','账号编号','Token','输入Token','有缓存记录的输入','缓存命中','未命中','输出Token','增量笔数','其中历史推断Token'],
 hours:['本地日期','起始小时','Token','输入Token','有缓存记录的输入','缓存命中','未命中','输出Token','增量笔数'],
 calendar:['日期','Token','消息','有缓存记录的输入','缓存命中','未命中','完成轮数','活跃秒数'],
 models:['模型','Token','输出Token','有缓存记录的输入','缓存命中','采样输出Token','采样毫秒','采样数','输出速度tok/s','命中率%','缓存未命中','用量占比%','相对均速倍数'],
 periods:['开始日期','结束日期','Token','消息','环比本期天数','环比本期Token','上期Token','同期本期天数','同期本期Token','历史同期Token',
   '上期开始','上期结束','环比末日截止小时','历史同期开始','历史同期结束','同期末日截止小时'],
 speeds:['时间戳ms','轮次开始ms','本轮累计输出Token','采样间隔ms','新增输出Token','平均tok/s','瞬时tok/s']
};
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
  Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
function valid(kind,value,i){
  if(kind==='hours'||kind==='accounts'){
    if(i===0)return date(value)||kind==='accounts'&&value==='';
    return Number.isSafeInteger(value)&&value>=0&&(i!==1||value<(kind==='hours'?24:5));
  }
  if(kind==='models'&&i===0)return typeof value==='string'&&/^[\p{L}\p{N}_.][\p{L}\p{N} ._/:+@()\[\]-]{0,127}$/u.test(value);
  if((kind==='periods'&&[0,1,10,11,13,14].includes(i))||(kind==='calendar'&&!i))return date(value);
  if(kind==='periods'&&[12,15].includes(i)&&value>24)return false;
  if(value===null)return kind==='models'&&[2,8,9,10,12].includes(i)||kind==='speeds'&&[3,4,6].includes(i);
  const decimal=kind==='models'&&[8,9,11,12].includes(i)||kind==='speeds'&&i>=5;
  return (decimal?Number.isFinite(value):Number.isSafeInteger(value))&&value>=0&&value<=Number.MAX_SAFE_INTEGER;
}
export async function exportReport({format,rows,image,kind='calendar'}={},base=homedir()){
  if(!['csv','json','png'].includes(format))throw Error('不支持的格式');
  let content;
  if(format==='png'){
    if(typeof image!=='string'||image.length>3000000)throw Error('图片过大');
    content=Buffer.from(image,'base64');
    if(content.length<32||content.toString('hex',0,8)!=='89504e470d0a1a0a'||
       content.toString('ascii',12,16)!=='IHDR'||content.toString('hex',content.length-8)!=='49454e44ae426082')throw Error('图片格式不符');
  }else{
    if(typeof kind!=='string'||!Object.hasOwn(schemas,kind))throw Error('不支持的数据类型');
    const header=schemas[kind].slice();
    if(!Array.isArray(rows)||!rows.length||rows.length>(kind==='accounts'?20000:4000)||rows.some(r=>!Array.isArray(r)||
       r.length!==header.length||!header.every((_,i)=>valid(kind,r[i],i))||
       kind==='accounts'&&(r[9]>r[2]||!r[1]&&r[9]!==0)))throw Error('统计数据格式不符');
    if(kind==='accounts'){
      header.push('账号分组');
      rows=rows.map(r=>[...r,r[1]?'账号 '+r[1]:'Other']);
    }
    content=format==='json'?JSON.stringify(rows.map(row=>Object.fromEntries(header.map((k,i)=>[k,row[i]]))),null,2):
      '\uFEFF'+[header,...rows].map(r=>r.join(',')).join('\r\n')+'\r\n';
  }
  const folder=join(base,'Downloads','Codex-Usage');
  await mkdir(folder,{recursive:true});
  const today=new Date(),localMs=+today-today.getTimezoneOffset()*60000;
  const dates=format==='png'||kind==='models'||kind==='speeds'?[]:rows.flatMap(r=>kind==='periods'?r.slice(0,2):[r[0]]).filter(Boolean).sort();
  const span=dates.length?dates[0]+(dates.at(-1)!==dates[0]?'_'+dates.at(-1):''):new Date(localMs).toISOString().slice(0,10);
  const name='Codex-'+(format==='png'?'report':kind)+'-'+span+'-'+randomUUID().slice(0,8)+'.'+format;
  await writeFile(join(folder,name),content,{flag:'wx'});
  return {name};
}
