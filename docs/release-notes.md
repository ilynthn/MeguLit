**MeguLit 1.4.49 · Windows 10 / 11 · macOS（Apple 芯片 / Intel）**

这版修了一个比较严重的问题，建议都更新

**1. 先看这条**
- 1.1 1.4.27 到 1.4.48 有个错误：MeguLit 没有管理员权限时，如果你打开过「以管理员身份运行，不再询问」并在 Windows 里点了「是」，它会改到 Windows 的 System32 文件夹的权限。重启电脑后，Windows 的事件日志也可能起不来。这是我们的错，新版不会再这样
- 1.2 更新后去「设置 → 通用」看一眼。多出一行「修复 Windows 系统文件夹的权限」，就是受影响了：点「修复」、确认，等几分钟，修完重启电脑。没有这一行，一般就不用管
- 1.3 这个修复在 Windows 11 上试过，Windows 10 还没试过。少数文件的权限和原来会有一点不同

**2. 玩游戏**
- 2.1 用 PPSSPP 直接打开 PSP 游戏镜像，能在原来的位置显示日文、注音和译文了。Vita3K 和 PCSX2 也能认出来，但我们还没拿游戏试过
- 2.2 从光盘镜像、U 盘打开的 RPG Maker MV 游戏，恢复在原来的位置显示
- 2.3 新的一句和上一句很像时，不再停在旧句上；推进时旧句不再闪一下；自动播放时对话框收起，旧句也跟着收起
- 2.4 吉里吉里和 Siglus 的游戏播动画时不再明显掉帧
- 2.5 魔法使いの夜（魔法使之夜）能重新藏起原文，在原来的位置显示
- 2.6 千恋＊万花（千恋万花）：每次启动后第一次从设置页返回，台词会自己回来
- 2.7 更多 LiveMaker 2、GSX 和装在程序里的吉里吉里剧本能读了
- 2.8 蒼の彼方のフォーリズム（苍之彼方的四重奏）Unity 版提示不能隐藏原文，銀色、遥か（银色，遥远）一句只剩后半句，这两个照大家的反馈改了。我们手上没有这两部，没有亲自试过，还有问题请告诉我们
- 2.9 「启动选项」里能开转区；自己选的启动程序不会再被换掉；关掉「隐藏游戏原文」后，下次打开这部游戏还是关着
- 2.10 有人遇到按 Alt+H 后整个游戏画面被一片灰色盖住，看日志和截图，是系统或别的程序给 MeguLit 的窗口铺了底色。现在一出现就去掉。我们的电脑上没有重现出来，还会这样请告诉我们
- 2.11 悬浮框先收起来了，样子还不够好。以前选过它的游戏，会回到在原来的位置显示；原文藏不住的游戏就照常显示原文

**3. Anki 和语音**
- 3.1 可以打开「在 Anki 里翻面后自动播放」。Anki 藏在后台时不会出声
- 3.2 你在 Anki 里改过的卡片模板，存新卡时不会再被盖掉。以前被盖掉的找不回来
- 3.3 默认声音可以慢慢下，断了接着下
- 3.4 内存不够时，本地翻译、语音和人声分离不再反复启动。人声分离占的内存少了一大半，快速跳过的台词也不再去分离
- 3.5 自己打开 Anki 时，MeguLit 会让开：窗口正常显示，MeguLit 里正在背的先停下，关掉 MeguLit 也不会关掉它。想接着在 MeguLit 里背，点「继续」

**4. 其他**
- 4.1 启动或写文件失败一次，不再让 MeguLit 断开
- 4.2 刚关掉 MeguLit 又马上打开，不会再没反应
- 4.3 点「打开所在目录」，文件夹会出现在最前面；映射网络盘上的游戏不再显示不在了
- 4.4 较旧的 Windows 10 上打开游戏不再退出
- 4.5 翻译引擎回了英文时会重新问一次；游戏自带的英文剧本不再当成中文译文
- 4.6 顶栏右边多了「遇到问题？点这里反馈」，有问题点它就行
- 4.7 只有日文的游戏版本照样能用机器翻译，提示也写清楚了

macOS 请按芯片选安装包，安装前核对 SHA256SUMS-macOS.txt，再看一眼随附的安装说明

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复

---

**MeguLit 1.4.49 · Windows 10 / 11 · macOS (Apple silicon / Intel)**

This version fixes a serious problem. We recommend it to everyone

**1. Read this first**
- 1.1 Versions 1.4.27 to 1.4.48 had a mistake. If you turned on Run as administrator without asking while MeguLit had no administrator rights, and chose Yes in Windows, it changed permissions in Windows' System32 folder. After a restart, the Windows event log may not start. This was our fault and it no longer happens
- 1.2 After updating, open Settings → General. If you see Repair Windows system folder permissions, your PC was affected: click Repair, confirm, wait a few minutes and restart. If the row is not there, you normally have nothing to do
- 1.3 We tested the repair on Windows 11, not yet on Windows 10. A few files may keep slightly different permissions

**2. Playing**
- 2.1 PSP games opened as disc images in PPSSPP now show the Japanese, readings and translation in place. Vita3K and PCSX2 are recognized too, but we have not tried a game in them
- 2.2 RPG Maker MV games opened from a disc image or USB drive show text in place again
- 2.3 A new line that looks like the last one no longer leaves the old line up, old lines no longer flash when you advance, and in auto mode the old line goes away with the text box
- 2.4 KiriKiri and Siglus games no longer drop many frames during animations
- 2.5 魔法使いの夜 (Witch on the Holy Night): the original is hidden and drawn in place again
- 2.6 千恋＊万花 (Senren＊Banka): the line comes back by itself the first time you leave the settings page
- 2.7 More LiveMaker 2, GSX and single-file KiriKiri scripts can be read
- 2.8 We changed two things from your reports: the Unity version of 蒼の彼方のフォーリズム (Aokana) said the original could not be hidden, and 銀色、遥か (Gin'iro, Haruka) kept only the second half of some lines. We do not have these games and could not try them, so please tell us if anything is still wrong
- 2.9 Launch options can switch the locale, the program you picked to start is kept, and turning off Hide original text is remembered for each game
- 2.10 Some people saw plain grey over the whole game after pressing Alt+H. From the logs and screenshots, Windows or another program had put a background on MeguLit's window. It is now taken off as soon as it appears. We could not reproduce it on our PC, so tell us if you still see it
- 2.11 The floating box is put away for now, because it does not look good enough yet. Games you used it for go back to text in place. If a game's original text cannot be hidden, it simply stays visible

**3. Anki and voice**
- 3.1 You can turn on Play audio after turning a card in Anki. A hidden Anki stays silent
- 3.2 Card templates you edited in Anki are no longer overwritten. Edits that were already overwritten cannot be recovered
- 3.3 The default voice can finish on a slow connection and resumes after a break
- 3.4 When memory runs out, local translation, speech and voice separation no longer start again and again. Voice separation uses less than half the memory it did and leaves out lines you skip through
- 3.5 Open Anki yourself and MeguLit steps aside: the window shows as usual, the review in MeguLit pauses, and closing MeguLit leaves Anki open. Press Continue to go on reviewing in MeguLit

**4. Other**
- 4.1 One failed start or file write no longer disconnects MeguLit
- 4.2 Opening MeguLit right after closing it works
- 4.3 Open folder brings the folder to the front, and games on mapped network drives no longer show as missing
- 4.4 Starting a game on older Windows 10 versions no longer closes MeguLit
- 4.5 If a translator answers in English, MeguLit asks once more, and a game's own English script is no longer taken for the Chinese translation
- 4.6 There is now a “Having trouble? Send feedback” button at the right of the top bar
- 4.7 Japanese-only releases keep machine translation, and the hint about them is clearer

On macOS, choose the package for your chip, check SHA256SUMS-macOS.txt and read the included installation guide

Tested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it
