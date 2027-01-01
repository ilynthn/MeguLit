(function installMenuLayout(){
 'use strict';
 if(!document.documentElement||!window.__megulitChinese?.openSettings){document.addEventListener('DOMContentLoaded',installMenuLayout,{once:true});return;}
 const bridge=window.__megulitChinese;if(bridge.menuLayoutInstalled)return;bridge.menuLayoutInstalled=true;
 const ABOUT_HTML='';
 const categories=[['translate','翻译'],['text','文字'],['calibrate','校准'],['mask','内嵌'],['video','影视'],['learn','学习'],['voice','语音'],['log','记录'],['misc','外观'],['hotkeys','热键'],['about','关于']];
 /* 没有游戏的宿主（书架、漫画、日报）只有其中几页，并且记住自己上次停在哪一页：游戏里默认的「校准」在那里不存在，
    拿它当默认页面板就是空的（2026-12-04）。有哪几页由宿主说（web/reader/library-bootstrap.js），这里只照办。 */
 const hostMenu=window.__megulitReaderHost?.menu||null,TAB_KEY=hostMenu?.key||'megulit-menu-tab',offered=key=>hostMenu?.tabs?hostMenu.tabs.includes(key):key!=='video'/* 看影视时才有（web/reader/video-host.js） */;
 const style=document.createElement('style');style.textContent=`
 .megulit-cn-dialog { --menu-bg:var(--theme-surface,#18181b);--menu-border:var(--theme-border,#34343a);--menu-accent:var(--theme-primary,#e0495a); background:var(--menu-bg)!important;color:var(--theme-text,#e8e9ec)!important;border:1px solid var(--menu-border)!important;border-radius:16px!important;box-shadow:0 16px 60px #0005!important;padding:0!important;width:520px!important;max-width:calc(100vw - 24px)!important;max-height:calc(var(--megulit-screen-height,100vh) - 24px)!important;overflow:hidden!important;font:14px/1.55 'Microsoft YaHei',sans-serif!important; }
 .megulit-cn-dialog form { display:flex;flex-direction:column;height:min(730px,calc(var(--megulit-screen-height,100vh) - 26px));margin:0; }
 /* The native region uses the fixed-size form's outer box. Lay out its controls
    when the bridge releases the transparent panel for painting. */
 .megulit-cn-dialog[data-surface-pending] > form { content-visibility:hidden; }
 .megulit-menu-header { padding:19px 22px 12px;flex-shrink:0; }
 .megulit-menu-header h3 { font-size:18px!important;letter-spacing:.03em;margin:0 0 3px!important; }
    /* The menu itself takes focus when opened: no focus ring around its corners (user, 2026-11-02). */
    .megulit-cn-dialog:focus,.megulit-cn-dialog:focus-visible { outline:none!important; }
 .megulit-menu-header small { margin:0!important;color:var(--theme-textSecondary,#aaa)!important;font-size:11px; }
 .megulit-menu-tabs { display:flex;flex-direction:column;gap:4px;width:82px;padding:12px 8px;border-right:1px solid var(--menu-border);grid-column:1;grid-row:2; } .megulit-cn-dialog form{display:grid!important;grid-template-columns:98px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}.megulit-menu-header{grid-column:1 / -1}.megulit-menu-content{grid-column:2;grid-row:2}.megulit-cn-dialog footer{grid-column:1 / -1}
 .megulit-menu-tabs button { flex:1;padding:8px 4px;border:0;border-radius:8px;background:transparent;color:var(--theme-textSecondary,#aaa);font:inherit;cursor:pointer; }
 .megulit-menu-tabs button[aria-selected=true] { background:color-mix(in srgb,var(--menu-accent) 17%,transparent);color:var(--megulit-picture-accent,var(--menu-accent));font-weight:700; }
 .megulit-menu-content { overflow:auto;min-height:0;flex:1;padding:10px 22px 20px; }
 .megulit-cn-dialog .megulit-gal-fields,.megulit-cn-dialog .megulit-learning-panel { border:0!important;padding:0!important;margin:0!important;min-width:0; }
 .megulit-cn-dialog .megulit-gal-fields > legend { display:none; }
 .megulit-cn-dialog label { margin-top:12px!important;color:var(--theme-text,#e8e9ec)!important;font-size:13px; }
 .megulit-cn-dialog input,.megulit-cn-dialog select { background:var(--theme-background,#0d0d0f)!important;color:var(--theme-text,#e8e9ec)!important;border:1px solid var(--menu-border)!important;border-radius:8px!important;padding:8px 10px;accent-color:var(--menu-accent)!important; }
 .megulit-cn-dialog input[type=range] { padding:0!important;border:0!important;margin-top:10px; }
 .megulit-cn-dialog input[type=checkbox] { accent-color:var(--menu-accent)!important; }
 .megulit-cn-dialog input[type=color] { width:100%;height:35px!important;padding:4px!important; }
 .megulit-cn-dialog small { color:var(--theme-textSecondary,#aaa)!important;font-size:11px!important;line-height:1.6!important; }
 .megulit-cn-dialog details { border-color:var(--menu-border)!important;padding-top:13px!important;margin-top:16px!important; }
 .megulit-cn-dialog summary { color:var(--theme-text,#e8e9ec)!important;font-size:13px;font-weight:600; }
 .megulit-cn-dialog button { color:var(--theme-text,#e8e9ec);background:var(--theme-background,#0d0d0f);border-color:var(--menu-border);font:inherit; }
 .megulit-cn-dialog footer { border-top:1px solid var(--menu-border);padding:12px 20px;margin:0!important;background:var(--menu-bg);flex-shrink:0; }
 /* Over the game the menu is translucent; its picture and opacity come from background.js (Misc tab). No
    backdrop-filter: re-blurring the whole transparent overlay every frame made other video on the PC stutter. */
 body.megulit-ui-translation .megulit-cn-dialog { background:color-mix(in srgb,var(--theme-surface,#18181b) 72%,transparent)!important; }
 body.megulit-ui-translation .megulit-cn-dialog footer { background:transparent; }
 .megulit-cn-dialog footer button { border-radius:8px!important;padding:7px 16px!important;background:transparent!important;color:var(--theme-text,#e8e9ec)!important;border:1px solid var(--menu-border)!important; }
 .megulit-cn-dialog footer button[type=submit] { background:var(--menu-accent)!important;border-color:var(--menu-accent)!important;color:var(--megulit-picture-on-accent,#fff)!important; }
 .megulit-cn-dialog [data-menu-category][hidden],.megulit-cn-dialog .megulit-gal-fields[hidden] { display:none!important; }
 .megulit-menu-resize { position:absolute; z-index:20; touch-action:none }
 .megulit-menu-resize[data-edge=n],.megulit-menu-resize[data-edge=s] { left:12px; right:12px; height:7px; cursor:var(--mg-cursor-resize-ns,ns-resize) }
 .megulit-menu-resize[data-edge=e],.megulit-menu-resize[data-edge=w] { top:12px; bottom:12px; width:7px; cursor:var(--mg-cursor-resize-ew,ew-resize) }
 .megulit-menu-resize[data-edge=n] { top:0 } .megulit-menu-resize[data-edge=s] { bottom:0 } .megulit-menu-resize[data-edge=e] { right:0 } .megulit-menu-resize[data-edge=w] { left:0 }
 .megulit-menu-resize[data-edge=nw],.megulit-menu-resize[data-edge=ne],.megulit-menu-resize[data-edge=sw],.megulit-menu-resize[data-edge=se] { width:14px; height:14px }
 .megulit-menu-resize[data-edge=nw] { top:0; left:0; cursor:var(--mg-cursor-resize-nwse,nwse-resize) } .megulit-menu-resize[data-edge=se] { bottom:0; right:0; cursor:var(--mg-cursor-resize-nwse,nwse-resize) }
 .megulit-menu-resize[data-edge=ne] { top:0; right:0; cursor:var(--mg-cursor-resize-nesw,nesw-resize) } .megulit-menu-resize[data-edge=sw] { bottom:0; left:0; cursor:var(--mg-cursor-resize-nesw,nesw-resize) }
 .megulit-menu-header { cursor:var(--mg-cursor-move,move);touch-action:none;user-select:none;-webkit-app-region:no-drag; }
 body.megulit-ui-translation .megulit-cn-dialog { box-shadow:none!important; }
 /* The window region is a plain rectangle a few px larger than each card, so a soft shadow shows up as a dark band around it. */
 body.megulit-ui-translation :is(.lookup-tooltip,.megulit-selection-card) { box-shadow:none!important; }
 /* Alt+T: the panel unfolds from its horizontal centre line up and down, and folds back to it on close. */
 /* Only scale and opacity are animated, so the compositor runs it at full frame rate; clip-path and blur forced a
    repaint of the whole panel every frame (about 25 fps). "scale" leaves the drag offset in "transform" alone. */
 .megulit-cn-dialog.megulit-menu-enter { transform-origin:50% 50%; will-change:scale,opacity; animation:megulit-menu-unfold .3s cubic-bezier(.16,1,.3,1) both!important; }
 .megulit-cn-dialog[data-leaving] { display:block!important; pointer-events:none!important; transform-origin:50% 50%; will-change:scale,opacity; animation:megulit-menu-fold .17s cubic-bezier(.5,0,.75,0) both!important; }
 @keyframes megulit-menu-unfold { from { scale:.97; opacity:0; } to { scale:1; opacity:1; } }
 @keyframes megulit-menu-fold { from { scale:1; opacity:1; } to { scale:.97; opacity:0; } }
 .megulit-cn-dialog.megulit-menu-enter > * { animation:megulit-menu-content .3s cubic-bezier(.3,0,.2,1) both; }
 @keyframes megulit-menu-content { from { opacity:0; } 35% { opacity:0; } to { opacity:1; } }
 /* Dragging: the panel follows the pointer with a GPU transform and lifts slightly. */
 .megulit-cn-dialog.megulit-menu-dragging { transition:box-shadow .16s ease,scale .16s ease!important; scale:1.006; cursor:grabbing; will-change:transform; }
 .megulit-cn-dialog.megulit-menu-dragging .megulit-menu-header { cursor:grabbing; }
 .megulit-cn-dialog.megulit-menu-settle { transition:scale .2s cubic-bezier(.2,.8,.2,1)!important; }
 body:not(.megulit-ui-translation) .megulit-cn-dialog.megulit-menu-dragging { box-shadow:0 30px 80px rgba(0,0,0,.5)!important; }
 .megulit-cn-dialog .megulit-mask-card { margin-top:14px; padding:2px 14px 14px; border:1px solid var(--mg-line,var(--menu-border)); border-radius:14px; background:color-mix(in srgb,var(--theme-text,#eee) 2.5%,transparent); }
 .megulit-cn-dialog .megulit-mask-card > h4 { margin:12px 0 2px!important; }
 .megulit-cn-dialog .megulit-mask-card .megulit-hooks { margin:10px 0 0; padding:0; border:0; background:transparent; }
 .megulit-cn-dialog .megulit-mask-card details { margin-top:12px!important; }
 .megulit-cn-dialog .megulit-mask-legacy { margin-top:10px; padding-top:6px; border-top:1px dashed var(--mg-line,var(--menu-border)); }
 @media (prefers-reduced-motion: reduce) { .megulit-cn-dialog.megulit-menu-enter,.megulit-cn-dialog[data-leaving] { animation-duration:1ms!important; } }
 .megulit-cn-dialog.megulit-menu-resizing, .megulit-cn-dialog.megulit-menu-resizing * { user-select:none!important }
 .megulit-menu-tabs { overflow-y:auto; overflow-x:hidden }
 .megulit-about h4 { margin:18px 0 6px!important; font-size:13px; color:var(--theme-text,#e8e9ec) }
 .megulit-about p,.megulit-about li { font-size:12px; line-height:1.7; color:var(--theme-textSecondary,#aaa); margin:4px 0; user-select:text }
 .megulit-about ul { padding-left:18px; margin:4px 0 }
 .megulit-about code { user-select:text; font-size:11.5px; padding:1px 5px; border-radius:5px; background:var(--theme-background,#0d0d0f); border:1px solid var(--menu-border); overflow-wrap:anywhere }
 .megulit-about .megulit-about-card { padding:12px 14px; border:1px solid var(--menu-border); border-radius:12px; margin-top:12px }
 .megulit-about .megulit-about-card b { color:var(--megulit-picture-accent,var(--menu-accent)) }
 .megulit-about button { margin-left:6px; padding:1px 8px; border-radius:6px; border:1px solid var(--menu-border); cursor:pointer; font-size:11px }
 .megulit-cn-dialog .megulit-slider-value { color:var(--megulit-picture-accent,var(--menu-accent))!important;font-size:12px; }
 .megulit-cn-dialog .megulit-mask-state,.megulit-cn-dialog .megulit-gal-state,.megulit-cn-dialog .megulit-cn-status { font-size:11px;color:var(--theme-textSecondary,#aaa)!important;overflow-wrap:anywhere; }
 `;(document.head||document.documentElement).appendChild(style);
 /* A drag or resize first asks for one whole-layer window region (interaction.js) and only then moves the panel:
    the region reaches the native side about 90 ms after pointerdown (page, Tauri, service, bridge), and a panel that
    grew or moved before that was clipped at its moving edge (2026-11-15, user video). Resolves on the bridge's
    region acknowledgement, or after 200 ms when there is none (an older bridge, or no bridge at all). */
 const surfaceReady=()=>new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;removeEventListener('megulit-region-applied',finish);clearTimeout(timer);resolve();};
  addEventListener('megulit-region-applied',finish);const timer=setTimeout(finish,200);window.__megulitHitRegionsRefresh?.(true);});
 function installMenuDrag(dialog){
  const header=dialog.querySelector('.megulit-menu-header');if(!header||header.dataset.menuDrag)return;header.dataset.menuDrag='true';
  const key='megulit-menu-position-'+(document.body.classList.contains('megulit-ui-translation')?'overlay':'normal');
  const clamp=(x,y,w,h)=>({x:Math.max(4,Math.min(Math.max(4,innerWidth-w-4),x)),y:Math.max(4,Math.min(Math.max(4,innerHeight-h-4),y))});
  /* A moved panel must move its click and glass regions too (user, 2026-11-09: clicks on a dragged or restored Alt+T menu
     went through to the game and advanced the story). ResizeObserver reports size, not position, so refresh here. */
  const regions=()=>requestAnimationFrame(()=>window.__megulitHitRegionsRefresh?.(true));
  const place=(x,y)=>{const r=dialog.getBoundingClientRect(),p=clamp(x,y,r.width,r.height);for(const [k,v]of [['left',p.x+'px'],['top',p.y+'px'],['right','auto'],['bottom','auto'],['margin','0']])dialog.style.setProperty(k,v,'important');regions();return p;};
  try{const pos=JSON.parse(localStorage.getItem(key)||'null');if(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y)){if(document.body.classList.contains('megulit-ui-translation')){dialog.style.setProperty('left',pos.x+'px','important');dialog.style.setProperty('top',pos.y+'px','important');dialog.style.setProperty('right','auto','important');dialog.style.setProperty('bottom','auto','important');dialog.style.setProperty('margin','0','important');regions();}else place(pos.x,pos.y);}}catch{}
  // The panel moves with a transform while the pointer is down (one compositor update per frame, no relayout and no
  // window-region change per event); the final position is written once on release.
  header.addEventListener('pointerdown',down=>{
   if(down.button!==0||down.target.closest('button,input,select,a,[data-edge]'))return;down.preventDefault();header.setPointerCapture(down.pointerId);
   const r=dialog.getBoundingClientRect(),start=place(r.left,r.top);let pos=start,frame=0,lastEvent=down;
   dialog.classList.remove('megulit-menu-settle');dialog.classList.add('megulit-menu-resizing','megulit-menu-dragging');
   const paint=()=>{frame=0;pos=clamp(start.x+lastEvent.clientX-down.clientX,start.y+lastEvent.clientY-down.clientY,r.width,r.height);dialog.style.setProperty('transform','translate3d('+(pos.x-start.x)+'px,'+(pos.y-start.y)+'px,0)','important');};
   let ready=false,ended=false;surfaceReady().then(()=>{ready=true;if(!ended&&lastEvent!==down&&!frame)frame=requestAnimationFrame(paint);});
   const move=e=>{lastEvent=e.getCoalescedEvents?.().at(-1)||e;if(ready&&!frame)frame=requestAnimationFrame(paint);};
   const up=()=>{ended=true;header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',up);header.removeEventListener('pointercancel',up);if(frame)cancelAnimationFrame(frame);if(frame||lastEvent!==down)paint();
    dialog.style.removeProperty('transform');place(pos.x,pos.y);dialog.classList.remove('megulit-menu-dragging');dialog.classList.add('megulit-menu-settle');dialog.classList.remove('megulit-menu-resizing');window.__megulitGlassReport?.();setTimeout(()=>dialog.classList.remove('megulit-menu-settle'),220);try{localStorage.setItem(key,JSON.stringify(pos));}catch{}};
   header.addEventListener('pointermove',move);header.addEventListener('pointerup',up);header.addEventListener('pointercancel',up);
  });
 }
 function decorate(dialog){
  if(!dialog||dialog.dataset.menuOrganized)return;
  const form=dialog.querySelector('form'),group=dialog.querySelector('.megulit-gal-fields');if(!form||!group)return;
  dialog.dataset.menuOrganized='true';
  const header=document.createElement('header');header.className='megulit-menu-header';header.innerHTML='<h3><span class="megulit-menu-brand" data-no-i18n>MeguLit</span><span data-menu-game data-no-i18n></span></h3><small>Alt+M 绑定窗口 · Alt+T 开关菜单 · 拖动即时预览</small>';
  const nav=document.createElement('nav');nav.className='megulit-menu-tabs';nav.setAttribute('role','tablist');
  const content=document.createElement('div');content.className='megulit-menu-content';
  const footer=form.querySelector('footer');
  const panels={};for(const [key,label] of categories){const p=document.createElement('section');p.dataset.menuCategory=key;panels[key]=p;const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('role','tab');b.dataset.menuKey=key;b.hidden=!offered(key);nav.appendChild(b);b.onclick=()=>{activate(key);try{localStorage.setItem(TAB_KEY,key);content.scrollTop=0;}catch{}};}
  // 文字: font/size/outline per language, colours and spacing, each its own collapsed group (user, 2026-11-02).
  // 校准: calibration, position, live following, window binding, imports and history only.
  const text=panels.text,calibration=panels.calibrate;text.classList.add('megulit-text-panel');calibration.classList.add('megulit-calibration-panel');
  const section=(host,title,attr)=>{const d=document.createElement('details');d.dataset[attr]='';const summary=document.createElement('summary');summary.textContent=title;d.append(summary);host.append(d);return d;};
  const general=document.createElement('div');general.className='megulit-text-general';text.append(general);
  const jp=section(text,'原文设置','textJapanese'),cn=section(text,'译文设置','textChinese'),ruby=section(text,'注音设置','textRuby'),palette=section(text,'颜色设置','textColours'),colours=section(palette,'已读 / 未读设置','textDialogueColours'),choiceColours=section(palette,'已选 / 未选设置','textChoiceColours'),spacing=section(text,'行距与间距','textSpacing'),gameFont=section(text,'游戏字体','textGameFont'),menuText=section(text,'菜单与界面','textMenuText');
  // Position and live follow sit directly in the calibration page, not in a fold (user, 2026-11-02); only window binding folds.
  const position=document.createElement('div');position.dataset.calibrationPosition='';calibration.append(position);
  /* 绑定游戏窗口 (2026-11-15): after 拖动文本框 and its hint, before the imports; the old 「窗口绑定（高级）」 fold is gone, the
     layout preset sits with the text box position */
  const windowBind=document.createElement('div');windowBind.dataset.calibrationWindowBind='';calibration.append(windowBind);
  const layout=group.querySelector('.megulit-gal-layout');if(layout){for(const n of [...layout.children])if(n.tagName!=='SUMMARY')group.insertBefore(n,layout);layout.remove();}
  const unwrap=(node,host)=>{for(const child of [...node.children])if(child.tagName!=='SUMMARY')host.append(child);node.remove();};
  const sizes=[];
  for(const n of [...group.children]){
   if(n.tagName==='LEGEND')continue;
   if(n.dataset.layerKey){
    const key=n.dataset.layerKey;
    const host=key.startsWith('menu')?menuText:key.startsWith('translation')||key==='choiceCnOpacity'?panels.translate:
     key==='rubyOpacity'||key==='choiceRubyOpacity'?ruby:jp;
    const hint=host.querySelector(':scope>small:last-child');
    host.insertBefore(n,hint);continue;
   }
   const names=[...n.querySelectorAll('[name]')].map(x=>x.name);if(n.name)names.push(n.name);
   const mask=names.some(x=>/^gal(Mask|Scan|Blur|Fast|Hook|HideWait|RelocateWait|WaitCover|CoverFrame)/.test(x))||n.hasAttribute('data-gal-hook-options')||n.classList.contains('megulit-mask-state')||(n.tagName==='SMALL'&&/遮罩|局部模糊|扫描/.test(n.textContent));
   if(mask){panels.mask.append(n);continue;}
   if(n.classList.contains('megulit-game-style-sync')){calibration.prepend(n);continue;}
   const pos=names.some(x=>/^gal(X|Y|Width|Height|Preset|Game|LivePosition)$/.test(x))||['bind','unbind','refresh','drag'].some(k=>n.hasAttribute('data-gal-'+k))||!!n.querySelector('[data-gal-drag]')||n.classList.contains('megulit-position-sync')||n.classList.contains('megulit-gal-state');
   if(n.hasAttribute('data-gal-window-bind')||n.classList.contains('megulit-gal-state')||n.hasAttribute('data-gal-bind-hint')){windowBind.append(n);continue;}
   if(pos){if(names.includes('galPreset'))position.prepend(n);else position.append(n);continue;}
   if(n.classList.contains('megulit-gal-spacing')){unwrap(n,spacing);continue;}
   if(n.hasAttribute('data-megulit-english')){text.insertBefore(n,ruby);continue;}
   if(n.classList.contains('megulit-ruby-menu')){unwrap(n,ruby);continue;}
   if(n.tagName==='DETAILS'&&names.some(x=>/^galJapanese(Font|Outline)/.test(x))){unwrap(n,jp);continue;}
   if(n.tagName==='DETAILS'&&names.some(x=>/^galChinese(Font|Outline)/.test(x))){unwrap(n,cn);continue;}
   if(names.some(x=>/^gal(Japanese|Chinese)Size$/.test(x))){sizes.push(n);continue;}
   if(n.hasAttribute('data-megulit-choice-fields')){choiceColours.append(n);continue;}
   if(names.some(x=>/^gal(TextColor|ReadTextColor|TextGradient|ReadTextGradient|Shadow)/.test(x))){colours.append(n);continue;}
   if(names.includes('galFurigana')){ruby.append(n);continue;}
   if(n.tagName==='SMALL'&&/字体/.test(n.textContent)){gameFont.append(n);continue;}
   general.append(n);
  }
  const uiLang=document.documentElement.lang.slice(0,2),colourTitles={en:['Read / unread','Selected / unselected'],ja:['既読・未読','選択済み・未選択']}[uiLang];
  if(colourTitles)for(const [i,section] of [colours,choiceColours].entries()){const summary=section.querySelector('summary');summary.dataset.noI18n='';summary.textContent=colourTitles[i];}
  /* 颜色 page (user 2026-11-21: 「重灾区」): no folds; two flat sections, each one compact matrix. Columns are the two states,
     rows are 文字颜色 / 渐变 / 上色 / 下色 / 起点 %. The same inputs (same names, same handlers) are moved into the cells; a colour
     cell is a small swatch whose value is its tooltip; rows of a column whose gradient is off are dimmed. */
  {const copy={zh:{dlg:'台词（已读 / 未读）',chc:'选项（已选 / 未选）',spk:'分角色',unread:'未读',read:'已读',unsel:'未选',sel:'已选',colour:'文字颜色',grad:'渐变',top:'上色',bottom:'下色',start:'起点 %'},
    en:{dlg:'Lines (read / unread)',chc:'Choices (selected / unselected)',spk:'By character',unread:'Unread',read:'Read',unsel:'Unselected',sel:'Selected',colour:'Text colour',grad:'Gradient',top:'Top',bottom:'Bottom',start:'Start %'},
    ja:{dlg:'台詞（既読・未読）',chc:'選択肢（選択済み・未選択）',spk:'キャラ別',unread:'未読',read:'既読',unsel:'未選択',sel:'選択済み',colour:'文字色',grad:'グラデーション',top:'上の色',bottom:'下の色',start:'開始 %'}};
   const C=copy[uiLang]||copy.zh;
   const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null){e.textContent=text;e.dataset.noI18n='';}return e;};
   /* the text panel is not inside the form yet when this runs: look the inputs up in the sections themselves */
   const field=name=>palette.querySelector('[name='+name+']')||colours.querySelector('[name='+name+']');
   /* the whole original label goes into the cell (its colour field, toggle look and handlers come along); only its caption text is hidden */
   const cellOf=input=>{if(!input)return null;const l=input.closest('label');if(!l)return input;for(const n of [...l.childNodes])if(n.nodeType===3&&n.textContent.trim()){const cap=el('span','megulit-cm-cap');cap.textContent=n.textContent;n.replaceWith(cap);}l.classList.add('megulit-cm-control');return l;};
   const swatch=cellOf;
   const block=(title,cols)=>{const box=el('div','megulit-cm');const head=el('div','megulit-cm-head');head.append(el('h4','megulit-cm-title',title));box.append(head);
    const grid=el('div','megulit-cm-grid');grid.append(el('span','megulit-cm-corner'));for(const c of cols)grid.append(el('span','megulit-cm-col',c));box.append(grid);return {box,head,grid};};
   const row=(grid,label,inputs,key)=>{const l=el('span','megulit-cm-label',label);l.dataset.cmRow=key;grid.append(l);inputs.forEach((input,i)=>{const cell=el('span','megulit-cm-cell');cell.dataset.cmRow=key;cell.dataset.cmCol=String(i);if(input)cell.append(input);grid.append(cell);});};
   /* 台词 */
   const d=block(C.dlg,[C.unread,C.read]);
   row(d.grid,C.colour,[swatch(field('galTextColor')),swatch(field('galReadTextColor'))],'colour');
   row(d.grid,C.grad,[field('galTextGradient'),field('galReadTextGradient')],'grad');
   row(d.grid,C.top,[swatch(field('galTextGradientTop')),swatch(field('galReadTextGradientTop'))],'g');
   row(d.grid,C.bottom,[swatch(field('galTextGradientBottom')),swatch(field('galReadTextGradientBottom'))],'g');
   /* 起点 %: another module turns the number into a slider with its own number box; it is kept short */
   const startCell=name=>cellOf(field(name));
   row(d.grid,C.start,[startCell('galTextGradientStart'),startCell('galReadTextGradientStart')],'g');
   const undo=d.grid.querySelector('[data-gal-color-undo]')||colours.querySelector('[data-gal-color-undo]');if(undo){undo.classList.add('megulit-cm-link');d.head.append(undo);}
   const shadow=field('galShadow')?.closest('label');if(shadow){shadow.classList.add('megulit-cm-font');d.box.append(shadow);}
   /* Keep the emptied labels in the form for the legacy controls. */
   const rest=el('div','megulit-cm-rest');for(const n of [...colours.children])if(n.tagName!=='SUMMARY')rest.append(n);rest.hidden=true;
   /* 选项 */
   const choiceBox=choiceColours.querySelector('[data-megulit-choice-fields]');const c=block(C.chc,[C.unsel,C.sel]);
   if(choiceBox){const font=choiceBox.querySelector('[name=galChoiceFont]')?.closest('label');
    const pick=state=>cellOf(choiceBox.querySelector('[name=galChoice'+state+'Color]'));
    row(c.grid,C.colour,[pick('Unselected'),pick('Selected')],'colour');
    const reset=[...choiceBox.querySelectorAll(':scope>button')].pop();if(reset){reset.classList.add('megulit-cm-link');c.head.append(reset);}
    if(font){font.classList.add('megulit-cm-font');c.box.insertBefore(font,c.grid);}choiceBox.append(c.box);}
   /* flat: the two old folds go, their contents sit straight in the colour page */
   palette.append(d.box,rest);palette.append(choiceBox||c.box);colours.remove();choiceColours.remove();/* 2026-11-28 分角色 (speaker-colors.js fills it): a third group of the colour page, after lines and choices (owner: 「把分角色放进颜色里」) */{const s=block(C.spk,[]);s.grid.remove();s.box.dataset.textSpeakerColors='';palette.append(s.box);}palette.dataset.colourMatrix='';/* the choice block moves to another tab: each block is followed on its own */for(const box of [palette,c.box])window.__megulitI18n?.follow?.(box,copy);
   const dim=()=>{for(const [i,name] of ['galTextGradient','galReadTextGradient'].entries()){const on=!!field(name)?.checked;for(const cell of d.grid.querySelectorAll('.megulit-cm-cell[data-cm-row=g][data-cm-col="'+i+'"]'))cell.classList.toggle('megulit-cm-off',!on);}
    /* The choice grid moves to 选项与菜单 after the two colour grids have been built. */
    for(const grid of [d.grid,c.grid])for(const cell of grid.querySelectorAll('.megulit-cm-cell')){const v=cell.querySelector('input[type=color]');if(v&&cell.title!==v.value)cell.title=v.value;}};
   form.addEventListener('input',dim);form.addEventListener('change',dim);dim();const tick=setInterval(()=>{if(!document.contains(palette)){clearInterval(tick);return;}dim();},500);
   const css=document.createElement('style');css.textContent=`
 .megulit-cm{margin:4px 0 14px}
 .megulit-cm-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 0 6px}
 .megulit-cm-title{margin:0;font-size:13px;font-weight:700;white-space:nowrap}
 .megulit-cm-link:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5){background:none!important;border:0!important;box-shadow:none!important;padding:0!important;margin:0!important;min-height:0!important;height:auto!important;width:auto!important;font-size:12px!important;color:var(--megulit-picture-accent,var(--menu-accent,#e0495a))!important;cursor:pointer;white-space:nowrap}
 .megulit-cm-link:disabled{opacity:.45;cursor:default}
 .megulit-cm-grid{display:grid;grid-template-columns:max-content repeat(2,minmax(56px,1fr));align-items:center;gap:6px 14px}
 .megulit-cm-col{font-size:12px;color:var(--megulit-picture-muted,inherit);opacity:var(--megulit-picture-text-opacity,.7);white-space:nowrap;text-align:center}
 .megulit-cm-label{font-size:13px;white-space:nowrap}
 .megulit-cm-cell{display:flex;justify-content:center;align-items:center;min-height:28px;transition:opacity .15s}
 .megulit-cm-cell.megulit-cm-off{opacity:var(--megulit-picture-text-opacity,.35)}
 .megulit-cm-off :is(.megulit-color-swatch,input[type=range]){opacity:var(--megulit-picture-inactive-control-opacity,1)}
 .megulit-cm-cell input[type=number]:not(#q1):not(#q2):not(#q3){width:64px!important;min-width:0!important;text-align:center}
 .megulit-cm-cap{display:none!important}
 .megulit-cm-cell input[type=range]:not(#q1):not(#q2):not(#q3):not(#q4){width:72px!important;min-width:0!important;flex:0 0 72px!important}
 label.megulit-cm-control:has(input[type=range]){gap:6px!important}
 label.megulit-cm-control:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5){display:flex!important;justify-content:center;align-items:center;gap:0!important;margin:0!important;padding:0!important;min-height:0!important;width:auto!important;border:0!important;background:none!important}
 .megulit-cm-cell .megulit-color-text,.megulit-cm-cell .megulit-color-copy{display:none!important}
 .megulit-cm-cell .megulit-color-field{display:inline-flex!important;width:auto!important;min-width:0!important;padding:0!important;border:0!important;background:none!important}
 .megulit-cm-cell .megulit-color-swatch:not(#q1):not(#q2):not(#q3):not(#q4){width:40px!important;height:24px!important;min-width:0!important;border-radius:6px!important}
 .megulit-cm-font{display:flex;align-items:center;gap:10px;white-space:nowrap;margin:0 0 8px}
`;(document.head||document.documentElement).append(css);}

  // Each size goes into its own language group, right under that language's font.
  const placeSize=(name,host,font)=>{for(const n of sizes){const field=n.querySelector('[name='+name+']');if(!field)continue;const label=field.closest('label');const anchor=host.querySelector('[name='+font+']')?.closest('label');if(anchor)anchor.after(label);else host.prepend(label);}};
  placeSize('galJapaneseSize',jp,'galJapaneseFont');placeSize('galChineseSize',cn,'galChineseFont');for(const n of sizes)if(!n.querySelector('[name]'))n.remove();
  const history=document.createElement('details');history.className='megulit-calibration-history';history.dataset.noI18n='';history.innerHTML='<summary></summary><div data-calibration-history-list></div>';calibration.append(history);
  group.append(text,calibration,panels.mask);
  /* 2026-11-27 热键: the same panel as Settings → 热键 (web/hotkeys-panel.js); a key being recorded is let go by the bridge meanwhile */
  const service=(action,params)=>window.__megulitInvoke('service',{request:{action,...params}});
  panels.about.classList.add('megulit-about');
  for(const n of [...form.children]){
   if(n===footer||n===group)continue;
   if(n.tagName==='H3'||n.tagName==='SMALL'){n.remove();continue;}
   if(n.classList.contains('megulit-learning-panel')||n.querySelector('.megulit-learning-panel'))panels.learn.append(n);
   else if(n.querySelector('[name=font]')){n.style.display='none';general.append(n);}else panels.translate.append(n);
  }
  content.append(panels.video,panels.translate,group,panels.learn,panels.voice,panels.log,panels.misc,panels.hotkeys,panels.about);form.prepend(header,nav,content);if(footer)form.append(footer);
  bridge.calibrationMenuOpened?.(dialog);
  // Resizable like a normal window: drag any edge or corner. Size is remembered; double-click an edge to reset.
  // Normal window and translation overlay have very different sizes, so each mode remembers its own menu size.
  /* 2026-11-15 (user video: dragging an edge left blank black areas, clipped the footer, flashed and jumped the panel):
     the edge drag now works like the header drag. The panel carries megulit-menu-resizing for the whole gesture, so the
     window region stays one whole-layer rectangle and the glass reads the whole layer (no per-frame SetWindowRgn the
     bridge cannot keep up with); the new size is laid out once per frame; release writes size and position together.
     The minimum keeps the tab rail, a few rows of content and the footer usable; the content scrolls. */
  const MIN_W=440,MIN_H=460,SIZE_KEY='megulit-menu-size-'+(document.body.classList.contains('megulit-gal-bound')||document.body.classList.contains('megulit-ui-translation')?'overlay':'normal'),
   POS_KEY='megulit-menu-position-'+(document.body.classList.contains('megulit-ui-translation')?'overlay':'normal');
  const applySize=(w,h)=>{dialog.style.setProperty('width',w+'px','important');dialog.style.setProperty('max-width','calc(100vw - 8px)','important');dialog.style.setProperty('max-height','calc(100vh - 8px)','important');form.style.setProperty('height',h+'px','important');};
  // A size clamped to the minimum was recorded while the reader was confined to the floating text box (2026-11-02):
  // it is ignored, and nothing is recorded while the window itself is that small.
  try{const saved=JSON.parse(localStorage.getItem(SIZE_KEY)||'null');if(saved&&saved.w>=380&&saved.h>364)applySize(Math.max(Math.min(MIN_W,innerWidth-8),Math.min(saved.w,innerWidth-8)),Math.max(Math.min(MIN_H,innerHeight-10),Math.min(saved.h,innerHeight-10)));}catch{}
  for(const edge of ['n','s','e','w','nw','ne','sw','se']){
   const handle=document.createElement('div');handle.className='megulit-menu-resize';handle.dataset.edge=edge;dialog.appendChild(handle);
   handle.addEventListener('dblclick',()=>{for(const p of ['width','max-width','max-height','left','top','right','bottom','margin'])dialog.style.removeProperty(p);form.style.removeProperty('height');try{localStorage.removeItem(SIZE_KEY);}catch{}window.__megulitHitRegionsRefresh?.(true);});
   handle.addEventListener('pointerdown',down=>{
    if(down.button!==0)return;down.preventDefault();down.stopPropagation();handle.setPointerCapture(down.pointerId);
    const r=dialog.getBoundingClientRect(),startH=form.getBoundingClientRect().height,extra=r.height-startH;
    // Pin the dialog where it is so growing one edge does not move the opposite one.
    for(const [p,v] of [['left',r.left+'px'],['top',r.top+'px'],['right','auto'],['bottom','auto'],['margin','0']])dialog.style.setProperty(p,v,'important');
    dialog.classList.remove('megulit-menu-settle');dialog.dataset.megulitResizeEdge=edge;dialog.classList.add('megulit-menu-resizing');
    let w=r.width,h=startH,left=r.left,top=r.top,frame=0,last=down,ready=false,ended=false;
    const minW=Math.min(MIN_W,innerWidth-8),minH=Math.min(MIN_H,innerHeight-extra-8);
    const paint=()=>{frame=0;const dx=last.clientX-down.clientX,dy=last.clientY-down.clientY;left=r.left;top=r.top;w=r.width;h=startH;
     if(edge.includes('e'))w=Math.max(minW,Math.min(innerWidth-r.left-4,r.width+dx));
     if(edge.includes('w')){w=Math.max(minW,Math.min(r.right-4,r.width-dx));left=r.right-w;}
     if(edge.includes('s'))h=Math.max(minH,Math.min(innerHeight-r.top-extra-4,startH+dy));
     if(edge.includes('n')){h=Math.max(minH,Math.min(r.bottom-extra-4,startH-dy));top=r.bottom-extra-h;}
     w=Math.round(w);h=Math.round(h);left=Math.round(left);top=Math.round(top);
     dialog.style.setProperty('left',left+'px','important');dialog.style.setProperty('top',top+'px','important');applySize(w,h);};
    surfaceReady().then(()=>{ready=true;if(!ended&&last!==down&&!frame)frame=requestAnimationFrame(paint);});
    const move=e=>{last=e.getCoalescedEvents?.().at(-1)||e;if(ready&&!frame)frame=requestAnimationFrame(paint);};
    const up=()=>{ended=true;handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);if(frame)cancelAnimationFrame(frame);if(frame||last!==down)paint();
     dialog.classList.remove('megulit-menu-resizing');delete dialog.dataset.megulitResizeEdge;window.__megulitHitRegionsRefresh?.(true);window.__megulitGlassReport?.();
     if(innerHeight>=520)try{localStorage.setItem(SIZE_KEY,JSON.stringify({w,h}));localStorage.setItem(POS_KEY,JSON.stringify({x:left,y:top}));}catch{}};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);
   });
  }

  installMenuDrag(dialog);
  let aboutLoaded=false,hotkeysLoaded=false;
  function activate(key){
   if(key==='about' && !aboutLoaded){
    panels.about.append(window.__megulitAboutPanel?.()||document.createTextNode('MeguLit'));
    aboutLoaded=true;
   }
   if(key==='hotkeys' && !hotkeysLoaded && window.MeguHotkeys?.mountPanel){
    window.MeguHotkeys.mountPanel(panels.hotkeys,{lang:()=>window.__megulitI18n?.get?.()||'zh',load:()=>service('hotkeys_get'),save:changes=>service('hotkeys_save',{changes}),pause:paused=>service('hotkeys_pause',{paused})?.catch?.(()=>{})});
    hotkeysLoaded=true;
   }
   dialog.dataset.menuTab=key;for(const [name,panel] of Object.entries(panels))panel.hidden=name!==key;group.hidden=!['text','calibrate','mask'].includes(key);for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-selected',String(b.dataset.menuKey===key));
   dialog.dispatchEvent(new CustomEvent('megulit-menu-tab',{bubbles:true}));
  }
  // Reopen on the tab (and scroll position) used last time instead of always starting at 文字.
  let saved=hostMenu?.tabs?.[0]||'calibrate';try{let t=localStorage.getItem(TAB_KEY);if(t==='layout')t='calibrate';if(categories.some(([k])=>k===t)&&offered(t))saved=t;}catch{}activate(saved);
  content.scrollTop=0;
  // Expanded sections are remembered too.
  let openSections={};try{openSections=JSON.parse(localStorage.getItem('megulit-menu-sections')||'{}')||{};}catch{}
  for(const d of dialog.querySelectorAll('details')){const name=d.querySelector('summary')?.textContent?.trim();if(!name)continue;d.addEventListener('toggle',()=>{openSections[name]=d.open;try{localStorage.setItem('megulit-menu-sections',JSON.stringify(openSections));}catch{}});}
  let scrollTimer=0;content.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{try{localStorage.setItem('megulit-menu-scroll-'+(dialog.dataset.menuTab||'calibrate'),String(Math.round(content.scrollTop)));}catch{}},200);});
 }
 // 遮挡 page: one card for hiding the original text, one for the click-wait icon, immersion mode, then scan range, then diagnostics.
 // Idempotent: nodes are only moved when they are not already in place, so the observer that calls this settles.
 function organizeMask(panel){
  if(!panel)return;const q=sel=>panel.querySelector(sel);
  const card=(cls,title)=>{let c=panel.querySelector(':scope>.'+cls);if(!c){c=document.createElement('div');c.className='megulit-mask-card '+cls;const h=document.createElement('h4');h.textContent=title;c.append(h);}return c;};
  const hide=card('megulit-mask-hide','原文隐藏'),wait=card('megulit-mask-wait','点击等待图标');
  const put=(parent,nodes)=>{for(const n of nodes)if(n&&n.parentElement!==parent)parent.append(n);};
  const opts=q('[data-gal-hook-options]');
  put(hide,[q('[name=galMaskMode]')?.closest('label'),opts]);
  put(wait,[q('[name=galRelocateWaitMarker]')?.closest('label'),q('[name=galHideWaitMarker]')?.closest('label'),q('[name=galWaitCoverStyle]')?.closest('label'),q('[data-gal-wait-state]')]);
  let diag=q(':scope>details.megulit-mask-diag');if(!diag){diag=document.createElement('details');diag.className='megulit-mask-diag';diag.innerHTML='<summary>状态与诊断</summary>';}
  put(diag,[q('.megulit-mask-state:not([data-gal-wait-state])'),q('.megulit-v4-hook')]);
  // The old single-stream picker duplicates the stream list; keep it, but inside the advanced section.
  const adv=opts?.querySelector('.megulit-hook-advanced');
  if(adv){let legacy=adv.querySelector(':scope>.megulit-mask-legacy');if(!legacy){legacy=document.createElement('div');legacy.className='megulit-mask-legacy';adv.append(legacy);}
   put(legacy,[opts.querySelector('[name=galHookThread]')?.closest('label'),opts.querySelector('[data-gal-hook-select]'),opts.querySelector('.megulit-hook-state'),...[...opts.children].filter(n=>n.tagName==='SMALL')]);}
  const scan=[...panel.querySelectorAll(':scope>details')].find(d=>d!==diag);
  // Immersion mode sits in the embed tab right below the click-wait icon card (user, 2026-11-03), as a card of its own.
  const imm=q(':scope>.megulit-v4-immersion');if(imm&&!imm.classList.contains('megulit-mask-card'))imm.classList.add('megulit-mask-card');
  /* owner 2026-11-20: the hiding card sits low, just above the picture-recognition (scan) group */const cover=q(':scope>[data-cover-frame-card]');/* 2026-12-18 遮盖 follows 原文隐藏: the two ways the line is shown */const order=[hide,cover,wait,imm,scan,diag].filter(Boolean),kids=[...panel.children].filter(n=>order.includes(n));
  if(kids.length!==order.length||kids.some((n,i)=>n!==order[i]))for(const n of order)panel.append(n);
 }
 // Opening animation, and a short fold-away for closing (settings.js hands the closed dialog to menuLeave).
 const nativeShow=HTMLDialogElement.prototype.show;
 // The unfold animation can start one frame late (its clip-path runs on the compositor), and that first frame showed
 // the whole empty panel as a dark block over the dialogue text. An inline folded state covers that frame; the
 // running animation overrides it, and it is cleared together with the animation class.
 // The whole menu stays inside the window: a saved position (or a window made smaller since) could leave part of it
 // outside. Measured with offsetWidth/Height, which the opening scale does not change. When the window is smaller
 // than the menu, its top-left corner wins, so the header and the tabs stay reachable.
 function fitMenu(d){if(!d?.open||d.hasAttribute('data-leaving')||d.dataset.surfacePending)return;const w=d.offsetWidth,h=d.offsetHeight,cs=getComputedStyle(d),x=parseFloat(cs.left),y=parseFloat(cs.top);if(!w||!Number.isFinite(x)||!Number.isFinite(y))return;
  const nx=Math.max(4,Math.min(innerWidth-w-4,x)),ny=Math.max(4,Math.min(innerHeight-h-4,y));if(Math.abs(nx-x)<1&&Math.abs(ny-y)<1)return;for(const [k,v] of [['left',nx+'px'],['top',ny+'px'],['right','auto'],['bottom','auto'],['margin','0']])d.style.setProperty(k,v,'important');}
 addEventListener('resize',()=>fitMenu(document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])')));
 HTMLDialogElement.prototype.show=function(){const menu=this.classList.contains('megulit-cn-dialog')&&!this.hasAttribute('data-leaving');
  if(menu){if(document.body.classList.contains('megulit-ui-translation'))this.dataset.surfacePending='true';this.style.setProperty('scale','1 .03');this.style.setProperty('opacity','0');}
  const result=nativeShow.apply(this,arguments);if(menu){fitMenu(this);this.classList.remove('megulit-menu-enter');
   // Over a game the window only paints inside its region, which grows to the menu a little later (page → launcher →
   // GalWindowBridge). Hold the folded, transparent state until the bridge confirms the new region, or the opening
   // panel showed through the dialogue line as a dark bar. 250 ms is the fallback.
   const start=()=>{if(!this.open||this.hasAttribute('data-leaving'))return;delete this.dataset.surfacePending;fitMenu(this);void this.offsetWidth;this.classList.add('megulit-menu-enter');let cleared=false;const done=()=>{if(cleared)return;cleared=true;this.classList.remove('megulit-menu-enter');for(const k of ['scale','opacity','transform','translate','rotate'])this.style.removeProperty(k);};const end=e=>{if(e.target!==this)return;this.removeEventListener('animationend',end);done();};this.addEventListener('animationend',end);setTimeout(done,450);};
   if(document.body.classList.contains('megulit-ui-translation')){window.__megulitWaitForSurface(this,start);}
   else start();}return result;};
 bridge.menuLeave=dialog=>{if(!dialog?.isConnected){dialog?.remove();return;}dialog.classList.remove('megulit-menu-enter','megulit-menu-dragging','megulit-menu-resizing');dialog.setAttribute('data-leaving','');let gone=false;const finish=()=>{if(gone)return;gone=true;dialog.remove();};dialog.addEventListener('animationend',finish,{once:true});setTimeout(finish,320);};
 const finishLeaving=()=>{for(const ghost of document.querySelectorAll('.megulit-cn-dialog[data-leaving]'))ghost.remove();};
 function refresh(){
  const dialog=document.querySelector('.megulit-cn-dialog:not([data-leaving])');decorate(dialog);
  if(dialog?.dataset.menuOrganized){const panel=dialog.querySelector('[data-menu-category=learn]');for(const node of dialog.querySelectorAll('.megulit-learning-panel'))if(panel&&!panel.contains(node))panel.appendChild(node);const maskPanel=dialog.querySelector('[data-menu-category=mask]');for(const node of dialog.querySelectorAll('.megulit-v4-immersion'))if(maskPanel&&!maskPanel.contains(node))maskPanel.appendChild(node);for(const node of dialog.querySelectorAll('.megulit-v4-hook'))if(maskPanel&&!maskPanel.contains(node))maskPanel.appendChild(node);const voice=dialog.querySelector('[data-menu-category=voice]');for(const node of dialog.querySelectorAll('.megulit-v4-voice'))if(voice&&!voice.contains(node))voice.appendChild(node);organizeMask(maskPanel);}
 }
 const open=bridge.openSettings;bridge.openSettings=()=>{finishLeaving();open();refresh();};new MutationObserver(refresh).observe(document.documentElement,{subtree:true,childList:true});
})();
