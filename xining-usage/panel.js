const el=(tag,cls,text,parent)=>{let child=document.createElement(tag);child.className=cls;child.textContent=text;parent.appendChild(child);return child};

const shortNumber=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2});
const fullNumber=new Intl.NumberFormat('zh-CN');
const dailyNumber=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3});
const tinyNumber=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:2});
const weekdayNames=['周日','周一','周二','周三','周四','周五','周六'];
const compact=n=>n==null?'—':shortNumber.format(n);
const pct=n=>n==null?'—':(n*100).toFixed(1)+'%';
const exact=n=>n==null?'—':fullNumber.format(n);
 const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function xiAccountTotals(data,project,archive,cutoff,today,directOnly=false){
 const accept=g=>g&&(!project||g[0]===project)&&(archive||!g[1]);
 const slots=Array.from({length:5},(_,slot)=>({slot,tok:0,out:0,input:0,known:0,hits:0,count:0,estimated:0,days:new Map()}));
 function add(d,i,t,input,known,hits,out,n,source=0){
   if(directOnly&&source===1){i=0;source=0}
   const a=slots[i];if(!a||d<cutoff||d>today||!t)return;
   a.tok+=t;a.out+=out;a.input+=input;a.known+=known;a.hits+=hits;a.count+=n;
   const inferred=source===1?t:0;
   a.estimated+=inferred;
   const row=a.days.get(d)||[d,i,0,0,0,0,0,0,0,0];
   [t,input,known,hits,known-hits,out,n,inferred].forEach((v,j)=>row[j+2]+=v);
   a.days.set(d,row);
 }
 for(const [g,r,...values] of data.accounts||[]){
   const group=data.groups[g],row=group?.[3]?.[r];
   if(accept(group)&&row?.[0])add(row[0],...values);
 }
 if(!cutoff)for(const group of data.groups)if(accept(group)){
   for(const r of group[3])if(!r[0])add('',0,r[3],0,0,0,0,0);
 }
 const total=slots.reduce((n,a)=>n+a.tok,0);
 return {slots,total,assigned:total-slots[0].tok,estimated:slots.reduce((n,a)=>n+a.estimated,0)};
}
function xiAccounts(card,data,ctx,project,archive,cutoff,today,prefs,refresh){
 if(!data.audit||!data.accounts){el('p','','正在核对本机账号记录…',card);return}
 const direct=!!prefs.directOnly;
 const {slots,total,assigned,estimated}=xiAccountTotals(data,project,archive,cutoff,today,direct);
 const head=el('div','trendhead acct-heading','',card);
 el('b','','按账号统计',head);
 el('span','','已匹配 '+pct(total?assigned/total:null)+' · '+exact(total)+' Token',head);
 if(data.audit.ccAvailable||direct){
   const source=el('div','trendhead acct-source','',card);
   const nav=el('nav','','',source);
   for(const [flag,title] of [[false,'含历史推断'],[true,'仅快照']]){
     const button=xiBtn(nav,title,()=>{prefs.directOnly=flag;refresh()},direct===flag);
     button.setAttribute('aria-pressed',String(direct===flag));
   }
   const amount=el('small','','快照 '+compact(assigned-estimated)+' · 历史推断 '+compact(estimated),source);
   amount.title='周额度快照 '+exact(assigned-estimated)+' Token · CC Switch 交叉推断 '+exact(estimated)+' Token';
 }
 const ordered=[...slots.slice(1),slots[0]];
 const label=i=>i?'账号 '+i:'Other';
 const selected=prefs.account??-1;
 const strip=el('div','acct-strip','',card);
 for(const a of ordered){
   const mark=el('i','','',strip);mark.dataset.account=a.slot;
   mark.style.width=(total?a.tok*100/total:0)+'%';
   mark.title=label(a.slot)+' · '+exact(a.tok)+' Token';
 }
 const table=el('div','acct-table','',card);
 const header=el('div','acct-row','',table);
 for(const s of ['账号','Token','占比','输出','命中率'])el('span','',s,header);
 for(const a of ordered){
   const b=xiBtn(table,'',()=>{prefs.account=selected===a.slot?-1:a.slot;refresh()},selected===a.slot);
   b.classList.add('acct-row');b.dataset.account=a.slot;
   b.setAttribute('aria-pressed',String(selected===a.slot));
   const name=el('span','','',b);el('i','','',name);name.append(label(a.slot));
   const percent=pct(total?a.tok/total:null);
   for(const text of [a.tok?compact(a.tok):'—',percent,a.count?compact(a.out):'—',pct(a.known?a.hits/a.known:null)])el('span','',text,b);
   b.title=label(a.slot)+' · '+exact(a.tok)+' Token · 输出 '+exact(a.out)+' · 已缓存 '+exact(a.hits)+' / '+exact(a.known)+' · 点击查看每日明细';
   if(a.slot)b.title+='\n快照 '+exact(a.tok-a.estimated)+' · 历史推断 '+exact(a.estimated);
 }
 const rows=(selected<0?ordered:[slots[selected]]).flatMap(a=>[...a.days.values()]).sort((a,b)=>b[0].localeCompare(a[0])||a[1]-b[1]);
 if(selected>=0){
   const a=slots[selected],line=el('div','trendhead acct-heading','',card);
   el('b','',label(selected)+' · '+exact(a.tok)+' Token',line);
   xiBtn(line,'全部账号',()=>{prefs.account=-1;refresh()});
   const list=el('div','acct-days','',card);
   if(!rows.length)el('small','','该范围没有可核对的记录',list);
   const max=Math.max(1,...rows.map(r=>r[2]));
   for(const [date,,tok,,known,hit,,,,inferred] of rows){
     const item=el('div','acct-day','',list);item.dataset.account=selected;
     if(selected)item.title='快照 '+exact(tok-inferred)+' · 历史推断 '+exact(inferred);
     el('span','',date||'日期未知',item);el('i','','',item).style.width=tok*100/max+'%';
     el('b','',exact(tok),item);el('span','',pct(known?hit/known:null),item);
   }
 }
 el('div','report-note',!data.audit.linked?'缺少四个已绑定账号的周额度快照。全部用量归入 Other。':
   direct?'只按周额度快照匹配。历史推断和其他无法匹配的用量归入 Other。':
   data.audit.ccAvailable?'历史推断用 CC Switch 多次切换与不同 5 小时窗口交叉核对周重置时间。证据不足的用量归入 Other。':
   '未取得可核对的 CC Switch 历史。仅按周额度快照匹配，其余用量归入 Other。',card);
 xiDataSave(card,ctx,'accounts',rows,selected<0?'全部账号每日明细':label(selected)+'每日明细');
}
function xiAudit(card,data,prefs,recalculate,refresh){
 const audit=data.audit;
 const top=el('div','trendhead acct-heading','',card);
 el('b','','本机历史校验',top);
 const button=xiBtn(top,prefs.busy?'正在重算…':'重新计算',async()=>{
   if(prefs.busy||!recalculate)return;
   prefs.busy=true;prefs.status='正在重新读取本机会话，保留上次结果。';refresh();
   try{
     const r=await recalculate();
     prefs.status=r?.state==='ready'?'重算完成，已更新所有统计视图。':'重算失败，已保留上次结果。';
   }catch{prefs.status='重算失败，已保留上次结果。'}
   finally{prefs.busy=false;refresh()}
 });
 button.disabled=!!prefs.busy||!recalculate;button.className='recalculate';
 const status=el('div','report-note',prefs.status||'重新扫描全部项目与归档，清除统计缓存，不改动原始日志。',card);
 status.setAttribute('role','status');
 if(!audit){el('p','','正在读取本机历史…',card);return}
 const {dated,hours,undated,assigned,unassigned}=audit;
 const ok=dated===hours&&dated+undated===data.total&&assigned+unassigned===data.total;
 const roll=el('div','audit-total','',card);
 roll.dataset.ok=String(ok);
 el('b','',ok?'日、小时与账号合计一致':'合计不一致，请重新计算',roll);
 el('small','',new Date(audit.checkedAt).toLocaleString('zh-CN'),roll);
 const group=el('div','audit-lines','',card);
 const entries=[['本机总量',data.total,'含归档与子代理'],['每日合计',dated,'按本地日期汇总'],
   ['小时合计',hours,'仅计有日期的增量'],['缺少日期',undated,'仅计入本机总量'],
   ['周快照匹配',assigned-(audit.ccMatched||0),'按周额度重置时间'],
   ['历史推断',audit.ccMatched||0,'CC Switch 交叉核对'],['Other',unassigned,'缺少记录或无法核对']];
 for(const [label,n,about] of entries){
   const row=el('div','audit-row','',group);el('span','',label,row);el('b','',exact(n),row);el('small','',about,row);
 }
 if(unassigned&&audit.ccAvailable&&Number.isSafeInteger(audit.ccUnresolved)){
   const missing=unassigned-undated-audit.ccUnresolved;
   el('div','audit-issue','Other 明细 · 缺少有效双周期记录 '+exact(missing)+' · 周期无法核对 '+exact(audit.ccUnresolved)+
     (undated?' · 日期未知 '+exact(undated):'')+' Token',card);
 }
 const checks=[['gaps','续接日志缺少前段，仅按已知增量分配日期'],['unreadable','日志不可用，保留索引总量'],
   ['different','索引与日志总量不同，保留较大值。工作中可稍后重算'],['invalid','记录格式异常，已跳过'],['backwards','累计量回退，未重复计入']];
 for(const [key,label] of checks)if(audit[key])el('div','audit-issue',label+' · '+audit[key]+' 条',card);
}
function xiDashboard(root,ctx,appearance,openDay,recalculate){
 const prefs={period:'month',offset:0,rank:0,detail:null};
 const card=el('article','','',root);
 card.setAttribute('aria-label','本机用量统计');
 card.setAttribute('aria-live','off');
 let data=null,tab=0,span=0,archive=true,project='',period='24h',timer=0;
 let waiting=0;
 card.textContent='正在汇总本机用量…';
 const dateTime=ms=>new Date(ms).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function remaining(ms){
   const s=Math.ceil(ms/1000),days=Math.floor(s/86400);
   const clock=[Math.floor(s/3600)%24,Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
   return (days?days+' 天 ':'')+clock;
 }
 function quotaView(btn){
   const grid=el('div','quotas','',card),clocks=[];
   if(!data.limits.length)el('small','','暂无本地额度快照',grid);
   for(const [stamp,minutes,used,reset] of data.limits){
     const box=el('div','quota','',grid);
     const label=minutes===10080?'每周额度':minutes?minutes/60+' 小时额度':'账户额度';
     const left=Math.min(100,Math.max(0,100-used));
     el('div','',label,box);
     const amount=el('strong','','剩余 '+Number(left.toFixed(1))+'%',box);
     const track=el('div','track','',box);
     el('div',left<=10?'urgent':left<=20?'low':'','',track).style.width=left+'%';
     const counter=el('small','','',box);
     el('small','',reset?'重置时间 '+dateTime(reset*1000):'未记录重置时间',box);
     el('small','','快照时间 '+dateTime(Date.parse(stamp)),box);
     clocks.push(()=>{
       if(!reset)return;
       const ms=reset*1000-Date.now();
       if(ms<=0){amount.textContent='等待新快照';track.hidden=true;counter.textContent='原额度周期已结束';return}
       counter.textContent='距重置 '+remaining(ms);
     });
   }
   const tick=()=>clocks.forEach(fn=>fn());
   tick();if(clocks.length)timer=setInterval(tick,1000);
   const head=el('div','trendhead','',card);
   el('b','','本机 Token 活动',head);
   if(!data.hasActivity){el('p','','暂无分时用量记录',card);return}
   const options=el('nav','','',head);
   for(const [k,label] of [['24h','24 小时'],['7d','7 天'],['30d','30 天']])
     btn(options,label,()=>period=k,period===k);
   const values=data.activity[period],step=period==='24h'?3600:86400,end=data.activityUntil;
   const max=Math.max(1,...values),sum=values.reduce((n,v)=>n+v,0);
   el('strong','',sum.toLocaleString('zh-CN')+' Token',card);
   const graph=el('div','activity','',card),axis=el('div','trendhead','',card);
   el('small','',dateTime((end-values.length*step)*1000),axis);
   el('small','',dateTime(end*1000),axis);
   const hint='仅统计有时间明细的记录，'+(step===3600?'每柱 1 小时':'每柱 24 小时');
   const note=el('div','activity-note',hint,card);
   let selected=null;
   values.forEach((v,i)=>{
     const start=end-(values.length-i)*step;
     const label=dateTime(start*1000)+' – '+dateTime((start+step)*1000)+'  ·  '+(v?v.toLocaleString('zh-CN')+' Token':'无用量记录');
     const button=el('button','','',graph);button.type='button';button.setAttribute('aria-label',label);
     const mark=el('span','','',button);mark.style.height=v?Math.max(3,100*v/max)+'%':'2px';
     if(!v)mark.style.background='var(--line)';
     button.onmouseenter=button.onfocus=()=>note.textContent=label;
     button.onmouseleave=button.onblur=()=>note.textContent=selected?.getAttribute('aria-label')||hint;
     button.onclick=()=>{
       selected?.setAttribute('aria-pressed','false');
       selected=selected===button?null:button;
       selected?.setAttribute('aria-pressed','true');
       note.textContent=selected?label:hint
     };
   });
 }
 function calendar(heat,tooltip,tip,dates,daily,now){
  const today=day(now);
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
  start.setDate(start.getDate()-(span?span-1:182+(start.getDay()+6)%7));
  const count=span||189;
  const md=d=>(d.getMonth()+1)+'/'+d.getDate();
  const hint=span?md(start)+' – '+md(now)+' · 每日 Token':'近 27 周 · 悬停查看每日 Token 和消息数';
  heat.dataset.span=String(span);
  heat.setAttribute('role','group');
  heat.setAttribute('aria-label',(span?'近 '+span+' 天':'近 27 周')+'每日 Token 用量');
  if(heat.children.length!==count)heat.replaceChildren();
  const first=day(start);
  const max=Math.max(1,...[...daily].filter(([k])=>k>=first&&k<=today).map(([,n])=>n));
  const active=heat.querySelector('[data-current]');
  function hide(){
   const prev=heat.querySelector('[data-current]');
   if(prev)delete prev.dataset.current;
   tooltip.hidden=true;
   tip.parentElement.removeAttribute('data-inspecting');
   tip.textContent=hint;
  }
  function show(cell){
   if(cell.disabled)return;
   const prev=heat.querySelector('[data-current]');
   if(prev&&prev!==cell)delete prev.dataset.current;
   cell.dataset.current='true';
   const label=cell.getAttribute('aria-label');
   tip.parentElement.setAttribute('data-inspecting','');
   tip.textContent=label;
   tooltip.textContent=label;
   tooltip.hidden=false;
   const x=cell.offsetLeft+(cell.offsetWidth-tooltip.offsetWidth)/2;
   tooltip.style.left=Math.max(0,Math.min(x,heat.clientWidth-tooltip.offsetWidth))+'px';
   const above=cell.offsetTop-tooltip.offsetHeight-7;
   const edge=Math.max(0,card.getBoundingClientRect().top);
   tooltip.style.top=(cell.getBoundingClientRect().top-edge<tooltip.offsetHeight+9
      ?cell.offsetTop+cell.offsetHeight+8:above)+'px';
  }
  const d=new Date(start), cells=Array.from(heat.children);
  const fragment=document.createDocumentFragment();
  for(let j=0;j<count;j++,d.setDate(d.getDate()+1)){
   const k=day(d),v=dates.get(k)||0,t=daily.get(k)||0;
   const cell=cells[j]||el('button','day','',fragment);
   const disabled=k>today;
   const level=v||t?(t?Math.ceil(5*(t/max)**.35):1):0;
   const revision=[k,v,t,disabled,level,today].join('|');
   if(cell.__usageRevision===revision)continue;
   cell.__usageRevision=revision;
   cell.type='button';
   cell.dataset.date=k;
   cell.disabled=disabled;
   cell.style.visibility=k>today?'hidden':'';
   cell.tabIndex=k===today?0:-1;
   if(k===today)cell.setAttribute('aria-current','date');
   else cell.removeAttribute('aria-current');
   if(level)cell.dataset.level=level;
   else delete cell.dataset.level;
   cell.setAttribute('aria-label',cell.disabled?k+' · 不在统计范围':k+' · '+exact(t)+' Token · '+exact(v)+' 条消息');
   if(span){
     cell.replaceChildren();
     if(span===7)el('span','weekday',k===today?'今天':weekdayNames[d.getDay()],cell);
     const date=el('time','day-date',md(d),cell);
     date.setAttribute('datetime',k);
     el('span','day-amount',dailyNumber.format(t),cell);
     if(span===7)el('span','day-tiny',tinyNumber.format(t),cell);
   }
   cell.onmouseenter=cell.onfocus=()=>show(cell);
   cell.setAttribute('aria-haspopup','dialog');
   cell.onclick=()=>{hide();openDay?.(root.getRootNode(),{date:k,project,archive,data,cell})};
   cell.onblur=cell.onmouseleave=hide;
   cell.onkeydown=e=>{
    if(e.key==='Escape'){hide();return}
    const cols=span===30?(Number(globalThis.getComputedStyle?.(heat).getPropertyValue('--day-columns'))||10):7;
    const step=(span?{ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}
                   :{ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1})[e.key];
    let index;
    if(e.key==='Home')index=0;
    else if(e.key==='End')index=span?count-1:182+(now.getDay()+6)%7;
    else if(step)index=j+step;
    else return;
    e.preventDefault();
    const next=heat.children[index];
    if(next&&!next.disabled){
      cell.tabIndex=-1;next.tabIndex=0;next.focus();
    }
   }
  }
  if(fragment.firstChild)heat.appendChild(fragment);
  heat.onmouseleave=hide;
  if(active&&!active.disabled)show(active);else hide();
 }
 function render(update=false){
  clearInterval(timer);
  const reuse=update&&tab===0&&card.querySelector('.heat')
    && card.querySelector('select')?.children.length===1+new Set(data.groups.map(g=>g[0])).size;
  if(update&&(tab===5||tab===3&&prefs.detail))return;
  const oldScroll=card.scrollTop||0;
  const lastHeat=tab===6&&card.querySelector('.clock-heat');
  const heatScroll=lastHeat?.scrollTop;
  const active=lastHeat&&card.getRootNode().activeElement;
  const control=active&&card.contains(active)?[...card.querySelectorAll('button,select')].indexOf(active):-1;
  if(!reuse)card.replaceChildren();
  function btn(n,t,action,on=false){const b=el('button',on?'on':'',t,n);b.type='button';b.setAttribute('aria-pressed',String(on));b.onclick=()=>{action();render()};return b}
  if(!reuse){
  const head=el('header','','',card);

  const tabs=el('nav','','',head);
  ['概览','账号','模型','额度与活动','排行','报告','时段','校验','外观'].forEach((s,pos)=>{
    const i=[0,7,1,2,3,4,6,8,5][pos];
    btn(tabs,s,()=>{
    if(i===6&&!prefs.clockDays)prefs.clockDays=span||7;
    tab=i;prefs.detail=null;card.scrollTop=0
  },tab===i)});
  el('small','scope','本机用量',head);
  if(tab===2){quotaView(btn);return}
  if(tab===4){xiReports(card,data,ctx,prefs,()=>render());if(update)card.scrollTop=oldScroll;return}
  if(tab===5){appearance.settings(card);return}
  if(tab===8){xiAudit(card,data,prefs,recalculate,()=>render());if(update)card.scrollTop=oldScroll;return}
  const filters=el('div','actions','',card);


  const select=el('select','','',filters);
  select.setAttribute('aria-label','项目筛选');
  const projects=[...new Set(data.groups.map(g=>g[0]))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
  if(!projects.includes(project))project='';
  for(const name of ['',...projects]){
    const opt=el('option','',name||'全部项目',select);
    opt.value=name;
    opt.selected=name===project;
  }
  select.onchange=()=>{prefs.detail=null;project=select.value;render()};
  btn(filters,archive?'含归档':'不含归档',()=>{prefs.detail=null;archive=!archive},archive);
  if(tab===6){
    xiHourButtons(filters,[['all','全部'],['main','主会话'],['child','子代理']],prefs.clockRole||'all',
      key=>{prefs.clockRole=key;render()},'会话类型');
    xiHourPanel(card,data,ctx,prefs,project,archive,openDay,()=>render());
    const heat=card.querySelector('.clock-heat');
    if(heat&&lastHeat){
      if(update)heat.scrollTop=heatScroll;
      if(control>=0){
        const item=active.dataset.slot?heat.querySelector('[data-slot="'+active.dataset.slot+'"]'):
          active.dataset.clockDate?heat.querySelector('[data-clock-date="'+active.dataset.clockDate+'"]'):
          card.querySelectorAll('button,select')[control];
        item?.focus({preventScroll:true});
      }
    }
    if(update||lastHeat)card.scrollTop=oldScroll;
    return;
  }
  const periods=el('nav','','',filters);
  [0,30,7].forEach(n=>btn(periods,n?n+' 天':'全部',()=>{prefs.detail=null;span=n},span===n));
  }
  const now=new Date(),today=day(now);
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1-span,12);
  const cutoff=span?day(start):'',dates=new Map(),daily=new Map(),models=new Map();
  if(tab===7){xiAccounts(card,data,ctx,project,archive,cutoff,today,prefs,()=>render());if(update)card.scrollTop=oldScroll;return}
  if(tab===3){xiRanking(card,data,ctx,prefs,()=>render(),project,archive,cutoff);if(update)card.scrollTop=oldScroll;return}
  let sessions=0,arch=0,msg=0,tok=0,sub=0,input=0,hit=0,undated=0;
  for(const [proj,a,child,events] of data.groups){
    if((project&&proj!==project)||(!archive&&a))continue;
    let counted=false;
    for(const [d,m,n,t,k,c] of events){
     if(!d)undated+=t;
     if(d<cutoff || (span&&d>today))continue;
     if(!counted){sessions++;arch+=a;counted=true}
     msg+=n;tok+=t;sub+=child*t;input+=k;hit+=c;
     if(n)dates.set(d,(dates.get(d)||0)+n);
     if(d)daily.set(d,(daily.get(d)||0)+t);
     models.set(m,(models.get(m)||0)+t)
    }
  }
  const rank=[...models].filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  if(tab===1){
    xiModels(card,data,ctx,project,archive,cutoff,today,prefs,()=>render());
  }else{
    const grid=card.querySelector('.grid')||el('div','grid','',card);
    grid.replaceChildren();
    for(const [label,val,hint] of [['会话数',sessions,'当前 '+(sessions-arch)+' · 归档 '+arch],['消息数',msg.toLocaleString(),'用户和助手消息'],['Token 总量',compact(tok),'子代理 '+pct(tok?sub/tok:null)],['活跃天数',dates.size,'按消息日期统计'],['缓存命中率',pct(input?hit/input:null),'有效输入 '+compact(input)],['最常用模型',rank[0]?.[0]||'—','按 Token 用量']]){
      const tile=el('div','tile','',grid);el('small','',label,tile);el('strong','',val,tile).title=label==='Token 总量'?exact(tok)+' Token':String(val);el('small','',hint,tile)
    }
    const wrap=card.querySelector('.calendar')||el('div','calendar','',card);
    const heat=wrap.querySelector('.heat')||el('div','heat','',wrap);
    const tooltip=wrap.querySelector('.bubble')||el('div','bubble','',wrap);
    tooltip.setAttribute('aria-hidden','true');
    const caption=card.querySelector('.day-caption')||el('div','day-caption','',card);
    const tip=caption.querySelector('.day-label')||el('small','day-label','',caption);
    if(span && !caption.querySelector('.day-legend')){
      const key=el('small','day-legend','',caption);
      key.setAttribute('aria-label','每日 Token 用量从少到多');
      el('span','','少',key);
      for(let level=0;level<=5;level++){
        const swatch=el('i','','',key);
        if(level)swatch.dataset.level=level;
      }
      el('span','','多',key);
    }
    calendar(heat,tooltip,tip,dates,daily,now);
  }
  const foot=card.querySelector('footer')||el('footer','','',card);
  foot.textContent=undated?'有 '+exact(undated)+' Token 缺少日期，仅计入全部用量':'仅统计本机记录 · 按本地日期汇总';
 }

 let previous='', lastDay='', lastHour=-1;
 return {
   update(next,_id,cached=false){
     clearTimeout(waiting);
     card.setAttribute('aria-busy',String(cached));
     card.removeAttribute('data-refreshing');
     if(cached)waiting=setTimeout(()=>card.setAttribute('data-refreshing',''),300);
     if(!next?.groups){
       if(!data)card.textContent='暂时无法读取本机统计，稍后自动重试';
       else card.setAttribute('data-stale','');
       return;
     }
     const now=new Date(),today=day(now),hour=now.getHours();
     if(next===data&&today===lastDay&&(![4,6].includes(tab)||hour===lastHour)&&!card.hasAttribute('data-stale'))return;
     const key=JSON.stringify([next.groups,tab===6?null:next.limits,tab===2?next.activity:null,tab===3?next.keys:null,tab===4?next.days:null,
       tab===6||tab===4?[next.hours,hour]:null,tab===7?[next.accounts,next.audit?.linked,next.audit?.ccAvailable]:null,tab===8?next.audit:null]);
     card.removeAttribute('data-stale');
     data=next;
     if(previous===key && today===lastDay)return;
     previous=key;lastDay=today;lastHour=hour;
     render(true);
   },
   dispose(){clearTimeout(waiting);clearInterval(timer);card.remove()}
 };
}
