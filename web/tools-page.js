// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (店主: 工具界面也要好好优化…看看我们实际上都有啥工具 可以全部都做进去…再介绍一下工具每个都是干啥的…包括清理缓存).
   The Tools page: every maintenance tool MeguLit already has, grouped, each card saying what it does, when to use it,
   what it touches and whether it can be undone. Tools that live elsewhere (settings, feedback, About) get a card that
   jumps there instead of a second copy. The one new tool is the cache cleaner (services/tools-cache.cjs): sizes first,
   the user ticks, a second confirmation, then the freed space. Search and a short "common problems" row sit on top. */

import {engineWikiPageHTML,mountEngineWiki} from './engine-wiki.js';

const GROUPS=['repair','space','diagnose','env','data','reference'];
/* run: what the card's button does; link: the tool lives elsewhere and the card only jumps there */
export const TOOLS=[
 {id:'jp-restore',group:'repair',run:'japaneseRestore',tags:['files','undo']},
 {id:'rescan',group:'repair',run:'rescan',tags:['safe']},
 {id:'library',group:'repair',run:'settings:library',tags:['undo','link']},
 {id:'cache',group:'space',run:'cache',tags:['confirm'],wide:true},
 {id:'packs',group:'space',run:'settings:speech',tags:['link']},
 {id:'adaptation',group:'diagnose',run:'adaptation',tags:['readonly','link']},
 {id:'feedback',group:'diagnose',run:'feedback',tags:['readonly','link']},
 {id:'anki',group:'env',run:'anki',tags:['confirm']},
 {id:'update',group:'env',run:'about',tags:['readonly','link']},
 {id:'backup',group:'data',run:'settings:data',tags:['undo','link']},
 {id:'reset',group:'data',run:'settings:data',tags:['confirm','undo','link']},
 {id:'uninstall',group:'data',run:'about',tags:['confirm','link']},
 /* 2026-12-14 引擎百科 (web/engine-wiki.js): the list page opens in place of this page */
 {id:'engine-wiki',group:'reference',run:'engineWiki',tags:['readonly']}
];
export const CACHE_KINDS=['online','cg','voice','script','webview','downloads','temp','diagnostics'];

const T={
 zh:{
  title:'工具',lede:'MeguLit 自带的修复、清理和备份工具都在这里。每张卡写清楚它做什么、什么时候用、会动哪些东西、能不能撤销。',
  search:'搜索工具，比如「缓存」「Anki」「日文」',empty:'没有匹配的工具，换个词试试',faq:'遇到问题',
  groups:{repair:['修复游戏','游戏读不到、读错，或者库里少了游戏'],space:['清理与空间','看看 MeguLit 占了多少地方，把能重新生成的删掉'],diagnose:['诊断与反馈','弄清楚为什么没字，或者把问题交给我们'],env:['连接与更新','Anki 和 MeguLit 自己的版本'],data:['数据与备份','换电脑、重装之前先来这里'],reference:['资料','游戏引擎的来历和 MeguLit 对它的支持']},
  facts:{when:'什么时候用',touches:'会动什么',undo:'能撤销吗'},
  tags:{files:'改游戏文件',undo:'可以撤销',safe:'只增不删',readonly:'只看不改',confirm:'会先确认',link:'跳转'},
  faqs:[['游戏里没有字','adaptation'],['读到的是中文或英文','jp-restore'],['新装的游戏没出现','rescan'],['硬盘空间不够','cache'],['Anki 连不上','anki'],['要换电脑或重装','backup'],['想反馈问题','feedback']],
  tools:{
   'jp-restore':{name:'换成日文',what:'游戏里还留着日文数据时，把显示的文字换回日文。',when:'买的是 Steam 中文 / 英文版（比如 Summer Pockets），MeguLit 读到的是中文或英文。日文原版不用这个',touches:'只改你选中的那部游戏的文件，改之前先备份到游戏目录的 .megulit-japanese 文件夹',undo:'能。在同一个窗口点「还原」就回到原样',go:'选择游戏'},
   rescan:{name:'重新扫描游戏库',what:'重新找一遍电脑里装的游戏，把新装的加进游戏库。',when:'刚装好的游戏没出现在游戏库里',touches:'只往游戏库里添加新找到的游戏，已有的游戏、游玩记录都不动',undo:'不用撤销；多出来的游戏可以在游戏库右键隐藏',go:'开始扫描',busy:'正在扫描…',done:n=>n?'找到 '+n+' 部新游戏':'扫描完成，没有新游戏',fail:'扫描失败'},
   library:{name:'隐藏的游戏和扫描位置',what:'把误隐藏的游戏找回来，或者告诉 MeguLit 去哪些文件夹找游戏。',when:'游戏库里某部游戏不见了，或者游戏装在不常见的位置',touches:'只改游戏库的显示和扫描设置，不动游戏文件',undo:'能。隐藏的游戏随时可以取消隐藏',go:'去设置 › 游戏库'},
   cache:{name:'清理缓存',what:'删掉 MeguLit 能自己重新生成的东西，腾出硬盘空间。',when:'硬盘空间不够，或者封面、图片显示不对想重新下载',touches:'只删下面列出的缓存文件夹。存档、单词本、Anki、设置、阅读记录、截图、付费翻译过的小说都不会碰',undo:'删掉的不能找回，但用到时 MeguLit 会自己重新生成或下载，只是第一次会慢一点',go:'清理选中的'},
   packs:{name:'语音和词典组件',what:'查看语音合成、离线词典等组件装了没有、占多大，缺的一键补齐。',when:'朗读没声音、离线词典查不到，或者想知道组件占了多少空间',touches:'下载或删除 MeguLit 文件夹里的 runtime 组件',undo:'能，删掉的组件随时可以重新下载',go:'去设置 › 语音'},
   adaptation:{name:'适配情况和适配探针',what:'看每部游戏的适配状态；没适配好的，可以跑适配探针把引擎信息发给我们。',when:'游戏开着但阅读层没有字，或者读到的是乱码',touches:'查看不改任何东西；提交探针前会先问你，只上传引擎信息和样本台词',undo:'不涉及',go:'打开适配总览'},
   feedback:{name:'提取日志和反馈',what:'描述一下遇到的问题，MeguLit 把日志打包放到桌面，发到 QQ 群就行。',when:'遇到 bug、闪退，想让我们帮忙看看。单个游戏的诊断包在游戏详情页',touches:'只在桌面生成一个压缩包；日志里的用户名、路径和邮箱会先抹掉',undo:'不涉及；压缩包不要了直接删',go:'打开反馈'},
   anki:{name:'修复 Anki 连接',what:'MeguLit 连不上 Anki 时，重新连接；还不行就强制重启 Anki。',when:'复习页、加卡时提示 Anki 没连上',touches:'重新连接只是再试一次；强制修复会关掉占着 AnkiConnect 端口的程序，然后在后台重新打开 Anki',undo:'不改任何卡片和牌组，不需要撤销',go:'重新连接',repair:'强制修复',busy:'正在连接…',ok:'Anki 已连上',off:'还是连不上：确认 Anki 已安装并装好 AnkiConnect',repaired:'已重启 Anki，现在连上了',fail:'修复没成功，可以去学习 › 复习页看具体原因'},
   update:{name:'版本和更新',what:'看看现在的版本，检查有没有新版本。小更新会在后台热更新。',when:'群里说有新版本了，或者想确认更新有没有装上',touches:'检查不改东西；安装更新会替换 MeguLit 程序文件，不动你的数据',undo:'热更新出问题会自动回滚到上一个版本',go:'去关于页检查更新',phase:{idle:'已是最新或还没检查',available:'有新版本可以更新',downloading:'正在下载更新',ready:'更新已下载，重启后安装',installing:'正在安装更新',installed:'更新已装好',error:'上次更新没成功'},current:'当前版本'},
   backup:{name:'备份和恢复',what:'把游戏库、单词、阅读记录、设置和图片打包成一个备份文件，换电脑时导回来。',when:'换电脑、重装系统、或者大改设置之前',touches:'导出只是生成一个 .megulitbak 文件；导入会替换当前的数据和设置，替换前会先把旧数据另存',undo:'导入前的旧数据保存在 MeguLit 的 migration 文件夹里',go:'去设置 › 数据'},
   reset:{name:'重置全部设置',what:'把所有设置恢复成默认值，游戏库和学习数据不受影响。',when:'设置改乱了，界面或阅读层表现奇怪，想从头来',touches:'只改设置文件，重置前自动备份最近 5 次',undo:'能。重置后可以一键撤销',go:'去设置 › 数据'},
   uninstall:{name:'卸载 MeguLit',what:'把 MeguLit 和它对游戏做过的改动一起清理掉，可以选择保留数据。',when:'不再使用，或者想彻底重装',touches:'删除 MeguLit 文件夹、快捷方式，并把游戏文件夹里改过的地方恢复原样',undo:'不能撤销；选了保留数据的话，重装后数据还在',go:'去关于页'},
   'engine-wiki':{name:'引擎百科',what:'查常见 galgame 引擎是谁做的、开不开源、能不能免费用，代表作和解包工具，以及 MeguLit 对它支持到哪一步。',when:'想知道一部游戏的引擎是什么来头，或者想找它的解包工具',touches:'只看资料，不动任何文件',undo:'不用撤销',go:'打开引擎百科'}
  },
  cache:{
   scanning:'正在计算各类缓存的大小…',scanFail:'没算出来，稍后再试',clearFail:'清理没完成，稍后再试',total:'可清理',user:'你的数据',userNote:'存档、单词、设置等，不会清理',none:'没有可以清理的缓存',
   pick:'先勾选要清理的项目',selected:n=>'已选 '+n,clear:size=>'清理选中的 · '+size,clearing:'正在清理…',
   busy:{GAME_RUNNING:'游戏正在运行，关掉游戏后才能清',UPDATE_BUSY:'正在下载或安装更新、Anki，完成后才能清'},
   kinds:{
    online:['联网图片和资料','排行榜头像、论坛图片、榜单封面、每日一句、角色名读音','联网时会重新下载'],
    cg:['卡面墙 CG 缩略图','卡面墙用的 CG 小图和分级结果','下次打开卡面墙时重新生成，会慢一些'],
    voice:['游戏语音缓存','从游戏里取出来的配音片段','用到时重新从游戏里取'],
    script:['剧本解析缓存','剧本索引、解包出来的剧本、字体扫描结果','下次开游戏时重新解析，第一句会慢一点'],
    webview:['界面网页缓存','主界面和网页查词的网页缓存、显卡着色器缓存。登录状态和界面设置不会删','正在用的文件会跳过，下次清理时再删'],
    downloads:['下载残留','下载完的更新安装包、Anki 安装包','需要时重新下载'],
    temp:['临时文件','启动游戏和导出备份时留下的临时文件','不需要'],
    diagnostics:['旧诊断包','以前生成的诊断包','需要时重新生成']
   },
   confirmTitle:'清理这些缓存？',confirmLead:'下面这些会被删除。它们都能自动重新生成，所以不做备份；存档、单词本、Anki、设置、阅读记录不会被动到。',confirm:'确认清理',cancel:'取消',
   freed:size=>'清理完成，腾出了 '+size,locked:n=>n+' 个文件正在使用，已跳过',skipped:'没清'
  },
  ankiConfirm:['强制修复 Anki？','会关掉占着 AnkiConnect 端口（8765）的其他程序，然后在后台重新打开 Anki。你的卡片和牌组不会被改动。','强制修复','取消']
 },
 en:{
  title:'Tools',lede:'The repair, cleanup and backup tools that come with MeguLit. Each card says what it does, when to use it, what it touches and whether it can be undone.',
  search:'Search tools, e.g. “cache”, “Anki”, “Japanese”',empty:'No tool matches; try another word',faq:'Common problems',
  groups:{repair:['Fix a game','A game is not read, read wrongly, or missing from the library'],space:['Cleanup and space','See how much room MeguLit takes and remove what it can rebuild'],diagnose:['Diagnose and report','Find out why there is no text, or hand the problem to us'],env:['Connections and updates','Anki and MeguLit’s own version'],data:['Data and backup','Start here before moving to a new PC or reinstalling'],reference:['Reference','Where game engines come from and how MeguLit supports them']},
  facts:{when:'When to use',touches:'What it touches',undo:'Can it be undone'},
  tags:{files:'Changes game files',undo:'Undoable',safe:'Only adds',readonly:'Read only',confirm:'Asks first',link:'Opens elsewhere'},
  faqs:[['No text in the game','adaptation'],['Text comes out in Chinese or English','jp-restore'],['A new game is missing','rescan'],['Running out of disk space','cache'],['Anki will not connect','anki'],['Moving to a new PC','backup'],['Report a problem','feedback']],
  tools:{
   'jp-restore':{name:'Switch to Japanese',what:'When a game still has its Japanese data, switch the displayed text back to Japanese.',when:'You own a Steam Chinese or English release (such as Summer Pockets) and MeguLit reads Chinese or English. A Japanese release does not need this',touches:'Only the files of the game you pick, backed up first to the game’s .megulit-japanese folder',undo:'Yes. Choose Undo in the same window to put it back',go:'Choose a game'},
   rescan:{name:'Rescan the library',what:'Look through this PC for installed games again and add the new ones.',when:'A game you just installed is not in the library',touches:'Only adds newly found games; existing games and play history stay as they are',undo:'Nothing to undo; hide an unwanted game from the library’s right-click menu',go:'Scan now',busy:'Scanning…',done:n=>n?'Found '+n+' new game'+(n>1?'s':''):'Scan finished, no new games',fail:'Scan failed'},
   library:{name:'Hidden games and scan folders',what:'Bring back a game you hid by mistake, or tell MeguLit which folders to search.',when:'A game disappeared from the library, or games live in an unusual folder',touches:'Only the library’s display and scan settings; game files are not touched',undo:'Yes. Hidden games can be shown again any time',go:'Settings › Library'},
   cache:{name:'Clear caches',what:'Delete what MeguLit can rebuild on its own to free disk space.',when:'You are low on disk space, or covers and pictures look wrong and should be fetched again',touches:'Only the cache folders listed below. Saves, word lists, Anki, settings, reading history, screenshots and paid novel translations are never touched',undo:'Deleted files cannot be recovered, but MeguLit rebuilds or downloads them when needed; the first time is a little slower',go:'Clear selected'},
   packs:{name:'Voice and dictionary components',what:'See whether speech, offline dictionaries and other components are installed and how big they are; fetch the missing ones.',when:'Read-aloud is silent, the offline dictionary finds nothing, or you want to see how much space components take',touches:'Downloads or removes runtime components inside the MeguLit folder',undo:'Yes, a removed component can be downloaded again',go:'Settings › Speech'},
   adaptation:{name:'Adaptation status and probe',what:'See how well each game is supported; for one that is not, run the adapter probe and send us its engine details.',when:'The game is running but the reader shows no text, or shows garbled text',touches:'Viewing changes nothing; the probe asks before it uploads engine details and sample lines',undo:'Not applicable',go:'Open adaptation overview'},
   feedback:{name:'Export logs and report',what:'Describe the problem and MeguLit packs its logs onto your desktop, ready to post in the QQ group.',when:'You hit a bug or crash and want us to look. A single game’s diagnostic package is on its game page',touches:'Only writes one archive to the desktop; user names, paths and e-mail addresses are removed from the logs first',undo:'Not applicable; delete the archive when done',go:'Open feedback'},
   anki:{name:'Repair the Anki connection',what:'Reconnect when MeguLit cannot reach Anki; if that fails, force-restart Anki.',when:'Review or card adding says Anki is not connected',touches:'Reconnect just tries again; Force repair closes whatever holds the AnkiConnect port and reopens Anki in the background',undo:'Cards and decks are not changed, so nothing to undo',go:'Reconnect',repair:'Force repair',busy:'Connecting…',ok:'Anki is connected',off:'Still not connected: check that Anki and AnkiConnect are installed',repaired:'Anki was restarted and is connected',fail:'Repair did not work; Learning › Review shows the reason'},
   update:{name:'Version and updates',what:'See the current version and check for a newer one. Small updates install in the background.',when:'Someone says a new version is out, or you want to confirm an update went in',touches:'Checking changes nothing; installing replaces MeguLit’s program files, never your data',undo:'A hot update that goes wrong rolls back to the previous version by itself',go:'Check on the About page',phase:{idle:'Up to date or not checked yet',available:'A new version is available',downloading:'Downloading an update',ready:'Update downloaded; installs on restart',installing:'Installing an update',installed:'Update installed',error:'The last update failed'},current:'Current version'},
   backup:{name:'Back up and restore',what:'Pack the library, words, reading history, settings and pictures into one backup file and bring it back on another PC.',when:'Before moving to a new PC, reinstalling Windows, or a big settings change',touches:'Export only writes a .megulitbak file; import replaces the current data and settings after saving the old data aside',undo:'The data from before an import is kept in MeguLit’s migration folder',go:'Settings › Data'},
   reset:{name:'Reset all settings',what:'Put every setting back to its default; the library and learning data are not affected.',when:'Settings got tangled and the app or reader behaves oddly',touches:'Only the settings files; the last 5 resets are backed up automatically',undo:'Yes. A reset can be undone in one click',go:'Settings › Data'},
   uninstall:{name:'Uninstall MeguLit',what:'Remove MeguLit together with the changes it made to games, optionally keeping your data.',when:'You no longer use it, or want a clean reinstall',touches:'Deletes the MeguLit folder and shortcuts and restores what it changed in game folders',undo:'Cannot be undone; with “keep data” your data is still there after a reinstall',go:'Go to About'},
   'engine-wiki':{name:'Engine encyclopedia',what:'Who made the common visual novel engines, whether they are open source or free to use, well-known games and unpacking tools, and how far MeguLit supports each one.',when:'You want to know where a game’s engine comes from, or look for its unpacking tool',touches:'Read only; changes no files',undo:'Nothing to undo',go:'Open the encyclopedia'}
  },
  cache:{
   scanning:'Measuring each cache…',scanFail:'Could not measure; try again later',clearFail:'Clearing did not finish; try again later',total:'Can be cleared',user:'Your data',userNote:'Saves, words, settings and so on; never cleared',none:'Nothing to clear',
   pick:'Tick what to clear first',selected:n=>n+' selected',clear:size=>'Clear selected · '+size,clearing:'Clearing…',
   busy:{GAME_RUNNING:'A game is running; close it to clear this',UPDATE_BUSY:'An update or Anki is downloading or installing; clear this afterwards'},
   kinds:{
    online:['Online pictures and data','Leaderboard avatars, forum pictures, chart covers, the daily sentence, character name readings','Downloaded again when online'],
    cg:['Card wall CG thumbnails','Small CG pictures and ratings for the card wall','Rebuilt the next time the card wall opens, a little slower'],
    voice:['Game voice cache','Voice clips taken from games','Taken from the game again when needed'],
    script:['Script parsing cache','Script indexes, unpacked scripts and font scans','Parsed again when the game next starts; the first line is a little slower'],
    webview:['Interface web cache','Web cache and graphics shader cache of the main window and web lookup. Sign-in and interface settings are kept','Files in use are skipped and cleared next time'],
    downloads:['Download leftovers','Finished update packages and the Anki installer','Downloaded again when needed'],
    temp:['Temporary files','Left over from launching games and exporting backups','Not needed'],
    diagnostics:['Old diagnostic packages','Diagnostic packages made earlier','Made again when needed']
   },
   confirmTitle:'Clear these caches?',confirmLead:'The items below will be deleted. MeguLit rebuilds all of them by itself, so they are not backed up; saves, word lists, Anki, settings and reading history are not touched.',confirm:'Clear',cancel:'Cancel',
   freed:size=>'Done, freed '+size,locked:n=>n+' file'+(n>1?'s were':' was')+' in use and skipped',skipped:'Not cleared'
  },
  ankiConfirm:['Force-repair Anki?','This closes other programs that hold the AnkiConnect port (8765) and reopens Anki in the background. Your cards and decks are not changed.','Force repair','Cancel']
 },
 ja:{
  title:'ツール',lede:'MeguLit に付いている修復・お掃除・バックアップのツールです。各カードに、何をするか、いつ使うか、何を変えるか、元に戻せるかを書いています。',
  search:'ツールを検索（例：「キャッシュ」「Anki」「日本語」）',empty:'一致するツールがありません。別の言葉で試してください',faq:'困ったとき',
  groups:{repair:['ゲームを直す','ゲームが読めない・読み違える、ライブラリにない'],space:['お掃除と容量','MeguLit の使用容量を確認し、作り直せるものを消します'],diagnose:['診断と報告','文字が出ない理由を調べる、または問題を送る'],env:['接続と更新','Anki と MeguLit 本体のバージョン'],data:['データとバックアップ','PC の買い替えや再インストールの前に'],reference:['資料','ゲームエンジンの素性と MeguLit の対応状況']},
  facts:{when:'使うとき',touches:'変わるもの',undo:'元に戻せる？'},
  tags:{files:'ゲームのファイルを変更',undo:'元に戻せる',safe:'追加のみ',readonly:'見るだけ',confirm:'先に確認',link:'移動'},
  faqs:[['ゲームに文字が出ない','adaptation'],['中国語・英語が読み取られる','jp-restore'],['新しいゲームが出てこない','rescan'],['ディスクの空きが足りない','cache'],['Anki につながらない','anki'],['PC を買い替える','backup'],['問題を報告したい','feedback']],
  tools:{
   'jp-restore':{name:'日本語版へ',what:'ゲームに日本語データが残っていれば、表示テキストを日本語に戻します。',when:'Steam の中国語版・英語版（Summer Pockets など）で、MeguLit が中国語や英語を読み取るとき。日本語版には不要です',touches:'選んだゲームのファイルだけ。先にゲームフォルダの .megulit-japanese にバックアップします',undo:'できます。同じ画面の「元に戻す」で戻ります',go:'ゲームを選ぶ'},
   rescan:{name:'ライブラリを再スキャン',what:'PC にインストールされたゲームをもう一度探し、新しいものをライブラリに加えます。',when:'インストールしたばかりのゲームがライブラリにないとき',touches:'見つかったゲームを追加するだけで、既存のゲームやプレイ記録は変わりません',undo:'不要です。不要なゲームはライブラリの右クリックで非表示にできます',go:'スキャン開始',busy:'スキャン中…',done:n=>n?n+' 本の新しいゲームが見つかりました':'スキャン完了、新しいゲームはありません',fail:'スキャンに失敗しました'},
   library:{name:'非表示のゲームと検索フォルダ',what:'間違えて隠したゲームを戻したり、ゲームを探すフォルダを指定したりします。',when:'ゲームがライブラリから消えた、または珍しい場所にインストールしているとき',touches:'ライブラリの表示とスキャン設定だけで、ゲームのファイルは触りません',undo:'できます。非表示はいつでも解除できます',go:'設定 › ライブラリ'},
   cache:{name:'キャッシュを消す',what:'MeguLit が自分で作り直せるものを消して、ディスクを空けます。',when:'ディスクの空きが足りない、カバーや画像の表示がおかしく取り直したいとき',touches:'下に並んだキャッシュフォルダだけ。セーブ、単語帳、Anki、設定、読書記録、スクリーンショット、翻訳済みの小説には触れません',undo:'消したものは戻せませんが、必要になれば MeguLit が作り直すかダウンロードします（初回だけ少し遅くなります）',go:'選んだものを消す'},
   packs:{name:'音声・辞書コンポーネント',what:'音声合成やオフライン辞書などのコンポーネントの有無と容量を確認し、足りないものを入れます。',when:'読み上げが鳴らない、オフライン辞書で引けない、容量を知りたいとき',touches:'MeguLit フォルダ内の runtime コンポーネントをダウンロード・削除します',undo:'できます。消したコンポーネントは再ダウンロードできます',go:'設定 › 音声'},
   adaptation:{name:'対応状況とアダプタープローブ',what:'ゲームごとの対応状況を確認し、未対応ならプローブを走らせてエンジン情報を送れます。',when:'ゲームは動いているのにリーダーに文字が出ない、文字化けするとき',touches:'見るだけなら何も変わりません。送信の前に確認し、送るのはエンジン情報とサンプル台詞だけです',undo:'該当しません',go:'対応状況を開く'},
   feedback:{name:'ログの取り出しと報告',what:'困っていることを書くと、MeguLit がログをまとめてデスクトップに置きます。QQ グループに送ってください。',when:'不具合やクラッシュを見てほしいとき。ゲームごとの診断パッケージはゲーム詳細ページにあります',touches:'デスクトップに圧縮ファイルを一つ作るだけ。ログ内のユーザー名、パス、メールアドレスは先に消します',undo:'該当しません。不要になったら圧縮ファイルを消してください',go:'報告を開く'},
   anki:{name:'Anki 接続を直す',what:'Anki につながらないときに再接続し、だめなら Anki を強制的に再起動します。',when:'復習やカード追加で Anki 未接続と出るとき',touches:'再接続はもう一度試すだけ。強制修復は AnkiConnect のポートをふさいでいるプログラムを閉じ、Anki をバックグラウンドで開き直します',undo:'カードやデッキは変わらないので、戻す必要はありません',go:'再接続',repair:'強制修復',busy:'接続中…',ok:'Anki に接続しました',off:'まだつながりません。Anki と AnkiConnect が入っているか確認してください',repaired:'Anki を再起動し、接続しました',fail:'修復できませんでした。学習 › 復習 で理由を確認できます'},
   update:{name:'バージョンと更新',what:'今のバージョンを確認し、新しい版があるか調べます。小さな更新はバックグラウンドで入ります。',when:'新しい版が出たと聞いた、更新が入ったか確かめたいとき',touches:'確認だけなら何も変わりません。更新は MeguLit のプログラムを置き換え、データには触れません',undo:'ホットアップデートで問題が出たら自動で前の版に戻ります',go:'情報ページで確認',phase:{idle:'最新、またはまだ確認していません',available:'新しいバージョンがあります',downloading:'更新をダウンロード中',ready:'ダウンロード済み、再起動で入ります',installing:'更新をインストール中',installed:'更新が入りました',error:'前回の更新に失敗しました'},current:'現在のバージョン'},
   backup:{name:'バックアップと復元',what:'ライブラリ、単語、読書記録、設定、画像を一つのファイルにまとめ、別の PC で戻せます。',when:'PC の買い替え、Windows の再インストール、大きな設定変更の前',touches:'書き出しは .megulitbak ファイルを作るだけ。読み込みは今のデータと設定を置き換え、その前に古いデータを別に保存します',undo:'読み込み前のデータは MeguLit の migration フォルダに残ります',go:'設定 › データ'},
   reset:{name:'設定をすべてリセット',what:'すべての設定を初期値に戻します。ライブラリと学習データは変わりません。',when:'設定がこじれて、画面やリーダーの様子がおかしいとき',touches:'設定ファイルだけ。直近 5 回分を自動でバックアップします',undo:'できます。リセット後にワンクリックで取り消せます',go:'設定 › データ'},
   uninstall:{name:'MeguLit をアンインストール',what:'MeguLit と、ゲームに加えた変更をまとめて片付けます。データは残すこともできます。',when:'使わなくなった、またはきれいに入れ直したいとき',touches:'MeguLit フォルダとショートカットを消し、ゲームフォルダの変更を元に戻します',undo:'取り消せません。「データを残す」を選べば、入れ直してもデータは残ります',go:'情報ページへ'},
   'engine-wiki':{name:'エンジン事典',what:'よく使われるノベルゲームエンジンの作者、オープンソースか、無料で使えるか、代表作と展開ツール、そして MeguLit がどこまで対応しているか。',when:'ゲームのエンジンの素性を知りたいとき、展開ツールを探したいとき',touches:'見るだけで、ファイルは変更しません',undo:'取り消すものはありません',go:'エンジン事典を開く'}
  },
  cache:{
   scanning:'キャッシュごとの容量を計算中…',scanFail:'計算できませんでした。少し後でもう一度',clearFail:'消しきれませんでした。少し後でもう一度',total:'消せる容量',user:'あなたのデータ',userNote:'セーブ、単語、設定など。消しません',none:'消せるキャッシュはありません',
   pick:'消すものにチェックを入れてください',selected:n=>n+' 件選択',clear:size=>'選んだものを消す · '+size,clearing:'消しています…',
   busy:{GAME_RUNNING:'ゲームが起動中です。閉じてから消してください',UPDATE_BUSY:'更新または Anki をダウンロード・インストール中です。終わってから消してください'},
   kinds:{
    online:['オンラインの画像とデータ','ランキングのアイコン、フォーラム画像、チャートのカバー、今日の一文、キャラ名の読み','オンライン時に再ダウンロード'],
    cg:['カードウォールの CG サムネイル','カードウォール用の CG 縮小画像と判定結果','次にカードウォールを開くと作り直します（少し遅くなります）'],
    voice:['ゲーム音声キャッシュ','ゲームから取り出したボイス','必要なときにゲームから取り直します'],
    script:['シナリオ解析キャッシュ','シナリオの索引、展開したシナリオ、フォントの走査結果','次にゲームを起動すると解析し直します（最初の一文が少し遅くなります）'],
    webview:['画面のウェブキャッシュ','メイン画面とウェブ辞書のキャッシュ、グラフィックのシェーダーキャッシュ。ログインと画面設定は残ります','使用中のファイルは飛ばし、次回消します'],
    downloads:['ダウンロードの残り','ダウンロード済みの更新パッケージ、Anki のインストーラー','必要なときに再ダウンロード'],
    temp:['一時ファイル','ゲームの起動やバックアップの書き出しで残ったもの','不要です'],
    diagnostics:['古い診断パッケージ','以前作った診断パッケージ','必要なときに作り直します']
   },
   confirmTitle:'これらのキャッシュを消しますか？',confirmLead:'下のものを削除します。どれも MeguLit が自動で作り直せるのでバックアップはしません。セーブ、単語帳、Anki、設定、読書記録には触れません。',confirm:'消す',cancel:'キャンセル',
   freed:size=>'完了、'+size+' 空きました',locked:n=>n+' 個のファイルは使用中のため飛ばしました',skipped:'消していません'
  },
  ankiConfirm:['Anki を強制修復しますか？','AnkiConnect のポート（8765）をふさいでいる他のプログラムを閉じ、Anki をバックグラウンドで開き直します。カードやデッキは変わりません。','強制修復','キャンセル']
 }
};
export const toolsWords=locale=>T[locale]||T.zh;

export function formatBytes(bytes,locale='zh'){
 const n=Number(bytes)||0;if(n<1024)return n+' B';
 const units=['KB','MB','GB','TB'];let v=n/1024,i=0;while(v>=1024&&i<units.length-1){v/=1024;i++;}
 return (v>=100?Math.round(v):v>=10?v.toFixed(1):v.toFixed(2)).toString().replace(/\.0+$|(\.\d*?)0+$/,'$1')+' '+units[i];
}
/* every language's words, so an English word finds the card in a Chinese window */
/* extra search words that are in no card text */
const KEYWORDS={cache:'webview temp tmp disk space 磁盘 硬盘 空间 临时 容量 キャッシュ 容量 ディスク',anki:'ankiconnect 8765',update:'version hot update 热更新 版本 アップデート',feedback:'log logs bug crash 日志 闪退 ログ',adaptation:'probe hook 探针 引擎 engine プローブ',
 'jp-restore':'chinese english steam 中文 英文 汉化 日文 日本語',packs:'tts runtime 组件 朗读 读音 辞書',backup:'export import 导出 导入 迁移 搬家 バックアップ',reset:'default 默认 初期化',library:'hidden 隐藏 非表示',rescan:'scan 扫描 スキャン',uninstall:'remove 删除 削除','engine-wiki':'engine wiki krkr kirikiri 吉里吉里 解包 unpack 開源 开源 エンジン'};
const haystack=id=>(Object.values(T).map(w=>{const t=w.tools[id];return [t.name,t.what,t.when].join(' ');}).join(' ')+' '+(KEYWORDS[id]||'')+(id==='cache'?' '+Object.values(T).map(w=>Object.values(w.cache.kinds).map(k=>k[0]).join(' ')).join(' '):'')).toLowerCase();

function cardHTML(tool,w,esc){
 const t=w.tools[tool.id],tags=tool.tags.map(k=>`<span class="tk-tag" data-tag="${k}">${esc(w.tags[k])}</span>`).join('');
 const facts=['when','touches','undo'].map(k=>`<div><dt>${esc(w.facts[k])}</dt><dd>${esc(t[k])}</dd></div>`).join('');
 const actions=tool.id==='anki'?`<button type="button" class="tk-go" data-run="anki-reconnect">${esc(t.go)}</button><button type="button" class="tk-go tk-quiet" data-run="anki-repair">${esc(t.repair)}</button>`
  :tool.id==='cache'?'':`<button type="button" class="tk-go" data-run="${tool.run}">${esc(t.go)}${tool.tags.includes('link')?'<span aria-hidden="true" class="tk-arrow">→</span>':''}</button>`;
 const extra=tool.id==='cache'?`<div class="tk-cache" data-cache aria-live="polite"><p class="tk-cache-note">${esc(w.cache.scanning)}</p></div>`:tool.id==='update'?'<p class="tk-status" data-update-status></p>':tool.id==='anki'||tool.id==='rescan'?`<p class="tk-status" data-status="${tool.id}" aria-live="polite"></p>`:'';
 return `<article class="tk-card${tool.wide?' tk-wide':''}" data-tool-id="${tool.id}" data-search="${esc(haystack(tool.id))}" tabindex="-1">
  <header class="tk-card-head"><h3>${esc(t.name)}</h3><span class="tk-tags">${tags}</span></header>
  <p class="tk-what">${esc(t.what)}</p><dl class="tk-facts">${facts}</dl>${extra}${actions?`<div class="tk-actions">${actions}</div>`:''}</article>`;
}

export function toolsPageHTML(locale,esc){
 const w=toolsWords(locale);
 const faq=w.faqs.map(([label,id])=>`<button type="button" class="tk-faq" data-faq="${id}">${esc(label)}<span aria-hidden="true">→</span></button>`).join('');
 const groups=GROUPS.map(g=>`<section class="tk-group" data-group="${g}"><header class="tk-group-head"><h2>${esc(w.groups[g][0])}</h2><p>${esc(w.groups[g][1])}</p></header>
  <div class="tk-grid">${TOOLS.filter(t=>t.group===g).map(t=>cardHTML(t,w,esc)).join('')}</div></section>`).join('');
 return `<div class="grimoire-page tk-page"><header class="tk-head"><div class="tk-head-text"><h1>${esc(w.title)}</h1><p class="tk-lede">${esc(w.lede)}</p></div>
  <label class="tk-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input type="search" data-tools-search placeholder="${esc(w.search)}" aria-label="${esc(w.search)}" autocomplete="off" spellcheck="false"></label></header>
  <nav class="tk-faqs" aria-label="${esc(w.faq)}"><span class="tk-faqs-label">${esc(w.faq)}</span>${faq}</nav>
  ${groups}<p class="tk-empty" data-tools-empty hidden>${esc(w.empty)}</p></div>`;
}

/* a small glass confirmation; resolves true only on the confirm button */
export function confirmDialog({title,lead,items=[],ok,cancel,esc,danger=false}){
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='tk-dialog';
  d.innerHTML=`<h2>${esc(title)}</h2><p>${esc(lead)}</p>${items.length?`<ul>${items.map(([a,b])=>`<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`).join('')}</ul>`:''}
   <div class="tk-dialog-actions"><button type="button" class="tk-go tk-quiet" data-x="cancel">${esc(cancel)}</button><button type="button" class="tk-go${danger?' tk-danger':''}" data-x="ok">${esc(ok)}</button></div>`;
  let done=false;const finish=v=>{if(done)return;done=true;try{d.close();}catch{}d.remove();resolve(v);};
  d.querySelector('[data-x=ok]').onclick=()=>finish(true);d.querySelector('[data-x=cancel]').onclick=()=>finish(false);
  d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});d.addEventListener('close',()=>finish(false));
  document.body.append(d);d.showModal();d.querySelector('[data-x=cancel]').focus();
 });
}

/* hooks: {japaneseRestore, rescan, openSettings(section), openFeedback, openAdaptation, openAbout} from app.js */
export function mountTools(main,{api,locale,esc,toast,version='',hooks={}}){
 const w=toolsWords(locale),page=main.querySelector('.tk-page');if(!page)return;
 const alive=()=>page.isConnected;
 const search=page.querySelector('[data-tools-search]'),empty=page.querySelector('[data-tools-empty]');
 const filter=()=>{const q=search.value.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean);let shown=0;
  page.querySelectorAll('.tk-card').forEach(card=>{const hit=words.every(x=>card.dataset.search.includes(x));card.hidden=!hit;if(hit)shown++;});
  page.querySelectorAll('.tk-group').forEach(g=>g.hidden=!g.querySelector('.tk-card:not([hidden])'));
  page.querySelector('.tk-faqs').hidden=!!q;empty.hidden=shown>0;};
 search.addEventListener('input',filter);
 search.addEventListener('keydown',e=>{if(e.key==='Escape'&&search.value){e.stopPropagation();search.value='';filter();}});
 page.querySelectorAll('[data-faq]').forEach(b=>b.onclick=()=>{const card=page.querySelector(`[data-tool-id="${b.dataset.faq}"]`);if(!card)return;
  if(search.value){search.value='';filter();}
  card.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});
  card.classList.remove('tk-flash');void card.offsetWidth;card.classList.add('tk-flash');card.focus({preventScroll:true});});

 const status=(id,text,state='')=>{const p=page.querySelector(`[data-status="${id}"]`);if(p){p.textContent=text;p.dataset.state=state;}};
 const run={
  japaneseRestore:()=>hooks.japaneseRestore?.(),
  rescan:async button=>{const t=w.tools.rescan;button.disabled=true;status('rescan',t.busy,'busy');
   try{const r=await hooks.rescan();status('rescan',t.done(Number(r?.added)||0),'ok');}catch{status('rescan',t.fail,'error');}finally{button.disabled=false;}},
  adaptation:()=>hooks.openAdaptation?.(),
  engineWiki:()=>{main.innerHTML=engineWikiPageHTML(locale,esc);main.scrollTop=0;window.scrollTo?.(0,0);
   mountEngineWiki(main.querySelector('.ew-page'),{api,locale,esc,onBack:()=>{main.innerHTML=toolsPageHTML(locale,esc);mountTools(main,{api,locale,esc,toast,version,hooks});}});},
  feedback:()=>hooks.openFeedback?.(),
  about:()=>hooks.openAbout?.(),
  'anki-reconnect':async button=>{const t=w.tools.anki;const all=page.querySelectorAll('[data-tool-id=anki] .tk-go');all.forEach(b=>b.disabled=true);status('anki',t.busy,'busy');
   try{const r=await api('anki_reconnect');status('anki',r?.connected?t.ok:t.off,r?.connected?'ok':'error');}catch{status('anki',t.off,'error');}finally{all.forEach(b=>b.disabled=false);}},
  'anki-repair':async()=>{const t=w.tools.anki,[title,lead,ok,cancel]=w.ankiConfirm;
   if(!await confirmDialog({title,lead,ok,cancel,esc,danger:true}))return;
   const all=page.querySelectorAll('[data-tool-id=anki] .tk-go');all.forEach(b=>b.disabled=true);status('anki',t.busy,'busy');
   try{const r=await api('anki_repair');const on=r?.running||r?.connected;status('anki',on?t.repaired:t.fail,on?'ok':'error');}catch{status('anki',t.fail,'error');}finally{all.forEach(b=>b.disabled=false);}}
 };
 page.querySelectorAll('[data-run]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.run;
  if(k.startsWith('settings:'))return hooks.openSettings?.(k.slice(9));run[k]?.(b);}));

 const updateLine=page.querySelector('[data-update-status]');
 if(updateLine){const t=w.tools.update;updateLine.textContent=t.current+' v'+version;
  api('update_status').then(s=>{if(!alive())return;const phase=t.phase[s?.phase]||t.phase.idle;updateLine.textContent=t.current+' v'+version+' · '+phase;updateLine.dataset.state=s?.phase||'idle';}).catch(()=>{});}

 mountCache(page.querySelector('[data-cache]'),{api,locale,esc,w,alive});
}

function mountCache(box,{api,locale,esc,w,alive}){
 if(!box)return;const c=w.cache,size=b=>formatBytes(b,locale);let scan=null;
 const render=()=>{
  const kinds=CACHE_KINDS.map(id=>scan.kinds.find(k=>k.id===id)||{id,bytes:0,files:0,busy:''});
  const max=Math.max(1,...kinds.map(k=>k.bytes)),total=scan.total||0;
  const rows=kinds.map(k=>{const [name,desc,after]=c.kinds[k.id],off=!k.bytes||!!k.busy;
   return `<li class="tk-row${off?' is-off':''}" data-kind="${k.id}"><label><input type="checkbox" data-cache-kind="${k.id}"${off?' disabled':''}>
    <span class="tk-row-text"><b>${esc(name)}</b><small>${esc(desc)}</small><small class="tk-after">${esc(k.busy?c.busy[k.busy]:after)}</small></span>
    <span class="tk-row-size"><span class="tk-meter" aria-hidden="true"><i style="width:${Math.max(k.bytes?3:0,Math.round(k.bytes/max*100))}%"></i></span><b>${esc(size(k.bytes))}</b></span></label></li>`;}).join('');
  box.innerHTML=`<div class="tk-cache-sum"><div><span>${esc(c.total)}</span><b data-cache-total>${esc(size(total))}</b></div><div class="tk-user"><span>${esc(c.user)}</span><b>${esc(size(scan.userData||0))}</b><small>${esc(c.userNote)}</small></div></div>
   <ul class="tk-rows">${rows}</ul><div class="tk-actions tk-cache-actions"><p class="tk-status" data-cache-result aria-live="polite">${total?'':esc(c.none)}</p><button type="button" class="tk-go" data-cache-clear disabled>${esc(c.pick)}</button></div>`;
  const button=box.querySelector('[data-cache-clear]');
  const picked=()=>[...box.querySelectorAll('[data-cache-kind]:checked')].map(i=>i.dataset.cacheKind);
  const refresh=()=>{const ids=picked(),bytes=ids.reduce((n,id)=>n+(kinds.find(k=>k.id===id)?.bytes||0),0);button.disabled=!ids.length;button.textContent=ids.length?c.clear(size(bytes)):c.pick;};
  box.querySelectorAll('[data-cache-kind]').forEach(i=>i.addEventListener('change',()=>{i.closest('.tk-row').classList.toggle('is-on',i.checked);refresh();}));
  button.onclick=async()=>{const ids=picked();if(!ids.length)return;
   const items=ids.map(id=>[c.kinds[id][0],size(kinds.find(k=>k.id===id)?.bytes||0)]);
   if(!await confirmDialog({title:c.confirmTitle,lead:c.confirmLead,items,ok:c.confirm,cancel:c.cancel,esc,danger:true}))return;
   button.disabled=true;button.textContent=c.clearing;
   try{const r=await api('tools_cache_clear',{ids,confirmed:true});if(!alive())return;
    const locked=r.results.reduce((n,x)=>n+(x.locked||0),0),skipped=r.results.filter(x=>x.skipped).map(x=>c.kinds[x.id][0]+'：'+c.busy[x.skipped]);
    await load();const line=box.querySelector('[data-cache-result]');
    line.textContent=[c.freed(size(r.freed)),locked?c.locked(locked):'',...skipped.map(s=>c.skipped+' · '+s)].filter(Boolean).join('　');line.dataset.state='ok';
   }catch{button.disabled=false;refresh();const line=box.querySelector('[data-cache-result]');if(line){line.textContent=c.clearFail;line.dataset.state='error';}}};
 };
 const load=async()=>{try{scan=await api('tools_cache_scan');if(alive())render();}catch{if(alive())box.innerHTML=`<p class="tk-cache-note" data-state="error">${esc(c.scanFail)}</p>`;}};
 return load();
}
