// Read-only views of the same local calendar. No conversation contents are retained.
function xiDate(d,n){return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n,12)}
function xiPeriod(data,kind,offset=0,now=new Date()){
 let start,end;
 if(kind==='month'){
   start=new Date(now.getFullYear(),now.getMonth()+offset,1,12);
   end=new Date(start.getFullYear(),start.getMonth()+1,0,12);
 }else if(kind==='week'){
   start=xiDate(now,offset*7-(now.getDay()+6)%7);end=xiDate(start,6);
 }else if(kind==='30'){
   end=xiDate(now,offset*30);start=xiDate(end,-29);
 }else start=end=xiDate(now,offset);
 const table=new Map(),models=new Map();
 for(let d=start;d<=end&&day(d)<=day(now);d=xiDate(d,1)){
   const key=day(d);
   table.set(key,[key,0,0,0,0,0,...(data.days?.[key]||[0,0])]);
 }
 for(const group of data.groups)for(const [d,m,n,t,i,c] of group[3]){
   const r=table.get(d);if(!r)continue;
   r[1]+=t;r[2]+=n;r[3]+=i;r[4]+=c;r[5]+=i-c;
   if(t)models.set(m,(models.get(m)||0)+t);
 }
 const rows=[...table.values()],sum=i=>rows.reduce((n,r)=>n+r[i],0),input=sum(3);
 const range=rows.length>1?rows[0][0]+' 至 '+rows.at(-1)[0]:rows[0]?.[0]||'';
 return {rows,range,tok:sum(1),messages:sum(2),cache:input?sum(4)/input:null,hits:sum(4),miss:sum(5),
   completed:sum(6),seconds:sum(7),model:[...models].sort((a,b)=>b[1]-a[1])[0]?.[0]||'—'};
}
function xiElapsed(s){return s<60?Math.round(s)+' 秒':(s>=3600?Math.floor(s/3600)+' 小时 ':'')+Math.floor(s%3600/60)+' 分'}
function xiChange(a,b){return b?(a>b?'↑ ':a<b?'↓ ':'持平 ')+pct(Math.abs(a-b)/b):a?'上期无用量':'—'}
function xiYesterday(data){
 const r=xiPeriod(data,'day',-1),before=xiPeriod(data,'day',-2);
 return {date:r.range,text:r.tok||r.completed?[
   '完成 '+r.completed+' 轮 · 活跃 '+xiElapsed(r.seconds),compact(r.tok)+' Token · '+xiChange(r.tok,before.tok),
   '缓存命中 '+pct(r.cache),'常用 '+r.model].join('\n'):''};
}
function xiBtn(parent,text,fn,chosen=false){
 const b=el('button',chosen?'on':'',text,parent);b.type='button';b.onclick=fn;
 return b;
}
function xiGraph(root,rows){
 const label=el('div','trend-label','',root);
 const graph=el('div','trend','',root);
 const max=Math.max(...rows.map(r=>r[1]),1);
 for(const [d,t,,i,c] of rows){
   const info=d+' · '+exact(t)+' Token · 命中 '+pct(i?c/i:null);
   const b=xiBtn(graph,'',()=>label.textContent=info);
   b.title=info;b.setAttribute('aria-label',info);
   b.onmouseenter=b.onfocus=b.onclick;
   const col=el('i','','',b);col.style.height=(100*t/max)+'%';
   if(i){const dot=el('span','','',b);dot.style.bottom=(100*c/i)+'%'}
   label.textContent=info;
 }
 el('small','','柱高为每日 Token，圆点为缓存命中率（0–100%）',root);
}
function xiReportImage(r,title,comparison){
 const canvas=document.createElement('canvas');canvas.width=900;canvas.height=615+r.rows.length*39;
 const p=canvas.getContext('2d'),grad=p.createLinearGradient(0,0,900,600);
 grad.addColorStop(0,'#192640');grad.addColorStop(1,'#10131e');p.fillStyle=grad;p.fillRect(0,0,900,canvas.height);
 function text(s,x,y,size=19,color='#d6e3fc',weight=400,max=790){
   p.fillStyle=color;p.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';p.fillText(s,x,y,max)
 }
 text('CODEX    /    '+title,54,68,25,'#9ab8ff',600);text(r.range,550,68,20,'#adbcd6');
 text(exact(r.tok)+' Token',54,150,49,'#fff',650);text(comparison,55,191,20);
 text('缓存命中 '+pct(r.cache)+'      完成 '+r.completed+' 轮      活跃 '+xiElapsed(r.seconds),55,242,22);
 text('常用模型  '+r.model+'    ·    命中 '+exact(r.hits)+'    ·    未命中 '+exact(r.miss),55,283,19,'#b6c5db');
 const step=790/r.rows.length,max=Math.max(...r.rows.map(row=>row[1]),1);
 r.rows.forEach((row,i)=>{p.fillStyle='#86b7ff';const h=Math.max(2,row[1]/max*116);
   p.fillRect(55+step*i,452-h,Math.min(65,step*.78),h)});
 ['日期','Token','消息','命中率','完成轮数'].forEach((v,i)=>text(v,[55,255,497,610,763][i],519,18,'#89b7ff'));
 r.rows.forEach(([d,t,n,input,c,,tasks],i)=>{
   [d,exact(t),exact(n),pct(input?c/input:null),tasks].forEach((v,k)=>text(String(v),[55,255,497,610,763][k],559+i*39,19));
 });
 text('仅统计有日期的本机用量    ·    活跃时长按已完成主会话的重叠时段合并',55,canvas.height-38,17,'#90a6c8');
 return canvas.toDataURL('image/png').split(',')[1];
}
// Display exact local calendar boundaries; never project an unfinished period.
function xiCompare(data,kind,offset=0,now=new Date()){
 const period=xiPeriod(data,kind,offset,now);
 const same=kind==='week'?52:kind==='day'?7:12;
 const periodAt=(back)=>xiPeriod(data,kind,offset-back,now);
 const sum=rows=>rows.reduce((s,r)=>s+r[1],0);
 function compare(base){
   const n=Math.min(period.rows.length,base.rows.length);
   const current=period.rows.slice(0,n),prior=base.rows.slice(0,n);
   const range=a=>a.length===1?a[0][0]:a[0][0]+' 至 '+a.at(-1)[0];
   const cut=!offset&&n===period.rows.length&&Array.isArray(data.hours)?now.getHours():24;
   function aligned(rows){
     if(cut===24)return sum(rows);
     const date=rows.at(-1)[0];
     let value=sum(rows.slice(0,-1));
     for(const [g,r,h,t] of data.hours)if(h<cut&&data.groups[g]?.[3]?.[r]?.[0]===date)value+=t;
     return value;
   }
   const value=aligned(current),priorValue=aligned(prior);
   return {value,base:priorValue,range:range(current),prior:range(prior),cut,
     first:prior[0][0],last:prior.at(-1)[0],
     change:priorValue?xiChange(value,priorValue):cut===0&&n===1?'暂无完整小时':'暂无对比基准',n};
 }
 return {period,previous:compare(periodAt(1)),year:compare(periodAt(same))};
}
function xiTrendSeries(data,kind,offset=0,now=new Date()){
 const count=kind==='week'?8:kind==='day'?14:12;
 return Array.from({length:count},(_,i)=>{
   const step=offset+i+1-count;
   const {period,previous,year}=xiCompare(data,kind,step,now);
   return {step,period,previous,year};
 });
}
function xiDataSave(parent,ctx,kind,rows,label){
 const actions=el('div','actions data-save','',parent);
 const title=label||({models:'模型对比',speeds:'速度采样',periods:'周期趋势',hours:'按小时统计'})[kind];
 const status=el('small','','',actions);
 const caption=()=>{status.textContent='导出'+title+' · '+rows.length+' 条'};
 caption();
 status.setAttribute('role','status');
 for(const format of ['csv','json']){
   const b=xiBtn(actions,format.toUpperCase(),async()=>{
     if(b.disabled)return;
     b.disabled=true;status.textContent='正在导出…';
     try{
       const snapshot=rows.slice();
       const result=await ctx.backend.call('saveReport',{kind,format,rows:snapshot},{timeout:12000});
       status.textContent='已保存 '+snapshot.length+' 条至 Downloads / Codex-Usage / '+result.name;
     }catch{status.textContent='未能保存，请检查数据和下载目录权限'}
     finally{b.disabled=false}
   });
   b.disabled=!rows.length;
 }
 return caption;
}
function xiTrendPanel(card,data,ctx,prefs,refresh){
 const {period:kind,offset}=prefs, weekly=kind==='week',daily=kind==='day';
 const periods=xiTrendSeries(data,kind,offset,prefs.now);
 const previous=prefs.reference!=='year';
 const ref=previous?'previous':'year',name=previous?'上期':daily?'上周同日':weekly?'52 周前':'去年同月';
 const head=el('div','trendhead','',card);
 el('b','',daily?'近 14 天用量':weekly?'近 8 周用量':'近 12 个月用量',head);
 const nav=el('nav','','',head);
 for(const [k,title] of [['previous',daily?'较昨日':'较上期'],['year',daily?'较上周同日':weekly?'较 52 周前':'较去年同月']])
   xiBtn(nav,title,()=>{prefs.reference=k;refresh()},k===ref);
 const read=el('div','trend-label period-caption','',card);
 const grid=el('div','periods','',card);
 const high=Math.max(1,...periods.flatMap(v=>[v[ref].value,v[ref].base]));
 const select=i=>{
   const v=periods[i],base=v[ref];
   read.textContent=v.period.range+' · '+exact(base.value)+' / '+exact(base.base)+' Token · '+name+' '+base.change;
   read.title=base.range+'（'+exact(base.value)+'） 对比 '+base.prior+'（'+exact(base.base)+'）';
 };
 periods.forEach((v,i)=>{
   const r=v.period,base=v[ref];
   const b=xiBtn(grid,'',()=>{prefs.offset=v.step;refresh()},v.step===offset);
   b.onmouseenter=b.onfocus=()=>select(i);
   b.title=base.range+' · '+exact(base.value)+' Token\n'+name+' '+base.prior+' · '+exact(base.base)+' Token\n'+
     (base.cut<24?'末日比较至 '+base.cut+':00 · ':'')+'点击查看这期报告';
   b.setAttribute('aria-label',b.title);
   b.onkeydown=e=>{
     const j={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:periods.length-1}[e.key];
     if(j!=null){e.preventDefault();grid.children[Math.max(0,Math.min(periods.length-1,j))]?.focus()}
   };
   const bars=el('span','','',b);
   for(const n of [base.value,base.base])el('i','','',bars).style.height=(n?Math.max(2,n/high*100):0)+'%';
   const start=r.rows[0][0];
   el('small','',daily?start.slice(8):weekly?start.slice(5).replace('-','/'):String(+start.slice(5,7))+'月',b);
 });
 grid.onmouseleave=()=>select(periods.length-1);
 select(periods.length-1);
 const selected=periods.at(-1)[ref];
 const note=el('div','report-note','实色为各期对比用量，浅色为'+name+'。点击柱组查看该期。',card);
 note.append(' 对比基准 '+selected.prior+' · '+exact(selected.base)+' Token。');
 if(!daily)note.append(' 两期各取前 '+selected.n+' 天。');
 if(selected.cut<24)note.append(' 两期末日比较到 '+selected.cut+':00，总量包含当前小时。');
 xiDataSave(card,ctx,'periods',periods.map(({period:p,previous:a,year:b})=>[
   p.rows[0][0],p.rows.at(-1)[0],p.tok,p.messages,a.n,a.value,a.base,b.n,b.value,b.base,
   a.first,a.last,a.cut,b.first,b.last,b.cut]));
}
function xiModelRows(data,project,archive,cutoff,today){
 const entries=new Map();
 for(const [p,a,,rows] of data.groups){
   if((!archive&&a)||(project&&p!==project))continue;
   for(const [d,m,,tok,known,hit,output,measured,ms,samples] of rows){
     if(d<cutoff||d>today||!tok)continue;
     const r=entries.get(m)||[m,0,null,0,0,0,0,0,null,null];
     r[1]+=tok;
     if(output!=null&&d)r[2]=(r[2]||0)+output;
     r[3]+=known;r[4]+=hit;r[5]+=measured||0;r[6]+=ms||0;r[7]+=samples||0;
     entries.set(m,r);
   }
 }
 for(const r of entries.values()){
   if(r[6])r[8]=+(r[5]*1000/r[6]).toFixed(2);
   if(r[3])r[9]=+(r[4]*100/r[3]).toFixed(2);
 }
 return [...entries.values()];
}
function xiModels(card,data,ctx,project,archive,cutoff,today,prefs,refresh){
 const rows=xiModelRows(data,project,archive,cutoff,today);
 if(!rows.length){el('p','','暂无记录',card);return}
 const total=rows.reduce((s,r)=>s+r[1],0);
 const head=el('div','row','',card);el('b','','模型效率对比',head);
 const sort=prefs.sort||1,nav=el('nav','','',head);
 for(const [i,s] of [[1,'用量'],[8,'速度'],[9,'命中率']])
    xiBtn(nav,s,()=>{prefs.sort=i;refresh()},sort===i);
 rows.sort((a,b)=>(b[sort]??-1)-(a[sort]??-1)||b[1]-a[1]);
 const max=Math.max(...rows.map(r=>r[8]||0),1);
 const weighted=rows.reduce((a,r)=>[a[0]+r[3],a[1]+r[4],a[2]+r[5],a[3]+r[6]],[0,0,0,0]);
 const baseline=weighted[3]?weighted[2]*1000/weighted[3]:null;
 const hitRate=weighted[0]?weighted[1]/weighted[0]:null;
 el('div','model-baseline','加权平均 '+(baseline==null?'—':baseline.toFixed(1)+' tok/s')+'　整体命中 '+pct(hitRate)+'　共 '+rows.length+' 个模型',card);
 for(const [model,tok,out,known,hit,measured,ms,n,speed,cache] of rows){
   const block=el('div','model-item','',card),line=el('div','trendhead','',block);
   el('b','',model,line).title=model;
   el('b','',speed==null?'暂无速度':speed.toFixed(1)+' tok/s',line);
   const meters=el('div','model-bars','',block);
   for(const [name,ratio,value] of [['速度',speed==null?null:speed/max,speed==null||!baseline?'—':(speed/baseline).toFixed(2)+'× 均速'],
       ['命中',cache==null?null:cache/100,cache==null?'—':cache.toFixed(1)+'%']]){
     const cell=el('div','','',meters);
     el('span','',name,cell);
     const bar=el('div','model-meter','',cell);
     el('i','','',bar).style.width=(ratio??0)*100+'%';
     el('span','',value,cell);
   }
   el('div','model-numbers',compact(tok)+' Token · 占 '+pct(tok/total)+' · 输出 '+compact(out)+' · 未命中 '+(known?compact(known-hit):'—')+' · '+n+' 次采样',block);
   block.title='总量 '+exact(tok)+' · 命中 '+exact(hit)+' / '+exact(known)+' · 有效输出 '+exact(measured)+' / '+(ms/1000).toFixed(2)+' 秒';
 }
 el('div','report-note','速度条相对最快模型，倍数相对加权均速。命中条按 0–100% 显示。速度以采样输出除以采样时长，包含工具等待。',card);
 xiDataSave(card,ctx,'models',rows.map(r=>[...r,r[3]?r[3]-r[4]:null,
   +(100*r[1]/total).toFixed(2),r[8]!=null&&baseline?+(r[8]/baseline).toFixed(3):null]));
}
function xiSpeeds(parent,ctx,points){
 const head=el('div','trendhead speed-head','',parent);
 el('b','','输出速度',head);
 if(!points.length){
   el('small','','暂无有效输出采样',head);
   parent.appendRate=point=>{
     const wrapper=document.createElement('div');head.replaceWith(wrapper);
     xiSpeeds(wrapper,ctx,[point]);parent.appendRate=wrapper.appendRate;
   };
   return;
 }
 const rate=([ts,start,out,span,delta])=>[ts,start,out,span,delta,+(out*1000/(ts-start)).toFixed(2),span?+(delta*1000/span).toFixed(2):null];
 const history=points.slice(-600).map(rate),rows=history.slice();
 const nav=el('nav','','',head);
 const tools=el('div','trendhead speed-tools','',parent);
 const range=el('nav','','',tools),summary=el('span','','',tools);
 const scale=el('div','speed-scale','',parent);
 const caption=el('div','speed-label','',parent);
 const chart=el('div','speed-chart','',parent);
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');chart.appendChild(svg);
 svg.setAttribute('viewBox','0 0 500 90');svg.setAttribute('preserveAspectRatio','none');
 const cursor=el('i','','',chart);
 chart.tabIndex=0;chart.setAttribute('aria-label','输出速度曲线，按左右键查看采样点');
 const X=i=>rows.length===1?250:5+490*i/(rows.length-1);
 let idx=rows.length-1,selected=0,limit=0;
 const at=()=>{const r=rows[idx];cursor.style.left=X(idx)/5+'%';
   caption.textContent=new Date(r[0]).toLocaleString('zh-CN')+' · 平均 '+r[5].toFixed(1)+' · 瞬时 '+(r[6]==null?'—':r[6].toFixed(1))+' tok/s';
 };
 function plot(kind){
   selected=kind;
   svg.replaceChildren();
   const cols=kind===0?[5,6]:[kind],max=Math.max(1,...rows.flatMap(r=>cols.map(k=>r[k]||0)));
   for(const col of cols){
     let path='';
     rows.forEach((r,i)=>{
       if(r[col]==null)return;
       const start=!i||rows[i-1][1]!==r[1]||rows[i-1][col]==null;
       const x=X(i),y=84-78*r[col]/max;
       path+=(start?'M':'L')+x.toFixed(2)+' '+y.toFixed(2)+' ';
       if(start)path+='h0.1 ';
     });
     const line=document.createElementNS(ns,'path');line.setAttribute('d',path);
     line.setAttribute('stroke',col===5?'var(--accent)':'var(--instant)');
     svg.appendChild(line);
   }
   chart.title='纵轴 0–'+max.toFixed(1)+' tok/s · 按采样先后排列，换轮断开';
   const values=rows.map(r=>r[6]).filter(Number.isFinite).sort((a,b)=>a-b);
   const mid=Math.floor(values.length/2);
   const median=values.length?(values[mid]+values[Math.floor((values.length-1)/2)])/2:null;
   summary.textContent='瞬时中位 '+(median==null?'—':median.toFixed(1))+' · 峰值 '+(values.length?values.at(-1).toFixed(1):'—')+' tok/s';
   scale.textContent='0 – '+max.toFixed(1)+' tok/s';
   [...nav.children].forEach((b,i)=>b.classList.toggle('on',[0,5,6][i]===kind));
 }
 for(const [k,s] of [[0,'双线'],[5,'平均'],[6,'瞬时']])xiBtn(nav,s,()=>plot(k));
 const select=i=>{idx=Math.max(0,Math.min(rows.length-1,i));at()};
 chart.onpointermove=e=>{const b=chart.getBoundingClientRect();if(b.width)select(Math.round(((e.clientX-b.left)/b.width*500-5)/490*(rows.length-1)))};
 chart.onkeydown=e=>{
   const next={ArrowLeft:idx-1,ArrowRight:idx+1,Home:0,End:rows.length-1}[e.key];
   if(next!=null){e.preventDefault();select(next)}
 };
 plot(0);at();
 const note=el('div','report-note','',parent);
 const describe=()=>{note.textContent='显示 '+rows.length+' 次输出采样 · 平均从本轮开始计算，瞬时取相邻采样差值。含工具等待，跨轮断开。'};
 describe();
 const captionCount=xiDataSave(parent,ctx,'speeds',rows);
 function windowRows(follow=true){
   const prev=rows[idx];
   const scope=limit===-1?history.filter(r=>r[1]===history.at(-1)[1]):history.slice(-limit);
   rows.splice(0,rows.length,...scope);
   plot(selected);select(follow?rows.length-1:Math.max(0,rows.indexOf(prev)));describe();captionCount();
   [...range.children].forEach((b,i)=>b.classList.toggle('on',[0,100,30,-1][i]===limit));
 }
 for(const [n,text] of [[0,'全部'],[100,'近 100'],[30,'近 30'],[-1,'最近一轮']])
   xiBtn(range,text,()=>{limit=n;windowRows()},n===limit);
 parent.appendRate=point=>{
   const last=history.at(-1);
   if(point[0]<=last[0]||point[1]===last[1]&&point[2]<=last[2])return;
   const follow=idx===rows.length-1;
   history.push(rate(point));
   if(history.length>600)history.shift();
   windowRows(follow||point[1]!==last[1]&&limit===-1);
 };
}
function xiReports(card,data,ctx,prefs,refresh){
 prefs.now=new Date();
 const filter=el('div','actions','',card);
 const periods=[['day','日报'],['week','周报'],['month','月报'],['30','近 30 天']];
 for(const [k,name] of periods)xiBtn(filter,name,()=>{prefs.period=k;prefs.offset=0;refresh()},prefs.period===k);
 xiBtn(filter,'上一期',()=>{prefs.offset--;refresh()});
 xiBtn(filter,'下一期',()=>{prefs.offset++;refresh()}).disabled=prefs.offset>=0;
 const {period,offset}=prefs, multi=period!=='30';
 const compared=xiCompare(data,period,offset,prefs.now),r=compared.period;
 const annual=multi&&prefs.reference==='year';
 const same=annual?compared.year:compared.previous;
 const ref=annual?(period==='day'?'上周同日':period==='week'?'52 周前':'去年同月'):'上一期';
 const title=periods.find(([k])=>k===period)[1],comparison=same.base?'较'+ref+' '+same.change:same.change;
 if(offset)xiBtn(filter,'本期',()=>{prefs.offset=0;refresh()});
 const line=el('div','row report-title','',card);
 el('b','',r.range,line);el('span','',comparison,line).title=same.range+' 对比 '+same.prior+' · '+exact(same.value)+' / '+exact(same.base)+' Token';
 const grid=el('div','grid report-grid','',card);
 for(const [label,value,hint] of [['Token 总量',compact(r.tok),exact(r.messages)+' 条消息'],['缓存命中率',pct(r.cache),'命中 '+compact(r.hits)+' · 未命中 '+compact(r.miss)],
   ['完成 '+r.completed+' 轮',xiElapsed(r.seconds),r.model]]){
   const tile=el('div','tile','',grid);tile.title=hint;
   el('small','',label,tile);el('strong','',value,tile);el('small','',hint,tile);
 }
 if(multi){
   xiTrendPanel(card,data,ctx,prefs,refresh);
   if(period!=='day')el('b','daily-split','本期每日明细',card);
 }
 if(!multi&&same.cut<24)el('div','report-note','环比两期末日均截止 '+same.cut+':00。总量包含当前小时。',card);
 if(r.rows.length>1)xiGraph(card,r.rows);
 else el('p','','缓存命中 '+exact(r.hits)+' · 未命中 '+exact(r.miss)+' 输入 Token',card);
 const foot=el('div','actions','',card),status=el('div','report-status','',card);
 el('small','','保存到下载文件夹',foot);
 for(const [fmt,label] of [['csv','CSV'],['json','JSON'],['png','长图']]){
   const button=xiBtn(foot,label,async()=>{
     if(button.disabled)return;
     button.disabled=true;status.textContent='正在生成…';
     try{
       const caption=comparison+' · 基准 '+same.prior+(same.cut<24?' · 两期末日截至 '+same.cut+':00':'');
       const result=await ctx.backend.call('saveReport',fmt==='png'?{format:fmt,image:xiReportImage(r,title,caption)}:{format:fmt,rows:r.rows});
       status.textContent='已保存到 Downloads / Codex-Usage / '+result.name;
     }catch{status.textContent='保存失败，请检查下载目录权限后重试'}
     finally{button.disabled=false}
   });
 }
 el('div','report-note','本机全部项目 · 含归档和子代理用量。活跃时长只合并已完成主会话的工作时段，跨日拆分。',card);
}
function xiCurve(parent,points){
 if(!points.length){el('small','','暂无上下文记录',parent);return}
 const chart=el('div','context-chart','',parent);
 const caption=el('div','trend-label','',parent);
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 500 90');svg.setAttribute('preserveAspectRatio','none');chart.appendChild(svg);
 const xy=(p,i)=>[4+492*i/Math.max(1,points.length-1),84-78*Math.min(1,p[1]/p[2])];
 const line=document.createElementNS(ns,'polyline');
 line.setAttribute('points',points.map((p,i)=>xy(p,i).join(',')).join(' '));svg.appendChild(line);
 const cursor=el('i','','',chart);
 let index=points.length-1;
 function select(i){
   index=Math.max(0,Math.min(i,points.length-1));
   const p=points[index];cursor.style.left=xy(p,index)[0]/5+'%';
   caption.textContent=new Date(p[0]).toLocaleString('zh-CN')+' · '+exact(p[1])+' / '+exact(p[2])+' · '+pct(p[1]/p[2])+(p[3]?' · 压缩后':'');
 }
 chart.tabIndex=0;chart.setAttribute('aria-label','按左右键查看各次上下文记录');
 chart.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();select(index+(e.key==='ArrowLeft'?-1:1))}};
 chart.onpointermove=e=>{const b=chart.getBoundingClientRect();select(Math.round(((e.clientX-b.left)/b.width*500-4)/492*(points.length-1)))};
 for(const [i,p] of points.entries())if(p[3]){
   const mark=el('b','','',chart);mark.style.left=xy(p,i)[0]/5+'%';
   const before=points[i-1];mark.title='压缩前 '+exact(before?.[1])+' → 压缩后 '+exact(p[1]);
 }
 select(index);
 const cuts=points.map((p,i)=>p[3]?i:-1).filter(i=>i>0);
 const last=cuts.at(-1);
 el('small','',last?'最近一次压缩前后 '+exact(points[last-1][1])+' → '+exact(points[last][1])+' Token':'上下文占用估算 · 按采样先后排列',parent);
}
async function xiHistory(parent,ctx,key,date,rateFirst=false){
 parent.textContent='正在读取本机记录…';
 try{
   const {turns,points,count,speeds=[]}=await ctx.backend.call('history',{key,date},{timeout:12000});
   parent.replaceChildren();
   if(rateFirst)xiSpeeds(parent,ctx,speeds);
   xiCurve(parent,points);
   if(!rateFirst)xiSpeeds(parent,ctx,speeds);
   if(date){
     el('div','report-note',count+' 条记录 · 仅计当天新增 Token，开始时间和耗时按整轮显示。',parent);
     const draw=(values,heading=false)=>{
       const r=el('div','turn-row'+(heading?' turn-head':''),'',parent);
       for(const v of values)el('span','',v,r).title=v;
     };
     draw(['开始时间','整轮耗时','当日 Token'],true);
     for(const [at,ms,tok,,,state] of turns){
       const time=new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
       draw([time+(state==='interrupted'?' · 中止':''),state==='unassigned'?'未归属':ms==null?'未结束':xiElapsed(ms/1000),exact(tok)]);
     }
     return;
   }
   const summary=el('div','report-note','最近 '+points.length+' 个上下文采样 · 共 '+count+' 轮，显示最近 '+turns.length+' 轮。额度为账户快照下降的百分点，可能包含并行任务。缺少记录或跨周期显示 —。',parent);
   summary.title='时间与用量来自本机日志';
   const columns=['开始时间','耗时','Token','5 小时','每周'];
   const draw=(cols,kind='')=>{
     const row=el('div','turn-row '+kind,'',parent);for(const col of cols)el('span','',col,row).title=String(col);return row;
   };
   draw(columns,'turn-head');
   const fmt=x=>Number.isFinite(x)?x+'':'—';
   for(const [at,ms,tok,a,b,state] of turns){
     const label=new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
     const row=draw([label,ms==null?'未结束':xiElapsed(ms/1000),exact(tok),fmt(a),fmt(b)]);
     if(state==='interrupted')row.firstChild.textContent+=' · 中止';
   }
 }catch{parent.textContent='暂时无法读取该对话的记录，请刷新后重试。'}
}
function xiRanking(card,data,ctx,prefs,refresh,project,archive,cutoff){
 const toolbar=el('div','actions','',card);
 ['对话','项目','模型'].forEach((s,i)=>xiBtn(toolbar,s,()=>{prefs.rank=i;prefs.detail=null;refresh()},prefs.rank===i));
 if(prefs.detail){
   const {key,name}=prefs.detail;
   xiBtn(toolbar,'返回榜单',()=>{prefs.detail=null;refresh()});
   el('b','',name+' · 全部轮次',card);
   xiHistory(el('div','thread-insight','',card),ctx,key);return;
 }
 const values=new Map();
 data.groups.forEach(([p,a,child,rows],idx)=>{
   if((project&&p!==project)||(!archive&&a))return;
   const key=data.keys?.[idx];
   for(const [d,m,,tok] of rows){
     if(d<cutoff||!tok)continue;
     const label=prefs.rank===0?idx:prefs.rank===1?p:m;
     const name=prefs.rank===0?p+' · '+(child?'子代理':'对话')+' '+(key?.slice(-6)||idx+1)+(a?' · 归档':''):label;
     const v=values.get(label)||{name,tokens:0,key};v.tokens+=tok;values.set(label,v);
   }
 });
 const sorted=[...values.values()].sort((a,b)=>b.tokens-a.tokens);
 if(!sorted.length)el('p','','当前筛选暂无用量',card);
 if(!prefs.rank&&sorted.length)el('small','','选择对话查看单轮历史与上下文曲线。对话使用匿名编号。',card);
 for(const [index,item] of sorted.entries()){
   const row=el(prefs.rank?'div':'button','rank-line','',card);
   row.style.setProperty('--width',item.tokens/sorted[0].tokens*100+'%');
   el('small','',String(index+1).padStart(2,'0'),row);
   el('span','',item.name,row);el('b','',compact(item.tokens)+(prefs.rank?'':'  ›'),row);
   row.title=item.name+' · '+exact(item.tokens)+' Token';
   if(!prefs.rank){
     row.type='button';row.disabled=!item.key;
     row.onclick=()=>{prefs.detail=item;refresh()};
   }
 }
}
