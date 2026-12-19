// Compact hourly rows use group and row offsets from the same in-memory summary.
// Only the local clock is used. No 86400-second arithmetic across DST changes.
const xiHourMetrics=[['Token',0],['输入',1],['输出',4],['命中率',-1]];
const xiClock=h=>String(h).padStart(2,'0')+':00';
const xiHourRange=h=>xiClock(h)+'–'+xiClock(h+1);
const xiHourEmpty=()=>[0,0,0,0,0,0];
function xiHourAdd(a,b){for(let i=0;i<6;i++)a[i]+=b[i];return a}
function xiHourValue(a,metric){
 return metric===-1?(a[2]?a[3]/a[2]:null):a[metric];
}
function xiHourText(value,metric,short=false){
 if(metric===-1)return pct(value);
 return (short?compact:exact)(value)+(short?'':' Token');
}
function xiHourDelta(a,b,metric){
 if(a==null||b==null||metric!==-1&&!b)return '暂无基准';
 if(a===b)return '持平';
 return metric===-1?(a>b?'+':'−')+(Math.abs(a-b)*100).toFixed(1)+' 个百分点':xiChange(a,b);
}
function xiHours(data,{end,days=1,project='',archive=true,role='all',now=new Date()}={}){
 if(!Array.isArray(data?.hours))return null;
 const today=day(now),date=end?new Date(end+'T12:00:00'):xiDate(now,0);
 if(!Number.isFinite(+date)||!Number.isInteger(days)||days<1||days>31)return null;
 const dates=new Map(),series=()=>Array.from({length:24},xiHourEmpty);
 const make=()=>({sum:xiHourEmpty(),aligned:xiHourEmpty(),bars:series(),daily:[],active:0});
 const current=make(),previous=make();
 for(const [block,offset] of [[current,0],[previous,-days]]){
   for(let i=1-days;i<=0;i++){
     const d=xiDate(date,i+offset),key=day(d);
     const item={date:key,weekday:weekdayNames[d.getDay()],sum:xiHourEmpty(),bars:series()};
     block.daily.push(item);dates.set(key,item);
   }
 }
 for(const [g,r,h,t,inp,k,c,out,count] of data.hours){
   const group=data.groups?.[g],row=group?.[3]?.[r];
   if(!row||!row[0]||project&&project!==group[0]||!archive&&group[1])continue;
   if(role==='main'&&group[2]||role==='child'&&!group[2])continue;
   const item=dates.get(row[0]);
   if(!item||!item.bars[h]||row[0]>today||row[0]===today&&h>now.getHours())continue;
   xiHourAdd(item.bars[h],[t,inp,k,c,out,count]);
 }
 const live=day(date)===today,cut=live?now.getHours():24;
 for(const block of [current,previous]){
   for(const [i,item] of block.daily.entries()){
     item.bars.forEach((v,h)=>{
       xiHourAdd(item.sum,v);
       xiHourAdd(block.sum,v);
       xiHourAdd(block.bars[h],v);
       if(v[0])block.active++;
       if(i!==days-1||h<cut)xiHourAdd(block.aligned,v);
     });
   }
   block.range=days===1?block.daily[0].date:block.daily[0].date+' 至 '+block.daily.at(-1).date;
 }
 const rows=[];
 for(const item of current.daily)item.bars.forEach(([t,i,k,c,out,n],h)=>{
   if(item.date<today||item.date===today&&h<=cut)rows.push([item.date,h,t,i,k,c,k-c,out,n]);
 });
 return {current,previous,cut,live,rows,days};
}
function xiHourButtons(parent,choices,value,change,aria){
 const nav=el('nav','hour-choices','',parent);nav.setAttribute('aria-label',aria);
 for(const [key,label] of choices){
   const b=xiBtn(nav,label,()=>change(key),key===value);
   b.setAttribute('aria-pressed',String(key===value));
 }
 return nav;
}
function xiHourChart(parent,stats,prefs={},daily=false){
 const {current,previous,cut,live,days}=stats;
 const metric=prefs.clockMetric??0,values=current.bars.map(v=>xiHourValue(v,metric));
 const before=previous.bars.map(v=>xiHourValue(v,metric));
 const peak=values.reduce((best,v,i)=>v!=null&&v>(values[best]??-1)?i:best,0);
 const max=metric===-1?1:Math.max(1,...values,...before);
 const selected=prefs.clockHour;
 const first=Number.isInteger(selected)&&selected>=0&&selected<24&&(!live||days>1||selected<=cut)?selected:
   current.sum[0]&&values[peak]!=null?peak:live?cut:0;
 const host=el('section','clock-chart'+(daily?' clock-inline':''),'',parent);
 const label=el('div','clock-label','',host);
 const reading=el('b','','',label),prior=el('span','','',label);
 const plot=el('div','clock-bars','',host);
 plot.setAttribute('role','group');plot.setAttribute('aria-label','24 小时分布，左右方向键选择小时');
 const axis=el('div','clock-axis','',host);
 for(const h of [0,6,12,18,24])el('span','',xiClock(h),axis);
 const details=el('div','clock-breakdown','',host);
 const buttons=[],name=days===1?'前一天':'上期';
 const unit=daily&&metric!==0?(xiHourMetrics.find(([,id])=>id===metric)?.[0]||'')+' ':'';
 let pinned=first;
 function select(i,commit=false){
    const b=buttons[i];if(!b||b.disabled)return;
    if(commit){pinned=i;prefs.clockHour=i}
    buttons.forEach((btn,h)=>{
      btn.tabIndex=h===pinned?0:-1;
      btn.toggleAttribute('data-highlight',h===i);
      btn.setAttribute('aria-pressed',String(h===pinned));
    });
    const t=current.bars[i];
    reading.textContent=xiHourRange(i)+'　'+unit+xiHourText(values[i],metric);
    const note=live&&i>=cut?(i===cut?'本小时进行中':'不含今天'):xiHourDelta(values[i],before[i],metric);
    prior.textContent=name+' '+xiHourText(before[i],metric,true)+' · '+note;
    details.textContent='输入 '+compact(t[1])+'　输出 '+compact(t[4])+'　缓存命中 '+pct(t[2]?t[3]/t[2]:null)+'　'+exact(t[5])+' 笔';
    details.title='输入 '+exact(t[1])+' · 输出 '+exact(t[4])+' · 命中 '+exact(t[3])+' / '+exact(t[2])+' 有记录的输入 Token';
 }
 for(let i=0;i<24;i++){
   const b=xiBtn(plot,'',()=>select(i,true));buttons.push(b);
   b.dataset.hour=String(i);
   b.disabled=live&&days===1&&i>cut;
   if(live&&i===cut)b.setAttribute('aria-current','time');
   const label=xiHourRange(i)+' · '+(b.disabled?'尚未到达':xiHourText(values[i],metric))+' · '+name+' '+xiHourText(before[i],metric);
   b.setAttribute('aria-label',label);
   for(const [cls,v] of [['clock-base',before[i]],['clock-value',values[i]]]){
     const bar=el('i',cls,'',b);
     bar.style.height=v>0?Math.max(3,v*100/max)+'%':'0';
   }
   b.onpointerenter=()=>select(i);
   b.onfocus=()=>select(i,true);
   b.onkeydown=e=>{
     const to=e.key==='Home'?0:e.key==='End'?(live&&days===1?cut:23):
        e.key==='ArrowRight'?i+1:e.key==='ArrowLeft'?i-1:null;
     if(to==null)return;
     e.preventDefault();e.stopPropagation();
     if(buttons[to]&&!buttons[to].disabled){select(to,true);buttons[to].focus({preventScroll:true})}
   };
 }
 plot.onpointerleave=()=>select(pinned);
 select(first);
 return host;
}
function xiHourPanel(card,data,ctx,prefs,project,archive,openDay,refresh){
 const days=prefs.clockDays||7,offset=prefs.clockOffset||0,role=prefs.clockRole||'all';
 const today=new Date(),end=day(xiDate(today,-offset*days));
 const metric=prefs.clockMetric??0;
 const toolbar=el('div','clock-tools','',card);
 const change=(key,val)=>{prefs[key]=val;delete prefs.clockHour;refresh()};
 xiHourButtons(toolbar,[[1,'单日'],[7,'7 天'],[30,'30 天']],days,n=>{prefs.clockOffset=0;change('clockDays',n)},'统计时长');
 const controls=el('div','clock-page','',toolbar);
 const prev=xiBtn(controls,'‹',()=>change('clockOffset',offset+1));
 prev.setAttribute('aria-label','前一段');prev.disabled=offset*days>36500;
 const reset=xiBtn(controls,offset?'回到今天':days===1?'今天':'截至今天',()=>change('clockOffset',0));
 reset.disabled=!offset;
 const next=xiBtn(controls,'›',()=>change('clockOffset',offset-1));
 next.setAttribute('aria-label','后一段');next.disabled=!offset;
 const stats=xiHours(data,{end,days,project,archive,role,now:today});
 if(!stats){el('p','report-note','正在读取本机分时记录…',card);return}
 const {current,previous,cut,live}=stats;
 const total=xiHourValue(current.sum,metric);
 const header=el('div','clock-head','',card);
 const left=el('div','','',header);
 el('small','',current.range,left);
 const big=el('strong','',xiHourText(total,metric,true),left);
 big.title=xiHourText(total,metric);
 if(metric!==-1)el('span','',' Token',big);
 const right=el('div','clock-compare','',header);
 const base=xiHourValue(previous.aligned,metric),value=xiHourValue(current.aligned,metric);
 el('b','',live&&days===1&&!cut?'首小时未结束':'较上期 '+xiHourDelta(value,base,metric),right);
 const time=live?(days===1?'均截至 ':'均截至最后一天 ')+xiClock(cut):'完整周期';
 el('small','',time+' · 上期 '+xiHourText(base,metric,true),right);
 right.title='上期 '+previous.range+' · '+time+' · 本期 '+xiHourText(value,metric)+' · 上期 '+xiHourText(base,metric);
 const options=el('div','clock-tools clock-filter','',card);
 xiHourButtons(options,xiHourMetrics.map(([name,id])=>[id,name]),metric,n=>change('clockMetric',n),'统计指标');
 const key=el('div','clock-legend','',options);
 el('i','clock-value','',key);key.append('本期');el('i','clock-base','',key);key.append('上期');
 xiHourChart(card,stats,prefs);
 const summary=exact(current.active)+' 个小时有记录　点选色块查看当日明细';
 const hint=el('div','clock-hint',summary,card);
 const heat=el('div','clock-heat','',card);
 const max=metric===-1?1:Math.max(1,...current.daily.flatMap(item=>item.bars.map(v=>xiHourValue(v,metric))));
 const items=[];
 function info(item,h){
   if(!current.sum[0])return;
   hint.textContent=item.date+' '+xiHourRange(h)+'　'+xiHourText(xiHourValue(item.bars[h],metric),metric);
 }
 for(const item of [...current.daily].reverse()){
    const line=el('div','clock-date','',heat);
    const entry=xiBtn(line,item.date.slice(5).replace('-','/'),()=>visit(entry));
    entry.dataset.clockDate=item.date;entry.setAttribute('aria-haspopup','dialog');
    function visit(cell,hour){
      openDay?.(card.getRootNode(),{date:item.date,project,archive,role,data,cell,hour,metric});
    }
    entry.title=item.date+' '+item.weekday+' · '+xiHourText(xiHourValue(item.sum,metric),metric);
    entry.setAttribute('aria-label',entry.title+'，打开当日明细');
    const buttons=[];items.push(buttons);
    item.bars.forEach((v,h)=>{
      const cell=xiBtn(line,'',()=>visit(cell,h));buttons.push(cell);
      const val=xiHourValue(v,metric);
      cell.disabled=live&&item===current.daily.at(-1)&&h>cut;
      cell.tabIndex=items.length===1&&h===0?0:-1;
      cell.dataset.slot=item.date+'/'+h;
      cell.setAttribute('aria-haspopup','dialog');
      if(!cell.disabled&&val>0)cell.style.setProperty('--heat',Math.ceil(100*(val/max)**.42)+'%');
      if(val===0&&metric===-1)cell.style.setProperty('--heat','10%');
      cell.setAttribute('aria-label',item.date+' '+xiHourRange(h)+' '+(cell.disabled?'尚未到达':xiHourText(val,metric)));
      cell.title=cell.getAttribute('aria-label');
      cell.onpointerenter=()=>{if(!cell.disabled)info(item,h)};
      cell.onfocus=()=>{
        const old=heat.querySelector('[data-slot][tabindex="0"]');if(old)old.tabIndex=-1;
        cell.tabIndex=0;info(item,h);
      };
      cell.onkeydown=e=>{
        const dy={ArrowDown:1,ArrowUp:-1}[e.key]||0,dx={ArrowLeft:-1,ArrowRight:1}[e.key]||0;
        if(!dx&&!dy&&e.key!=='Home'&&e.key!=='End')return;
        e.preventDefault();e.stopPropagation();
        const target=e.key==='Home'?buttons[0]:e.key==='End'?buttons.findLast(b=>!b.disabled):
          items[items.indexOf(buttons)+dy]?.[h+dx];
        if(target&&!target.disabled)target.focus();
      };
    });
 }
 if(!current.sum[0])hint.textContent='所选范围没有分时用量记录';
 else heat.onpointerleave=()=>{
   const focused=heat.getRootNode().activeElement;
   if(heat.contains(focused)&&focused?.dataset.slot)focused.onfocus();
   else hint.textContent=summary;
 };
 xiDataSave(card,ctx,'hours',stats.rows);
 el('div','report-note','按本机时间统计，跳过无时间记录的用量。总量含当前小时，环比只比较已结束的小时。',card);
}
