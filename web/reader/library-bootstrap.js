// SPDX-License-Identifier: GPL-3.0-or-later
/* 文库、漫画、日报里的点读宿主（library.html，由主窗口的 web/lookup-host.js 以透明 iframe 盖在阅读页上）。
   和游戏阅读层（bootstrap.js）加载同一份模块：点读框、胶囊、Alt+T 面板都是那一套，设置也存在同一处。
   这里只换宿主：消息走文库作用域（services/library-reader.cjs），不连游戏、不碰阅读层窗口；文字在主窗口的页面里，
   由 lookup-host.js 把「点了哪句的第几个字、字在屏幕上哪里」交进来。 */
import {modules} from './module-list.js';
import {sendable,withOldNames,restoreState,onStateChange} from './storage-names.js';
import {installLearningNotice} from './learning-notice.js';
import {installHostTransport} from './host-transport.js';
import {installVideo} from './video-host.js';
/* 影视（web/video-player.js）用的是同一个宿主，多了字幕那几行：字幕由阅读层的模块画，排版在 video-host.js */
const watching=new URLSearchParams(location.search).has('video');let video=null;if(watching)document.body.classList.add('megulit-video-host');
const internal=window.__TAURI_INTERNALS__,native=internal.invoke.bind(internal),api=(action,params={})=>native('service',{request:{action,...params}});
/* 设置面板里 Anki 路径旁的「浏览…」（modules/v4.js）：和游戏宿主一样接原生的选文件 */
window.__megulitPickExecutable=()=>native('pick_executable');
const status=document.querySelector('#reader-status');let uiState={},context={},capsule={shown:false,docked:false,right:0,bottom:0};let area={};
const listeners={closed:new Set(),menu:new Set(),back:new Set()};
/* 设置面板嵌在阅读页侧栏里时：停在哪一页、摆在哪里（窗口坐标）、是不是先藏着（parked）。
   侧栏一打开就把面板在空位里搭好、藏着（四页一起搭好，换页只是切页签），点进二级时直接推进来，不再现搭（店主 2026-12-08：
   进二级先空一下内容才弹出来）。收起侧栏才真的关掉面板 */
let docked=null;
const dockedDialog=()=>docked&&document.querySelector('.megulit-cn-dialog.megulit-menu-docked[open]:not([data-leaving])');
/* 阅读页自己在管的面板（嵌在侧栏里）不算「浮着的设置面板」：Esc、胶囊、点读框的开关都不碰它 */
const floatingMenu=()=>document.querySelector('.megulit-cn-dialog[open]:not(.megulit-menu-docked)');
function dockPlace(){const d=document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])');if(!d||!docked)return;const r=docked.rect,set=(n,k,v)=>n.style.setProperty(k,v,'important');
 d.classList.add('megulit-menu-docked');d.toggleAttribute('data-dock-parked',docked.parked===true);
 for(const[k,v]of[['left',r.left+'px'],['top',r.top+'px'],['right','auto'],['bottom','auto'],['margin','0'],['width',r.width+'px'],['max-width',r.width+'px'],['max-height',r.height+'px']])set(d,k,v);
 const form=d.querySelector('form');if(form)set(form,'height',r.height+'px');window.__megulitHitRegionsRefresh?.(true);}
/* 阅读页上可点的控件在哪里（主窗口的 lookup-host.js 给，窗口坐标）：胶囊不压在它们上面 */
let pageControls=()=>[];
/* 胶囊：文库有自己的位置（右下角起，可拖走），不动游戏里那一个；只在阅读页打开时出现 */
/* 设置面板：这里只有和书页有关的几页（校准、内嵌、对话记录、热键是游戏画面上的事），停在哪一页单独记，不动游戏里那一份 */
window.__megulitReaderHost={kind:watching?'video':'library',view:()=>area,menu:watching?{key:'megulit-menu-tab-video',tabs:['video','text','translate','learn','voice','misc']}:{key:'megulit-menu-tab-library',tabs:['translate','learn','voice','misc']},capsule:{key:'megulit-capsule-library',home:{out:{on:true,x:1e5,y:1e5}},visible:()=>capsule.shown&&!capsule.docked,
 area:()=>({w:innerWidth-capsule.right,h:innerHeight-capsule.bottom}),obstacles:()=>{try{return pageControls()||[];}catch{return [];}}}};
function deliver(result){for(const reply of result?.replies||[]){const fn=window.__megulitChinese?.[reply.method];if(typeof fn==='function')fn(...reply.args);}}
function snapshot(){const values={...uiState};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i),value=localStorage.getItem(key);if(sendable(key,value))values[key]=value;}
 /* 影视里按作品改的字幕样式已经单独存了（videoStyle）：通用的那一份照原来的，不带进游戏 */
 if(watching&&uiState[STYLE]!=null)values[STYLE]=uiState[STYLE];return withOldNames(values);}
const STYLE='megulit-gal-settings';
const preserve=()=>{uiState=snapshot();api('preserve_ui',{values:uiState,megulitKeys:2}).catch(()=>{});};
window.__megulitTranslateRequest=payload=>{let message;try{message=JSON.parse(payload);}catch{return;}
 if(message.type==='uiState'){preserve();return;}
 /* 毛玻璃面板的位置（background.js）：游戏里交给桥去读游戏画面，这里面板背后就是主窗口的书页，交给 lookup-host.js 在这一层下面垫模糊 */
 if(message.type==='galGlass'){window.parent.dispatchEvent(new window.parent.CustomEvent('megulit-lookup-glass',{detail:{rects:message.rects}}));return;
}
 if(video&&!message.type){video.translate(message);return;}
 /* 没有 type 的是整句翻译请求，galHitRegions 是游戏窗口的点击区：这里都没有对应的东西 */
 if(!message.type||message.type==='galHitRegions')return;
 api('reader_message',{scope:'library',message,context}).then(deliver).catch(error=>{status.textContent=String(error);});
};
const invoke=(command,args={})=>{
 if(command==='plugin:clipboard-manager|read_text')return Promise.resolve('');
 if(command==='plugin:clipboard-manager|write_text')return navigator.clipboard.writeText(args.text||'');
 if(command==='plugin:dialog|open')return native('pick_image');
 if(windowCommand(command))return Promise.resolve(null);
 if(command.startsWith('plugin:event|')||['service','pick_image','pick_executable'].includes(command))return native(command,args);
 return api('reader_invoke',{scope:'library',command,args});
};
/* 窗口命令在阅读层里指的是覆盖层窗口，这里没有：这层 iframe 在主窗口里，同样的命令会落到主窗口身上（最小化、隐藏、移出任务栏）。
   只拦在 invoke 上不够，后加载的 native-transport.js 会把 __megulitNativeInvoke 换回原始的 invoke，interface-mode-host.js 也直接调
   __TAURI_INTERNALS__.invoke；所以和游戏阅读层（bootstrap.js）一样拦在 IPC 传输边界上，这页里谁发都出不去 */
function windowCommand(command){return command.startsWith('plugin:window|')||['window_action','reader_connect'].includes(command);}
installHostTransport(invoke,window,windowCommand);
window.__megulitInvoke=invoke;window.__megulitNativeInvoke=invoke;window.__megulitOverlayRoute=()=>{};
function appearance(p){const light=p.themeMode==='light',values={'--theme-primary':p.accent||'#ad1539','--theme-background':light?'#f5f5f7':p.themeMode==='black'?'#08090c':'#14161b','--theme-surface':light?'#ffffff':'#24272e','--theme-border':light?'#d5d6de':'#393e49','--theme-text':light?'#252832':'#f3f3f5','--theme-textSecondary':light?'#626878':'#adb1bc'};for(const[key,value]of Object.entries(values))document.documentElement.style.setProperty(key,value);document.documentElement.style.colorScheme=light?'light':'dark';if(p.fontFamily)document.documentElement.style.fontFamily='"'+String(p.fontFamily).replace(/["\\;{}]/g,'')+'",sans-serif';}
api('hotkeys_get').then(state=>window.MeguHotkeys?.set(state?.bindings,state?.taken)).catch(()=>{});
/* 主程序发给阅读层的事件里，和游戏无关的几种这里也要听：外观、语言、热键、生词状态、收藏句子 */
function event(message){const b=window.__megulitChinese;if(!message||!b)return;
 if(message.type==='hotkeys'){window.MeguHotkeys?.set(message.bindings,message.taken);return;}
 if(message.type==='word-status-changed'){dispatchEvent(new Event('megulit-word-status-changed'));return;}
 if(message.type==='sentence-saved'){dispatchEvent(new Event('megulit-sentences-changed'));return;}
 if(message.type==='appearance'){appearance(message.preferences);return;}
 if(message.type==='panelAppearance'){for(const[key,value]of Object.entries(message.values||{}))if(['megulit-background','megulit-menu-background'].includes(key))localStorage.setItem(key,value);b.hostRefreshAppearance?.().catch(()=>{});return;}
 if(message.type==='language'){window.__megulitI18n?.set?.(message.language);return;}
 if(message.learningMessage||message.learningRecovered||message.learningRubyError)b.learningStatus?.(message);
}
/* 鼠标落在卡片、面板、胶囊上时这一层才接事件，其余位置让给下面的书页（lookup-host.js 同一条规则） */
const solid=(x,y)=>{const hit=document.elementFromPoint(x,y);return !!hit&&hit!==document.documentElement&&hit!==document.body&&(!hit.closest('#reader-host')||!!video?.solid(hit));};
try{
 const home=await api('home',{preferencesOnly:true}),saved=await api('ui_state'),bootstrap=await api('reader_bootstrap');
 uiState=saved;window.__megulitEngines=bootstrap.engines;window.__megulitModelLists=bootstrap.models||{};window.__megulitNativePreferences=bootstrap.native;window.__megulitReaderLayout=bootstrap.readerLayout;
 restoreState(saved,localStorage);
 window.__megulitUiState=snapshot();localStorage.setItem('megulit-ui-language',home.preferences.language);appearance(home.preferences);
 await native('plugin:event|listen',{event:'reader-event',target:{kind:'Any'},handler:internal.transformCallback(response=>event(response.payload))});
 for(const name of modules){
  /* 游戏字体：阅读层给游戏台词用的 */
  if(name==='local-font')continue;
  /* 游戏里译文放不下就只露一行、滚轮往下看；影视的字幕自己缩字号（video-host.js），不走这条 */
  if(watching&&name==='game-fit')continue;
  const script=document.createElement('script');script.src='modules/'+name+'.js';
  /* 只认这个脚本自己的错：窗口上还会来不相干的（ResizeObserver 一轮没派完的提示），拿它当加载失败，这一层就整个没了 */
  await new Promise((resolve,reject)=>{const failed=error=>{if(error.target===window&&error.filename!==script.src)return;removeEventListener('error',failed);reject(Error(name+': '+(error.message||'Script load failed')));};addEventListener('error',failed);script.onload=()=>{removeEventListener('error',failed);resolve();};script.onerror=failed;document.head.append(script);});
 }
 const b=window.__megulitChinese;
 if(watching)video=installVideo({b,use:value=>{context=value;}});
 /* 和游戏里一样记一次「看过这个词」，出处是这本书、这一句 */
 const viewed=new WeakSet();new MutationObserver(()=>{for(const card of document.querySelectorAll('.megulit-selection-card')){if(viewed.has(card))continue;const surface=card.querySelector('.megulit-word-heading strong')?.textContent?.trim();if(surface){viewed.add(card);api('reader_message',{scope:'library',context,message:{type:'lookupViewed',surface,operationId:crypto.randomUUID()}}).catch(()=>{});}}}).observe(document.body,{childList:true,subtree:true});
 await import('./word-status.js');installLearningNotice(b);
 b.lookupClosed=()=>{for(const fn of listeners.closed)try{fn();}catch{}};
 deliver(await api('reader_message',{scope:'library',message:{type:'loadGalPreferences'}}));
 let timer;onStateChange(Storage.prototype,localStorage,()=>{clearTimeout(timer);timer=setTimeout(preserve,400);});
 /* 阅读页自己的动作（漫画的「校订原文」）放在卡片顶上那排按钮下面，样子跟卡片里的按钮一样 */
 /* 阅读页加进卡片的动作（漫画的「校订原文」）：和上下文解释、Weblio 排在卡片顶上同一行工具里，不再单占一行（店主 2026-12-06）。
    有图标的只画图标，名字放进提示；卡片顶栏还没搭好时先放进 footer，v4.js 搭顶栏时会把 footer 里的按钮按顺序搬进去 */
 const HOST_ICONS={edit:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>'};
 const hostActions=actions=>{const card=document.querySelector('.megulit-selection-card');if(!card||!actions?.length)return;
  const bar=card.querySelector(':scope>header .megulit-card-bar'),before=bar?.querySelector('.megulit-save-sentence-button,.megulit-anki-button')||null,home=bar||card.querySelector(':scope>footer')||card.querySelector(':scope>header');
  for(const action of actions){const button=document.createElement('button');button.type='button';button.className='megulit-host-action';button.onclick=()=>action.run();
   if(HOST_ICONS[action.icon]){button.innerHTML=HOST_ICONS[action.icon];button.title=action.label;button.setAttribute('aria-label',action.label);}else button.textContent=action.label;
   home.insertBefore(button,bar?before:null);}};
 window.__megulitLibraryHost={
  solid,video:video?.host||null,
  /* 影视里的外语字幕：和学习模式同一个标记，点读框按这种语言查（Weblio 这些日语专用的收起来） */
  setContext:value=>{context=value&&typeof value==='object'?value:{};const tag=context.studyLanguage;
   b.studyLine=tag&&!/^ja(-|$)/.test(tag)?{languages:[tag,context.assistLanguage||'zh'],text:context.sentence||'',original:context.sentence||'',hookSequence:null}:null;},
  /* 点读框可以用的范围（主窗口顶栏以下） */
  setArea:value=>{area=value&&typeof value==='object'?value:{};},
  word:async request=>{const found=await b.lookupAt(request);if(found)hostActions(request.actions);return found;},
  range:request=>{b.lookupRange(request);hostActions(request.actions);},
  close:()=>b.closeLocalSelection?.(),
  isOpen:()=>!!document.querySelector('.megulit-selection-card'),
  menuOpen:()=>!!floatingMenu(),
  closeMenu:()=>{if(floatingMenu())b.toggleGalMenu?.();},
  /* 阅读菜单里的「点读设置」（书页上没有胶囊时的入口）：打开设置面板的那一页；已经停在那一页就收起，和胶囊上的按钮一样 */
  openMenu:key=>{const d=document.querySelector('.megulit-cn-dialog[open]');if(d){if(d.dataset.menuTab===key){b.toggleGalMenu?.();return;}d.querySelector('.megulit-menu-tabs [data-menu-key="'+key+'"]')?.click();return;}
   try{localStorage.setItem(window.__megulitReaderHost.menu.key,key);}catch{}b.toggleGalMenu?.();},
  /* 嵌进阅读页侧栏（网文阅读页的 ✦，店主 2026-12-06「书架就直接做进去成二级菜单」）：还是这一个面板、这一份设置和保存，
     停在 key 那一页，摆进 rect（窗口坐标）；标题栏、左边页签、拖动和缩放边不画，底色透明，透出侧栏自己的毛玻璃（library-host.css） */
  dock:(key,rect,options={})=>{docked={key,rect,parked:options.parked===true};const d=document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])');
   if(d){if(d.dataset.menuTab!==key)d.querySelector('.megulit-menu-tabs [data-menu-key="'+key+'"]')?.click();dockPlace();}
   else{try{localStorage.setItem(window.__megulitReaderHost.menu.key,key);}catch{}b.openSettings?.();}
   /* 面板搭好、停在这一页以后才算好（新建时 show() 在下一个微任务里，开着时切页签是同步的） */
   return new Promise(resolve=>{let n=0;const look=()=>{const ready=dockedDialog();if(ready&&ready.dataset.menuTab===key||!docked||++n>90){resolve(!!ready);return;}requestAnimationFrame(look);};look();});},
  /* 藏起 / 露出嵌着的面板（还开着，只是看不见、点不到） */
  dockShow:shown=>{if(!docked)return;docked.parked=!shown;dockedDialog()?.toggleAttribute('data-dock-parked',!shown);},
  /* 侧栏推入推出二级页、开关侧栏时，面板跟着同一段动画走：动的是面板里的 form（面板本身的位置、缩放和透明度被嵌入规则钉住） */
  dockAnimate:(keyframes,options)=>dockedDialog()?.querySelector(':scope>form')?.animate(keyframes,options)||null,
  undock:()=>{const d=dockedDialog();docked=null;if(!d)return;d.setAttribute('data-dock-parked','');d.dispatchEvent(new Event('cancel',{cancelable:true}));},
  /* 阅读页刚打开：让服务把语音引擎备好，第一次查词朗读不用等冷启动。挂胶囊的阅读页跟着胶囊做，不挂胶囊的（网文对照阅读）自己调 warm */
  warm:()=>{api('reader_message',{scope:'library',message:{type:'readingOpened'}}).catch(()=>{});},
  capsule:(shown,inset={})=>{if(shown===true&&!capsule.shown)window.__megulitLibraryHost.warm();capsule={shown:shown===true,docked:inset.dock===true,right:Math.max(0,Number(inset.right)||0),bottom:Math.max(0,Number(inset.bottom)||0)};window.__megulitCapsule?.refresh();},
  /* 阅读页告诉胶囊它的控件在哪；avoid 是页面刚变过（开了菜单），马上重新找位置 */
  controls:fn=>{pageControls=typeof fn==='function'?fn:()=>[];window.__megulitCapsule?.avoid();},avoid:()=>window.__megulitCapsule?.avoid(),
  onClosed:fn=>{listeners.closed.add(fn);return()=>listeners.closed.delete(fn);},
  /* 设置面板收起时通知一次 */
  onMenuClosed:fn=>{listeners.menu.add(fn);return()=>listeners.menu.delete(fn);},
  /* 嵌着的面板里按了 Esc：交给侧栏退回一级（有动画），面板不自己收起 */
  onDockBack:fn=>{listeners.back.add(fn);return()=>listeners.back.delete(fn);}
 };
 /* 设置面板开关：只看 open 属性，不写任何东西 */
 let menuWasOpen=false;new MutationObserver(()=>{const open=!!document.querySelector('.megulit-cn-dialog[open]');if(open)dockPlace();if(menuWasOpen&&!open){docked=null;for(const fn of listeners.menu)try{fn();}catch{}}menuWasOpen=open;}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 /* 点过卡片或面板以后键盘焦点在这一层里：阅读页的翻页键（方向键、PageUp / PageDown、Home / End、空格）没人处理时转给阅读页，
    不让它们在这里失效。正在输入框、下拉框、滑块里时不转。 */
 /* 嵌在侧栏里的面板露着时按 Esc：退回侧栏一级（侧栏推回去），不让面板自己收起。点读框、取色板、下拉列表先处理自己的 Esc
    （它们挡掉了这次按键就不算） */
 document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.cancelBubble||e.defaultPrevented||!listeners.back.size)return;const d=dockedDialog();if(!d||d.hasAttribute('data-dock-parked'))return;
  e.preventDefault();e.stopImmediatePropagation();for(const fn of listeners.back)try{fn();}catch{}},true);
 const READING_KEYS=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ']);
 addEventListener('keydown',e=>{if(watching||e.defaultPrevented||!READING_KEYS.has(e.key)||e.ctrlKey||e.altKey||e.metaKey||e.target?.closest?.('input,textarea,select,[contenteditable],[role=slider],[role=tab],.megulit-cn-dialog'))return;
  e.preventDefault();const page=window.parent;window.frameElement?.blur();page.focus();page.dispatchEvent(new page.KeyboardEvent('keydown',{key:e.key,code:e.code,shiftKey:e.shiftKey,bubbles:true,cancelable:true}));});
 /* 指针离开卡片 / 面板 / 胶囊（且没有按着拖动）就把事件还给书页 */
 addEventListener('pointermove',e=>{if(!e.buttons&&!solid(e.clientX,e.clientY)&&window.frameElement)window.frameElement.style.pointerEvents='none';},true);
 window.__MEGULIT_READER_READY__=true;document.documentElement.classList.add('megulit-ready');
}catch(error){status.textContent=String(error);window.__megulitLibraryError=String(error?.stack||error);console.error('lookup host',error);}
window.parent.dispatchEvent(new window.parent.CustomEvent('megulit-lookup-host',{detail:{ready:!!window.__megulitLibraryHost,error:window.__megulitLibraryError||''}}));
