import {statisticsMessages} from './statistics-i18n.js';
import {activityMessages} from './activity-i18n.js';
import {historyMessages} from './history-i18n.js';
import {receptionMessages} from './game-reception.js';
import {seriesMessages} from './series-i18n.js';
// SPDX-License-Identifier: GPL-3.0-or-later
export const messages={
 zh:{brandSub:'游玩 · 翻译 · 学习',home:'首页',library:'游戏库',novel:'书架',history:'历史',learning:'学习',settings:'设置',morning:'早上好，欢迎回来',afternoon:'下午好，欢迎回来',evening:'晚上好，欢迎回来',welcomeSub:'继续你的日语冒险',
  lastPlayed:'上次游玩',continue:'继续游玩',neverPlayed:'尚未游玩',today:'今天',yesterday:'昨天',myLibrary:'我的游戏库',viewAll:'查看全部',readingFootprint:'阅读足迹',todayReading:'今日阅读',collectedWords:'已收录单词',
  todayLookups:'今日查词',minutes:'分钟',hours:'小时',searchGames:'搜索游戏',search:'搜索',allGames:'全部作品',noGames:'你的下一段冒险，从这里开始',noGamesSub:'游戏库为空，添加作品后即可在这里继续游玩',noResults:'没有找到匹配的内容',
  sessions:'阅读会话',dialogue:'对话记录',words:'单词',sentences:'句子',trash:'回收站',growth:'成长',kana:'五十音',kanagames:'假名游戏',readwords:'读过的词',grammar:'语法',appearance:'外观',general:'通用',language:'界面语言',
  accent:'强调色',font:'界面字体',systemFont:'系统默认',username:'显示名称',usernameHint:'留空使用默认欢迎语',closeToTray:'关闭主窗口时收进托盘',closeHint:'从托盘选择退出，才会结束 MeguLit',save:'保存',saved:'已保存',
  restore:'恢复',delete:'删除',cancel:'取消',deleteTitle:'把这个单词移入回收站？',deleteHint:'回收站保留最近删除的 30 个单词，可以恢复',deleteConfirm:'移入回收站',emptyWords:'还没有收录单词',emptySentences:'还没有收藏句子',
  emptyTrash:'回收站是空的',emptyHistory:'阅读记录会出现在这里',emptyDialogue:'暂无可用的对话记录',duration:'阅读时间',characters:'字数',sentenceCount:'句数',game:'作品',date:'时间',statistics:'学习统计',
  totalSessions:'阅读会话',totalReading:'累计阅读',perGame:'各作品阅读',recentActivity:'最近活动',startFailed:'无法启动游戏',loading:'正在载入…',refresh:'刷新',exit:'退出 MeguLit',minimize:'最小化',
  maximize:'最大化 / 还原',close:'关闭到托盘',loadingFailed:'载入失败，请重试',retry:'重试',launchDone:'游戏已启动',focusDone:'已切回游戏',runningDone:'游戏已在运行，请从任务栏切回',missingExe:'游戏程序路径已失效，请先在游戏库修复路径',
  localePending:'这部作品需要原有的转区启动流程，完成迁移后才能从新版启动',serviceFailed:'本地服务暂时无法完成操作',unknownTime:'暂无记录',reading:'读音',definition:'释义',deleteDone:'已移入回收站',restoreDone:'单词已恢复',
  autoHide:'连接游戏后自动收起主页',autoHideHint:'连接失败时保留主页，方便处理',wordStatus:['新词','学习中','已掌握'],noTranslation:'原记录未保存译文',confirm:'确定',addGame:'添加游戏',repair:'修复路径',executable:'游戏程序路径',
  gameTitle:'游戏名称',add:'添加',editGame:'编辑作品',gameSaved:'作品已保存',invalidExe:'请选择存在的游戏程序（.exe）或启动脚本（.bat / .cmd / 快捷方式）',selectFile:'选择文件',background:'主页背景',useBackground:'使用已有背景图',backgroundDim:'背景变暗',
  wordOf:'个单词',readToday:'今天继续前进一点点',localOnly:'数据保存在本机',review:'复习',dictionary:'词典',lookup:'查词',lookupHint:'输入日语单词',emptyLookup:'输入单词，查询本地辞书',noDefinition:'没有找到释义',
  detail:'作品详情',lastPlayedLabel:'最后游玩',noOtherGames:'其他作品会显示在这里',all:'全部',copy:'复制',copied:'已复制',invalidTitle:'请输入游戏名称',reviewDone:'本轮复习完成',showAnswer:'显示答案',next:'下一个',
  reviewStart:'开始复习',reviewSub:'重温已收录的单词',back:'返回',selected:'已选择',restoreWindow:'打开主页'},
 ja:{brandSub:'プレイ · 翻訳 · 学習',home:'ホーム',library:'ライブラリ',novel:'本棚',history:'履歴',learning:'学習',settings:'設定',morning:'おはようございます',afternoon:'おかえりなさい',evening:'こんばんは、おかえりなさい',
  welcomeSub:'日本語の冒険を、続けよう',lastPlayed:'前回のプレイ',continue:'プレイを続ける',neverPlayed:'未プレイ',today:'今日',yesterday:'昨日',myLibrary:'マイライブラリ',viewAll:'すべて見る',readingFootprint:'読書のあしあと',
  todayReading:'今日の読書',collectedWords:'登録した単語',todayLookups:'今日の辞書検索',minutes:'分',hours:'時間',searchGames:'作品を検索',search:'検索',allGames:'すべての作品',noGames:'次の冒険を、ここから',
  noGamesSub:'作品を追加すると、ここからプレイを続けられます',noResults:'該当する項目がありません',sessions:'読書セッション',dialogue:'会話ログ',words:'単語',sentences:'例文',trash:'ごみ箱',growth:'成長',kana:'五十音',kanagames:'仮名ゲーム',
  readwords:'読んだ語彙',grammar:'文法',kanagames:'仮名ゲーム',readwords:'読んだ語彙',grammar:'文法',appearance:'外観',general:'一般',language:'表示言語',accent:'アクセントカラー',font:'表示フォント',systemFont:'システム既定',
  username:'表示名',usernameHint:'空欄では既定の挨拶を表示',closeToTray:'閉じるボタンでトレイに格納',closeHint:'トレイから終了を選ぶと MeguLit が終了します',save:'保存',saved:'保存しました',restore:'復元',delete:'削除',
  cancel:'キャンセル',deleteTitle:'この単語をごみ箱に移動しますか？',deleteHint:'直近30件の削除した単語を保存し、復元できます',deleteConfirm:'ごみ箱に移動',emptyWords:'単語はまだ登録されていません',emptySentences:'保存した例文はありません',
  emptyTrash:'ごみ箱は空です',emptyHistory:'読書の記録がここに表示されます',emptyDialogue:'表示できる会話ログがありません',duration:'読書時間',characters:'文字数',sentenceCount:'文数',game:'作品',date:'日時',statistics:'学習統計',
  totalSessions:'セッション',totalReading:'合計読書時間',perGame:'作品別の読書',recentActivity:'最近の活動',startFailed:'ゲームを起動できません',loading:'読み込み中…',refresh:'更新',exit:'MeguLit を終了',
  minimize:'最小化',maximize:'最大化 / 元に戻す',close:'トレイに格納',loadingFailed:'読み込みに失敗しました',retry:'再試行',launchDone:'ゲームを起動しました',focusDone:'ゲームに戻りました',runningDone:'ゲームは起動済みです。タスクバーから戻ってください',
  missingExe:'ゲームの実行ファイルが見つかりません。ライブラリでパスを修正してください',localePending:'この作品には従来のロケール起動が必要です。移行完了後に起動できます',serviceFailed:'ローカルサービスで処理できませんでした',unknownTime:'記録なし',reading:'読み方',
  definition:'意味',deleteDone:'ごみ箱に移動しました',restoreDone:'単語を復元しました',autoHide:'接続後にホームを自動的に閉じる',autoHideHint:'接続に失敗した場合はホームを表示したままにします',wordStatus:['新規','学習中','習得済み'],
  noTranslation:'元の記録に翻訳はありません',confirm:'確認',addGame:'作品を追加',repair:'パスを修正',executable:'ゲームの実行ファイル',gameTitle:'作品名',add:'追加',editGame:'作品を編集',gameSaved:'作品を保存しました',
  invalidExe:'存在する実行ファイル（.exe）または起動スクリプト（.bat / .cmd / ショートカット）を選択してください',selectFile:'ファイルを選択',background:'ホームの背景',useBackground:'保存済みの背景画像を使用',backgroundDim:'背景を暗くする',wordOf:'単語',readToday:'今日も、少しずつ前へ',
  localOnly:'データはこの端末に保存されます',review:'復習',dictionary:'辞書',lookup:'検索',lookupHint:'日本語の単語を入力',emptyLookup:'単語を入力してローカル辞書を検索',noDefinition:'意味が見つかりません',detail:'作品情報',
  lastPlayedLabel:'最終プレイ',noOtherGames:'ほかの作品がここに表示されます',all:'すべて',copy:'コピー',copied:'コピーしました',invalidTitle:'作品名を入力してください',reviewDone:'今回の復習が完了しました',showAnswer:'答えを見る',
  next:'次へ',reviewStart:'復習を始める',reviewSub:'登録した単語を振り返りましょう',back:'戻る',selected:'選択済み',restoreWindow:'ホームを開く'},
 en:{brandSub:'Play · Translate · Learn',home:'Home',library:'Library',novel:'Bookshelf',history:'History',learning:'Learn',settings:'Settings',morning:'Good morning, welcome back',
  afternoon:'Good afternoon, welcome back',evening:'Good evening, welcome back',welcomeSub:'Your next chapter in Japanese',lastPlayed:'Last played',continue:'Continue playing',
  neverPlayed:'Not played yet',today:'Today',yesterday:'Yesterday',myLibrary:'My library',viewAll:'View all',readingFootprint:'Reading footprint',todayReading:'Read today',
  collectedWords:'Words collected',todayLookups:'Lookups today',minutes:'min',hours:'hr',searchGames:'Search games',search:'Search',allGames:'All games',noGames:'Your next adventure starts here',
  noGamesSub:'Add a game to your library to start playing',noResults:'No matching results',sessions:'Reading sessions',dialogue:'Dialogue',words:'Words',sentences:'Sentences',
  trash:'Recycle bin',growth:'Growth',kana:'Kana',kanagames:'Kana games',readwords:'From reading',grammar:'Grammar',appearance:'Appearance',general:'General',language:'Interface language',
  accent:'Accent color',font:'Interface font',systemFont:'System default',username:'Display name',usernameHint:'Leave empty for the default greeting',closeToTray:'Close the main window to the system tray',
  closeHint:'Choose Exit from the tray to stop MeguLit',save:'Save',saved:'Saved',restore:'Restore',delete:'Delete',cancel:'Cancel',deleteTitle:'Move this word to the recycle bin?',
  deleteHint:'The 30 most recently deleted words can be restored',deleteConfirm:'Move to recycle bin',emptyWords:'No words collected yet',emptySentences:'No saved sentences yet',
  emptyTrash:'The recycle bin is empty',emptyHistory:'Your reading sessions will appear here',emptyDialogue:'No dialogue records available',duration:'Reading time',
  characters:'Characters',sentenceCount:'Sentences',game:'Game',date:'Date',statistics:'Learning statistics',totalSessions:'Reading sessions',totalReading:'Total reading',
  perGame:'Reading by game',recentActivity:'Recent activity',startFailed:'Could not launch the game',loading:'Loading…',refresh:'Refresh',exit:'Exit MeguLit',minimize:'Minimize',
  maximize:'Maximize / restore',close:'Close to tray',loadingFailed:'Could not load this page',retry:'Retry',launchDone:'Game launched',focusDone:'Returned to the game',
  runningDone:'The game is already running; return using the taskbar',missingExe:'The game executable is missing. Repair its path in the library first',localePending:'This game needs its saved locale launch flow. It will be available once that adapter is migrated',
  serviceFailed:'The local service could not complete this action',unknownTime:'No record',reading:'Reading',definition:'Definition',deleteDone:'Moved to recycle bin',
  restoreDone:'Word restored',autoHide:'Hide home after connecting to a game',autoHideHint:'Keep home open if the connection fails',wordStatus:['New','Learning',
  'Known'],noTranslation:'The original record has no translation',confirm:'Confirm',addGame:'Add game',repair:'Repair path',executable:'Game executable',gameTitle:'Game title',
  add:'Add',editGame:'Edit game',gameSaved:'Game saved',invalidExe:'Choose an existing game program (.exe) or launch script (.bat / .cmd / shortcut)',selectFile:'Choose file',background:'Home background',
  useBackground:'Use the saved background image',backgroundDim:'Background dimming',wordOf:'words',readToday:'A little further, every day',localOnly:'Your data stays on this computer',
  review:'Review',dictionary:'Dictionary',lookup:'Look up',lookupHint:'Enter a Japanese word',emptyLookup:'Enter a word to search the local dictionary',noDefinition:'No definition found',
  detail:'Game details',lastPlayedLabel:'Last played',noOtherGames:'Other games will appear here',all:'All',copy:'Copy',copied:'Copied',invalidTitle:'Enter a game title',
  reviewDone:'Review complete',showAnswer:'Show answer',next:'Next',reviewStart:'Start reviewing',reviewSub:'Revisit the words you have collected',back:'Back',selected:'Selected',
  restoreWindow:'Open home'}
};
const additions={
 zh:{removeGame:'从游戏库移除',removeGameTitle:'从游戏库移除这部作品？',removeGameHint:'保留游戏文件、单词和阅读历史，移除后不会在首页或游戏库中显示',removedGame:'已从游戏库移除',connectAnki:'连接 Anki',ankiReview:'Anki 复习',
  localReview:'本地复习',ankiOffline:'尚未连接 Anki',ankiOfflineHint:'打开 Anki 并启用 AnkiConnect 插件后，点击重新连接',reconnect:'重新连接',chooseDeck:'选择牌组',startAnki:'开始 Anki 复习',ankiAgain:'重来',
  ankiHard:'困难',ankiGood:'良好',ankiEasy:'简单',ankiEmpty:'这个牌组当前没有可复习卡片',ankiFinished:'今天这个牌组已经学完了',ankiFinishedHint:'新卡和到期复习都已完成，明天再来，或选择其他牌组',ankiChanged:'Anki 中的当前卡片已变化，请重新载入',
  ankiRefresh:'载入当前卡片',ankiConnected:'Anki 已连接',ankiAudio:'播放卡片语音',ankiRequiresAnswer:'请先显示答案',ankiStartHint:'使用 Anki 的真实卡片和调度，评分会保存到 Anki',ankiEnd:'结束本轮',ankiUnsupported:'当前 AnkiConnect 不支持此复习接口，请更新插件',
  ankiAuth:'AnkiConnect 需要授权，请在 Anki 中检查插件设置',ankiFailed:'Anki 暂时无法完成此操作',contextRefresh:'刷新页面',copyText:'复制文字'},
 ja:{removeGame:'ライブラリから削除',removeGameTitle:'この作品をライブラリから削除しますか？',removeGameHint:'ゲームファイル・単語・読書履歴は保持し、ホームとライブラリから非表示にします',removedGame:'ライブラリから削除しました',connectAnki:'Anki に接続',
  ankiReview:'Anki 復習',localReview:'ローカル復習',ankiOffline:'Anki に接続されていません',ankiOfflineHint:'Anki を起動し、AnkiConnect を有効にしてから再接続してください',reconnect:'再接続',chooseDeck:'デッキを選択',
  startAnki:'Anki 復習を開始',ankiAgain:'もう一度',ankiHard:'難しい',ankiGood:'普通',ankiEasy:'簡単',ankiEmpty:'現在復習できるカードはありません',ankiFinished:'このデッキの今日の学習は完了しました',ankiFinishedHint:'新しいカードも復習もすべて終わりました。明日また来るか、別のデッキを選んでください',
  ankiChanged:'Anki 側のカードが変わりました。再読み込みしてください',ankiRefresh:'現在のカードを読み込む',ankiConnected:'Anki に接続済み',ankiAudio:'カードの音声を再生',ankiRequiresAnswer:'先に解答を表示してください',ankiStartHint:'Anki のカードとスケジューラを使用し、評価は Anki に保存します',
  ankiEnd:'今回の復習を終了',ankiUnsupported:'AnkiConnect の復習 API が未対応です。プラグインを更新してください',ankiAuth:'AnkiConnect の認証が必要です。Anki のプラグイン設定を確認してください',ankiFailed:'Anki で処理を完了できませんでした',
  contextRefresh:'ページを更新',copyText:'テキストをコピー'},
 en:{removeGame:'Remove from library',removeGameTitle:'Remove this game from the library?',removeGameHint:'Keep game files, vocabulary and reading history; hide this game from Home and Library',
  removedGame:'Removed from library',connectAnki:'Connect to Anki',ankiReview:'Anki review',localReview:'Local review',ankiOffline:'Anki is not connected',ankiOfflineHint:'Open Anki with AnkiConnect enabled, then reconnect',
  reconnect:'Reconnect',chooseDeck:'Choose a deck',startAnki:'Start Anki review',ankiAgain:'Again',ankiHard:'Hard',ankiGood:'Good',ankiEasy:'Easy',ankiEmpty:'No cards are available for review in this deck',
  ankiFinished:'This deck is finished for today',ankiFinishedHint:'New cards and due reviews are all done; come back tomorrow or choose another deck',ankiChanged:'The current card changed in Anki. Reload it before continuing',
  ankiRefresh:'Load current card',ankiConnected:'Connected to Anki',ankiAudio:'Play card audio',ankiRequiresAnswer:'Show the answer first',ankiStartHint:'Use real Anki cards and scheduling; ratings are saved in Anki',
  ankiEnd:'End this review',ankiUnsupported:'Your AnkiConnect does not support this review API; update the add-on',ankiAuth:'AnkiConnect requires authorization; check its settings in Anki',
  ankiFailed:'Anki could not complete this action',contextRefresh:'Refresh page',copyText:'Copy text'}
};
for(const language of Object.keys(additions))Object.assign(messages[language],additions[language]);
export const locales={zh:'zh-CN',ja:'ja-JP',en:'en-US'};

for(const language of Object.keys(seriesMessages))messages[language].series=seriesMessages[language];

for(const language of Object.keys(receptionMessages))messages[language].reception=receptionMessages[language];

for(const language of Object.keys(historyMessages))messages[language].historyUI=historyMessages[language];

for(const language of Object.keys(activityMessages))messages[language].activity=activityMessages[language];

for(const language of Object.keys(statisticsMessages))messages[language].statisticsUI=statisticsMessages[language];
