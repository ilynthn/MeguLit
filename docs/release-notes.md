**MeguLit 1.4.47 · Windows 10 / 11 · macOS（Apple 芯片 / Intel）**

这版最大的变化：没有专门适配过的游戏，加进库、打开学习模式，大多也能直接用了。游戏的原文会藏起来，日文、注音和译文画在原来的位置，点词就能查

**1. 没适配过的游戏**
- 1.1 认得的引擎多了很多：吉里吉里、NScripter、Ren'Py、TyranoScript、RPG Maker、YU-RIS、Wolf RPG、Siglus、RealLive、BGI、Majiro、CatSystem2、AliceSoft、Unity 等等
- 1.2 遇到不认识的版本，先照常显示游戏原文，看几句学会文字在哪里，再开始藏。学会以后，读档、开新游戏、重启游戏，第一句就能用
- 1.3 我们拿 55 部免费或试玩的游戏测过，40 部全部合格。剩下的多半是翻句时有短暂空白，或者选项位置不准，之后接着修
- 1.4 实在对不上的游戏，可以在 Alt+T 里打开「悬浮框」，把文字放在一个能拖、能缩放的框里

**2. 玩起来更稳**
- 2.1 修了游戏画面偶尔闪黑一下的问题
- 2.2 推进一句就整个闪一下的情况少了很多
- 2.3 按 Alt+H、关掉学习模式或退出 MeguLit，原文会还给游戏。少数游戏要点到下一句才回来
- 2.4 游戏切到独占全屏、MeguLit 的字显示不出来时，会自动把原文还给游戏，切回窗口再接着用
- 2.5 点选项边上和对话框的空白处，不再被 MeguLit 接走
- 2.6 点选项的字就是选它。想点字查词的话，在 Alt+T 的「文字」→「选项与菜单」里关掉就行
- 2.7 译文放不下时留在日文下面，滚轮就能看完，不再跑到游戏外面
- 2.8 库里设了用日文区域启动的游戏，启动时真的会用上
- 2.9 由启动程序另外打开的游戏，不再被当成已经退出
- 2.10 磁盘忙的时候，MeguLit 不再停住几秒

**3. 单独修过的游戏**
- 3.1 WHITE ALBUM2（白色相簿2）：修了藏着原文时存档，那一句会从存档里丢掉的问题。以前存丢的那句补不回来，读档后点到下一句就正常。译文也不再压住名字和按钮，名字不再混进台词
- 3.2 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女）：Switch 版能读出台词、藏起原文了
- 3.3 ダンガンロンパ（弹丸论破）、魔法少女ノ魔女裁判（魔法少女的魔女审判）、月姫（月姬）：修了一批读错句、画两遍和选项的问题

**4. 注音、查词和语法**
- 4.1 改了一大批读音，比如「止める」「抱く」「額」「傍」「今日」，会看前后文决定怎么读
- 4.2 查词卡先给这句话里用到的意思，不会再把「すみませーん」这样拉长的词拆开
- 4.3 语法课挑例句更准
- 4.4 五十音的各个页面补齐了英文和日文

**5. 单词和 Anki**
- 5.1 你自己设的单词状态不会再被改掉，两台电脑同步也不丢
- 5.2 删掉的单词可以恢复
- 5.3 Anki 卡片用词典原形的读音和音调
- 5.4 复习界面重新排过，按键旁边写着下次什么时候复习

**6. 首页和库**
- 6.1 首页重做，按游戏、小说、漫画分开推荐
- 6.2 库里能看 Steam 成就、CG 收集和结局进度，也能换主题
- 6.3 详情页、侧栏和右键菜单重做，栏宽可以拖
- 6.4 游戏标题不再在文件夹名和作品名之间来回跳
- 6.5 换成日文版的游戏，中途停了也能一键还原

**7. 小说和漫画**
- 7.1 漫画支持双页和从右往左，小说支持竖排
- 7.2 任意两种语言可以对照着看，简体和繁体中文分开选
- 7.3 青空文庫的生僻字、注音和部名显示正常了
- 7.4 EPUB 里漏掉的插图能导入，TXT 有少量坏字也能打开
- 7.5 没设翻译服务时，以前翻好的译文还在

**8. 速度**
- 8.1 冷启动快了约三成，空闲时的 CPU 占用少了约七成
- 8.2 首页放着不动时，风扇不再狂转
- 8.3 修了好几处开得越久内存占得越多的地方

**9. 还没修好的**
- 9.1 ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）读档时，确认框的按钮会被 MeguLit 的字挡住。先按 Alt+H 收起，再点「是」

macOS 请按芯片选安装包，安装前核对 SHA256SUMS-macOS.txt，再看一眼随附的安装说明

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

**MeguLit 1.4.47 · Windows 10 / 11 · macOS (Apple silicon / Intel)**

The big change: most games nobody has set up for MeguLit now work too. Add one to your library and turn on study mode. The game's own text is hidden, and the Japanese, readings and translation are drawn where it stood, ready to click

**1. Games without a profile**
- 1.1 Many more engines are supported, including KiriKiri, NScripter, Ren'Py, TyranoScript, RPG Maker, YU-RIS, Wolf RPG, Siglus, RealLive, BGI, Majiro, CatSystem2, AliceSoft and Unity
- 1.2 With an engine version it does not know, MeguLit leaves the game's text alone for a few lines, learns where it stands, then takes over. After that it works from the first line when you load a save, start over or restart the game
- 1.3 We tested 55 free or trial games and 40 passed every check. Most of the rest show a short gap between lines or misplace the options, and we are still working on them
- 1.4 If a game still does not line up, turn on the floating box in Alt+T and read in a box you can move and resize

**2. Steadier while you play**
- 2.1 Fixed the game picture going black for a moment
- 2.2 Much less flashing when you move to the next line
- 2.3 Alt+H, turning study mode off or quitting MeguLit gives the text back to the game. In a few games it returns with the next line
- 2.4 When a game takes exclusive full screen and MeguLit cannot be seen, the game's own text comes back. MeguLit picks up again when you return to a window
- 2.5 Clicks beside an option and on empty parts of the text box now reach the game
- 2.6 Clicking an option's text picks it. To look words up there instead, turn this off in Alt+T, under Text, Choices & menus
- 2.7 A translation that does not fit stays under the Japanese and scrolls with the wheel instead of leaving the game window
- 2.8 Games set to start in the Japanese locale now really do
- 2.9 A game opened by its own launcher is no longer taken for closed
- 2.10 MeguLit no longer stalls for seconds while the disk is busy

**3. Fixes for single games**
- 3.1 WHITE ALBUM2: saving while the original text is hidden no longer drops that line from the save. A line already lost cannot be brought back, but the next click carries on as normal. The translation also stays off the name and buttons, and names stay out of the line
- 3.2 Hakuouki Ibun: Berezinskii no Majo (薄桜鬼異聞 ベレジンスキーの魔女): the Switch version can now be read, with its own text hidden
- 3.3 Danganronpa (ダンガンロンパ), Manosaba (魔法少女ノ魔女裁判) and Tsukihime (月姫): fixed wrong lines, text drawn twice and problems with options

**4. Readings, lookup and grammar**
- 4.1 Fixed many readings that depend on context, such as 止める, 抱く, 額, 傍 and 今日
- 4.2 Word cards lead with the meaning used in the line, and drawn-out words like すみませーん stay whole
- 4.3 Grammar lessons pick better example lines
- 4.4 The kana pages are now fully in English and Japanese too

**5. Words and Anki**
- 5.1 A word status you set yourself is no longer changed for you or lost when two PCs sync
- 5.2 Deleted words can be restored
- 5.3 Anki cards use the reading and pitch of the dictionary form
- 5.4 The review screen has a new layout, with the next review time beside each button

**6. Home and library**
- 6.1 The new home page has separate picks for games, novels and comics
- 6.2 The library shows Steam achievements, CG and ending progress, and has themes
- 6.3 Rebuilt detail pages, sidebar and right-click menus, with panes you can resize
- 6.4 Game titles no longer flip between the folder name and the real title
- 6.5 Switching a game to Japanese can be undone in one click even if it stopped halfway

**7. Novels and comics**
- 7.1 Two-page and right-to-left comics, vertical text for novels
- 7.2 Read any two languages side by side, with simplified and traditional Chinese kept apart
- 7.3 Rare characters, readings and part titles from Aozora Bunko show correctly
- 7.4 EPUB illustrations that used to go missing are imported, and a TXT with a few damaged characters still opens
- 7.5 Translations you already have stay available without a translation service

**8. Speed**
- 8.1 Cold start is about 30% faster and idle CPU use is down about 70%
- 8.2 Leaving the home page open no longer spins up the fans
- 8.3 Fixed several places where memory kept growing over time

**9. Not fixed yet**
- 9.1 Piofiore: Fated Memories (ピオフィオーレの晩鐘 -Ricordo-): MeguLit's text covers the buttons when the game asks whether to load a save. Press Alt+H first, then choose Yes

On macOS, choose the package for your chip, check SHA256SUMS-macOS.txt and read the included installation guide

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
