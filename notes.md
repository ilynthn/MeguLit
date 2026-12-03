游戏适配

- ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）全章节适配，各 Steam 篇章分别认出；綿流し編（棉流篇）找到正文后自动隐藏游戏原文，「校准当前句」直接测当前这句，不用再推进一句
- 魔法少女ノ魔女裁判（魔法少女的魔女审判）：台词、选项、审判和图鉴都进阅读层，关键词保留游戏字色；图鉴和剧本直接用游戏自带的官方中文；修复启动后无响应、切回日文后露出原文、新游戏第一句原文没隐藏、校准后阅读层偏高
- 星空鉄道とシロの旅（星空列车与白的旅行）：适配简体中文版，正文整句一次显示，已读色跟随游戏，标签不再漏进阅读层和译文，两行译文不再超出窗口
- 制服カノジョ3（制服女友3）：重做日文光盘版适配，两行台词整句读出，姓名框不再粘在台词后面，注音和译文跟角色同色，开场 WARNING 和标题画面的数字不再当成台词，上方译文避开名牌
- 陰キャラブコメ インシツマシマシ（孤僻爱情喜剧）新适配，画在图片上的开场注意事项也能读
- アオイトリ（青鸟）：开场前两句也隐藏，居中长句不再折行跳出对话框，气泡和底框的字幕位置修正
- WHITE ALBUM2（白色相簿2）：推进台词后上一句不再残留，切回日文后不再提示汉化版
- Ciel 引擎：上一句不再被刷走，长台词第二行不再露出，名牌不再被隐藏

剧本语义

- 二十多个引擎改为按剧本指令读取台词、说话人、语音、注音和选项：KiriKiri、Artemis、SiglusEngine、RealLive、CatSystem2、BGI、CMVS、SoftPal、YU-RIS、QLIE、Majiro、NScripter、TyranoScript、Ren'Py、AdvHD、ShiinaRio、Malie、NeXAS、FVP、Naninovel、宴（Utage）、07th、Unity 等，说话人和选项更准，系统确认框和注释不再混进台词

阅读层

- 日文字号固定，不再逐句缩字；日文默认字体改为 Noto Sans JP，中文译文默认 Noto Sans SC，都随包自带，系统没装也能显示
- 译文到达时不再把日文推走，底部放不下时译文单独放置；译文只在真的放不下时才缩小，Alt+T 可以关掉
- 支持游戏自带的官方中文：魔法少女ノ魔女裁判（魔法少女的魔女审判）的图鉴和剧本直接显示官方译文
- Alt+T 文字页新增「菜单」：菜单、图鉴、系统界面文字的字体和译文颜色、字号、位置都能调；选项译文和选项注音可一键恢复原版
- 内嵌面板、文字来源卡片等补全中英日三语

新增功能

- 游戏档案：按作品离线生成角色表和术语表，详情页可看可改；用大模型翻译时自动带上，角色译名和术语前后一致（可选用自己的模型补全，默认关闭）
- 本地模型「帮我选」：按剩余显存和内存推荐模型，一键安装并试译一句
- 翻译带更多前文（默认 40 句，最多 80 句），设置页显示估算花费
- 文库阅读器完善：内置成为小说家吧和哔哩轻小说书源，日中对照阅读，记录阅读历史和个人阅读榜
- PDF 和漫画也能点读：竖排分栏、斜排校订，离线模型自动下载
- 五十音补上拗音和特殊音
- 社区：作品榜、按游戏排名和适配请求；日报新增轻小说分类；作品介绍增加 Bangumi 来源
- 桌面端和官网都能设置或修改账号密码
- 新增 Windows 安装程序和国内下载镜像

优化体验

- 「校准当前句」读游戏画面更可靠：Unity 游戏改用 WGC 取帧，OCR 遇到倾斜文字时位置更准
- MeguLit 默认以管理员身份运行，第一次确认后不再弹窗；以管理员身份启动的游戏（如 Steam 设成管理员运行）也能直接接上
- 新手引导和 Alt+T 菜单放在游戏所在的显示器上，双屏不再卡住；「跳过教程」居中放大
- 新游戏提示不再写成上一部作品，新手引导不再抢在它前面
- 设置里的主页字体大小改为界面尺寸，整个主窗口一起缩放
- 详情页默认打开批評空間的评论，没有就依次换 VNDB、Steam、2DFan、Bangumi
- 游戏库刷新不再等联网，先出列表
- 传火碑门外改成浮空岛，可以切到看榜

兼容修复

- 完整更新失败后会重开旧版，旧版也恢复不了时引导重新安装；更新会等安装目录里的进程退出，复制失败会回滚
- 修复 GPU 绘制探针导致的游戏卡顿，以及运行时转储导致的游戏启动偶发卡死
- 游戏钩子被拒绝访问时提示怎么处理权限，不再一直重连
- 后台启动的 Anki 不再出现在任务栏；复习页可以「重新连接 Anki」
- 语音显示「已就绪」却读不出声音的问题已修
- 机翻不再回显日文、不再串句；中文对白两端的引号按日文原句修正
- 零延迟翻译重新会自动查找本地配对
- 关闭点读覆盖后游戏原文不再跟着消失；切回无边框全屏游戏后阅读层不再一直隐藏
- 路径带空格、逗号或等号时，「打开文件位置」和一键安装 Anki 都正常

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复 (´･ω･`)

---

Game support

- ひぐらしのなく頃に奉 (Higurashi When They Cry Hou): every chapter is supported, each Steam chapter recognised on its own; in 綿流し編 (Watanagashi) the game's original text hides once the dialogue is found, and 「Calibrate current line」 measures the line on screen without advancing
- 魔法少女ノ魔女裁判 (Magical Girl Witch Trials): lines, choices, trials and the encyclopedia all reach the reader, keywords keep the game's colours; the encyclopedia and script use the game's own official Chinese; fixed the hang after launch, original text showing after switching back to Japanese, the first line of a new game not hiding, and the reader sitting too high after calibration
- 星空鉄道とシロの旅 (Hoshizora Tetsudou to Shiro no Tabi): the Simplified Chinese edition is supported, lines appear whole at once, the read colour follows the game, tags no longer leak into the reader or the translation, and two-line translations stay inside the window
- 制服カノジョ3 (Seifuku Kanojo 3): the Japanese disc edition was redone; two-line lines are read whole, the name box no longer sticks to the line, furigana and translation share the character's colour, the opening WARNING and title-screen numbers are no longer taken as lines, and the upper translation avoids the name plate
- 陰キャラブコメ インシツマシマシ (Inkya Love Comedy Inshitsu Mashimashi) is newly supported, including the opening notice drawn into an image
- アオイトリ (Aoi Tori): the first two lines hide too, long centred lines no longer wrap out of the text box, and subtitles sit correctly in bubbles and the bottom box
- WHITE ALBUM2: the previous line no longer lingers after advancing, and switching back to Japanese no longer says a Chinese patch is in use
- Ciel engine: the previous line is no longer flushed away, the second row of long lines no longer shows through, and name plates are no longer hidden

Script semantics

- More than twenty engines now read lines, speakers, voices, furigana and choices from the script's own instructions: KiriKiri, Artemis, SiglusEngine, RealLive, CatSystem2, BGI, CMVS, SoftPal, YU-RIS, QLIE, Majiro, NScripter, TyranoScript, Ren'Py, AdvHD, ShiinaRio, Malie, NeXAS, FVP, Naninovel, Utage, 07th, Unity and more; speakers and choices are more accurate, and system dialogs and comments stay out of the lines

Reader

- Japanese text keeps a fixed size instead of shrinking line by line; Japanese defaults to Noto Sans JP and the Chinese translation to Noto Sans SC, both bundled, so they show even when the system lacks them
- An arriving translation no longer pushes the Japanese away; when there is no room below, the translation is placed on its own; it only shrinks when it truly does not fit, and Alt+T can turn that off
- Official Chinese that ships with a game is used: 魔法少女ノ魔女裁判 (Magical Girl Witch Trials) shows its official translation for the encyclopedia and script
- Alt+T Text page has a new 「Menus」 section: font, translation colour, size and position for menus, encyclopedia and system text; choice translations and choice furigana have a one-click 「Restore defaults」
- The embedded panel, text-source cards and more are now complete in Chinese, English and Japanese

New

- Game profiles: a character and terminology table built offline for each game, viewable and editable on the details page; translations with a large model use it so names and terms stay consistent (optionally filled in by your own model, off by default)
- Local models: 「Help me choose」 recommends a model by free VRAM and memory, installs it in one click and test-translates a line
- Translations carry more context (40 previous lines by default, up to 80), with an estimated cost in Settings
- Library reader: built-in 小説家になろう and Bilibili light-novel sources, Japanese–Chinese parallel reading, reading history and a personal reading board
- Tap-to-read for PDFs and manga: vertical columns, slanted-text correction, offline models downloaded automatically
- Kana lessons add contracted and special sounds
- Community: work rankings, per-game rankings and adaptation requests; the daily news adds a light-novel category; work descriptions can come from Bangumi
- Set or change your account password from the desktop app or the website
- New Windows installer and a mirror for downloads from mainland China

Better

- 「Calibrate current line」 reads the game picture more reliably: Unity games use WGC capture, and OCR places slanted text more accurately
- MeguLit runs as administrator by default and stops asking after the first confirmation, so games started as administrator (for example with Steam set to run as administrator) connect directly
- The first-run tour and the Alt+T menu stay on the monitor the game is on, so dual-monitor setups no longer get stuck; 「Skip tutorial」 is centred and larger
- The new-game hint no longer names the previous game, and the tour no longer jumps ahead of it
- The home font size setting is now an interface size that scales the whole main window
- The details page opens ErogameScape reviews by default, then VNDB, Steam, 2DFan and Bangumi
- Library refresh no longer waits for the network; the list shows first
- The beacon's outside is now a floating island, with a switch to view the rankings

Fixes

- If a full update fails, the old version reopens, and if it cannot be restored you are guided to reinstall; updates wait for processes in the install folder to exit and roll back if copying fails
- Fixed game stutter caused by the GPU draw probe, and occasional hangs at game start caused by the runtime dump
- When access to the game hook is denied, MeguLit explains how to handle permissions instead of reconnecting forever
- Anki started in the background no longer appears in the taskbar; the review page has 「Reconnect to Anki」
- Fixed voices that showed 「Ready」 but made no sound
- Machine translation no longer echoes Japanese or merges lines; quotation marks around Chinese dialogue follow the Japanese line
- Zero-latency translation looks for local pairings automatically again
- Closing the tap-to-read overlay no longer hides the game's original text; the reader no longer stays hidden after switching back to a borderless fullscreen game
- 「Open file location」 and one-click Anki install work when the path contains spaces, commas or equals signs

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it (´･ω･`)
