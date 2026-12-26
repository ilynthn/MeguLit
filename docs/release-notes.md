**MeguLit 1.4.47 · Windows 10 / 11 · macOS（Apple 芯片 / Intel）**

这版最大的变化：没有专门适配过的游戏，加进库、打开学习模式，大多也能直接用了。游戏的原文会藏起来，日文、注音和译文画在原来的位置，点词就能查

**没适配过的游戏**
- 认得的引擎多了很多：吉里吉里、NScripter、Ren'Py、TyranoScript、RPG Maker、YU-RIS、Wolf RPG、Siglus、RealLive、BGI、Majiro、CatSystem2、AliceSoft、Unity 等等
- 遇到不认识的版本，先照常显示游戏原文，看几句学会文字在哪里，再开始藏。学会以后，读档、开新游戏、重启游戏，第一句就能用
- 我们拿 55 部免费或试玩的游戏测过，40 部全部合格。剩下的多半是翻句时有短暂空白，或者选项位置不准，之后接着修
- 实在对不上的游戏，可以在 Alt+T 里打开「悬浮框」，把文字放在一个能拖、能缩放的框里

**玩起来更稳**
- 修了游戏画面偶尔闪黑一下的问题
- 推进一句就整个闪一下的情况少了很多
- 按 Alt+H、关掉学习模式或退出 MeguLit，原文会还给游戏。少数游戏要点到下一句才回来
- 游戏切到独占全屏、MeguLit 的字显示不出来时，会自动把原文还给游戏，切回窗口再接着用
- 点选项边上和对话框的空白处，不再被 MeguLit 接走
- 点选项的字就是选它。想点字查词的话，在 Alt+T 的「文字」→「选项与菜单」里关掉就行
- WHITE ALBUM2（白色相簿2）：修了藏着原文时存档，那一句会从存档里丢掉的问题。以前存丢的那句补不回来，读档后点到下一句就正常。译文也不再压住名字和按钮，名字不再混进台词

**注音、查词和语法**
- 改了一大批读音，比如「止める」「抱く」「額」「傍」「今日」，会看前后文决定怎么读
- 查词卡先给这句话里用到的意思，不会再把「すみませーん」这样拉长的词拆开
- 语法课挑例句更准

**库、首页和阅读**
- 首页重做，按游戏、小说、漫画分开推荐
- 库里能看 Steam 成就、CG 收集和结局进度，也能换主题
- 漫画支持双页和从右往左，小说支持竖排
- 换成日文版的游戏，中途停了也能一键还原

**还没修好的**
- ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）读档时，确认框的按钮会被 MeguLit 的字挡住。先按 Alt+H 收起，再点「是」

macOS 请按芯片选安装包，安装前核对 SHA256SUMS-macOS.txt，再看一眼随附的安装说明

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

**MeguLit 1.4.47 · Windows 10 / 11 · macOS (Apple silicon / Intel)**

The big change: most games nobody has set up for MeguLit now work too. Add one to your library and turn on study mode. The game's own text is hidden, and the Japanese, readings and translation are drawn where it stood, ready to click

**Games without a profile**
- Many more engines are supported, including KiriKiri, NScripter, Ren'Py, TyranoScript, RPG Maker, YU-RIS, Wolf RPG, Siglus, RealLive, BGI, Majiro, CatSystem2, AliceSoft and Unity
- With an engine version it does not know, MeguLit leaves the game's text alone for a few lines, learns where it stands, then takes over. After that it works from the first line when you load a save, start over or restart the game
- We tested 55 free or trial games and 40 passed every check. Most of the rest show a short gap between lines or misplace the options, and we are still working on them
- If a game still does not line up, turn on the floating box in Alt+T and read in a box you can move and resize

**Steadier while you play**
- Fixed the game picture going black for a moment
- Much less flashing when you move to the next line
- Alt+H, turning study mode off or quitting MeguLit gives the text back to the game. In a few games it returns with the next line
- When a game takes exclusive full screen and MeguLit cannot be seen, the game's own text comes back. MeguLit picks up again when you return to a window
- Clicks beside an option and on empty parts of the text box now reach the game
- Clicking an option's text picks it. To look words up there instead, turn this off in Alt+T, under Text, Choices & menus
- WHITE ALBUM2: saving while the original text is hidden no longer drops that line from the save. A line already lost cannot be brought back, but the next click carries on as normal. The translation also stays off the name and buttons, and names stay out of the line

**Readings, lookup and grammar**
- Fixed many readings that depend on context, such as 止める, 抱く, 額, 傍 and 今日
- Word cards lead with the meaning used in the line, and drawn-out words like すみませーん stay whole
- Grammar lessons pick better example lines

**Library, home and reading**
- The new home page has separate picks for games, novels and comics
- The library shows Steam achievements, CG and ending progress, and has themes
- Two-page and right-to-left comics, vertical text for novels
- Switching a game to Japanese can be undone in one click even if it stopped halfway

**Not fixed yet**
- ピオフィオーレの晩鐘 -Ricordo- (Piofiore: Fated Memories): MeguLit's text covers the buttons when the game asks whether to load a save. Press Alt+H first, then choose Yes

On macOS, choose the package for your chip, check SHA256SUMS-macOS.txt and read the included installation guide

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
