// Fold the same anonymous per-conversation buckets as the home calendar.
function xiDaySummary(data,date,project='',archive=true,role='all'){
 const prev=day(xiDate(new Date(date+'T12:00:00'),-1));
 const ranks=[[],new Map(),new Map()];
 let tokens=0,messages=0,input=0,hits=0,prior=0,sessions=0;
 const add=(map,name,n)=>map.set(name,(map.get(name)||0)+n);
 data.groups.forEach(([name,archived,child,rows],i)=>{
   if((project&&project!==name)||(archived&&!archive))return;
   if(role==='main'&&child||role==='child'&&!child)return;
   let sum=0,active=false;
   for(const [d,model,count,n,known,cached] of rows){
     if(d===prev)prior+=n;
     if(d!==date)continue;
     active=true;messages+=count;sum+=n;input+=known;hits+=cached;
     if(n)add(ranks[2],model,n);
   }
   if(active)sessions++;
   if(!sum)return;
   tokens+=sum;add(ranks[1],name,sum);
   const key=data.keys?.[i];
   ranks[0].push([key?'对话 '+key.slice(-6).toUpperCase():'对话 '+(i+1),sum,key,child]);
 });
 return {tokens,messages,input,hits,prior,sessions,ranks:ranks.map(r=>[...r].sort((a,b)=>b[1]-a[1]))};
}

const xiDayCss=`
 .insight-dialog.day-detail{position:fixed;inset:0;margin:auto;width:min(620px,calc(100vw - 24px));max-width:none;max-height:80vh;padding:clamp(12px,3vw,22px);font:inherit;font-variant-numeric:tabular-nums;
  background:linear-gradient(155deg,color-mix(in srgb,var(--accent) 9%,transparent),transparent 45%),color-mix(in srgb,var(--base) var(--glass,100%),transparent);
  box-shadow:0 18px 64px #0003;scrollbar-width:thin;--tile:color-mix(in srgb,currentColor 5%,var(--base));--muted:color-mix(in srgb,currentColor 68%,var(--base));--active:color-mix(in srgb,currentColor 11%,var(--base))}
 .day-detail::backdrop{background:#090d2166;backdrop-filter:blur(3px)}
 .day-detail header{gap:5px;justify-content:start;flex-wrap:wrap}
 .day-detail header b{font-size:15px;text-align:center;min-width:125px}
 .day-detail .day-now{margin-left:auto}
 .day-detail .arrow{font:19px/20px "Segoe UI";width:28px;height:28px;padding:0}
 .day-detail button:disabled{cursor:default;opacity:.5}
 .day-detail .scope-note{color:var(--muted);margin:7px 0 15px}
 .day-detail .grid{grid-template-columns:repeat(4,minmax(0,1fr))}
 .day-detail .tile{padding:10px;border:0;border-radius:9px}
 .day-detail .tile strong{font-size:17px;margin-top:3px}
 .day-detail footer{display:flex;margin:10px 0 18px;flex-wrap:wrap}
 .day-detail footer b{color:var(--accent)}
 .day-detail nav{width:fit-content;background:var(--tile);margin-bottom:8px;flex-wrap:wrap}
 .day-detail .day-rank{display:grid;grid-template-columns:24px minmax(80px,1fr) 1fr 61px 51px;align-items:center;gap:8px;width:100%;height:auto;padding:10px 6px;text-align:right;border:0;border-radius:7px;background:transparent;font:inherit}
 .day-detail button.day-rank:hover{background:var(--tile)}
 .day-rank span,.day-rank small:first-child{text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .day-rank i{background:var(--line);height:5px;border-radius:5px}
 .day-rank i em{display:block;height:100%;background:var(--accent);border-radius:inherit}
 .day-detail .turn-row{grid-template-columns:1.4fr 1fr 1fr}
 .day-detail .turn-head,.day-detail .report-note{margin-top:10px}
 .day-detail .thread-insight{max-height:none;overflow:visible}
 .day-detail .day-empty{color:var(--muted);text-align:center;margin:25px 0 12px}
 @media(max-width:480px){
  .day-detail .grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .day-detail .day-rank{grid-template-columns:20px minmax(0,1fr) 55px 45px;gap:4px}
  .day-detail .day-rank i{grid-column:2/5;grid-row:2;height:3px}
  .day-detail header b{font-size:13px;min-width:0}
  .day-detail header button,.day-detail nav button{padding:0 6px}
 }
`;

function xiDayDetails(ctx,appearance,cached,load){
 let current=null;
 const visible=()=>!!current?.dialog.open&&current.dialog.isConnected;
 function detach(root){
   if(current&&(!root||current.root===root))current.close();
 }
 function open(root,options={}){
   if(visible())return true;
   if(!root?.host?.isConnected)return false;
   const start=performance.now(),origin=options.date?'day-heat':'day-today';
   let focus=document.activeElement;
   while(focus?.shadowRoot?.activeElement)focus=focus.shadowRoot.activeElement;
   focus=options.cell||focus;
   const article=root.querySelector('article'),scroll=article?.scrollTop;
   const dialog=el('dialog','insight-dialog day-detail','',root);
   dialog.setAttribute('aria-label','每日用量详情');
   appearance.palette(dialog);
   let date=options.date||day(new Date()),data=options.data||cached(),rank=0,selected=null;
   const warm=!!data,project=options.project||'',archive=options.archive!==false;
   const role=options.role||'all',clockPrefs={clockHour:options.hour,clockMetric:options.metric};
   let measured=false;
   function close(){
     if(current?.dialog!==dialog)return;
     current=null;
     if(dialog.open)dialog.close();
     dialog.remove();
     if(article?.isConnected)article.scrollTop=scroll;
     if(!ctx.disposed){
       if(!focus?.isConnected&&options.date){
         focus=focus?.dataset?.slot?root.querySelector('[data-slot="'+focus.dataset.slot+'"]'):
           root.querySelector('[data-clock-date="'+options.date+'"],.day[data-date="'+options.date+'"]');
       }
       focus?.focus?.({preventScroll:true});
     }
   }
   const head=el('header','','',dialog);
   const prev=xiBtn(head,'‹',()=>move(-1)),title=el('b','','',head),next=xiBtn(head,'›',()=>move(1));
   const now=xiBtn(head,'今天',()=>move(0)),exit=xiBtn(head,'×',close);
   now.className='day-now';
   for(const [b,name] of [[prev,'前一天'],[next,'后一天'],[exit,'关闭']]){
     b.title=name;b.setAttribute('aria-label',name);b.className='arrow';
   }
   exit.autofocus=true;
   const scope=el('div','scope-note','',dialog);
   const content=el('div','day-content','',dialog);
   function move(offset){
     date=offset?day(xiDate(new Date(date+'T12:00:00'),offset)):day(new Date());
     selected=null;delete clockPrefs.clockHour;dialog.scrollTop=0;render();
     if(root.activeElement===dialog||!root.activeElement)exit.focus({preventScroll:true});
   }
   function render(){
     const d=new Date(date+'T12:00:00');
     title.textContent=d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月 '+d.getDate()+' 日';
     next.disabled=now.disabled=date>=day(new Date());
     prev.disabled=d.getFullYear()<=1000;
     scope.textContent=(project||'全部项目')+' · '+(archive?'含归档':'不含归档')+
       (role==='main'?' · 主会话':role==='child'?' · 子代理':'')+' · 本机时间';
     content.replaceChildren();
     if(!data){content.textContent='正在汇总本机用量…';return}
     if(selected){
       const back=xiBtn(content,'‹ 返回排行',()=>{
         const target=selected.index;selected=null;render();
         content.querySelectorAll('.day-rank')[target]?.focus();
       });
       el('b','','　'+selected.name+' · 单轮用量与上下文',content);
       xiHistory(el('div','thread-insight','',content),ctx,selected.key,date);
       back.focus({preventScroll:true});return;
     }
     const s=xiDaySummary(data,date,project,archive,role);
     if(!data.keys)scope.textContent+=' · 正在更新对话编号…';
     const grid=el('div','grid','',content);
     for(const [name,val,tip] of [['Token 总量',compact(s.tokens),exact(s.tokens)+' Token'],
       ['缓存命中率',pct(s.input?s.hits/s.input:null),'有效输入 '+exact(s.input)],
       ['消息数',exact(s.messages)],['会话数',exact(s.sessions)]]){
       const tile=el('div','tile','',grid);tile.title=tip||val;
       el('small','',name,tile);el('strong','',val,tile);
     }
     const foot=el('footer','','',content);
     el('b','','较前一天 '+xiChange(s.tokens,s.prior),foot).title='前一天 '+exact(s.prior)+' Token';
     const cache=el('span','','缓存命中 '+compact(s.hits)+' · 未命中 '+compact(s.input-s.hits),foot);
     cache.title='有缓存记录的输入中，命中 '+exact(s.hits)+'，未命中 '+exact(s.input-s.hits);
     const hours=xiHours(data,{end:date,project,archive,role});
     if(hours&&(hours.current.sum[0]||hours.previous.sum[0]))xiHourChart(content,hours,clockPrefs,true);
     const nav=el('nav','','',content),list=el('div','day-list','',content);
     const tabs=['对话排行','项目排行','模型排行'].map((name,i)=>xiBtn(nav,name,()=>{rank=i;show()}));
     function show(){
       tabs.forEach((b,i)=>{b.classList.toggle('on',rank===i);b.setAttribute('aria-pressed',String(rank===i))});
       list.replaceChildren();
       const rows=s.ranks[rank];
       if(!rows.length)el('p','day-empty','当天没有 Token 用量记录',list);
       rows.forEach(([name,n,key,child],i)=>{
         const row=el(key?'button':'div','day-rank','',list);
         if(key){
           row.type='button';
           row.onclick=()=>{selected={key,name,index:i};dialog.scrollTop=0;render()};
         }
         row.title=name+' · '+exact(n)+' Token'+(key?' · 查看当日单轮记录':'');
         el('small','',String(i+1).padStart(2,'0'),row);
         el('span','',name+(child?' · 子代理':'')+(key?' ›':''),row);
         el('em','','',el('i','','',row)).style.width=100*n/s.tokens+'%';
         el('b','',compact(n),row);el('small','',pct(n/s.tokens),row);
       });
     }
     show();
   }
   function measure(){
     if(measured||!data||!dialog.open)return;
     measured=true;
     const elapsed=()=>Math.round(performance.now()-start);
     const contentMs=elapsed();
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
       if(current?.dialog!==dialog||!visible()||document.hidden)return;
       const b=dialog.getBoundingClientRect();
       if(b.width>0&&b.height>0&&b.bottom>0&&b.top<innerHeight)
         ctx.backend.call('rendered',{view:origin,cached:warm,width:Math.round(b.width),height:Math.round(b.height),contentMs,visibleMs:elapsed()}).catch(()=>{});
     }));
   }
   function refresh(value){
     if(selected)return;
     if(!value){
       scope.textContent=(project||'全部项目')+' · 读取失败';
       if(!data)content.replaceChildren();
       if(!scope.querySelector('button'))xiBtn(scope,'重试',load);
       return;
     }
     const active=root.activeElement,buttons=[...content.querySelectorAll('button')];
     const index=buttons.indexOf(active),top=dialog.scrollTop;
     const name=active?.classList.contains('day-rank')?active.querySelector('span').textContent:'';
     data=value;render();measure();
     if(index>=0){
       const target=name?[...content.querySelectorAll('button.day-rank')].find(b=>b.querySelector('span').textContent===name):content.querySelectorAll('button')[index];
       (target||exit).focus({preventScroll:true});
     }
     dialog.scrollTop=top;
   }
   current={root,dialog,close,refresh};
   dialog.onclose=close;
   dialog.oncancel=e=>{e.preventDefault();close()};
   dialog.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation()};
   dialog.onclick=e=>{
     if(e.target!==dialog)return;
     const b=dialog.getBoundingClientRect();
     if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();
   };
   try{render();dialog.showModal();measure()}catch{close();return false}
   if(!data?.keys||Date.now()-data.at>15000)load();
   return true;
 }
 return {open,visible,detach,refresh(value){current?.refresh(value)}};
}
