/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-27 新手引导 (user: 「用户第一次使用的话 进游戏之后先像其他游戏教程那样分几步去教用户胶囊/alt+t菜单是怎么使用 并且如何个性化文本的几步教程
   每一步都附带简洁高效的介绍文本… 也加入一个跳过教程按钮… 一共显示五次… 以后就配图就行了」).
   One owner for the tour: its steps (text, picture, what each step points at in the game and what the user does there) and the launch count.
   Read by the in-game tour (web/reader/modules/onboarding.js); the tutorial center (web/tutorial-center.js) uses fill and hotkey.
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
    after: where the hole moves once the act is done (the step then waits for 下一步); pass: the one of those places that takes the pointer too.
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
   after:[['.megulit-subtitle-drag-guide','.sentence-window .sentence-text']],pass:'.megulit-subtitle-drag-guide',leave:'drag'},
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
   replayNow:'已在游戏里打开引导',count:'前 {limit} 次进游戏会自动出现，点「跳过教程」就不再出现',again:'教程',againTip:'重看新手引导',more:'详细说明',ok:'就是这样',zoom:'点图放大',zoomOut:'点一下收起',
   chapters:{game:'游戏里',shelf:'书架',cloud:'书库与网盘'},visit:{shelf:'第一次用书架？顶栏「教程」里有加书、搜网文、点读的图文说明',cloud:'游戏在下载站、网盘或 NAS 上？「＋」里的「外部网站 / NAS / 网盘」能直接下载，顶栏「教程」里有图文说明'},
   pages:{
    shelfAdd:['往书架里加书','书架顶部右边的「导入本地文件」用来加书。把 EPUB、PDF、CBZ、ZIP、TXT 文件或整个文件夹拖进虚线框，直接拖到书架上也行；点「选择文件夹」会连子文件夹一起找出书和散图漫画。列表出来后点「导入」。'],
    shelfWatch:['监视文件夹','同一页点「监视文件夹」，选你平时放书的文件夹。以后往里面放新书，书架会自己加上，不用再导入。不想要了，点那一行后面的「停止监视」。'],
    shelfDiscover:['在「发现」里搜小说漫画','书架顶部右边红色的「搜索小说漫画」打开「发现」页，书架还空着时中间也有这个按钮。上面一排是来源：「图书目录」按书名、作者或 ISBN 找书；「成为小说家吧」搜日文网络小说原作；「哔哩轻小说」用中文书名搜；「我的书库」是你自己的服务器。先选来源，再在下面的框里搜。'],
    shelfWeb:['网文加入书架','选「成为小说家吧」搜日文书名，或选「哔哩轻小说」搜中文书名。结果右边点「加入书架」，这本书就留在书架上，读到哪记到哪；两边都有的作品会配成日中对照。小说家吧连不上时，点右上角「书源设置」填代理。'],
    shelfRead:['读书时点读','打开一本书，和游戏里一样：点一个词弹出读音和释义，按住拖过一句看整句翻译和拆解，卡片上面一排可以收藏句子、加进 Anki。漫画打开后把「漫画文字」切到「原图点读」，翻到哪页就直接点那页对白里的字；第一次会让你下载识别模型。'],
    cloudConnect:['连上自己的书库','「发现」里选「我的书库」，点「管理连接」。协议选 OPDS、Komga 或 LANraragi，地址填服务器网址，认证选「用户名和密码」或「API 密钥」后填账号。先点「测试连接」，通了再点「添加连接」。'],
    cloudBooks:['在书库里找书、读书','点连接名进入书库，或在上面的框里搜索。每本书右边有两个按钮：「在线阅读」不下载直接读，「加入书架」把书下载到本机书架，以后离线也能读。'],
    cloudNas:['连上下载站、网盘或 NAS','游戏库里点「＋」添加游戏，再点「外部网站 / NAS / 网盘」。常用的下载站在「常用下载站」里直接点（第一次会说明它们是第三方网站）；自己的服务器点「添加连接」，协议选 AList / OpenList、WebDAV、SMB 或 HTTP 目录列表，填地址和账号，「测试连接」通过后点「添加连接」。'],
    cloudDownload:['把游戏下载回来','点文件夹进入，或搜索当前目录及子目录。找到游戏的压缩包或文件夹，点右边的「下载」；下面的「下载到」可以改保存位置。下载、解压完会自动加入游戏库，中途可以暂停和继续。']},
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
   replayNow:'The tour is open in the game',count:'Shows up for your first {limit} games. Skip tutorial turns it off for good',again:'Tutorial',againTip:'Replay the quick tour',more:'More details',ok:'That’s it',zoom:'Click the picture to enlarge it',zoomOut:'Click to close',
   chapters:{game:'In the game',shelf:'Bookshelf',cloud:'Libraries & storage'},visit:{shelf:'New to the bookshelf? Tutorial in the top bar shows how to add books, search web novels and look words up',cloud:'Games on a download site, drive or NAS? Websites / NAS / Cloud drive under + downloads them; Tutorial in the top bar shows how'},
   pages:{
    shelfAdd:['Add books to the shelf','Import files at the top right of the shelf adds books. Drag EPUB, PDF, CBZ, ZIP or TXT files, or a whole folder, into the dashed box, or straight onto the shelf. Choose folder also searches its subfolders for books and loose-image comics. When the list is there, click Import.'],
    shelfWatch:['Watch a folder','On the same page click Watch folder and pick the folder you keep your books in. New books put there later appear on the shelf by themselves. Stop watching at the end of its row turns it off.'],
    shelfDiscover:['Find novels & manga in Discover','The red Find novels & manga at the top right of the shelf opens Discover; an empty shelf shows the same button in the middle. The row at the top is the sources: Book catalog finds books by title, author or ISBN; Syosetu searches Japanese web novels; Linovelib searches by Chinese title; My libraries is your own server. Pick a source, then search in the box below.'],
    shelfWeb:['Put a web novel on the shelf','Pick Syosetu and search a Japanese title, or Linovelib and search a Chinese one. Add to shelf beside a result keeps the book on your shelf and remembers where you stopped; a work found on both is paired into Japanese and Chinese side by side. If Syosetu cannot be reached, set a proxy under Book source settings at the top right.'],
    shelfRead:['Look words up while reading','Open a book and it works as in the game: click a word for its reading and meaning, drag across a sentence for its translation and breakdown, and use the row at the top of the card to save the sentence or send it to Anki. In a comic, switch Comic text to Look up on image and click the text in the balloons of the page you are on; the first time it asks to download the OCR models.'],
    cloudConnect:['Connect your own library','In Discover pick My libraries and click Manage connections. Choose OPDS, Komga or LANraragi as the protocol, enter the server address, pick Username and password or API key and fill in the account. Click Test connection first, then Add connection.'],
    cloudBooks:['Find and read books in your library','Click a connection to enter the library, or search in the box above. Each book has two buttons: Read online reads it without downloading, Add to shelf downloads it to the shelf on this computer so it can be read offline.'],
    cloudNas:['Connect a download site, drive or NAS','In the game library click + to add a game, then Websites / NAS / Cloud drive. Common download sites are buttons under Download sites (the first time, MeguLit explains that they are third-party sites). For your own server click Add connection, choose AList / OpenList, WebDAV, SMB or HTTP directory listing as the protocol, enter the address and account, and click Add connection once Test connection passes.'],
    cloudDownload:['Download a game','Click a folder to enter it, or search the current folder and its subfolders. Find the game’s archive or folder and click Download beside it; Download to below changes where it is saved. Once downloaded and unpacked it is added to the game library; a download can be paused and resumed.']},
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
   replayNow:'ゲーム内でガイドを開きました',count:'最初の {limit} 回の起動で表示されます。スキップすると以後は出ません',again:'チュートリアル',againTip:'はじめてガイドをもう一度',more:'詳しい説明',ok:'その調子',zoom:'画像をクリックで拡大',zoomOut:'クリックで閉じる',
   chapters:{game:'ゲーム内',shelf:'本棚',cloud:'書庫とストレージ'},visit:{shelf:'本棚は初めてですか？上部の「チュートリアル」に、本の追加・Web 小説の検索・辞書引きの図解があります',cloud:'ゲームがダウンロードサイト、ストレージや NAS にありますか？「＋」の「外部サイト / NAS / クラウド」から直接ダウンロードできます。上部の「チュートリアル」に図解があります'},
   pages:{
    shelfAdd:['本棚に本を追加','本棚の上、右側の「ファイルを読み込む」で本を追加します。EPUB・PDF・CBZ・ZIP・TXT のファイルやフォルダーごと、点線の枠にドラッグします。本棚に直接ドロップしてもかまいません。「フォルダーを選ぶ」はサブフォルダーまで探して、本と画像だけの漫画を見つけます。一覧が出たら「読み込む」をクリック。'],
    shelfWatch:['フォルダーを監視','同じページの「フォルダーを監視」で、いつも本を置くフォルダーを選びます。以後そこに入れた本は自動で本棚に並びます。やめるときは、その行の「監視を停止」を。'],
    shelfDiscover:['「発見」で小説・漫画を探す','本棚の上、右側の赤い「小説・漫画を探す」で「発見」ページが開きます。本棚が空のときは中央にも同じボタンがあります。上の一列が検索先で、「書籍カタログ」は書名・著者・ISBN、「小説家になろう」は日本語の Web 小説、「哔哩軽小説」は中国語の書名、「マイライブラリ」は自分のサーバーです。検索先を選んでから、下の欄で検索します。'],
    shelfWeb:['Web 小説を本棚に追加','「小説家になろう」で日本語の書名を、または「哔哩軽小説」で中国語の書名を検索します。結果の右の「本棚に追加」で本棚に残り、読んだ位置も記録されます。両方にある作品は日中対訳になります。なろうに接続できないときは、右上の「書籍ソース設定」でプロキシを設定してください。'],
    shelfRead:['読みながら辞書を引く','本を開けばゲーム内と同じです。単語をクリックすると読みと意味、一文をドラッグするとその訳と分解が出て、カード上部の列から文の保存や Anki 追加ができます。漫画では「漫画の文字」を「原画で辞書引き」に切り替え、開いているページの吹き出しの文字を直接クリックします。初回は認識モデルのダウンロードを求められます。'],
    cloudConnect:['自分の書庫に接続','「発見」で「マイライブラリ」を選び、「接続を管理」をクリック。プロトコルは OPDS・Komga・LANraragi から選び、サーバーのアドレスを入力、認証は「ユーザー名とパスワード」か「API キー」を選んで入力します。まず「接続テスト」、通ったら「接続を追加」。'],
    cloudBooks:['書庫で本を探して読む','接続名をクリックして書庫に入るか、上の欄で検索します。本ごとにボタンが 2 つあり、「オンラインで読む」はダウンロードせずに読み、「本棚に追加」はこの PC の本棚にダウンロードしてオフラインでも読めるようにします。'],
    cloudNas:['ダウンロードサイト、ストレージや NAS に接続','ゲームライブラリの「＋」でゲームを追加し、「外部サイト / NAS / クラウド」をクリック。よく使うダウンロードサイトは「よく使うダウンロードサイト」のボタンから開けます（初回は外部サイトである旨の確認があります）。自分のサーバーは「接続を追加」で、プロトコルを AList / OpenList・WebDAV・SMB・HTTP ディレクトリ一覧から選び、アドレスとアカウントを入力、「接続テスト」が通ったら「接続を追加」。'],
    cloudDownload:['ゲームをダウンロード','フォルダーをクリックして中に入るか、このフォルダー以下を検索します。ゲームの圧縮ファイルかフォルダーを見つけて右の「ダウンロード」をクリック。下の「保存先」で保存場所を変えられます。ダウンロードと展開が終わると自動でゲームライブラリに入り、途中で一時停止・再開もできます。']},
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
 /* 2026-12-05 the illustrated tutorial has chapters (owner: 「把怎么导入网站啥的 使用书架相关也加进教程里 做详细点」): the in-game steps above, then the
    bookshelf and the user's own libraries and storage, which live in the main window and are pictures and words only. */
 const PAGES={shelf:[['shelfAdd','shelf-add'],['shelfWatch','shelf-watch'],['shelfDiscover','shelf-discover'],['shelfWeb','shelf-web'],['shelfRead','shelf-read']],
  cloud:[['cloudConnect','cloud-connect'],['cloudBooks','cloud-books'],['cloudNas','cloud-nas'],['cloudDownload','cloud-download']]};
 const CHAPTERS=['game','shelf','cloud'];
 const words=locale=>TEXT[locale]||TEXT.zh;
 /* pictures are taken in each interface language (tools/onboarding-shots.cjs): capsule.webp, capsule-en.webp, capsule-ja.webp */
 const image=(name,locale)=>name+(locale==='en'||locale==='ja'?'-'+locale:'')+'.webp';
 const hotkey=action=>{try{const fn=(typeof window==='object'&&window.MeguLitHotkeys&&window.MeguLitHotkeys.label)||(typeof require==='function'&&require('./hotkey-label.js').label);return String(fn(action)||'');}catch{return '';}};
 /* {menu} {cover} {bind} {log} become the user's current hotkeys; {n} {i} {limit} plain numbers */
 const fill=(text,vars={})=>String(text).replace(/\{(\w+)\}/g,(m,k)=>k in vars?String(vars[k]):['menu','cover','bind','log'].includes(k)?hotkey(k):m);
 /* a step's words: title, what to do, and (when it has one) what is on screen once that is done; the illustrated page shows both */
 const step=(locale,i,done)=>{const s=STEPS[i];if(!s)return null;const [title,body,then]=words(locale).steps[s.id];return {...s,index:i,title:fill(title),body:fill(done&&then?then:body),then:then?fill(then):''};};
 /* the pages of a chapter as the illustrated tutorial shows them: an in-game step with what to do and what comes of it in one text */
 const chapter=(locale,id)=>id==='game'?STEPS.map((s,i)=>{const p=step(locale,i);return {id:s.id,image:s.image,title:p.title,body:p.then?p.body+' '+p.then:p.body};})
  :(PAGES[id]||[]).map(([key,image])=>{const [title,body]=words(locale).pages[key];return {id:key,image,title:fill(title),body:fill(body)};});
 function clean(value){
  let o=value;if(typeof o==='string'){try{o=JSON.parse(o);}catch{o=null;}}if(!o||typeof o!=='object'||Array.isArray(o))o={};
  const shown=Number.isFinite(Number(o.shown))?Math.min(LIMIT,Math.max(0,Math.floor(Number(o.shown)))):0;
  const progress=o.progress;
  const saved=progress&&STEPS.some(s=>s.id===progress.step)
   ?{progress:{step:progress.step,done:STEPS.filter(s=>Array.isArray(progress.done)&&progress.done.includes(s.id)).map(s=>s.id)}}:{};
  return {...saved,shown,stopped:o.stopped===true,last:typeof o.last==='string'?o.last.slice(0,120):'',replay:o.replay===true,seen:o.seen===true,
  /* 2026-12-12 a replay asked for from one topic of the tutorial starts at that topic's step (web/tutorial-catalog.js game) */
  ...(o.replay===true&&STEPS.some(s=>s.id===o.from)?{from:o.from}:{})};
 }
 /* A launch counts once however many status updates carry it (identity = game process id + start time, game-style-sync.cjs).
    The first LIMIT launches show the tour; skipping or finishing it stops it at once; a replay asked for from the menu or the main window
    shows it at the next launch without counting. */
 function launch(value,identity){
  const state=clean(value),id=String(identity||'');
  if(!id||id===state.last)return {state,show:false};
  const next={...state,last:id.slice(0,120)};
  if(state.replay){const {from,...rest}=next;return {state:{...rest,replay:false},show:true,counted:false,from:from||''};}
  if(!state.stopped&&state.progress)return {state:next,show:true};
  if(state.stopped||state.shown>=LIMIT)return {state:next,show:false};
  return {state:{...next,shown:state.shown+1},show:true,counted:true};
 }
 const stop=value=>clean({...clean(value),progress:null,stopped:true,replay:false,seen:true});
 /* the red dot on the 教程 buttons goes once the tour has been on screen */
 const seen=value=>({...clean(value),seen:true});
 const replay=(value,from='')=>clean({...clean(value),replay:true,from});
 return {KEY,LIMIT,STEPS,CHAPTERS,PAGES,TEXT,words,image,fill,step,chapter,clean,launch,stop,replay,seen,hotkey};
});
