// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-06 (owner, on the 1.4.34 settings: 「特效 翻译 词典 查词 语音 也要优化 … 文字这边下面的设置也是太难用了 太长 全部都参考常规的」).
   The schema pages (翻译, 辞典与解释, 查词与高亮, 语音, 文字与注音, 内嵌与 Hook, 沉浸模式, 位置与 OCR, 游戏内面板) are laid out like
   常规与外观: small gold group titles, related switches as a grid of tiles, related sliders side by side, short choices as a
   segmented switch, rarely changed items folded under 高级, and the strength of a switch only shown while it is on.
   Presentation only: the same <label class="settings-row"> nodes are moved, every control keeps its name and value, so
   autosave, the settings search (it opens the enclosing <details>) and every other page script work as before. */
import {managedLocal} from './translation-settings.js';
import {WHERE} from './settings-layout.js';
const T=(zh,en,ja)=>({zh,en,ja});
/* pages built only from the components of docs/settings-design.md: their buttons, fields and rows take the shared look
   (settings-compact.css .sc-unified). A page joins by adding its id here once it no longer draws its own controls. */
export const UNIFIED=['dictionary','lookup','speech','study','reader','anki','library','novel-sources','data','online'];
export function markPage(content,section){content.dataset.settingsPage=section||'';content.classList.toggle('sc-unified',UNIFIED.includes(section));}
/* a full-width row that opens a dialog or another page: icon, name, one line of what is behind it, a chevron */
export function navRow({label,help='',icon='',onClick}){const row=document.createElement('button');row.type='button';row.className='sc-nav-row';
 row.innerHTML='<span class="sc-nav-icon" aria-hidden="true"></span><span class="sc-nav-text"><b></b><small></small></span><span class="sc-nav-go" aria-hidden="true">›</span>';
 row.querySelector('.sc-nav-icon').innerHTML=icon;row.querySelector('b').textContent=label;row.querySelector('small').textContent=help;if(!help)row.querySelector('small').remove();
 if(help)row.title=help;row.addEventListener('click',onClick);return row;}
/* a round icon button (恢复默认, 清除, 浏览): the name is its tooltip and accessible name */
export function iconButton({label,svg,onClick}){const b=document.createElement('button');b.type='button';b.className='sc-icon-btn';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=svg;if(onClick)b.addEventListener('click',onClick);return b;}
const ADVANCED=T('高级','Advanced','詳細');
/* a part is [kind, keys, columns]: rows = the usual one-per-line rows; tiles = switches in a grid; cells = label above
   control, side by side; extra = elements a page script made (by selector), moved into the group. A group is {title, parts};
   {fold, parts, dep} is a group folded under its title (the dep hides the whole fold); {heading} is a title alone. more = keys
   folded under 高级. seg = selects drawn as a segmented switch. dep = key → the switch (or [select, values or a test]) it belongs
   to; the row only shows while that is on. short = one line under a tile's label; its full help stays on hover. */
const SPEC={
 /* 2026-12-07 (owner: 「翻译这边…根本不知道该调什么 太他妈乱了」): the engine cards and the connection card come first (web/translation-engines.js),
    then the four everyday switches on one line, then 高级 as small folds by subject. 后台准备加密剧本 lives in 内嵌与 Hook now
    (web/settings-moved.js). 游戏档案 and the price run without 上下文翻译 (core/providers.cjs withMemory, services/game-memory-job.cjs),
    so they always show; 本地模型窗口 is the window of MeguLit's own server, so its fold shows only for that. */
 translation:{all:{groups:[
  {title:T('常用','Everyday','よく使う'),parts:[['tiles',['enabled','scriptTranslation','contextEnabled','learnerLanguage'],4]]},
  {heading:ADVANCED},
  {fold:T('参考前文：每句带多少前文','Context: how many previous lines go with each line','文脈：1 文ごとに送る前の文'),parts:[['cells',['contextLines','contextChars'],2],['extra',['.context-view','.context-presets']]]},
  {fold:T('游戏档案：统一人名和称呼','Game profile: consistent names and forms of address','ゲームプロファイル：名前と呼び方をそろえる'),parts:[['cells',['memoryTokens'],2],['extra',['.memory-view']],['tiles',['memoryComplete'],2]]},
  {fold:T('费用估算：每句花多少','Cost: what each line costs','費用：1 文あたりの見積もり'),parts:[['cells',['contextPrice'],2],['extra',['.context-estimate']]]},
  {fold:T('本地模型：服务的窗口大小','Local model: the server’s window','ローカルモデル：サーバーの窓'),parts:[['rows',['localContext']]],dep:['provider',managedLocal]},
  {fold:T('作品页社区评价用什么翻','How community reviews on game pages are translated','作品ページのコミュニティレビューの翻訳'),parts:[['rows',['reviewEngine']]]}],
  seg:['learnerLanguage','localContext','reviewEngine'],dep:{contextLines:'contextEnabled',contextChars:'contextEnabled'},
  short:{enabled:T('游戏里显示整句译文','Whole-line translation in the game','ゲーム内に文全体の訳を表示'),scriptTranslation:T('有汉化剧本时直接显示','Shown at once from a translation script','翻訳スクリプトがあれば即表示'),
   contextEnabled:T('参考前几句，人名语气更准','Uses previous lines for names and tone','前の文を参照して名前や口調を正確に'),
   memoryComplete:T('让翻译模型补全角色和术语，另花 token','The model fills in characters and terms; costs tokens','モデルが人物と用語を補完・追加トークン')}}},
 lookup:{all:{groups:[
  {title:T('查词','Lookup','辞書引き'),parts:[['rows',['lookup_mode']],['tiles',['show_related_entries'],3]]},
  {title:T('高亮与标记','Highlighting','色分け・下線'),parts:[['tiles',['word_highlight_enabled','underline_mined_words','underline_names'],3],
   ['cells',['word_level_colors.0','word_level_colors.1','word_level_colors.2','word_level_colors.3','word_level_colors.4'],5],['cells',['status_underline_width'],2]]},
  {title:T('未掌握单词','Unknown words','未習得の単語'),parts:[['tiles',['track_unknown_words','treat_new_as_unknown'],3],['cells',['unknown_words_count','unknown_words_min_lookups'],2]]}],
  seg:['lookup_mode'],dep:{treat_new_as_unknown:'track_unknown_words',unknown_words_count:'track_unknown_words',unknown_words_min_lookups:'track_unknown_words'}}},
 /* 2026-12-07 the pages of docs/settings-design.md (学习, 书架与游戏库, 账号与数据): grouped by what they change; long help stays
    one line (full text on hover); the privacy switches of 游戏库 keep that one line in view (help in the part's fourth slot) */
 reader:{all:{groups:[
  {title:T('保存','Saving','保存'),parts:[['tiles',['history_enabled','new_game_tip','xp_level_note'],2,'help']]},
  {title:T('对话记录的样子','How the dialogue log looks','会話ログの見た目'),parts:[['rows',['history_font_family']],['cells',['history_font_size','history_line_height'],2],['tiles',['sentence_window_inverted'],2,'help']]}],
  where:{new_game_tip:'game',xp_level_note:'game'}}},
 anki:{all:{groups:[
  {title:T('连接 Anki','Connecting to Anki','Anki との接続'),parts:[['rows',['ankiPath']],['tiles',['ankiAutoStart','ankiAutoClose','ankiHidden','ankiWebAutoSync'],4]]},
  {title:T('存进哪个单词本','Which word book','どの単語帳に入れるか'),parts:[['rows',['ankiDeck','ankiDeckSplit']]]},
  {pair:true,title:T('卡片带什么','What each card carries','カードの中身'),parts:[['tiles',['ankiAudio','ankiGameMedia','ankiVoiceIsolate'],3]]},
  {pair:true,title:T('背词时','While studying','暗記中'),parts:[['tiles',['ankiTenRecap','ankiAutoplay'],2]]}],
  more:['ankiModel','ankiUrl'],seg:['ankiDeckSplit']}},
 library:{all:{groups:[
  {title:T('去哪找游戏','Where games are found','ゲームの場所'),parts:[['rows',['steamPath','folders']]]},
  {title:T('库里显示什么','What the library shows','ライブラリの表示'),parts:[['tiles',['nsfw','spoilerTags','autoSeries','sceneShots','libraryOnly'],3],['rows',['infoSource']]]},
  {title:T('帮 MeguLit 改进适配','Helping MeguLit support more games','対応ゲームを増やす協力'),parts:[['tiles',['sharedAdaptation','runtimeHarvest','probeUpload','adapterContrib','coldTest','coldTestShots'],2,'help']]}],
  dep:{coldTestShots:'coldTest'}}},
 online:{all:{groups:[{title:T('联网服务','Online service','オンラインサービス'),parts:[['rows',['relayUrl']]]}]}},
 speech:{all:{groups:[{title:T('朗读','Reading aloud','読み上げ'),parts:[['cells',['aivisSpeed','aivisVolume'],2],['tiles',['aivisAutoSpeak','aivisGpu'],3]]}],more:['aivisUrl']}},
 /* 2026-12-07 (owner: 「间距与换行 八条长滑条…看不出哪条管预览里哪里」): the most used (display, sizes, line width) on the first page;
    spacing grouped as 日文 / 译文 / 两者之间; every slider says in one line what it changes (hints) and the preview marks it */
 text:{
  display:{hints:true,groups:[
   {title:T('显示','Display','表示'),parts:[['rows',['display','translationPlace']],['tiles',['translationInline','japaneseOneLine','autoScale'],3]]},
   {title:T('字号与换行宽度','Size and line width','文字サイズと折り返し幅'),parts:[['cells',['japaneseSize','translationSize','translationWidth'],3]]},
   {fold:T('文字透明度与模糊','Text opacity and blur','文字の不透明度とぼかし'),parts:[
    ['tiles',['translationBlur'],3],['cells',['translationBlurRadius','translationOpacity','japaneseOpacity','nameOpacity'],2],
    ['cells',['choiceJpOpacity','choiceRubyOpacity','choiceCnOpacity','menuJpOpacity','menuRubyOpacity','menuCnOpacity'],3]]},
   {title:T('字体','Fonts','フォント'),parts:[['cells',['japaneseFont','chineseFont'],2],['tiles',['japaneseBold','chineseBold'],3]]}],
   more:['englishEnabled','englishFont','englishBold','englishSize','englishSpacingPx'],moreTitle:T('英文单独样式','Separate English style','英語の個別スタイル'),
   seg:['display','translationPlace'],dep:{englishFont:'englishEnabled',englishBold:'englishEnabled',englishSize:'englishEnabled',englishSpacingPx:'englishEnabled'}},
  spacing:{hints:true,groups:[
   {id:'ja',pair:3,title:T('原文','Original','原文'),parts:[['cells',['lineHeight','japaneseSpacingPx'],1]]},
   {id:'zh',pair:3,title:T('译文','Translation','訳文'),parts:[['cells',['translationLineHeight','chineseSpacingPx'],1]]},
   {id:'both',pair:3,title:T('两者之间与边距','Between them and padding','間隔と余白'),parts:[['cells',['gap','paddingX','paddingY'],1]]}]},
  ruby:{hints:true,groups:[
   {parts:[['tiles',['furigana'],3],['cells',['rubyScale','rubyOffsetX','rubyOffsetY'],3],['cells',['rubyFont','rubyOpacity'],2]]},
   {title:T('注音描边','Furigana outline','ふりがなの縁取り'),parts:[['tiles',['rubyOutline'],3],['cells',['rubyOutlineWidth','rubyOutlineColor'],3]]}],
   dep:{rubyScale:'furigana',rubyOffsetX:'furigana',rubyOffsetY:'furigana',rubyFont:'furigana',rubyOutlineWidth:'rubyOutline',rubyOutlineColor:'rubyOutline'}},
  typewriter:{hints:true,groups:[{parts:[['tiles',['typewriter'],3],['cells',['typewriterSpeed','rubyFade'],3]]}],dep:{typewriterSpeed:'typewriter'}},
  effects:{groups:[
   {title:T('颜色与阴影','Colours and shadow','色・影'),parts:[['cells',['textColor','readTextColor','shadow'],3]]},
   {title:T('描边','Outlines','縁取り'),parts:[['tiles',['japaneseOutline','chineseOutline','englishOutline'],3],
    ['cells',['japaneseOutlineWidth','chineseOutlineWidth','englishOutlineWidth'],3],['cells',['japaneseOutlineColor','chineseOutlineColor','englishOutlineColor'],3]]}],
   seg:['shadow'],dep:{japaneseOutlineWidth:'japaneseOutline',japaneseOutlineColor:'japaneseOutline',chineseOutlineWidth:'chineseOutline',chineseOutlineColor:'chineseOutline',
    englishOutlineWidth:'englishOutline',englishOutlineColor:'englishOutline'}},
  gradient:{groups:[
   {id:'unread',pair:true,title:T('未读文字','Unread text','未読の文字'),parts:[['tiles',['textGradient'],1],['cells',['textGradientTop','textGradientBottom'],2],['cells',['textGradientStart'],1]]},
   {id:'read',pair:true,title:T('已读文字','Read text','既読の文字'),parts:[['tiles',['readTextGradient'],1],['cells',['readTextGradientTop','readTextGradientBottom'],2],['cells',['readTextGradientStart'],1]]}],
   dep:{textGradientStart:'textGradient',textGradientTop:'textGradient',textGradientBottom:'textGradient',readTextGradientStart:'readTextGradient',readTextGradientTop:'readTextGradient',readTextGradientBottom:'readTextGradient'}}},
 /* 2026-12-07 读取与显示 = the former 内嵌与 Hook and 沉浸模式 pages (web/settings-layout.js MERGED) */
 embedding:{all:{groups:[
  {title:T('读取台词','Reading the lines','台詞の取得'),parts:[['tiles',['hookAutoStart','hookFast','autoGameStyle'],3]]},
  {title:T('隐藏原文与点击等待图标','Hiding the original and the wait marker','原文とクリック待ちアイコンを隠す'),
   note:T('MeguLit 显示台词时，可以把游戏自己的原文和翻页小图标藏起来或挪开。','While MeguLit shows the line, the game\'s own text and its click-to-continue icon can be hidden or moved.','MeguLit が台詞を表示している間、ゲーム自身の原文とクリック待ちアイコンを隠したり移動したりできます。'),
   parts:[['tiles',['hookHide','hookHideNames','hideWaitMarker','relocateWaitMarker'],2]]},
  {title:T('点游戏里的选项','Clicking choices','選択肢のクリック'),parts:[['tiles',['choiceTextToGame'],1]]},
  {title:T('沉浸模式与对话框检测','Immersion and dialogue detection','没入モードと会話枠の検出'),
   note:T('沉浸模式：游戏对话框消失时（看 CG、过场）MeguLit 也一起隐藏；对话框检测决定怎么判断对话框还在。','Immersion: when the game hides its dialogue box (CGs, cut-scenes) MeguLit hides too; detection decides how MeguLit tells the box is still there.','没入モード：ゲームが会話枠を消すと（CG・演出）MeguLit も隠れます。検出方法で会話枠の有無の判断方法を選びます。'),
   parts:[['tiles',['immersion'],3],['rows',['dialogDetection']]]}],
  seg:['dialogDetection'],dep:{dialogDetection:'immersion'}}},
 /* 2026-12-07 阅读框位置: both areas side by side under the picture of the game screen (web/settings-ingame.js) */
 position:{all:{groups:[
  {id:'reader',pair:true,title:T('文字框','Text area','字幕領域'),note:T('MeguLit 的字幕出现在游戏画面的哪里。','Where MeguLit\'s subtitles appear on the game screen.','MeguLit の字幕がゲーム画面のどこに出るか。'),
   parts:[['cells',['x','y','width','height'],2]]},
  {id:'ocr',pair:true,title:T('OCR 区域','OCR area','OCR 領域'),note:T('游戏无法 Hook 时，MeguLit 从画面这一块识别文字。','When a game can\'t be hooked, MeguLit reads the text from this part of the screen.','Hook できないゲームでは、画面のこの範囲から文字を読み取ります。'),
   parts:[['cells',['scanX','scanY','scanWidth','scanHeight'],2]]}]}},
 /* 2026-12-07 游戏内面板: pick the panel (tabs), then its background style; only the sliders of that style show (web/settings-ingame.js) */
 /* the groups, their order and their one-line notes are the Alt+T 外观 page's too (web/panel-look.js) */
 panels:Object.fromEntries(['menu','log','card'].map(n=>[n,{groups:[
  {id:'surface',parts:[['rows',[`surfaces.${n}`]]]},
  ...(globalThis.MeguPanelLook?.GROUPS||[]).map(g=>({id:g.id,pair:true,title:g.title,note:g.note,parts:[['cells',g.keys.map(k=>`panels.${n}.${k}`),1]]}))],seg:[`surfaces.${n}`]}]))
};
/* page scripts put helpers right after a row (the context presets after 上下文句数); they move with it */
const COMPANIONS=['context-estimate-box'];
const helpOf=row=>row.querySelector('.setting-description>.settings-help')?.textContent.trim()||'';
function take(row){const out=[row];let next=row.nextElementSibling;while(next&&COMPANIONS.some(c=>next.classList.contains(c))){out.push(next);next=next.nextElementSibling;}return out;}
function segmented(select,locale){
 const wrap=select.closest('.select-control')||select,label=select.closest('.settings-row')?.querySelector('.settings-label')?.textContent.trim()||'';
 const seg=document.createElement('span');seg.className='segmented sc-seg mg-subnav-track is-minor';seg.setAttribute('role','radiogroup');seg.setAttribute('aria-label',label);
 const draw=()=>{seg.replaceChildren(...[...select.options].map(o=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');b.dataset.value=o.value;
  b.textContent=o.textContent.replace(/\s*[（(][^（()）]+[)）]\s*$/,'');b.setAttribute('aria-checked',String(o.value===select.value));b.disabled=select.disabled;
  b.onclick=event=>{event.preventDefault();if(select.value===o.value)return;select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));};return b;}));};
 draw();select.addEventListener('change',draw);wrap.after(seg);wrap.hidden=true;wrap.classList.add('sc-seg-source');
 return seg;
}
function dependsOn(form,rule){
 const [name,values]=Array.isArray(rule)?rule:[rule,null],control=form.elements.namedItem(name);if(!control)return null;
 return {control,on:()=>typeof values==='function'?values(control.value):values?values.includes(control.value):control.checked};
}
/* returns the page panels it laid out (none when the section has no layout) */
export function compactSettings({form,section,locale='zh'}){
 const spec=SPEC[section];if(!form||!spec)return [];
 const l=['zh','en','ja'].includes(locale)?locale:'zh',done=[];
 form.classList.add('settings-compact');
 for(const panel of form.querySelectorAll('[data-page-panel]')){
  const plan=spec[panel.dataset.pagePanel];if(!plan||panel.dataset.compact)continue;
  panel.dataset.compact='true';if(plan.hints)panel.classList.add('sc-hints');
  const rowOf=key=>{const field=form.elements.namedItem(key);const row=field?.closest?.('.settings-row');return row&&panel.contains(row)?row:null;};
  const used=(plan.groups||[]).flatMap(g=>(g.parts||[]).filter(p=>p[0]!=='extra').flatMap(p=>p[1])).concat(plan.more||[]).map(rowOf).filter(Boolean);
  if(!used.length)continue;
  /* groups go where the first of their rows was, so headers page scripts put above them (翻译 通用翻译选项) stay above */
  const first=[...panel.querySelectorAll('.settings-row')].find(row=>used.includes(row));
  const anchor=document.createElement('span');anchor.hidden=true;first.before(anchor);
  const blocks=[];
  /* extras are found before anything moves: a helper may sit beside a row that goes into an earlier group */
  const extras=new Map((plan.groups||[]).flatMap(g=>(g.parts||[]).filter(p=>p[0]==='extra').flatMap(p=>p[1])).map(selector=>[selector,panel.querySelector(selector)]));
  for(const group of plan.groups||[]){
   if(group.heading){const h=document.createElement('h3');h.className='panel-title sc-title sc-heading';h.textContent=group.heading[l];blocks.push(h);continue;}
   const box=document.createElement(group.fold?'details':'div');box.className=group.fold?'settings-more sc-more sc-topic':'sc-group';if(group.id)box.dataset.group=group.id;
   if(group.fold){box.innerHTML='<summary><span class="settings-label"></span><small class="settings-help"></small></summary>';box.querySelector('summary .settings-label').textContent=group.fold[l];}
   else if(group.title){const h=document.createElement('h3');h.className='panel-title sc-title';h.textContent=group.title[l];box.append(h);}
   if(group.note&&!group.fold){const p=document.createElement('p');p.className='sc-group-note';p.textContent=group.note[l];box.append(p);}
   const names=[];
   for(const [kind,keys,cols,show] of group.parts){
    if(kind==='extra'){const found=keys.map(selector=>extras.get(selector)).filter(Boolean);if(found.length){const part=document.createElement('div');part.className='sc-extra';part.append(...found);box.append(part);}continue;}
    const rows=keys.map(rowOf).filter(Boolean);if(!rows.length)continue;
    const part=document.createElement('div');part.className='sc-'+kind;if(cols)part.style.setProperty('--sc-cols',String(cols));
    for(const row of rows){row.classList.add(kind==='tiles'?'sc-tile':kind==='cells'?'sc-cell':'sc-row');const help=helpOf(row);if(help&&kind!=='rows')row.title=help;if(help&&kind==='rows')row.querySelector('.setting-description>.settings-help').title=help;
     if(help&&show==='help'&&kind==='tiles'){const sub=document.createElement('small');sub.className='sc-sub';sub.textContent=help;row.querySelector('.setting-description')?.append(sub);}
     const where=plan.where?.[keys.find(k=>rowOf(k)===row)];if(where&&WHERE[where]){const tag=document.createElement('span');tag.className='sc-where';tag.dataset.where=where;tag.textContent=WHERE[where][l];row.querySelector('.settings-label')?.after(tag);}
     const key=keys.find(k=>rowOf(k)===row),short=plan.short?.[key]?.[l];if(short){const sub=document.createElement('small');sub.className='sc-sub';sub.textContent=short;row.querySelector('.setting-description')?.append(sub);}
     names.push(row.querySelector('.settings-label')?.textContent.trim());part.append(...take(row));}
    box.append(part);
   }
   if(group.fold)box.querySelector('summary .settings-help').textContent=names.filter(Boolean).join(l==='en'?', ':'、');
   if(!box.querySelector('.settings-row'))continue;
   if(group.dep){const dep=dependsOn(form,group.dep);if(dep){const sync=()=>box.classList.toggle('sc-off',!dep.on());sync();dep.control.addEventListener('change',sync);}}
   /* groups marked pair sit side by side, two to a line */
   const last=blocks.at(-1);if(group.pair&&last?.classList.contains('sc-pair'))last.append(box);
   else if(group.pair){const pair=document.createElement('div');pair.className='sc-pair';pair.style.setProperty('--sc-pair-cols',String(group.pair===true?2:group.pair));pair.append(box);blocks.push(pair);}else blocks.push(box);
  }
  const moreRows=(plan.more||[]).map(rowOf).filter(Boolean);
  if(moreRows.length){
   const more=document.createElement('details');more.className='settings-more sc-more';
   const names=moreRows.map(r=>r.querySelector('.settings-label')?.textContent.trim()).filter(Boolean);
   more.innerHTML='<summary><span class="settings-label"></span><small class="settings-help"></small></summary>';
   more.querySelector('summary .settings-label').textContent=(plan.moreTitle||ADVANCED)[l];
   more.querySelector('summary .settings-help').textContent=names.slice(0,4).join(l==='en'?', ':'、')+(names.length>4?(l==='en'?'…':' …'):'');
   for(const row of moreRows){row.classList.add('sc-row');more.append(...take(row));}
   blocks.push(more);
  }
  anchor.replaceWith(...blocks);
  /* a helper whose parts were all taken into groups goes */
  for(const name of COMPANIONS)panel.querySelectorAll('.'+name).forEach(el=>{if(!el.children.length)el.remove();});
  for(const key of plan.seg||[]){const select=form.elements.namedItem(key);if(select?.tagName==='SELECT'&&panel.contains(select))segmented(select,l);}
  for(const [key,rule] of Object.entries(plan.dep||{})){
   const row=rowOf(key),dep=dependsOn(form,rule);if(!row||!dep)continue;
   const sync=()=>row.classList.toggle('sc-off',!dep.on());sync();dep.control.addEventListener('change',sync);
  }
  done.push(panel);
 }
 /* Anki: 插件管理, 牌组学习设置 and 检查 Anki 连接 (web/path-picker.js, settings.js) join 连接 Anki, under the program path */
 if(section==='anki'){const tools=form.querySelector('.anki-tools'),path=form.elements.namedItem('ankiPath')?.closest('.sc-row');if(tools&&path){tools.classList.add('sc-row','sc-actions-row');path.after(tools);}}
 /* 语音: character and emotion side by side; 读取已安装声音 joins 试听 on one line */
 if(section==='speech'){const choices=form.closest('.settings-content')?.querySelector('.speech-choices');const refresh=choices?.querySelector(':scope>[data-refresh]'),actions=choices?.querySelector('.speech-preview-actions');
  if(choices){choices.classList.add('sc-speech');choices.querySelectorAll(':scope>.settings-row').forEach(row=>row.classList.add('sc-cell'));if(refresh&&actions)actions.append(refresh);}}
 return done;
}
