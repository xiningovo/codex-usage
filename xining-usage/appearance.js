const xiPalette={
 native:['跟随 Codex','','',''],ice:['冰晶白龙','#eef6ff','#283750','#4d7bca'],
 sky:['星空','#10192f','#edf1ff','#9ebcff'],aurora:['极光','#0c2229','#e4faf6','#64dfcd'],
 blossom:['樱花','#fff1f6','#522e43','#bb4173'],black:['纯黑','#000000','#fafafa','#cacaca']
};
const xiItems={total:'累计',conversation:'本对话',turn:'本轮',cache:'缓存命中',context:'上下文',speed:'平均与瞬时速度',elapsed:'耗时'};
function xiAppearance(ctx){
 const defaults=()=>({theme:'native',animation:'off',opacity:100,blur:0,radius:12,font:12,color:'',
   order:Object.keys(xiItems),hidden:[]});
 let s=defaults();
 try{
   const value=ctx.storage?.get('appearance-v1');
   if(value&&Object.hasOwn(xiPalette,value.theme)&&Array.isArray(value.hidden)&&
      Array.isArray(value.order)&&[...new Set(value.order)].sort().join()===Object.keys(xiItems).sort().join())s={...s,...value};
 }catch{}
 const attached=new Set();
 function palette(host){
   const [,bg,fg,accent]=xiPalette[s.theme];
   for(const [name,v] of Object.entries({'--base':bg,'--accent':accent,'color':fg,'--glass':s.opacity+'%','--blur':s.blur+'px','--curve':s.radius+'px'}))
     if(v)host.style.setProperty(name,v);else host.style.removeProperty(name);
   host.style.colorScheme=['ice','blossom'].includes(s.theme)?'light':['sky','aurora','black'].includes(s.theme)?'dark':'';
   host.dataset.palette=s.theme;
 }
 function style(root){
   const host=root.host,frame=root.querySelector('.frame'),bar=root.querySelector('.bar');
   if(!host)return;
   if(frame){
     let layer=root.querySelector('.ambience');
     if(!layer){
       layer=el('div','ambience','',root);layer.setAttribute('aria-hidden','true');
       frame.before(layer);
     }
     if(layer.dataset.effect!==s.animation){
       layer.dataset.effect=s.animation;layer.replaceChildren();
       if(s.animation!=='off')for(let i=0;i<25;i++){
         const particle=el('i','','',layer);
         particle.style.left=(i*37%101)+'%';particle.style.top=(i*57%99)+'%';
         particle.style.animationDelay=-(i*7%17)+'s';particle.style.animationDuration=(10+i*3%11)+'s';
         particle.style.setProperty('--scale',String(.55+i%5*.21));
       }
     }
     palette(host);
   }
   if(bar){
     bar.style.fontSize=s.font+'px';bar.style.color=s.color||'';
     for(const n of bar.querySelectorAll('[data-metric]')){
       n.style.order=s.order.indexOf(n.dataset.metric);
       n.toggleAttribute('data-off',s.hidden.includes(n.dataset.metric));
     }
     bar.refit?.();
   }
 }
 function save(){
   try{ctx.storage?.set('appearance-v1',{...s,hidden:[...s.hidden],order:[...s.order]})}catch{}
   for(const root of attached)style(root);
 }
 function settings(card){
   const section=el('section','custom','',card);
   const palettes=el('div','actions','',section);
   for(const [key,[name,bg,,accent]] of Object.entries(xiPalette)){
     const button=xiBtn(palettes,name,()=>{s.theme=key;save();redraw()},s.theme===key);
     button.style.borderBottom='3px solid '+(accent||'var(--accent)');
   }
   function redraw(){section.remove();settings(card)}
   const grid=el('div','custom-grid','',section);
   const effects=el('select','','',el('label','','动态背景',grid));
   for(const [value,label] of [['off','关闭'],['snow','雪花'],['star','星光'],['spark','粒子'],['petal','花瓣']]){
     const opt=el('option','',label,effects);opt.value=value;opt.selected=s.animation===value;
   }
   effects.onchange=()=>{s.animation=effects.value;save()};
   for(const [name,k,min,max,suffix] of [['不透明度','opacity',45,100,'%'],['背景模糊','blur',0,30,'px'],['圆角','radius',0,30,'px'],['用量条字号','font',10,17,'px']]){
     const field=el('label','','',grid),caption=el('span','','',field);
     const slider=el('input','','',field);slider.type='range';slider.min=min;slider.max=max;slider.value=s[k];
     const show=()=>caption.textContent=name+' '+s[k]+suffix;
     show();slider.oninput=()=>{s[k]=Number(slider.value);show();save()};
   }
   const color=el('input','','',el('label','','用量条颜色',grid));color.type='color';color.value=s.color||'#9982e0';
   color.oninput=()=>{s.color=color.value;save()};
   xiBtn(grid,'跟随文字颜色',()=>{s.color='';save();redraw()});
   el('div','report-note','用量条项目 · 勾选显示，用箭头调整顺序',section);
   for(const [idx,k] of s.order.entries()){
     const row=el('div','sort-item','',section);
     const label=el('label','','',row),check=el('input','','',label);check.type='checkbox';check.checked=!s.hidden.includes(k);
     el('span','',xiItems[k],label);
     check.onchange=()=>{
       if(check.checked)s.hidden=s.hidden.filter(v=>v!==k);
       else if(s.hidden.length<s.order.length-1)s.hidden.push(k);else check.checked=true;
       save()
     };
     for(const step of [-1,1]){
       const b=xiBtn(row,step===-1?'↑':'↓',()=>{
         s.order.splice(idx,1);s.order.splice(idx+step,0,k);save();redraw();
       });
       b.disabled=!s.order[idx+step];b.setAttribute('aria-label',(step<0?'上移':'下移')+xiItems[k]);
     }
   }
   xiBtn(section,'恢复默认外观',()=>{s=defaults();save();redraw()});
 }
 return {settings,style,palette,attach(root){attached.add(root);style(root)},detach(root){attached.delete(root)}};
}
const xiAdditionalTheme=`
 :host([data-palette]){position:relative;isolation:isolate;overflow:visible}
 .frame{position:relative;isolation:isolate}
 :host([data-palette]:not([data-palette=native])) .day[data-level]{--shade:color-mix(in srgb,var(--accent) var(--heat),var(--base));--ink:currentColor}
 [data-level="1"]{--heat:18%}[data-level="2"]{--heat:31%}[data-level="3"]{--heat:45%}[data-level="4"]{--heat:56%}[data-level="5"]{--heat:67%}
 :host([data-palette=ice]) .day[data-level="5"],:host([data-palette=blossom]) .day[data-level="5"]{--ink:#fff}
 :host([data-palette=sky]) .day[data-level="5"],:host([data-palette=aurora]) .day[data-level="5"],:host([data-palette=black]) .day[data-level="5"]{--ink:#111824}
 .frame article,.insight-dialog{position:relative;border-radius:var(--curve,12px);background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 8%,transparent),transparent 42%),color-mix(in srgb,var(--base) var(--glass,100%),transparent);backdrop-filter:blur(var(--blur,0px))}
 :host([data-palette="black"]) article{background:color-mix(in srgb,#000 var(--glass,100%),transparent)}
 .frame article header{flex-wrap:wrap;gap:4px}
 header nav,.actions{flex-wrap:wrap}
 .frame button:focus-visible,.bar [role=button]:focus-visible{outline:2px solid var(--accent)}
 .ambience{position:absolute;inset:-72px 0 -45px;overflow:hidden;pointer-events:none;z-index:-1;mask-image:linear-gradient(transparent,#000 12%,#000 87%,transparent)}
 .ambience[data-effect=off]{display:none}
  .ambience:not([data-effect=off]){background:radial-gradient(ellipse at bottom left,color-mix(in srgb,var(--accent) 25%,transparent),transparent 70%),radial-gradient(ellipse at 80% 20%,#9674d826,transparent 65%)}
 .ambience i{position:absolute;width:5px;height:5px;border-radius:50%;background:var(--accent);box-shadow:0 0 8px var(--accent);animation:xi-snow 15s linear infinite}
 .ambience[data-effect=star] i{animation-name:xi-stars;width:3px;height:3px}
 .ambience[data-effect=spark] i{animation-direction:reverse;width:9px;height:9px;background:#7dc9c974}
 .ambience[data-effect=petal] i{background:#ef96bb;width:8px;height:11px;border-radius:95% 15%;box-shadow:none}
 .ambience[data-effect=snow] i{background:#effaff;border:1px solid #afcff6}
 @keyframes xi-snow{0%{transform:translate(-18px,-360px) rotate(0) scale(var(--scale));opacity:0}25%,75%{opacity:.85}100%{transform:translate(65px,365px) rotate(260deg) scale(var(--scale));opacity:0}}
 @keyframes xi-stars{0%,50%,100%{opacity:.2}25%,75%{opacity:1;transform:scale(1.5)}}
 @media(prefers-reduced-motion:reduce){.ambience i{animation:none}}
 .bar [data-off]{display:none}.bar [role=button]{cursor:pointer}.bar [role=button]:hover{text-decoration:underline}
 .bar .rate{white-space:nowrap;color:var(--color-token-text-secondary,inherit);font-size:.94em}
 .insight-dialog{width:min(530px,90vw);max-height:75vh;color:inherit;background:var(--base);border:1px solid var(--line);padding:16px;overscroll-behavior:contain;overflow:auto}
 .insight-dialog::backdrop{background:#05091d50}
 .custom-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(176px,1fr));gap:6px 14px}
 .custom-grid label,.sort-item,.sort-item label{display:flex;align-items:center;justify-content:space-between;gap:5px}
 .custom-grid input{min-width:0;width:42%;accent-color:var(--accent)}
 .sort-item{padding:4px 0;border-top:1px solid var(--line)}
 .sort-item label{margin-right:auto;cursor:pointer}
 .sort-item input{accent-color:var(--accent)}
 .custom button,.actions button{height:25px}
 .sort-item button{height:21px}
 .frame button:disabled{opacity:.45;cursor:default}
 .report-grid .tile small:last-child{display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
 .report-grid .tile strong{white-space:normal;line-height:1.35;padding-block:2px}
 .report-title{margin:10px 0}.report-title span{color:var(--accent)}
 .report-note,.report-status{font-size:11px;color:var(--muted);line-height:1.6;overflow-wrap:anywhere;margin:8px 0}
 .trend,.context-chart,.speed-chart{position:relative;display:flex;align-items:end;height:86px;gap:3px;margin:10px 0 5px;background:repeating-linear-gradient(0deg,var(--line) 0 1px,transparent 1px 25%);border-bottom:1px solid var(--line)}
 .trend button{position:relative;display:flex;flex:1;align-items:end;min-width:0;max-width:60px;height:100%;padding:0;border:none;background:none}
 .trend button:hover{background:var(--tile)}
 .trend i{width:100%;border-radius:3px 3px 0 0;background:color-mix(in srgb,var(--accent) 80%,transparent)}
 .trend span{position:absolute;left:50%;width:6px;height:6px;background:#eda34d;border-radius:50%;transform:translate(-50%,50%);box-shadow:0 0 0 1px var(--base)}
 .daily-split{display:block;margin-top:14px;border-top:1px solid var(--line);padding-top:10px}
 .periods{display:flex;gap:3px;margin:7px 0 4px}
 .periods button{display:flex;align-items:center;flex-direction:column;flex:1;min-width:0;height:auto;border:0;padding:3px 0;background:transparent}
 .periods button.on,.periods button:is(:hover,:focus-visible){background:var(--tile)}
 .periods button span{display:flex;width:78%;height:66px;align-items:flex-end;gap:2px}
 .periods button i{background:var(--accent);flex:1;border-radius:3px 3px 0 0}
 .periods button i+i{opacity:.36}
 .periods small{max-width:100%;font-size:10px;margin-top:3px}
 .period-caption{color:var(--muted)}
 .model-item{padding:10px 1px;border-bottom:1px solid var(--line)}
 .model-item b:first-child{overflow-wrap:anywhere;min-width:0}
 .model-item b:last-child{color:var(--accent)}
 .model-meter,.model-meter i{height:4px;border-radius:9px}
 .model-meter{background:var(--line);margin:6px 0}
 .model-meter i{display:block;background:var(--accent)}
 .model-baseline{font-size:11.5px;line-height:1.6;background:var(--tile);padding:8px 10px;border-radius:8px;color:var(--muted);margin-top:7px}
 .model-bars{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(195px,100%),1fr));gap:3px 18px;padding:5px 0}
 .model-bars>div{display:grid;grid-template-columns:26px 1fr auto;align-items:center;gap:6px;color:var(--muted);font-size:11px}
 .model-bars>div+div i{background:light-dark(#16866e,#58c6b3)}
 .speed-tools{margin-top:8px;gap:5px;color:var(--muted);font-size:11px}
 .speed-tools nav{flex-wrap:wrap}.speed-tools button{padding-inline:6px}
 .speed-scale{color:var(--muted);font-size:10.5px;text-align:right;margin:5px 0 -4px}
 .speed-scale+.speed-label{margin-top:4px}
 .report-title{flex-wrap:wrap}
 .report-title b{white-space:normal}
 .speed-chart:focus-visible{outline:1px solid var(--accent)}
 .model-numbers{color:var(--muted);font-size:11px}
 .data-save small{white-space:normal;overflow-wrap:anywhere;margin-right:auto}
 .speed-head{margin-top:12px;--instant:light-dark(#b35210,#ffb66d)}
 .speed-head button:nth-child(2){color:var(--accent)}
 .speed-head button:last-child{color:var(--instant)}
 .speed-chart{--instant:light-dark(#b35210,#ffb66d);cursor:crosshair}
 .speed-chart path{fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
 .bar [data-metric=speed][role=button]{cursor:pointer}
 .speed-label,.trend-label{margin:10px 0 4px;font-size:11.5px;font-variant-numeric:tabular-nums}
 .rank-line{position:relative;display:grid;grid-template-columns:25px minmax(0,1fr) auto;align-items:center;width:100%;height:34px;text-align:left;padding:0 8px;margin:5px 0;border:0;background:linear-gradient(to right,color-mix(in srgb,var(--accent) 14%,transparent) var(--width),var(--tile) var(--width));border-radius:7px}
 .rank-line span,.turn-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .turn-row{display:grid;grid-template-columns:1.6fr 1fr 1.15fr .76fr .66fr;text-align:right;gap:4px;font-size:11.5px;padding:6px 0;border-bottom:1px solid var(--line)}
 .turn-row span:first-child{text-align:left}.turn-head{color:var(--muted);font-size:11px}
 .context-chart svg,.speed-chart svg{width:100%;height:100%}
 .context-chart polyline{stroke:var(--accent);stroke-width:1.7;fill:none;vector-effect:non-scaling-stroke}
 .context-chart i,.context-chart b,.speed-chart i{position:absolute;height:100%;width:1px;background:currentColor;opacity:.55}
 .context-chart b{background:#eca84c;width:2px}
 @container (max-width:460px){.frame header .scope{display:none}header nav button{padding:0 6px;font-size:11px}}
`;
