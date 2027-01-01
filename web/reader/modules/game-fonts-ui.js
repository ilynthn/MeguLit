// SPDX-License-Identifier: GPL-3.0-or-later
// 文字页: fonts found in the current game's folder become named choices, with a status light and a rescan button.
(function installGameFonts(){
 'use strict';
 if(!window.__megulitChinese||!window.MeguLitGameStyle){document.addEventListener('DOMContentLoaded',installGameFonts,{once:true});return;}
 const b=window.__megulitChinese,gs=window.MeguLitGameStyle;if(b.gameFontsInstalled)return;b.gameFontsInstalled=true;
 let info=null,busy=false;const loaded=new Set(),failed=new Set();/* the font whose data was asked for */let asked='',askedAt=0;
 const send=m=>{try{window.__megulitTranslateRequest(JSON.stringify(m));}catch{}};
 const prefs=()=>{try{return b.galPreferences?.()||JSON.parse(localStorage.getItem('megulit-gal-settings')||'{}')||{};}catch{return {};}};
 const style=document.createElement('style');style.textContent=`
 .megulit-gamefont{margin:4px 0 12px;padding:11px 13px;border-radius:12px;border:1px solid var(--theme-border,#3a3a40);background:color-mix(in srgb,var(--theme-text,#eee) 3%,transparent)}
 .megulit-gamefont-head{display:flex;align-items:center;gap:9px;font-size:13px;font-weight:600}
 .megulit-gamefont-head i{width:10px;height:10px;border-radius:50%;flex:none;background:#6b6b73}
 .megulit-gamefont[data-state=on] i{background:#43c47f;box-shadow:0 0 8px #43c47fb0}
 .megulit-gamefont[data-state=found] i{background:#e2b04a;box-shadow:0 0 6px #e2b04a80}
 .megulit-gamefont[data-state=on]{border-color:color-mix(in srgb,#43c47f 45%,transparent)}
 .megulit-gamefont small{display:block;margin-top:6px!important;line-height:1.6}
 .megulit-gamefont-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
 .megulit-gamefont-actions button{font-size:12px!important;padding:5px 11px!important;border-radius:8px!important;cursor:pointer}
 .megulit-gamefont-actions button[hidden]{display:none!important}`;
 document.head.append(style);

 const T={
 zh:{waiting:'游戏字体文件',waitHelp:'绑定游戏后，可把游戏目录中的独立字体文件加入上方字体列表；不读取游戏当前字号、颜色或排版',failed:'游戏字体文件暂不可用',empty:'未发现可导入的游戏字体文件',choose:'仍可在上方原文／译文字体列表中选择系统字体，选择后保存并应用',loaded:'已选择游戏字体文件',found:'可选择的游戏字体文件已加载',detail:'请在上方原文／译文字体列表中选择，或使用下方按钮；保存并应用后保留选择',apply:'选用找到的字体',rescan:'重新扫描字体文件',busy:'正在扫描游戏目录中的字体文件…',file:'游戏文件',systemGothic:'系统字体 · 日文黑体',systemMincho:'系统字体 · 日文明朝体',loadError:'找到了字体文件，但浏览器无法加载；可先在上方选择系统字体'},
 en:{waiting:'Game font files',waitHelp:'After binding a game, standalone fonts in its folder can be added to the font lists above; this does not detect current size, colour or layout',failed:'Game font files unavailable',empty:'No importable game font files found',choose:'Choose a system font in the original / translation lists above, then Save and apply',loaded:'Game font files selected',found:'Game font files are available to select',detail:'Select them in the original / translation lists above, or use the button below; Save and apply keeps the selection',apply:'Select detected fonts',rescan:'Scan font files again',busy:'Scanning the game folder for font files…',file:'game file',systemGothic:'system font · Japanese Gothic',systemMincho:'system font · Japanese Mincho',loadError:'Font files were found but could not be loaded; choose a system font above'},
 ja:{waiting:'ゲームのフォントファイル',waitHelp:'ゲームを固定すると、フォルダ内の独立したフォントを上の一覧に追加できます。現在の文字サイズ・色・配置は取得しません',failed:'ゲームのフォントを利用できません',empty:'取り込めるフォントファイルはありません',choose:'上の原文／訳文フォントからシステムフォントを選び、保存して適用してください',loaded:'ゲームのフォントを選択中',found:'ゲームのフォントを選択できます',detail:'上の原文／訳文フォント一覧か下のボタンから選択し、保存して適用してください',apply:'検出したフォントを選択',rescan:'フォントを再スキャン',busy:'ゲームフォルダのフォントをスキャン中…',file:'ゲーム内ファイル',systemGothic:'システムフォント・ゴシック体',systemMincho:'システムフォント・明朝体',loadError:'フォントは見つかりましたが読み込めませんでした。上からシステムフォントを選択できます'}};
 /* 2026-11-19 (user: "扫描游戏字体现在基本上无法使用 要把它做成有用才行"): say which font is used and where it came from,
    and when nothing is found, which sources were tried (game folder, archives, fonts the game registered, the name the
    engine reports) instead of only "nothing found". */
 const S={
 zh:{using:'正在用游戏字体：',usingSystem:'正在用游戏字体名对应的系统字体：',picked:'找到了游戏字体，当前用的是你手选的字体',pickedDetail:'点“恢复为游戏原字体”改回游戏字体：',from:'来源：',none:'没有找到游戏字体',tried:'已查：',folder:'游戏目录字体文件',archive:'封包',registered:'游戏自己注册的字体',engine:'引擎报告的字体名',count:' 个',noArchive:'没有可读的封包',noFont:'里没有字体',bitmapOnly:'里只有预渲染字形',noName:'无',prerendered:'',recognised:'认出游戏字体：',closest:'游戏用的是预渲染字形，已选用最接近的字体：',similar:'相似度 ',need:'（认定为同一款需要 ',bitmap:'游戏字形：',called:'，游戏里叫 ',mem:'游戏内存',rest:'；仍可在上方列表选系统字体'},
 en:{using:'Using the game font: ',usingSystem:'Using the system font named by the game: ',picked:'Game font found; your own pick is in use',pickedDetail:'Restore the game font to switch back to: ',from:'Source: ',none:'No game font found',tried:'Tried: ',folder:'font files in the game folder',archive:'archives',registered:'fonts the game registered',engine:'font name the engine reports',count:'',noArchive:'no readable archive',noFont:'hold no font',bitmapOnly:'hold only pre-rendered glyphs',noName:'none',prerendered:'',recognised:'Game font recognised: ',closest:'The game draws pre-rendered glyphs; the closest font is used: ',similar:'similarity ',need:' (the same face needs ',bitmap:'Game glyphs: ',called:', named in the game ',mem:'game memory',rest:'; a system font can still be chosen above'},
 ja:{using:'ゲームのフォントを使用中：',usingSystem:'ゲームが指定した名前のシステムフォントを使用中：',picked:'ゲームのフォントがあります。選んだフォントを使用中',pickedDetail:'「ゲームのフォントに戻す」で切り替え：',from:'取得元：',none:'ゲームのフォントは見つかりませんでした',tried:'確認済み：',folder:'ゲームフォルダのフォントファイル',archive:'アーカイブ',registered:'ゲームが登録したフォント',engine:'エンジンが示すフォント名',count:'',noArchive:'読めるアーカイブなし',noFont:'にフォントなし',bitmapOnly:'はプリレンダー字形のみ',noName:'なし',prerendered:'',recognised:'ゲームのフォントを特定：',closest:'ゲームはプリレンダー字形を使用。最も近いフォントを使用中：',similar:'類似度 ',need:'（同一と判定するには ',bitmap:'ゲームの字形：',called:'、ゲーム内の名前 ',mem:'ゲームのメモリ',rest:'。上の一覧からシステムフォントも選べます'}};
 const s=k=>(S[window.__megulitI18n?.get?.()]||S.zh)[k];
 const sourceOf=f=>{const v=String(f?.source||'');if(f?.loaded==='mem')return s('mem')+' '+v.replace(/^内存 /,'');return v.replace(/ \(pre-rendered\)(#\d+)?$/,s('prerendered'));};
 function tried(){const q=info?.sources||{},parts=[];
  parts.push(s('folder')+' '+(q.folder?.found??0)+s('count'));
  const a=q.archive;parts.push(s('archive')+(a?(a.engine?' ('+a.engine+') ':' ')+(a.found?a.found+s('count'):/^no (engine )?archives?$|^no engine archive$/.test(a.reason||'')?s('noArchive'):a.prerendered?s('bitmapOnly'):s('noFont')):' —'));
  parts.push(s('registered')+' '+(q.registered?.found??0)+s('count'));
  const named=q.engine?.face||q.probe?.face||'';parts.push(s('engine')+' '+(named||s('noName')));
  return s('tried')+parts.join('；')+s('rest');}
 function inUse(){const p=prefs(),select=document.querySelector('select[name=galJapaneseFont]');let key=select?.value||p.japaneseFont||'';if(key==='@game')key=p.japaneseFont||'';return {key,user:p.japaneseFontSource==='user'};}
 const t=k=>(T[window.__megulitI18n?.get?.()]||T.zh)[k];
 const fontsOf=lang=>(info?.fonts||[]).filter(f=>f.lang===lang&&loaded.has(f.id));
 const label=()=>info?.label||'游戏';
 function register(f){const fam='ToMeGF-'+f.id,stack='"'+fam+'",'+(f.lang==='zh'?'"Microsoft YaHei",SimHei,sans-serif':'"MS Gothic","ＭＳ ゴシック",sans-serif');(f.lang==='zh'?gs.chineseFonts:gs.japaneseFonts)['game:'+f.id]=stack;return fam;}
 b.gameFonts=async payload=>{
  info=payload&&typeof payload==='object'?payload:null;busy=false;
  for(const f of info?.fonts||[])register(f);
  next();b.restoreGalSettings?.({});paint();
 };
 /* one font at a time, the ones in use first; each comes once (core/game-fonts.cjs data). An answer that never came is asked for again with the next list */
 function next(){
  if(asked&&Date.now()-askedAt<15000)return;const p=prefs(),used=f=>[p.japaneseFont,p.chineseFont,p.rubyFont].includes('game:'+f.id),left=(info?.fonts||[]).filter(f=>!loaded.has(f.id)&&!failed.has(f.id)),f=left.find(used)||left[0];
  asked=f?.id||'';if(asked){askedAt=Date.now();send({type:'gameFontData',id:asked});}
 }
 b.gameFontData=async(id,data)=>{
  const f=info?.fonts?.find(f=>f.id===id);
  if(f&&!loaded.has(id)){try{if(!data)throw Error('no data');const face=new FontFace(register(f),`url(data:font/${f.format==='opentype'?'otf':'ttf'};base64,${data})`,{weight:'400',style:'normal'});await face.load();document.fonts.add(face);loaded.add(id);b.restoreGalSettings?.({});paint();}catch{failed.add(id);paint();}}
  if(asked===id)asked='';next();
 };
 function state(){
  const p={...prefs()},zh=fontsOf('zh'),ja=fontsOf('ja');for(const [name,key]of [['galJapaneseFont','japaneseFont'],['galChineseFont','chineseFont']]){const select=document.querySelector('select[name='+name+']');if(select)p[key]=select.value;}
  if(!info)return {state:'off',title:t('waiting'),detail:t('waitHelp')};
  if(info.status==='error')return {state:'off',title:t('failed'),detail:t('choose')};
  const use=inUse(),hit=ja.find(f=>use.key==='game:'+f.id);
  /* a pre-rendered game face is never claimed as the font in use: recognised (>= 0.90) or the closest real font */
  const pr=info.sources?.archive;if(pr?.prerendered&&pr.match&&!use.user&&(use.key==='engine:'+pr.match.family||(hit&&hit.family===pr.match.family))){const m=pr.match;
   return {state:'on',title:(m.recognized?s('recognised'):s('closest'))+m.family,detail:s('similar')+Number(m.score).toFixed(2)+(m.recognized?'':s('need')+'0.90）'.replace('）',window.__megulitI18n?.get?.()==='en'?')':'）'))+'；'+s('bitmap')+pr.prerendered.source+(pr.prerendered.family?s('called')+pr.prerendered.family:'')};}
  if(hit)return {state:'on',title:s('using')+hit.family,detail:s('from')+sourceOf(hit)};
  if(use.key.startsWith('engine:')&&!use.user)return {state:'on',title:s('usingSystem')+use.key.slice(7),detail:tried()};
  if(!zh.length&&!ja.length)return {state:'off',title:s('none'),detail:info.fonts?.length?t('loadError'):tried()};
  if(ja.length&&use.user)return {state:'found',title:s('picked'),detail:s('pickedDetail')+ja.map(f=>f.family).join('、')};
  const using=zh.some(f=>p.chineseFont==='game:'+f.id);
  return {state:using?'on':'found',title:t(using?'loaded':'found'),detail:t('detail'),apply:!using};
 }
 function ensureBox(){
  const select=document.querySelector('.megulit-cn-dialog select[name=galJapaneseFont]');if(!select)return null;
  // The game-font scan has its own fold (游戏字体) under the text groups, not inside 日文设置 (user, 2026-11-02).
  const panel=select.closest('[data-menu-category=text]'),host=panel?.querySelector('[data-text-game-font]')||panel||select.closest('.megulit-gal-fields'),anchor=null;let box=document.querySelector('.megulit-cn-dialog .megulit-gamefont');
  if(!box){box=document.createElement('div');box.className='megulit-gamefont';box.dataset.noI18n='';box.innerHTML='<div class="megulit-gamefont-head"><i></i><span data-gf-title></span></div><small data-gf-detail></small><div class="megulit-gamefont-actions"><button type="button" data-gf-apply>使用游戏字体</button><button type="button" data-gf-follow>恢复为游戏原字体</button><button type="button" data-gf-rescan>重新查找游戏字体</button></div>';
   box.querySelector('[data-gf-apply]').onclick=()=>send({type:'gameFontsApply'});
   box.querySelector('[data-gf-follow]').onclick=()=>{for(const s of document.querySelectorAll('select[name=galJapaneseFont]'))if(s.querySelector('option[value="@game"]'))s.value='@game';send({type:'gameFontFollow'});};
   box.querySelector('[data-gf-rescan]').onclick=()=>{busy=true;failed.clear();paint();send({type:'gameFontsRescan'});};
  }
  if(host&&(anchor?anchor.nextElementSibling!==box:host.lastElementChild!==box))anchor?anchor.after(box):host.append(box);
  return box;
 }
 function options(){
  const p=prefs();
  for(const [name,lang,key] of [['galJapaneseFont','ja','japaneseFont'],['galChineseFont','zh','chineseFont'],['galRubyFont','ja','rubyFont'],['galEnglishFont','en','englishFont']])for(const select of document.querySelectorAll(`select[name=${name}]`)){
   const pending=select.dataset.gfPopulated?select.value:p[key];select.dataset.gfPopulated='1';
   for(const o of [...select.querySelectorAll('option[data-game]')])o.remove();
   const ui=window.__megulitI18n?.get?.()||document.documentElement.lang.slice(0,2);
   const notes=({
    zh:{sans:'系统字体 · 黑体',serif:'系统字体 · 明朝／衬线',mono:'系统字体 · 等宽',round:'圆润字形',inherit:'跟随正文',patch:'《素晴日》汉化字体',original:'游戏字体',optional:'需本机安装',bundled:'MeguLit 自带 · 无需安装'},
    en:{sans:'System font · sans-serif',serif:'System font · serif',mono:'System font · monospace',round:'Rounded',inherit:'Follow body text',patch:'Subahibi Chinese patch font',original:'Game font',optional:'Requires installation',bundled:'Bundled with MeguLit · no install needed'},
    ja:{sans:'システム · ゴシック',serif:'システム · 明朝',mono:'システム · 等幅',round:'丸みのある字形',inherit:'本文に合わせる',patch:'素晴らしき日々の中国語パッチ',original:'作品フォント',optional:'要インストール',bundled:'MeguLit 同梱 · インストール不要'}
   })[ui]||{};
   const option=(id,family,note)=>{const o=new Option(family,id);o.dataset.fontName=family;o.dataset.fontNote=note;o.dataset.noI18n='';return o;};
   const built=gs.fontOptions[key].map(([id,family,kind,optional])=>option(id,family||notes.inherit,kind==='inherit'?'':optional==='bundled'?notes.bundled:optional?notes.optional:notes[kind]));
   const game=fontsOf(lang).map(f=>{register(f);const o=option('game:'+f.id,f.family,label()+' · '+notes.original);o.title=f.source||'';return o;});
   /* user 2026-11-13: 恢复为游戏原字体 — the game's own font (reported by the engine / font probe, or loaded from its memory) */
   const follow=key==='japaneseFont'?[window.__megulitReaderHost?.kind==='video'?option('@game',({zh:'默认字体',en:'Default font',ja:'標準のフォント'})[ui]||'默认字体',''):option('@game',({zh:'游戏原字体（自动）',en:'Game font (automatic)',ja:'ゲームのフォント（自動）'})[ui]||'游戏原字体（自动）',({zh:'恢复为游戏原字体',en:'Restore the game font',ja:'ゲームのフォントに戻す'})[ui]||'恢复为游戏原字体')]:[];
   select.replaceChildren(...follow,...game,...built);
   const want=key==='japaneseFont'&&!select.dataset.gfPopulatedOnce&&p.japaneseFontSource!=='user'?'@game':pending||p[key];if(key==='japaneseFont')select.dataset.gfPopulatedOnce='1';if(want&&select.value!==want&&select.querySelector(`option[value="${want}"]`))select.value=want;
  }
 }
 function paint(){
  options();const box=ensureBox();if(!box)return;const s=state();box.dataset.state=s.state;
  box.querySelector('[data-gf-title]').textContent=busy?t('busy'):s.title;box.querySelector('[data-gf-detail]').textContent=busy?'':s.detail;
  box.querySelector('[data-gf-apply]').textContent=t('apply');box.querySelector('[data-gf-rescan]').textContent=t('rescan');box.querySelector('[data-gf-follow]').textContent=({zh:'恢复为游戏原字体',en:'Restore the game font',ja:'ゲームのフォントに戻す'})[window.__megulitI18n?.get?.()||'zh']||'恢复为游戏原字体';
  box.querySelector('[data-gf-apply]').hidden=!s.apply;box.querySelector('[data-gf-rescan]').disabled=busy;
 }
 b.gameFontsRefresh=paint;addEventListener('megulit-language-change',paint);
 /* 游戏原字体（自动） picked in the list: the same as the 恢复为游戏原字体 button. Whatever source the page holds: a font that was only
    previewed leaves it on 'game' here while the service already counts it as picked by hand */
 document.addEventListener('change',e=>{if(e.target?.matches?.('select[name=galJapaneseFont]')&&e.target.value==='@game')send({type:'gameFontFollow'});
  if(e.target?.matches?.('select[name=galJapaneseFont],select[name=galChineseFont]'))setTimeout(paint,50);},true);
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(document.querySelector('.megulit-cn-dialog select[name=galJapaneseFont]')&&(!document.querySelector('.megulit-cn-dialog .megulit-gamefont')||document.querySelector('select[name=galJapaneseFont]:not([data-gf-done])'))){for(const s of document.querySelectorAll('select[name=galJapaneseFont]'))s.dataset.gfDone='1';paint();}});}).observe(document.documentElement,{childList:true,subtree:true});
 send({type:'gameFontsLoad'});
})();
