// SPDX-License-Identifier: GPL-3.0-or-later
const words=(zh,en,ja)=>({zh,en,ja});
/* 2026-12-07 settings by what the player wants to change (owner: 「太乱不知道到底在哪设置什么东西 什么东西到底是管什么的根本不知道」).
   docs/settings-design.md has the old → new table. Each page has one name, one sentence on what it changes and where that shows;
   this file owns them, every other place (nav, page head, search path) reads them from here. */
export const WHERE={home:words('主界面','Main window','メイン画面'),game:words('游戏中','In game','ゲーム中'),shelf:words('小说','Novels','小説'),
 study:words('学习页','Study','学習'),history:words('历史页','History','履歴'),library:words('库','Library','ライブラリ'),anki:words('Anki','Anki','Anki'),
 all:words('全局','Everywhere','全体')};
export const PAGES={
 general:{name:words('界面与常规','Interface and general','画面と全般'),where:['home'],
  desc:words('MeguLit 主窗口的明暗、颜色、尺寸、字体和语言，以及关窗口时做什么','Theme, colours, size, font and language of the MeguLit window, and what closing it does','MeguLit のウィンドウの明暗・色・サイズ・フォント・言語と、閉じたときの動作')},
 background:{name:words('主页背景','Home background','ホーム背景'),where:['home'],
  desc:words('首页背后的图片，以及它的模糊、压暗和显示区域','The picture behind the home page, and its blur, dimming and crop','ホームの背景画像と、そのぼかし・暗さ・表示範囲')},
 fx:{name:words('特效','Effects','エフェクト'),where:['home'],
  desc:words('点击、翻页、切换页面时的动画特效，开关和强度','Animations on clicks, page turns and page changes: which run and how strong','クリック・ページ送り・画面切り替えのアニメーションの有無と強さ')},
 text:{name:words('文字与注音','Text and furigana','文字とふりがな'),where:['game'],
  desc:words('游戏里 MeguLit 字幕的样子：显示什么、多大、什么字体，行距、间距、颜色和假名注音','How MeguLit\'s subtitles look in the game: what they show, size, font, spacing, colours and furigana','ゲーム中の MeguLit の字幕の見た目：表示内容、大きさ、フォント、間隔、色、ふりがな')},
 position:{name:words('阅读框位置','Reader position','字幕の位置'),where:['game'],
  desc:words('MeguLit 的字幕显示在游戏画面哪里，以及无法 Hook 时从哪一块识别文字（OCR 区域）','Where MeguLit shows its subtitles on the game screen, and which area it reads when the game can\'t be hooked (OCR area)','MeguLit の字幕をゲーム画面のどこに出すかと、Hook できないときに文字を読む範囲（OCR 範囲）')},
 embedding:{name:words('读取与显示','Capture and display','取得と表示'),where:['game'],
  desc:words('MeguLit 怎么拿到游戏的台词，显示时游戏自己的原文、翻页图标和对话框怎么处理，以及沉浸模式','How MeguLit gets the game\'s lines, what happens to the game\'s own text, click icon and dialogue box while it shows them, and immersion mode','台詞の取得方法と、表示中のゲーム自身の原文・クリック待ちアイコン・会話枠の扱い、没入モード')},
 immersion:{name:words('沉浸模式','Immersion mode','没入モード'),where:['game'],
  desc:words('游戏进菜单、存档界面时自动收起字幕，回到台词再出现','Hide the subtitles on menus and save screens, and bring them back with the next line','メニューやセーブ画面では字幕をしまい、台詞に戻ると再表示します')},
 panels:{name:words('游戏内面板','In-game panels','ゲーム内パネル'),where:['game'],
  desc:words('游戏里 MeguLit 弹出的 Alt+T 菜单、对话记录和点读卡的背景与外框','The background and frame of the Alt+T menu, dialogue log and lookup card MeguLit opens in the game','ゲーム中に MeguLit が開く Alt+T メニュー・会話ログ・辞書カードの背景と枠')},
 hotkeys:{name:words('热键','Hotkeys','ホットキー'),where:['game'],
  desc:words('在游戏里呼出菜单、隐藏字幕、查词的快捷键和鼠标键','Keys and mouse buttons that open the menu, hide subtitles and look up words in games','ゲーム内でメニュー・字幕の非表示・辞書を呼び出すキーとマウスボタン')},
 translation:{name:words('翻译','Translation','翻訳'),where:['game','shelf'],
  desc:words('台词用哪个服务翻译、API 密钥，以及给翻译看多少上下文','Which service translates the lines, API keys, and how much context the translator sees','台詞を訳すサービス、API キー、翻訳に渡す文脈の量')},
 dictionary:{name:words('辞典与分词','Dictionaries and word splitting','辞書と分かち書き'),where:['game','shelf'],
  desc:words('点词后的释义从哪来、日文怎么拆成词和标读音，以及你导入的辞典','Where definitions come from when you click a word, how Japanese is split and read, and dictionaries you import','単語をクリックしたときの語義の出どころ、日本語の分割と読み、取り込んだ辞書')},
 lookup:{name:words('查词与单词高亮','Lookup and word highlights','辞書引きと単語の色分け'),where:['game','shelf'],
  desc:words('怎么打开点读卡，以及台词里按掌握程度给单词标颜色','How the lookup card opens, and colouring words in lines by how well you know them','辞書カードの開き方と、習熟度による台詞中の単語の色分け')},
 speech:{name:words('朗读语音','Read-aloud voice','読み上げ音声'),where:['game','shelf','study'],
  desc:words('点读和复习时念日语的声音、语速和音量','The Japanese voice, speed and volume used to read words and lines aloud','辞書や復習で日本語を読み上げる声・速さ・音量')},
 study:{name:words('背词','Flashcards','暗記'),where:['study'],
  desc:words('「学习 → 背词」背的是什么、从哪来、多久复习一次，以及你的学习目标','What Study → Flashcards goes over, where it comes from and how often, and your study goal','「学習 → 暗記」で何を、どこから、どのくらいの間隔で復習するかと、学習目標')},
 reader:{name:words('阅读历史','Reading history','読書履歴'),where:['history'],
  desc:words('要不要保存读过的台词，以及「历史」页对话记录的样子','Whether the lines you read are kept, and how the dialogue log in History looks','読んだ台詞を残すかどうかと、「履歴」の会話ログの見た目')},
 anki:{name:words('Anki 制卡','Anki cards','Anki カード'),where:['anki'],
  desc:words('把查过的词做成 Anki 卡片：怎么连上 Anki、存进哪个单词本、卡片带什么','Turn the words you look up into Anki cards: connecting to Anki, which word book, and what each card carries','調べた単語を Anki カードに：Anki との接続、入れる単語帳、カードの中身')},
 library:{name:words('游戏','Games','ゲーム'),where:['library'],
  desc:words('去哪找游戏、库里显示什么，以及帮 MeguLit 改进游戏适配','Where games are found, what the library shows, and helping MeguLit support more games','ゲームを探す場所、ライブラリの表示、対応ゲームを増やす協力')},
 'novel-sources':{name:words('来源与书库','Sources and libraries','取得元と書庫'),where:['shelf'],
  desc:words('库里的小说从哪找、下到哪里：内置来源、网站来源、你自己的书库和网盘','Where the library finds and saves novels: built-in and web sources, your own libraries and cloud drives','ライブラリの小説を探して保存する場所：内蔵・ウェブの取得元、自分の書庫とクラウド')},
 online:{name:words('账号与联网','Account and online','アカウントとオンライン'),where:['all'],
  desc:words('登录与云同步、联网服务地址，以及从服务器下载的游戏适配组件','Sign-in and sync, the online service address, and the game support packs it provides','ログインと同期、オンラインサービスの接続先、そこから入れるゲーム対応パック')},
 personal:{name:words('个人主页','Profile','プロフィール'),where:['all'],
  desc:words('你的资料卡、排行榜，以及别人能看到你的什么','Your profile card, the leaderboard, and what others can see','プロフィールカード、ランキング、他の人に見える内容')},
 data:{name:words('备份与重置','Backup and reset','バックアップとリセット'),where:['all'],
  desc:words('把库、单词、阅读记录和设置导出成备份、再导入，或全部恢复默认','Export your library, words, history and settings to a backup, restore it, or reset everything','ライブラリ・単語・履歴・設定のバックアップと復元、すべてを既定に戻す')}
};
export const navigation=[
 {label:words('外观','Appearance','外観'),ids:['general','background']},
 {label:words('游戏中','In game','ゲーム中'),ids:['text','embedding','position','panels','hotkeys']},
 {label:words('翻译与查词','Translation and lookup','翻訳と辞書'),ids:['translation','dictionary','lookup','speech']},
 {label:words('学习','Study','学習'),ids:['study','reader','anki']},
 {label:words('库','Library','ライブラリ'),ids:['library','novel-sources']},
 {label:words('账号与数据','Account and data','アカウントとデータ'),ids:['online','personal','data']}
];
/* pages folded into another one: the old id (a saved section, a deep link, a search hit) opens the new page at that block */
export const SECTION_ALIAS={'remote-connections':{to:'novel-sources',block:'remote-connections'},account:{to:'online',block:'account'},bangumi:{to:'online',block:'bangumi'}};
/* 沉浸模式 is a group of 读取与显示 (MERGED below, #1961): its old id opens that page */
export function resolveSection(id){const alias=SECTION_ALIAS[id];return alias?{section:alias.to,block:alias.block}:{section:sectionOf(id),block:''};}
export const pageName=(id,locale)=>PAGES[id]?.name[locale]||PAGES[id]?.name.zh||'';
export function pagePath(id,locale){const page=SECTION_ALIAS[id]?.to||sectionOf(id),category=navigation.find(c=>c.ids.includes(page));
 return [category?.label[locale]||category?.label.zh,pageName(page,locale)].filter(Boolean).join(' › ');}
/* the head every page starts with: its name, what it changes and where that shows */
export function pageHead(id,locale,esc){const page=PAGES[id];if(!page)return '';const l=['zh','en','ja'].includes(locale)?locale:'zh';
 const label={zh:'生效位置',en:'Applies to',ja:'反映先'}[l];
 return `<header class="sc-page-head" data-page-head="${esc(id)}"><h2 class="sc-page-title">${esc(page.name[l])}</h2><p class="sc-page-lede"><span>${esc(page.desc[l])}</span><span class="sc-where-list" aria-label="${esc(label)}">${page.where.map(w=>`<span class="sc-where" data-where="${esc(w)}">${esc(WHERE[w][l])}</span>`).join('')}</span></p></header>`;}
/* 2026-12-08 (owner: 「看不懂这边设置到底是干啥的」) settings nothing reads: 学习 → 复习 is Anki's own review or 本地复习, which goes
   through every saved word, so the round sizes, examples per word, 仅复习有译文 and 词汇排序 changed nothing. They are not shown
   or searched; their stored values stay as they were. */
export const RETIRED={study:['word_review_count','sentence_review_count','word_sentence_count','only_review_translated','default_dictionary_sort']};
export const retired=(scope,key)=>!!RETIRED[scope]?.includes(key);
// Crop values stay in storage and are edited by the visual crop dialog only.
export function visibleFields(scope,fields){return fields.filter(field=>field.scope===scope&&!retired(scope,field.key)&&!(scope==='background'&&(field.key.startsWith('crop.')||field.key.startsWith('glass')))&&!(scope==='online'&&PROFILE_KEYS.includes(field.key)));}
/* E394 these live on the 个人主页 page (web/profile-settings.js), not in the 联网服务 form */
export const PROFILE_KEYS=['leaderboardEnabled','leaderboardName','leaderboardShareGames'];
// Each schema field belongs to exactly one page; all controls remain in the form.
export function fieldPages(scope,fields){
 let pages;
 if(scope==='text')pages=[
  ['display',words('显示与排版','Display and layout','表示・レイアウト'),f=>!(/ruby|Outline|Gradient|^typewriter|^textColor$|^readTextColor$|^shadow$/.test(f.key)||f.key==='furigana'||['lineHeight','translationLineHeight','japaneseSpacingPx','chineseSpacingPx','gap','paddingX','paddingY'].includes(f.key))],
  /* 2026-12-07 the line width moved to 显示与排版 next to the sizes, so the most used three are on the first page */
  ['spacing',words('行距与边距','Spacing and padding','行間・余白'),f=>['lineHeight','translationLineHeight','japaneseSpacingPx','chineseSpacingPx','gap','paddingX','paddingY'].includes(f.key)],
  ['ruby',words('假名注音','Furigana','ふりがな'),f=>f.key==='furigana'||/^ruby/.test(f.key)],
  ['typewriter',words('逐字动画','Typewriter','文字送り'),f=>/^typewriter/.test(f.key)],
  ['effects',words('颜色与描边','Colors and outlines','色・縁取り'),f=>!f.key.includes('Gradient')],
  ['gradient',words('文字渐变','Text gradients','文字のグラデーション'),()=>true]
 ];
 else if(scope==='panels')pages=['menu','log','card'].map((name,i)=>[name,[words('Alt+T 菜单','Alt+T menu','Alt+T メニュー'),words('对话记录','Dialogue log','会話ログ'),words('点读窗口','Lookup card','辞書カード')][i],f=>f.key===`surfaces.${name}`||f.key.startsWith(`panels.${name}.`)]);
 else if(scope==='background')pages=[['image',words('图片效果','Image effects','画像効果'),f=>['blur','dim','saturate'].includes(f.key)],['glass',words('毛玻璃','Frosted glass','すりガラス'),f=>f.key.startsWith('glass')],['crop',words('位置与缩放','Position and zoom','位置・拡大率'),()=>true]];
 /* 查词与高亮 is one page with three titled groups (web/settings-compact.js), 2026-12-06 */
 else return [{id:'all',label:null,fields}];
 const remaining=new Set(fields);
 const result=pages.map(([id,label,matches])=>{const selected=fields.filter(f=>remaining.has(f)&&matches(f));selected.forEach(f=>remaining.delete(f));return{id,label,fields:selected};}).filter(page=>page.fields.length);
 if(remaining.size)result.push({id:'other',label:words('其他选项','Other options','その他'),fields:[...remaining]});
 return result;
}
/* 2026-12-07 (owner: 「有几个设置不如合在一起呢 太他妈空了」): 沉浸模式 is a group of 读取与显示 (the embedding page). Its values stay in
   their own scope and are saved there; an old link, a remembered section or a search hit for it opens 读取与显示. */
export const MERGED={embedding:['immersion']};
export const sectionOf=id=>Object.keys(MERGED).find(page=>MERGED[page].includes(id))||id;
