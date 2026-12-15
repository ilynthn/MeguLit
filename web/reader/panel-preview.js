// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 游戏中 → 游戏内面板 的实时预览（店主 2026-12-08：「这都是假的啊 我要真实的」）。
   web/settings-preview.js 把这一页以 iframe 嵌进设置页。这里和游戏阅读层（bootstrap.js）、书架点读宿主（library-bootstrap.js）
   加载同一份模块（module-list.js），所以 Alt+T 菜单、对话记录、点读框就是游戏里那一个：同样的结构、类名、样式表和设置。
   只换宿主：
   - 不连原生，也不连服务。Tauri 的调用都走 fetch（ipc.localhost）或 WebView 的 postMessage，两条都在模块加载前接走，
     由下面的 reply() 拿示例数据回答（查词、对话记录、背景图）。预览里点不到也存不了任何东西；
   - localStorage 换成只活在这一页的一份：模块写的「上次停在哪一页」、面板外观的草稿都不会落进真正的存储；
   - 面板背后的「游戏画面」是设置页给的图。毛玻璃和游戏里一样：面板报出位置（galGlass），宿主交回面板背后那块画面
     （glassFrame，游戏里由桥截屏），模糊、变暗、饱和度由面板自己的样式按设置画。
   设置页把表单里还没保存的值交给 apply()，show() 打开要看的那一个面板。
   Alt+T 外观页（modules/background.js）顶上的三张卡也是这一页：cells() 把三个面板同时打开，各自缩放进一张卡的那一格。
   一页画三张卡，不开三个预览（店主 2026-12-08：「这都是假的 我要真实的」）。 */
import {modules} from './module-list.js';
import {installGameUiScan} from './game-ui.js';

/* ---- 先隔离：存储、原生通道 ---- */
const memory=new Map();
const storage={get length(){return memory.size;},key:i=>[...memory.keys()][i]??null,getItem:k=>memory.has(String(k))?memory.get(String(k)):null,
 setItem:(k,v)=>{memory.set(String(k),String(v));},removeItem:k=>{memory.delete(String(k));},clear:()=>memory.clear()};
Object.defineProperty(window,'localStorage',{configurable:true,get:()=>storage});
Object.defineProperty(window,'sessionStorage',{configurable:true,get:()=>storage});
/* 焦点也不拿（CI 2026-12-13 #2234，Alt+T 外观：键入的数值按 Enter 没生效）：这一页盖在卡片上、本来就点不到，可面板打开时会要焦点
   （对话框打开时浏览器自己把焦点给它，菜单前几帧还会 focus() 面板，对话记录 focus() 它的列表）。这一页拿到焦点，外面那一页正在输入的
   数值框就丢了焦点，之后打的字和 Enter 都进了这一页。整页 inert：什么都拿不到焦点，也不接点击和选择，画出来的样子不变。 */
document.documentElement.inert=true;

const NOW=Date.now();
/* 对话记录里的几句：说话人一行、台词一行（backlog.js 的 megulit-backlog-session 格式） */
const LOG=[
 {src:'めぐみん\n「我が名はめぐみん！紅魔族随一の魔法の使い手にして、爆裂魔法を操りし者！」',tr:'「吾名惠惠！红魔族首屈一指的魔法师，操纵爆裂魔法之人！」',at:NOW-40000},
 {src:'風が冷たい夜だった。',tr:'那是个寒风凛冽的夜晚。',at:NOW-30000},
 {src:'カズマ\n「またか……今日はもう撃つなよ」',tr:'「又来了……今天别再放了啊」',at:NOW-20000},
 {src:'めぐみん\n「黒より黒く、闇より暗き漆黒に、我が深紅の混淆を望みたもう」',tr:'「比黑色更黑，比黑暗更暗的漆黑，在此寄托吾真红的金光吧」',at:NOW-10000}
];
/* 点读框：查「漆黒」（selection.js 收到的 learningRequest 回答） */
const LINE='黒より黒く、闇より暗き漆黒に、我が深紅の混淆を望みたもう';
const WORD={surface:'漆黒',start:11,end:13,morphology:{base:'漆黒',reading:'しっこく',wordClass:'名詞'},
 entries:[{spellings:['漆黒'],readings:['しっこく'],pos:['名詞','形容動詞'],definitions:['漆黑；乌黑发亮的黑色','（比喻）极深的黑暗']}]};

let scene={home:'',game:''};
let language='zh',appearancePrefs={themeMode:'dark'};

function v4(message){
 /* the home picture goes to the panels only (builtIn): the game screen behind them is this page's own scene layer, not the reader's backdrop */
 if(message.action==='backgroundGet')return message.args?.slot==='game'?{image:scene.game||''}:{image:scene.home||'',builtIn:true};
 /* 点读框底部那行读音和音调（v4.js 的 word） */
 if(message.action==='word')return {surface:WORD.surface,reading:WORD.morphology.reading,pitch:[0],pitchSource:'UniDic'};
 return {};
}
function readerMessage(message){
 if(!message||typeof message!=='object')return [];
 if(message.type==='v4')return [{method:'v4Deliver',args:[message.id,v4(message),'']}];
 if(message.type==='learningRequest')return [{method:'learningDeliver',args:[message.id,WORD]}];
 if(message.type==='lookupTranslate')return [{method:'lookupDeliver',args:[message.id,{text:'',provider:''}]}];
 if(message.type==='galGlass'){glass(message.rects);return [];}
 return [];
}
function service(request){
 const action=request?.action;
 if(action==='home')return {preferences:{language,...appearancePrefs},games:[]};
 if(action==='ui_state')return {};
 if(action==='reader_bootstrap')return {engines:[],native:{},models:{}};
 if(action==='hotkeys_get')return {};
 if(action==='reader_message')return {replies:readerMessage(request.message)};
 return {};
}
function deliver(replies){for(const reply of replies||[]){const fn=window.__megulitChinese?.[reply.method];if(typeof fn==='function')try{fn(...reply.args);}catch{}}}
/* 任何原生命令都在这里回答，不出这一页 */
async function reply(command,args={}){
 if(command==='service')return service(args.request||{});
 if(command==='plugin:event|listen')return 0;
 if(command==='plugin:sql|load')return 'sqlite:preview';
 if(command==='plugin:sql|select')return [];
 if(command==='plugin:sql|execute')return [0,0];
 if(command==='plugin:clipboard-manager|read_text')return '';
 return null;
}
const ipc=input=>{try{const u=new URL(typeof input==='string'?input:input?.url||String(input));return u.hostname==='ipc.localhost'||u.protocol==='ipc:'?decodeURIComponent(u.pathname.replace(/^\//,'')):'';}catch{return '';}};
const pageFetch=window.fetch.bind(window);
window.fetch=async(input,init={})=>{const command=ipc(input);if(!command)return pageFetch(input,init);let args={};try{args=JSON.parse(typeof init.body==='string'?init.body:new TextDecoder().decode(init.body||new Uint8Array()))||{};}catch{}
 return new Response(JSON.stringify(await reply(command,args)),{status:200,headers:{'Content-Type':'application/json','Tauri-Response':'ok'}});};
/* Tauri 的 invoke 在自定义协议失败时改走 window.ipc.postMessage（wry 接到 WebView 的 postMessage）：两处都换成什么也不做 */
try{Object.defineProperty(window,'ipc',{configurable:true,value:{postMessage:()=>{}}});}catch{}
try{const host=window.chrome?.webview;if(host)Object.defineProperty(host,'postMessage',{configurable:true,value:()=>{}});}catch{}
/* 浏览器里（测试、开发）没有 Tauri：给一份只会走 reply() 的 */
if(!window.__TAURI_INTERNALS__){let next=1;const callbacks=new Map();window.__TAURI_INTERNALS__={transformCallback:fn=>{const id=next++;callbacks.set(id,fn);return id;},unregisterCallback:id=>callbacks.delete(id),
 runCallback:(id,value)=>callbacks.get(id)?.(value),invoke:(command,args)=>reply(command,args),convertFileSrc:s=>s,metadata:{currentWindow:{label:'preview'},currentWebview:{label:'preview'}},plugins:{}};}
window.__megulitInvoke=window.__megulitNativeInvoke=(command,args)=>reply(command,args);
window.__megulitTranslateRequest=payload=>{let message;try{message=JSON.parse(payload);}catch{return;}Promise.resolve().then(()=>deliver(readerMessage(message)));};
window.__megulitOverlayRoute=()=>{};window.__megulitPickExecutable=async()=>'';

/* ---- 面板背后的画面和毛玻璃 ---- */
/* 游戏里桥把面板背后那一块游戏画面截下来交给 b.glassFrame（设备像素，相对这一页）。这里「游戏画面」就是铺满这一页的那张图：
   按 center/cover 画到同样大小的画布上，整页交回去 */
const sceneLayer=document.querySelector('.mg-preview-scene');
let frameShot=null,frameKey='';
/* cells(): the three cards' boxes, and the scale each panel is drawn at */
let cellList=null;const fitted={};
/* 三张卡时每个面板都缩放过：面板按没缩放的大小去取背后那块画面，所以每一格画的是放大 1/缩放 倍的那张图，透过毛玻璃看到的和格里的画面对得上。
   画布最宽 1600 像素（毛玻璃本来就是模糊的），交回去的 w/h 仍是整页的大小 */
async function sceneFrame(){
 const scale=devicePixelRatio||1,W=Math.round(innerWidth*scale),H=Math.round(innerHeight*scale),k=Math.min(1,1600/W),w=Math.round(W*k),h=Math.round(H*k);
 const boxes=cellList?cellList.map(c=>{const z=1/(fitted[c.kind]||1),cx=c.x+c.w/2,cy=c.y+c.h/2;return [cx-c.w*z/2,cy-c.h*z/2,c.w*z,c.h*z];}):[[0,0,innerWidth,innerHeight]];
 const key=scene.home+'|'+w+'x'+h+'|'+JSON.stringify(boxes);if(frameKey===key&&frameShot)return frameShot;
 frameKey=key;frameShot=null;const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.fillStyle='#140c0c';ctx.fillRect(0,0,w,h);
 if(scene.home)try{const img=new Image();img.src=scene.home;await img.decode();for(const [x,y,bw,bh] of boxes){const f=scale*k,c=Math.max(bw*f/img.naturalWidth,bh*f/img.naturalHeight),dw=img.naturalWidth*c,dh=img.naturalHeight*c;
  ctx.drawImage(img,x*f+(bw*f-dw)/2,y*f+(bh*f-dh)/2,dw,dh);}}catch{}
 if(frameKey!==key)return sceneFrame();
 return frameShot={image:canvas.toDataURL('image/jpeg',.85).split(',')[1],x:0,y:0,w:W,h:H};
}
let glassOn=false;
async function glass(rects){const b=window.__megulitChinese;glassOn=Array.isArray(rects)&&rects.length>0;if(!b?.glassFrame)return;if(!glassOn){b.glassFrame({clear:true});return;}b.glassFrame(await sceneFrame());}
const cssUrl=src=>src?`url("${String(src).replace(/"/g,'%22')}")`:'';
/* p.vars: the host's own --theme-* values (the Alt+T menu hands over its own), otherwise worked out from the theme mode */
function appearance(p){if(p.vars){for(const[key,value]of Object.entries(p.vars))if(value)document.documentElement.style.setProperty(key,value);document.documentElement.style.colorScheme=p.colorScheme||'normal';return;}
 const light=p.themeMode==='light',values={'--theme-primary':p.accent||'#ad1539','--theme-background':light?'#f5f5f7':p.themeMode==='black'?'#08090c':'#14161b','--theme-surface':light?'#ffffff':'#24272e','--theme-border':light?'#d5d6de':'#393e49','--theme-text':light?'#252832':'#f3f3f5','--theme-textSecondary':light?'#626878':'#adb1bc'};for(const[key,value]of Object.entries(values))document.documentElement.style.setProperty(key,value);document.documentElement.style.colorScheme=light?'light':'dark';}

/* ---- 模块 ---- */
storage.setItem('megulit-backlog-session',JSON.stringify(LOG));
storage.setItem('megulit-menu-tab','translate');
storage.setItem('megulit-onboarding-done','1');
let ready=false,error='';
const shown={kind:''};
try{
 for(const name of modules){
  if(name==='local-font')continue;
  const script=document.createElement('script');script.src='modules/'+name+'.js';
  await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error(name+': load failed'));document.head.append(script);});
 }
 const b=window.__megulitChinese;
 /* 游戏宿主（bootstrap.js）在内嵌页加的「扫描游戏界面文字」也装上，菜单和游戏里一页不差（预览里点不到） */
 installGameUiScan(b);
 window.__megulitMode?.set('translation');b.galStatus?.({bound:true,interfaceMode:'translation'});document.body.classList.add('megulit-gal-bound');
 /* 游戏窗口的大小：设置页按预览框的宽度改这一页的宽度，和游戏窗口改大小时一样重新报给面板 */
 const layout=()=>b.galLayout?.({clientX:0,clientY:0,clientWidth:innerWidth,clientHeight:innerHeight,surfaceWidth:innerWidth,surfaceHeight:innerHeight});
 layout();addEventListener('resize',()=>{layout();if(glassOn)window.__megulitGlassReport?.();});
 ready=true;
}catch(e){error=String(e?.stack||e);document.querySelector('#reader-status').textContent=String(e);}

const frames=n=>new Promise(resolve=>{const step=()=>n--<=0?resolve():requestAnimationFrame(step);step();});
function closeAll(){const b=window.__megulitChinese;if(!b)return;
 if(document.querySelector('.megulit-cn-dialog[open]'))b.toggleGalMenu?.();
 b.closeBacklog?.();b.closeLocalSelection?.();document.querySelector('body>.megulit-selection-card')?.remove();}
const panelOf=kind=>document.querySelector(kind==='menu'?'.megulit-cn-dialog[open]':kind==='log'?'.megulit-backlog[data-open]':'body>.megulit-selection-card');
function open(kind){const b=window.__megulitChinese;
 if(kind==='menu'){storage.setItem('megulit-menu-tab','translate');b.toggleGalMenu?.();}
 else if(kind==='log')b.openBacklog?.();
 else if(kind==='card'){const w=innerWidth,h=innerHeight,rect={left:w*.42,top:h*.70,right:w*.42+64,bottom:h*.70+36,width:64,height:36};return b.lookupAt?.({text:LINE,position:WORD.start,rects:[rect]});}
}
/* 打开 kind 那一个面板（menu / log / card），别的收起 */
async function show(kind){
 const b=window.__megulitChinese;if(!b||!ready)return false;shown.kind=kind;cells(null);closeAll();await frames(2);open(kind);
 await frames(3);return true;
}
/* 三张卡：list 是每张卡在这一页里的那一格（{kind,x,y,w,h,r}，CSS 像素）。三个面板同时打开（游戏里也能同时开着），每个按自己的大小
   等比缩放、居中到自己那一格（用 transform；面板自己的开合动画和拖动用的是 scale / translate 两个属性，互不相碰），裁到格子的圆角里；
   格里垫「游戏画面」。
   null 收起这种排法 */
async function cells(list){
 const b=window.__megulitChinese;if(!b||!ready)return false;
 if(!list){if(cellList){cellList=null;delete document.body.dataset.layout;sceneLayer.replaceChildren();for(const kind of ['menu','log','card']){const el=panelOf(kind);for(const k of ['transform','clip-path'])el?.style.removeProperty(k);}}return true;}
 cellList=list;document.body.dataset.layout='cells';shown.kind='';
 const missing=list.filter(c=>!panelOf(c.kind));for(const c of missing)await open(c.kind);
 /* fitted once their opening is over: the menu clears its inline transform when its unfold ends (menu-layout.js); the cards' page is
    shown only after this, so the unfold is not seen here */
 const settled=el=>!el||!el.dataset.surfacePending&&!el.classList.contains('megulit-menu-enter')&&!el.getAnimations().length;
 /* no frame cap: the menu ends its own opening (interaction.js waits at most 700 ms for the surface, menu-layout.js clears the unfold
    450 ms on), and fitting before that end was undone by it */
 if(missing.length){await frames(2);while(!list.every(c=>settled(panelOf(c.kind))))await frames(1);}
 /* 2026-12-14 (owner: Alt+T 外观 dragging a slider was very slow): the Alt+T menu hands over the same three boxes with every slider
    step. The game screen under them (each cell carries the whole picture as a data URL in its style) is laid again only when the boxes
    change, and fit() leaves a panel alone while its size, place and box are as it last fitted them */
 const key=JSON.stringify(list);
 if(key!==sceneKey||sceneLayer.children.length!==list.length){sceneKey=key;sceneLayer.replaceChildren(...list.map(c=>{const i=document.createElement('i');i.style.cssText=`left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;border-radius:${c.r||0}px;background-image:${cssUrl(scene.home)}`;return i;}));}
 fit();if(glassOn)window.__megulitGlassReport?.();return true;
}
let sceneKey='';const fitKeys=new WeakMap();
function fit(){
 for(const c of cellList||[]){const el=panelOf(c.kind);if(!el)continue;
  /* offset sizes ignore transforms: one style and layout pass tells whether the panel is still where it was fitted */
  const cs=getComputedStyle(el),seen=[c.x,c.y,c.w,c.h,c.r,el.offsetWidth,el.offsetHeight,el.offsetLeft,el.offsetTop,cs.translate,cs.scale].join(',');
  if(fitKeys.get(el)===seen&&el.style.getPropertyValue('clip-path'))continue;fitKeys.set(el,seen);
  for(const k of ['transform','clip-path'])el.style.removeProperty(k);
  const s=Math.min(2,c.w*.86/el.offsetWidth,c.h*.86/el.offsetHeight);fitted[c.kind]=s;el.style.setProperty('transform',`scale(${s.toFixed(4)})`,'important');
  const r=el.getBoundingClientRect(),dx=Math.round(c.x+c.w/2-(r.left+r.right)/2),dy=Math.round(c.y+c.h/2-(r.top+r.bottom)/2);el.style.setProperty('transform',`translate(${dx}px,${dy}px) scale(${s.toFixed(4)})`,'important');
  /* 面板的阴影不出格：裁到格子（面板自己的坐标里，按缩放换算） */
  const left=(r.left+dx-c.x)/s,top=(r.top+dy-c.y)/s,right=(c.x+c.w-r.right-dx)/s,bottom=(c.y+c.h-r.bottom-dy)/s;
  el.style.setProperty('clip-path',`inset(${-top}px ${-right}px ${-bottom}px ${-left}px round ${(c.r||0)/s}px)`,'important');}
}
addEventListener('resize',()=>{if(cellList)requestAnimationFrame(fit);});
/* 设置页交来的：面板外观（存储里 megulit-menu-background 那一份，含没保存的改动）、背景图、语言、主题 */
/* 2026-12-14: a slider step hands over the same pictures and theme again; only what changed is laid again (a picture is a data URL of
   several MB: setting it on the scene and asking the reader to load it again cost more than the step itself) */
let sceneShown=null,appearanceShown='';
async function apply(o={}){
 const before={...scene};if(o.scene)scene={...scene,...o.scene};const pictures=scene.home!==before.home||scene.game!==before.game;
 if(scene.home!==sceneShown){sceneShown=scene.home;sceneLayer.style.backgroundImage=cssUrl(scene.home);for(const cell of sceneLayer.children)cell.style.backgroundImage=cssUrl(scene.home);if(glassOn)glass([1]);}
 if(o.appearance){appearancePrefs={...appearancePrefs,...o.appearance};const key=JSON.stringify(appearancePrefs);if(key!==appearanceShown){appearanceShown=key;appearance(appearancePrefs);}}
 if(o.language&&o.language!==language){language=o.language;storage.setItem('megulit-ui-language',language);window.__megulitI18n?.set?.(language);}
 if(o.panels)storage.setItem('megulit-menu-background',JSON.stringify(o.panels));
 /* the live flag: a slider of the menu is being dragged, its picture effects are shown without baking (background.js) */
 const b=window.__megulitChinese;if(b)b.pictureLive=!!o.live;
 await b?.hostRefreshAppearance?.({pictures}).catch(()=>{});
 if(cellList){await frames(1);fit();}
 window.__megulitGlassReport?.();
}
/* 设置页里指着哪条滑条：标出它改的那一层（image 背景图 / glass 毛玻璃 / panel 面板本身），和 #1968 的示意图同一套标法 */
function mark(part){if(['image','glass','panel'].includes(part))document.body.dataset.part=part;else delete document.body.dataset.part;}
/* 打开着的那个面板在这一页里的位置，和它正文的字号（设置页按它缩放，缩完不小于 11px） */
const BODY_TEXT={menu:'.megulit-menu-content label',log:'.megulit-log-tr',card:'.megulit-selection-body'};
function bounds(){const p=document.querySelector('.megulit-cn-dialog[open]:not([data-leaving]),.megulit-backlog[data-open],body>.megulit-selection-card');if(!p)return null;
 const r=p.getBoundingClientRect(),text=[...p.querySelectorAll(BODY_TEXT[shown.kind]||'*')].find(n=>n.getClientRects().length);
 /* the opening animation scales the panel around its centre: the unscaled box around the same centre */
 const w=p.offsetWidth||r.width,h=p.offsetHeight||r.height;
 return {x:(r.left+r.right)/2-w/2,y:(r.top+r.bottom)/2-h/2,w,h,font:parseFloat(getComputedStyle(text||p).fontSize)||14};}
window.__megulitPanelPreview={show,cells,apply,mark,bounds,get kind(){return shown.kind;},get ready(){return ready;},error};
document.documentElement.classList.add('megulit-ready');
window.parent?.dispatchEvent(new window.parent.CustomEvent('megulit-panel-preview',{detail:{ready,error}}));
