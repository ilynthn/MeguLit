<div align="center">

<a href="https://megulit.com"><img src="docs/assets/megulit-shot03.webp" width="900" alt="MeguLit：点一下 Galgame 文字框里的词，读音、释义和 Anki 按钮就出现在原文旁边"></a>

</div>

<br>

<div align="center">

<img src="docs/assets/logo.png" width="480" alt="MeguLit">

<h3>Click any word in a Japanese visual novel to look it up — translation and furigana right beside the original</h3>
<h3>在 Galgame 里点哪个词查哪个词，翻译和注音就在原文旁边</h3>

<sub>Reads text straight from the game — no OCR, no second window · 直接从游戏里读出原文，不用 OCR，不开第二个窗口</sub>

<br><br>

[![Website](https://img.shields.io/badge/website-megulit.com-e0a84b?style=flat-square)](https://megulit.com)
[![Version](https://img.shields.io/github/v/release/ilynthn/MeguLit?style=flat-square&label=version&color=e0a84b)](https://github.com/ilynthn/MeguLit/releases/latest)
[![Platform](https://img.shields.io/badge/Windows%2010%20%2F%2011-x64-3b2124?style=flat-square)](#zh-install)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8b1e2d?style=flat-square)](LICENSE)
[![Sponsor](https://img.shields.io/badge/%E2%99%A1-Sponsor-c8323c?style=flat-square)](https://github.com/sponsors/ilynthn)
[![QQ 群](https://img.shields.io/badge/QQ%20%E7%BE%A4-1131267542-c8323c?style=flat-square)](https://qm.qq.com/q/C95LXYb5Sg)

**[下载 v1.4.40](https://github.com/ilynthn/MeguLit/releases/latest)** &nbsp;·&nbsp; **[官网 megulit.com](https://megulit.com)** &nbsp;·&nbsp; [简体中文](#zh) &nbsp;·&nbsp; [English](#en) &nbsp;·&nbsp; [日本語](#ja) &nbsp;·&nbsp; [常见问题](#faq) &nbsp;·&nbsp; [QQ 群 1131267542](#zh-qq) &nbsp;·&nbsp; [更新日志](https://github.com/ilynthn/MeguLit/releases) &nbsp;·&nbsp; [♡ 赞赏](#support)

<br>

<img src="docs/images/readme/home.jpg" width="900" alt="MeguLit 首页">

</div>

<br>

> [!WARNING]
> 还在积极开发中，功能、数据格式和界面随时可能变 &nbsp;·&nbsp; Still in active development &nbsp;·&nbsp; 開発中です

<br>

<div align="center">

<a href="The%20Seed"><img src="docs/assets/the-seed.jpg" width="900" alt="The Seed"></a>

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
> 现在 [`The Seed/`](The%20Seed) 里已经种下了一百多部游戏。读取、自动回传和热更新从 1.4.22 起已经上线，大家玩得越多，长出来的就越多
>
> <sub>名字致敬《刀剑神域》里的 The Seed；共享的思路致敬当年大家在论坛上互相贴的 Textractor 钩子码 · Named after <i>Sword Art Online</i>'s The Seed; the sharing idea is a nod to the Textractor hook codes people used to post for each other · 名前は『ソードアート・オンライン』の The Seed から。共有の発想は、かつて皆で貼り合った Textractor のフックコードへのオマージュ</sub>

<br>

<a id="zh"></a>

# 简体中文

## 它做什么

你照常玩日文原版，MeguLit 在旁边帮你读

- **点读**：直接点游戏里的词，读音、释义马上出来；拖一段查短语。点了不会推进剧情
- **原文**：直接从游戏里读出正在显示的台词，不截图、不 OCR，字不会认错
- **翻译和注音**：写在原文旁边，不盖住游戏画面。装过汉化补丁的话，直接用汉化组的译文，一句不等
- **AI 讲解**：选中词或整句，让 AI 讲语法和语境
- **声音**：有配音的句子播游戏原声，没配音的才用本地语音
- **学习**：查过的词进生词本，一键做成带截图和原声的 Anki 卡片；零基础可以从五十音和语法课开始
- **游戏之外**：文库里读日文轻小说和电子书（日中对照），日报看 Galgame 和轻小说新闻，社区里有作品榜、每周热词和交流

界面有简体中文、English、日本語。主要面向学日语的中文 / 英文用户，反过来用日语学中文或英文也可以

<a id="zh-new"></a>

## 最近更新

### 1.4.26

- **新图标和新手引导**：深石榴红的魔导书；前 5 次进游戏会一步步介绍胶囊、Alt+T 菜单和文字设置，可以跳过，「教程」里能重看
- **阅读层**：胶囊可以拖到游戏窗口外面放，位置会记住；台词按说话人上色，可以分角色改色；选项译文和选项注音可调
- **热键自定义**：Alt+M / T / H / L 都能改，鼠标侧键也能绑
- **口语查词**：点读认得口语缩约和方言语尾（舐めんなし 这类）；可以导入个人辞典，也接入了 Weblio
- **零延迟汉化识别**：放在游戏目录里的汉化、汉化启动程序、官方多语言版，都能直接当译文用
- **文库和电子书**：在 MeguLit 里读轻小说和电子书，也能联网找书
- **个人中心**：官网上的个人主页，收藏的句子能点读查词，单词本和阅读进度从电脑自动同步过去

### 下个版本（已经合进 main）

- **首页**：The Seed 和 QQ 交流群两颗胶囊居中放在顶栏下面；换卡的溶解改成柔和的噪点蒙版
- **社区**：顶栏的「广场」改名「社区」。三个作品榜、按作品排名、每周热词（只算实词），还有交流和适配请求
- **日报**：新增「轻小说」分类
- **文库**：内置「成为小说家」和「哔哩轻小说」书源，可以日中对照着读
- **学习**：五十音补上拗音和特殊音，平 / 片假名切换着看；复习页加了「重新连接 Anki」
- **传火碑**：顶栏新增的 3D 页面，一座石砌的教堂，碑上刻着为各部作品分享过校准的玩家署名
- **账号**：桌面端和官网都能设置、修改密码
- **游戏库**：刷新不再等联网，先出列表，VNDB 信息放到后台补

### 更早

| | |
|---|---|
| **内嵌显示** | 原文、注音、翻译直接画进游戏里，选项按钮也能内嵌。新支持 ファタモルガーナの館（海市蜃楼之馆）、沙耶の唄（沙耶之歌）HD、魔法使いの夜（魔法使之夜）整页、euphoria、穢翼のユースティア（秽翼的尤斯蒂娅）等 |
| **游戏原声** | 有配音的句子一律播游戏自己的 CV：CLANNAD、千恋＊万花（千恋万花）、WHITE ALBUM2（白色相簿2）等；Anki 录音自动去掉背景音乐 |
| **语法课** | 从 N5 一路到 N0（含 2025–2026 流行语），例句来自你读过的台词 |
| **The Seed** | 每个游戏、每个版本一份几 KB 的差分，认出游戏就用调好的设置，大家的校准自动共享、热更新送到手上 |
| **零延迟翻译** | 你装过的汉化补丁直接当译文，KiriKiri、BGI、Siglus、YU-RIS、Artemis、Ren'Py 等引擎都能对上；没汉化的句子提前机翻 |
| **汉化版换回日文** | Steam 中文 / 英文版一键换回日文，也能用日文原版的压缩包、文件夹或光盘镜像对照替换，全部备份、一键还原 |

更早的更新见 [Releases](https://github.com/ilynthn/MeguLit/releases)

<br>

## 功能预览

下面的截图都是 MeguLit 自己的界面。首页、游戏库和学习页来自真实的使用数据，Alt+T 面板只有界面

### 首页

<img src="docs/images/readme/home.jpg" width="100%" alt="首页">

- 当天的问候、学习活动日历和累计阅读，一眼看到这几天读了多少
- 中间是你选的作品卡片，右下一排缩略图换作品；卡片可以拖着转，换卡时画面慢慢溶解
- 卡片旁边竖排放着从这部作品里挑的台词，点「选择台词」能自己挑
- 顶栏下面两颗胶囊：**The Seed** 讲怎么共享适配，**QQ 交流群** 点开有二维码

### 游戏库

<img src="docs/images/readme/library.jpg" width="100%" alt="游戏库">

- 扫描文件夹和 Steam，自动认出日文原版 EXE，系列作品自动归到一起
- 三种视图：**多轨道**、**无限墙**、**列表**，右上的开关一点就换；每打一个字母，不相关的封面就散开
- 点封面进作品详情：简介、各站评分、阅读记录、关联单词和收藏的句子，启动游戏也在这里
- 刷新不用等联网，先出列表，VNDB 的信息放到后台补

1. 第一次打开时选好放游戏的文件夹，MeguLit 会自动找出日文原版 EXE
2. 点封面进入作品详情，点「启动游戏」。需要转区的游戏可以单独开 Locale Emulator
3. 游戏启动后阅读层自动接上，按 <kbd>Alt</kbd> + <kbd>T</kbd> 呼出菜单

### The Seed

每个游戏、每个版本一份几 KB 的差分，全是纯数据。认出游戏就直接用调好的设置，你玩的时候帮它调好的，下一个人打开就能用。首页的 The Seed 胶囊里有说明，点「看看都有哪些游戏」能看到已经种下的作品：按游戏社折叠，只展开第一个，每部写着引擎和是否实测过

### 阅读层

两种显示方式，都不抢焦点，点它也不会让剧情往下走

- **内嵌**：原文、注音、翻译直接画进游戏的文本框位置，选项按钮也一样
- **阅读层**：浮在游戏上面，内嵌不了的游戏用它；胶囊可以拖到游戏窗口外面

- **注音**优先用游戏自带的 ruby，没有再用词典和上下文
- **点读**：点一下查单词，拖一段查短语，离线词典；口语缩约和方言也认
- **选项译文**：选项也带注音和译文，两样都能单独调
- **分角色字色**：台词按说话人上色，可以给每个角色单独改色
- 翻译支持 DeepL、Bing、Google、Gemini、DeepSeek、Sakura、Ollama 和 OpenAI 兼容接口，密钥加密存在本地
- 选中词或整句，让 AI 讲语法和语境
- 有配音的句子播游戏原声，没配音的才用本地 TTS
- 每部作品单独记字体、颜色和位置

### Alt+T 面板

<img src="docs/images/readme/altt.jpg" width="100%" alt="Alt+T 面板">

游戏里按 <kbd>Alt</kbd> + <kbd>T</kbd> 呼出，再按一下收起。按面板分组：文字、注音、翻译、声音和外观，滑杆旁边可以直接输入数字，顶上有实时预览；常用的放在前面，其余收进「更多」。热键都能在设置里改

### 学习

<img src="docs/images/readme/learning-review.jpg" width="100%" alt="复习：接上 Anki 背自己读过的句子">

<sub>复习页接着 Anki 背卡：原句带注音、词义、译文，还有出处游戏和当时的截图，底下四个评分按钮</sub>

- **复习**：直接用 Anki 的卡片和调度，评分写回 Anki；连不上时有「重新连接 Anki」，写明连不上的原因
- **五十音**：平 / 片假名，清音、浊音、半浊音、拗音和特殊音；点格子看笔顺、发音要点和易混字。详见 [五十音](#zh-kana)
- **语法**：从 N5 一路到 N0，例句取自你读过的台词；还有「哪一句是日本人会说的」这类动手玩的练习
- **单词、句子、读过的词、词典、回收站**：查过的词进生词本，一键制卡会带上游戏截图和原声；没配音的旁白用本地 TTS 补
- **学习统计**：阅读字数、时长、查词、日历、每部作品的阅读量、字数走势和阅读时段

<img src="docs/images/readme/learning-kana.jpg" width="100%" alt="五十音">

<img src="docs/images/readme/learning-grammar.jpg" width="100%" alt="语法">

Anki 需要自己安装 Anki 和 AnkiConnect，MeguLit 可以一键装好 AnkiConnect。「历史」页记着每次阅读玩了多久、读了多少字，还有读过的每一句原文和译文

### 文库

在 MeguLit 里读日文轻小说和电子书：本地的 EPUB、PDF 放进书架，也能联网找书（内置「成为小说家」「哔哩轻小说」书源）。可以日中对照着读，右边是当前页的译文；点词也能查

### 日报

每天一份：**Galgame** 新闻、**动画漫画**和**轻小说**三个分类，右边是从日本搜索趋势里挑出的 20 个每日热词，点一个词直接看释义和例句，也能做成 Anki 卡片

<img src="docs/images/readme/daily.jpg" width="100%" alt="日报：Galgame 新闻和今日热词">

### 社区

登录账号后可以参与：**作品榜**有三张，按作品排名；**每周热词**和新收录单词只算实词；**交流**里可以发帖、回帖，也能提交「适配请求」。不登录也能看

<img src="docs/images/readme/community.jpg" width="100%" alt="社区：阅读榜（其他玩家的名字已模糊）">

### 传火碑

一座石砌的 3D 教堂，碑立在中央，刻着为各部作品分享过校准的玩家署名。场景跟着电脑的时间走：白天有日光，黄昏点起火把，夜里有月光。滚轮拉近拉远，按住拖动换角度；离开页面就释放显存

### 设置、账号和自动更新

- 设置里有账号和密码：桌面端和官网都能设置、修改密码；个人中心（官网上的个人主页）收藏的句子、单词本和阅读进度会自动同步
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
> **游戏剧情必须是日文原文**。MeguLit 读的是游戏正在显示的台词，剧情被汉化后读到的就不是日文。只汉化了菜单、剧情仍是日文的游戏不受影响；汉化版可以先试试「工具 → 汉化版换回日文」

1. 去 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载 Windows 安装程序并双击。已经装过的话，直接在 MeguLit 内更新
2. 选择安装位置和快捷方式，点「安装」下载运行组件（约 565 MB，含注音词典和 AivisSpeech 语音引擎，需要约 1.8 GB 空间）。安装程序会按需安装微软 Visual C++ x64 运行库
3. 选好放游戏的文件夹，等游戏库扫描完
4. 点一部作品 →「启动游戏」，**用窗口模式玩**
5. 零基础的话，先去 学习 → 五十音

之后每次启动会自动检查更新，只换程序文件，游戏库、学习记录和设置都保留

需要 Windows 10 / 11 x64 和 Microsoft Edge WebView2 Runtime

<br>

<a id="zh-qq"></a>

## 交流群

<a href="https://qm.qq.com/q/C95LXYb5Sg"><img src="docs/assets/qq-group-qr.png" width="200" alt="MeguLit QQ 群 1131267542 二维码"></a>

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

剧情必须是日文原文。汉化版先试试「工具 → 汉化版换回日文」；乱码的话在 <kbd>Alt</kbd> + <kbd>T</kbd> 里重选文本流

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

KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity 等主流引擎都能读。每个引擎能做到哪一步（读原文、对汉化、内嵌），见 [引擎覆盖表](docs/engine-coverage.md)

读不到的游戏请在 [Issues](https://github.com/ilynthn/MeguLit/issues) 留下游戏名

## 现在能做什么

| 功能 | 状态 | 说明 |
|---|:---:|---|
| 抓取游戏文本 | ✅ | 基于 LunaHook 和自有读取器，自动挑文本流，不对可以手动换 |
| 内嵌显示 | ✅ | 原文、注音、翻译画进游戏；选项按钮也支持 |
| 阅读层 · 注音 · 点读 | ✅ | 游戏自带 ruby 优先；点读不推进剧情；选项也有译文和注音 |
| 分角色字色 | ✅ | 台词按说话人上色，每个角色可以单独改色 |
| Alt+T 面板 · 热键 | ✅ | 按面板分组，滑杆可输入数字，热键可自定义（含鼠标侧键）；胶囊可拖出游戏窗口 |
| 汉化补丁对照 | ✅ | 已装的汉化当译文，零延迟 |
| 实时翻译 · AI 讲解 | ✅ | 多家翻译和大模型接口，密钥加密存在本地 |
| 游戏原声 · 本地语音 | ✅ | 有配音播原声，没配音用本地 TTS |
| 游戏库 · 启动器 | ✅ | 扫文件夹和 Steam，自动认日文原版 EXE；多轨道 / 无限墙 / 列表三种视图 |
| 首页 | ✅ | 问候、学习活动、累计阅读，作品卡片和台词；The Seed、QQ 交流群入口 |
| The Seed | ✅ | 每个游戏每个版本一份差分，认出就用，校准共享、热更新；目录按游戏社折叠 |
| 生词本 · Anki | ✅ | 单词、例句、回收站；制卡带截图和原声；复习直接用 Anki 的调度 |
| 学习统计 · 等级段位 | ✅ | 年 / 月 / 周 / 日，每块单独切换 |
| 五十音 · 语法课 | ✅ | 五十音含清音、浊音、拗音和特殊音，三个小游戏；语法 N5–N0 |
| 文库 | ✅ | 轻小说和电子书，联网书源，日中对照 |
| 日报 | ✅ | Galgame、动画漫画、轻小说新闻和每日热词 |
| 社区 | ✅ | 作品榜、每周热词、交流和适配请求 |
| 传火碑 | ✅ | 3D 页面，刻着分享过校准的玩家署名 |
| 账号 · 个人中心 | ✅ | 桌面端和官网都能设置密码；收藏、单词本和阅读进度同步到网页 |
| 自动更新 · 备份恢复 | ✅ | 只换程序文件；备份恢复失败自动回滚 |
| 本地翻译模型 | ✅ | 需要显卡，在设置里下载 |

## 接下来

- [ ] **第四个假名小游戏：太鼓风节奏游戏**，随机用你装的 Galgame 的 BGM，检测 BPM 和鼓点，跟着节奏认假名
- [ ] 五十音学习的英文、日文界面
- [ ] 保住游戏原生 LOG 里的原文；开场、章节标题、独立字幕
- [ ] 更多学习语言，以及 Galgame 以外的游戏

## 从源码构建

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
- `docs/`：设计文档、接口说明和会话笔记，从 [docs/README.md](docs/README.md) 进入
- `preserved/`：改编过的 LunaHook 源码和旧版应用代码，只作参考，原生自测和测试按路径引用
- `.github/`：CI 和签名工作流

根目录文件：`Build.ps1` 构建和测试，`Release.ps1` 发版（仅维护者），`Install MeguLit.cmd` 随安装包发布的安装入口，`notes.md` 本次版本的更新说明，`HANDOFF.md` 和 `HANDOFF-done.md` 任务认领，`AGENTS.md` 贡献规则，`PRODUCT.md` 产品定位，`THIRD-PARTY.md` 第三方许可

## 致谢

[LunaHook](https://github.com/HIllya51/LunaHook)（文本 Hook）· [JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html)（词典）· [SudachiDict](https://github.com/WorksApplications/SudachiDict)（分词）· [KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel，CC BY-SA 3.0，笔顺）· [AivisSpeech](https://aivis-project.com/)（语音）· [Tauri](https://tauri.app/) · [Anki](https://apps.ankiweb.net/) & AnkiConnect · [Tomoyo](https://github.com/46daishi/tomoyo)（最早的灵感）

推荐游戏：[漢字でGO!](https://plicy.net/GamePlay/155561)（Micelle · PLiCy），只是推荐，与 MeguLit 无关

GPL-3.0-or-later，见 [LICENSE](LICENSE)；第三方组件按各自许可证，见 [THIRD-PARTY.md](THIRD-PARTY.md)

<br>

---

<a id="en"></a>

# English

**You play the Japanese original. MeguLit reads along with you.**

- **Click to look up**: click any word in the game for its reading and meaning, drag for a phrase. Clicking never advances the story
- **Original text**: read straight from the game, no screenshots or OCR, so no misread characters
- **Translation and furigana**: drawn beside the original, never covering the picture. If you have a translation patch installed, its wording is used with zero delay
- **AI explanations**: select a word or line and ask about grammar and context
- **Voice**: voiced lines play the game's own voice; local speech only fills in unvoiced lines
- **Learning**: looked-up words go to a word list and become Anki cards with a screenshot and the original audio; beginners can start with kana and grammar lessons

### What is in it

- **Home**: greeting, learning activity and total reading, the card of the work you picked with lines from it, plus the **The Seed** and **QQ group** capsules
- **Library**: scans folders and Steam, finds the Japanese original EXE, three views (Tracks, Infinite wall, Grid)
- **Reading layer**: furigana, click-to-look-up (colloquial and dialect forms too), translated and furigana'd choices, per-speaker text colours, a capsule you can drag out of the game window
- **Alt+T panel**: grouped by page, sliders take typed numbers, hotkeys are customisable
- **Learning**: Anki review with Anki's own scheduler, kana (including yoon and special sounds), grammar N5–N0
- **Library of novels**: Japanese light novels and e-books, with a Japanese–Chinese side-by-side mode
- **Daily**: Galgame, anime/manga and light-novel news, plus 20 hot words a day
- **Community**: work charts, weekly hot words, discussion and adaptation requests (formerly "Plaza")
- **Torch monument (传火碑)**: a 3D page with the names of players who shared calibrations
- **The Seed**: one small data diff per game and release, shared and hot-updated; the catalogue folds by developer
- **Account**: password and profile in Settings; favourites, word list and progress sync to the web profile
- **QQ group**: 1131267542, open it from the capsule on Home

<table>
<tr>
<td width="50%"><img src="docs/images/readme/home.jpg" alt="Home"></td>
<td width="50%"><img src="docs/images/readme/library.jpg" alt="Library"></td>
</tr>
<tr>
<td><img src="docs/images/readme/altt.jpg" alt="Alt+T panel"></td>
<td><img src="docs/images/readme/learning-grammar.jpg" alt="Grammar"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/learning-kana.jpg" alt="Kana"></td>
</tr>
</table>

<sub>All screenshots are MeguLit's own interface. They come from a real library and real learning data.</sub>

### Recently

| | |
|---|---|
| **In-game display** | Original, furigana and translation drawn inside the game, choice buttons included. New: The House in Fata Morgana, The Song of Saya HD, Witch on the Holy Night (full page), euphoria, Eustia and more |
| **The game's own voice** | Voiced lines always play the original cast (CLANNAD, Senren＊Banka, WHITE ALBUM2…); Anki recordings drop the music |
| **Grammar lessons** | N5 to N0 (with 2025–2026 slang), examples taken from lines you have read |
| **Translation patches as translation** | A patch you already have becomes the translation, no waiting; untranslated lines are machine-translated ahead of time |
| **Switch translated release to Japanese** | Switch Steam Chinese / English releases back to Japanese, with backups and one-click undo |

Supported engines and what works for each: [engine coverage](docs/engine-coverage.md)

### Install

1. Download and open the Windows installer from [Releases](https://github.com/ilynthn/MeguLit/releases/latest). If MeguLit is already installed, open the app to update it
2. Choose an install folder and shortcuts, then click *Install* to download the runtime components (about 565 MB, including the furigana dictionaries and AivisSpeech voice engine). Setup installs the Microsoft Visual C++ x64 Runtime if needed
3. Choose your game folder, pick a game and press *Launch*. Play in **windowed mode**. Press <kbd>Alt</kbd> + <kbd>T</kbd> for the menu

The game's story text must be the original Japanese. Needs Windows 10 / 11 x64 and the WebView2 Runtime. MeguLit updates itself; only program files are replaced.

### FAQ

- **Translations cut off, or text on the desktop in fullscreen?** Play in **windowed mode**. In exclusive fullscreen the overlay cannot stay on top of the game.
- **Garbled text?** The story must be in Japanese. Otherwise re-pick the text stream from <kbd>Alt</kbd> + <kbd>T</kbd>.
- **Does an update delete my data?** No. Only program files are replaced.
- **Update failed, or still the old version after restarting?** Usually an antivirus (Windows Security, or third-party ones) blocked or quarantined a MeguLit file. Quit MeguLit from the tray, restore the file from the antivirus quarantine / protection history, and add the MeguLit folder (the one containing `MeguLit.exe`) to its exclusions. Then open MeguLit and check for updates again. If it still fails, download the full package from [Releases](https://github.com/ilynthn/MeguLit/releases/latest), extract all of it, quit MeguLit, and copy everything inside the extracted `MeguLit` folder into your install folder, replacing the existing files. Your library, history, settings and downloaded runtime components are kept. If it keeps failing, open an [issue](https://github.com/ilynthn/MeguLit/issues) with the threat name shown by the antivirus and `logs\update.log`; remove the file paths and your Windows user name from the log first (replace them with `***`).

### Repository layout

- `desktop/`: the Tauri desktop host (Rust); starts the local service and manages windows
- `services/`, `core/`: the local service and core logic: game detection, hooks, readings, translation, lookup, Anki, settings
- `web/`: the main UI; `web/reader/` is the reader overlay drawn over the game
- `native/`: the C++ hook DLLs injected into games and the C# helpers
- `engine/`: offline script readers in Rust
- `The Seed/`: per-game, per-release adaptation data (configuration only)
- `setup/`: the installer
- `relay/`: the online service (Cloudflare Worker)
- `site/`: the website and download mirror
- `tools/`: build, release, adaptation and maintenance tools
- `validation/`: tests
- `docs/`: design notes and session notes, starting at [docs/README.md](docs/README.md)
- `preserved/`: adapted LunaHook source and the old app, kept for reference
- `.github/`: CI and signing workflows

GPL-3.0-or-later · [LICENSE](LICENSE) · [THIRD-PARTY.md](THIRD-PARTY.md)

<br>

---

<a id="ja"></a>

# 日本語

**日本語の原版をそのまま遊び、MeguLit が横で読むのを手伝います**

- **クリックで辞書**：ゲーム内の単語をクリックすると読みと意味がすぐ出ます。ドラッグでフレーズも。クリックしてもシナリオは進みません
- **原文**：ゲームから直接テキストを取得。スクショも OCR も使わないので読み違いがありません
- **翻訳とふりがな**：原文の横に表示し、画面を隠しません。翻訳パッチがあれば、その訳を待ち時間なしで使います
- **AI 解説**：単語や一文を選んで文法やニュアンスを質問
- **音声**：ボイス付きの文はゲーム本来のボイスを再生。ボイスのない文だけローカル音声で補います
- **学習**：調べた単語は単語帳へ。スクショと原音付きの Anki カードも作れます。五十音と文法講座もあります

### 主な機能

- **ホーム**：あいさつ、学習アクティビティ、累計読書時間、選んだ作品のカードとその台詞。**The Seed** と **QQ グループ**のカプセルもここに
- **ライブラリ**：フォルダと Steam をスキャンして日本語原版の EXE を自動認識。マルチトラック・無限ウォール・一覧の 3 つの表示
- **リーディングレイヤー**：ふりがな、クリックで辞書（口語・方言にも対応）、選択肢の訳文とふりがな、話者ごとの文字色。カプセルはゲームウィンドウの外へ出せます
- **Alt+T パネル**：ページ別に整理。スライダーは数値入力もでき、ホットキーも変更できます
- **学習**：Anki 本来のスケジューラによる復習、五十音（拗音・特殊音を含む）、文法 N5–N0
- **文庫**：日本語のライトノベルと電子書籍。日中対訳で読めます
- **日報**：ギャルゲー・アニメ漫画・ライトノベルのニュースと、毎日 20 語のホットワード
- **コミュニティ**：作品ランキング、毎週のホットワード、交流、対応リクエスト（旧「広場」）
- **伝火碑（でんかひ）**：キャリブレーションを共有したプレイヤーの名が刻まれた 3D ページ
- **The Seed**：ゲームとバージョンごとの小さな差分データ。共有され、ホットアップデートで届きます。一覧は開発元ごとに折りたたみ
- **アカウント**：設定でパスワードを設定。お気に入り・単語帳・進捗は Web プロフィールに同期
- **QQ グループ**：1131267542（ホームのカプセルから開けます）

<table>
<tr>
<td width="50%"><img src="docs/images/readme/home.jpg" alt="ホーム"></td>
<td width="50%"><img src="docs/images/readme/altt.jpg" alt="Alt+T パネル"></td>
</tr>
<tr>
<td><img src="docs/images/readme/learning-kana.jpg" alt="五十音"></td>
<td><img src="docs/images/readme/learning-grammar.jpg" alt="文法"></td>
</tr>
</table>

<sub>スクリーンショットはすべて MeguLit 自身の画面で、実際のライブラリと学習データです</sub>

### 最近の更新

| | |
|---|---|
| **ゲーム内表示** | 原文・ふりがな・訳文をゲームの中に直接描画、選択肢にも対応。ファタモルガーナの館、沙耶の唄 HD、魔法使いの夜（全画面）、euphoria、穢翼のユースティアなどに新対応 |
| **ゲームのボイス** | ボイス付きの文は必ず原作のキャストで再生（CLANNAD、千恋＊万花、WHITE ALBUM2 など）。Anki の録音は BGM を除去 |
| **文法講座** | N5 から N0 まで（2025–2026 年の流行語も）。例文はあなたが読んだ台詞から |
| **翻訳パッチをそのまま訳文に** | 手元の翻訳パッチの訳を待ち時間なしで表示。訳のない文は先に機械翻訳 |
| **翻訳版を日本語に戻す** | Steam の中国語 / 英語版を日本語に戻せます。すべてバックアップし、ワンクリックで元に戻せます |

対応エンジンと機能ごとの対応状況：[エンジン対応表](docs/engine-coverage.md)

### インストール

1. [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から Windows インストーラーをダウンロードして開きます。インストール済みの場合は MeguLit のアプリ内で更新してください
2. インストール先とショートカットを選んで「インストール」を押すと、コンポーネント（約 565 MB）のダウンロードが始まります。必要に応じて Microsoft Visual C++ x64 ランタイムもインストールします
3. ゲームフォルダを選び、作品を選んで「ゲーム起動」。**ウィンドウモード**で遊んでください。<kbd>Alt</kbd> + <kbd>T</kbd> でメニュー

シナリオ本文は日本語原文である必要があります。Windows 10 / 11 x64 と WebView2 Runtime が必要です。アップデートは自動で、プログラムだけを置き換えます

### よくある質問

- **フルスクリーンで翻訳が欠ける・文字がデスクトップに出る**：**ウィンドウモード**で遊んでください。排他フルスクリーンではオーバーレイを前面に保てません
- **文字化けする**：本文が日本語か確認し、<kbd>Alt</kbd> + <kbd>T</kbd> からテキストストリームを選び直してください
- **アップデートでデータは消える？**：消えません。プログラムだけを置き換えます
- **アップデートに失敗する／再起動しても古いバージョンのまま**：多くはウイルス対策ソフト（Windows セキュリティやほかの製品）の誤検知で、MeguLit のファイルがブロックまたは隔離されています。タスクトレイから MeguLit を終了し、隔離・保護の履歴からファイルを復元して、MeguLit のフォルダー（`MeguLit.exe` があるフォルダー）を除外に追加してください。そのあと MeguLit を開いて、もう一度アップデートを確認します。それでも駄目なら [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から完全版をダウンロードしてすべて展開し、MeguLit を終了してから、展開した `MeguLit` フォルダーの中身をすべてインストール先フォルダーにコピーし、上書きしてください。ライブラリ、学習記録、設定、ダウンロード済みのランタイムは残ります。解決しない場合は、ウイルス対策ソフトに表示された脅威名と `logs\update.log` を添えて [Issue](https://github.com/ilynthn/MeguLit/issues) でお知らせください。ログ内のファイルパスと Windows ユーザー名は、先に削除するか `***` に置き換えてください

### リポジトリ構成

- `desktop/`：Tauri のデスクトップホスト（Rust）。ローカルサービスを起動し、ウィンドウを管理します
- `services/`、`core/`：ローカルサービスとコア。ゲーム識別、フック、読み、翻訳、辞書、Anki、設定
- `web/`：メイン画面。`web/reader/` はゲームの上に重ねるリーダー
- `native/`：ゲームに注入する C++ フック DLL と C# ヘルパー
- `engine/`：Rust 製のオフライン・シナリオリーダー
- `The Seed/`：作品・リリースごとの対応データ（設定のみ）
- `setup/`：インストーラー
- `relay/`：オンラインサービス（Cloudflare Worker）
- `site/`：公式サイトとダウンロードミラー
- `tools/`：ビルド、リリース、対応作業、保守用のツール
- `validation/`：テスト
- `docs/`：設計資料と作業ノート。入口は [docs/README.md](docs/README.md)
- `preserved/`：改変した LunaHook のソースと旧版アプリ。参照用です
- `.github/`：CI と署名のワークフロー

GPL-3.0-or-later · [LICENSE](LICENSE) · [THIRD-PARTY.md](THIRD-PARTY.md)

<br>

---

<a id="support"></a>

<div align="center">

# ♡ Support MeguLit

和 Bug 魔王军的战斗还在继续，冒险经费倒是快见底了……(›´ω`‹ )

如果 MeguLit 为你的日语学习带来了一点帮助，欢迎赞助一点厄里斯，支持项目继续开发！

**每一份支持，都能让这场冒险走得更远 ヾ(≧▽≦*)o**

<br>

<img src="docs/assets/sponsor/support-card.png" width="680" alt="支付宝 / 微信赞赏码">

<br><br>

MeguLit is free, open source, and built in my spare time.<br>
If it helped you read a few more lines in Japanese, a small sponsorship keeps the updates coming.

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor%20on%20GitHub-c8323c?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/ilynthn)

<sub>Every Eris counts ♡</sub>

</div>

---

<div align="center">
<sub>Made by <a href="https://github.com/ilynthn">ilynthn</a> with love, caffeine, and a concerning number of bugs ✦</sub><br>
<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>
</div>
