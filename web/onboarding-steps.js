/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-27 新手引导 (user: 「用户第一次使用的话 进游戏之后先像其他游戏教程那样分几步去教用户胶囊/alt+t菜单是怎么使用 并且如何个性化文本的几步教程
   每一步都附带简洁高效的介绍文本… 也加入一个跳过教程按钮… 一共显示五次… 以后就配图就行了」).
   One owner for the tour: its steps (text, picture, what each step points at in the game and what the user does there) and the launch count.
   Read by the in-game tour (web/reader/modules/onboarding.js) and the illustrated tutorial page (web/onboarding-gallery.js).
   Hotkey names come from window.MeguLitHotkeys.label (web/hotkey-label.js), never written into the text. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.MeguLitOnboarding=api;})(typeof window==='object'?window:typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 /* localStorage key in the reader; megulit- keys are mirrored to data/ui-state.json, the user's reader settings */
 const KEY='megulit-onboarding',LIMIT=5;
 /* target: selectors tried in order, the first one on screen is lit (the hole in the dimmed screen).
    act: what the user has to do before the tour moves on:
     'open' open the Alt+T menu by clicking the lit capsule; 'hotkey' close and open the menu with the menu hotkey;
     'tab' click the lit page tab (actTab); 'sub' click the lit sub-tab (its pane actPane then shows);
     'click' click the lit button; 'change' move the lit slider or flip the lit switch;
     'lookup' click a word of the lit line (the lookup card opens); 'select' drag across the lit line.
     Without act, 下一步 moves on. open / hotkey / tab / sub without after move on by themselves; the others show 下一步 so the
     result can be looked at. A lit control that is missing or disabled asks for nothing.
    after: where the hole moves once the act is done (the step then waits for 下一步); pass: that place takes the pointer too.
    menu: open / close the Alt+T menu on entering; tab: the page to show; sub: [bar, key] the sub-tab to show;
    capsule: hold the capsule open meanwhile.
    leave: what the tour puts back when the step is left: 'drag' confirms the text box position, 'restore' flips the switch back
    to what it was, 'lookup' closes the lookup card. */
 const D='.megulit-cn-dialog[open] ',TAB=k=>D+'.megulit-menu-tabs [data-menu-key="'+k+'"]',SUB=(bar,k)=>D+'.mg-subtabs[data-ac-id="'+bar+'"] [data-ac-key="'+k+'"]';
 const STEPS=[
  {id:'capsule',image:'capsule',target:[['#mg-cap']],menu:'close',capsule:'open',act:'open'},
  {id:'hotkey',image:'hotkey',target:[['#mg-cap .mg-cap-brand','#mg-cap .mg-cap-dot','#mg-cap']],capsule:'open',act:'hotkey'},
  {id:'pages',image:'pages',target:[[D+'.megulit-menu-tabs']],menu:'open',tab:'translate'},
  {id:'calibrate',image:'calibrate',target:[[TAB('calibrate')]],menu:'open',act:'tab',actTab:'calibrate'},
  {id:'sync',image:'sync',target:[[D+'[data-game-style-sync]']],menu:'open',tab:'calibrate',sub:['cal','sync'],act:'click'},
  {id:'drag',image:'drag',target:[[D+'[data-gal-drag]']],menu:'open',tab:'calibrate',sub:['cal','sync'],act:'click',
   after:[['.megulit-subtitle-drag-guide','.sentence-window .sentence-text']],pass:true,leave:'drag'},
  {id:'text',image:'text',target:[[TAB('text')]],menu:'open',act:'tab',actTab:'text'},
  {id:'size',image:'size',target:[[D+'label:has([name="galJapaneseSize"])']],menu:'open',tab:'text',sub:['text','japanese'],act:'change'},
  {id:'shrink',image:'shrink',target:[[D+'label:has([name="galTranslationAutoShrink"])']],menu:'open',tab:'text',act:'change',leave:'restore'},
  {id:'styles',image:'styles',target:[[SUB('text','colours')]],menu:'open',tab:'text',act:'sub',actPane:D+'[data-text-colours]',
   after:[[D+'[data-text-colours] .megulit-cm',D+'.mg-subtabs[data-ac-id="text"]']]},
  {id:'choice',image:'choice',target:[[D+'[data-megulit-choice-fields]']],menu:'open',tab:'text',sub:['text','colours']},
  {id:'choiceRuby',image:'choice-ruby',target:[[SUB('text','ruby')]],menu:'open',tab:'text',act:'sub',actPane:D+'[data-text-ruby]',
   after:[[D+'[data-look-group="choice-ruby"]']]},
  {id:'choiceCn',image:'choice-cn',target:[[TAB('translate')]],menu:'open',act:'tab',actTab:'translate',after:[[D+'[data-look-group="choice-cn"]']]},
  {id:'lookup',image:'lookup',target:[['.sentence-window .sentence-text']],menu:'close',act:'lookup',after:[['.megulit-selection-card']],leave:'lookup'},
  {id:'select',image:'select',target:[['.sentence-window .sentence-text']],menu:'close',act:'select',after:[['.megulit-selection-card']],leave:'lookup'},
  {id:'help',image:'help',target:[[TAB('calibrate')]],menu:'open',tab:'calibrate'}];
 const TEXT={
  zh:{kicker:'新手引导',finish:'完成',skip:'跳过教程',prev:'上一步',next:'下一步',done:'开始玩',never:'不再显示',close:'关闭',replay:'进游戏后再带我走一遍',replayDone:'好的，下次进游戏会再带你走一遍',
   replayNow:'已在游戏里打开引导',count:'前 {limit} 次进游戏会自动出现，点「跳过教程」就不再出现',again:'教程',againTip:'重看新手引导',more:'详细说明',ok:'就是这样',
   act:{open:'点亮着的胶囊继续',hotkey:'按 {menu} 两次继续',tab:'点亮着的页签继续',sub:'点亮着的小页签继续',click:'点亮着的按钮继续',change:'动一下亮着的这一项继续',lookup:'点台词里的一个词继续',select:'按住拖过几个字继续'},
   steps:{
    capsule:['这是小胶囊','MeguLit 在游戏里的入口，指上去展开快捷键，按住能拖走。现在点一下中间的 MeguLit，打开菜单。'],
    hotkey:['用热键开关菜单','不找胶囊也行：按 {menu} 把菜单收起来，再按一次打开。想看原版画面时按 {cover}。'],
    pages:['菜单里的各页','左边一列是各页：翻译选译法，文字改样式，校准对位置，内嵌管原文替换；学习、语音、记录、外观各管一摊。'],
    calibrate:['字没对上？先来这页','MeguLit 的字压在游戏原文上、错位、大小不对，都在「校准」页解决。点亮着的「校准」。'],
    sync:['校准当前句','点这个按钮，MeguLit 会照着游戏现在这句话，重新量位置、字号和颜色，几秒就好。换了窗口大小、字又歪了，再点一次。'],
    drag:['拖动文本框','想把字挪到别处，先点「拖动文本框」。','现在按住台词上亮着的框，拖到想要的位置。挪好了点下一步，位置就记下了；想回原位，点旁边的「回到游戏原字位置」。'],
    text:['改字的样子','字号、字体、颜色、行距都在「文字」页。点亮着的「文字」。'],
    size:['改字号','拖一下「日文字号」，台词马上跟着变。译文的字号在旁边的「中文」小页签里，日文和译文分开调。'],
    shrink:['译文放不下时自动缩小','开着时，译文太长、快顶到游戏窗口边缘，就自动缩小到放得下；关掉就保持字号，放不下的部分会被裁掉。点一下开关试试，离开这一步会恢复原样。'],
    styles:['颜色、行距、字体','这排小页签各管一样：「日文」「中文」是各自的字号和字体，「间距」调行距，「字体」跟随游戏原字体。现在点亮着的「颜色」。','点色块换文字颜色，未读和已读分开设；打开「渐变」可以做上下两色。'],
    choice:['选项的字体和颜色','游戏出现选项时，MeguLit 也会给选项加注音和译文。「选项字体」和已选、未选的颜色在这里改。'],
    choiceRuby:['选项上的注音','游戏出现选项时，MeguLit 会给选项加注音。它的设置在「注音」小页签里，点亮着的「注音」。','这块就是「选项注音」：拖「字号」「上下位置」，上面的样例马上跟着变。'],
    choiceCn:['选项下的译文','选项下面那行译文，在「翻译」页里设。点亮着的「翻译」。','这块是「选项译文」：颜色、字号、上下位置都能调，样例马上跟着变。'],
    lookup:['点一下就查词','在亮着的台词上点一个词。','这是点读卡片：读音和释义在这里，上面一排可以收藏句子、加进 Anki。'],
    select:['拖选一句','在亮着的台词上按住，拖过几个字或一整句再松开。','拖选的这段会整段翻译，并拆成一个个词；点其中一个词看完整释义。'],
    help:['出问题看这里','字没对上，回「校准」点「校准当前句」。别的问题点主界面顶栏「反馈」。想再看这套引导，点菜单右上角或主界面顶栏的「教程」。']}},
  en:{kicker:'Quick tour',finish:'Done',skip:'Skip tutorial',prev:'Back',next:'Next',done:'Start playing',never:'Don’t show again',close:'Close',replay:'Walk me through it in the game again',replayDone:'Got it — the tour runs again next time you start a game',
   replayNow:'The tour is open in the game',count:'Shows up for your first {limit} games. Skip tutorial turns it off for good',again:'Tutorial',againTip:'Replay the quick tour',more:'More details',ok:'That’s it',
   act:{open:'Click the lit capsule to go on',hotkey:'Press {menu} twice to go on',tab:'Click the lit tab to go on',sub:'Click the lit sub-tab to go on',click:'Click the lit button to go on',change:'Move the lit control to go on',lookup:'Click a word in the line to go on',select:'Drag across a few characters to go on'},
   steps:{
    capsule:['This is the capsule','MeguLit’s handle in the game: point at it for the shortcuts, hold and drag to move it. Now click MeguLit in the middle to open the menu.'],
    hotkey:['Toggle the menu with a hotkey','No need to find the capsule: press {menu} to close the menu, then once more to open it. {cover} shows the original screen.'],
    pages:['What each page does','The pages run down the left: Translate picks the translator, Text styles the lines, Calibration lines them up, Embedding replaces the original text; Study, Voice, Log and Appearance do what they say.'],
    calibrate:['Text out of place? Start here','MeguLit’s text sitting on top of the game’s, shifted or the wrong size: the Calibration page fixes all of it. Click the lit Calibration tab.'],
    sync:['Calibrate current line','Click this button and MeguLit measures the line the game is showing again: position, size and colour, in a few seconds. Click it again whenever the window size changes or the text drifts.'],
    drag:['Drag text box','To put the text somewhere else, first click Drag text box.','Now drag the lit frame on the line to where you want it. Click Next when it is in place and the position is kept; Back to the game text position beside it undoes the move.'],
    text:['Change how the text looks','Size, font, colour and line spacing are on the Text page. Click the lit Text tab.'],
    size:['Change the size','Drag Japanese size and the line follows at once. The translation has its own size under the Translation text sub-tab next to it.'],
    shrink:['Shrink the translation when it does not fit','On: a translation long enough to reach the edge of the game window is shrunk until it fits. Off: it keeps its size and the part that does not fit is cut. Flip the switch to try it; it goes back when you leave this step.'],
    styles:['Colour, spacing, fonts','Each sub-tab handles one thing: Japanese text and Translation text have their own size and font, Line and gap spacing sets the line spacing, Game fonts follows the game’s font. Now click the lit Colours.','Click a swatch to change the text colour; unread and read lines are set apart. Gradient gives a top and a bottom colour.'],
    choice:['Font and colours of choices','When the game shows choices, MeguLit adds furigana and a translation to them too. The choice font and the selected and unselected colours are set here.'],
    choiceRuby:['Furigana on choices','When the game shows choices, MeguLit adds furigana to them. Its settings are in the Furigana sub-tab: click the lit Furigana.','This block is Option furigana: drag Size and Vertical position and the sample above follows at once.'],
    choiceCn:['Translation under choices','The translation under each choice is set on the Translate page. Click the lit Translate tab.','This block is Option translation: colour, size and vertical position, and the sample follows at once.'],
    lookup:['Click a word to look it up','Click a word in the lit line.','This is the lookup card: reading and meaning are here, and the row at the top saves the sentence or sends it to Anki.'],
    select:['Drag to select','Press on the lit line, drag across a few characters or the whole sentence, and let go.','The part you dragged is translated as a whole and split into words; click one of them for its full entry.'],
    help:['When something is off','Text out of place: back to Calibration and click Calibrate current line. For anything else, click Report in the main window’s top bar. To see this tour again, click Tutorial at the top right of the menu or in the main window’s top bar.']}},
  ja:{kicker:'はじめてガイド',finish:'完了',skip:'チュートリアルをスキップ',prev:'戻る',next:'次へ',done:'プレイを始める',never:'今後表示しない',close:'閉じる',replay:'次のゲームでもう一度案内する',replayDone:'次にゲームを起動したとき、もう一度案内します',
   replayNow:'ゲーム内でガイドを開きました',count:'最初の {limit} 回の起動で表示されます。スキップすると以後は出ません',again:'チュートリアル',againTip:'はじめてガイドをもう一度',more:'詳しい説明',ok:'その調子',
   act:{open:'光っているカプセルをクリック',hotkey:'{menu} を 2 回押して次へ',tab:'光っているタブをクリック',sub:'光っている小タブをクリック',click:'光っているボタンをクリック',change:'光っている項目を動かして次へ',lookup:'台詞の単語をクリック',select:'数文字ぶんドラッグして次へ'},
   steps:{
    capsule:['これがカプセル','ゲーム内の MeguLit の入口。ポインタでショートカット、ドラッグで移動できます。中央の MeguLit をクリックしてメニューを開いてみましょう。'],
    hotkey:['ホットキーでメニューを開閉','カプセルを探さなくても大丈夫。{menu} でメニューを閉じ、もう一度押して開きます。元の画面は {cover} で。'],
    pages:['メニューの各ページ','左の列が各ページです。翻訳は訳し方、文字は見た目、調整は位置合わせ、埋め込みは原文の置き換え。学習・音声・ログ・外観はその名のとおり。'],
    calibrate:['文字がずれたら、まずここ','MeguLit の文字がゲームの原文に重なる、ずれる、大きさが合わない。どれも「調整」ページで直します。光っている「調整」をクリック。'],
    sync:['現在の文を調整','このボタンを押すと、ゲームが今表示している文に合わせて位置・サイズ・色を測り直します。数秒で終わります。ウィンドウの大きさを変えてずれたときも、もう一度押してください。'],
    drag:['テキスト枠をドラッグ','文字を別の場所に置きたいときは、まず「テキスト枠をドラッグ」をクリック。','台詞の上で光っている枠を、好きな位置までドラッグしてください。決まったら「次へ」で位置が保存されます。元に戻すには隣の「ゲームの文字位置に戻す」を。'],
    text:['文字の見た目を変える','サイズ、フォント、色、行間は「文字」ページにあります。光っている「文字」をクリック。'],
    size:['文字サイズを変える','「日本語の文字サイズ」を動かすと、台詞がすぐ変わります。訳文のサイズは隣の「中国語」小タブにあり、日本語と訳文は別々に調整できます。'],
    shrink:['収まらない訳文を自動で縮小','オンのとき、長い訳文がゲームウィンドウの端に届きそうになると、収まる大きさまで自動で縮みます。オフではサイズを保ち、収まらない部分は切れます。スイッチを切り替えてみてください。このステップを離れると元に戻ります。'],
    styles:['色・行間・フォント','小タブごとに役割があります。「日本語」「中国語」はそれぞれのサイズとフォント、「行間と間隔」は行間、「ゲームフォント」はゲームのフォントに合わせます。光っている「色」をクリック。','色の四角をクリックすると文字色が変わります。未読と既読は別々に設定でき、「グラデーション」で上下 2 色にもできます。'],
    choice:['選択肢のフォントと色','ゲームに選択肢が出ると、MeguLit は選択肢にもふりがなと訳文を付けます。選択肢のフォントと、選択済み・未選択の色はここで変えます。'],
    choiceRuby:['選択肢のふりがな','ゲームに選択肢が出ると、MeguLit は選択肢にもふりがなを付けます。設定は「ふりがな」小タブにあります。光っている「ふりがな」をクリック。','ここが「選択肢のふりがな」です。「文字サイズ」「上下の位置」を動かすと、上の見本がすぐ変わります。'],
    choiceCn:['選択肢の訳文','選択肢の下に出る訳文は「翻訳」ページで設定します。光っている「翻訳」をクリック。','ここが「選択肢の訳文」です。色・文字サイズ・上下の位置を変えると、見本がすぐ変わります。'],
    lookup:['クリックで辞書','光っている台詞の単語をクリック。','これが辞書カードです。読みと意味が出て、上の列から文の保存や Anki 追加ができます。'],
    select:['ドラッグで選ぶ','光っている台詞の上で押したまま、数文字または一文ぶんドラッグして離します。','選んだ部分がまとめて翻訳され、単語ごとに分けて表示されます。単語をクリックすると詳しい項目が開きます。'],
    help:['困ったときは','文字がずれたら「調整」に戻って「現在の文を調整」。ほかに困ったことがあれば、メイン画面上部の「不具合報告」へ。このガイドをもう一度見るには、メニュー右上かメイン画面上部の「チュートリアル」を。']}}};
 const words=locale=>TEXT[locale]||TEXT.zh;
 /* pictures are taken in each interface language (tools/onboarding-shots.cjs): capsule.webp, capsule-en.webp, capsule-ja.webp */
 const image=(name,locale)=>name+(locale==='en'||locale==='ja'?'-'+locale:'')+'.webp';
 const hotkey=action=>{try{const fn=(typeof window==='object'&&window.MeguLitHotkeys&&window.MeguLitHotkeys.label)||(typeof require==='function'&&require('./hotkey-label.js').label);return String(fn(action)||'');}catch{return '';}};
 /* {menu} {cover} {bind} {log} become the user's current hotkeys; {n} {i} {limit} plain numbers */
 const fill=(text,vars={})=>String(text).replace(/\{(\w+)\}/g,(m,k)=>k in vars?String(vars[k]):['menu','cover','bind','log'].includes(k)?hotkey(k):m);
 /* a step's words: title, what to do, and (when it has one) what is on screen once that is done; the illustrated page shows both */
 const step=(locale,i,done)=>{const s=STEPS[i];if(!s)return null;const [title,body,then]=words(locale).steps[s.id];return {...s,index:i,title:fill(title),body:fill(done&&then?then:body),then:then?fill(then):''};};
 function clean(value){
  let o=value;if(typeof o==='string'){try{o=JSON.parse(o);}catch{o=null;}}if(!o||typeof o!=='object'||Array.isArray(o))o={};
  const shown=Number.isFinite(Number(o.shown))?Math.min(LIMIT,Math.max(0,Math.floor(Number(o.shown)))):0;
  return {shown,stopped:o.stopped===true,last:typeof o.last==='string'?o.last.slice(0,120):'',replay:o.replay===true,seen:o.seen===true};
 }
 /* A launch counts once however many status updates carry it (identity = game process id + start time, game-style-sync.cjs).
    The first LIMIT launches show the tour; skipping or finishing it stops it at once; a replay asked for from the menu or the main window
    shows it at the next launch without counting. */
 function launch(value,identity){
  const state=clean(value),id=String(identity||'');
  if(!id||id===state.last)return {state,show:false};
  const next={...state,last:id.slice(0,120)};
  if(state.replay)return {state:{...next,replay:false},show:true,counted:false};
  if(state.stopped||state.shown>=LIMIT)return {state:next,show:false};
  return {state:{...next,shown:state.shown+1},show:true,counted:true};
 }
 const stop=value=>({...clean(value),stopped:true,replay:false,seen:true});
 /* the red dot on the 教程 buttons goes once the tour has been on screen */
 const seen=value=>({...clean(value),seen:true});
 const replay=value=>({...clean(value),replay:true});
 return {KEY,LIMIT,STEPS,TEXT,words,image,fill,step,clean,launch,stop,replay,seen,hotkey};
});
