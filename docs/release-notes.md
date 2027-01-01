**MeguLit 1.4.49 · Windows 10 / 11 · macOS（Apple 芯片 / Intel）**

这版多了些新东西，也修了一个比较严重的问题，建议都更新

**1. 先看这条**
- 1.1 1.4.27 到 1.4.48 有个错，是我们弄的：MeguLit 没有管理员权限时，如果打开过「以管理员身份运行，不再询问」并在 Windows 里点了「是」，它会改到 Windows 的 System32 文件夹的权限，这版不会了
- 1.2 更新后去「设置 → 界面与常规」的「通用」里看一眼，多出「修复 Windows 系统文件夹的权限」这一行就是受影响了，点「修复…」等几分钟，修完重启电脑；没有这一行一般不用管
- 1.3 这个修复在 Windows 11 上试过，Windows 10 还没试

**2. 新功能**
- 2.1 库里多了「影视」：能放电脑里的动画、电视剧和电影，能接你自己的 Emby、Jellyfin、WebDAV、M3U 列表和外网视频服务，也能粘贴链接直接播。点字幕里的词就能查、能做卡，几种语言的字幕可以一起显示。真的 Emby 和 Jellyfin 服务器还没试过
- 2.2 在库里搜作品名，会一起列出 Steam、DLsite 和 GOG 正版商店的结果，点一下就在浏览器里打开商店自己的页面
- 2.3 能连上你的 Bangumi 账号，库里的状态、评分和看到哪里会和那边的收藏一起更新，不连就什么都不动。怎么拿令牌，设置里有一步步的图
- 2.4 英语、韩语和中文词典可以一键下载，下完马上能查词、做卡
- 2.5 做卡时 Anki 没开也不会丢，卡先替你存着，连上以后自动放进去
- 2.6 做卡前能自己裁语音，在查词卡上点「裁语音」就行；目前只用合成的声音试过
- 2.7 更多游戏的台词原声能直接从游戏文件里取，不用边玩边录，也就不会录进背景音乐
- 2.8 新做的 Anki 卡会按语言和来源（游戏、小说、漫画这些）放进不同的牌组，以前的卡不动，不想分可以在设置里关掉
- 2.9 同时学几种语言的话，单词、句子和统计可以按语言分开看
- 2.10 Anki 里可以翻到背面就自动播放读音和例句，要在设置里打开「在 Anki 里翻面后自动播放」，只管日语的卡
- 2.11 用 PPSSPP 直接打开 PSP 游戏镜像，也能在原来的位置显示日文、注音和译文；只拿 CLANNAD 试过，Vita3K 和 PCSX2 还没拿游戏试
- 2.12 LiveMaker 2、LiveMaker 3 Pro、Mirai 的游戏，还有把剧本装在程序里的吉里吉里游戏，现在能直接读到剧本；只用样本和体验版试过
- 2.13 要光盘的老游戏，能在「启动选项」里选好光盘镜像，以后从库里启动会自动插盘，玩完再弹出；用 MeguLit 从镜像装的会自己记住。只认原装光盘的游戏还是打不开
- 2.14 「启动选项」里能直接打开日文区域启动（转区）了，不用再去别处找
- 2.15 顶栏「关于」旁边多了「遇到问题？点这里反馈」，原来的「帮助」换成了它

**3. 修好的：玩游戏**
- 3.1 千恋＊万花（千恋万花）：每次启动后第一次从设置页返回，台词会自己回来，不用再点到下一句
- 3.2 新的一句和前面的话很像时，以前会停在旧句上，现在照常换过去
- 3.3 有些吉里吉里和 Siglus 游戏的台词只显示头一个字或后半句，现在是完整的一句
- 3.4 銀色、遥か（银色，遥远）：一句话分两行写时只剩后半句的问题修好了，拿完整版试过
- 3.5 魔法使いの夜（魔法使之夜）：原文藏不住、日文不见了的问题修好了，拿完整版试过
- 3.6 魔法使いの夜（魔法使之夜）这个引擎的 64 位游戏，日文和注音的位置改由游戏自己说，会更准，画面慢的电脑上一句话也不会被切成两句
- 3.7 蒼の彼方のフォーリズム（苍之彼方的四重奏）Unity 版：不再说「这个游戏暂时不能隐藏原文」，会藏起原文在原来的位置显示，我们同样没有这部，没亲自试过
- 3.8 有的游戏原文一直藏不掉，和我们的字叠在一起，比如 Dark Blue（Dark Blue），修好了；以前碰上过的，更新后会自己重新认一次
- 3.9 点到下一句时，旧的一句不会再闪一下，魔法使いの夜（魔法使之夜）推进 34 次一次没闪
- 3.10 快进以后，旧的一句不会再留在画面上；从菜单回来，上一句的注音还在，存档页上的译文也不会留在正文里
- 3.11 Siglus 游戏换场景时，上一句不会再留在黑屏上
- 3.12 游戏自己写的特殊读法，不会再注到别的句子上；Siglus 游戏给人名标的读音也不会再漏掉
- 3.13 游戏自动播放时把对话框收起来，上一句的译文也会跟着收，不再留在画面上
- 3.14 有些游戏播动画时会掉到几帧，比如 9-nine-ここのつここのかここのいろ（9-nine-九次九日九重色），原因已经修掉，完整版还没亲自试过
- 3.15 第一行的注音不再压到游戏自己的名字牌上，目前只在千恋＊万花（千恋万花）上看过
- 3.16 有些游戏每句第一个词的注音又小又扁，现在和别的词一样大
- 3.17 没专门适配过的游戏，注音会跟着字一起出来，不用等整句打完
- 3.18 从光盘镜像或 U 盘打开的 RPG Maker MV 游戏，又能在原来的位置显示了
- 3.19 亲手关掉「隐藏游戏原文」后，这部游戏下次打开还是关着
- 3.20 自己选的启动程序，不会再被换成别的；改过名字、自己优化过的也照样能启动、能点词
- 3.21 有人遇到按 Alt+H 之后整个游戏盖着一片灰，我们按推断的原因修了，自己没能重现，还碰到请告诉我们
- 3.22 把文字框拉宽以后，译文会按新的宽度换行
- 3.23 「不能隐藏原文」这类提示不会再压在译文上
- 3.24 开着对话记录玩，游戏掉帧会少一些
- 3.25 显示文字的那部分意外退出时，不会再挡着游戏点不动，点「重新连接」就能接着读
- 3.26 第一次打开新游戏时，提示里写的是作品名，不再是窗口标题

**4. 修好的：译文和语音**
- 4.1 有些游戏的台词和译文会晚好几秒才出来，现在不用等了，读坏的乱码也不会再当成译文
- 4.2 翻译引擎回了英文时，会重新问一次，不当成中文译文
- 4.3 游戏自带的英文剧本不会再当成中文译文
- 4.4 只有日文的版本找不到中文剧本时，会照常用机器翻译，提示也说清楚了
- 4.5 给游戏换了语言以后，中文和日文的剧本还能接着配对，拿不准的就不配
- 4.6 网慢的时候，默认声音可以慢慢下完，断了会接着下
- 4.7 快进或连着点的时候，不再给跳过的句子去背景音乐，不跟游戏抢处理器
- 4.8 剧本里写明没有配音的旁白，不会再去录音
- 4.9 刚加进来的游戏，第一次玩就能听台词原声，不用等电脑空闲；旁白也不会再挂上放不出声的原声
- 4.10 电脑内存不够时，本地翻译、语音和去背景音乐不会再反复启动，去背景音乐占的内存也少了一半多

**5. 修好的：Anki 和学习**
- 5.1 你在 Anki 里改过的卡片模板，存新卡时不会再被盖掉，以前被盖掉的找不回来
- 5.2 MeguLit 在后台开着 Anki 时，你自己再打开 Anki 不会再弹「无法打开集合文件」，回 MeguLit 点「继续」就能接着复习；在后台打开 Anki 时，窗口也不会再闪一下
- 5.3 复习卡片的释义很长或窗口很小时，字、图和评分按钮不再叠在一起
- 5.4 复习时删卡要再点一次「确定删除」，不会手滑删掉
- 5.5 新分出来的 Anki 牌组沿用原来牌组的设置
- 5.6 跟着教程点得快一点，也不会漏掉步骤
- 5.7 窗口很窄时，库、顶栏和学习页的字和按钮不再被切掉，「启动选项」的菜单也不会跑偏

**6. 修好的：MeguLit 本身**
- 6.1 首页断网或服务器连不上时，不会再空着
- 6.2 玩游戏时一次启动失败或写文件失败，不会再让 MeguLit 断开；大家遇到的是不是这个原因，还要等新的日志确认
- 6.3 刚关掉 MeguLit 又马上打开，不会再没反应
- 6.4 较旧的 Windows 10（1809 之前）上，打开游戏不会再让 MeguLit 退出
- 6.5 用管理员身份运行时，打开文件夹、网页和 Steam 不用再干等，窗口也会出现在最前面
- 6.6 放在映射网络盘上的游戏，不会再显示「不在了」
- 6.7 开关「以管理员身份运行，不再询问」时，不会再改到游戏自己的文件权限
- 6.8 反馈时附的截图大一点，日志不会再跟着丢
- 6.9 桌面放在中文文件夹里的，提取的日志会好好存到桌面，不会跑到别处
- 6.10 启动动画还没放完时打开的页面，不会再淡出又淡入一遍

**7. 先收起来的**
- 7.1 悬浮框这版先没有了，以前选过它的作品会回到在原来的位置显示

macOS 请按芯片选安装包，安装前核对 SHA256SUMS-macOS.txt，再看一眼随附的安装说明

本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎点顶栏的「遇到问题？点这里反馈」告诉我们，会持续跟进修复

---

**MeguLit 1.4.49 · Windows 10 / 11 · macOS (Apple silicon / Intel)**

This version adds a few new things and fixes a serious problem, so we recommend it to everyone

**1. Read this first**
- 1.1 Versions 1.4.27 to 1.4.48 had a mistake of ours: if you turned on “Run as administrator without asking” while MeguLit had no administrator rights, and chose Yes in Windows, it changed permissions on Windows’ System32 folder, and this version no longer does that
- 1.2 After updating, look under General in Settings → Interface and general: if there is a row called “Repair Windows system folder permissions”, your PC was affected, so click Repair…, wait a few minutes and restart the PC; if the row is not there, you normally have nothing to do
- 1.3 We tried the repair on Windows 11, but not yet on Windows 10

**2. New**
- 2.1 A new Shows & films section in the library plays anime, series and films on your PC, from your own Emby, Jellyfin, WebDAV, M3U list or online video service, or from a link you paste. Click words in the subtitles to look them up and make cards, and show subtitles in several languages at once. We haven’t tried real Emby or Jellyfin servers yet
- 2.2 Search for a title in your library and results from the official stores Steam, DLsite and GOG show up too, and a click opens the store’s own page in your browser
- 2.3 You can connect your Bangumi account so that status, rating and progress in your library stay in step with your collection there, and nothing changes if you don’t connect. Settings shows step by step how to get the token
- 2.4 English, Korean and Chinese dictionaries download with one click and work for look-up and cards right away
- 2.5 Cards you make while Anki is closed are no longer lost: MeguLit keeps them and adds them once it can reach Anki
- 2.6 You can trim the voice yourself before making a card, with “Trim voice” on the word card; so far we have only tried it with synthesized speech
- 2.7 More games let MeguLit take the original voice of a line straight from the game files, so it doesn’t have to record while you play and no music gets mixed in
- 2.8 New Anki cards go into separate decks by language and by where they came from (games, novels, manga and so on), cards you already have stay where they are, and you can turn the split by source off in Settings
- 2.9 If you study more than one language, you can view words, sentences and statistics one language at a time
- 2.10 Anki can play the word and the example as soon as you turn a card: switch on “Play audio after turning a card in Anki” in Settings, which covers Japanese cards only
- 2.11 Open a PSP disc image straight in PPSSPP and the Japanese, readings and translation appear in place; we have only tried CLANNAD, and no game yet in Vita3K or PCSX2
- 2.12 MeguLit can now read the scripts of LiveMaker 2, LiveMaker 3 Pro and Mirai games, and of KiriKiri games packed into a single program; we have only tried samples and a trial version
- 2.13 For old games that need their disc, pick the disc image in Launch options. Starting from the library then inserts it and takes it out again afterwards, and games MeguLit installed from an image remember it by themselves. Games that only accept the original pressed disc still won’t start
- 2.14 You can now switch on Japanese locale right in Launch options, without looking for it elsewhere
- 2.15 “Having trouble? Send feedback” is now next to About in the top bar, in place of Help

**3. Fixed: playing games**
- 3.1 千恋＊万花 (Senren＊Banka): the first time you leave the settings page in each run, the line comes back by itself, without clicking on to the next one
- 3.2 When a new line was very similar to earlier ones, the old line used to stay up, and now it changes as it should
- 3.3 In some KiriKiri and Siglus games only the first character or the second half of a line showed, and now you get the whole line
- 3.4 銀色、遥か (Gin’iro, Haruka): lines written over two rows kept only the second half. Fixed, and tried on the full game
- 3.5 魔法使いの夜 (Witch on the Holy Night): the original would not stay hidden and our text went missing. Fixed, and tried on the full game
- 3.6 In 64-bit games on the engine of 魔法使いの夜 (Witch on the Holy Night), the game itself now tells MeguLit where the Japanese and readings go, so they sit more exactly, and slow PCs no longer split one line into two
- 3.7 蒼の彼方のフォーリズム (Aokana), Unity version: MeguLit no longer says the original can’t be hidden, and hides it and draws in place instead, but we don’t have this game either and couldn’t try it
- 3.8 In some games, such as Dark Blue, the original stayed and our text was drawn over it. Fixed, and games that already had this learn their text again after the update
- 3.9 The old line no longer flashes when you move on to the next one
- 3.10 After skipping, the old line no longer stays on the picture, and the readings of the last line are still there when you come back from a menu, without leftovers from the save page
- 3.11 When a Siglus game changes scenes, the last line no longer stays on the black screen
- 3.12 Special readings written by the game no longer end up on other lines, and readings Siglus games give to names are no longer lost
- 3.13 When the game hides its text box in auto mode, the last translation goes with it instead of staying on the picture
- 3.14 Some games dropped to a few frames per second during animations, such as 9-nine-ここのつここのかここのいろ (9-nine-:Episode 1), and we fixed the cause, but have not tried the full game ourselves
- 3.15 Readings on the first row no longer cover the game’s own name plate; so far we have only checked this in 千恋＊万花 (Senren＊Banka)
- 3.16 In some games the reading of the first word in every line was tiny and squashed. It is now as big as the others
- 3.17 In games without a profile, readings now appear together with the characters instead of after the whole line
- 3.18 RPG Maker MV games opened from a disc image or a USB drive show text in place again
- 3.19 If you turn off “Hide game source” in a game, it stays off the next time you open that game
- 3.20 The program you choose to start a game with is no longer swapped for another, and renamed or modified ones start and work for look-up too
- 3.21 Some of you saw plain grey over the whole game after pressing Alt+H; we fixed the likely cause but couldn’t reproduce it ourselves, so please tell us if you still see it
- 3.22 After you widen the text box, the translation wraps to the new width
- 3.23 Notices such as “the original can’t be hidden” no longer cover the translation
- 3.24 The game drops fewer frames while the dialogue log is open
- 3.25 If the part that shows the text quits unexpectedly, it no longer blocks clicks on the game, and Reconnect lets you carry on reading
- 3.26 The tip for a new game now shows the title of the work, not the title of its window

**4. Fixed: translation and voice**
- 4.1 In some games lines and translations came seconds late, and now there is no wait, and garbled text is no longer shown as a translation
- 4.2 If the translator answers in English when you read in Chinese, MeguLit asks once more instead of showing it
- 4.3 A game’s own English script is no longer taken for the Chinese translation
- 4.4 When a version has only Japanese and no Chinese script can be found, lines are machine-translated as usual, and the message now says so clearly
- 4.5 After you switch a game’s language, its Chinese and Japanese scripts can still be matched up, and doubtful matches are left out
- 4.6 On a slow connection the default voice can take its time to download, and picks up where it stopped
- 4.7 While you skip or click through quickly, MeguLit no longer removes the music from lines you passed, so it doesn’t compete with the game for the processor
- 4.8 Narration that the script marks as unvoiced is no longer recorded
- 4.9 A newly added game has the original voices from the first time you play, without waiting for the PC to be idle, and narration no longer gets a broken voice clip
- 4.10 When the PC is short of memory, local translation, speech and music removal no longer start over and over, and music removal uses less than half the memory it did

**5. Fixed: Anki and study**
- 5.1 Card templates you edited in Anki are no longer overwritten when a new card is saved, though edits that were already overwritten can’t be recovered
- 5.2 Opening Anki yourself while MeguLit keeps it running in the background no longer ends in a “collection could not be opened” error, and Continue in MeguLit goes on with the review. Its window no longer flashes when MeguLit starts it in the background
- 5.3 On review cards with long meanings or in a small window, the text, picture and rating buttons no longer overlap
- 5.4 Deleting a card during review asks you to confirm, so a stray click can’t delete it
- 5.5 New Anki subdecks take over the options of the deck they came from
- 5.6 Clicking quickly through a tutorial no longer skips a step
- 5.7 In a very narrow window, text and buttons in the library, top bar and study pages are no longer cut off, and the Launch options menu stays in place

**6. Fixed: MeguLit itself**
- 6.1 The home page is no longer empty when you are offline or the server can’t be reached
- 6.2 One failed start or file write while you play no longer disconnects MeguLit; whether this is what some of you ran into still has to be confirmed from new logs
- 6.3 Opening MeguLit right after closing it no longer does nothing
- 6.4 On older versions of Windows 10 (before 1809), opening a game no longer makes MeguLit quit
- 6.5 When MeguLit runs as administrator, folders, web pages and Steam open without the long wait, and their windows come to the front
- 6.6 Games on a mapped network drive no longer show as missing
- 6.7 Turning “Run as administrator without asking” on or off no longer changes the permissions of the game’s own files
- 6.8 Attaching a larger screenshot to your feedback no longer drops the logs
- 6.9 If your desktop is in a folder with a Chinese name, extracted logs now land on the desktop, not somewhere else
- 6.10 A page you open while the start-up animation is still playing no longer fades out and in again

**7. Put away for now**
- 7.1 The floating box is gone for now, and games you used it with go back to showing text in place

On macOS, choose the package for your chip, check SHA256SUMS-macOS.txt and read the included installation guide

Tested only on the developer’s machine so far; if anything still goes wrong, tell us with “Having trouble? Send feedback” in the top bar and we will keep fixing it
