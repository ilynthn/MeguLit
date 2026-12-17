# MeguLit 版本记录

[简体中文](#最近更新) · [English](#recent-updates) · [日本語](#最近の更新) · [Releases](https://github.com/ilynthn/MeguLit/releases)

2026-12-17 归档至 1.4.45，后续版本见 [Releases](https://github.com/ilynthn/MeguLit/releases)

## 最近更新

### 1.4.45

- 第一次打开库可以来回预览新旧布局，选好再保存。以后也能在「更多」或设置里切换
- 同时搜索游戏、小说和漫画，按作品查看封面和来源。点左上角「主页」回到最近打开的作品和封面墙
- 详情页按公开作品号匹配标题标志，下载页显示匹配到的正式标题和横幅。书本模式下整页插图沿用纸色和书脊
- 学习记录和等级成长移到个人主页，语法课程用文字标出下一课和学习目标

### 1.4.44

- 从这一版开始同时提供 macOS 版（Apple 芯片、Intel），和 Windows 11 / 10 版一起发布
- ダンガンロンパ（弹丸论破）一、二代 PC 版和沙耶の唄（沙耶之歌）旧版：游戏不再画日文正文，阅读层在原位置画日文、注音和译文
- 标题栏新增学习模式总开关，关掉后只当游戏管理器和启动器；可以按作品选学习语言，英文、韩文、中文台词也能点读和制卡
- 游戏库和书架合成一个作品库，筛选改成搜索框下的小卡；书架按书名和作者配对中日版本

### 1.4.43

- 「换成日文」能认出汉化补丁留在游戏目录里的日文原版（备份文件夹、改名备份、还原包），一键放回，随时可以还原
- 作品页确认没有日文时，一键找日文原版（生肉）换进游戏，换完删掉下载包
- 外部网站窗口新增聚合搜索，下载站结果标出生肉 / 熟肉；作品页引擎可以点开看「引擎百科」
- 修好真红小站生肉下载；游戏库合集和单个游戏封面统一大小

### 1.4.42

- 阅读层字号跟着游戏画面的大小走，译文不再盖住游戏下方的操作栏
- 原声匹配更准：AdvHD 新版语音包能读了，保存的句子能对上 AdvHD、YU-RIS 的原声，RealLive 同一句话在不同场景里不再串音
- ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）、うみねこのなく頃に（海猫鸣泣之时）EP1：姓名、注音和选项直接取自剧本
- 首页右下角的封面按窗口宽度放满一行；作品页按钮行不再排乱

### 1.4.41

- 扫描游戏库时，设置页能照常切换、顶栏能点，「游戏内面板」的预览不再消失：扫描挪到了后台线程
- 穢翼のユースティア（秽翼的尤斯蒂娅）从回想退出后，阅读层正文不再变成字体名「ＭＳ 明朝」；回想打开时阅读层先让开
- NScripter 游戏选「阅读窗口」时重新隐藏游戏原文
- Artemis 的旧开关只对原本适用的游戏生效，不再影响其他 Artemis 游戏

### 1.4.40

**游戏库和找游戏**

- 同系列的作品按 VNDB 的关联自动归成一个合集，合集名就是系列名
- 引擎识别改成看程序、封包头和剧本资源，网页外壳和补丁不会再被认错
- 游戏库新增「外部网站 / NAS / 网盘」入口：粘贴网址、网盘分享链接或 NAS 地址，MeguLit 自己认是什么；常用下载站有现成的按钮
- 所有下载集中在一个下载面板里，能看进度、暂停、继续、取消
- 游戏里没有日文数据时，详情页写明该去哪找，并有「自动获取日文数据」按钮；还没适配的游戏会直接说明

**书架**

- 书源和漫画放在一个搜索框里搜，搜到就能导入
- 接入公开的日文书源和网文中转，压缩包（ZIP、CBZ、RAR、7Z 等）不用解压直接读

**教程、等级和工具**

- 新的教程中心：每个页面右上角的「?」随时打开这一页的讲解，第一次进入新页面会问要不要看 30 秒引导
- 等级合成一条成长线：首页、学习页、语法页和个人主页显示同一个等级，复习、查词、读书、上课都记经验
- 工具页重做：按「修复游戏」「清理与空间」等用途分组，每张卡写清做什么、会动哪些东西、能不能撤销；新增清理缓存
- 反馈窗口重做；匿名故障统计默认开启，只上报出错的阶段，可以在设置里关掉

**界面**

- 浅色主题逐页修过，按钮统一
- 设置页加了取色、撤销、按游戏单独设置和预览布局；Anki 设置改成白话说明；本地模型先选运行环境再选模型
- 窄窗口下设置页的 API 地址、模型名称、密钥改成上下排列

**读游戏**

- Unity、Artemis x86、TyranoScript V4 的选项或回想文字可以由阅读层在原位显示
- 部分游戏可以分别开关正文、名字、选项、回想的原位显示（新开关默认关）；部分 CMVS、YU-RIS、Majiro 游戏的回想能逐行点读
- 能读 CatSystem2 和 AdvHD 的消息框，接入 LiveMaker、AIR；DDSystem、WOLF、WebGAL 的剧本读得更全
- 修了读档后丢句、绑错进程，以及阅读层准备好之前的一段空白

<details>
<summary><b>1.4.27 – 1.4.39</b></summary>

<br>

**1.4.39**

- 全屏游戏里 Alt+T 的提示词、API 密钥等输入框能打字和粘贴了
- 游戏详情页新增「游戏设置 · 原位显示」：按引擎打开名字牌、选项、回想由 MeguLit 在原位画，不用改文件
- 大模型翻译时，同一角色在名字牌、别名、片假名写法下都用档案里的固定译名
- 同一作品的 Steam 版、汉化版、零售版不再串用游戏设置；新手引导在高缩放屏幕上不再卡住

**1.4.38**

- 更多引擎能把名字牌、选项、回想交给 MeguLit 在原位画：KiriKiri、YU-RIS、CMVS、Softpal、Majiro、NScripter、RealLive、SiglusEngine、Artemis、Unity、RPG Maker MV/MZ、TyranoScript（默认关，在游戏设置里打开）
- yuzu 模拟器上的 NS 游戏可以各自进游戏库、直接启动
- 网文中日对照重做，逐句对上；可以导入自己手上的汉化（TXT / EPUB / DOCX / 网页另存）；漫画日文版和汉化版逐页对照
- 2000 部游戏时首页从 3 秒降到 0.5 秒；修了 Fate/stay night REMASTERED（命运之夜 重制版）民间汉化版「切换到日文」换错程序

**1.4.37**

- 设置整体重新设计：按用途分成六组，每页顶上一句话说明管什么；搜索结果标出位置
- 看不出效果的设置都加了即时预览：配色、字体、主页背景、特效、试译、阅读框位置、Anki 卡片、语速音量
- 翻译页改成引擎卡片（免费 / 自带密钥 / 本地模型）；个人主页改成独立页面
- 素晴らしき日々 ～不連続存在～（素晴之日）片头独白重新有阅读层和译文

**1.4.36**

- 修了部分电脑上首页打不开、提示「WebView2 · 0x800700AA」
- 游戏解包缓存超过 2 GB 自动清理最久没玩的；阅读层的换行宽度重新生效

**1.4.35**

- 设置各页改成分组排法，常用的在前，次要的收进「高级」
- 無職転生 - 異世界行ったら本気だす -（无职转生）等网文能配上哔哩轻小说的中文版，插图跟着显示

**1.4.34**

- 书架重做：「加书」「发现」入口和常驻搜索框；本地、联网和自建来源一起搜，同一部作品按卷归组；下载管理器集中暂停、继续、重试
- 网文阅读页做成书：真实书本 / 瀑布流 / 普通文档三种模式，竖排横排，10 套阅读主题
- 书籍详情页：镭射互动卡封面，中文、日文、英文读者社区的评分和短评
- 所有弹窗统一成圆角毛玻璃；阅读层按剧本里对话框的位置和字号排版；新增「回到原文位置」（Alt+B）
- WHITE ALBUM2（白色相簿2）原文重新能藏住；ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）按 Alt+T 不再回到标题

**1.4.33**

- 个人主页资料卡直接在卡片上改：点背景换图、点签名写字、点「＋」加最喜欢的游戏
- 游戏库工具栏加了「我的网盘 / NAS」，下载有进度条，可暂停继续
- Alt+T 菜单第一次打开更快；新适配 ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）

**1.4.32**

- 个人主页改成资料卡，可以放自己的背景图；在排行榜、交流区点别人头像能看对方公开的资料卡
- 登录用户默认公开读过的游戏和资料卡，升级后提示一次，可以在「共享与隐私」里关掉

**1.4.31**

- 游戏库筛选：品牌、类型、题材、时长、年代、游玩状态、是否已适配、引擎、有没有中文
- 游戏库和书架能连自己的 NAS、网站和自建书库（Alist、WebDAV、局域网共享、OPDS、Komga、LANraragi），搜索、下载回本地
- 进游戏的新手引导加到 16 步；主界面「教程」分成三章，配真实截图
- 整个文件夹拖进书架就能导入

**1.4.30**

- 指针停在点读框、胶囊、Alt+T 菜单、对话记录上时，滚轮、点击和按键不再推进游戏
- 没有封面的书用程序画的布面精装封面；漫画点读框不再盖住正在查的对白

**1.4.29**

- 「文库」改名「书架」，小说和漫画都在这里，按类型、题材、连载状态筛选
- 书架、漫画、日报的点读框换成和 Alt+T 同一张
- 漫画识字改用漫画专用的开源模型，竖排多列按顺序成句，下载体积从 606 MB 降到 278 MB

**1.4.28**

- ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）：补上 1.4.27 漏带的 Unity 文本插件，原文能正常隐藏

**1.4.27**

- 二十多个引擎改成按剧本指令读台词、说话人、语音、注音和选项
- 新适配和修复：ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）全章节、魔法少女ノ魔女裁判（魔法少女的魔女审判）、星空鉄道とシロの旅（星空列车与白的旅行）、制服カノジョ3（制服女友3）等
- 日文字号固定，默认字体 Noto Sans JP / Noto Sans SC 随包自带
- 游戏档案：每部作品一份角色表和术语表，大模型翻译时角色译名前后一致
- PDF 和漫画也能点读；新增 Windows 安装程序和国内下载镜像

</details>

更早的更新见 [Releases](https://github.com/ilynthn/MeguLit/releases)

## Recent updates

**1.4.45**

- Preview both library layouts before choosing one. Switch again from More or Settings
- Search games, novels and comics together, with covers and sources grouped by work. Use Home in the sidebar to return to recent items and the cover grid
- Work details can fetch logos by public ID. Downloads show matched titles and banners. Full-page illustrations in book mode follow the paper and spine
- Find your activity and level progress on your profile. Grammar stages now label the next lesson and learning goals

**1.4.44**

- macOS builds (Apple silicon and Intel) now ship alongside Windows 11 / 10, starting with this release
- Danganronpa 1 and 2 (PC) and the older release of The Song of Saya: the game stops drawing the Japanese text and the reader draws Japanese, furigana and translation in its place
- A learning-mode switch in the title bar turns MeguLit into a plain game manager and launcher; pick a study language per game, so English, Korean and Chinese lines get lookup and cards too
- Games and books are one library, with a compact filter card under the search box; the bookshelf pairs Chinese and Japanese editions by title and author

**1.4.43**

- Switch to Japanese finds the Japanese originals a translation patch left in the game folder (backup folder, renamed copies, restore packs) and puts them back, with undo
- When a game has no Japanese script, one click fetches the Japanese release and swaps it in, then deletes the download
- Aggregate search in the external sites window, raw / translated tags on download results, and an engine wiki on the game page
- shinnku raw downloads work again; collection and single-game covers are the same size

**1.4.42**

- The reader font follows the size of the game picture, so translations no longer cover the control bar
- Better voice matching: newer AdvHD voice packs, saved lines in AdvHD and YU-RIS, and no more mixed-up recordings for repeated lines in RealLive
- Higurashi no Naku Koro ni Hou and Umineko no Naku Koro ni EP1: names, furigana and choices come straight from the script
- The home page cover row fills the window width; the game page button row is back in place

**1.4.41**

- While the game library scans, Settings pages switch, the top bar responds and the in-game panel preview stays: the scan now runs on a background thread
- Aiyoku no Eustia: the reader text no longer turns into the font name 「ＭＳ 明朝」 after the backlog, and the reader steps aside while the backlog is open
- NScripter games hide the original text again in reader-window mode
- The old Artemis switch applies only to the games it was meant for

**1.4.40**

- **Game library**: works in the same series are grouped into a collection named after the series (from VNDB relations). Engine detection looks at the program, archive headers and script resources, so web shells and patches are no longer misread
- **Getting games**: a new "External sites / NAS / cloud" entry (paste a URL, share link or NAS address; common download sites have ready-made buttons) and one download panel with progress, pause, resume and cancel. When a game has no Japanese data, its detail page says where to find it and offers "Fetch Japanese data automatically"; games not adapted yet say so
- **Bookshelf**: one search for book sources and manga, public Japanese book sources and a web-novel relay, and archives read without unpacking
- **Tutorial center and page tours**: the "?" in the top right of each page explains that page, and a new page offers a 30-second tour the first time
- **One level track**: Home, Learning, Grammar and the profile show the same level, and every learning action earns experience
- **Tools page** rebuilt and grouped by purpose, with a new cache cleaner; a rebuilt feedback window
- **Interface**: the light theme was fixed page by page; Settings gained a colour picker, undo, per-game settings and preview layouts
- **Reading games**: choices or backlog drawn in place for Unity, Artemis x86 and TyranoScript V4; CatSystem2 and AdvHD message boxes, LiveMaker and AIR; fixes for lost lines after loading a save

<details>
<summary><b>1.4.27 – 1.4.39</b></summary>

<br>

- **1.4.39**: Alt+T text fields (custom prompt, API key) can be typed into over full-screen games; "Game settings · Draw in place" on the game detail page; character names keep the profile's translation with language models; releases of the same title no longer share settings
- **1.4.38**: more engines let MeguLit draw name plates, choices and backlog in place (off by default, per game); yuzu Switch games in the library; web-novel pairing rebuilt, with your own translations importable; manga compared page by page with its translation; Home opens in 0.5 s with 2000 games
- **1.4.37**: Settings redesigned and grouped by purpose, with live previews; translation engine cards with a test translation; the profile became its own page
- **1.4.36**: fixes the home page failing to open on some PCs (WebView2 · 0x800700AA); the unpack cache is cleaned above 2 GB
- **1.4.35**: Settings pages regrouped; web novels such as Mushoku Tensei pair with the Linovelib Chinese edition
- **1.4.34**: bookshelf rebuilt with unified search and a download manager; the novel reader became a book with three modes and 10 reading themes; book details with a holographic cover and CN/JP/EN ratings; glass dialogs everywhere; the reading layer follows the script's dialogue box
- **1.4.33**: the profile card is edited in place; "My NAS / cloud" in the game library; a faster first Alt+T menu; Piofiore no Banshou -Ricordo- adapted
- **1.4.32**: the profile became a card with your own banner; others' public cards can be viewed
- **1.4.31**: game library filters (brand, genre, length, engine, Chinese available…); connect your own NAS, website or self-hosted library (Alist, WebDAV, OPDS, Komga, LANraragi); a 16-step in-game tour
- **1.4.30**: with the pointer over any reader panel, the wheel, clicks and keys no longer advance the game
- **1.4.29**: "Library" became "Bookshelf" for novels and manga; the look-up card matches Alt+T everywhere; new open-source manga text recognition (278 MB instead of 606 MB)
- **1.4.28**: Higurashi When They Cry Hou hides the game's own text again
- **1.4.27**: over twenty engines read lines, speakers, voice, furigana and choices from script instructions; game profiles keep names and terms consistent; PDF and manga look-up; a Windows installer and a China download mirror

</details>

Older updates: [Releases](https://github.com/ilynthn/MeguLit/releases)

## 最近の更新

**1.4.45**

- ライブラリを初めて開くと、新旧のレイアウトを見比べてから選べます。「その他」や設定からも切り替えられます
- ゲーム・小説・マンガをまとめて検索し、作品ごとに表紙と入手先を表示。左上のホームから最近開いた作品と表紙一覧に戻れます
- 公開作品 ID からタイトルロゴを取得し、ダウンロード画面には一致した正式名称とバナーを表示。本の見開きでは挿絵にも紙の色と綴じ目が反映されます
- 学習記録とレベルの推移をプロフィールに移し、文法の次のレッスンと目標を文字で表示します

**1.4.44**

- このバージョンから macOS 版（Apple シリコン・Intel）を Windows 11 / 10 版と同時に配布
- ダンガンロンパ 1・2（PC 版）と沙耶の唄（旧版）：ゲームは日本語本文を描かず、読書レイヤーが元の位置に日本語・ふりがな・訳文を表示
- タイトルバーに学習モードの切り替えを追加。オフにするとゲーム管理とランチャーだけに。作品ごとに学習言語を選べ、英語・韓国語・中国語の台詞も辞書引きとカード作成に対応
- ゲームと本を一つのライブラリに統合し、絞り込みは検索欄の下の小さなカードに。本棚は書名と著者で日中の版を対応付け

**1.4.43**

- 「日本語版へ」が翻訳パッチの残した日本語の元ファイル（バックアップフォルダ・リネーム・復元パック）を見つけて戻せるように。元に戻すことも可能
- 日本語シナリオがない作品は、ワンクリックで日本語版を取得して差し替え、ダウンロードは削除
- 外部サイトの横断検索、ダウンロード結果の生 / 翻訳タグ、作品ページのエンジン百科を追加
- shinnku の生データのダウンロードを修正。コレクションと単体の表紙サイズを統一

**1.4.42**

- 読書レイヤーの文字サイズがゲーム画面の大きさに合わせて変わり、訳文が操作バーを隠さないように
- ボイス照合を改善：AdvHD の新しいボイスパックに対応、保存した文を AdvHD・YU-RIS の原音声と照合、RealLive で同じ台詞の取り違えを解消
- ひぐらしのなく頃に奉・うみねこのなく頃に EP1：名前・ふりがな・選択肢をシナリオから直接取得
- ホームの表紙を横幅いっぱいに並べ、作品ページのボタン配置を修正

**1.4.41**

- ゲームライブラリのスキャン中も設定画面を切り替えられ、上部バーも反応し、ゲーム内パネルのプレビューも消えないように。スキャンをバックグラウンドのスレッドに移しました
- 穢翼のユースティア：バックログを閉じた後に本文がフォント名「ＭＳ 明朝」になる問題を修正。バックログを開いている間は読書レイヤーがよけます
- NScripter のゲームで「読書ウィンドウ」を選ぶと原文が再び隠れるように
- Artemis の旧スイッチは本来の対象のゲームだけに効くように

**1.4.40**

- **ゲームライブラリ**：VNDB の関連から同じシリーズをまとめ、シリーズ名のコレクションに。エンジン判定はプログラム・アーカイブヘッダー・スクリプトを見るようになり、Web シェルやパッチを誤判定しません
- **ゲームを手に入れる**：「外部サイト / NAS / クラウド」の入口（URL・共有リンク・NAS のアドレスを貼るだけ、よく使うダウンロードサイトはボタンで）と、進捗・一時停止・再開・キャンセルができる統一ダウンロードパネル。日本語データがないゲームは詳細ページに入手先と「日本語データを自動取得」ボタン。未対応のゲームはそう表示します
- **本棚**：書籍ソースと漫画を一括検索、公開の日本語書籍ソースと Web 小説中継に対応、圧縮ファイルを展開せずに読めます
- **チュートリアルとページ案内**：各ページ右上の「?」でそのページの説明、初めてのページでは 30 秒の案内を提案
- **レベルを 1 本に**：ホーム・学習・文法・プロフィールで同じレベル。すべての学習行動が経験値に
- **ツール画面**を用途別に作り直し、キャッシュ削除を追加。フィードバック画面も刷新
- **画面**：ライトテーマをページごとに修正。設定にカラーピッカー・元に戻す・ゲームごとの設定・プレビュー配置を追加
- **ゲームを読む**：Unity・Artemis x86・TyranoScript V4 の選択肢やバックログを元の位置に表示。CatSystem2 と AdvHD のメッセージ枠、LiveMaker・AIR に対応。ロード後に台詞が抜ける問題を修正

<details>
<summary><b>1.4.27 – 1.4.39</b></summary>

<br>

- **1.4.39**：全画面ゲームでも Alt+T のプロンプトや API キー欄に入力可能に。ゲーム詳細に「ゲーム設定 · 元の位置に表示」。言語モデル翻訳でキャラ名をゲーム資料の訳に統一。同じ作品の別リリース間で設定が混ざらないように
- **1.4.38**：名前欄・選択肢・バックログも MeguLit が元の位置に描けるエンジンを追加（既定オフ、ゲームごとに有効化）。yuzu の Switch ゲームをライブラリに。Web 小説の日中対照を作り直し、自分の翻訳も取り込み可能。漫画は翻訳版とページ単位で対照。2000 作品でもホームが 0.5 秒で開く
- **1.4.37**：設定を用途別に全面再設計し、リアルタイムプレビューを追加。翻訳エンジンをカード化し試し翻訳。プロフィールを独立ページに
- **1.4.36**：一部の PC でホームが開けない問題（WebView2 · 0x800700AA）を修正。展開キャッシュは 2 GB を超えると自動整理
- **1.4.35**：設定の各ページを整理。無職転生 - 異世界行ったら本気だす - などの Web 小説が哔哩轻小说の中国語版と対応
- **1.4.34**：本棚を刷新（統合検索・ダウンロード管理）。小説リーダーを本の形に（3 つの表示モード・10 種の読書テーマ）。書籍詳細にホロカバーと日中英の評価。ダイアログをガラス調に統一。読書レイヤーがスクリプトのメッセージ枠に追従
- **1.4.33**：プロフィールカードをその場で編集。ゲームライブラリに「マイ NAS / クラウド」。Alt+T の初回表示を高速化。ピオフィオーレの晩鐘 -Ricordo- に対応
- **1.4.32**：プロフィールを背景画像付きのカードに。他の人の公開カードを見られるように
- **1.4.31**：ゲームライブラリの絞り込み（ブランド・ジャンル・長さ・エンジン・中国語の有無など）。自分の NAS・サイト・書庫（Alist、WebDAV、OPDS、Komga、LANraragi）に接続。ゲーム内ガイドを 16 ステップに
- **1.4.30**：読書レイヤーの画面の上ではホイール・クリック・キーでゲームが進まないように
- **1.4.29**：「文庫」を「本棚」に改名し小説と漫画を統合。タップ辞書を Alt+T と同じカードに。漫画の文字認識をオープンソースのモデルに（606 MB → 278 MB）
- **1.4.28**：ひぐらしのなく頃に奉で原文が隠れない問題を修正
- **1.4.27**：20 以上のエンジンでスクリプト命令から台詞・話者・ボイス・ルビ・選択肢を取得。ゲーム資料で人名と用語を統一。PDF と漫画のタップ辞書。Windows インストーラーと中国向けミラー

</details>

それ以前の更新：[Releases](https://github.com/ilynthn/MeguLit/releases)
