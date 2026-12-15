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
function xiReports(card,data,ctx,prefs,refresh){
 const filter=el('div','actions','',card);
 const periods=[['day','日报'],['week','周报'],['month','月报'],['30','近 30 天']];
 for(const [k,name] of periods)xiBtn(filter,name,()=>{prefs.period=k;prefs.offset=0;refresh()},prefs.period===k);
 xiBtn(filter,'上一期',()=>{prefs.offset--;refresh()});
 xiBtn(filter,'下一期',()=>{prefs.offset++;refresh()}).disabled=prefs.offset>=0;
 const {period,offset}=prefs,r=xiPeriod(data,period,offset),prior=xiPeriod(data,period,offset-1);
 const title=periods.find(([k])=>k===period)[1],comparison='较上一期 '+xiChange(r.tok,prior.tok);
 const line=el('div','row report-title','',card);
 el('b','',r.range,line);el('span','',comparison,line).title='上期 '+exact(prior.tok)+' Token，当前周期只计至今天';
 const grid=el('div','grid report-grid','',card);
 for(const [label,value,hint] of [['Token 总量',compact(r.tok),exact(r.messages)+' 条消息'],['缓存命中率',pct(r.cache),'命中 '+compact(r.hits)+' · 未命中 '+compact(r.miss)],
   ['完成 '+r.completed+' 轮',xiElapsed(r.seconds),r.model]]){
   const tile=el('div','tile','',grid);tile.title=hint;
   el('small','',label,tile);el('strong','',value,tile);el('small','',hint,tile);
 }
 if(r.rows.length>1)xiGraph(card,r.rows);
 else el('p','','缓存命中 '+exact(r.hits)+' · 未命中 '+exact(r.miss)+' 输入 Token',card);
 const foot=el('div','actions','',card),status=el('div','report-status','',card);
 el('small','','保存到下载文件夹',foot);
 for(const [fmt,label] of [['csv','CSV'],['json','JSON'],['png','长图']]){
   const button=xiBtn(foot,label,async()=>{
     if(button.disabled)return;
     button.disabled=true;status.textContent='正在生成…';
     try{
       const result=await ctx.backend.call('saveReport',fmt==='png'?{format:fmt,image:xiReportImage(r,title,comparison)}:{format:fmt,rows:r.rows});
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
async function xiHistory(parent,ctx,key,date){
 parent.textContent='正在读取本机记录…';
 try{
   const {turns,points,count}=await ctx.backend.call('history',{key,date},{timeout:12000});
   parent.replaceChildren();
   xiCurve(parent,points);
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
