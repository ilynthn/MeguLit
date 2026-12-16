<div align="center">

<a href="https://megulit.com"><img src="docs/assets/megulit-shot03.webp" width="900" alt="MeguLit：点一下 Galgame 文字框里的词，读音、释义和 Anki 按钮就出现在原文旁边"></a>

</div>

<br>

<div align="center">

<img src="docs/assets/logo.webp" width="480" alt="MeguLit">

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

**[下载 v1.4.45](https://github.com/ilynthn/MeguLit/releases/latest)** &nbsp;·&nbsp; **[官网 megulit.com](https://megulit.com)** &nbsp;·&nbsp; [简体中文](#zh) &nbsp;·&nbsp; [English](#en) &nbsp;·&nbsp; [日本語](#ja) &nbsp;·&nbsp; [常见问题](#faq) &nbsp;·&nbsp; [The Seed](#zh-seed) &nbsp;·&nbsp; [QQ 群 1131267542](#zh-qq) &nbsp;·&nbsp; [更新日志](https://github.com/ilynthn/MeguLit/releases) &nbsp;·&nbsp; [♡ 赞赏](#support)

<br>

<img src="docs/images/readme/home.webp" width="900" alt="MeguLit 首页">

</div>

<br>

> [!WARNING]
> 还在积极开发中，功能、数据格式和界面随时可能变 &nbsp;·&nbsp; Still in active development &nbsp;·&nbsp; 開発中です

<br>

<a id="zh"></a>

# 简体中文

## 它做什么

一边玩日文原版 Galgame，一边学日语。

MeguLit 直接从游戏里读出正在显示的台词，在原文旁边标上假名、配上译文。不是截图识字，所以字不会认错。遇到不认识的词，在游戏画面上点一下就能看到读音和意思，剧情不会被点着往下走。装了汉化补丁的游戏，译文直接用汉化组的。

卡住的句子可以问 AI 讲语法，有配音的台词能再听一遍。查过的词会进生词本，一键做成带截图和原声的 Anki 卡。零基础也能上手，里面有五十音和语法课。

游戏库会自动找到本机和 Steam 里的游戏，也能从 NAS、网盘和下载站拿。不玩游戏的时候，书架上有日文轻小说、网文和漫画可以看，日报每天推 Galgame 和轻小说的新闻。

界面支持简体中文、English、日本語。

<a id="zh-new"></a>

## 功能展示

### 首页

<img src="docs/images/readme/home.webp" width="100%" alt="首页">

- 当天的问候、等级、学习活动日历和累计阅读
- 中间是你选的作品卡片，旁边竖排放着从这部作品里挑的台词；右下一排缩略图换作品
- 顶栏下面两颗胶囊：**The Seed** 讲怎么共享适配，**QQ 交流群** 点开有二维码

### 游戏库

<img src="docs/images/readme/library.webp" width="100%" alt="游戏库：同系列作品归成合集">

<img src="docs/images/readme/library-filters.webp" width="100%" alt="游戏库筛选面板">

- 扫描文件夹和 Steam，自动认出日文原版 EXE。同系列作品按 VNDB 的关联归成一个合集，合集名就是系列名
- 筛选按品牌、类型、题材、时长、年代、游玩状态、是否已适配、引擎、有没有中文，可以多选，每项写着有几部，没网也能筛
- 引擎看程序、封包头和剧本资源来认。多轨道、无限墙、列表三种视图，右上角一点就换

### 游戏获取

<table>
<tr>
<td width="50%"><img src="docs/images/readme/game-acquire.webp" alt="外部网站 / NAS / 网盘"></td>
<td width="50%"><img src="docs/images/readme/downloads.webp" alt="下载面板"></td>
</tr>
</table>

<img src="docs/images/readme/japanese-fetch.webp" width="100%" alt="汉化版向导：在本机找到日文原版程序">

- **外部网站 / NAS / 网盘**：粘贴网址、网盘分享链接或 NAS 地址，MeguLit 自己认出类型；常用下载站有现成的按钮。在里面浏览、搜索、下载，下完自动解压、加入游戏库，账号密码加密保存
- **下载面板**：顶栏的下载按钮打开。游戏压缩包、日文数据、书架的下载都在这一处，每条按「排队 · 下载 · 校验 · 解压 · 部署」走，能暂停、继续、取消；上面一个搜索框能同时搜游戏、小说和漫画
- **缺日文一键获取**：游戏里没有日文数据时（比如只装了中文的 Steam 版），详情页写明该去哪找，点「自动获取日文数据」，MeguLit 会查本机附近的目录和备份、MeguLit 资源清单和你设置的获取工具，列出找到的来源让你选。下载后先校验哈希、解压安全，并确认解出的剧本确实是日文、和你的游戏是同一个发行版，不通过就不部署；部署前原文件先备份，可以还原。还没适配的游戏会直接告诉你。截图里是汉化版向导：MeguLit 认出 OZMAFIA!! 装的是汉化版，在同一个目录找到了日文原版程序，点「改用日文程序启动」就行

### 游戏详情

<img src="docs/images/readme/game-detail.webp" width="100%" alt="游戏详情">

- 标题下面是认出的引擎、类型、题材和游玩时长；右边是累计阅读、关联单词、读过的字数
- 简介、Bangumi / 2DFan / 批評空間 / VNDB / Steam 的评分、阅读记录、关联单词、收录的句子和游戏档案（角色表、术语表）
- 启动游戏、零延迟翻译、换成日文、「游戏设置 · 原位显示」都在这里

### 书架

<img src="docs/images/readme/bookshelf.webp" width="100%" alt="书架">

<img src="docs/images/readme/book-search.webp" width="100%" alt="书架统一搜索">

- 小说和漫画放在一起，顶上的切换按全部 / 小说 / 漫画看，旁边是筛选、最近阅读和封面视图
- 搜索框常驻：本地书、成为小说家吧的网文、自建书库（OPDS、Komga、LANraragi）、漫画官方免费章节和书目一起搜，同一部作品归成一组，每个版本标着「在书架上」「可直接读」「需要网络环境」「只有书目」，按卷排开
- EPUB、PDF、TXT 和 ZIP、CBZ、CBR、RAR、7Z 漫画直接读，压缩包不用先解压；整个文件夹拖进来就导入
- 下载进度显示在封面上，下载管理器能集中暂停、继续、重试

### 发现、书籍详情和小说阅读器

<table>
<tr>
<td width="50%"><img src="docs/images/readme/discover.webp" alt="发现"></td>
<td width="50%"><img src="docs/images/readme/book-detail.webp" alt="书籍详情"></td>
</tr>
</table>

<img src="docs/images/readme/novel-reader.webp" width="100%" alt="小说阅读器：真实书本模式，正文带注音">

- **发现**：图书目录（书名、作者或 ISBN）、排行（成为小说家吧日榜 / 周榜 / 月榜、青空文库、少年ジャンプ＋的官方免费章节）、成为小说家吧（用中文书名也能搜到日文原作，自动配中文版）和我的书库；点开就能读，或者导入书架
- **书籍详情**：镭射互动卡封面，中文、日文、英文读者社区的评分和短评，可以一键翻译
- **网文对照**：日文原文每段下面紧跟着中文，章节标题也有译名。中文来自网文中转自动配对的人工译本，也可以导入自己手上的汉化（TXT / EPUB / DOCX），都没有时用你配置的翻译 API
- **阅读器**：真实书本、瀑布流、普通文档三种模式，竖排横排、翻页方向、10 套阅读主题都能选；点词查词，拖一段翻译
- **漫画**：点哪个字查哪个词；日文原版和汉化版逐页对照，按住随时切换

### 阅读层

<table>
<tr>
<td width="50%"><img src="docs/images/readme/native.webp" alt="游戏原文：CLANNAD 自己画的台词"></td>
<td width="50%"><img src="docs/images/readme/reader.webp" alt="阅读层：CLANNAD 里的注音、译文和点读卡"></td>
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

<img src="docs/images/readme/altt.webp" width="100%" alt="Alt+T 面板">

游戏里按 <kbd>Alt</kbd> + <kbd>T</kbd> 呼出，再按一下收起。左边按翻译、文字、校准、内嵌、学习、语音、记录、外观、热键分页；滑杆旁边可以直接输入数字。外观页顶上三张卡是 Alt+T 菜单、对话记录、点读弹窗的实时缩略图，点哪张就调哪张。热键都能在设置里改

### 学习

<img src="docs/images/readme/learning-review.webp" width="100%" alt="复习：接上 Anki 背自己读过的句子">

<sub>复习页接着 Anki 背卡：卡片按你自己牌组的模板显示（截图里是一张 JLPT 单词卡，例句带注音和译文），底下四个评分按钮；顶上是当前等级和今天得的经验</sub>

- **复习**：直接用 Anki 的卡片和调度，评分写回 Anki；连不上时有「重新连接 Anki」，写明连不上的原因
- **五十音**：平 / 片假名，清音、浊音、半浊音、拗音和特殊音；点格子看笔顺、发音要点和易混字。详见 [五十音](#zh-kana)
- **语法**：从 N5 一路到 N0，例句取自你读过的台词；可以定目标（比如一年后考 N3）
- **单词、句子、读过的词、词典、回收站**：查过的词进生词本，一键制卡会带上游戏截图和原声
- **成长、学习统计**：等级和经验的来源；阅读字数、时长、查词、日历、每部作品的阅读量

<table>
<tr>
<td width="50%"><img src="docs/images/readme/learning-kana.webp" alt="五十音"></td>
<td width="50%"><img src="docs/images/readme/learning-grammar.webp" alt="语法"></td>
</tr>
</table>

Anki 需要自己安装 Anki 和 AnkiConnect，MeguLit 可以一键装好 AnkiConnect，并在后台启动 Anki、不弹窗口。「历史」页记着每次阅读玩了多久、读了多少字，还有读过的每一句原文和译文

### 个人主页和等级

<img src="docs/images/readme/profile.webp" width="100%" alt="个人主页资料卡">

<img src="docs/images/readme/level.webp" width="100%" alt="学习 → 成长：等级和经验来源">

- 资料卡：背景图、头像、等级、统计和最喜欢的游戏，直接在卡片上点着改
- 在排行榜、交流区点别人的头像，能看对方公开的资料卡；不想公开就在「共享与隐私」里关掉，关的时候能马上看到别人看到的样子
- 等级是一条成长线：首页、学习页、语法页和个人主页是同一个等级。「学习 → 成长」里能看到今天和本周的经验从哪来、最近两周的走势和每种学习的每日上限：读游戏和书、查词加词、Anki 复习、五十音、语法都算，每种来源每天有上限，刷不动

### 日报

<img src="docs/images/readme/daily.webp" width="100%" alt="日报：Galgame 新闻和今日热词">

每天一份：**Galgame**、**动画漫画**和**轻小说**三个分类，右边是从日本搜索趋势里挑出的 20 个每日热词，点一个词直接看释义和例句，也能做成 Anki 卡片

### 社区

<img src="docs/images/readme/community.webp" width="100%" alt="社区：轻小说排行（Bangumi）">

分成**阅读榜**、**每周热词**、**Gal / 轻小说 / 乙游**三个作品榜（数据来自 VNDB、Bangumi、AniList）、**关注**和**交流**，也能提交「适配请求」。不登录也能看，登录后才能上榜和发言

### 教程中心和页面引导

<img src="docs/images/readme/tutorial.webp" width="100%" alt="教程中心">

- 顶栏「教程」打开教程中心：按第一次使用、阅读层、翻译、查词、Anki、书架、缺日文数据、常见问题分组，每条写着要几秒；能搜，比如搜「没有字」「Anki」。点开一条，左边播放真实窗口的演示，右边是分步说明，「带我做一遍」会在真实页面上一步步高亮，学会了点「我学会了」打勾
- 每个页面右上角都有「?」，随时打开这一页的讲解；第一次进入新页面会问一句要不要看 30 秒引导，可以「不再提示」
- 第一次进游戏有 16 步新手引导：校准当前句、拖动文本框、改字号和颜色、点词查词，每步亲手点一次

### 工具

<img src="docs/images/readme/tools.webp" width="100%" alt="工具页">

修复、清理和备份工具都在这里，按「修复游戏」「清理与空间」等用途分组。每张卡写清做什么、什么时候用、会动哪些东西、能不能撤销；顶上一排「遇到问题」按症状直接跳到对应的工具，比如「游戏里没有字」「读到的是中文或英文」「硬盘空间不够」

### 设置

<table>
<tr>
<td width="50%"><img src="docs/images/readme/settings-dark.webp" alt="设置：深色主题"></td>
<td width="50%"><img src="docs/images/readme/settings-light.webp" alt="设置：浅色主题"></td>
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

## 最近更新

### 1.4.45（当前版本）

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

<br>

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

<a href="The%20Seed"><img src="docs/assets/the-seed.webp" width="900" alt="The Seed"></a>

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

KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity 等主流引擎都能读。每个引擎能做到哪一步（读原文、对汉化、内嵌），见 [引擎覆盖表](docs/engine-coverage.md)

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

Keep MeguLit open while you play a Japanese visual novel. It reads the line on screen straight out of the game, without screenshots or OCR, so it never gets a character wrong, and puts furigana and a translation beside it. Click any word you don't know on the game screen and its reading and meaning come up; clicking never advances the story. If the game has a translation patch installed, MeguLit uses that translation.

Ask the AI about a sentence that doesn't make sense, replay a voiced line, and turn the words you looked up into Anki cards with a screenshot and the original voice clip. If you're starting from zero, there are kana and grammar lessons too.

It finds your games on the PC and in Steam, and can download from your own NAS, cloud drive or the usual download sites. When you're not playing, there's a bookshelf of Japanese light novels, web novels and manga, and a daily news page for visual novels and light novels.

### Features

**Home**: greeting, level, learning calendar and total reading; the card of the work you picked with lines from it; the **The Seed** and **QQ group** capsules

<img src="docs/images/readme/home.webp" width="100%" alt="Home">

**Game library**: scans folders and Steam and finds the Japanese original EXE. Series are grouped into collections; filter by brand, genre, theme, length, year, play status, adaptation, engine and whether Chinese is available, with counts, offline too

<table>
<tr>
<td width="50%"><img src="docs/images/readme/library.webp" alt="Game library"></td>
<td width="50%"><img src="docs/images/readme/library-filters.webp" alt="Library filters"></td>
</tr>
</table>

**Getting games**: browse, search and download from your NAS, cloud drive or a download site; every download (games, Japanese data, books) in one panel, each going through queue · download · verify · extract · deploy; one-click fetch when a game has no Japanese data: MeguLit lists the sources it found, verifies the download (hash, safe extraction, really Japanese and the same release) before deploying, and backs up the original files

<table>
<tr>
<td width="50%"><img src="docs/images/readme/game-acquire.webp" alt="External sites / NAS / cloud"></td>
<td width="50%"><img src="docs/images/readme/downloads.webp" alt="Download panel"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/japanese-fetch.webp" alt="Chinese-build guide: the Japanese original found on this PC"></td>
</tr>
</table>

**Game detail**: synopsis, ratings and short reviews from several sites, reading history, words, saved lines and the game profile; launch, switch to Japanese and draw-in-place settings

<img src="docs/images/readme/game-detail.webp" width="100%" alt="Game detail">

**Bookshelf**: novels and manga together. One search covers local books, public Japanese sources, self-hosted libraries and manga, grouped by volume. EPUB, PDF, TXT and ZIP / CBZ / CBR / RAR / 7Z manga open directly, archives without unpacking

<table>
<tr>
<td width="50%"><img src="docs/images/readme/bookshelf.webp" alt="Bookshelf"></td>
<td width="50%"><img src="docs/images/readme/book-search.webp" alt="Unified search"></td>
</tr>
</table>

**Discover, book detail and the novel reader**: catalog search, rankings (Shousetsuka ni Narou, Aozora Bunko, official free manga chapters), Japanese originals found by Chinese title, and your own library, read at once or imported; book details show a holographic cover and CN/JP/EN community ratings. Web novels are paired with a Chinese line under each Japanese paragraph (an automatically paired human translation, your own TXT / EPUB / DOCX, or your translation API). Book, scroll and document modes, vertical or horizontal text, 10 reading themes

<table>
<tr>
<td width="50%"><img src="docs/images/readme/discover.webp" alt="Discover"></td>
<td width="50%"><img src="docs/images/readme/book-detail.webp" alt="Book detail"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/novel-reader.webp" alt="Novel reader in book mode, with furigana"></td>
</tr>
</table>

**Reading layer and Alt+T**: furigana (the game's own ruby first), click-to-look-up (colloquial and dialect forms too), translated choices, per-speaker colours, drawn in place or floating over the game. <kbd>Alt</kbd> + <kbd>T</kbd> opens the in-game panel; its Appearance page shows live thumbnails of each panel

<table>
<tr>
<td width="50%"><img src="docs/images/readme/native.webp" alt="The game's own text in CLANNAD"></td>
<td width="50%"><img src="docs/images/readme/reader.webp" alt="Reading layer on CLANNAD: furigana, translation and the lookup card"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/altt.webp" alt="Alt+T panel"></td>
</tr>
</table>

**Learning**: Anki review with Anki's own scheduler, kana (including yoon and special sounds), grammar N5–N0 with examples from lines you have read, word lists, statistics

<table>
<tr>
<td colspan="2"><img src="docs/images/readme/learning-review.webp" alt="Review"></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/readme/learning-kana.webp" alt="Kana"></td>
<td width="50%"><img src="docs/images/readme/learning-grammar.webp" alt="Grammar"></td>
</tr>
</table>

**Profile and level**: a profile card with your banner, avatar, level, stats and favourite games, edited in place; others' public cards can be viewed. One level track across Home, Learning, Grammar and the profile; Learning → Growth shows where today's experience came from and each activity's daily cap

<table>
<tr>
<td width="50%"><img src="docs/images/readme/profile.webp" alt="Profile card"></td>
<td width="50%"><img src="docs/images/readme/level.webp" alt="Learning → Growth: level and where experience comes from"></td>
</tr>
</table>

**Daily and community**: Galgame, anime/manga and light-novel news with 20 hot words a day; reading and work charts, weekly hot words, discussion and adaptation requests

<table>
<tr>
<td width="50%"><img src="docs/images/readme/daily.webp" alt="Daily"></td>
<td width="50%"><img src="docs/images/readme/community.webp" alt="Community: light novel ranking (Bangumi)"></td>
</tr>
</table>

**Tutorial center, Tools and Settings**: the tutorial center (grouped topics with a demo, steps and a "Show me" tour on the real page) and a "?" on every page; Tools grouped by purpose, each card saying what it changes and whether it can be undone; Settings in six groups with pinyin search and live previews, in dark and light themes

<table>
<tr>
<td width="50%"><img src="docs/images/readme/tutorial.webp" alt="Tutorial center"></td>
<td width="50%"><img src="docs/images/readme/tools.webp" alt="Tools"></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/readme/settings-dark.webp" alt="Settings, dark theme"></td>
<td width="50%"><img src="docs/images/readme/settings-light.webp" alt="Settings, light theme"></td>
</tr>
</table>

Also: the **Torch monument (传火碑)**, a 3D page with the names of players who shared calibrations, and a web profile that syncs favourites, word lists and progress.

### Recent updates

**1.4.45 (current)**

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

### Install

1. Download and open the Windows installer from [Releases](https://github.com/ilynthn/MeguLit/releases/latest). If MeguLit is already installed, open the app to update it
2. Choose an install folder and shortcuts, then click *Install* to download the runtime components (about 565 MB, including the furigana dictionaries and AivisSpeech voice engine). Setup installs the Microsoft Visual C++ x64 Runtime if needed
3. Choose your game folder, pick a game and press *Launch*. Play in **windowed mode**. Press <kbd>Alt</kbd> + <kbd>T</kbd> for the menu

The game's story text must be the original Japanese. Needs Windows 11 / 10 x64 and the WebView2 Runtime. MeguLit updates itself; only program files are replaced.

### The Seed and the QQ group

**The Seed** is one small data diff per game and release (no code, no paths or personal data). MeguLit recognises the game and uses the tuned settings; calibrations are shared and hot-updated. More than a hundred games are in [`The Seed/`](The%20Seed); see [the Chinese section](#zh-seed) for the full story.

QQ group: **1131267542** ([join on the web](https://qm.qq.com/q/C95LXYb5Sg)), also reachable from the capsule on Home.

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

日本語のギャルゲーを遊ぶときに横で開いておくツールです。画面に出ている台詞をゲームから直接読み取るので（スクショや OCR は使わないので文字を読み違えません）、その横にふりがなと訳文を付けます。分からない単語はゲーム画面の上でクリックすれば読みと意味が出て、クリックしてもシナリオは進みません。翻訳パッチが入っていれば、訳文はそのパッチのものを使います。

分からない一文は AI に文法を聞けますし、ボイス付きの台詞は原音で聞き直せます。調べた単語は単語帳に残り、スクショと原音付きの Anki カードにもできます。ゼロから始める人向けに五十音と文法の講座もあります。

ゲームは PC と Steam から自動で見つけ、自分の NAS やクラウド、よく使うダウンロードサイトからも入れられます。ゲームをしないときは、本棚で日本語のライトノベル・Web 小説・漫画を読んだり、日報でギャルゲーとラノベのニュースを見たりできます。

### 機能紹介

**ホーム**：あいさつ、レベル、学習カレンダー、累計読書。選んだ作品のカードとその台詞。**The Seed** と **QQ グループ**のカプセル

<img src="docs/images/readme/home.webp" width="100%" alt="ホーム">

**ゲームライブラリ**：フォルダと Steam をスキャンして日本語原版の EXE を自動認識。シリーズはコレクションにまとまり、ブランド・ジャンル・テーマ・長さ・年代・プレイ状況・対応状況・エンジン・中国語の有無で件数付きの絞り込み（オフラインでも可）

<table>
<tr>
<td width="50%"><img src="docs/images/readme/library.webp" alt="ゲームライブラリ"></td>
<td width="50%"><img src="docs/images/readme/library-filters.webp" alt="絞り込み"></td>
</tr>
</table>

**ゲームを手に入れる**：NAS・クラウド・ダウンロードサイトを閲覧・検索・ダウンロード。ダウンロードは 1 つのパネルに。日本語データがなければワンクリックで取得。見つかった入手先を一覧にし、ハッシュ・安全な展開・本当に日本語で同じリリースかを確認してから配置し、元のファイルはバックアップして元に戻せます

<table>
<tr>
<td width="50%"><img src="docs/images/readme/game-acquire.webp" alt="外部サイト / NAS / クラウド"></td>
<td width="50%"><img src="docs/images/readme/downloads.webp" alt="ダウンロードパネル"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/japanese-fetch.webp" alt="中国語版ガイド：PC 内の日本語版プログラムを検出"></td>
</tr>
</table>

**ゲーム詳細**：あらすじ、各サイトの評価と短評、読書記録、単語、保存した台詞、ゲーム資料。起動・日本語に切り替え・元の位置に表示の設定もここから

<img src="docs/images/readme/game-detail.webp" width="100%" alt="ゲーム詳細">

**本棚**：小説と漫画を一緒に。ローカルの本・公開の日本語書籍ソース・自前の書庫・漫画をまとめて検索し、巻ごとにまとめて表示。EPUB・PDF・TXT と ZIP / CBZ / CBR / RAR / 7Z の漫画をそのまま開け、圧縮ファイルは展開不要

<table>
<tr>
<td width="50%"><img src="docs/images/readme/bookshelf.webp" alt="本棚"></td>
<td width="50%"><img src="docs/images/readme/book-search.webp" alt="統合検索"></td>
</tr>
</table>

**発見・書籍詳細・小説リーダー**：書誌検索、ランキング（小説家になろう・青空文庫・少年ジャンプ＋の公式無料話）、中国語タイトルからの原作検索、自前の書庫。すぐ読むか本棚へ。書籍詳細はホロカバーと日中英コミュニティの評価。Web 小説は日本語の段落ごとに中国語訳が下に並びます（自動で対応づけた人手翻訳、手持ちの TXT / EPUB / DOCX、または翻訳 API）。本・スクロール・文書の 3 モード、縦書き横書き、10 種の読書テーマ

<table>
<tr>
<td width="50%"><img src="docs/images/readme/discover.webp" alt="発見"></td>
<td width="50%"><img src="docs/images/readme/book-detail.webp" alt="書籍詳細"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/novel-reader.webp" alt="小説リーダー（本モード・ルビ付き）"></td>
</tr>
</table>

**リーディングレイヤーと Alt+T**：ふりがな（ゲーム本来のルビを優先）、クリックで辞書（口語・方言にも対応）、選択肢の訳文、話者ごとの文字色。元の位置に描くか、ゲームの上に重ねて表示。<kbd>Alt</kbd> + <kbd>T</kbd> でゲーム内パネル、外観ページでは各パネルのライブサムネイルを確認できます

<table>
<tr>
<td width="50%"><img src="docs/images/readme/native.webp" alt="CLANNAD のゲーム本来の文字"></td>
<td width="50%"><img src="docs/images/readme/reader.webp" alt="CLANNAD でのリーディングレイヤー：ルビ・訳文・辞書カード"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/readme/altt.webp" alt="Alt+T パネル"></td>
</tr>
</table>

**学習**：Anki 本来のスケジューラによる復習、五十音（拗音・特殊音を含む）、読んだ台詞を例文にした文法 N5–N0、単語帳、統計

<table>
<tr>
<td colspan="2"><img src="docs/images/readme/learning-review.webp" alt="復習"></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/readme/learning-kana.webp" alt="五十音"></td>
<td width="50%"><img src="docs/images/readme/learning-grammar.webp" alt="文法"></td>
</tr>
</table>

**プロフィールとレベル**：背景・アバター・レベル・統計・好きなゲームのプロフィールカードをその場で編集。他の人の公開カードも見られます。レベルはホーム・学習・文法・プロフィールで共通の 1 本。「学習 → 成長」で今日の経験値の内訳と活動ごとの 1 日の上限を確認できます

<table>
<tr>
<td width="50%"><img src="docs/images/readme/profile.webp" alt="プロフィールカード"></td>
<td width="50%"><img src="docs/images/readme/level.webp" alt="学習 → 成長：レベルと経験値の内訳"></td>
</tr>
</table>

**日報とコミュニティ**：ギャルゲー・アニメ漫画・ライトノベルのニュースと毎日 20 語のホットワード。読書ランキング・作品ランキング・毎週のホットワード・交流・対応リクエスト

<table>
<tr>
<td width="50%"><img src="docs/images/readme/daily.webp" alt="日報"></td>
<td width="50%"><img src="docs/images/readme/community.webp" alt="コミュニティ：ライトノベルランキング（Bangumi）"></td>
</tr>
</table>

**チュートリアル・ツール・設定**：チュートリアルセンター（分類別のトピックに実画面のデモと手順、実際の画面で案内する「一緒にやってみる」）と各ページの「?」。ツールは用途別で、何が変わるか・元に戻せるかをカードごとに明記。設定は 6 グループ、ピンイン検索とリアルタイムプレビュー付きで、ダーク・ライト両テーマ

<table>
<tr>
<td width="50%"><img src="docs/images/readme/tutorial.webp" alt="チュートリアル"></td>
<td width="50%"><img src="docs/images/readme/tools.webp" alt="ツール"></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/readme/settings-dark.webp" alt="設定（ダーク）"></td>
<td width="50%"><img src="docs/images/readme/settings-light.webp" alt="設定（ライト）"></td>
</tr>
</table>

ほかに、キャリブレーションを共有したプレイヤーの名が刻まれた 3D ページ **伝火碑（でんかひ）**、お気に入り・単語帳・進捗が同期される Web プロフィールもあります

### 最近の更新

**1.4.45（現在のバージョン）**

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

### インストール

1. [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から Windows インストーラーをダウンロードして開きます。インストール済みの場合は MeguLit のアプリ内で更新してください
2. インストール先とショートカットを選んで「インストール」を押すと、コンポーネント（約 565 MB）のダウンロードが始まります。必要に応じて Microsoft Visual C++ x64 ランタイムもインストールします
3. ゲームフォルダを選び、作品を選んで「ゲーム起動」。**ウィンドウモード**で遊んでください。<kbd>Alt</kbd> + <kbd>T</kbd> でメニュー

シナリオ本文は日本語原文である必要があります。Windows 11 / 10 x64 と WebView2 Runtime が必要です。アップデートは自動で、プログラムだけを置き換えます

### The Seed と QQ グループ

**The Seed** はゲームとバージョンごとの数 KB の差分データです（コードなし、パスや個人情報なし）。MeguLit はゲームを見分けて調整済みの設定を使い、キャリブレーションは共有され、ホットアップデートで届きます。[`The Seed/`](The%20Seed) には百作以上が入っています。詳しくは[中国語の節](#zh-seed)へ

QQ グループ：**1131267542**（[Web から参加](https://qm.qq.com/q/C95LXYb5Sg)）。ホームのカプセルからも開けます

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

<img src="docs/assets/sponsor/support-card.webp" width="680" alt="支付宝 / 微信赞赏码">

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
