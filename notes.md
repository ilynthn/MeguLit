新增和优化

- 书架重做：首页顶上就是「加书」和「发现」入口，搜索框常驻；书架流里点哪本书才抽出哪本，还能放回去；类型、题材、状态收进筛选面板
- 书架统一搜索：本地、联网和自建来源一起搜，同一作品按部卷分组标出来源和版本，点了直接读或开始导入；封面上显示下载进度，下载管理器可以集中暂停、继续、取消、重试
- 「发现」改成「导入书架」：确认后进书架在 MeguLit 里读；不再单独一个哔哩轻小说入口，配对全自动；遇到验证码时只弹一个毛玻璃小窗让你填
- 网文阅读页做成书：真实书本 / 瀑布流 / 普通文档三种模式，可选翻页方向、竖排横排，每种模式的字号、行距、字体单独设；插图按原位置出现；新增 10 套阅读主题（5 亮 5 暗，取自 Pantone 年度色、Dulux 色彩大奖、Material 和日本传统色），也能自己加
- 书籍详情页：封面改成镭射互动卡；加入中文、日文、英文读者社区的评分和短评，可一键翻译；简介没有萌娘百科词条时直接用 Bangumi，没收录的来源置灰
- 所有弹窗和主按钮统一成圆角毛玻璃样式；系列合集页、设置里的外观页重新整理
- 阅读层按剧本里当前这句的对话框位置和字号排版：NScripter、TyranoScript、Ren'Py、Artemis 已接上
- 热键被别的程序占用时会提示；新增「回到原文位置」（默认 Alt+B）

修复

- WHITE ALBUM2（白色相簿2）：原文重新能藏住（包括绑定后的第一句），不再叠出第二份日文，经目录联接打开时也能拿到汉化译文；片头视频里的独白按字幕轨显示
- ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）：在游戏里按 Alt+T 不再把游戏带回标题；译文不再压住名牌，按你设的换行宽度排；提示卡出现在游戏所在的显示器上
- 对话框不在时（读档、菜单、片头）阅读层收起旧句；沉浸模式的译文不再糊成黑色长条
- 译文放不下时只在开了「自适应」时才缩小，没开就保持你的字号，留在原文下方
- ライムライト・レモネードジャム（聚光灯下的青柠恋曲）：练习室音效后台词不再消失
- うみねこのなく頃に（海猫鸣泣之时）EP1 场景不再整本为空
- WebView2 目录被占用时首页打不开、托盘「打开主页」没反应的问题
- 哔哩轻小说已配对作品显示「中文版没读到」的问题；高 DPI 下点读框的位置

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

New and improved

- Bookshelf rebuilt: "Add book" and "Discover" sit at the top with an always-on search box; in the shelf flow only the book you click slides out, and it can go back; type, genre and status filters moved into a filter panel
- Unified shelf search across local, online and custom sources, grouped by volume with source and edition labels; open or import in one click; download progress on covers and a download manager with pause, resume, cancel and retry
- "Discover" now imports straight to the shelf to read inside MeguLit; no separate Linovelib entry, pairing is automatic, and a captcha only shows a small glass window
- The novel reader is now a book: realistic book, continuous scroll or plain document, page direction, vertical or horizontal text, and per-mode size, spacing and font; illustrations appear in place; 10 reading themes (5 light, 5 dark, from Pantone Color of the Year, Dulux Colour Awards, Material and traditional Japanese colours) plus your own
- Book details: a holographic cover card; ratings and short reviews from Chinese, Japanese and English reader communities with one-click translation; synopsis falls back to Bangumi, unavailable sources are greyed out
- All dialogs and primary buttons share one rounded glass style; the series page and Appearance settings were reorganised
- The reading layer follows the dialogue box position and font size of the current script line for NScripter, TyranoScript, Ren'Py and Artemis
- A warning when a hotkey is taken by another program; new "Back to original position" (Alt+B by default)

Fixes

- WHITE ALBUM2: the original text hides again (including the first line), no duplicate Japanese, translations pair when the game folder is a junction, and the opening movie monologue follows a subtitle track
- Piofiore no Banshou -Ricordo-: Alt+T no longer sends the game back to the title; translations no longer cover the name plate and respect your wrap width; toasts appear on the game's monitor
- The reading layer clears the old line when the dialogue box is gone (loading, menus, opening); blurred translations no longer turn into a black bar
- Translations only shrink when Adaptive is on; otherwise your size is kept and they stay below the original
- Limelight Lemonade Jam: lines no longer vanish after the practice-room sound
- Umineko no Naku Koro ni EP1 scenes are no longer empty
- The home page failing to open and the tray "Open" doing nothing when the WebView2 folder was busy
- Paired Linovelib books saying the Chinese edition was not found; reading-box position on high-DPI screens

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
