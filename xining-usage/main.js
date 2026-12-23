// Render only inside containers supplied by the extension host.
window.codexPlus.extension(ctx => {
  const views = new Set(),appearance=xiAppearance(ctx);
  const icons = {
    total: 'M3 5c0-4 14-4 14 0s-14 4-14 0v10c0 4 14 4 14 0V5M3 10c0 4 14 4 14 0',
    conversation: 'M3 15.5l1-4a7 7 0 1 1 3.5 3.7L3 16Z',
    turn: 'M6 3 2 7l4 4M2 7h10a5 5 0 0 1 0 10H9',
    cache: 'M17 9a7 7 0 0 0-12-4L3 7m0-4v4h4M3 11a7 7 0 0 0 12 4l2-2m0 4v-4h-4'
  };
  function status(root) {
    const bar=el('div','bar','',root);
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','Token 用量');
    const labels=['累计','本对话','本轮','缓存命中','上下文'];
    const keys=['total','conversation','turn','cache','context'];
    const brief=['累计','对话','本轮','命中','上下文'];
    const fields=keys.map((key,i)=>{
      const metric=el('span','metric','',bar);
      metric.dataset.metric=key;metric.dataset.brief=brief[i];
      if(icons[key]){
        const ns='http://www.w3.org/2000/svg';
        const svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
        for(const [name,value] of Object.entries({viewBox:'0 0 20 20',fill:'none',stroke:'currentColor',
          'stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))
          svg.setAttribute(name,value);
        path.setAttribute('d',icons[key]);svg.appendChild(path);metric.appendChild(svg);
      } else el('i','ring','',metric);
      el('span','caption',labels[i],metric);
      const value=el('b','','—',metric);
      return (short,detail,number)=>{
        const mini=number==null?'—':i<3?dailyNumber.format(number):short;
        if(metric.dataset.mini!==mini)metric.dataset.mini=mini;
        if(value.textContent!==short)value.textContent=short;
        metric.title=detail;metric.setAttribute('aria-label',detail);
      };
    });
    const speed=el('span','rate','',bar),elapsed=el('span','rate','',bar);
    const mean=el('span','average','',speed),instant=el('span','instant','',speed);
    speed.dataset.metric='speed';speed.setAttribute('aria-label','查看平均和瞬时输出速度曲线');elapsed.dataset.metric='elapsed';
    function rateCell(parent,label,suffix){
      parent.append(label+' ');
      const value=el('span','speed-value','—',parent);
      parent.append(suffix);
      return (n,hint)=>{
        const exactRate=n==null?'—':n.toFixed(1);
        // Bound the visible string to 999.9 or a compact multiple. Keep precision in the tooltip.
        const shown=Number(exactRate)>=1000?tinyNumber.format(n):exactRate;
        if(value.textContent!==shown)value.textContent=shown;
        parent.title=label+' '+exactRate+' tok/s · '+hint;
      };
    }
    const averageRate=rateCell(mean,'平均',' · '),instantRate=rateCell(instant,'瞬时',' tok/s');
    elapsed.title='本轮耗时';
    // Fit the actual visible fields, including custom order and type size.
    // Use a single row from the first paint. Keep the two speeds together.
    let frame=0,lastWidth=-1,signature='',disposed=false,autoPosition=0;
    function fit(){
      if(disposed||!bar.isConnected||!bar.clientWidth)return;
      const width=bar.clientWidth,wasScrolling=bar.hasAttribute('data-scroll');
      const oldPosition=bar.scrollLeft;
      const expected=Math.min(autoPosition,Math.max(0,bar.scrollWidth-width));
      const resized=width!==lastWidth;
      lastWidth=width;
      delete bar.dataset.fit;
      bar.removeAttribute('data-small');
      for(const mode of ['tight','text','short','icons','mini']){
        if(bar.scrollWidth<=width)break;
        bar.dataset.fit=mode;
      }
      if(bar.scrollWidth>width)bar.setAttribute('data-small','');
      const scroll=bar.scrollWidth>width;
      bar.toggleAttribute('data-scroll',scroll);
      if(scroll){
        bar.tabIndex=0;
        bar.setAttribute('aria-label','Token 用量，可左右滚动');
        bar.scrollLeft=oldPosition;
        // Keep both rates in view, unless the user scrolled to other fields.
        if((resized||!wasScrolling||Math.abs(expected-oldPosition)<1)&&speed.offsetWidth){
          const b=bar.getBoundingClientRect(),s=speed.getBoundingClientRect();
          if(s.right>b.right-4){
            const tail=bar.scrollWidth-width-bar.scrollLeft;
            bar.scrollLeft+=tail<=s.left-b.left-2?tail:s.right-b.right+5;
          }
          else if(s.left<b.left+4)bar.scrollLeft+=s.left-b.left-5;
          autoPosition=bar.scrollLeft;
        }
      }else{
        bar.removeAttribute('tabindex');
        bar.setAttribute('aria-label','Token 用量');
      }
    }
    function scheduleFit(){
      if(!frame&&!disposed&&typeof requestAnimationFrame==='function')
        frame=requestAnimationFrame(()=>{frame=0;fit()});
    }
    bar.refit=scheduleFit;
    const resize=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
      if(entries[0]&&bar.clientWidth!==lastWidth)fit();
    }):null;
    resize?.observe(bar);
    let key='',dialog;
    function detail(rateFirst=false){
      if(!key||dialog?.open)return;
      dialog=el('dialog','insight-dialog','',root);
      dialog.setAttribute('aria-label','本对话的用量历史');
      const head=el('header','','',dialog);
      el('b','','本对话 · '+key.slice(-6)+' · 单轮用量与上下文',head);
      xiBtn(head,'关闭',()=>dialog.close());
      const current=dialog;current.onclose=()=>current.remove();
      dialog.showModal();
      xiHistory(el('div','thread-insight','',dialog),ctx,key,null,rateFirst);
    }
    const triggers=[bar.querySelector('[data-metric="turn"]'),bar.querySelector('[data-metric="context"]'),speed];
    for(const n of triggers){
      n.onclick=()=>detail(n===speed);n.onkeydown=e=>{if(key&&['Enter',' '].includes(e.key)){e.preventDefault();detail(n===speed)}};
    }
    return {
      update(d,id) {
        if(key!==d?.key){dialog?.close?.();key=d?.key||''}
        for(const n of triggers){
          if(key)n.setAttribute('role','button');else n.removeAttribute('role');
          n.tabIndex=key?0:-1;
        }
        if(dialog?.open&&key&&d?.ratePoint)dialog.querySelector('.thread-insight')?.appendRate?.(d.ratePoint);
        const [state,ms,out]=d?.live||[];
        const working=!!id&&state==='working';
        speed.hidden=elapsed.hidden=!working;
        bar.toggleAttribute('data-running',working);
        if(working){
          averageRate(ms>0&&out>0?1000*out/ms:null,'本轮累计输出 Token ÷ 已用时间，含工具调用和等待时间');
          const [at,interval,count]=d.instant||[];
          const recent=interval>0&&count>0&&at<=Date.now()&&Date.now()-at<15000;
          instantRate(recent?1000*count/interval:null,recent?'最近两次输出采样相隔 '+(interval/1000).toFixed(2)+' 秒，新增 '+exact(count)+' Token。含工具等待，非逐字流速。':'等待本轮两次输出采样，超过 15 秒无新采样时暂停显示');
          elapsed.textContent=xiElapsed(ms/1000);
        }
        const [n,turn,cache,used,cap,inputs,cached,outputs]=d?.selected || (id || !d?[]:[0,0]);
        const fraction=cap && used!=null ? used/cap : null;
        fields[0](compact(d?.total),'本机累计 '+exact(d?.total)+' Token（含归档和子代理）',d?.total);
        fields[1](compact(n),'本对话 '+exact(n)+' Token · 输入 '+exact(inputs)+' · 输出 '+exact(outputs),n);
        fields[2](compact(turn),'本轮累计 '+exact(turn)+' Token'+(key?' · 点击查看单轮历史':''),turn);
        fields[3](pct(cache),'本对话缓存命中 '+exact(cached)+' / '+exact(inputs)+' 输入 Token',cache);
        fields[4](pct(fraction),'上下文估算 '+exact(used)+' / '+exact(cap)+' Token'+(key?' · 点击查看曲线':''),fraction);
        bar.querySelector('.ring').style.setProperty('--arc',Math.max(0,Math.min(100,(fraction||0)*100))+'%');
        if(!d)bar.setAttribute('data-stale','');else bar.removeAttribute('data-stale');
        // Tabular numerals have equal widths. Remeasure only on format changes.
        const shape=[...bar.children].map(n=>n.hidden?'':n===speed?'rates':n.textContent+'|'+(n.dataset.mini||'')).join('/').replace(/\d/g,'0');
        if(shape!==signature){signature=shape;scheduleFit()}
      },
      dispose(){disposed=true;resize?.disconnect();if(frame)globalThis.cancelAnimationFrame?.(frame);dialog?.close?.();bar.remove()}
    };
  }
  const clock=()=>globalThis.performance?.now?.()??Date.now();
  const composerRoot='[data-codex-composer-root]';
  const homeRoot= composerRoot+'[data-composer-placement="home"]';
  const anchorTimes=new WeakMap();
  let lastNavigation=-Infinity, pendingClick=null;
  // Start a missing summary on pointer down. A click remains the timing origin,
  // including for keyboard activation. Never change focus or navigation here.
  function isNewChat(e){
    if(e.isTrusted===false||e.defaultPrevented||e.button>0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return false;
    const button=e.target?.closest?.('button,[role="button"]');
    if(!button||button.disabled||!button.closest('aside.app-shell-left-panel,nav[data-app-navigation-rail]')||
      button.closest('[data-codex-plus-ext],[data-app-action-sidebar-thread-id],[data-app-action-sidebar-thread-title]'))return;
    const label=(button.getAttribute('aria-label')||button.getAttribute('title')||button.textContent||'').trim();
    if(label.length>65||!/^(?:新聊天|新对话|新會話|新對話|新会话|New chat|New thread|New conversation)(?:\s*[（(]?(?:Ctrl|⌘|Command)(?:\s|\+|Shift|Alt)*N[）)]?)?$/i.test(label))return;
    return true;
  }
  let priming=false,primedValue=null;
  function prime(){
    if(priming||!ctx.setTimeout||ctx.disposed||document.hidden)return;
    priming=true;
    ctx.setTimeout(()=>{
      priming=false;
      if(ctx.disposed||document.hidden||homeVisible())return;
      const snap=cached();
      if(homeJob)homeJob.navigation=true;
      else if(!snap||!snap.activityUntil||Date.now()-snap.at>15000)loadHome(true);
      if(snap&&prepared?.value!==snap)prepare(true);
    },0);
  }
  function onNewChat(e){
    if(!isNewChat(e))return;
    const now=clock(),stamp=e.timeStamp;
    const at=stamp>0&&now>=stamp&&now-stamp<3000?stamp:now;
    pendingClick={at,dispatchMs:Math.round(now-at)};
    prime();
  }
  const alive=v=>v.host.isConnected&&v.host.parentNode===v.container;
  const inHome=v=>v.home||v.container.closest?.('[data-codex-composer-root]')?.getAttribute('data-composer-placement')==='home';
  function session(){
    try{return String(ctx.currentSessionId()||'')}catch{return ''}
  }
  const idFor=v=>inHome(v)?'':session();
  const cacheName='overview-v2';
  const usable=t=>Number.isFinite(t)&&Date.now()>=t&&Date.now()-t<21600000&&day(new Date(t))===day(new Date());
  let saved=null,lastWrite=0;
  function fromStorage(){
    try{
      const saved=ctx.storage?.get(cacheName);
      if(!saved)return null;
      if(!usable(saved.at)||!Number.isSafeInteger(saved.total)||saved.total<0||
         !Array.isArray(saved.groups)||!saved.groups.every(group=>
           Array.isArray(group)&&typeof group[0]==='string'&&Array.isArray(group[3])&&
           group[3].every(r=>Array.isArray(r)&&(r.length===6||r.length===10)&&typeof r[0]==='string'&&typeof r[1]==='string'
             &&r.slice(2).every(n=>Number.isSafeInteger(n)&&n>=0)))){
        ctx.storage?.remove(cacheName);return null;
      }
      return {groups:saved.groups,total:saved.total,at:saved.at,selected:null,limits:[],hasActivity:false};
    }catch{return null}
  }
  saved=fromStorage();
  function remember(result,force=false){
    if(!Array.isArray(result?.groups)||!Number.isSafeInteger(result.total))throw Error('本机汇总尚未就绪');
    const at=Date.now();
    saved={...result,at,selected:null};
    // Only the anonymous numeric rollup, dates and model labels are stored.
    // Never persist a selected conversation, its ID, quota or message contents.
    if(ctx.storage && (force||at-lastWrite>30000)){
      const entry={groups:result.groups,total:result.total,at};
      try{
        if(JSON.stringify(entry).length<128*1024)ctx.storage.set(cacheName,entry);
        else ctx.storage.remove(cacheName);
        lastWrite=at;
      }catch{} // Restricted or full storage falls back to memory only.
    }
    return saved;
  }
  const cached=()=>saved&&usable(saved.at)?saved:null;
  const details=xiDayDetails(ctx,appearance,cached,loadHome);
  const openDay=(root,options)=>details.open(root,options);
  // Build at most one detached overview while the user is in a conversation.
  let prepared=null, idleTask=null,sharedStyle=null;
  const css=xiTheme+xiAdditionalTheme+xiDayCss;
  function styleSheet(root){
    if(sharedStyle!==false&&typeof CSSStyleSheet==='function'&&'adoptedStyleSheets' in root){
      try{
        if(!sharedStyle){sharedStyle=new CSSStyleSheet();sharedStyle.replaceSync(css)}
        root.adoptedStyleSheets=[sharedStyle];
        return;
      }catch{sharedStyle=false}
    }
    el('style','',css,root);
  }
  function shell(home){
    const host=document.createElement('div');
    host.className='xining-usage';
    host.setAttribute('data-codex-plus-ext','xining-usage');
    const root=host.attachShadow({mode:'open'});
    styleSheet(root);
    const frame=home?el('div','frame','',root):null;
    const ui=home?xiDashboard(frame,ctx,appearance,openDay,recalculate):status(root);
    return {host,root,frame,ui};
  }
  function dropPrepared(){
    if(prepared){prepared.ui.dispose();prepared=null}
  }
  function prepare(immediate=false){
    if(!ctx.effect||ctx.disposed||document.hidden||!cached()||
       prepared?.value===saved||homeVisible())return;
    if(idleTask){
      if(!immediate)return;
      idleTask();idleTask=null;
    }
    const build=()=>{
      idleTask=null;
      if(ctx.disposed||document.hidden||homeVisible()||!views.size||!cached()||prepared?.value===saved)return;
      try{
        // Keep the existing 189 cells when the background summary changes.
        if(!prepared)prepared=shell(true);
        prepared.ui.update(saved);
        prepared.value=saved;
      }catch{dropPrepared()}
    };
    if(immediate){build();return}
    if(typeof window.requestIdleCallback==='function'){
      const id=window.requestIdleCallback(build,{timeout:600});
      idleTask=()=>window.cancelIdleCallback?.(id);
    }else {
      const id=setTimeout(build,45);
      idleTask=()=>clearTimeout(id);
    }
  }
  function paint(v,data,id='',preview=false){
    if(ctx.disposed||!views.has(v)||!alive(v))return;
    try{v.ui.update(data,id,preview)}
    catch{
      if(v.home && !v.repaired){
        v.repaired=true;
        v.ui.dispose();
        v.ui=xiDashboard(v.frame,ctx,appearance,openDay,recalculate);
        try{v.ui.update(data,id,preview)}catch{v.ui.update(null)}
      }
      return;
    }
    if(!data||typeof requestAnimationFrame!=='function')return;
    const name=v.home?'dashboard':id?'thread-bar':'bar';
    if(v.home && data.groups){
      const elapsed=Math.max(0,Math.round(clock()-v.since));
      if(!v.first)v.first={cached:preview,contentMs:elapsed,...v.anchor};
      if(!preview&&v.first.freshMs==null)v.first.freshMs=elapsed;
    }
    const rates=!!id&&data.live?.[0]==='working'&&data.instant?.[2]>0&&data.live[2]>0;
    const phase=()=>v.home && v.first?.freshMs!=null ? 'dashboard-updated' : name;
    const checkRates=rates&&!v.ratesSeen&&!v.root.querySelector('[data-metric="speed"][data-off]');
    // Compare a short series of actual painted positions. Keep only a count
    // and maximum shift locally. Never save values, identifiers or coordinates.
    const sample=!!id&&data.live?.[0]==='working'&&(!v.stability||v.stability.changes<5)
      &&!v.root.querySelector('[data-metric="speed"][data-off]');
    if((v.seen===phase()&&!checkRates&&!sample)||v.waiting||(id&&!data.selected))return;
    v.waiting=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      v.waiting=false;
      if(ctx.disposed||!views.has(v)||!alive(v)||document.hidden||idFor(v)!==id)return;
      const element=v.root.querySelector(v.home?'.heat':'.bar');
      if(!element?.isConnected)return;
      if(v.home&&(element.querySelectorAll('.day').length!==(Number(element.dataset.span)||189)||v.root.querySelectorAll('.tile').length!==6))return;
      if(!v.home&&(element.querySelectorAll('.metric').length!==5||element.hasAttribute('data-stale')))return;
      if(element.checkVisibility&&!element.checkVisibility({opacityProperty:true,visibilityProperty:true}))return;
      const box=element.getBoundingClientRect();
      if(box.width<1||box.height<1||box.right<=0||box.left>=innerWidth||box.bottom<=0||box.top>=innerHeight)return;
      const repeated=v.seen===phase();
      v.seen=phase();
      if(v.home&&v.first&&v.first.visibleMs==null){
        const now=clock();
        v.first.visibleMs=Math.max(0,Math.round(now-v.since));
        if(v.click){
          v.first.clickVisibleMs=Math.round(now-v.click.at);
          if(pendingClick===v.click)pendingClick=null;
        }
      }
      const timing=v.home&&v.first?{...v.first}:{};
      if(name==='thread-bar'){
        const items=Array.from(element.querySelectorAll('[data-metric]'),n=>n.getBoundingClientRect()).filter(b=>b.width>0);
        timing.items=items.length;
        timing.lines=new Set(items.map(b=>Math.round((b.top+b.bottom)/2))).size;
        timing.overflowPx=Math.max(0,element.scrollWidth-element.clientWidth);
        if(sample){
          const speeds=element.querySelector('[data-metric="speed"]').textContent;
          const lefts=items.map(b=>b.left-box.left);
          const previous=v.stability;
          const setup=[id,box.width,element.style.fontSize,items.length].join('/');
          if(!previous||previous.setup!==setup)
            v.stability={setup,speeds,lefts,changes:0,maxShift:0};
          else if(previous.speeds!==speeds){
            previous.maxShift=Math.max(previous.maxShift,...lefts.map((x,i)=>Math.abs(x-previous.lefts[i])));
            previous.changes++;previous.speeds=speeds;
          }else if(repeated&&!checkRates)return;
          timing.rateChanges=v.stability.changes;
          timing.maxShiftPx=Math.round(v.stability.maxShift*100)/100;
        }
      }
      if((checkRates||sample)&&rates&&['.average','.instant'].every(selector=>{
        const rate=element.querySelector(selector);
        const b=rate?.getBoundingClientRect();
        return b?.width>0&&/\d/.test(rate.textContent)&&b.left>=box.left-.5&&b.right<=box.right+.5;
      })){v.ratesSeen=true;timing.rates=true}
      ctx.backend.call('rendered',{view:name,width:Math.round(box.width),height:Math.round(box.height),...timing})
        .then(ok=>{if(!ok)v.seen=''}).catch(()=>{v.seen=''});
    }));
  }

  // Never let a slow request for one conversation block the home slot.
  let homeJob=null,barJob=null,activeId=null,barData=null;
  let dueHome=0,dueBar=0,retryHome=0,retryBar=0,preheatAt=0;
  let scheduled=false,homeHandle,barHandle,repairAt=0;
  const homeVisible=()=>[...views].some(v=>alive(v)&&inHome(v));
  const retryDelay=n=>[250,650,1500,3500,8000][Math.min(n,4)];
  function schedule(force=false){
    if(ctx.disposed)return;
    if(force){dueHome=0;dueBar=0}
    if(scheduled||document.hidden)return;
    scheduled=true;
    Promise.resolve().then(()=>{scheduled=false;sync()});
  }
  let rebuilding=null;
  function recalculate(){
    if(!rebuilding)rebuilding=Promise.resolve(homeJob?.promise).then(()=>loadHome(false,true))
      .finally(()=>{rebuilding=null});
    return rebuilding;
  }
  function loadHome(navigation=false,rebuild=false){
    if(homeJob||ctx.disposed)return homeJob?.promise||Promise.resolve(null);
    const job={navigation:navigation===true};
    homeJob=job;
    job.promise=Promise.resolve().then(()=>ctx.backend.call('snapshot',{home:true,id:'',...(rebuild?{rebuild:true}:{})},{timeout:rebuild?50000:5500})).then(result=>{
      if(ctx.disposed||homeJob!==job)return;
      const value=remember(result,rebuild);
      if(rebuild){dueBar=0;rollup=null}
      primedValue=job.navigation?value:null;
      dueHome=Date.now()+15000;retryHome=0;
      for(const v of views)if(inHome(v))paint(v,value);
      details.refresh(value);
      prepare();
      return {state:'ready',at:value?.at||Date.now(),cached:value};
    }).catch(()=>{
      if(ctx.disposed||homeJob!==job)return;
      details.refresh(null);
      const delay=retryDelay(retryHome++);
      dueHome=Date.now()+delay;
      preheatAt=Date.now()+5000;
      for(const v of views)if(inHome(v))paint(v,null);
      if(homeVisible())ctx.setTimeout(()=>schedule(),delay+10);
      return {state:'error'};
    }).finally(()=>{if(homeJob===job)homeJob=null});
    return job.promise;
  }
  // Only coalesce a snapshot that has just completed for this navigation.
  // An older persisted summary is always a preview. Manual refresh bypasses this.
  function onEntry(value){
    const fresh=!!value&&primedValue===value&&Date.now()-value.at<=1200&&
      !(barData?.at>value.at&&barData.total!==value.total);
    if(!fresh)dueHome=0;
    return !!value&&!fresh;
  }
  function preheat(total){
    if(homeJob||Date.now()<preheatAt||!ctx.setTimeout)return;
    const value=cached();
    if(value&&(value.total===total||Date.now()-value.at<45000))return;
    preheatAt=Date.now()+45000;
    ctx.setTimeout(()=>{
      if(ctx.disposed||document.hidden||homeJob||homeVisible()||!views.size)return;
      loadHome();
    },80);
  }
  function loadBar(id){
    if(barJob?.id===id)return;
    const job={id};
    barJob=job;
    Promise.resolve().then(()=>ctx.backend.call('snapshot',{id,home:false},{timeout:4500})).then(data=>{
      if(ctx.disposed||barJob!==job||activeId!==id)return;
      if(!data||!Number.isFinite(data.total))throw Error('用量暂时不可用');
      barData=data;retryBar=0;dueBar=Date.now()+2400;
      for(const v of views)if(!inHome(v)&&idFor(v)===id)paint(v,data,id);
      if(id)preheat(data.total);
    }).catch(()=>{
      if(ctx.disposed||barJob!==job||activeId!==id)return;
      const delay=retryDelay(retryBar++);
      dueBar=Date.now()+delay;
      ctx.setTimeout(()=>schedule(),delay+10);
    }).finally(()=>{if(barJob===job)barJob=null});
  }
  function sync(){
    if(ctx.disposed||document.hidden)return;
    let wantsBar=false,wantsHome=false,hasBar=false,panels=0,homeBars=0;
    const now=Date.now();
    for(const v of views){
      if(!alive(v))continue;
      if(v.home)panels++;else hasBar=true;
      if(inHome(v)){
        wantsHome=true;
        if(!v.home)homeBars++;
        if(v.id!==''){
          v.id='';v.seen='';
          const snapshot=cached();
          const preview=onEntry(snapshot);
          if(snapshot||!v.home)paint(v,snapshot,'',preview);
        }
      }else wantsBar=true;
    }
    // Some routes reuse the same composer. Reconcile both missing and obsolete
    // dashboards without refreshing intact slots or scanning an empty page.
    if(now>=repairAt && homeHandle && barHandle && (!hasBar || homeBars!==panels)){
      repairAt=now+300;
      if(hasBar || panels || document.querySelector('[data-codex-composer-root]')){
        if(!hasBar)repairAt=now+900;
        try{(hasBar?homeHandle:barHandle).refresh()}catch{}
        return;
      }
    }
    if(wantsHome&&now>=dueHome)loadHome();
    const id=wantsBar?session():null;
    if(id!==activeId){
      barJob=null;activeId=id;barData=null;dueBar=0;retryBar=0;
    }
    if(!wantsBar)return;
    for(const v of views)if(alive(v)&&!inHome(v)&&v.id!==id){
      v.id=id;v.seen='';
      paint(v,barData,id);
    }
    if(now>=dueBar)loadBar(id);
    if(!wantsHome&&prepared?.value!==saved)prepare();
  }
  function mount({container,slot}){
    const since=clock(),home=slot==='home.above';
    const anchor=home?container.parentElement?.nextElementSibling:null;
    const event=anchor && anchorTimes.get(anchor);
    const timing=event && since-event.at<3000
      ?{anchorMs:Math.max(0,Math.round(since-event.at)),navigationMs:event.navigationMs}:{};
    if(event)anchorTimes.delete(anchor);
    const click=home&&pendingClick&&since-pendingClick.at<5000?pendingClick:null;
    if(click){
      timing.dispatchMs=click.dispatchMs;
      timing.clickSlotMs=Math.round(since-click.at);
      if(event&&event.at>=click.at)timing.clickAnchorMs=Math.round(event.at-click.at);
    }
    // A refresh may finish in the gap between pointer down and the new input.
    // paint() applies the newest cached object before the browser can draw.
    const reuse=!!(home&&prepared&&cached()&&usable(prepared.value?.at));
    const {host,root,frame,ui}=reuse?prepared:shell(home);
    if(home){
      if(reuse)prepared=null;else dropPrepared();
      timing.prebuilt=reuse;
    }
    appearance.attach(root);
    container.appendChild(host);
    const v={home,container,host,ui,root,frame,since,click,anchor:timing};
    views.add(v);
    stabilityMountAt=Date.now();
    let placementObserver;
    const composer=!home && container.closest?.('[data-codex-composer-root]');
    if(composer && typeof MutationObserver==='function' && !canObserveTree){
      placementObserver=new MutationObserver(()=>{
        if(!alive(v)||!views.has(v))return;
        repairAt=0;
        schedule();
      });
      placementObserver.observe(composer,{attributes:true,attributeFilter:['data-composer-placement']});
    }
    if(inHome(v)){
      const value=cached();
      const preview=onEntry(value);
      if(alive(v)){
        v.id='';
        if(value||!home)paint(v,value,'',preview);
        if(home)for(const bar of views){
          if(!bar.home && inHome(bar) && alive(bar) && bar.id!==''){
            bar.id='';bar.seen='';
            paint(bar,value,'',preview);
          }
        }
      }
    }else dueBar=0;
    schedule();
    return ()=>{
      placementObserver?.disconnect();
      details.detach(root);
      appearance.detach(root);views.delete(v);v.ui.dispose();host.remove();
      if(!views.size){activeId=null;barJob=null;barData=null;repairAt=0}
      schedule();
    };
  }
  // A new composer may appear between normal 200 ms host scans. Watch only
  // structural changes, never text, user input, URLs, or conversation content.
  const canObserveTree=typeof MutationObserver==='function' && typeof ctx.effect==='function';
  const panelFor=node=>[...views].some(v=>v.home && alive(v)
    && v.container.parentElement?.nextElementSibling===node);
  function watchComposers(){
    let stopped=false, resize=null;
    const waiting=new Set();
    function forget(node){
      if(waiting.delete(node))resize?.unobserve(node);
    }
    function check(node){
      if(stopped||ctx.disposed||document.hidden||!node.isConnected||!node.matches(homeRoot)){
        forget(node);return;
      }
      if(panelFor(node)){forget(node);return}
      if(!anchorTimes.has(node)){
        const at=clock(),delta=at-lastNavigation;
        anchorTimes.set(node,{at,navigationMs:delta>=0&&delta<3000?Math.round(delta):undefined});
        lastNavigation=-Infinity;
      }
      // A just-created root may still be hidden during the transition.
      // Wait for its first non-zero layout, without polling the page.
      if(!homeHandle)return;
      if(ctx.observesPlacement===true)return;
      if(resize && node.checkVisibility && !node.checkVisibility()){
        if(!waiting.has(node)){waiting.add(node);resize.observe(node)}
        return;
      }
      repairAt=0;
      try{homeHandle.refresh()}catch{schedule()}
      if(panelFor(node)){forget(node);return}
      if(resize&&!waiting.has(node)){waiting.add(node);resize.observe(node)}
    }
    if(typeof ResizeObserver==='function')resize=new ResizeObserver(entries=>{
      for(const {target} of entries)if(waiting.has(target))check(target);
    });
    const observer=new MutationObserver(records=>{
      if(stopped||ctx.disposed||document.hidden)return;
      const homes=new Set();
      let reconcile=false;
      for(const record of records){
        const target=record.target;
        if(record.type==='attributes'){
          if(target.matches(homeRoot))homes.add(target);
          else {forget(target);anchorTimes.delete(target);reconcile=true}
          continue;
        }
        if(!record.addedNodes.length)continue;
        if(target.closest?.('[data-codex-plus-ext],[data-measured-turn],[data-virtualized-turn],[data-message-author-role]'))continue;
        for(const node of record.addedNodes){
          if(node.nodeType!==1||!node.isConnected||node.hasAttribute('data-codex-plus-ext'))continue;
          if(node.matches(homeRoot))homes.add(node);
          else if(node.childElementCount){
            const nested=node.querySelector(homeRoot);
            if(nested)homes.add(nested);
          }
        }
      }
      for(const node of waiting)if(!node.isConnected)forget(node);
      for(const node of homes)check(node);
      if(reconcile||[...views].some(v=>!alive(v))){repairAt=0;schedule()}
    });
    observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,
      attributeFilter:['data-composer-placement','data-codex-composer-root']});
    const visible=()=>{
      if(!document.hidden)for(const node of document.querySelectorAll(homeRoot))check(node);
    };
    ctx.listen(document,'visibilitychange',visible);
    if(window.navigation?.addEventListener)
      ctx.listen(window.navigation,'currententrychange',()=>{lastNavigation=clock()});
    visible();
    return ()=>{stopped=true;observer.disconnect();resize?.disconnect();waiting.clear()};
  }
  barHandle=ctx.registerSlot({slot:'composer.below',render:mount});
  homeHandle=ctx.registerSlot({slot:'home.above',render:mount});
  // Optional read-only SDK service. Return only a daily aggregate, never project or thread metadata.
  let rollup=null,stabilityRepairCount=0,stabilityRepairAt=0,stabilityMountAt=0;
  const stabilityStatus=()=>({
    home:[...views].some(v=>alive(v)&&v.home),
    bar:[...views].some(v=>alive(v)&&!v.home),
    at:stabilityMountAt||null,
    repairAt:stabilityRepairAt||null,
    repairs:stabilityRepairCount
  });
  ctx.provide?.('xiningUsageDailyV1',{
    report(){const value=cached();return value?.days?xiYesterday(value):null},
    previousLayout(){
      const prior=ctx.storage?.get('companion-layout-v1');
      return prior&&{size:prior.size,y:prior.y,side:prior.side,collapsed:prior.collapsed};
    },
    read(refresh=false){
      if(ctx.disposed)return;
      const snap=cached();
      if(!homeJob&&(refresh||!snap?.activityUntil||Date.now()-snap.at>30000))loadHome();
      if(!snap?.activityUntil)return;
      if(rollup?.at!==snap.at){
        let today=0;
        const key=day(new Date(snap.at));
        for(const group of snap.groups)for(const row of group[3])if(row[0]===key)today+=row[3];
        rollup={at:snap.at,activityUntil:snap.activityUntil,today,limits:snap.limits};
      }
      return {...rollup,limits:rollup.limits.map(r=>r.slice())};
    }
  });
  ctx.provide?.('xiningUsageDetailsV1',{
    isOpen:()=>details.visible(),
    openToday(){
      const active=[...views].find(v=>alive(v)&&!v.home)||[...views].find(alive);
      return !!active&&!ctx.disposed&&details.open(active.root);
    }
  });
  // The dragon can request a shared, local preheat without reaching into the
  // usage renderer. The same in-flight home snapshot is reused by the normal
  // dashboard path, so a click never starts duplicate Python workers.
  ctx.provide?.('xiningUsagePreheatV1',{
    run(){
      if(ctx.disposed)return Promise.reject(Error('界面已关闭'));
      return loadHome(false);
    }
  });
  ctx.provide?.('xiningUsageStabilityV1',{
    version:ctx.manifest?.version||'',
    status:stabilityStatus,
    repair(){
      if(ctx.disposed)return Promise.reject(Error('界面已关闭'));
      stabilityRepairCount++;stabilityRepairAt=Date.now();repairAt=0;schedule(true);
      return Promise.resolve(stabilityStatus());
    }
  });
  if(canObserveTree)ctx.effect(watchComposers);
  ctx.listen(document,'pointerdown',e=>{if(isNewChat(e))prime()},{capture:true,passive:true});
  ctx.listen(document,'click',onNewChat,{capture:true,passive:true});
  ctx.effect?.(()=>()=>{details.detach();idleTask?.();idleTask=null;dropPrepared();pendingClick=null});
  ctx.onScan(()=>schedule(),{phase:'light'});
  const wake=()=>{if(document.hidden)pendingClick=null;repairAt=0;schedule(true)};
  ctx.listen(document,'visibilitychange',wake);
  ctx.listen(window,'focus',wake);
  ctx.listen(window,'pageshow',wake);
  ctx.setInterval(()=>schedule(),350);
  schedule();
});
