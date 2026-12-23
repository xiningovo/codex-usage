// Private stdin/stdout pipes only. No network listener or shell commands.
import {exportReport} from './export.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

const script = fileURLToPath(new URL('./worker.py', import.meta.url));
const manifest=new URL('../codexpp.json',import.meta.url);
const {version}=JSON.parse(readFileSync(manifest,'utf8'));
const python = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'),
  'Programs', 'Python', 'Python311', 'python.exe');

function createReader(storage) {
  let worker, idle;
  const queue = [];
  function end(proc) {
    if (worker !== proc) return;
    worker = null;
    clearTimeout(idle);
    for (const entry of queue.splice(0)) {
      clearTimeout(entry.timer);
      entry.reject(new Error('本机用量暂不可用'));
    }
    proc.stdin.end();
  }
  function start() {
    if (!existsSync(python)) throw new Error('需要本机 Python 3.11');
    const proc = spawn(python, ['-I', '-B', '-u', script], {
      stdio: ['pipe','pipe','ignore'], shell: false, windowsHide: true,
      env: {...Object.fromEntries(['SYSTEMROOT','WINDIR','USERPROFILE','LOCALAPPDATA','TEMP','TMP','CODEX_HOME']
        .filter(k => process.env[k]).map(k => [k,process.env[k]])),...(storage?{XI_USAGE_STORAGE:storage}:{})}
    });
    worker = proc;
    proc.on('error', () => end(proc));
    proc.stdin.on('error', () => end(proc));
    proc.once('close', () => end(proc));
    createInterface({input:proc.stdout}).on('line', line => {
      if (proc !== worker) return;
      const item = queue.shift();
      if (!item) return end(proc);
      clearTimeout(item.timer);
      try {
        const result = JSON.parse(line);
        if (result.error) throw new Error();
        item.resolve(result);
      } catch { item.reject(new Error('本机统计读取失败')); }
      if (!queue.length) idle = setTimeout(() => end(proc), 45000);
    });
    return proc;
  }
  let invalidate=false;
  async function read({id = '', home = false, detail=false,date,rebuild=false} = {}) {
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{0,100}$/.test(id) || queue.length >= 6)
        throw new Error('无效的用量请求');
      clearTimeout(idle);
      const proc = worker || start();
      if(invalidate){invalidate=false;rebuild=true}
      return new Promise((resolve,reject) => {
        const timer = setTimeout(() => {end(proc); proc.kill();}, rebuild?45000:16000);
        queue.push({resolve,reject,timer});
        proc.stdin.write(JSON.stringify({id,home:!!home && !id,detail:detail===true,date,rebuild})+'\n');
      });
  }
  read.invalidate=()=>{invalidate=true};
  return read;
}

export default function localUsage({dataDir} = {}) {
  const readSummary = createReader(dataDir), readBar = createReader();
  const readHistory=createReader();
  let summary = null,rebuildJob=null;
  return {
    async saveReport(args){return exportReport(args)},
    async history({key,date}={}){
      if(!/^[a-f0-9]{16}$/.test(key))throw Error('无效对话');
      if(date!=null&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)))throw Error('无效日期');
      return readHistory({id:key,detail:true,date});
    },
    async rendered({view, width, height, cached, contentMs, visibleMs, anchorMs, navigationMs, freshMs,
                    rates,items,lines,overflowPx,rateChanges,maxShiftPx,prebuilt,dispatchMs,clickSlotMs,clickAnchorMs,clickVisibleMs} = {}) {
      if (!dataDir || !['bar','dashboard','thread-bar','day-today','day-heat'].includes(view)
          || ![width,height].every(x=>Number.isInteger(x)&&x>0&&x<=32768)) return false;
      const record = {version, at:new Date().toISOString(), view, width, height};
      if(view==='thread-bar'){
        if(rates===true)record.rates=true;
        if(Number.isInteger(rateChanges)&&rateChanges>=0&&rateChanges<=5&&Number.isFinite(maxShiftPx)&&maxShiftPx>=0&&maxShiftPx<32768)
          Object.assign(record,{rateChanges,maxShiftPx});
        if([items,lines,overflowPx].every(n=>Number.isInteger(n)&&n>=0)&&items<=7&&lines<=items&&overflowPx<32768)
          Object.assign(record,{items,lines,overflowPx});
      }
      if((view==='dashboard'||view.startsWith('day-')) && typeof cached==='boolean' &&
          [contentMs,visibleMs].every(n=>Number.isSafeInteger(n)&&n>=0)){
        Object.assign(record,{cached,contentMs,visibleMs});
        if(typeof prebuilt==='boolean')record.prebuilt=prebuilt;
        if([dispatchMs,clickSlotMs,clickVisibleMs].every(ms=>Number.isSafeInteger(ms)&&ms>=0)
            && dispatchMs<=clickSlotMs && clickSlotMs<=5000 && clickSlotMs<=clickVisibleMs && clickVisibleMs<15000){
          Object.assign(record,{dispatchMs,clickSlotMs,clickVisibleMs});
          if(Number.isSafeInteger(clickAnchorMs)&&clickAnchorMs>=dispatchMs&&clickAnchorMs<=clickSlotMs)
            record.clickAnchorMs=clickAnchorMs;
        }
        for(const [key,ms] of Object.entries({anchorMs,navigationMs,freshMs})){
          if(Number.isSafeInteger(ms)&&ms>=0&&ms<=120000)record[key]=ms;
        }
      }
      await writeFile(join(dataDir,'rendered-'+view+'.json'),JSON.stringify(record)+'\n','utf8');
      return true;
    },
    async snapshot(args = {}) {
      if (!args.home || args.id) return readBar(args);
      // A full history scan and the selected chat never share a busy pipe.
      if (rebuildJob)return rebuildJob;
      if(args.rebuild===true){
        rebuildJob=Promise.resolve(summary).catch(()=>{}).then(()=>readSummary({home:true,rebuild:true}))
          .then(value=>{readBar.invalidate();readHistory.invalidate();return value})
          .finally(()=>{rebuildJob=null});
        return rebuildJob;
      }
      if (!summary) summary=readSummary({home:true}).finally(()=>{summary=null});
      return summary;
    }
  };
}
