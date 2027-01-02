// SPDX-License-Identifier: GPL-3.0-or-later
(function installHookPanel(){
 'use strict';if(document.readyState==='loading'||!window.__megulitChinese?.galStatus){document.addEventListener('DOMContentLoaded',installHookPanel,{once:true});
  return;}const b=window.__megulitChinese;if(b.megulitHookPanel)return;b.megulitHookPanel=true;
 let state={},panels=new Set();
 const send=m=>window.__megulitTranslateRequest(JSON.stringify(m));
 /* E346 (user 2026-11-10): when no stream of any engine can be embedded, say once over the game's picture how to get the game adapted; the 内嵌 panel keeps the same line with a button. */
 const FEEDBACK_URL='https://github.com/ilynthn/MeguLit/issues';
 let noticeRun='',sharedShown=0;
 const shown=new Set(),notices=new Map();
 function removeNotice(key){
  const item=notices.get(key);if(!item)return;
  clearTimeout(item.timer);item.node.remove();notices.delete(key);
 }
 /* 2026-12-28 (蒼の彼方のフォーリズム（苍之彼方的四重奏）, screenshot: 「这个游戏暂时不能隐藏原文」 stood across the end of the translation). The bottom of the
    picture is where the dialogue box is, so a notice stands near the top of the picture, one under another; only where text stands there (a page
    of text from the top) and none at the bottom, it goes to the bottom */
 const FIXED='position:fixed;z-index:2147481500;box-sizing:border-box;width:max-content;margin:0;';
 /* All of them over the game's own picture (a window may be anywhere on the monitor), the one about the game's text (gal.js layoutNotice) first. Where
    the reader stands away from the game's text (gal.js gameAside) the game's line is in the other half: the notice goes between the two */
 function placeNotices(){
  const own=document.querySelector('.megulit-hook-notice[data-for]'),nodes=[...(own?[own]:[]),...[...notices.values()].map(n=>n.node)];
  if(!nodes.length)return;
  const screen=b.gameScreen?.()||{left:0,top:0,width:window.innerWidth,height:window.innerHeight},game=b.gameArea?.()||screen;
  const left=Math.max(screen.left,game.left),y=Math.max(screen.top,game.top),right=Math.min(screen.left+screen.width,game.left+game.width),end=Math.min(screen.top+screen.height,game.top+game.height);
  const area=right-left>=200&&end-y>=150?{left,top:y,right,bottom:end}:{left:screen.left,top:screen.top,right:screen.left+screen.width,bottom:screen.top+screen.height};
  const texts=[...document.querySelectorAll('.char-token,.megulit-cn-output,.megulit-page-lines>div')].filter(n=>n.checkVisibility({visibilityProperty:true})).map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
  const aside=!!document.querySelector('body.megulit-game-aside'),low=!!document.querySelector('body.megulit-game-aside-low');
  /* under the capsule, which has a place of its own at the top of a small window */
  const keys=[...document.querySelectorAll('.mg-cap-hit')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.top<area.top+(area.bottom-area.top)*.3&&r.bottom>area.top&&r.left<area.right&&r.right>area.left);
  const first=Math.max(area.top+(area.bottom-area.top)*.09,...keys.map(r=>r.bottom+4)),under=aside&&!low&&texts.length?Math.max(first,...texts.map(r=>r.bottom+12)):first,over=aside&&low&&texts.length?Math.min(...texts.map(r=>r.top))-12:0;
  let at=0;
  for(const node of nodes){
   node.style.transform='translateX(-50%)';node.style.left=(area.left+area.right)/2+'px';node.style.maxWidth=Math.min(node===own?560:620,area.right-area.left-32)+'px';node.style.bottom='auto';
   const height=node.offsetHeight||0,put=top=>{node.style.top=Math.round(top)+'px';};
   const covers=()=>{const n=node.getBoundingClientRect();return texts.some(r=>r.left<n.right&&r.right>n.left&&r.top<n.bottom&&r.bottom>n.top);};
   if(over)put(over-at-height);
   else{put(under+at);if(!aside&&texts.length&&covers()){put(area.bottom-24-at-height);if(covers())put(under+at);}}
   at+=height+8;
  }
 }
 b.placeNotices=placeNotices;
 function trackNotice(key,node,ms){
  removeNotice(key);
  const item={node,closing:false};
  const close=()=>{
   if(item.closing||notices.get(key)!==item)return;
   item.closing=true;clearTimeout(item.timer);node.style.opacity='0';
   item.timer=setTimeout(()=>removeNotice(key),650);
  };
  if(key==='feedback')node.addEventListener('click',e=>{e.stopPropagation();close();},{capture:true});
  else node.onclick=close;
  item.timer=setTimeout(close,ms);notices.set(key,item);placeNotices();
 }
 const feedbackCopy=()=>({zh:['这个游戏暂时不能隐藏原文：请点主界面顶栏的「遇到问题？点这里反馈」，附上游戏名和截图，一般一天内就能适配','去反馈'],ja:['このゲームはまだ原文を隠せません：メイン画面上部の「困ったときはこちら」からゲーム名とスクリーンショットを添えて報告してください。通常 1 日以内に対応します','報告する'],
  en:['This game cannot hide its original text yet. Use “Having trouble? Send feedback” at the top of the main window, with the game name and a screenshot; it is usually supported within a day','Send feedback']})[(document.documentElement.lang||'zh').slice(0,
  2)]||['这个游戏暂时不能隐藏原文：请点主界面顶栏的「遇到问题？点这里反馈」，附上游戏名和截图，一般一天内就能适配','去反馈'];
 const captureMessage=message=>{
  const lang=(document.documentElement.lang||'zh').slice(0,2);
  if(message==='隐藏检查通过：绘制已拦截，本句扫描区未识别到日文')
   return {en:'Original text hidden. Drawing was intercepted and no Japanese was found in this line’s scan area',ja:'原文の非表示を確認しました。描画を抑止し、この台詞の検出範囲に日本語は見つかりませんでした'}[lang]||message;
  if(message==='画面未确认：本句画面检查已暂缓')
   return {en:'Visual confirmation deferred for this line',ja:'この台詞の画面確認を見送りました'}[lang]||message;
  /* core/hook-control.cjs remembered(): the dialogue stream is known from the game's Seed before its first line */
  if(message==='作品配置已给出剧情台词流，从第一句开始替换')
   return {en:'This game’s adaptation data names the dialogue stream. Replacement starts from the first line',ja:'作品の適応データで台詞ストリームが分かっています。最初の一文から置き換えます'}[lang]||message;
  return message;
 };
 const openFeedback=()=>{try{const inv=window.__TAURI_INTERNALS__?.invoke;if(inv){inv('plugin:opener|open_url',{url:FEEDBACK_URL}).catch(()=>navigator.clipboard?.writeText(FEEDBACK_URL));
  return;}}catch{}try{navigator.clipboard.writeText(FEEDBACK_URL);}catch{}};
 /* E347: a Chinese build (or Chinese text read as garbage) is said where the user is looking, once per game run */
 function chineseNotice(kind='chinese'){
  if(shown.has(kind))return;shown.add(kind);
  removeNotice(kind==='foreign'?'chinese':'foreign');
  /* 2026-11-13 a game showing English (or another language) that MeguLit could not map back to Japanese */
  const copy=(kind==='foreign'?{zh:'检测到游戏目前显示的不是日文（例如英文），MeguLit 需要日文原文。请在游戏自己的设置或 Steam（游戏属性 → 语言）里切换成日文后继续',ja:'ゲームが日本語以外（英語など）で表示されています。MeguLit には日本語の原文が必要です。ゲームの設定か Steam（プロパティ → 言語）で日本語に切り替えてください',en:'The game is showing a language other than Japanese (English, for example). MeguLit needs the Japanese original: switch the game to Japanese in its own settings or in Steam (Properties → Language)'}:{zh:'检测到游戏剧本目前是中文，MeguLit 需要日文原文。请先在游戏设置或 Steam（游戏属性 → 语言）里改成日文；游戏本身不支持日文的话，用「工具 → 换成日文」；如果游戏目录里没有检测到日文剧本，需要先自行获取日文原版资源，再选「从日文原版导入」，支持直接导入日文原版压缩包，自动恢复成日文',
   ja:'ゲームのシナリオが中国語になっています。MeguLit には日本語の原文が必要です。まずゲームの設定か Steam（プロパティ → 言語）で日本語に切り替えてください。ゲームが日本語に対応していなければ「ツール → 日本語版へ」を使ってください。ゲームフォルダに日本語のシナリオが見つからない場合は、日本語版の素材を用意してから「日本語原版から取り込む」を選んでください（日本語版の圧縮ファイルをそのまま取り込めます）',
   en:'The game script is currently in Chinese, but MeguLit needs the Japanese original. First switch the game to Japanese in its own settings or in Steam (Properties → Language). If the game has no Japanese, use Tools → Switch to Japanese. If no Japanese script is found in the game folder, get the Japanese release yourself, then choose Import from the Japanese original; a Japanese release archive can be imported directly'})[(document.documentElement.lang||'zh').slice(0,
   2)]||'';
  const n=document.createElement('div');n.className='megulit-chinese-notice'+(kind==='foreign'?' is-foreign':'');n.setAttribute('role','alert');n.textContent=copy;
  n.style.cssText='font:13px/1.6 Meiryo,"Microsoft YaHei",sans-serif;color:#ffe2c2;background:rgba(70,16,16,.85);border:1px solid rgba(255,140,120,.45);border-radius:8px;padding:8px 12px;margin-top:8px;text-shadow:none;-webkit-text-stroke:0;cursor:pointer;transition:opacity .6s ease;';
  n.style.cssText+=FIXED;document.body.appendChild(n);
  trackNotice(kind,n,20000);}
 /* E370: a game started from another user's shared adaptation record says so once */
 function sharedNotice(stamp){if(stamp===sharedShown)return;sharedShown=stamp;
  const copy=({zh:'已套用共享适配设置',ja:'共有された適応設定を適用しました',en:'Applied shared adaptation settings'})[(document.documentElement.lang||'zh').slice(0,2)]||'已套用共享适配设置';
  const n=document.createElement('div');n.className='megulit-shared-notice';n.setAttribute('role','status');n.textContent=copy;
  n.style.cssText='font:13px/1.6 Meiryo,"Microsoft YaHei",sans-serif;color:#d4f3e2;background:rgba(12,40,28,.78);border:1px solid rgba(110,210,160,.35);border-radius:8px;padding:6px 10px;margin-top:8px;text-shadow:none;-webkit-text-stroke:0;cursor:pointer;transition:opacity .6s ease;';
  n.style.cssText+=FIXED;document.body.appendChild(n);
  trackNotice('shared',n,8000);}
 function captionFeedback(){if(shown.has('feedback'))return;shown.add('feedback');
  const n=document.createElement('div');n.className='megulit-embed-feedback';n.setAttribute('role','status');n.textContent=feedbackCopy()[0];
  n.style.cssText='font:13px/1.6 Meiryo,"Microsoft YaHei",sans-serif;color:#ffd9a8;background:rgba(40,20,10,.78);border:1px solid rgba(255,190,120,.35);border-radius:8px;padding:6px 10px;margin-top:8px;text-shadow:none;-webkit-text-stroke:0;cursor:pointer;transition:opacity .6s ease;';
  /* 2026-11-21 (owner screenshot, ファタモルガーナの館: a narrow brown box over the line's last character and the translation): inside the sentence
     window an anchored line (text-place.js max-width, game row breaks) squeezed it into a strip at the line's end. It is its own box, fixed */
  n.style.cssText+=FIXED;
  document.body.appendChild(n);
  trackNotice('feedback',n,8000);}
 function updateNotices(m){
  const run=String(state.gameProcessId||'')+'|'+String(state.gameStarted||'');
  if(m.type==='gameClosed'||run!==noticeRun){
   for(const key of notices.keys())removeNotice(key);
   shown.clear();sharedShown=0;noticeRun=run;
   if(m.type==='gameClosed')return;
  }
  if(m.sourceChinese===true)chineseNotice();else if(m.sourceChinese===false)removeNotice('chinese');
  if(m.sourceForeign===true)chineseNotice('foreign');else if(m.sourceForeign===false)removeNotice('foreign');
  if(Number.isFinite(m.sharedAdaptation)&&m.sharedAdaptation>0)sharedNotice(m.sharedAdaptation);
  if(m.hookEmbedUnsupported===true)captionFeedback();else if(m.hookEmbedUnsupported===false)removeNotice('feedback');
  placeNotices();
 }
 function permissionText(){
  const notice=state.hookPermissionNotice||state.hookBlockedNotice;
  return notice?.[document.documentElement.lang?.slice(0,2)]||notice?.zh||'';
 }
 const previous=b.galStatus;b.galStatus=m=>{previous(m);state={...state,...m};
  if(m.type==='gameClosed'){state.hookPermissionNotice=null;state.hookBlockedNotice=null;}
  b.permissionCardStatus?.(m,state);
  /* E416: the reader knows when the hook can only read (the game's text stays visible); fallbacks key off this class only */if('hookEmbedUnsupported' in m||'hookProfile' in m)document.body.classList.toggle('megulit-readonly-hook',
  state.hookEmbedUnsupported===true&&state.hookProfile!=='off');
  updateNotices(m);
  if(m.hookProfile)b.restoreGalSettings?.({hookProfile:m.hookProfile,maskMode:m.hookAutoOcr?'local':'hook',bindEnabled:true});for(const p of panels)if(p.isConnected)paint(p);
  else panels.delete(p);};
 const style=document.createElement('style');style.textContent=`
 .megulit-hook-main{display:grid;gap:8px;margin-bottom:10px}.megulit-hook-summary{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;padding:8px 10px;border-radius:9px;background:#7891ad16}.megulit-hook-summary i{width:9px;height:9px;border-radius:50%;flex:none;background:#888}.megulit-hook-summary[data-tone=ok] i{background:#4fc08a;box-shadow:0 0 6px #4fc08a99}.megulit-hook-summary[data-tone=busy] i{background:#e0b04f}.megulit-hook-summary[data-tone=warn] i{background:#e0794f}.megulit-hooks .megulit-hook-switch{display:flex!important;align-items:center;margin:0!important;font-size:13px;cursor:pointer}.megulit-hook-hint{margin:-4px 0 0 41px}.megulit-hook-advanced h5{margin:12px 0 0;font-size:12px}.megulit-hook-advanced .megulit-hook-switch{margin-top:12px!important}
 .megulit-hooks{margin:15px 0;padding:14px;border:1px solid var(--theme-border,#45607e);border-radius:12px;background:color-mix(in srgb,var(--theme-background,#14263e) 45%,transparent)}
 .megulit-hooks h4{margin:0 0 4px;font-size:15px}.megulit-hooks p{margin:7px 0;font-size:12px;line-height:1.6}.megulit-hook-engines{display:grid;gap:7px;margin:12px 0}.megulit-hook-engines button{margin:0!important;padding:10px!important;text-align:left;border-radius:9px!important;width:100%}.megulit-hook-engines button span{display:block;font-size:11px;opacity:.75;margin-top:3px}.megulit-hook-engines button[aria-pressed=true]{border-color:var(--theme-primary,#82b6ff)!important;background:color-mix(in srgb,var(--theme-primary,#82b6ff) 15%,transparent)!important}.megulit-hooks button:disabled{opacity:.45;cursor:not-allowed}.megulit-hook-proof{padding:10px;border-radius:8px;background:#7891ad16}.megulit-hook-proof[data-state=verified]{background:#3bbb771b;border:1px solid #59bd8a}.megulit-hook-proof[data-state=visible],.megulit-hook-proof[data-state=unsupported]{background:#e18b5b18;border:1px solid #d99b6b}.megulit-hook-chips{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px}.megulit-hook-chips span{font-size:10px;padding:2px 5px;border-radius:4px;background:#88a8ce1c}.megulit-hook-proof strong{font-size:12px;font-weight:500}.megulit-hook-time{display:block;font-size:10px;opacity:.65;margin-top:5px}.megulit-hook-row{padding:10px 0;border-bottom:1px solid var(--theme-border,#45607e)}.megulit-hook-row>strong{font-size:12px;overflow-wrap:anywhere}.megulit-hook-row>small{display:block;max-height:35px;overflow:hidden}.megulit-hook-actions{display:flex;flex-wrap:wrap;gap:5px}.megulit-hook-actions button{margin:6px 0 0!important;font-size:11px!important}
 `;document.head.append(style);
 function text(node,value){if(node.textContent!==value)node.textContent=value;}
 const streamProbeMessages={
  connecting:['正在连接游戏钩子','Connecting to the game hook.','ゲームのフックに接続しています'],
  waiting:['正在探测正文文本流，请在游戏里推进一句','Probing dialogue streams. Advance one line in the game.','本文のテキストストリームを探索中です。ゲームを一文進めてください'],
  connectionFailed:['钩子连接失败，点击「重新选取文本流」重试，或重启游戏','Could not connect to the game hook. Select “Re-pick text stream” to retry, or restart the game.','ゲームのフックに接続できませんでした。「テキストストリームを選び直す」で再試行するか、ゲームを再起動してください'],
  recovered:['文本流已恢复，已收到本局新对白','Text stream recovered. New dialogue received.','テキストストリームが復旧し、今回のプレイの新しい台詞を受信しました'],
  timedOut:['还没有收到新对白，请继续推进或再次重选','No new dialogue yet. Advance again or retry.','新しい台詞をまだ受信していません。ゲームを進めるか、再試行してください'],
  unbound:['请先绑定当前游戏窗口','Bind the current game window first.','現在のゲームウィンドウを先に紐付けてください'],
  disabled:['Hook 已停止，请先开启读取','Text capture is stopped. Start it first.','テキスト取得が停止しています。先に開始してください'],
 };
 b.hookReselectText=()=>{
  if(state.hookPermissionNotice||state.hookBlockedNotice)return permissionText();
  const phase=state.hookReselectState==='waiting'&&state.processAttached===false?'connecting':state.hookReselectState;
  return streamProbeMessages[phase]?.[({en:1,ja:2})[document.documentElement.lang?.slice(0,2)]||0]||'';
 };
 function paint(p){
{const fx=p.querySelector('[data-hook-fx]');if(fx){fx.hidden=!(state.readModeHint===true&&state.hookHide===true);/* 2026-11-21 (owner) read mode is only ever switched by the user: a self-check or text-effects verdict shows this hint and a button, nothing switches by itself */const why=typeof state.readReason==='string'?state.readReason:'',t=fx.querySelector('[data-hook-fx-why]'),bt=fx.querySelector('[data-hook-fx-back]');if(t)t.textContent='这部游戏可能有显示问题，可以手动切读模式'+(why?'（'+why+'）':'');if(bt)bt.textContent='切读模式';}}for(const cb of p.querySelectorAll('[data-hook-pref]')){const v=cb.dataset.hookPref==='hookHide'?state.hookHide===true:state[cb.dataset.hookPref]!==false;if(cb.checked!==v&&document.activeElement!==cb)cb.checked=v;
 }
  {const hiding=['embed','euphoria474'].includes(state.hookProfile),threads=state.hookThreads||[],sel=threads.find(t=>t.selected);let tone='idle',parts=[];
   if(state.hookProfile==='off'){parts.push('Hook 已停止');}
   else{parts.push(state.processAttached?'游戏已连接':'等待游戏');if(sel)parts.push('文本流 '+sel.name.replace('EmbedEuphoria474_DrawHide_TEST2','YU-RIS 0.474'));
    if(hiding){if(state.hookCheckState==='visible'){parts.push('原文仍可见');tone='warn';}else if(['switching','baseline','checking'].includes(state.hookCheckState)||!state.processAttached){
     parts.push('隐藏切换中');tone='busy';}else{parts.push(state.hookVisualVerified?'原文已隐藏':'隐藏已开启');tone='ok';}}
    else if(state.hookHide&&state.hookAutoOcr){parts.push('OCR 遮盖原文');tone=state.processAttached?'ok':'idle';}
    else if(state.hookHide){parts.push('等待可隐藏的文本流');tone='busy';}else{parts.push('原文显示中（只读取）');tone=state.processAttached?'ok':'idle';}}
   const sum=p.querySelector('[data-hook-summary]');sum.dataset.tone=tone;text(p.querySelector('[data-hook-summary-text]'),parts.join(' · '));}
    // Chosen automatically: embed when the game's stream can be embedded, otherwise read + OCR cover.
    text(p.querySelector('[data-hook-mode]'),state.hookProfile==='off'?'Hook 已停止':state.hookProfile==='euphoria474'?'自动：YU-RIS 0.474 绘制隐藏原文':state.hookProfile==='embed'?'自动：LunaHook 内嵌，在引擎内隐藏原文':state.hookAutoOcr?'自动：只读取台词 + OCR 遮盖原文（当前已发现的文本流没有提供内嵌）':state.hookHide?'自动：只读取台词，等待可内嵌的文本流':'自动：只读取台词（未开启隐藏原文）');
  const proof=p.querySelector('[data-hook-proof]');proof.dataset.state=state.hookCheckState||'waiting';
  text(p.querySelector('[data-hook-message]'),b.hookReselectText()||(state.hookEmbedUnsupported?feedbackCopy()[0]:captureMessage(state.hookCheckMessage)||'在游戏里点一下推进一句，MeguLit 就会开始读'));
  {const row=p.querySelector('[data-hook-feedback-row]'),show=state.hookEmbedUnsupported===true&&state.hookProfile!=='off';if(row.hidden===show)row.hidden=!show;
   text(row.querySelector('button'),feedbackCopy()[1]);}
  text(p.querySelector('[data-hook-connection]'),state.hookProfile==='off'?'已停止':state.processAttached?'游戏已连接':'等待游戏连接');
  text(p.querySelector('[data-hook-capture]'),!['waiting','timedOut'].includes(state.hookReselectState)&&state.receivedText&&state.hookCaptureCharacters?'已捕捉 '+state.hookCaptureCharacters+' 字':'等待新台词');
  text(p.querySelector('[data-hook-hide]'),state.hookVisualVerified?'隐藏检查通过':state.hookCheckState==='visible'?'原文仍可见':state.hookProfile==='read'?'仅读取':'画面待确认');
  text(p.querySelector('[data-hook-time]'),state.hookCheckedAt?(time=>({en:'Last passed '+time+' · no Japanese found in the scan area',ja:'前回の確認 '+time+' · 検出範囲に日本語は見つかりませんでした'})[(document.documentElement.lang||'zh').slice(0,2)]||'上次通过 '+time+' · 扫描区内未识别到日文')(new Date(state.hookCheckedAt).toLocaleTimeString()):'只检查游戏自己的画面，MeguLit 的译文不算在内');
  p.querySelector('[data-hook-force]').hidden=!(state.hookCheckState==='unverified'&&!state.hookBaselineVerified&&['euphoria474','embed'].includes(state.hookProfile));
  const threads=state.hookThreads||[],key=JSON.stringify(threads);if(p.dataset.threadKey!==key){p.dataset.threadKey=key;const list=p.querySelector('[data-hook-streams]');
   list.replaceChildren();if(!threads.length){const e=document.createElement('small');e.textContent='还没有发现文本流，在游戏里推进一句';list.append(e)};for(const t of threads.slice(0,
   12)){
   const row=document.createElement('div');row.className='megulit-hook-row';const title=document.createElement('strong');title.textContent=(t.selected?'● ':'')+t.name.replace('EmbedEuphoria474_DrawHide_TEST2',
    'YU-RIS 0.474 · 绘制隐藏');const sample=document.createElement('small');sample.textContent=t.sample||'推进一句查看此流的内容';const actions=document.createElement('div');actions.className='megulit-hook-actions';
   // The hiding method follows automatically from the stream (embed when it can be embedded, otherwise OCR cover).
   const use=document.createElement('button');use.type='button';use.textContent='使用这条文本流';use.onclick=()=>send({type:'hookStart',profile:'auto',id:t.id});actions.append(use);
   row.append(title,sample,actions);list.append(row);
  }}
 }
 window.addEventListener?.('megulit-language-change',()=>{for(const p of panels)if(p.isConnected)paint(p);});
 function mount(){for(const container of document.querySelectorAll('[data-gal-hook-options]')){
  if(container.querySelector('.megulit-hooks'))continue;
  const p=document.createElement('section');p.className='megulit-hooks';p.setAttribute('aria-label','Hook 引擎启动与效果检查');
  p.innerHTML=`<div class="megulit-hook-main">
    <div class="megulit-hook-summary" data-hook-summary><i data-hook-dot></i><span data-hook-summary-text></span></div>
    <label class="megulit-hook-switch"><input type="checkbox" data-hook-pref="hookHide"><span>隐藏游戏原文</span></label><div class="megulit-hook-fx" data-hook-fx hidden><span data-hook-fx-why>这部游戏可能有显示问题，可以手动切读模式</span> <button type="button" data-hook-fx-back>切读模式</button></div>
    <small class="megulit-hook-hint">开或关之后约 3 秒，从下一句开始生效；当前已显示的那句不会立刻变</small>
    <div class="megulit-hook-actions"><button type="button" data-hook-reselect title="当前文本流读到的是乱码或不是台词时，换一条文本流">文本不对？重新选取文本流</button></div>
    <label class="megulit-hook-switch"><input type="checkbox" data-hook-pref="hookAutoStart">全自动：读取台词、同步原文样式并内嵌</label>
    <small class="megulit-hook-mode" data-hook-mode></small>
   </div>
   <div class="megulit-hook-proof" data-hook-proof role="status" aria-live="polite"><div class="megulit-hook-chips"><span data-hook-connection></span><span data-hook-capture></span><span data-hook-hide></span></div><strong data-hook-message></strong><div class="megulit-hook-actions" data-hook-feedback-row hidden><button type="button" data-hook-feedback></button></div><small class="megulit-hook-time" data-hook-time></small></div>
   <details class="megulit-hook-advanced"><summary>高级：Hook 引擎与文本流</summary>
    <label class="megulit-hook-switch"><input type="checkbox" data-hook-pref="hookFast">快速切换（跳过「先显示一句确认原文位置」，少等一句）</label>
    <div class="megulit-hook-actions"><button type="button" data-hook-check>重新检查游戏画面</button><button type="button" data-hook-restart>重新启动 Hook</button><button type="button" data-hook-stop>停止 Hook</button><button type="button" data-hook-force hidden>跳过基线并启动（效果未确认）</button></div>
    <p>检查范围沿用下方「原文字扫描范围」；画面检查只在本机处理</p>
    <h5>已发现的文本流</h5><div data-hook-streams><small>还没有发现文本流，在游戏里推进一句</small></div>
   </details>`;
  p.querySelector('[data-hook-restart]').onclick=()=>send({type:'hookStart',profile:'auto'});
  {const back=p.querySelector('[data-hook-fx-back]');if(back)back.onclick=()=>{state={...state,hookHide:false,readModeHint:false};send({type:'hookPrefs',settings:{hookHide:false}});};}
  p.querySelector('[data-hook-reselect]').onclick=()=>send({type:'hookReselect'});
  p.querySelector('[data-hook-feedback]').onclick=openFeedback;
  for(const cb of p.querySelectorAll('[data-hook-pref]'))cb.onchange=()=>{state={...state,[cb.dataset.hookPref]:cb.checked};send({type:'hookPrefs',settings:{[cb.dataset.hookPref]:cb.checked}});
   paint(p)};
  p.querySelector('[data-hook-check]').onclick=()=>send({type:'hookCheck'});p.querySelector('[data-hook-stop]').onclick=()=>send({type:'hookStart',profile:'off'});
   p.querySelector('[data-hook-force]').onclick=()=>send({type:'hookStart',profile:state.hookProfile,force:true});
  container.prepend(p);panels.add(p);
  container.closest('.megulit-cn-dialog')?.addEventListener('close',()=>panels.delete(p),{once:true});
  paint(p);
 }}
 new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});mount();
 b.megulitHookStatus=()=>({...state});
 /* the one reading of "MeguLit hides the game's own text of the line right now" (the embed hides it in the game; the self-check has
    not seen it on screen, and the hiding has begun: while the first line's own text is still being checked, baseline, the game shows it): cover-frame.js neither looks for the game's text nor erases it then */
 b.gameTextHidden=()=>state.hookHide!==false&&state.processAttached===true&&['embed','euphoria474'].includes(state.hookProfile)&&!['visible','baseline'].includes(state.hookCheckState);
})();
