<a id="zh"></a>

# 使用指南

[MeguLit](../README.md) · [简体中文](guide-zh.md) · [English](guide-en.md) · [日本語](guide-ja.md) · [Releases](https://github.com/ilynthn/MeguLit/releases)

## 它做什么

一边玩日文原版 Galgame，一边学日语。

MeguLit 直接从游戏里读出正在显示的台词，在原文旁边标上假名、配上译文。读取游戏台词不需要 OCR。遇到不认识的词，在游戏画面上点一下就能看到读音和意思，剧情不会被点着往下走。装了汉化补丁的游戏，译文直接用汉化组的。

卡住的句子可以问 AI 讲语法，有配音的台词能再听一遍。查过的词会进生词本，一键做成带截图和原声的 Anki 卡。零基础也能上手，里面有五十音和语法课。

游戏库会自动找到本机和 Steam 里的游戏，也能从 NAS、网盘和下载站拿。不玩游戏的时候，书架上有日文轻小说、网文和漫画可以看，日报每天推 Galgame 和轻小说的新闻。

界面支持简体中文、English、日本語。

<a id="zh-new"></a>

## 功能展示

[![点词查释义、读音和 Anki 制卡](assets/megulit-shot03.webp)](https://megulit.com)

### 首页

<img src="images/readme/home.webp" width="100%" alt="首页">

- 当天的问候、等级、学习活动日历和累计阅读
- 中间是你选的作品卡片，旁边竖排放着从这部作品里挑的台词；右下一排缩略图换作品
- 顶栏下面两颗胶囊：**The Seed** 讲怎么共享适配，**QQ 交流群** 点开有二维码

### 游戏库

<img src="images/readme/library.webp" width="100%" alt="游戏库：同系列作品归成合集">

<img src="images/readme/library-filters.webp" width="100%" alt="游戏库筛选面板">

- 扫描文件夹和 Steam，自动认出日文原版 EXE。同系列作品按 VNDB 的关联归成一个合集，合集名就是系列名
- 筛选按品牌、类型、题材、时长、年代、游玩状态、是否已适配、引擎、有没有中文，可以多选，每项写着有几部，没网也能筛
- 引擎看程序、封包头和剧本资源来认。多轨道、无限墙、列表三种视图，右上角一点就换

### 游戏获取

<table>
<tr>
<td width="50%"><img src="images/readme/game-acquire.webp" alt="外部网站 / NAS / 网盘"></td>
<td width="50%"><img src="images/readme/downloads.webp" alt="下载面板"></td>
</tr>
</table>

<img src="images/readme/japanese-fetch.webp" width="100%" alt="汉化版向导：在本机找到日文原版程序">

- **外部网站 / NAS / 网盘**：粘贴网址、网盘分享链接或 NAS 地址，MeguLit 自己认出类型；常用下载站有现成的按钮。在里面浏览、搜索、下载，下完自动解压、加入游戏库，账号密码加密保存
- **下载面板**：顶栏的下载按钮打开。游戏压缩包、日文数据、书架的下载都在这一处，每条按「排队 · 下载 · 校验 · 解压 · 部署」走，能暂停、继续、取消；上面一个搜索框能同时搜游戏、小说和漫画
- **缺日文一键获取**：游戏里没有日文数据时（比如只装了中文的 Steam 版），详情页写明该去哪找，点「自动获取日文数据」，MeguLit 会查本机附近的目录和备份、MeguLit 资源清单和你设置的获取工具，列出找到的来源让你选。下载后先校验哈希、解压安全，并确认解出的剧本确实是日文、和你的游戏是同一个发行版，不通过就不部署；部署前原文件先备份，可以还原。还没适配的游戏会直接告诉你。截图里是汉化版向导：MeguLit 认出 OZMAFIA!! 装的是汉化版，在同一个目录找到了日文原版程序，点「改用日文程序启动」就行

### 游戏详情

<img src="images/readme/game-detail.webp" width="100%" alt="游戏详情">

- 标题下面是认出的引擎、类型、题材和游玩时长；右边是累计阅读、关联单词、读过的字数
- 简介、Bangumi / 2DFan / 批評空間 / VNDB / Steam 的评分、阅读记录、关联单词、收录的句子和游戏档案（角色表、术语表）
- 启动游戏、零延迟翻译、换成日文、「游戏设置 · 原位显示」都在这里

### 书架

<img src="images/readme/bookshelf.webp" width="100%" alt="书架">

<img src="images/readme/book-search.webp" width="100%" alt="书架统一搜索">

- 小说和漫画放在一起，顶上的切换按全部 / 小说 / 漫画看，旁边是筛选、最近阅读和封面视图
- 搜索框常驻：本地书、成为小说家吧的网文、自建书库（OPDS、Komga、LANraragi）、漫画官方免费章节和书目一起搜，同一部作品归成一组，每个版本标着「在书架上」「可直接读」「需要网络环境」「只有书目」，按卷排开
- EPUB、PDF、TXT 和 ZIP、CBZ、CBR、RAR、7Z 漫画直接读，压缩包不用先解压；整个文件夹拖进来就导入
- 下载进度显示在封面上，下载管理器能集中暂停、继续、重试

### 发现、书籍详情和小说阅读器

<table>
<tr>
<td width="50%"><img src="images/readme/discover.webp" alt="发现"></td>
<td width="50%"><img src="images/readme/book-detail.webp" alt="书籍详情"></td>
</tr>
</table>

<img src="images/readme/novel-reader.webp" width="100%" alt="小说阅读器：真实书本模式，正文带注音">

- **发现**：图书目录（书名、作者或 ISBN）、排行（成为小说家吧日榜 / 周榜 / 月榜、青空文库、少年ジャンプ＋的官方免费章节）、成为小说家吧（用中文书名也能搜到日文原作，自动配中文版）和我的书库；点开就能读，或者导入书架
- **书籍详情**：镭射互动卡封面，中文、日文、英文读者社区的评分和短评，可以一键翻译
- **网文对照**：日文原文每段下面紧跟着中文，章节标题也有译名。中文来自网文中转自动配对的人工译本，也可以导入自己手上的汉化（TXT / EPUB / DOCX），都没有时用你配置的翻译 API
- **阅读器**：真实书本、瀑布流、普通文档三种模式，竖排横排、翻页方向、10 套阅读主题都能选；点词查词，拖一段翻译
- **漫画**：点哪个字查哪个词；日文原版和汉化版逐页对照，按住随时切换

### 阅读层

<table>
<tr>
<td width="50%"><img src="images/readme/native.webp" alt="游戏原文：CLANNAD 自己画的台词"></td>
<td width="50%"><img src="images/readme/reader.webp" alt="阅读层：CLANNAD 里的注音、译文和点读卡"></td>
</tr>
</table>

<sub>同一句台词：左边是游戏自己画的字，右边是 MeguLit 藏起原文后在原处重画的，字体、字号和描边照着原文调过，多了注音和译文；点「ラグビー部」，点读卡就出在这个词上面</sub>

两种显示方式，都不抢焦点，点它也不会让剧情往下走

- **原位显示**：游戏原来的文字位置只留空，MeguLit 在同一个位置画原文、注音和译文；名字牌、选项、回想也能这样画（按游戏在设置里打开）
- **阅读层**：浮在游戏上面，原位画不了的游戏用它；胶囊可以拖到游戏窗口外面

- **注音**优先用游戏自带的 ruby，没有再用词典和上下文
- **点读**：点一下查单词，拖一段查短语，离线词典；口语缩约和方言也认。点读卡里能听发音、加生词本、做 Anki 卡片
- **选项译文**：选项也带注音和译文，两样都能单独调
- **分角色字色**：台词按说话人上色，可以给每个角色单独改色
- 翻译支持 DeepL、Bing、Google、Gemini、DeepSeek、Sakura、Ollama 和 OpenAI 兼容接口，密钥加密存在本地；大模型翻译会带上游戏档案，角色译名前后一致
- 有配音的句子播游戏原声，没配音的才用本地 TTS
- 指针停在 MeguLit 的任何界面上时，滚轮、点击和按键都不会传到游戏

### Alt+T 面板

<img src="images/readme/altt.webp" width="100%" alt="Alt+T 面板">

游戏里按 <kbd>Alt</kbd> + <kbd>T</kbd> 呼出，再按一下收起。左边按翻译、文字、校准、内嵌、学习、语音、记录、外观、热键分页；滑杆旁边可以直接输入数字。外观页顶上三张卡是 Alt+T 菜单、对话记录、点读弹窗的实时缩略图，点哪张就调哪张。热键都能在设置里改

### 学习

<img src="images/readme/learning-review.webp" width="100%" alt="复习：接上 Anki 背自己读过的句子">

<sub>复习页接着 Anki 背卡：卡片按你自己牌组的模板显示（截图里是一张 JLPT 单词卡，例句带注音和译文），底下四个评分按钮；顶上是当前等级和今天得的经验</sub>

- **复习**：直接用 Anki 的卡片和调度，评分写回 Anki；连不上时有「重新连接 Anki」，写明连不上的原因
- **五十音**：平 / 片假名，清音、浊音、半浊音、拗音和特殊音；点格子看笔顺、发音要点和易混字。详见 [五十音](#zh-kana)
- **语法**：从 N5 一路到 N0，例句取自你读过的台词；可以定目标（比如一年后考 N3）
- **单词、句子、读过的词、词典、回收站**：查过的词进生词本，一键制卡会带上游戏截图和原声
- **成长、学习统计**：等级和经验的来源；阅读字数、时长、查词、日历、每部作品的阅读量

<table>
<tr>
<td width="50%"><img src="images/readme/learning-kana.webp" alt="五十音"></td>
<td width="50%"><img src="images/readme/learning-grammar.webp" alt="语法"></td>
</tr>
</table>

Anki 需要自己安装 Anki 和 AnkiConnect，MeguLit 可以一键装好 AnkiConnect，并在后台启动 Anki、不弹窗口。「历史」页记着每次阅读玩了多久、读了多少字，还有读过的每一句原文和译文

### 个人主页和等级

<img src="images/readme/profile.webp" width="100%" alt="个人主页资料卡">

<img src="images/readme/level.webp" width="100%" alt="学习 → 成长：等级和经验来源">

- 资料卡：背景图、头像、等级、统计和最喜欢的游戏，直接在卡片上点着改
- 在排行榜、交流区点别人的头像，能看对方公开的资料卡；不想公开就在「共享与隐私」里关掉，关的时候能马上看到别人看到的样子
- 等级是一条成长线：首页、学习页、语法页和个人主页是同一个等级。「学习 → 成长」里能看到今天和本周的经验从哪来、最近两周的走势和每种学习的每日上限：读游戏和书、查词加词、Anki 复习、五十音、语法都算，每种来源每天有上限，刷不动

### 日报

<img src="images/readme/daily.webp" width="100%" alt="日报：Galgame 新闻和今日热词">

每天一份：**Galgame**、**动画漫画**和**轻小说**三个分类，右边是从日本搜索趋势里挑出的 20 个每日热词，点一个词直接看释义和例句，也能做成 Anki 卡片

### 社区

<img src="images/readme/community.webp" width="100%" alt="社区：轻小说排行（Bangumi）">

分成**阅读榜**、**每周热词**、**Gal / 轻小说 / 乙游**三个作品榜（数据来自 VNDB、Bangumi、AniList）、**关注**和**交流**，也能提交「适配请求」。不登录也能看，登录后才能上榜和发言

### 教程中心和页面引导

<img src="images/readme/tutorial.webp" width="100%" alt="教程中心">

- 顶栏「教程」打开教程中心：按第一次使用、阅读层、翻译、查词、Anki、书架、缺日文数据、常见问题分组，每条写着要几秒；能搜，比如搜「没有字」「Anki」。点开一条，左边播放真实窗口的演示，右边是分步说明，「带我做一遍」会在真实页面上一步步高亮，学会了点「我学会了」打勾
- 每个页面右上角都有「?」，随时打开这一页的讲解；第一次进入新页面会问一句要不要看 30 秒引导，可以「不再提示」
- 第一次进游戏有 16 步新手引导：校准当前句、拖动文本框、改字号和颜色、点词查词，每步亲手点一次

### 工具

<img src="images/readme/tools.webp" width="100%" alt="工具页">

修复、清理和备份工具都在这里，按「修复游戏」「清理与空间」等用途分组。每张卡写清做什么、什么时候用、会动哪些东西、能不能撤销；顶上一排「遇到问题」按症状直接跳到对应的工具，比如「游戏里没有字」「读到的是中文或英文」「硬盘空间不够」

### 设置

<table>
<tr>
<td width="50%"><img src="images/readme/settings-dark.webp" alt="设置：深色主题"></td>
<td width="50%"><img src="images/readme/settings-light.webp" alt="设置：浅色主题"></td>
</tr>
</table>

- 左边按用途分成外观、游戏中、翻译与查词、学习、书架与游戏库、账号与数据六组；顶上的搜索框支持拼音，搜到会跳过去并闪一下那一项
- 看不出效果的设置都有即时预览；有取色、撤销，也能按游戏单独设置
- 深色和浅色两套主题，每一页都调过

### 传火碑

一座石砌的 3D 教堂，碑立在中央，刻着为各部作品分享过校准的玩家署名。场景跟着电脑的时间走：白天有日光，黄昏点起火把，夜里有月光。滚轮拉近拉远，按住拖动换角度；离开页面就释放显存

### 账号和自动更新

- 桌面端和官网都能设置、修改密码；收藏的句子、单词本和阅读进度会同步到个人主页
- **自动更新**：每次启动联网检查一次，有新版本在后台下载，下完先校验，再由你选「重启并更新」或「稍后」；也可以随时到「关于」页点「检查更新」。只替换程序文件，游戏库、学习记录和设置都会保留
- **关于**页有一键上传问题反馈、更新日志和 QQ 交流群入口

<br>

<a id="zh-kana"></a>

## 五十音

给零基础的人：先认得每一个假名，再到游戏里把它读出来

**学习 → 五十音 → 开始学习**。主页记住你学到哪一课，右边是平假名熟悉度；五十音图里有平 / 片假名，清音、浊音・半浊音、拗音和特殊音四类，点格子看笔顺、发音要点和易混字

- **一课四步**：认识 → 辨认 → 回忆 → 混合。笔顺、字源、例词，还有你自己玩过的游戏里含这个假名的台词
- **假名游戏**：三种玩法、四档难度，规则都写在面板上；结算有达成率、判定、答题轨迹和错题分析，可以一键错题再挑战
- **学习手帐**：熟悉度、到期复习（1 → 3 → 7 → 21 天）、个人最佳

<details>
<summary><b>玩法、难度和评分规则</b></summary>

<br>

| 玩法 | 怎么玩 |
|---|---|
| 行段识别 | 看到「き」，答出 か行 · い段。键盘先按 <kbd>k</kbd> 再按 <kbd>i</kbd> |
| 前后假名 | 按 あいうえお…わをん 的顺序说出前一个和后一个，空位直接跳过 |
| 平片转换 | 看平假名写片假名，反过来也一样。可以用日语输入法（<kbd>F7</kbd> / <kbd>F6</kbd>），也可以按 <kbd>K</kbd> 打开屏幕假名键盘 |

| 难度 | 规则 |
|---|---|
| 入门 | 只考学过的假名，不限时，每题可看提示 |
| 标准 | 全部清音，每题限时，整局 3 次提示 |
| 进阶 | 加入浊音、拗音和易混字，限时更短 |
| 挑战 | 总计 90 秒，错 3 次结束，没有提示 |

- 每道题是一个音符：普通假名算 TAP，最容易认错的几组（シ / ツ、ソ / ン、ぬ / め、ね / れ / わ…）算 **BREAK**，分量是 5 倍
- 答得快是 CRITICAL PERFECT，稍慢 PERFECT，再慢 GREAT；用了提示算 GOOD，答错或超时算 MISS
- 基础 100% 加 BREAK 奖励最多 1%，**满分 101.0000%**，评级从 SSS+ 到 D

快捷键：<kbd>Enter</kbd> 下一个，<kbd>Space</kbd> 发音，<kbd>←</kbd> <kbd>→</kbd> 切换假名，答题时按 <kbd>1</kbd>–<kbd>4</kbd>

</details>

<sub><b>汉字读音</b> · 学完假名可以玩《漢字でGO!》。MeguLit 只是在窗口里原样打开 PLiCy 上的官方页面（作者 Micelle，含广告），<b>不是 MeguLit 的一部分</b>；不想在 MeguLit 里玩，可以点「在浏览器打开」</sub>

<br><br>

<a id="zh-install"></a>

## 安装

> [!IMPORTANT]
> **游戏剧情必须是日文原文**。MeguLit 读的是游戏正在显示的台词，剧情被汉化后读到的就不是日文。只汉化了菜单、剧情仍是日文的游戏不受影响；汉化版可以先试试「工具 → 换成日文」

1. 去 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载 Windows 安装程序并双击。已经装过的话，直接在 MeguLit 内更新
2. 选择安装位置和快捷方式，点「安装」下载运行组件（约 565 MB，含注音词典和 AivisSpeech 语音引擎，需要约 1.8 GB 空间）。安装程序会按需安装微软 Visual C++ x64 运行库
3. 选好放游戏的文件夹，等游戏库扫描完
4. 点一部作品 →「启动游戏」，**用窗口模式玩**
5. 零基础的话，先去 学习 → 五十音

之后每次启动会自动检查更新，只换程序文件，游戏库、学习记录和设置都保留

需要 Windows 11 / 10 x64 和 Microsoft Edge WebView2 Runtime

<br>

<a id="zh-seed"></a>

<div align="center">

<a href="../The%20Seed"><img src="assets/the-seed.webp" width="900" alt="The Seed"></a>

</div>

> [!NOTE]
> **The Seed**
>
> 以前一直想用一套通用内核适配所有游戏，结果修好一个，另一个游戏就又出问题了，来回很多遍都搞不好，很折磨人
>
> 所以换个做法：MeguLit 的内核和各引擎的画字函数管大框架，每个游戏、每个版本单独一份差分，这就是 The Seed
>
> - 几 KB 的纯数据，没有代码，也不会带你电脑上的路径和个人信息
> - 每个游戏只动自己那份，互不打扰。做好了的就是做好了，以后更新也不会被连累
> - 认 exe、封包、剧本指纹、Steam / VNDB 编号，补丁版、汉化版、不同发行版都能找到自己那颗
> - 玩的时候一直在自检，丢句、没选项、原文没藏住就先退回读模式并上报，我们把那份差分修好，热更新送到大家手上
>
> 现在 [`The Seed/`](../The%20Seed) 里已经种下了一百多部游戏。读取、自动回传和热更新从 1.4.22 起已经上线，大家玩得越多，长出来的就越多
>
> <sub>名字致敬《刀剑神域》里的 The Seed；共享的思路致敬当年大家在论坛上互相贴的 Textractor 钩子码 · Named after <i>Sword Art Online</i>'s The Seed; the sharing idea is a nod to the Textractor hook codes people used to post for each other · 名前は『ソードアート・オンライン』の The Seed から。共有の発想は、かつて皆で貼り合った Textractor のフックコードへのオマージュ</sub>

<br>

<a id="zh-qq"></a>

## 交流群

<a href="https://qm.qq.com/q/C95LXYb5Sg"><img src="assets/qq-group-qr.png" width="200" alt="MeguLit QQ 群 1131267542 二维码"></a>

QQ 群：**1131267542** &nbsp;·&nbsp; 手机 QQ 扫码，或者[点这里用网页加群](https://qm.qq.com/q/C95LXYb5Sg)

遇到问题、想适配的游戏、学日语的心得，都可以来群里说。MeguLit 首页 The Seed 旁边的「QQ 群」胶囊也有这张二维码，「用电脑 QQ 加群」能直接打开电脑 QQ 的加群窗口

<a id="faq"></a>

## 常见问题

<details open>
<summary><b>全屏玩的时候翻译显示不全，或者文字跑到了桌面上</b></summary>

<br>

请把游戏切到**窗口模式**。独占全屏下游戏会盖住其他所有窗口，阅读层没法稳定地画在游戏上面。窗口拉大一点也没关系

</details>

<details>
<summary><b>读到的是乱码，或者根本不是日文</b></summary>

<br>

剧情必须是日文原文。汉化版先试试「工具 → 换成日文」；乱码的话在 <kbd>Alt</kbd> + <kbd>T</kbd> 里重选文本流

</details>

<details>
<summary><b>更新会不会弄丢我的数据</b></summary>

<br>

不会。自动更新只替换程序文件，`data`、`logs`、`cache`、`runtime`、`models` 都不碰。旧的 `MeguLit.exe` 还会留一份 `MeguLit.rollback-update.exe`

</details>

<details>
<summary><b>更新失败，或者重启后还是旧版本</b></summary>

<br>

最常见的原因是**杀毒软件误判**。火绒、360、腾讯电脑管家、Windows 安全中心有时会把 MeguLit 的安装脚本或程序当成可疑文件拦下或隔离，更新就装不上。MeguLit 是开源软件，源码都在这个仓库里，可以放心放行

1. 在系统托盘（任务栏右下角）右键 MeguLit 图标 → 退出，确认它彻底关掉了
2. 打开你的杀毒软件，在「隔离区 / 恢复区 / 保护历史记录」里找有没有被拦的 MeguLit 文件。有的话选「恢复」，再把 MeguLit 的安装文件夹（`MeguLit.exe` 所在的那个文件夹）加进「信任区 / 白名单 / 排除项」
3. 重新打开 MeguLit，点一次检查更新，等它自己重启
4. 还是旧版本的话，去 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载完整包并**完整解压**。先退出 MeguLit，把解压出来的 `MeguLit` 文件夹里的全部文件复制到你的安装文件夹，提示重名时选「替换目标中的文件」。游戏库、学习记录、设置和已下载的运行组件都会保留，不用重新下载

解压时提示「文件包含病毒或潜在的垃圾软件」，就是被杀毒软件拦了，按第 2 步放行后重新解压。还不行就到 [交流群](#zh-qq) @lazydoll 说「反馈」，附上杀毒软件里显示的威胁名称和 `logs\update.log`（群里 bot 会先去掉路径和用户名）。要发到公开的 [Issues](https://github.com/ilynthn/MeguLit/issues)，请先把日志里的文件路径和 Windows 用户名删掉或换成 `***`

</details>

<details>
<summary><b>Anki 连不上</b></summary>

<br>

先打开 Anki，并装好 AnkiConnect（MeguLit 里可以一键安装）。端口 8765 被别的程序占用也会连不上

</details>

<details>
<summary><b>某个游戏读不到文字</b></summary>

<br>

不同引擎差别很大。请在「关于 → 一键上传问题反馈」告诉我们，或者在 [Issues](https://github.com/ilynthn/MeguLit/issues) 留下游戏名

</details>

<br>

## 支持哪些游戏

KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity 等主流引擎有读取适配，具体支持程度因作品和版本而异。每个引擎能做到哪一步（读原文、对汉化、内嵌），按版本查 [The Seed](../The%20Seed)，另有 [历史普查](engine-coverage.md)

读不到的游戏请在 [Issues](https://github.com/ilynthn/MeguLit/issues) 留下游戏名

## 现在能做什么

| 功能 | 状态 | 说明 |
|---|:---:|---|
| 抓取游戏文本 | ✅ | 基于 LunaHook 和自有读取器，自动挑文本流，不对可以手动换 |
| 原位显示 | ✅ | 游戏原位只留空，MeguLit 在原位画原文、注音、翻译；名字牌、选项、回想按游戏打开 |
| 阅读层 · 注音 · 点读 | ✅ | 游戏自带 ruby 优先；点读不推进剧情；选项也有译文和注音 |
| 分角色字色 | ✅ | 台词按说话人上色，每个角色可以单独改色 |
| Alt+T 面板 · 热键 | ✅ | 按面板分组，滑杆可输入数字，热键可自定义（含鼠标侧键）；胶囊可拖出游戏窗口 |
| 汉化补丁对照 | ✅ | 已装的汉化当译文，零延迟 |
| 实时翻译 · AI 讲解 | ✅ | 多家翻译和大模型接口，密钥加密存在本地 |
| 游戏原声 · 本地语音 | ✅ | 有配音播原声，没配音用本地 TTS |
| 游戏库 · 启动器 | ✅ | 扫文件夹和 Steam，自动认日文原版 EXE；同系列归合集，按品牌、类型、引擎等筛选；三种视图 |
| 游戏获取 | ✅ | 外部网站 / NAS / 网盘入口、统一下载面板；缺日文数据一键获取，原文件备份可还原 |
| 首页 | ✅ | 问候、学习活动、累计阅读，作品卡片和台词；The Seed、QQ 交流群入口 |
| The Seed | ✅ | 每个游戏每个版本一份差分，认出就用，校准共享、热更新；目录按游戏社折叠 |
| 生词本 · Anki | ✅ | 单词、例句、回收站；制卡带截图和原声；复习直接用 Anki 的调度 |
| 学习统计 · 等级 | ✅ | 统计按年 / 月 / 周 / 日切换；等级是一条成长线，所有学习行为记经验 |
| 五十音 · 语法课 | ✅ | 五十音含清音、浊音、拗音和特殊音，三个小游戏；语法 N5–N0 |
| 书架 | ✅ | 小说和漫画；本地、公开书源、自建书库统一搜索；网文日中对照；压缩包直接读 |
| 日报 | ✅ | Galgame、动画漫画、轻小说新闻和每日热词 |
| 社区 | ✅ | 作品榜、每周热词、交流和适配请求 |
| 教程中心 · 页面引导 | ✅ | 每页右上角「?」打开讲解；进游戏有 16 步新手引导 |
| 工具页 | ✅ | 修复、清理和备份工具按用途分组，写清会动什么、能不能撤销 |
| 传火碑 | ✅ | 3D 页面，刻着分享过校准的玩家署名 |
| 账号 · 个人主页 | ✅ | 资料卡（背景、等级、统计、最喜欢的游戏），共享可关；收藏、单词本和阅读进度同步到网页 |
| 自动更新 · 备份恢复 | ✅ | 只换程序文件；备份恢复失败自动回滚 |
| 本地翻译模型 | ✅ | 需要显卡，在设置里下载 |

## 接下来

- [ ] **第四个假名小游戏：太鼓风节奏游戏**，随机用你装的 Galgame 的 BGM，检测 BPM 和鼓点，跟着节奏认假名
- [ ] 五十音学习的英文、日文界面
- [ ] 保住游戏原生 LOG 里的原文；开场、章节标题、独立字幕
- [ ] 更多学习语言，以及 Galgame 以外的游戏

## 从源码构建

只开发主线时，可以保留 main 的完整历史，省去其他分支和标签的下载

```sh
git clone --single-branch --branch main --no-tags https://github.com/ilynthn/MeguLit.git
```

需要对比分支、查标签或发布时，请获取相应引用。改动选测需要与 `origin/main` 的共同祖先，见 [开发规则](dev-rules.md)

```powershell
.\Build.ps1 -Check
```

需要 Rust（Tauri）、Node.js 和 .NET Framework 的 C# 编译器

只跑测试：`.\Build.ps1 -TestsOnly` 跑全部；`.\Build.ps1 -TestsChanged` 只跑和 origin/main 相比改动涉及的测试，改到测试运行器、CI 配置这类公共部分时自动跑全部

## 仓库结构

- `desktop/`：Tauri 桌面宿主（Rust），启动本地服务、管理窗口
- `services/`、`core/`：本地服务和内核，负责游戏识别、钩子、读音、翻译、查词、Anki 和设置
- `web/`：主界面；`web/reader/` 是盖在游戏上的阅读层
- `native/`：注入游戏的 C++ 钩子 DLL 和 C# 辅助程序
- `engine/`：Rust 离线剧本读取器，解包、解密、解析各引擎剧本
- `The Seed/`：每部游戏、每个发行版本的适配差分，只含配置
- `setup/`：安装器和运行组件安装脚本
- `relay/`：在线服务（Cloudflare Worker），负责诊断回传、共享适配和适配包分发
- `site/`：官网和下载镜像
- `tools/`：构建、发版、适配和维护工具
- `validation/`：测试
- `docs/`：设计文档、接口说明和会话笔记，从 [docs/README.md](README.md) 进入
- `preserved/`：改编过的 LunaHook 源码和旧版应用代码，只作参考，原生自测和测试按路径引用
- `.github/`：CI 和签名工作流

根目录文件：`Build.ps1` 构建和测试，`Release.ps1` 发版（仅维护者），`Install MeguLit.cmd` 随安装包发布的安装入口，`notes.md` 本次版本的更新说明，`HANDOFF.md` 和 `HANDOFF-done.md` 任务认领，`AGENTS.md` 贡献规则，`PRODUCT.md` 产品定位，`THIRD-PARTY.md` 第三方许可

## 致谢

[LunaHook](https://github.com/HIllya51/LunaHook)（文本 Hook）· [JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html)（词典）· [SudachiDict](https://github.com/WorksApplications/SudachiDict)（分词）· [KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel，CC BY-SA 3.0，笔顺）· [AivisSpeech](https://aivis-project.com/)（语音）· [Tauri](https://tauri.app/) · [Anki](https://apps.ankiweb.net/) & AnkiConnect · [Tomoyo](https://github.com/46daishi/tomoyo)（最早的灵感） <!-- @legacy-tomoyo -->

推荐游戏：[漢字でGO!](https://plicy.net/GamePlay/155561)（Micelle · PLiCy），只是推荐，与 MeguLit 无关

GPL-3.0-or-later，见 [LICENSE](../LICENSE)；第三方组件按各自许可证，见 [THIRD-PARTY.md](../THIRD-PARTY.md)
