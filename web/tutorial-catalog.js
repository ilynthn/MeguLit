/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 the tutorial catalog (owner: 「使用教程还需要加更多更多东西的教程以及互动性 非常重要 好多人都不会用」).
   One owner for every tutorial topic: its group, the words people search with, and its steps in zh / en / ja, each step with
   - where it happens in the main window (route / tab / section and the control to light: at = selectors, text = the control's label),
     read by the spotlight tour (web/tutorial-tour.js) and by the 「?」 buttons (web/tutorial-help.js);
   - what the small animated demo shows (scene / page / focus / state, web/tutorial-demo.js).
   Topics that happen in the game name the in-game tour step they start from (game: an id of web/onboarding-steps.js STEPS);
   in the game only the Alt+T menu guides (web/reader/modules/onboarding.js). The questions people ask in the QQ group decided
   what is here: no text, text on top of the game's own, black screen, Anki, logs, a Chinese release without Japanese data.
   Hotkeys are written {menu} {cover} {bind} {log}: the key the player has set (MeguLitOnboarding.fill), never a fixed name. */

export const LOCALES = ['zh', 'en', 'ja'];
export const GROUPS = ['start', 'reader', 'translate', 'lookup', 'anki', 'study', 'shelf', 'japanese', 'trouble', 'feedback'];

export const WORDS = {
  zh: {
    groups: { start: '第一次使用', reader: '阅读层', translate: '翻译', lookup: '查词', anki: 'Anki', study: '学习', shelf: '书架', japanese: '缺日文数据', trouble: '常见问题', feedback: '反馈' },
    all: '全部', search: '搜教程，比如「没有字」「Anki」', none: '没找到。换个说法试试，比如「黑屏」「翻译」「导入」', progress: '已学会 {done} / {total}', back: '全部教程',
    tour: '带我做一遍', tourGame: '进游戏后带我走一遍', tourGameDone: '好的，下次进游戏会从这一步带你走', tourGameNow: '已在游戏里打开引导', learned: '我学会了', learnedDone: '已学会', reset: '重新学',
    prev: '上一步', next: '下一步', skip: '跳过', finish: '完成', missing: '这一步要找的按钮现在不在屏幕上（可能还没有游戏或连接）。看完说明点「下一步」。', doIt: '点亮着的地方继续',
    seconds: '{n} 秒', inGame: '在游戏里', help: '这是什么？看教程', ask: '第一次来「{page}」？要不要看 30 秒引导？', askGo: '带我看', askLater: '以后再说', askNever: '不再提示',
    demo: '演示', steps: '步骤', play: '播放演示', pause: '暂停演示', allDone: '全部学会了，厉害！',
  },
  en: {
    groups: { start: 'First steps', reader: 'Reading overlay', translate: 'Translation', lookup: 'Look-up', anki: 'Anki', study: 'Study', shelf: 'Bookshelf', japanese: 'No Japanese text', trouble: 'Troubleshooting', feedback: 'Feedback' },
    all: 'All', search: 'Search, e.g. “no text” or “Anki”', none: 'Nothing found. Try other words, e.g. “black screen”, “translation”, “import”', progress: '{done} of {total} learned', back: 'All tutorials',
    tour: 'Show me how', tourGame: 'Walk me through it in the game', tourGameDone: 'Got it: the next game starts the walkthrough from this step', tourGameNow: 'The walkthrough is open in the game', learned: 'Got it', learnedDone: 'Learned', reset: 'Learn again',
    prev: 'Back', next: 'Next', skip: 'Skip', finish: 'Done', missing: 'The control for this step is not on screen right now (maybe there is no game or connection yet). Read the step, then click Next.', doIt: 'Click the lit control to go on',
    seconds: '{n} s', inGame: 'In the game', help: 'What is this? Open the tutorial', ask: 'First time in {page}? Take the 30-second tour?', askGo: 'Show me', askLater: 'Later', askNever: 'Don’t ask again',
    demo: 'Demo', steps: 'Steps', play: 'Play demo', pause: 'Pause demo', allDone: 'All learned. Nicely done!',
  },
  ja: {
    groups: { start: 'はじめに', reader: '読みレイヤー', translate: '翻訳', lookup: '辞書引き', anki: 'Anki', study: '学習', shelf: '本棚', japanese: '日本語データがない', trouble: 'よくある問題', feedback: '不具合報告' },
    all: 'すべて', search: 'チュートリアルを検索（例：「文字が出ない」「Anki」）', none: '見つかりません。「黒い画面」「翻訳」「読み込み」など別の言葉で試してください', progress: '{total} 件中 {done} 件習得', back: 'すべてのチュートリアル',
    tour: '一緒にやってみる', tourGame: 'ゲーム内で案内してもらう', tourGameDone: '次にゲームを起動したとき、このステップから案内します', tourGameNow: 'ゲーム内でガイドを開きました', learned: '覚えた', learnedDone: '習得済み', reset: 'もう一度',
    prev: '戻る', next: '次へ', skip: 'スキップ', finish: '完了', missing: 'このステップのボタンは今の画面にありません（ゲームや接続がまだないのかもしれません）。説明を読んだら「次へ」を。', doIt: '光っている所をクリック',
    seconds: '{n} 秒', inGame: 'ゲーム内', help: 'これは何？チュートリアルを開く', ask: '「{page}」は初めてですか？30 秒のガイドを見ますか？', askGo: '見る', askLater: 'あとで', askNever: '今後表示しない',
    demo: 'デモ', steps: '手順', play: 'デモを再生', pause: 'デモを一時停止', allDone: '全部覚えました。すごい！',
  },
};

/* the same control in the main window, found by its label in the interface language */
const L = (zh, en, ja) => ({ zh, en, ja });
const SET = section => ({ route: 'settings', section, at: [`[data-section="${section}"]`] });
const LEARN = tab => ({ route: 'learning', tab, at: [`main [data-tab="${tab}"]`] });

/* 旧版工具栏直接点按钮，新版先点左下角的「添加」再点菜单项。两次点击仍属同一步。 */
const ADD_MENU = '.lm-statusbar [data-add]';
const libraryAction = (button, item) => ({
  route: 'library', at: [button, `.lm-menu [data-menu="${item}"]`, ADD_MENU], via: ADD_MENU, act: 'click'
});

/* topic(id, group, meta, steps, text): steps[i] goes with text.*[2][i] */
const topic = (id, group, meta, steps, text) => ({ id, group, ...meta, steps, text });

export const TOPICS = [
  /* ---------- 第一次使用 ---------- */
  topic('add-local', 'start', { seconds: 30, keys: '添加 加游戏 导入游戏 导人游戏 游戏没显示 入库 exe 扫描 add game import scan library 追加 登録 スキャン' }, [
    { ...libraryAction('#add-game', 'game'), demo: { scene: 'main', page: 'library', focus: 'add' } },
    { at: ['dialog[open] #pick-exe'], act: 'click', demo: { scene: 'main', page: 'add', focus: 'exe' } },
    { at: ['dialog[open] #game-title'], demo: { scene: 'main', page: 'add', focus: 'name', state: 'filled' } },
    { at: ['dialog[open] .dialog-actions .primary'], demo: { scene: 'main', page: 'add', focus: 'save', state: 'filled' } },
    { ...SET('library'), demo: { scene: 'main', page: 'settings', section: 'library', focus: 'row' } },
  ], {
    zh: ['添加本地游戏', '把电脑里的游戏放进游戏库，之后都从 MeguLit 启动。', [
      '打开「作品库」，点左下角「＋ 添加」，选择「添加游戏」。旧版游戏库点工具栏右侧的「＋」。',
      '点「选择游戏程序」，选游戏文件夹里双击就能开游戏的那个 .exe。不要选安装程序（setup）或卸载程序。',
      '游戏名会自动填上。核对一下，最好是完整的日文原名，封面和资料按名字自动找。',
      '点「保存」，游戏就出现在游戏库里了。',
      '游戏很多：到「设置 → 游戏库」选放游戏的文件夹，点「开始扫描」一次全加进来。']],
    en: ['Add a game from this PC', 'Put a game on this computer into the library and start it from MeguLit from then on.', [
      'Open Library and choose + Add → Add a game at the bottom left. In the old library, click + on the right of the toolbar.',
      'Click Choose the game program and pick the .exe in the game folder that starts the game when double-clicked. Not the installer (setup) or the uninstaller.',
      'The name fills in by itself. Check it; the full original Japanese title works best, because the cover and details are found by name.',
      'Click Save and the game is in the library.',
      'Many games: in Settings → Library pick the folder that holds them and click Start scan to add them all at once.']],
    ja: ['PC のゲームを追加', 'この PC にあるゲームをライブラリに入れ、以後は MeguLit から起動します。', [
      '「ライブラリ」の左下で「＋ 追加」→「ゲームを追加」を選びます。旧版ではツールバー右の「＋」を押します。',
      '「ゲームのプログラムを選ぶ」で、ゲームフォルダー内のダブルクリックで起動する .exe を選びます。インストーラー（setup）やアンインストーラーは選ばないでください。',
      'ゲーム名は自動で入ります。確認してください。表紙や情報は名前で探すので、正式な日本語タイトルがいちばんです。',
      '「保存」を押すと、ライブラリにゲームが並びます。',
      'ゲームが多いときは「設定 → ライブラリ」でゲームを置いたフォルダーを選び、「スキャン開始」でまとめて追加できます。']],
  }),
  topic('add-remote', 'start', { seconds: 40, keys: '网盘 NAS 外部网站 网站 AList OpenList WebDAV SMB 下载 远程 云 cloud drive website download remote クラウド サイト ダウンロード' }, [
    { ...libraryAction('#remote-storage', 'remote'), demo: { scene: 'main', page: 'library', focus: 'remote' } },
    { at: ['dialog[open]', '.remote-games'], demo: { scene: 'main', page: 'remote', focus: 'paste' } },
    { at: ['dialog[open]', '.remote-games'], demo: { scene: 'main', page: 'remote', focus: 'download', state: 'browse' } },
    { demo: { scene: 'main', page: 'library', focus: 'card', state: 'added' } },
  ], {
    zh: ['从外部网站、NAS 或网盘添加', '游戏放在网盘、NAS 或网页文件列表上，不用先手动下载。', [
      '在「作品库」左下角点「＋ 添加」，选择「外部网站 / NAS / 网盘」。旧版游戏库点工具栏的云朵图标。',
      '点「添加连接」，把网址、网盘分享链接或 NAS 地址粘贴进去，点「测试连接」，通过后点「添加连接」。要登录的填用户名和密码。',
      '点进连接，找到游戏的压缩包或文件夹，点右边的「下载」。下面的「下载到」可以改保存位置。',
      '下载、解压完会自动加入游戏库；中途可以暂停和继续。']],
    en: ['Add from a website, NAS or cloud drive', 'For games on a cloud drive, a NAS or a web file list: no need to download them by hand first.', [
      'In Library, choose + Add → Websites / NAS / Cloud drive at the bottom left. In the old library, click the cloud icon on the toolbar.',
      'Click Add connection, paste the address, the share link or the NAS address, click Test connection and, once it passes, Add connection. Fill in user name and password if it asks you to sign in.',
      'Open the connection, find the game’s archive or folder and click Download beside it. Download to below changes where it is saved.',
      'Once downloaded and unpacked it joins the library by itself; a download can be paused and resumed.']],
    ja: ['外部サイト・NAS・クラウドから追加', 'クラウドや NAS、Web のファイル一覧にあるゲームを、手でダウンロードせずに追加します。', [
      '「ライブラリ」の左下で「＋ 追加」→「外部サイト / NAS / クラウド」を選びます。旧版ではツールバーの雲のアイコンを押します。',
      '「接続を追加」でアドレス、共有リンク、NAS のアドレスを貼り付け、「接続テスト」が通ったら「接続を追加」。ログインが必要ならユーザー名とパスワードを入れます。',
      '接続を開き、ゲームの圧縮ファイルかフォルダーを見つけて右の「ダウンロード」をクリック。下の「保存先」で保存場所を変えられます。',
      'ダウンロードと展開が終わると自動でライブラリに入ります。途中で一時停止・再開もできます。']],
  }),
  topic('add-sites', 'start', { seconds: 30, keys: '下载站 资源站 网站 生肉 找游戏 去哪找 download site where to find games ダウンロードサイト 探す' }, [
    { ...libraryAction('#remote-storage', 'remote'), demo: { scene: 'main', page: 'library', focus: 'remote' } },
    { at: ['dialog[open]', '.remote-games'], demo: { scene: 'main', page: 'remote', focus: 'sites' } },
    { at: ['dialog[open]', '.remote-games'], demo: { scene: 'main', page: 'remote', focus: 'download', state: 'browse' } },
    { demo: { scene: 'main', page: 'detail', focus: 'japanese' } },
  ], {
    zh: ['从常用下载站找游戏', '不知道去哪找日文原版？常用下载站在同一个窗口里。', [
      '从「作品库」左下角「＋ 添加」或旧版游戏库的云朵图标打开「外部网站 / NAS / 网盘」。',
      '点「常用下载站」里的一个站。第一次会说明：这些是第三方网站，与 MeguLit 无关，看完点「我已了解，开始使用」。',
      '能直接浏览的站像网盘一样打开，找到游戏点「下载」；其他站在浏览器里打开，下好后用「添加本地游戏」加进来。',
      '下回来的是汉化版、没有日文：看「缺日文数据怎么办」。']],
    en: ['Find games on download sites', 'Not sure where to get the Japanese release? The usual download sites are in the same window.', [
      'Open Websites / NAS / Cloud drive from + Add at the bottom left of Library, or the cloud icon in the old library.',
      'Click one of the download sites. The first time it explains that these are third-party sites with no tie to MeguLit; read it and click the button to start using them.',
      'A site that can be browsed opens like a cloud drive: find the game and click Download. Other sites open in your browser; add the game with Add a game from this PC once it is downloaded.',
      'Got a translated release without Japanese? See No Japanese text.']],
    ja: ['よく使うダウンロードサイトで探す', '日本語版がどこにあるか分からないときは、同じ画面にあるダウンロードサイトから。', [
      '「ライブラリ」左下の「＋ 追加」か旧版の雲のアイコンから「外部サイト / NAS / クラウド」を開きます。',
      'ダウンロードサイトを 1 つクリック。初回は、MeguLit とは無関係の第三者サイトだという説明が出ます。読んだら利用開始のボタンを。',
      'そのまま見られるサイトはクラウドのように開くので、ゲームを見つけて「ダウンロード」。ほかのサイトはブラウザーで開きます。ダウンロードしたら「PC のゲームを追加」で入れてください。',
      '中国語版で日本語が入っていないときは「日本語データがないとき」を見てください。']],
  }),
  topic('launch', 'start', { seconds: 30, keys: '启动 开游戏 打开游戏 起动 阅读层没反应 阅读层不出来 launch start play 起動 プレイ' }, [
    { route: 'library', at: ['#library-results .game-card', '#library-results [data-game-id]', '#library-results button', '#library-results'], demo: { scene: 'main', page: 'library', focus: 'card' } },
    { at: ['main .detail-launch'], demo: { scene: 'main', page: 'detail', focus: 'launch' } },
    { demo: { scene: 'game', focus: 'line', state: 'title' } },
    { demo: { scene: 'game', focus: 'word' } },
  ], {
    zh: ['启动游戏', '一定要从 MeguLit 启动，阅读层才会接上。', [
      '在游戏库点游戏封面，进入作品页。',
      '点「启动游戏」。直接双击游戏的 exe，阅读层不会出来。',
      '第一次玩这部作品：从「新游戏 / はじめから」开始，推进几句对话，MeguLit 会自动校准。标题画面和菜单里本来就没有台词。',
      '游戏原文藏起来、出来的字能点击查词，就是成功了。没出来看「没有字」。']],
    en: ['Launch a game', 'Start it from MeguLit, or the overlay cannot attach.', [
      'Click the game’s cover in the library to open its page.',
      'Click Launch game. Double-clicking the game’s own .exe leaves the overlay out.',
      'The first time: start a new game (はじめから) and play a few lines of dialogue; MeguLit calibrates itself. Title screens and menus have no lines to read.',
      'The game’s own text hides and the words that appear can be clicked: it works. Nothing appears? See No text.']],
    ja: ['ゲームを起動', '読みレイヤーをつなぐには、必ず MeguLit から起動します。', [
      'ライブラリでゲームの表紙をクリックし、作品ページを開きます。',
      '「ゲームを起動」をクリック。ゲームの exe を直接ダブルクリックすると、読みレイヤーは出ません。',
      '初めての作品は「はじめから」で始め、会話を数行進めると MeguLit が自動で調整します。タイトル画面やメニューには台詞がありません。',
      '原文が隠れ、出てきた文字をクリックして辞書が引ければ成功です。出ないときは「文字が出ない」へ。']],
  }),
  topic('bind', 'start', { seconds: 20, keys: '绑定 绑定窗口 接不上 没接上 Steam 启动器 bind window attach Alt+M 紐付け ウィンドウ' }, [
    { demo: { scene: 'game', focus: 'window', state: 'unbound' } },
    { demo: { scene: 'game', focus: 'key', key: 'bind', state: 'unbound' } },
    { demo: { scene: 'game', focus: 'capsule' } },
    { ...SET('hotkeys'), demo: { scene: 'main', page: 'settings', section: 'hotkeys', focus: 'row' } },
  ], {
    zh: ['绑定窗口（{bind}）', '从 Steam、启动器或别的程序开的游戏，MeguLit 有时接不上，手动绑一下。', [
      '先点一下游戏窗口，让它在最前面。',
      '按 {bind}，MeguLit 会把现在最前面的窗口交给阅读层。',
      '屏幕上出现小胶囊、推进对话有字，就绑上了。绑错了窗口，切回游戏再按一次。',
      '{bind} 可以在「设置 → 热键」改，也能绑到鼠标侧键。']],
    en: ['Bind the window ({bind})', 'A game started from Steam, a launcher or another program is sometimes not picked up: bind it by hand.', [
      'Click the game window once so it is in front.',
      'Press {bind}: MeguLit hands the window in front to the overlay.',
      'The capsule appears and dialogue shows text: it is bound. Wrong window? Switch back to the game and press it again.',
      '{bind} can be changed in Settings → Hotkeys, also to a mouse side button.']],
    ja: ['ウィンドウを紐付け（{bind}）', 'Steam やランチャーなどから起動したゲームにつながらないときは、手動で紐付けます。', [
      'ゲームのウィンドウを一度クリックして前面に出します。',
      '{bind} を押すと、前面のウィンドウを読みレイヤーに渡します。',
      'カプセルが出て、会話を進めると文字が出れば完了。違うウィンドウだったら、ゲームに切り替えてもう一度押します。',
      '{bind} は「設定 → ホットキー」で変更でき、マウスのサイドボタンにも割り当てられます。']],
  }),
  topic('capsule', 'start', { seconds: 30, where: 'game', game: 'capsule', keys: '小胶囊 胶囊 菜单 设置面板 游戏内设置 altt alttt Alt+T capsule menu panel カプセル メニュー' }, [
    { demo: { scene: 'game', focus: 'capsule' } },
    { demo: { scene: 'game', focus: 'key', key: 'menu', state: 'menu' } },
    { demo: { scene: 'game', focus: 'tabs', state: 'menu' } },
    { demo: { scene: 'game', focus: 'menu', state: 'menu' } },
    { demo: { scene: 'game', focus: 'tour', state: 'menu' } },
  ], {
    zh: ['小胶囊和 {menu} 菜单', '游戏里的所有设置都从这里进。', [
      '进游戏后，屏幕上方有一个小胶囊，是 MeguLit 在游戏里的入口。指上去展开快捷按钮，按住能拖走。',
      '点胶囊中间的 MeguLit，或按 {menu}，打开菜单；再按一次收起。',
      '菜单左边一列是各页：翻译选译法，文字改样式，校准对位置，内嵌管原文；学习、语音、记录、外观各管一摊。',
      '菜单开着时，滚轮和点击不会传给游戏；收起菜单就回到游戏。',
      '想在游戏里一步步走一遍：点下面「进游戏后带我走一遍」，或点菜单右上角的「教程」。']],
    en: ['The capsule and the {menu} menu', 'Every in-game setting starts here.', [
      'In the game a small capsule sits at the top of the screen: MeguLit’s handle. Point at it for shortcuts; hold and drag to move it.',
      'Click MeguLit in the middle of the capsule, or press {menu}, to open the menu; once more closes it.',
      'The pages run down the left: Translate picks the translator, Text styles the lines, Calibration lines them up, Embedding handles the original text; Study, Voice, Log and Appearance do what they say.',
      'While the menu is open, wheel and clicks do not reach the game; close it to go back to the game.',
      'For a step-by-step walk in the game: click Walk me through it in the game below, or Tutorial at the top right of the menu.']],
    ja: ['カプセルと {menu} メニュー', 'ゲーム内の設定はすべてここから。', [
      'ゲーム画面の上に小さなカプセルがあります。ゲーム内の MeguLit の入口で、ポインタを合わせるとショートカット、ドラッグで移動できます。',
      'カプセル中央の MeguLit をクリックするか {menu} を押すとメニューが開き、もう一度で閉じます。',
      '左の列が各ページです。翻訳は訳し方、文字は見た目、調整は位置合わせ、埋め込みは原文の扱い。学習・音声・ログ・外観はその名のとおり。',
      'メニューを開いている間、ホイールやクリックはゲームに届きません。閉じればゲームに戻ります。',
      'ゲーム内で一歩ずつ案内してほしいときは、下の「ゲーム内で案内してもらう」か、メニュー右上の「チュートリアル」を。']],
  }),

  /* ---------- 阅读层 ---------- */
  topic('hide-original', 'reader', { seconds: 20, where: 'game', game: 'hotkey', keys: '隐藏原文 原文 原版画面 内嵌 覆盖 Alt+H hide original cover embed 原文を隠す 埋め込み' }, [
    { demo: { scene: 'game', focus: 'line' } },
    { demo: { scene: 'game', focus: 'key', key: 'cover', state: 'original' } },
    { demo: { scene: 'game', focus: 'line', state: 'overlap' } },
    { ...SET('embedding'), demo: { scene: 'main', page: 'settings', section: 'embedding', focus: 'row' } },
  ], {
    zh: ['隐藏原文（{cover}）', '原文藏起来，换成 MeguLit 画的带注音的字；想看原版画面随时切回去。', [
      '适配好的游戏，原文会自动藏起来，换成 MeguLit 画的字：带注音、能点读。',
      '想看游戏原版画面（截图、看立绘）：按 {cover}，MeguLit 的字和覆盖全部收起；再按一次回来。',
      '原文没藏住、两层字叠在一起：看「字重叠」。',
      '主界面「设置 → 读取与显示」可以选每部游戏怎么读取和显示原文。']],
    en: ['Hide the original text ({cover})', 'The game’s text hides and MeguLit draws it again with furigana; switch back to the original screen any time.', [
      'In a supported game the original text hides by itself and MeguLit draws the lines instead, with furigana and click-to-look-up.',
      'To see the game’s own screen (a screenshot, the character art): press {cover} and MeguLit’s text and overlays go away; press it again to bring them back.',
      'Original text not hidden, two layers on top of each other: see Text overlaps.',
      'Settings → Capture and display in the main window sets how each game’s text is read and shown.']],
    ja: ['原文を隠す（{cover}）', '原文を隠し、MeguLit がふりがな付きで描き直します。元の画面にはいつでも戻せます。', [
      '対応済みのゲームでは原文が自動で隠れ、MeguLit がふりがな付き・クリックで辞書が引ける文字を描きます。',
      '元の画面を見たいとき（スクショ、立ち絵）は {cover} を押すと MeguLit の文字と表示がすべて消え、もう一度押すと戻ります。',
      '原文が隠れず、文字が二重に重なるときは「文字が重なる」へ。',
      'メイン画面の「設定 → 取得と表示」で、ゲームごとに文字の取得と表示を選べます。']],
  }),
  topic('calibrate', 'reader', { seconds: 40, where: 'game', game: 'calibrate', keys: '校准 位置 位置歪 位置偏 偏了 错位 挡住 字幕往上移 换行太早 文本框 拖动 calibrate position offset drag 調整 位置 ずれ' }, [
    { demo: { scene: 'game', focus: 'tab', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'sync', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'line', state: 'drag' } },
    { demo: { scene: 'game', focus: 'sliders', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'save', tab: 'calibrate', state: 'menu' } },
    { ...SET('position'), demo: { scene: 'main', page: 'settings', section: 'position', focus: 'row' } },
  ], {
    zh: ['校准阅读框位置', '字压在原文上、错位、大小不对，都在「校准」页解决。', [
      '进游戏推进到有台词的地方，按 {menu} 打开菜单，点「校准」。',
      '点「校准当前句」：MeguLit 照着游戏现在这句话，重新量位置、字号和颜色，几秒就好。换了窗口大小、字又歪了，再点一次。',
      '想把字挪到别处：点「拖动文本框」，按住台词上亮着的框拖过去，再点「确定位置」。',
      '还差一点：调 X（左右）、Y（上下）和宽度（换行太早就加宽）。普通对话框选 ADV，满屏文字选 NVL。',
      '调乱了点「回到游戏原字位置」；调好了点「保存本作品设置」，只存给这部游戏。',
      '主界面「设置 → 阅读框位置」改的是所有游戏的默认值。']],
    en: ['Line up the reading box', 'Text on top of the game’s, shifted or the wrong size: the Calibration page fixes all of it.', [
      'In the game, play until a line of dialogue shows, press {menu} and click Calibration.',
      'Click Calibrate current line: MeguLit measures the line the game shows again, position, size and colour, in a few seconds. Click it again whenever the window size changes or the text drifts.',
      'To put the text elsewhere: click Drag text box, drag the lit frame on the line to its place, then confirm the position.',
      'Almost there: adjust X (left–right), Y (up–down) and the width (wider when lines break too early). Pick ADV for a normal text box, NVL for full-screen text.',
      'Lost track? Back to the game text position. Happy with it? Save it for this game only, from the same page.',
      'Settings → Reader position in the main window sets the default for every game.']],
    ja: ['読み枠の位置を調整', '文字が原文と重なる、ずれる、大きさが合わない。どれも「調整」ページで直します。', [
      'ゲームで台詞が出るところまで進め、{menu} でメニューを開いて「調整」をクリック。',
      '「現在の文を調整」を押すと、ゲームが今表示している文に合わせて位置・サイズ・色を測り直します。ウィンドウの大きさを変えてずれたときも、もう一度押してください。',
      '別の場所に置きたいときは「テキスト枠をドラッグ」を押し、台詞の上で光る枠を動かしてから位置を確定します。',
      'もう少しなら X（左右）・Y（上下）・幅（改行が早すぎたら広げる）を調整。ふつうの会話枠は ADV、全画面の文章は NVL を選びます。',
      'わからなくなったら「ゲームの文字位置に戻す」。決まったら「この作品の設定を保存」で、この作品だけに保存します。',
      'メイン画面の「設定 → 字幕の位置」は、全ゲーム共通の既定値です。']],
  }),
  topic('text-style', 'reader', { seconds: 30, where: 'game', game: 'text', keys: '字号 字太大 字太小 字体 注音 假名 颜色 行距 行矩 间距 渐变 font size furigana ruby colour color spacing 文字サイズ ふりがな 色 行間' }, [
    { demo: { scene: 'game', focus: 'tab', tab: 'text', state: 'menu' } },
    { demo: { scene: 'game', focus: 'size', tab: 'text', state: 'menu' } },
    { demo: { scene: 'game', focus: 'ruby', tab: 'text', state: 'menu' } },
    { demo: { scene: 'game', focus: 'colours', tab: 'text', state: 'menu' } },
    { demo: { scene: 'game', focus: 'shrink', tab: 'text', state: 'menu' } },
    { ...SET('text'), demo: { scene: 'main', page: 'settings', section: 'text', focus: 'row' } },
  ], {
    zh: ['字号、注音和颜色', '台词的大小、假名、颜色和行距，都能按自己的习惯改。', [
      '按 {menu} 打开菜单，点「文字」。',
      '拖「日文字号」，台词马上跟着变。译文的字号在旁边「中文」小页签里，两边分开调。',
      '「注音」小页签管假名：开关、大小、上下位置。',
      '「颜色」小页签点色块换颜色，未读和已读分开设；打开「渐变」可以做上下两色。「间距」调行距。',
      '译文太长顶到窗口边：打开「译文放不下时自动缩小」。',
      '主界面「设置 → 文字与注音」改所有游戏的默认样式。']],
    en: ['Size, furigana and colours', 'The size of the lines, their furigana, colours and spacing are yours to set.', [
      'Press {menu} and click Text.',
      'Drag Japanese size and the line follows at once. The translation has its own size under the Translation text sub-tab next to it.',
      'The Furigana sub-tab handles the readings: on or off, size and vertical position.',
      'In Colours click a swatch to change a colour, unread and read lines apart; Gradient gives a top and a bottom colour. Spacing sets the line spacing.',
      'Translation reaching the window edge: turn on shrinking the translation when it does not fit.',
      'Settings → Text and furigana in the main window sets the default look for every game.']],
    ja: ['文字サイズ・ふりがな・色', '台詞の大きさ、ふりがな、色、行間を好みに合わせて変えられます。', [
      '{menu} でメニューを開き、「文字」をクリック。',
      '「日本語の文字サイズ」を動かすと台詞がすぐ変わります。訳文のサイズは隣の「中国語」小タブで別々に調整します。',
      '「ふりがな」小タブで、表示・大きさ・上下の位置を変えます。',
      '「色」小タブで色の四角を押すと色が変わり、未読と既読は別々に設定できます。「グラデーション」で上下 2 色に。行間は「間隔」で。',
      '訳文がウィンドウの端に届くなら「収まらない訳文を自動で縮小」をオンに。',
      'メイン画面の「設定 → 文字とふりがな」は全ゲーム共通の見た目です。']],
  }),
  topic('per-game', 'reader', { seconds: 20, where: 'game', game: 'calibrate', keys: '单独设置 每部游戏 本作品 作品设置 保存本作品设置 per game this game 作品ごと この作品' }, [
    { demo: { scene: 'game', focus: 'save', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'size', tab: 'text', state: 'menu' } },
    { ...SET('text'), demo: { scene: 'main', page: 'settings', section: 'text', focus: 'row' } },
    { ...SET('data'), demo: { scene: 'main', page: 'settings', section: 'data', focus: 'row' } },
  ], {
    zh: ['按游戏单独设置', '每部游戏的对话框不一样，位置和样式可以只给这一部存。', [
      '在游戏里改好位置、字号、颜色后，点菜单里的「保存本作品设置」，就只存给这部游戏，别的游戏不受影响。',
      '没点保存的改动，会作为所有游戏的默认值。',
      '主界面「设置」里改的也是所有游戏的默认值；存过本作品设置的游戏，以本作品的为准。',
      '想从头来：在菜单里点「回到游戏原字位置」，或到「设置 → 备份与重置」。']],
    en: ['Settings for one game only', 'Every game has its own text box: keep a position and look for just this one.', [
      'Once position, size and colours look right in the game, use Save for this game in the menu: only this game keeps them, the others stay as they are.',
      'Changes you do not save this way become the default for every game.',
      'Settings in the main window also sets the default for every game; a game with its own saved settings keeps those.',
      'To start over: Back to the game text position in the menu, or Settings → Backup and reset.']],
    ja: ['ゲームごとの設定', '会話枠は作品ごとに違うので、位置や見た目をその作品だけに保存できます。', [
      'ゲーム内で位置・サイズ・色を整えたら、メニューの「この作品の設定を保存」で、この作品だけに保存します。ほかのゲームは変わりません。',
      '保存しなかった変更は、全ゲーム共通の既定値になります。',
      'メイン画面の「設定」も全ゲーム共通です。作品の設定を保存したゲームは、そちらが優先されます。',
      'やり直すときは、メニューの「ゲームの文字位置に戻す」か「設定 → バックアップとリセット」へ。']],
  }),

  /* ---------- 翻译 ---------- */
  topic('cloud-translate', 'translate', { seconds: 40, keys: '翻译 云翻译 机翻 没翻译 翻译不出来 显示不了翻译 翻译配制 API Key 密钥 DeepSeek Gemini GPT translation translate key 翻訳 キー' }, [
    { ...SET('translation'), act: 'click', demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'nav' } },
    { route: 'settings', section: 'translation', at: ['main .sc-page-head', 'main .settings-compact'], demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'free' } },
    { route: 'settings', section: 'translation', at: ['main .key-panel', 'main .settings-compact'], demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'api' } },
    { route: 'settings', section: 'translation', at: ['main .key-panel'], text: L('试译', 'Try', '試訳'), demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'try', state: 'tried' } },
    { demo: { scene: 'game', focus: 'tab', tab: 'translate', state: 'menu' } },
  ], {
    zh: ['云翻译', '联网翻译整句：免费机翻不用配置，API 翻译更自然。', [
      '打开「设置 → 翻译」。',
      '「免费在线机翻」（Google、Microsoft Edge）不用配置，联网就能用，质量一般。',
      '想要更自然：在「API · 自带密钥」里选一家（DeepSeek、Gemini、GPT 等），点名字看它的申请步骤，注册后创建 API Key。',
      '把 Key 粘贴到「API 密钥」，点「试译」：出来译文和耗时就通了。Key 加密存在本机，别发给别人。',
      '游戏里临时换：按 {menu} →「翻译」。']],
    en: ['Online translation', 'Whole lines translated online: free machine translation needs no setup, an API reads more naturally.', [
      'Open Settings → Translation.',
      'Free online machine translation (Google, Microsoft Edge) needs no setup, just a connection; the quality is fair.',
      'For more natural lines pick a provider under API · your own key (DeepSeek, Gemini, GPT…), click its name for how to sign up, and create an API key.',
      'Paste the key into API key and click Try: a translation and its time means it works. The key is stored encrypted on this PC; never share it.',
      'To switch while playing: {menu} → Translate.']],
    ja: ['オンライン翻訳', '文ごとにネットで翻訳します。無料の機械翻訳は設定不要、API はより自然です。', [
      '「設定 → 翻訳」を開きます。',
      '「無料オンライン機械翻訳」（Google、Microsoft Edge）は設定不要、ネットにつながれば使えます。品質はそこそこです。',
      'より自然にしたいなら「API・自分のキー」から 1 つ選び（DeepSeek、Gemini、GPT など）、名前を押して申し込み手順を見て API キーを作ります。',
      'キーを「API キー」に貼り付けて「試訳」。訳文と所要時間が出れば OK。キーはこの PC に暗号化して保存されます。人に渡さないでください。',
      'プレイ中に切り替えるなら {menu} →「翻訳」。']],
  }),
  topic('local-model', 'translate', { seconds: 40, keys: '本地模型 离线 显卡 显存 Sakura Ollama LM Studio GalTransl 安装本地模型 local model offline GPU ローカルモデル オフライン' }, [
    { ...SET('translation'), act: 'click', demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'nav' } },
    { route: 'settings', section: 'translation', at: ['main .settings-compact'], text: L('本地模型', 'Local model', 'ローカル'), demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'runtime' } },
    { route: 'settings', section: 'translation', at: ['main .local-models'], demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'model' } },
    { route: 'settings', section: 'translation', at: ['main .local-models'], demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'mirror' } },
    { demo: { scene: 'game', focus: 'line' } },
  ], {
    zh: ['本地模型（离线翻译）', '不联网、不花钱，用自己的显卡翻译。运行环境和模型分两步选。', [
      '需要独立显卡，显存 6 GB 以上最好。打开「设置 → 翻译」。',
      '先选运行环境：在「本地模型」一组里选「Sakura」（MeguLit 自带，推荐），或已经装好的「Ollama」「LM Studio」。',
      '再选模型：下面「本地翻译模型」会看你的显卡和内存，标出推荐的那个，点「一键安装并使用」。显存 6–8 GB 选 4B 或 7B，12 GB 以上可以选 14B。',
      '国内下载慢：「下载来源」选 hf-mirror.com。',
      '装好会自动试译一句；之后进游戏模型会自己启动。']],
    en: ['Local model (offline translation)', 'No connection, no cost: your own graphics card translates. Pick the runtime and the model in two steps.', [
      'It needs a dedicated graphics card, ideally with 6 GB of video memory or more. Open Settings → Translation.',
      'First the runtime: under Local model pick Sakura (built into MeguLit, recommended), or an Ollama or LM Studio you already have.',
      'Then the model: Local translation model below looks at your card and memory and marks the one it recommends; click its install-and-use button. 6–8 GB: a 4B or 7B model; 12 GB or more: 14B.',
      'Slow download: set the download source to hf-mirror.com.',
      'It translates a test line once installed, and starts by itself when you play.']],
    ja: ['ローカルモデル（オフライン翻訳）', 'ネットもお金も使わず、自分のグラフィックボードで翻訳します。実行環境とモデルは別々に選びます。', [
      '専用のグラフィックボードが必要で、VRAM 6 GB 以上が目安です。「設定 → 翻訳」を開きます。',
      'まず実行環境。「ローカル」の中から「Sakura」（MeguLit 内蔵、おすすめ）か、入れてある「Ollama」「LM Studio」を選びます。',
      '次にモデル。下の「ローカル翻訳モデル」が GPU とメモリを見ておすすめを示すので、インストールして使うボタンを押します。VRAM 6–8 GB なら 4B か 7B、12 GB 以上なら 14B も。',
      'ダウンロードが遅いときは「ダウンロード元」を hf-mirror.com に。',
      '入れ終わると 1 文試訳し、以後はゲームを始めると自動で起動します。']],
  }),
  topic('zero-latency', 'translate', { seconds: 30, keys: '零延迟 零延时 汉化 汉化组 汉化补丁 汉化脚本 熟肉 人工翻译 zero latency fan translation patch 翻訳パッチ 中国語パッチ' }, [
    { demo: { scene: 'game', focus: 'line', state: 'human' } },
    { route: 'settings', section: 'translation', at: ['main .settings-compact'], text: L('零延迟翻译', 'Zero-latency', 'ゼロ遅延'), demo: { scene: 'main', page: 'settings', section: 'translation', focus: 'zero' } },
    { demo: { scene: 'main', page: 'detail', focus: 'paired' } },
    { demo: { scene: 'main', page: 'detail', focus: 'japanese' } },
    { demo: { scene: 'game', focus: 'tab', tab: 'translate', state: 'menu' } },
  ], {
    zh: ['零延迟汉化脚本', '有汉化补丁或官方中文的游戏：日文一出，人工译文立刻出现，不联网、不花钱。', [
      '游戏有汉化版时，MeguLit 把汉化剧本和日文一句句对上，显示人工译文而不是机翻。',
      '「设置 → 翻译」里打开「零延迟翻译（汉化脚本）」（新装默认开着）。',
      '作品页显示「已配对」就行。没配上点「重新查找」，或手动选汉化版的剧本、程序或目录。',
      '装的是纯中文版、里面没有日文：看「缺日文数据怎么办」。',
      '游戏里单独开关：按 {menu} →「翻译」。']],
    en: ['Zero-latency fan translation', 'For games with a translation patch or an official Chinese release: the human translation appears with the Japanese line, offline and free.', [
      'When a translated release exists, MeguLit pairs its script line by line with the Japanese and shows that human translation instead of machine translation.',
      'In Settings → Translation turn on Zero-latency translation (on by default in a new install).',
      'The game page says paired: done. Not paired? Search again, or choose the translated script, program or folder by hand.',
      'Installed a Chinese-only release with no Japanese inside? See No Japanese text.',
      'On or off for one game while playing: {menu} → Translate.']],
    ja: ['ゼロ遅延の翻訳パッチ', '翻訳パッチや公式中国語版があるゲームは、日本語が出た瞬間に人の訳が出ます。オフライン・無料です。', [
      '中国語版があると、MeguLit がそのスクリプトを日本語と 1 文ずつ対応させ、機械翻訳ではなく人の訳を出します。',
      '「設定 → 翻訳」で「ゼロ遅延翻訳（翻訳スクリプト）」をオン（新規インストールでは最初からオン）。',
      '作品ページに「ペア済み」と出れば OK。出ないときは「再検索」か、中国語版のスクリプト・プログラム・フォルダーを手で選びます。',
      '中国語のみで日本語が入っていない版なら「日本語データがないとき」へ。',
      'プレイ中に作品ごとに切り替えるなら {menu} →「翻訳」。']],
  }),

  /* ---------- 查词 ---------- */
  topic('click-lookup', 'lookup', { seconds: 20, where: 'game', game: 'lookup', keys: '点读 查词 点不了词 点词 拖选 整句 lookup click word select 辞書 クリック ドラッグ' }, [
    { demo: { scene: 'game', focus: 'word', state: 'card' } },
    { demo: { scene: 'game', focus: 'line', state: 'select' } },
    { demo: { scene: 'game', focus: 'speaker', state: 'card' } },
    { route: 'novel', at: ['main [data-nv-add]', 'main'], demo: { scene: 'main', page: 'reader', focus: 'word' } },
  ], {
    zh: ['点读：点一下就查词', '看不懂的词，点一下就知道读音和意思。', [
      '在 MeguLit 的台词上点一个词，弹出点读卡片：读音、释义、词性。',
      '按住拖过几个字或一整句再松开，会整段翻译并拆成一个个词；点其中一个看完整释义。',
      '卡片上的喇叭听读音。点卡片外面或按 Esc 关掉。',
      '书架里读书也一样能点读。']],
    en: ['Click a word to look it up', 'A word you do not know: one click gives its reading and meaning.', [
      'Click a word in MeguLit’s line: the look-up card shows its reading, meaning and part of speech.',
      'Press and drag across a few characters or the whole line: the part is translated as a whole and split into words; click one for the full entry.',
      'The speaker on the card reads it aloud. Click outside the card or press Esc to close it.',
      'Books on the bookshelf work the same way.']],
    ja: ['クリックで辞書を引く', 'わからない単語は、クリックひとつで読みと意味がわかります。', [
      'MeguLit の台詞の単語をクリックすると、読み・意味・品詞の辞書カードが出ます。',
      '数文字か一文を押したままドラッグして離すと、まとめて翻訳し単語に分けて表示します。単語を押すと詳しい項目が開きます。',
      'カードのスピーカーで読み上げ。カードの外を押すか Esc で閉じます。',
      '本棚の本でも同じように辞書が引けます。']],
  }),
  topic('lookup-window', 'lookup', { seconds: 20, keys: '查词窗 查词窗口 点读卡片 词典 释义 例句 lookup window card dictionary 辞書カード 辞書' }, [
    { demo: { scene: 'game', focus: 'card', state: 'card' } },
    { ...LEARN('dictionary'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'dictionary', focus: 'search' } },
    { ...SET('lookup'), demo: { scene: 'main', page: 'settings', section: 'lookup', focus: 'row' } },
  ], {
    zh: ['查词窗', '点读卡片就是查词窗：读音、释义，还有收藏和制卡按钮。', [
      '卡片最上面一排按钮：收藏这个词进单词本、收藏整句、加进 Anki。',
      '想看更完整的释义和例句：去主界面「学习 → 词典」搜这个词。',
      '查词窗的背景、字号、要不要给生词上色，在「设置 → 查词与单词高亮」改。']],
    en: ['The look-up card', 'The card that opens on a click: reading and meaning, plus buttons to save and make cards.', [
      'The row at the top of the card: save the word to your word list, save the whole line, send it to Anki.',
      'For a fuller entry with examples, search the word under Learn → Dictionary in the main window.',
      'The card’s background and size, and whether new words are coloured, are under Settings → Lookup and word highlights.']],
    ja: ['辞書カード', 'クリックで開くカードに、読みと意味、保存やカード作成のボタンがあります。', [
      'カード上部のボタンで、単語帳に保存、台詞ごと保存、Anki に追加ができます。',
      'もっと詳しい意味や例文は、メイン画面の「学習 → 辞書」で検索します。',
      'カードの背景や大きさ、未知語の色分けは「設定 → 辞書引きと単語の色分け」で変えます。']],
  }),
  topic('wordbook', 'lookup', { seconds: 20, keys: '单词本 收藏 生词 加词 已掌握 读过的词 回收站 word list save words 単語帳 保存 覚えた' }, [
    { demo: { scene: 'game', focus: 'save-word', state: 'card' } },
    { ...LEARN('words'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'words', focus: 'list' } },
    { ...LEARN('readwords'), demo: { scene: 'main', page: 'learning', tab: 'readwords', focus: 'list' } },
    { ...LEARN('trash'), demo: { scene: 'main', page: 'learning', tab: 'trash', focus: 'list' } },
  ], {
    zh: ['加入单词本', '想记住的词收进单词本，连同那句台词一起。', [
      '在查词窗点收藏，这个词就进了单词本，连同这句台词和出处。',
      '主界面「学习 → 单词」看所有收藏的词，可以按游戏筛选、标「已掌握」。',
      '「学习 → 读过的词」按出现次数排：排在前面又不会的，最值得收藏。',
      '误删了去「回收站」找回。']],
    en: ['Save words to your list', 'Keep the words you want to remember, with the line they came from.', [
      'Save the word on the look-up card: it goes into your word list with the line and the game it came from.',
      'Learn → Words in the main window shows every saved word; filter by game and mark the ones you know.',
      'Learn → From reading sorts the words you met by how often they appeared: the top ones you do not know yet are worth saving.',
      'Deleted one by mistake? It is in the Recycle bin.']],
    ja: ['単語帳に入れる', '覚えたい単語を、出てきた台詞ごと単語帳に保存します。', [
      '辞書カードで保存すると、その台詞と出典つきで単語帳に入ります。',
      'メイン画面の「学習 → 単語」で保存した単語を一覧でき、ゲームで絞り込んだり「覚えた」にしたりできます。',
      '「学習 → 読んだ語彙」は出てきた回数順。上のほうで知らない語こそ保存する価値があります。',
      '間違えて消したら「ごみ箱」から戻せます。']],
  }),

  /* ---------- Anki ---------- */
  topic('anki-what', 'anki', { seconds: 20, keys: 'Anki 是什么 什么是 记忆卡片 复习 间隔重复 akni what is anki flashcards 暗記カード とは' }, [
    { demo: { scene: 'main', page: 'anki', focus: 'deck' } },
    { demo: { scene: 'main', page: 'anki', focus: 'card' } },
    { ...LEARN('review'), demo: { scene: 'main', page: 'learning', tab: 'review', focus: 'card' } },
  ], {
    zh: ['什么是 Anki', '免费的记忆卡片软件：快忘的时候再给你看一遍。', [
      'Anki 按遗忘规律安排复习：记得牢的隔很久才出现，快忘的很快再出现，每天只刷到期的卡。',
      'MeguLit 把游戏里查过的词做成卡片：正面是词和那句台词，背面是读音、释义，还能带截图和配音。',
      '不用 Anki 也行：MeguLit 自带「学习 → 复习」。想在手机上复习、和别的卡组一起管，就用 Anki。']],
    en: ['What is Anki?', 'A free flashcard program that shows you a card again just before you would forget it.', [
      'Anki spaces reviews by how well you remember: cards you know come back much later, shaky ones soon, and each day you only see the cards that are due.',
      'MeguLit turns words you looked up in a game into cards: the word and its line on the front, reading and meaning on the back, with a screenshot and the voice if there is one.',
      'You can do without it: MeguLit has its own Learn → Review. Use Anki to review on your phone or next to your other decks.']],
    ja: ['Anki とは', '忘れかけたころにもう一度見せてくれる、無料の暗記カードソフトです。', [
      'Anki は覚え具合に合わせて復習の間隔を決めます。よく覚えたカードはしばらく出ず、怪しいカードはすぐまた出て、毎日は期限のカードだけを見ます。',
      'MeguLit はゲームで引いた単語をカードにします。表は単語と台詞、裏は読みと意味。スクショやボイスも付けられます。',
      'Anki がなくても、MeguLit には「学習 → 復習」があります。スマホで復習したい、ほかのデッキと一緒に管理したいなら Anki を。']],
  }),
  topic('anki-install', 'anki', { seconds: 40, keys: 'Anki 安装 下载 AnkiConnect 插件 2055492159 install add-on download インストール アドオン' }, [
    { demo: { scene: 'main', page: 'anki', focus: 'download' } },
    { demo: { scene: 'main', page: 'anki', focus: 'addon' } },
    { demo: { scene: 'main', page: 'anki', focus: 'restart' } },
    { ...SET('anki'), demo: { scene: 'main', page: 'settings', section: 'anki', focus: 'check' } },
  ], {
    zh: ['安装 Anki 和 AnkiConnect', '从零装好 Anki，再装一个让 MeguLit 能连上它的插件。', [
      '去 Anki 官网 apps.ankiweb.net 下载电脑版，安装后打开。',
      'Anki 菜单「工具」→「插件」→「获取插件」，输入代码 2055492159，点确定。',
      '关掉 Anki 再打开，插件才会生效。',
      '保持 Anki 开着；也可以在「设置 → Anki 制卡」让 MeguLit 在后台帮你打开它。']],
    en: ['Install Anki and AnkiConnect', 'Anki from scratch, plus the add-on that lets MeguLit talk to it.', [
      'Download Anki for desktop from apps.ankiweb.net, install it and open it.',
      'In Anki: Tools → Add-ons → Get Add-ons, enter the code 2055492159 and click OK.',
      'Close Anki and open it again so the add-on loads.',
      'Keep Anki running, or let MeguLit start it in the background: Settings → Anki cards.']],
    ja: ['Anki と AnkiConnect を入れる', 'Anki を一から入れ、MeguLit とつなぐアドオンを追加します。', [
      'Anki 公式サイト apps.ankiweb.net からデスクトップ版をダウンロードし、インストールして起動します。',
      'Anki の「ツール」→「アドオン」→「アドオンを取得」でコード 2055492159 を入れて OK。',
      'Anki を閉じてもう一度開くと、アドオンが有効になります。',
      'Anki は起動したままに。「設定 → Anki カード」で MeguLit にバックグラウンドで起動させることもできます。']],
  }),
  topic('anki-connect', 'anki', { seconds: 20, keys: 'Anki 连接 连不上 检查连接 卡组 笔记类型 anki加不上 connect check deck note type 接続 デッキ' }, [
    { ...SET('anki'), act: 'click', demo: { scene: 'main', page: 'settings', section: 'anki', focus: 'nav' } },
    { route: 'settings', section: 'anki', at: ['main .settings-compact', 'main'], text: L('检查 Anki 连接', 'Check the Anki connection', 'Anki との接続を確認'), demo: { scene: 'main', page: 'settings', section: 'anki', focus: 'check', state: 'ok' } },
    { demo: { scene: 'main', page: 'anki', focus: 'restart' } },
    { route: 'settings', section: 'anki', at: ['main .settings-compact', 'main'], demo: { scene: 'main', page: 'settings', section: 'anki', focus: 'deck' } },
  ], {
    zh: ['连接 Anki', '装好插件后，让 MeguLit 找到 Anki。', [
      '打开「设置 → Anki 制卡」。',
      '点「检查 Anki 连接」，显示已连接就好了。',
      '连不上：确认 Anki 开着、AnkiConnect 装好并重启过 Anki；防火墙弹窗点允许。',
      '下面可以选卡组、笔记类型，以及卡片带不带截图和配音。']],
    en: ['Connect Anki', 'With the add-on in place, let MeguLit find Anki.', [
      'Open Settings → Anki cards.',
      'Click Check the Anki connection; connected means you are done.',
      'No connection: make sure Anki is open and AnkiConnect is installed and Anki was restarted; allow it if the firewall asks.',
      'Below you choose the deck, the note type, and whether cards carry a screenshot and the voice.']],
    ja: ['Anki とつなぐ', 'アドオンを入れたら、MeguLit に Anki を見つけさせます。', [
      '「設定 → Anki カード」を開きます。',
      '「Anki との接続を確認」を押し、接続済みと出れば完了です。',
      'つながらないときは、Anki が起動しているか、AnkiConnect を入れて再起動したかを確認。ファイアウォールが聞いてきたら許可を。',
      '下でデッキ、ノートタイプ、スクショやボイスを付けるかを選べます。']],
  }),
  topic('anki-card', 'anki', { seconds: 20, where: 'game', game: 'lookup', keys: 'Anki 制卡 加卡 做卡 加不进去 已加入 make card add card カード作成 追加' }, [
    { demo: { scene: 'game', focus: 'anki', state: 'card' } },
    { demo: { scene: 'game', focus: 'anki', state: 'added' } },
    { demo: { scene: 'game', focus: 'line', state: 'select' } },
    { demo: { scene: 'main', page: 'anki', focus: 'card' } },
  ], {
    zh: ['制卡', '查到想记的词，一键做成 Anki 卡片。', [
      '游戏里点一个词，查词窗上点「Anki」。',
      '按钮变成「已加入」就成功了：卡片带着这句台词，设置里开了的话还有截图和配音。',
      '想整句做卡：拖选整句，再点「Anki」。',
      '加不上：先看「连接 Anki」，再看 Anki 里有没有弹出错误。']],
    en: ['Make a card', 'Found a word worth keeping? One click makes it an Anki card.', [
      'Click a word in the game, then Anki on the look-up card.',
      'The button says added: done. The card carries the line, and a screenshot and the voice if you turned them on.',
      'A whole line as a card: drag across the line, then click Anki.',
      'Nothing added? See Connect Anki, then check Anki for an error message.']],
    ja: ['カードを作る', '覚えたい単語は、ワンクリックで Anki カードに。', [
      'ゲームで単語をクリックし、辞書カードの「Anki」を押します。',
      'ボタンが追加済みに変われば成功。カードには台詞と、設定していればスクショとボイスも付きます。',
      '一文ごとカードにするなら、文をドラッグしてから「Anki」。',
      '追加できないときは「Anki とつなぐ」を見て、Anki にエラーが出ていないか確認します。']],
  }),
  topic('anki-review', 'anki', { seconds: 20, keys: '复习 刷卡 到期 每天 review due daily 復習 期限' }, [
    { ...LEARN('review'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'review', focus: 'card' } },
    { ...LEARN('review'), demo: { scene: 'main', page: 'learning', tab: 'review', focus: 'settings' } },
    { demo: { scene: 'main', page: 'anki', focus: 'study' } },
    { demo: { scene: 'main', page: 'learning', tab: 'review', focus: 'count' } },
  ], {
    zh: ['复习', '每天刷一会儿到期的卡，比一次加很多新卡有用。', [
      '主界面「学习 → 复习」刷今天到期的卡；不开 Anki 也能复习。',
      '右上角「Anki 设置」打开翻面自动播放，听着复习更快。',
      '在 Anki 里复习：点卡组的「学习」，按记得的程度点「重来 / 困难 / 良好 / 简单」。',
      '每天 10 分钟就够，别一次加太多新卡。']],
    en: ['Review', 'A few minutes on the due cards every day beats adding lots of new ones at once.', [
      'Learn → Review in the main window goes through today’s due cards, with or without Anki.',
      'Anki settings at the top right turns on audio when a card flips: reviewing by ear is quicker.',
      'Reviewing in Anki: click Study on the deck and answer Again / Hard / Good / Easy by how well you knew it.',
      'Ten minutes a day is plenty; do not add too many new cards at once.']],
    ja: ['復習', '新しいカードを一度に増やすより、毎日少しずつ期限のカードを。', [
      'メイン画面の「学習 → 復習」で今日のカードを復習します。Anki がなくても大丈夫です。',
      '右上の「Anki 設定」で裏返したとき自動再生をオンにすると、耳で速く復習できます。',
      'Anki で復習するなら、デッキの「勉強する」を押し、覚え具合で「もう一度 / 難しい / 正解 / 簡単」を選びます。',
      '1 日 10 分で十分。新しいカードを一度に入れすぎないこと。']],
  }),

  /* ---------- 学习 ---------- */
  topic('kana', 'study', { seconds: 20, keys: '五十音 假名 平假名 片假名 零基础 kana hiragana katakana beginner 五十音 ひらがな カタカナ' }, [
    { ...LEARN('kana'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'kana', focus: 'grid' } },
    { ...LEARN('kana'), demo: { scene: 'main', page: 'learning', tab: 'kana', focus: 'play' } },
    { demo: { scene: 'game', focus: 'word' } },
  ], {
    zh: ['五十音', '完全零基础？先把假名认全，点读会顺很多。', [
      '「学习 → 五十音」按行学平假名和片假名，每课先看、再听、再练。',
      '练习有选择和输入两种，错的会多出现几次。',
      '认全假名再开始玩，注音就都能读出来了。']],
    en: ['Kana', 'Starting from zero? Learn the kana first and reading gets much easier.', [
      'Learn → Kana teaches hiragana and katakana row by row: look, listen, then practise.',
      'Practice comes as multiple choice or typing, and the ones you miss come back more often.',
      'Once you know the kana, every reading on screen is yours.']],
    ja: ['五十音', 'ゼロからなら、まずかなを覚えると読むのがぐっと楽になります。', [
      '「学習 → 五十音」で、ひらがなとカタカナを行ごとに、見て・聞いて・練習します。',
      '練習は選択式と入力式。間違えた字は多めに出ます。',
      'かなが読めれば、ふりがなはすべて読めます。']],
  }),
  topic('grammar', 'study', { seconds: 20, keys: '语法 文法 课程 水平 JLPT grammar lesson level 文法 レッスン' }, [
    { ...LEARN('grammar'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'grammar', focus: 'level' } },
    { ...LEARN('grammar'), demo: { scene: 'main', page: 'learning', tab: 'grammar', focus: 'card' } },
    { ...LEARN('grammar'), demo: { scene: 'main', page: 'learning', tab: 'grammar', focus: 'stage' } },
  ], {
    zh: ['语法', '课程按难度排好，例句就是你读过的台词。', [
      '「学习 → 语法」先选自己的水平，课程会按难度和目标排好。',
      '例句来自你在游戏里读过的台词，下次遇到一眼认出。',
      '每周学一两课就够，边玩边学最记得住。']],
    en: ['Grammar', 'Lessons in order of difficulty, with lines you have read as examples.', [
      'Learn → Grammar: pick your level first and the lessons line up by difficulty and goal.',
      'The examples are lines you read in your games, so you recognise them next time.',
      'One or two lessons a week is enough; learning while playing sticks best.']],
    ja: ['文法', 'レッスンは難しさ順。例文はあなたが読んだ台詞です。', [
      '「学習 → 文法」でまず自分のレベルを選ぶと、難しさと目標に合わせて並びます。',
      '例文はゲームで読んだ台詞から。次に出てきたらすぐわかります。',
      '週に 1、2 課で十分。遊びながら学ぶのがいちばん残ります。']],
  }),
  topic('words', 'study', { seconds: 20, keys: '单词 词汇 背单词 已掌握 words vocabulary 単語 語彙' }, [
    { ...LEARN('words'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'words', focus: 'list' } },
    { ...LEARN('readwords'), demo: { scene: 'main', page: 'learning', tab: 'readwords', focus: 'list' } },
    { ...LEARN('words'), demo: { scene: 'main', page: 'learning', tab: 'words', focus: 'source' } },
  ], {
    zh: ['单词', '收藏的词、读过的词，都在「学习」里。', [
      '「学习 → 单词」是你收藏的词，可以按游戏筛选、标「已掌握」。',
      '「读过的词」按出现次数排：排在前面又已经会的标「已掌握」，剩下的就是最值得学的。',
      '点一个词，看它在哪部游戏、哪句台词里出现过。']],
    en: ['Words', 'The words you saved and the words you read are under Learn.', [
      'Learn → Words holds your saved words; filter by game and mark the ones you know.',
      'From reading sorts by how often a word appeared: mark the top ones you already know, and what is left is what pays to learn.',
      'Click a word to see which game and which line it came from.']],
    ja: ['単語', '保存した単語も読んだ単語も「学習」にあります。', [
      '「学習 → 単語」は保存した単語。ゲームで絞り込み、「覚えた」を付けられます。',
      '「読んだ語彙」は出てきた回数順。上位で知っている語に「覚えた」を付ければ、残りが学ぶ価値のある語です。',
      '単語を押すと、どのゲームのどの台詞で出たかがわかります。']],
  }),
  topic('sentences', 'study', { seconds: 20, keys: '句子 台词 跟读 朗读 原声 sentences shadowing read aloud 例文 シャドーイング 読み上げ' }, [
    { ...LEARN('sentences'), act: 'click', demo: { scene: 'main', page: 'learning', tab: 'sentences', focus: 'list' } },
    { ...LEARN('sentences'), demo: { scene: 'main', page: 'learning', tab: 'sentences', focus: 'play' } },
    { ...SET('speech'), demo: { scene: 'main', page: 'settings', section: 'speech', focus: 'row' } },
  ], {
    zh: ['句子', '收藏的台词可以听原声、跟着读。', [
      '「学习 → 句子」收着你收藏的台词，句子里的词也能点读。',
      '点 ▶ 听角色原声，跟着读一遍。',
      '没有配音的句子要朗读：先在「设置 → 朗读语音」装语音引擎。']],
    en: ['Sentences', 'Saved lines to listen to in the original voice and read along.', [
      'Learn → Sentences keeps the lines you saved; their words can be clicked too.',
      'Click ▶ for the character’s voice and read along.',
      'For lines without a voice, install the voice engine under Settings → Read-aloud voice.']],
    ja: ['例文', '保存した台詞を原音で聞き、まねして読めます。', [
      '「学習 → 例文」に保存した台詞があり、中の単語もクリックで引けます。',
      '▶ でキャラクターの声を聞き、まねして読みます。',
      'ボイスのない文を読み上げるには、「設定 → 読み上げ音声」で音声エンジンを入れます。']],
  }),
  topic('level', 'study', { seconds: 20, keys: '等级 经验 升级 成就 奖励 level experience xp reward レベル 経験値' }, [
    { route: 'learning', at: ['main [data-tab="statistics"]'], demo: { scene: 'main', page: 'learning', tab: 'statistics', focus: 'chart' } },
    { at: ['[data-top-me]'], demo: { scene: 'main', page: 'learning', tab: 'statistics', focus: 'level' } },
    { demo: { scene: 'main', page: 'learning', tab: 'statistics', focus: 'level', state: 'up' } },
  ], {
    zh: ['等级与经验', '读得越多、学得越多，等级越高。', [
      '读台词、查词、复习、学课程都会记进学习记录；「学习 → 学习统计」看这周读了多少、学了多少。',
      '等级和经验显示在个人主页（顶栏右边的头像）。',
      '第一次学会一个教程也会记一次，教程中心能看到自己学会了几个。']],
    en: ['Level and experience', 'The more you read and learn, the higher your level.', [
      'Reading lines, looking words up, reviewing and lessons all go into your learning record; Learn → Learning statistics shows this week’s reading and study.',
      'Your level and experience are on your profile (the avatar at the right of the top bar).',
      'Learning a tutorial for the first time counts too, and the tutorial list shows how many you have learned.']],
    ja: ['レベルと経験値', 'たくさん読んで学ぶほど、レベルが上がります。', [
      '台詞を読む、辞書を引く、復習、レッスンはすべて学習記録に入ります。「学習 → 学習統計」で今週の量がわかります。',
      'レベルと経験値はプロフィール（上部右のアイコン）に出ます。',
      'チュートリアルを初めて覚えたときも記録され、一覧で覚えた数がわかります。']],
  }),

  /* ---------- 书架 ---------- */
  topic('shelf-search', 'shelf', { seconds: 30, keys: '搜书 找书 小说 轻小说 网文 成为小说家吧 哔哩轻小说 发现 search books novel web novel discover 小説 なろう 発見' }, [
    { route: 'novel', at: ['main [data-nv-search]'], act: 'click', demo: { scene: 'main', page: 'novel', focus: 'discover' } },
    { demo: { scene: 'main', page: 'novel', focus: 'sources', state: 'discover' } },
    { demo: { scene: 'main', page: 'novel', focus: 'add', state: 'discover' } },
    { demo: { scene: 'main', page: 'novel', focus: 'settings', state: 'discover' } },
  ], {
    zh: ['搜书', '书架顶部的搜索框连在线书源一起搜，找到的书加进书架。', [
      '在书架顶部的搜索框输入书名或作者：书架里的书在前，在线书源的结果接在后面。搜索框空着时点它，下拉里能去「发现」逛。',
      '「发现」上面一排是来源：「图书目录」按书名、作者或 ISBN 找书；「成为小说家吧」搜日文网络小说；「哔哩轻小说」用中文书名搜；「我的书库」是你自己的服务器。',
      '结果右边点「加入书架」，读到哪记到哪；两边都有的作品会配成日中对照。',
      '小说家吧连不上：点右上角「书源设置」填代理。']],
    en: ['Find books', 'The search box at the top of the shelf searches online sources too; add what you find to the shelf.', [
      'Type a title or author in the search box at the top of the shelf: your shelf comes first, then online sources. Click it while empty to browse in Discover.',
      'In Discover the row at the top is the sources: Book catalog by title, author or ISBN; Syosetu for Japanese web novels; Linovelib by Chinese title; My libraries is your own server.',
      'Add to shelf beside a result keeps it on your shelf and remembers where you stopped; a work found on both sides is paired Japanese–Chinese.',
      'Syosetu unreachable: set a proxy under Book source settings at the top right.']],
    ja: ['本を探す', '本棚の上の検索欄はオンラインの検索先もまとめて検索し、見つけた本を本棚に入れられます。', [
      '本棚の上の検索欄に書名か著者を入力すると、本棚の本のあとにオンラインの結果が続きます。空の検索欄をクリックすると「発見」へ行けます。',
      '「発見」の上の列が検索先です。「書籍カタログ」は書名・著者・ISBN、「小説家になろう」は日本語の Web 小説、「哔哩軽小説」は中国語の書名、「マイライブラリ」は自分のサーバー。',
      '結果の右の「本棚に追加」で本棚に入り、読んだ位置も記録されます。両方にある作品は日中対訳になります。',
      'なろうにつながらないときは、右上の「書籍ソース設定」でプロキシを。']],
  }),
  topic('shelf-import', 'shelf', { seconds: 30, keys: '导入 加书 本地文件 EPUB PDF TXT CBZ ZIP 监视文件夹 import books files watch folder 読み込む 監視' }, [
    { route: 'novel', at: ['main [data-nv-add]'], act: 'click', demo: { scene: 'main', page: 'novel', focus: 'import' } },
    { demo: { scene: 'main', page: 'novel', focus: 'drop', state: 'import' } },
    { demo: { scene: 'main', page: 'novel', focus: 'watch', state: 'import' } },
  ], {
    zh: ['导入书', '电脑里的电子书、漫画，拖进来就能读。', [
      '书架顶部右边点「导入本地文件」。',
      '把 EPUB、PDF、CBZ、ZIP、TXT 文件或整个文件夹拖进虚线框，直接拖到书架上也行；「选择文件夹」会连子文件夹一起找。列表出来后点「导入」。',
      '同一页点「监视文件夹」选你放书的文件夹，以后放进去的新书会自己出现在书架上。']],
    en: ['Import books', 'E-books and comics on your PC: drag them in and read.', [
      'Click Import files at the top right of the shelf.',
      'Drag EPUB, PDF, CBZ, ZIP or TXT files, or a whole folder, into the dashed box, or straight onto the shelf; Choose folder searches subfolders too. When the list is there, click Import.',
      'Watch folder on the same page: books you later put in that folder appear on the shelf by themselves.']],
    ja: ['本を読み込む', 'PC の電子書籍や漫画は、ドラッグするだけで読めます。', [
      '本棚の上、右の「ファイルを読み込む」をクリック。',
      'EPUB・PDF・CBZ・ZIP・TXT やフォルダーを点線の枠へドラッグ。本棚に直接でも OK。「フォルダーを選ぶ」はサブフォルダーまで探します。一覧が出たら「読み込む」。',
      '同じページの「フォルダーを監視」で本のフォルダーを選ぶと、あとから入れた本も自動で並びます。']],
  }),
  topic('shelf-reader', 'shelf', { seconds: 20, keys: '阅读器 读书 点读 翻页 对照 reader read book page 読書 リーダー' }, [
    { route: 'novel', at: ['main .nv-book', 'main [data-nv-book]', 'main'], demo: { scene: 'main', page: 'reader', focus: 'page' } },
    { demo: { scene: 'main', page: 'reader', focus: 'word', state: 'card' } },
    { demo: { scene: 'main', page: 'reader', focus: 'line', state: 'select' } },
  ], {
    zh: ['阅读器', '读书和游戏里一样能点读、收藏、制卡。', [
      '点书架上的一本书打开。左右键或点页边翻页，读到哪自动记住。',
      '点一个词弹出读音和释义；卡片上能收藏、加进 Anki。',
      '按住拖过一句看整句翻译和拆解。']],
    en: ['The reader', 'Reading works like the game: click to look up, save, make cards.', [
      'Click a book on the shelf to open it. Turn pages with the arrow keys or a click on the margin; your place is kept.',
      'Click a word for its reading and meaning; the card saves it or sends it to Anki.',
      'Drag across a sentence for its translation and breakdown.']],
    ja: ['リーダー', '本でもゲームと同じく、クリックで辞書・保存・カード作成ができます。', [
      '本棚の本をクリックして開きます。矢印キーか余白のクリックでページをめくり、読んだ位置は自動で記録されます。',
      '単語をクリックすると読みと意味。カードから保存や Anki 追加ができます。',
      '一文をドラッグすると、その文の訳と分解が出ます。']],
  }),
  topic('comics', 'shelf', { seconds: 20, keys: '漫画 原图点读 识别 OCR 对白 comic manga balloon 漫画 吹き出し' }, [
    { demo: { scene: 'main', page: 'comic', focus: 'page' } },
    { demo: { scene: 'main', page: 'comic', focus: 'mode' } },
    { demo: { scene: 'main', page: 'comic', focus: 'balloon', state: 'card' } },
  ], {
    zh: ['漫画', '漫画也能直接点对白里的字查词。', [
      'CBZ、ZIP 或一个装着图片的文件夹都能导入成漫画。',
      '打开漫画，把「漫画文字」切到「原图点读」；第一次会让你下载识别模型。',
      '翻到哪页，就直接点那页对白里的字查词。']],
    en: ['Comics', 'Comics too: click the words in the balloons to look them up.', [
      'A CBZ, a ZIP or a folder of images imports as a comic.',
      'Open the comic and switch Comic text to Look up on image; the first time it asks to download the OCR models.',
      'On any page, click the words in the balloons to look them up.']],
    ja: ['漫画', '漫画でも、吹き出しの文字をクリックして辞書が引けます。', [
      'CBZ・ZIP・画像のフォルダーを漫画として読み込めます。',
      '漫画を開き「漫画の文字」を「原画で辞書引き」に切り替えます。初回は認識モデルのダウンロードを求められます。',
      '開いているページの吹き出しの文字を直接クリックして引きます。']],
  }),
  topic('shelf-library', 'shelf', { seconds: 30, keys: '书库 OPDS Komga LANraragi 服务器 在线阅读 library server my library 書庫 サーバー' }, [
    { route: 'novel', at: ['main [data-nv-search]'], act: 'click', demo: { scene: 'main', page: 'novel', focus: 'discover' } },
    { demo: { scene: 'main', page: 'novel', focus: 'connect', state: 'discover' } },
    { demo: { scene: 'main', page: 'novel', focus: 'online', state: 'discover' } },
  ], {
    zh: ['连上自己的书库', '家里服务器上的书，不用拷也能读。', [
      '点书架顶部的搜索框，在下拉里选「我的书库」，再点「管理连接」。',
      '协议选 OPDS、Komga 或 LANraragi，填服务器网址和账号，点「测试连接」，通了再点「添加连接」。',
      '每本书有两个按钮：「在线阅读」不下载直接读；「加入书架」下载到本机，离线也能读。']],
    en: ['Connect your own library', 'Books on your home server, readable without copying them.', [
      'Click the search box at the top of the shelf, pick My libraries in the list, then click Manage connections.',
      'Choose OPDS, Komga or LANraragi, enter the server address and account, click Test connection and then Add connection.',
      'Each book has two buttons: Read online reads it without downloading; Add to shelf downloads it so it can be read offline.']],
    ja: ['自分の書庫につなぐ', '家のサーバーにある本を、コピーせずに読めます。', [
      '本棚の上の検索欄をクリックし、一覧から「マイライブラリ」を選んで「接続を管理」をクリック。',
      'プロトコルは OPDS・Komga・LANraragi から選び、アドレスとアカウントを入れて「接続テスト」、通ったら「接続を追加」。',
      '本ごとに 2 つのボタン。「オンラインで読む」はダウンロードせずに読み、「本棚に追加」はこの PC に入れてオフラインでも読めます。']],
  }),

  /* ---------- 缺日文数据 ---------- */
  topic('no-japanese', 'japanese', { seconds: 30, keys: '没有日文 缺日文 生肉 日化 日文补丁 日文启动器 没有日文选项 恢复日文原版 汉化版 中文版 一键获取 no japanese chinese release original 日本語がない 原版 中国語版' }, [
    { demo: { scene: 'main', page: 'detail', focus: 'japanese', state: 'missing' } },
    { demo: { scene: 'main', page: 'detail', focus: 'fetch', state: 'missing' } },
    { demo: { scene: 'main', page: 'detail', focus: 'import', state: 'missing' } },
    { route: 'tools', at: ['main [data-tool="0"]', 'main .tool-card'], demo: { scene: 'main', page: 'tools', focus: 'tool' } },
    { demo: { scene: 'main', page: 'detail', focus: 'japanese' } },
  ], {
    zh: ['缺日文数据怎么办', '装的是汉化版或中文版，里面没有日文：MeguLit 要日文原文才能注音和查词。', [
      '作品页提示没有日文时，看「日文原版」那一块，它会写这部作品还缺什么、去哪找。',
      '点「一键获取」：MeguLit 去找这部作品的日文原版或日文化补丁，下载后自动部署；原来的文件先备份，随时能还原。',
      '手上已经有日文原版：点「从日文原版导入」，选原版的程序、压缩包或文件夹。',
      '汉化版里还留着日文数据：「工具 → 换成日文」。',
      '实在找不到：QQ 群文件《反馈及游戏找寻用.docx》里有找资源的方法。']],
    en: ['No Japanese text in the game', 'A translated or Chinese release has no Japanese inside, and MeguLit needs the Japanese to add furigana and look-ups.', [
      'When the game page says Japanese is missing, look at the Japanese original block: it says what is missing and where to find it.',
      'Click the one-click fetch: MeguLit looks for the Japanese release or a Japanese patch for this work and puts it in place; your files are backed up first and can be restored.',
      'Already have the Japanese release? Import from the Japanese original and choose its program, archive or folder.',
      'A translated release that still holds the Japanese data: Tools → Switch to Japanese.',
      'Still nothing: the QQ group files have a guide to finding releases.']],
    ja: ['日本語データがないとき', '中国語版や翻訳版には日本語が入っていません。MeguLit がふりがなや辞書を付けるには日本語の原文が必要です。', [
      '作品ページに日本語がないと出たら「日本語版」の欄を見てください。何が足りないか、どこで探せるかが書いてあります。',
      'ワンクリック取得を押すと、MeguLit がこの作品の日本語版や日本語化パッチを探して配置します。元のファイルは先にバックアップされ、いつでも戻せます。',
      '日本語版を持っているなら「日本語版から取り込む」で、そのプログラム・圧縮ファイル・フォルダーを選びます。',
      '中国語版に日本語データが残っているなら「ツール → 日本語版へ」。',
      'それでも見つからなければ、QQ グループのファイルに探し方の資料があります。']],
  }),

  /* ---------- 常见问题 ---------- */
  topic('no-text', 'trouble', { seconds: 30, keys: '没有字 没字 不显示 不出来 阅读层没反应 阅读层不出来 阅览层不显示 点读层 没反应 无响应 用不了 不行 no text nothing shows overlay missing 文字が出ない 表示されない 反応しない' }, [
    { route: 'library', at: ['#library-results'], demo: { scene: 'main', page: 'detail', focus: 'launch' } },
    { demo: { scene: 'game', focus: 'line', state: 'title' } },
    { demo: { scene: 'game', focus: 'key', key: 'bind', state: 'unbound' } },
    { demo: { scene: 'game', focus: 'sync', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'key', key: 'cover', state: 'original' } },
    { at: ['[data-top-guide]'], demo: { scene: 'main', page: 'feedback', focus: 'request' } },
  ], {
    zh: ['没有字', '游戏开了，MeguLit 的字没出来。按顺序查：', [
      '确认是从 MeguLit 作品页点「启动游戏」开的，不是直接双击 exe。',
      '推进几句对话：标题画面和菜单里本来就没有台词。',
      '屏幕上没有小胶囊：MeguLit 没接上窗口。点一下游戏，再按 {bind}。',
      '有胶囊没字：按 {menu} →「校准」，点「校准当前句」，再推进几句。',
      '刚按过 {cover}？再按一次，把 MeguLit 的字叫回来。',
      '还是不行：这部游戏可能还没适配，在顶栏「教程 → 想玩的游戏」提交名字，或用「反馈」发日志。']],
    en: ['No text', 'The game runs but MeguLit’s text does not show. Check in this order:', [
      'Make sure the game was started with Launch game on its MeguLit page, not by double-clicking the .exe.',
      'Play a few lines of dialogue: title screens and menus have no lines.',
      'No capsule on screen: MeguLit did not attach. Click the game once, then press {bind}.',
      'Capsule but no text: {menu} → Calibration → Calibrate current line, then play a few lines.',
      'Pressed {cover} a moment ago? Press it once more to bring MeguLit’s text back.',
      'Still nothing: the game may not be supported yet. Send its name under Tutorial → Request a game in the top bar, or send logs with Report.']],
    ja: ['文字が出ない', 'ゲームは動くのに MeguLit の文字が出ないとき、順に確認します。', [
      'MeguLit の作品ページの「ゲームを起動」から起動したか確認。exe を直接ダブルクリックしていませんか。',
      '会話を数行進めます。タイトル画面やメニューには台詞がありません。',
      'カプセルが出ていない：ウィンドウにつながっていません。ゲームを一度クリックして {bind} を。',
      'カプセルはあるのに文字がない：{menu} →「調整」→「現在の文を調整」を押し、数行進めます。',
      'さっき {cover} を押しませんでしたか。もう一度押すと MeguLit の文字が戻ります。',
      'それでもだめなら未対応かもしれません。上部「チュートリアル → 遊びたいゲーム」で名前を送るか、「不具合報告」でログを送ってください。']],
  }),
  topic('overlap', 'trouble', { seconds: 20, where: 'game', game: 'sync', keys: '字重叠 重叠 两层字 双层 叠在一起 挡住 闪烁 双译 overlap double text flicker 重なる 二重 ちらつき' }, [
    { demo: { scene: 'game', focus: 'line', state: 'overlap' } },
    { demo: { scene: 'game', focus: 'sync', tab: 'calibrate', state: 'menu' } },
    { demo: { scene: 'game', focus: 'line', state: 'drag' } },
    { demo: { scene: 'game', focus: 'key', key: 'cover', state: 'original' } },
    { at: ['[data-top-feedback]'], demo: { scene: 'main', page: 'feedback', focus: 'extract' } },
  ], {
    zh: ['字重叠', 'MeguLit 的字和游戏原文叠在一起，或者同一句出现两遍。', [
      '两层字叠在一起，多半是游戏原文没藏住或位置没对上。',
      '按 {menu} →「校准」，点「校准当前句」，再推进几句。',
      '还偏：「拖动文本框」挪到原文位置，或调 X / Y / 宽度，再「保存本作品设置」。',
      '只想暂时看原版画面：按 {cover}。',
      '回滚后译文堆叠、一句出现两遍、画面闪：推进一句通常就好；经常出现就录一段屏，用「反馈」发日志。']],
    en: ['Text overlaps', 'MeguLit’s text sits on the game’s own, or the same line shows twice.', [
      'Two layers on top of each other usually means the game’s text was not hidden or the position is off.',
      '{menu} → Calibration → Calibrate current line, then play a few lines.',
      'Still off: Drag text box onto the original, or adjust X / Y / width, then save it for this game.',
      'Just want the original screen for a moment: press {cover}.',
      'Translations piling up after a rollback, a line twice, flicker: the next line usually clears it; if it keeps happening, record the screen and send logs with Report.']],
    ja: ['文字が重なる', 'MeguLit の文字がゲームの原文と重なる、同じ文が 2 回出るとき。', [
      '二重に重なるのは、たいてい原文が隠れていないか、位置が合っていないためです。',
      '{menu} →「調整」→「現在の文を調整」を押し、数行進めます。',
      'まだずれるなら「テキスト枠をドラッグ」で原文の位置へ。X / Y / 幅を整えて、この作品に保存します。',
      '一時的に元の画面を見たいだけなら {cover} を。',
      '巻き戻し後に訳が重なる、1 文が 2 回出る、画面がちらつく：たいてい次の文で直ります。頻繁なら画面を録画して「不具合報告」でログを送ってください。']],
  }),
  topic('black-screen', 'trouble', { seconds: 30, keys: '黑屏 打不开 闪退 白屏 卡住 卡死 崩 转区 Locale Emulator 乱码 black screen crash won’t start 黒い画面 起動しない 落ちる 文字化け' }, [
    { demo: { scene: 'game', focus: 'window', state: 'black' } },
    { demo: { scene: 'game', focus: 'window', state: 'locale' } },
    { demo: { scene: 'game', focus: 'key', key: 'fullscreen', state: 'black' } },
    { demo: { scene: 'main', page: 'detail', focus: 'japanese' } },
    { at: ['[data-top-feedback]'], demo: { scene: 'main', page: 'feedback', focus: 'extract' } },
  ], {
    zh: ['游戏黑屏或打不开', '黑屏、闪退、卡在启动：先分清是游戏本身还是 MeguLit。', [
      '关掉 MeguLit，直接开游戏试一次：也黑屏或闪退，就是游戏本身缺运行库或文件不全。',
      '日文游戏要日文环境：MeguLit 启动时会自动转区（Locale Emulator），第一次会自动下载；下载失败检查网络后再点一次「启动游戏」。乱码也是这个原因。',
      '全屏黑屏：先在游戏设置里改成窗口模式（不少游戏按 Alt+Enter），开起来再切回全屏。',
      '换成日文原版后黑屏：MeguLit 会自动改回原样；仍不行，到作品页「日文原版」里还原。',
      '还是不行：用「反馈」提取日志，发到群里。']],
    en: ['Black screen or the game will not start', 'Black screen, a crash, stuck at start-up: first tell the game apart from MeguLit.', [
      'Close MeguLit and start the game directly: if it is black or crashes too, the game itself is missing a runtime or files.',
      'Japanese games need a Japanese locale: MeguLit applies Locale Emulator at launch and downloads it the first time; if that fails, check your connection and click Launch game again. Garbled text has the same cause.',
      'Black in full screen: switch the game to windowed mode in its settings (many games use Alt+Enter), then back to full screen once it runs.',
      'Black after switching to the Japanese release: MeguLit puts it back by itself; if not, restore it in the Japanese original block of the game page.',
      'Still stuck: extract the logs with Report and send them to the group.']],
    ja: ['ゲームが黒い画面・起動しない', '黒い画面、落ちる、起動で止まる：まずゲーム自体か MeguLit かを切り分けます。', [
      'MeguLit を閉じてゲームを直接起動してみます。それでも黒い・落ちるなら、ゲーム自体のランタイムやファイル不足です。',
      '日本語ゲームには日本語環境が必要です。MeguLit は起動時に Locale Emulator を自動で使い、初回はダウンロードします。失敗したらネットを確認してもう一度「ゲームを起動」。文字化けも同じ原因です。',
      '全画面で黒いなら、ゲームの設定でウィンドウモードに（多くは Alt+Enter）。起動できてから全画面に戻します。',
      '日本語版に切り替えたら黒くなった：MeguLit が自動で元に戻します。戻らなければ作品ページの「日本語版」から復元を。',
      'それでもだめなら「不具合報告」でログを取り出し、グループに送ってください。']],
  }),
  topic('fullscreen-ime', 'trouble', { seconds: 20, keys: '全屏 输入法 打不了中文 打不出中文 组字 提示词 fullscreen IME input method typing 全画面 IME 入力' }, [
    { demo: { scene: 'game', focus: 'input', state: 'menu' } },
    { demo: { scene: 'game', focus: 'input', state: 'paste' } },
    { demo: { scene: 'game', focus: 'key', key: 'fullscreen', state: 'windowed' } },
  ], {
    zh: ['全屏时输入法打不出中文', '全屏游戏上，菜单里的文本框打不出中文（输入法组不了字），英文和粘贴可以。', [
      '这是全屏游戏占着键盘焦点，为了不让游戏失焦最小化，MeguLit 不去抢它。',
      '在别处打好字，按 Ctrl+V 粘贴进去。',
      '或者把游戏切成窗口模式（游戏设置里，或不少游戏按 Alt+Enter），窗口模式下输入法正常。']],
    en: ['No IME typing in full screen', 'Over a full-screen game the menu’s text boxes take English and pasting, but the input method cannot compose.', [
      'The full-screen game holds the keyboard focus, and MeguLit leaves it there so the game does not lose focus and minimise.',
      'Type the text somewhere else and paste it with Ctrl+V.',
      'Or switch the game to windowed mode (in its settings, or Alt+Enter in many games): the input method works there.']],
    ja: ['全画面で IME が使えない', '全画面のゲームでは、メニューの入力欄で英字と貼り付けはできても、IME で変換できません。', [
      '全画面のゲームがキーボードのフォーカスを持っているためです。ゲームがフォーカスを失って最小化しないよう、MeguLit は奪いません。',
      'ほかの場所で入力し、Ctrl+V で貼り付けます。',
      'またはゲームをウィンドウモードに（ゲームの設定か、多くは Alt+Enter）。ウィンドウなら IME が使えます。']],
  }),
  topic('hotkey-conflict', 'trouble', { seconds: 20, keys: '热键 快捷键 冲突 回到标题 繁中 改键 鼠标侧键 hotkey shortcut conflict ホットキー 衝突' }, [
    { demo: { scene: 'game', focus: 'key', key: 'menu', state: 'conflict' } },
    { ...SET('hotkeys'), act: 'click', demo: { scene: 'main', page: 'settings', section: 'hotkeys', focus: 'row' } },
    { demo: { scene: 'game', focus: 'tab', tab: 'hotkeys', state: 'menu' } },
  ], {
    zh: ['热键和游戏冲突', '按 {menu} 游戏也有反应（回到标题、切成繁中），就换一个键。', [
      '有的游戏自己也用 {menu} 这类组合键。',
      '「设置 → 热键」点要改的那一项，按新的组合键；也能绑到鼠标侧键。',
      '游戏里也能改：菜单的「热键」页。']],
    en: ['Hotkeys clash with the game', 'The game reacts to {menu} too (back to the title, a language switch): pick another key.', [
      'Some games use combinations like {menu} themselves.',
      'In Settings → Hotkeys click the one to change and press the new combination; a mouse side button works too.',
      'Also in the game: the menu’s Hotkeys page.']],
    ja: ['ホットキーがゲームとぶつかる', '{menu} でゲームまで反応する（タイトルに戻る、言語が変わる）なら、別のキーに。', [
      '{menu} のような組み合わせをゲーム自身が使っていることがあります。',
      '「設定 → ホットキー」で変えたい項目を押し、新しい組み合わせを押します。マウスのサイドボタンも使えます。',
      'ゲーム内でもメニューの「ホットキー」ページで変えられます。']],
  }),

  /* ---------- 反馈 ---------- */
  topic('feedback-log', 'feedback', { seconds: 30, keys: '反馈 日志 日志在哪 发日志 导日志 提取日志 发日制 报错 报bug 修 log logs report bug feedback ログ 不具合 報告' }, [
    { at: ['[data-top-feedback]'], act: 'click', demo: { scene: 'main', page: 'feedback', focus: 'top' } },
    { at: ['dialog[open]'], text: L('提取日志', 'Extract logs', 'ログを取り出す'), demo: { scene: 'main', page: 'feedback', focus: 'extract' } },
    { demo: { scene: 'main', page: 'feedback', focus: 'zip', state: 'saved' } },
    { demo: { scene: 'main', page: 'feedback', focus: 'chat', state: 'saved' } },
    { at: ['dialog[open]'], demo: { scene: 'main', page: 'feedback', focus: 'upload' } },
  ], {
    zh: ['提取日志，发到群里', '遇到问题，把日志带上，作者才能查到原因。', [
      '点顶栏「反馈」。',
      '点左下角「提取日志」，写一句遇到的问题，点「提取」。上面不用填，「上传」也不用点。',
      '桌面上会多一个「MeguLit日志_….zip」；点「打开所在文件夹」能直接找到它。',
      '在 QQ 群里发：哪部游戏、哪一步出了问题、截图，再把 zip 发上去。',
      '不在群里：在「反馈」里写清楚原因，直接点「上传」，日志会一起发给作者。']],
    en: ['Extract logs and send them to the group', 'With the logs attached, the cause of a problem can actually be found.', [
      'Click Report in the top bar.',
      'Click Extract logs at the bottom left, write one line about the problem and click Extract. Leave the form above empty; no need to upload.',
      'A MeguLit log zip appears on your desktop; Open folder takes you straight to it.',
      'In the QQ group send: which game, which step went wrong, a screenshot, then the zip.',
      'Not in the group? Write what happened in Report and click Upload: the logs go to the author with it.']],
    ja: ['ログを取り出してグループに送る', 'ログがあれば、原因を突き止められます。', [
      '上部の「不具合報告」をクリック。',
      '左下の「ログを取り出す」を押し、問題をひとこと書いて取り出します。上の欄は空でよく、送信も不要です。',
      'デスクトップに MeguLit のログ zip ができます。「フォルダーを開く」ですぐ見つかります。',
      'QQ グループに、どのゲームのどこで困ったか、スクショ、それから zip を送ります。',
      'グループにいないなら「不具合報告」に内容を書いて「送信」。ログも一緒に作者へ届きます。']],
  }),
  topic('request-game', 'feedback', { seconds: 20, keys: '想玩 求适配 申请适配 适配 没适配 不支持 request game support 対応 リクエスト' }, [
    { at: ['[data-top-guide]'], demo: { scene: 'main', page: 'feedback', focus: 'request' } },
    { demo: { scene: 'main', page: 'feedback', focus: 'request', state: 'typed' } },
    { demo: { scene: 'main', page: 'library', focus: 'card', state: 'added' } },
  ], {
    zh: ['想玩的游戏还没适配', '把名字交上来，快的话半天，最晚一周内支持。', [
      '顶栏「教程」→「想玩的游戏」。',
      '写完整的游戏名：日文原名或 Steam、DLsite 商店里的名字，不要写缩写，点「提交」。',
      '支持之后，更新日志里会写；重新启动游戏就能用。']],
    en: ['A game you want is not supported yet', 'Send its name: often half a day, a week at most.', [
      'Tutorial in the top bar → Request a game.',
      'Write the full title, the original Japanese or the Steam or DLsite store name, no abbreviations, and click Submit.',
      'Once it is supported the update notes say so; start the game again and it works.']],
    ja: ['遊びたいゲームが未対応', '名前を送れば、早ければ半日、遅くとも一週間で対応します。', [
      '上部「チュートリアル」→「遊びたいゲーム」。',
      '正式なタイトル（日本語の原題か Steam・DLsite の表記）を略さずに書いて「送信」。',
      '対応したら更新履歴に載ります。ゲームを起動し直せば使えます。']],
  }),
];

const BY_ID = new Map(TOPICS.map(t => [t.id, t]));
export const topicById = id => BY_ID.get(String(id || '')) || null;
export const words = locale => WORDS[locale] || WORDS.zh;

/* a topic's words in one language: title, summary and steps (hotkeys still as {menu} …) */
export function topicText(t, locale) {
  const [title, summary, steps] = (t && (t.text[locale] || t.text.zh)) || ['', '', []];
  return { title, summary, steps };
}

/* the steps of a topic as the tour and the demo use them: text plus where / what to show */
export function topicSteps(t, locale) {
  const { steps } = topicText(t, locale);
  return steps.map((text, i) => ({ index: i, text, ...(t.steps[i] || {}) }));
}

/* the label of a step's control in the interface language */
export const stepLabel = (step, locale) => step?.text ? (step.text[locale] || step.text.zh || '') : '';

/* search: every word of the query has to be in the topic (title, summary, steps, its search words, its group), any language,
   case and full / half width ignored; titles weigh more so 「Anki」 lists the Anki topics first */
const fold = s => String(s || '').normalize('NFKC').toLowerCase();
export function searchTopics(query, locale = 'zh') {
  const q = fold(query).split(/[\s,，、。]+/).filter(Boolean);
  if (!q.length) return TOPICS.slice();
  const scored = [];
  for (const t of TOPICS) {
    const own = topicText(t, locale), group = words(locale).groups[t.group] || '';
    const title = fold(own.title), body = fold([own.summary, ...own.steps, group].join(' '));
    const rest = fold([t.keys, ...LOCALES.filter(l => l !== locale).flatMap(l => { const x = topicText(t, l); return [x.title, x.summary]; })].join(' '));
    let score = 0, ok = true;
    for (const w of q) {
      if (title.includes(w)) score += 6; else if (fold(t.keys).includes(w)) score += 4; else if (body.includes(w)) score += 2; else if (rest.includes(w)) score += 1; else { ok = false; break; }
    }
    if (ok) scored.push([score, t]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}
