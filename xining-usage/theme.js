const xiTheme = `
 :host{display:block;width:100%;min-width:0;pointer-events:auto;font:12px/1.48 "Segoe UI","Microsoft YaHei UI",sans-serif;font-variant-numeric:tabular-nums;color:var(--color-token-text-primary,CanvasText);text-align:left;
   --base:var(--color-token-main-surface-primary,Canvas);--tile:color-mix(in srgb,currentColor 5%,var(--base));
   --muted:color-mix(in srgb,currentColor 66%,var(--base));--line:color-mix(in srgb,currentColor 10%,transparent);
   --active:color-mix(in srgb,currentColor 12%,var(--base));--accent:light-dark(#2866bb,#89b9fc)}
 *{box-sizing:border-box} [hidden]{display:none!important}
 .frame{container-type:inline-size;max-width:558px;margin:0 auto;width:100%}
 .frame article{max-height:min(51vh,480px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
 article[data-stale]:before{content:"上次成功读取的统计，正在重试";display:block;margin-bottom:6px;color:var(--muted)}
 article[data-refreshing] .scope{font-size:0}
 article[data-refreshing] .scope:after{content:"更新中…";font-size:11px}
 .actions nav{margin-left:auto}
 .row b{min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
 .row span{white-space:nowrap}
 .tile:last-child strong{font-size:14px}
 .day,.day-legend i{background:var(--shade,var(--tile))}
 [data-level="1"]{--shade:light-dark(#d8e7fb,#293950);--ink:light-dark(#143961,#deebff)}
 [data-level="2"]{--shade:light-dark(#a7cdf9,#354e72);--ink:light-dark(#0d305a,#edf4ff)}
 [data-level="3"]{--shade:light-dark(#73aef4,#40639b);--ink:light-dark(#09213e,#fff)}
 [data-level="4"]{--shade:light-dark(#3375bd,#6eacec);--ink:light-dark(#fff,#071c33)}
 [data-level="5"]{--shade:light-dark(#1c569f,#98d0ff);--ink:light-dark(#fff,#062342)}
 .day:hover:not(:disabled){outline:1px solid var(--accent);outline-offset:1px}
 .bar{display:flex;align-items:center;justify-content:safe center;gap:clamp(9px,1.7%,16px);flex-wrap:nowrap;
   width:100%;min-width:0;min-height:19px;padding:0 2px;white-space:nowrap;overflow-x:auto;overflow-y:hidden;
   scrollbar-width:none;overscroll-behavior-x:contain;color:var(--color-token-text-secondary,var(--muted));font-size:12px;line-height:max(18px,1.2em)}
 .bar>[data-metric]{flex:none}
 .bar .speed-value{display:inline-block;width:4.55ch;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
 .bar[data-running] .metric b{min-width:7.2ch}
 .bar[data-running] :is([data-metric=cache],[data-metric=context]) b{min-width:6ch}
 .bar[data-running] [data-metric=elapsed]{min-width:4.5ch}
 .bar[data-running]:is([data-fit=short],[data-fit=mini]) .metric:after{min-width:5.1ch;text-align:right}
 .bar:focus-visible,.bar [role=button]:focus-visible{outline-offset:-2px}
 .bar[data-scroll]{scroll-padding-inline:8px}
 .bar[data-scroll]:focus-visible{outline:1px solid var(--accent)}
 .metric{display:inline-flex;gap:4px;align-items:center;white-space:nowrap}
 .bar[data-fit]{gap:.66em}
 .bar[data-fit] .metric{gap:3px}
 .bar:is([data-fit=text],[data-fit=short]) .metric svg{display:none}
 .bar[data-fit=short] .caption{display:none}
 .bar[data-fit=short] .metric:before{content:attr(data-brief)}
 .bar[data-fit=short] .ring{display:none}
 .bar:is([data-fit=icons],[data-fit=mini]) .caption{display:none}
 .bar:is([data-fit=mini],[data-fit=short]){gap:.5em}
 .bar:is([data-fit=mini],[data-fit=short]) .metric{gap:2px}
 .bar:is([data-fit=mini],[data-fit=short]) .metric b{display:none}
 .bar:is([data-fit=mini],[data-fit=short]) .metric:after{content:attr(data-mini);font-weight:500}
 .bar[data-fit=mini]:not([data-small]) .metric{font-size:max(10px,.94em)}
 .bar[data-small]{gap:3px}
 .bar[data-running][data-small] [data-metric=elapsed]{min-width:0}
 .bar[data-running][data-small] .metric:after{min-width:0}
 .bar[data-small] .speed-value{width:4.5ch}
 .bar[data-small] .rate{letter-spacing:-.15px}
 .bar[data-small] .metric{font-size:max(10px,.835em);gap:1px}
 .bar[data-small] .metric :is(svg,.ring){width:10px;height:10px}
 .bar[data-small] .rate{font-size:clamp(10px,.835em,13px);word-spacing:-.5px}
 .metric b{font-weight:500}
 .metric:hover{color:var(--color-token-text-primary,CanvasText)}
 .metric svg,.ring{width:13px;height:13px;flex:none}
 .ring{border-radius:50%;background:conic-gradient(currentColor var(--arc,0%),color-mix(in srgb,currentColor 22%,transparent) 0);mask:radial-gradient(closest-side,transparent 66%,black 73%)}
 .bar[data-stale]{opacity:.7}
 article{background:linear-gradient(180deg,#697caa18,transparent 24%),var(--base);border:1px solid #838da445;border-radius:12px;padding:14px;box-shadow:0 8px 22px #0002}
 nav,header,.actions,footer,.row{display:flex;align-items:center;gap:6px}
 header,footer,.row{justify-content:space-between}
 button,select{font:inherit;cursor:pointer;color:inherit;background:var(--tile);border:1px solid var(--line);border-radius:6px;height:26px;padding:0 9px}
 nav{background:#0002;border-radius:18px;gap:0;padding:2px}
 nav button{color:var(--muted);border-color:transparent;background:transparent;border-radius:16px;height:24px}
 button:hover,button.on{color:inherit;background:var(--active)}button.on{font-weight:600}
 .actions{margin:10px 0;flex-wrap:wrap}select{flex:1;min-width:65px;max-width:180px}option{background:var(--tile)}
 .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
 .tile{border:1px solid var(--line);background:var(--tile);padding:9px;border-radius:6px;min-width:0}
 small,footer{color:var(--muted);font-size:11px}
 strong,small{white-space:nowrap;display:block;overflow:hidden;text-overflow:ellipsis}
 strong{font:650 16px/25px 'Segoe UI','Microsoft YaHei';font-variant-numeric:tabular-nums}
 .heat{display:grid;grid-template-rows:repeat(7,1fr);grid-auto-flow:column;grid-template-columns:repeat(27,minmax(0,1fr));gap:3px;margin:12px 0 9px}
 .calendar{position:relative;margin-top:17px}
 .calendar .heat{margin-top:0}
 .heat .day{appearance:none;width:100%;min-width:0;aspect-ratio:1;height:auto;padding:0;border:0;border-radius:2px}
 .heat .day[data-current],.heat .day:focus-visible{outline:1.5px solid var(--accent);outline-offset:1px}
 .heat .day:disabled{opacity:.36;cursor:default}
 .bubble{pointer-events:none;position:absolute;z-index:2;box-shadow:0 4px 16px #0003;padding:6px 10px;border:1px solid var(--line);background:var(--base);border-radius:8px;font-size:12px;font-weight:600;max-width:100%;text-align:center;overflow-wrap:anywhere}
 .day-caption,.day-legend{display:flex;align-items:center}
 .day-caption{justify-content:space-between;gap:6px;min-height:19px}
 .day-label{white-space:normal;overflow-wrap:anywhere;line-height:17px}
 .day-legend{gap:3px;flex:none}
 .day-legend i{height:9px;width:10px;border-radius:2px}
 .day-legend span:first-child{margin-right:2px}
 .day-legend span:last-child{margin-left:2px}
 .day-caption[data-inspecting] .day-legend{display:none}
 .heat[data-span="7"]{--day-columns:7;--space:6px;--tile-height:85px}
 .heat[data-span="30"]{--day-columns:10;--space:4px;--tile-height:40px}
 .heat:is([data-span="7"],[data-span="30"]){
   grid-template-columns:repeat(var(--day-columns),minmax(0,1fr));
   grid-template-rows:none;grid-auto-rows:var(--tile-height);grid-auto-flow:row;gap:var(--space)
 }
 .heat:not([data-span="0"]) .day{
   aspect-ratio:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;
   border-radius:5px;gap:1px;line-height:1.22;font-variant-numeric:tabular-nums;
   min-height:0;white-space:nowrap;color:var(--ink,var(--muted));background:var(--shade,var(--tile))
 }
 .heat[data-span="30"] .day:not([data-level]) .day-amount{display:none}
 .heat[data-span="0"] .day:hover{background:var(--shade,var(--tile))}
 .heat:not([data-span="0"]) .day[aria-current="date"]{box-shadow:inset 0 0 0 1.5px currentColor}
 .heat[data-span="7"] .day{border-radius:7px;gap:4px}
 .weekday,.day-date{font-size:11px;font-weight:450}
 .day-amount,.day-tiny{font-size:11px;font-weight:650;letter-spacing:-.12px}
 .day-tiny{display:none}
 .heat[data-span="7"] .day-date{font-size:13px;font-weight:500}
 .heat[data-span="7"] .day-amount{font-size:14px;margin-top:3px}
 .heat:not([data-span="0"]) .day:is(:hover,:focus-visible,[data-current]){outline:2px solid var(--accent);outline-offset:1px}
 footer{margin-top:10px;border-top:1px solid var(--line);padding-top:9px}
 .row{padding:12px 3px;border-bottom:1px solid var(--line)}
 .quotas{display:grid;grid-template-columns:repeat(auto-fit,minmax(174px,1fr));gap:8px;margin:12px 0 16px}
 .quota{background:var(--tile);border:1px solid var(--line);border-radius:9px;padding:12px;min-width:0}
 .quota strong{font-size:22px;line-height:32px;margin:3px 0}
 .quota small{white-space:normal;line-height:1.6}
 .quota .track{height:5px;background:var(--line);border-radius:4px;margin:5px 0 9px;overflow:hidden}
 .quota .track div{height:100%;background:var(--accent);border-radius:4px}
 .quota .low{background:light-dark(#a34e0b,#f6ae68)!important}
 .quota .urgent{background:light-dark(#bb2626,#ff7e81)!important}
 .activity{display:flex;height:89px;gap:4px;align-items:stretch;margin:12px 0 6px;border-bottom:1px solid var(--line)}
 .activity button{display:flex;align-items:flex-end;justify-content:center;flex:1;min-width:0;height:100%;border:none;padding:0;border-radius:0;background:none}
 .activity button span{background:var(--accent);border-radius:3px 3px 0 0;width:100%;max-width:32px;opacity:.7}
 .activity button:hover span,.activity button:focus span,.activity button[aria-pressed=true] span{opacity:1}
 .activity button[aria-pressed=true]{background:var(--line)}
 .trendhead{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:space-between}
 .activity-note{min-height:20px;margin-top:7px;font-variant-numeric:tabular-nums}
 @container (max-width:465px){
   .heat[data-span="30"]{--day-columns:6;--tile-height:33px}
   .heat[data-span="7"]{--space:4px;--tile-height:72px}
   .heat[data-span="7"] .day-amount{font-size:12px}
   .heat[data-span="7"] .day-date{font-size:11px}
 }
 @container (max-width:420px){
   article{padding:9px}.scope{display:none}.grid{gap:4px}.tile{padding:6px}.tile small:last-child{display:none}
   .heat{gap:2px}button,select{padding:0 5px}.actions{gap:4px}
 }
 @container (max-width:366px){
   .heat[data-span="7"]{--space:3px;--tile-height:65px}
   .heat[data-span="7"] .day{border-radius:4px;gap:3px}
   .heat[data-span="7"] .day-amount{display:none}
   .heat[data-span="7"] .day-tiny{display:inline;font-size:10px}
   .heat[data-span="7"] .day-date,.weekday{font-size:10px}
   .heat[data-span="30"]{--space:3px}
   .day-legend{gap:2px}.day-legend i{width:7px;height:7px}
 }
 @container (max-width:308px){
   .heat[data-span="30"]{--day-columns:5}
   .day-legend{display:none}
 }
 @container (max-width:310px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.actions nav{margin-left:0}}
 @media (max-height:800px){
   article{padding:9px 12px}.grid{gap:5px}.tile{padding:5px 8px}.tile small:last-child{display:none}
   .calendar{margin-top:9px}.heat .day{aspect-ratio:1.42}.actions{margin:7px 0}footer{display:none}
   .heat[data-span="30"]{--tile-height:33px}
   .heat[data-span="7"]{--tile-height:68px}
   .heat[data-span="7"] .day{gap:2px}
 }
`;
