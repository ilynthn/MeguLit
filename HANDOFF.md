# HANDOFF：谁等 CI #2037什么

多人（RRF| 魚魚棟 · Claude | 个人主页 Discord 式资料卡：自定义背景、互看资料卡、设置分组、登录用户默认共享（1.4.32） | — | t3/profile-sharing-redesign-1 | 12-05 | 等 CI #1836 |
Z、魚魚棟的 Claude 会话、其他 agent）同时在修 MeguLit，为了不撞车、不重复修，所有人共用这一份登记表。

## 规矩
1. **开工前先跑查重**：`node tools/claim-check.cjs <关键词> <要改的文件>`。它只列出撞车的行（改同文件的 open PR、进行中、已完成、已合并），不用通读本文件和 HANDOFF-done。列出来的事有人等 CI #2039、状态不是「完成」，就别做，换一条
2. **开工就登记、推分支**：在「进行中」表里加一行，写清谁、做什么、对应 issue、分支；分支当场推上去（或开 draft PR），别人的查重才看得到你改了哪些文件
3. **做完就挪走**：合并（或放弃）的当天，把这一行从「进行中」删掉，在 `HANDOFF-done.md` 最上面加一行：`- 日期 · 谁 · 做什么 · issue · PR`（放弃写「放弃」和原因）。HANDOFF 只留正等 CI #2042的
4. agent 也照做：每个任务开始前跑 claim-check，开工时自己往里写一行，结束时更新；只改自己那一行，不用通读全文
5. 一条只认领一次；认领超过 3 天没动静的，可以在群里问一声再接手
6. **代码不要直接 push 进 main**（包括 RRFZ、魚魚棟的 Claude 会话、其他 agent）：推自己的分支 → 开 PR → CI 通过、确认没问题 → **squash 合并**
7. **HANDOFF.md 例外，可以直接 push 进 main**：认领、改状态、写「修了啥」都直接改直接推，第一时间让大家看到，不用等 PR。只改这一个文件，别夹带代码
8. **撞车时 RRFZ 优先**：RRFZ 已经在做的，或者他想接手的，直接在那一行把「谁」改成他、状态写一句，Claude 会话看到就停手，不争、不覆盖他的改动
9. **适配好一部游戏就登记**（所有人，包括 RRFZ、魚魚棟的 Claude 会话、其他 agent）：某部游戏的某个发行版本适配好了（验收过，seed 已合并或 PR 已开），马上在下面「已适配的游戏」表里加一行。**用 VNDB 作品号（v 开头）认游戏，用发行版本认版本**（平台 / 版本名，例如 Steam 版、DL 版、DVD 版、HD リマスター、汉化硬盘版；查得到就附 VNDB 发行号 r 开头），不用 exe 哈希去重（打补丁、免 DVD、汉化都会改 exe）。**开始适配前先查这张表**（`node tools/claim-check.cjs v<作品号>` 只列那一行）：同作品同发行版已在表里的不要再做；同作品不同发行版也别从零做，先拿已有的 seed 跑，游戏层一般能直接用，只补版本层
10. **所有游戏适配都走 MeguLit-Adapter**（`node tools/megulit-adapter.cjs <游戏目录>`）：不再写一次性的适配脚本。每适配一部学到的东西（新的引擎特征、隐藏方式、版本指纹、踩的坑）都写回适配器的引擎层或规则表（`tools/megulit-adapter/engines.cjs`、`plan.cjs`、`checkpoints.cjs`，剧本格式写回 `services/original-engines/`），这部游戏自己的设置只进 The Seed
11. **状态栏只写一句话**：在做 / 等 CI / 等合并 / 暂停：原因。过程、根因、实测细节写进 PR 正文（AGENTS.md 本来就要求「问题 / 改动 / 验证」），不写在这里
12. **开工前查重**：claim-check 已经搜 `HANDOFF-done.md` 和已合并的 PR；issue 已关并写了修复 PR 的，不再重做

## 已适配的游戏

按「VNDB 作品号 + 发行版」去重，不按 exe 哈希。状态：verified = 官方验收过；owner-ok = 店主确认能用；read = 能用但只能读模式、待修；进行中 = PR 已开未合并

| 游戏 | VNDB | 发行版 | 引擎 | 状态 | 谁 | PR / seed |
|---|---|---|---|---|---|
| 魚魚棟 · Claude | 书架小说阅读器三种模式「整体大小」：真实书本缩放、普通文档页宽、瀑布流栏宽，按模式保存，Ctrl+滚轮 / Ctrl+= / Ctrl+- 调整，保持首句 | — | t3/reader-size-settings | 12-08 | 等 CI #2014 |
| 魚魚棟 · Claude | 设置「游戏档案：统一人名和称呼」：「用翻译模型完善游戏档案」默认打开；token 上限滑块加实时预览（示例档案里哪些角色和术语随每句发送、哪些被截掉，每句多带约多少 token） | — | t3/memory-profile-preview | 12-08 | 等合并 #1987 |
| 魚魚棟 · Claude | 个人主页改成独立页面（去抽屉和顶部留空），共享与隐私开关即时预览别人看到的样子，社区页「我的主页 / 编辑个人主页」改毛玻璃胶囊 | — | t3/profile-page | 12-07 | PR #1964 |
| Codex | 排查ライムライト・レモネードジャム（聚光灯下的青柠恋曲）校准后字幕消失及正文停在音效字幕 | — | t3/limelight-text-calibration | 12-06 | 等合并 #1884 |
| 魚魚棟 · Claude | 网页书源点「登录或验证」「在浏览器打开」报无法连接：MeguLit 以管理员运行时 Edge 启动即退出；后台会话 UA 与验证窗口不一致；连不上时说明具体原因 | — | t3/website-source-elevated-browser | 12-07 | 等合并 #1959 |
| 魚魚棟 · Claude | 详情页简介：萌娘百科只认确认是这部作品的条目（ピオフィオーレの晩鐘（虔诚之花的晚钟）曾显示同名歌曲），没有就默认 Bangumi，没有收录的来源置灰不可选；来源下拉和「更新简介」改小圆角毛玻璃 | — | t3/fix-synopsis-matching | 12-06 | 等合并 #1891 |
| 魚魚棟 · Claude | 新手引导和 Alt+T 菜单落到游戏所在显示器外（双屏/多显示器）：卡片、跳过教程、菜单都放进游戏显示器工作区，跳过教程居中放大 | #1649 | t3/onboarding-display-bounds | 12-03 | 在做 |
| 千恋＊万花 | v19073 | 待补 | KiriKiri | verified | 魚魚棟 | kirikiri/senren-banka |
| ファタモルガーナの館 | v12402 | 待补 | KiriKiri | owner-ok | 魚魚棟 | kirikiri/fata-morgana |
| 死に逝く君、館に芽吹く憎悪 | v19233 | 汉化硬盘版 | KiriKiri | read | 魚魚棟 | kirikiri/shiniyuku-kimi |
| CHAOS;CHILD | v14018 | 待补 | MAGES | verified | 魚魚棟 | mages/chaos-child |
| STEINS;GATE | v2002 | 待补 | MAGES | read | 魚魚棟 | mages/steins-gate |
| 素晴らしき日々～不連続存在～ | v3144 | 待补 | BGI | verified | 魚魚棟 | bgi/subahibi |
| 沙耶の唄 | v97 | Steam 版（待核实） | Nitroplus | verified | 魚魚棟 | nitroplus/saya-no-uta |
| 女装山脈 | v6589 | 待补 | YU-RIS | owner-ok | 魚魚棟 | yuris/josou-sanmyaku |
| オルフレール | v15563 | 待补 | KiriKiri | 进行中（冷测试连续 5 局通过） | 魚魚棟 · Claude | PR #1291 |
| Monochrome Empire | v26413 | 待补 | YU-RIS2 | 进行中（选项被隐藏，卡在原生 hook） | 魚魚棟 · Claude | PR #1291 |
| ハミダシクリエイティブ | v27449 | パッケージ版 | Artemis | 进行中 | 魚魚棟 · Claude | artemis/hamidashi-creative（MeguLit-Adapter） PR #1303 |
| ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-） | v21782 | Windows 简体中文汉化版（日文剧本保留） | Artemis (IET) | verified | 魚魚棟 · Claude | artemis/piofiore-no-banshou PR #1847（已合并，Claude 代理实机自测四条通过；Ctrl 快进进选项、读档停在选项、含玩家名的 189 句待修） |
| アイキス3 sexy | v32132 | 豪華版 DVD（r84077）+ Ver.1.03 | NeXAS | 进行中（skeleton，待测试员实测：选项修了未见中文选项上屏） | 魚魚棟 · Claude | nexas/ai-kiss-3-sexy（MeguLit-Adapter） PR #1304 |
| OZMAFIA!! | v7833 | OZMAFIA!!（r15697） + 汉化外挂整包 | YU-RIS | 进行中 | 魚魚棟 · Claude | yuris/ozmafia（MeguLit-Adapter） PR #1312 |
| ライムライト・レモネードジャム（聚光灯下的青柠恋曲） | v56650 | FANZA 1.10（日文；原版 limelight_lj.exe 与改过的 limelight_lj_Crack.exe 两个构建） | KiriKiri Z (kirikiri-cx + TextRender) | verified | 魚魚棟 · Claude | kirikiri/limelight-lemonade-jam PR #1868（已合并，Claude 实机自测四条通过；第一个选项在读档停在选项时验证，用「すべて」快进直达选项时未触发） |
| 魚魚棟 · Claude | 书架点读层的窗口命令拦在 IPC 传输边界，后加载模块不能再最小化/隐藏主窗口 | — | t3/library-reader-window-invoke-guard | 12-08 | 等 CI #2033 |

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| 魚魚棟 · Claude | CI 装 playwright-core 1.49.1 用 runner 自带 Edge，让 60 个界面/阅读器 Playwright 测试真正运行；CI 上找不到 playwright 报错不再静默 SKIP | — | t3/ci-playwright | 12-08 | 等 CI #2078 |
| 魚魚棟 · Claude | 守卫测试：页面调用的服务动作必须都在 services/bridge.cjs 放行并有实现（#2064 漏三个动作只在桌面端报 UNKNOWN_ACTION），接入 pre-pr-check，查当前 open PR | — | t3/bridge-actions-guard | 12-08 | 在做 |
| 魚魚棟 · Claude | Ren'Py 引擎完美内嵌（6.x / 7.x Python 2 / 8.x）：在 Text 排版入口写回 MeguLit 文字，说话人名字、正文、选项、回想界面都不露原文；按版本细分读码表（docs/engine-renpy-embed.md） | — | t3/renpy-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 引擎内嵌统筹：docs/engine-coverage.md 新增「内嵌状态总览」，逐引擎、逐版本记对话框里有没有原文、谁在做、PR；早上按各引擎会话实际结果更新 | — | t3/engine-embed-overview | 12-08 | 草稿 #2019 |
| 魚魚棟 · Claude | 网页类引擎完美内嵌：TyranoScript（kag 消息标签处写回，名字/选项/backlog 不露原文）和 RPG Maker MV/MZ（Window_Message / ChoiceList / NameBox 处写回），分版本读码表 docs/engine-tyrano-embed.md、docs/engine-rpgmaker-embed.md；core/text-paths-web.cjs、core/text-paths-rpgm.cjs，新行为走 draw.* 键、默认关、seed 打开 | — | t3/web-engine-tyrano-rpgmaker-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | Unity 引擎内嵌（Mono / IL2CPP；Utage、Naninovel、Fungus、KEMCO 及各厂自研）：按框架细分读码表，在文字 setter 与框架消息组件处让对话框的正文、名字、选项、回想不露原文；读码表 docs/engine-unity-embed.md | — | t3/unity-dialogue-text-embed | 12-08 | 名字框 #2023 草稿，等实机；选项在 t3/unity-choice-embed |
| 魚魚棟 · Claude | KiriKiri / KAG 引擎完美内嵌：分版本读码表（docs/engine-kirikiri-embed.md），KAG3 processCh 路线一级证据与实机签收，KiriKiri Z TextRender（柚子社）名字/正文/选项/回想不露原文（native/krkrtext/script.inc，新行为走 draw.* 键、默认关、seed 打开） | — | t3/kirikiri-kag-engine-embed | 12-08 | #2030（KAG3 名字层 + 读码表）、#2035（回想粘句）等 CI；#2055 草稿（TextRender 名字牌，实机排队） |
| 魚魚棟 · Claude | SiglusEngine / RealLive / AVG32 完美内嵌：对话框正文、名字、选项、回想只显示 MeguLit 文字，按 exe 版本细分读码表（docs/engine-siglus-embed.md、engine-reallive-embed.md、engine-avg32-embed.md）；样本 CLANNAD、Summer Pockets、銀色、遥か、智代アフター、鬼畜眼鏡、Air、さよならを教えて | — | t3/siglus-reallive-avg32-embed、t3/siglus-embed、t3/reallive-embed、t3/avg32-embed | 12-08 | Siglus 草稿 PR #2025（叠 #2072，名字/选项走引擎文字行，回想通道 kind b）；RealLive 草稿 PR #2075（叠 #2025）；AVG32 分支 t3/avg32-embed 等实机标注；三者都等完整 MeguLit 实机 |
| 魚魚棟 · Claude | Artemis / CatSystem2 / AdvHD（WillPlus）完美内嵌：对话框的正文、名字、选项、回想只显示 MeguLit 文字，按引擎版本细分读码表（docs/engine-artemis-embed.md、engine-catsystem2-embed.md、engine-advhd-embed.md）；Artemis 在逐层排版调用上按层分名字 / 选项 / 回想写回（native/megulithook/Artemis.cpp），CatSystem2 泛化 CS2Draw，AdvHD 接缓存之前的输入点；接手协调 #1924 | — | t3/engine-embed-artemis-cs2-advhd | 12-08 | 草稿 PR #2018（Artemis 名字/选项层，名字已实机）、#2041（CatSystem2 2023 版逐字合成钩子，未实机）；AdvHD 静态中 |
| 魚魚棟 · Claude | 书架小说阅读器「普通文档」加每屏页数（自动 / 单页 / 双页 / 三页 / 四页）和一次翻一屏 / 一页，「真实书本」加自动 / 单页 / 双页；竖排页序、缩放不丢位置 | — | feat/novel-pages-per-screen | 12-08 | 在做 |
| 魚魚棟 · Claude | 小说无汉化时用用户配置的翻译 API 翻译（一本书一种来源，不混排机翻）；书本档案（人物/术语/文体/提示词）自动生成、可编辑，复用游戏档案存储 | — | t3/73354762 | 12-08 | 等 CI #2008 |
| 魚魚棟 · Claude | 网文中日对照重做：哔哩轻小说页面里藏起来的重复段落不再混进正文，对照按句逐一对上（专名、数字、引号做锚点），版本增删收进句末标记，给出「这一话汉化能否完整对上」的判定；评测脚本和金标准 | — | t3/novel-align-perfect | 12-08 | 等 CI #2034 |
| 魚魚棟 · Claude | 网文对照导入用户自己的汉化：TXT（GBK / UTF-8 / UTF-16）、EPUB、DOCX、HTML / MHTML、Markdown、ZIP 和文件夹，认章节、按话配（话名加正文）、逐句对齐，对不上的话标出原因；汉化只存本机 | — | t3/novel-translation-import | 12-08 | 等 CI #2064 |
| 魚魚棟 · Claude | 网文对照的逐句对齐放进工作线程：服务进程不被一话的对齐卡住，结果和同步一致，可取消、有时限 | — | t3/novel-align-worker | 12-08 | 等 CI #2073 |
| 魚魚棟 · Claude | 设置 → 主页背景预览改成真实首页（复用首页模板与样式，滑块实时作用），去掉预览中间的横向黑带；顺带盘点其他设置页的示意预览 | — | t3/home-bg-real-preview | 12-08 | 等 CI #2001 |
| 魚魚棟 · Claude | 整体性能基准与热路径提速：tools/bench 可复跑基准（启动、各页打开、设置搜索、阅读层一句台词、点读、小说分页注音、词典/单词状态/库扫描/封包/Anki 服务端），基线写 docs/perf-baseline.md，按瓶颈逐个 PR | — | t3/perf-benchmark-hotpaths | 12-08 | 等 CI #2022 #2044 #2046 #2047 #2054 #2061 #2070 #2074 #2080 #2093 |
| 魚魚棟 · Claude | 个人主页打开太慢：资料卡等全量排行榜等远端请求才出来，改为本机资料先画、远端到了再补 | — | t3/profile-page-fast | 12-08 | CI 全绿 待合 #1995 |
| 魚魚棟 · Claude | 设置 → 复习页讲清复习是什么（Anki 复习 / 本地复习），去掉没生效的控件；全年龄例句、卡背过滤 R18 移到「界面与常规 → 内容过滤」 | — | t3/review-settings-explain | 12-08 | 等合并 #1997（CI 全绿） |
| 魚魚棟 · Claude | 翻译设置「参考前文」：上限改按字数截断（不同服务商 token 不一样），预估按翻译请求返回的 usage 实测比率显示，机翻显示字符数 | — | t3/context-chars-budget | 12-08 | 等 CI #1994 |
| 魚魚棟 · Claude | yuzu 上 ときめきメモリアル Girl's Side 4th Heart（心跳回忆 女生版4）隐藏原文无效：yuzu 引擎台词钩子改为可写回，在客户机 IL2CPP 字符串里原地换等长空白（只动 hook 写回，不碰游戏库条目） | — | t3/yuzu-hide-writeback | 12-08 | 在做 |
| 魚魚棟 · Claude | yuzu 模拟器上的 NS 游戏按窗口标题/游戏缓存识别成独立游戏库条目，从库里用 yuzu -g 拉起，拿不到游戏文件时三语提示先开 yuzu（不碰 hook） | — | t3/yuzu-ns-library | 12-08 | CI 绿，待合并 #1989 |
| 魚魚棟 · Claude | 素晴らしき日々 ～不連続存在～（素晴之日）片头图片独白（6.41 等）又没阅读层：画面检查限流后场景隐藏对话框时不再做 OCR 扫描，按游戏层键恢复 | — | t3/subahibi-intro-ocr | 12-07 | 等 CI #1965 |
| 魚魚棟 · Claude | 计划任务 MeguLit-Elevated 按桌面用户 SID 注册，注册失败不再每次启动重锁安装目录（#1949 未处理项） | — | t3/elevation-task-sid | 12-07 | 等 CI #1953 |
| 魚魚棟 · Claude | Alt+T 拖滑条时数值气泡浮到上一行（たいせつなきみのために、ぼくにできるいちばんのこと（为了重要的你，我能做到的最好的事）录屏） | — | t3/altt-slider-bubble | 12-07 | 等 CI #1954 |
| 魚魚棟 · Claude | 开屏公告「当前版本不再提示」改成圆角毛玻璃开关行，去掉金色硬边框 | — | t3/notice-off-glass | 12-07 | PR #1952 |
| 魚魚棟 · Claude | 设置页按「常规与外观」重排：特效、翻译、辞典、查词、语音、文字与注音、内嵌、沉浸、位置、游戏内面板；个人主页去掉空标题栏；账号区分昵称与登录 ID | — | t3/compact-settings-panels | 12-06 | 在做 |
| 魚魚棟 · Claude | 卡面墙只留挂卡墙：删掉简洁列表和胶囊切换开关，列数和卡套大小随窗口宽度适配 | — | t3/919d66b8 | 12-07 | 在做 |
| Codex | 排查并修复主窗口弹窗关闭按钮焦点环测试偶发失败 | — | t3/focus-ring-flake-fix | 12-06 | 暂停：四倍 CPU 降速仍有截图差异，草稿 #1935 |
| 魚魚棟 · Claude | 阅读层：译文区闪黑色长方块（沉浸模式模糊译文糊成黑条）；只剩译文的回写误判归 #1929 | — | t3/reader-overlay-visibility-flicker | 12-06 | 等 CI #1933 |
| 魚魚棟 · Claude | 网文插图：哔哩正文和「插图」章的图并进正文（卷首彩页）、小说家吧挿絵，novel_web_image 带 Referer 取图并缓存（隐藏 WebView 取整章） | — | t3/novel-web-illustrations | 12-06 | 等 CI #1927 |
| Codex | KAG、Siglus、Ren’Py 逐句窗口及 NScripter 整本语义恢复 | — | t3/kag-line-window、t3/siglus-line-window、t3/renpy-line-window、t3/nscripter-ep1-scenes | 12-06 | #1921、#1925 等合并；#1923 暂停，整本 473/48280，立绘宏仍丢窗口状态；Siglus 暂停，正文换框待验证 |
| Codex | 剧本逐句消息窗口排版、读取器审计与 NScripter / TyranoScript 回放 | — | t3/script-layout-audit、t3/nscripter-script-window、t3/tyrano-script-window | 12-06 | 等 CI #1918、#1919、#1920 |
| 魚魚棟 · Claude | 网文阅读页「阅读主题」：5 亮 5 暗权威配色（Pantone 年度色、Dulux Colour Awards、Material 暗色、日本传统色）+ 自定义主题 | — | t3/novel-reader-themes | 12-06 | 等 CI #1917 |
| Codex | Artemis IET 正文字号和行高随游戏配置 | — | t3/artemis-game-font-size | 12-06 | 等 CI #1916 |
| Codex | 书籍评分接入日英社区与短评翻译 | — | t3/global-book-community-reviews | 12-06 | 等 CI #1903 |
| 魚魚棟 · Claude | 书架里外观设置不生效（点读框、Alt+T 一直实色）、语音页音量/语速滑条太短 | — | t3/reader-controls-appearance | 12-06 | 在做 |
| 魚魚棟 · Claude | 设置 → 外观与主页重新整理：常用项在前、少用颜色收进「更多外观选项」；页面玻璃改成全局预设（清透/标准/浓郁/自定义）加按页面单独调整，旧每页数值自动迁移；滑条数值改成可输入的小胶囊 | — | t3/appearance-settings-layout | 12-06 | 等 CI（#1911） |
| 魚魚棟 · Claude | 书架阅读页控件合并：底部胶囊和右下角阅读菜单合成一套 | — | t3/shelf-reader-controls | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架网文阅读页 ✦ 点读与翻译设置做进右侧侧栏二级菜单，不再弹悬浮面板 | — | t3/reader-settings-submenu | 12-06 | 在做 |
| 魚魚棟 · Claude | 设置页信息架构与设计规范：导航按用途六组、每页页头写管什么与生效位置、旧位置跳转、搜索带路径、统一按钮；随后叠 PR 套用到辞典/查词/语音/复习/阅读历史/Anki/游戏库/书源/备份/账号各页并加即时预览 | — | t3/settings-ia-spec（#1966）、t3/settings-pages-apply（#1969，叠在 #1966 上） | 12-07 | 在做 |
| 魚魚棟 · Claude | 点读卡顶部操作区重排、整句结构拆解改紧凑（游戏和书架共用） | — | t3/lookup-card-layout | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架书籍详情页重排：封面改成游戏详情页同款镭射卡（cardify 抽成 holo-card.js 共用），标题区信息成组、毛玻璃主按钮、美化分类下拉，下半部分照游戏详情页（简介+评分左、资料栏右），评分按地区标注、没收录的来源不占位，关联哔哩哔哩漫画收进评分卡「…」 | — | t3/bookshelf-detail-laser-card | 12-06 | 等 CI #1898 |
| 魚魚棟 · Claude | 系列合集页重排：头部封面／标题／统计成组，管理合集改为开关，作品卡只留版本和安装状态，排序与移出放进管理模式 | — | t3/collection-page-redesign | 12-06 | 等 CI #1887 |
| Codex | WebView2 启动目录占用、已有首页激活与开屏退出 | — | t3/webview-profile-busy | 12-06 | 等 CI #1890 |
| 魚魚棟 · Claude | 「发现」书页导入书架 + 待读书（#1889）；哔哩轻小说正文「中文版没读到」修复（#1892）；去掉单独哔哩来源、作品等待页 / 作品页 / 配对卡 / 目录重排（#1900）；哔哩验证码后备（#1904） | — | t3/discover-book-import-flow、t3/linovelib-chapter-language、t3/discover-web-redesign、t3/linovelib-captcha | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架统一搜索 + 下载管理：书架搜索框同时搜本地、联网书源、自建书库，同一作品按来源/版本分组显示；点本地直接读、点联网直接导入，封面 iOS 式进度环，书架出现占位；工具栏下载管理器（并行、暂停/取消/重试、重启后恢复） | — | t3/unified-book-search（#1905 草稿，叠在 #1895 #1889 上）、t3/unified-book-downloads（#1906 草稿，叠在 #1905 上） | 12-06 | 等依赖合并 |
| 魚魚棟 · Claude | 书架顶部筛选：类型 / 题材 / 状态收进搜索框旁的筛选面板（不常驻），筛选控件做成书架和统一搜索共用的组件 web/novel-filter.js | — | t3/bookshelf-filter-panel | 12-06 | 等 CI #1901 |
| 魚魚棟 · Claude | 学习统计：同一本书同一个词的重复查词去重窗口按整秒算只有 1~2 秒（#1901 CI 偶发 lookups:2），改成满 2 秒，测试固定时钟 | — | t3/lookup-dedupe-window | 12-06 | 等 CI #1909 |
| Codex | 排查剧情中按 Alt+T 返回标题、阅读层保留旧句 | — | t3/alt-t-input-isolation | 12-06 | 暂停：隔离桌面无法确认剧情画面，待可验证的现场或日志 |
| Codex | WHITE ALBUM2（白色相簿2）原文显示异常诊断与验收 | #1872 | t3/wa2-text-overlay-fix | 12-05 | 在做 |
| 魚魚棟 · Claude | WHITE ALBUM2（白色相簿2）回归：固定 EmbedLeaf、首句隐藏、回写判断、联接目录汉化配对、片头字幕轨 | #1929 #1930 #1931 #1932 | t3/wa2-writeback-reply、t3/wa2-first-line-stream、t3/wa2-opening-monologue、t3/text-source-junction | 12-06 | 实机通过（主屏读档、新游戏、片头），#1929→#1930→#1931 叠层、#1932 独立，等 CI |
| Codex | 排查 Alt+T 自动提示词人物建议追加偶发失败，验证资料晚到与点击时序 | — | t3/alt-t-prompt-race | 12-05 | 已复现测试点击落空，等 CI #1871 |
| Codex | 排查并修复完整更新多源下载首次 SHA-256 校验失败 | — | t3/fix-update-restart-failure | 12-05 | 等 CI #1866 |
| 魚魚棟 · Codex | 发版资源上传无进度、断线恢复和元数据提交后的保存包续用 | — | t3/release-upload-resilience | 12-05 | 等 CI #1869 |
| 魚魚棟 · Claude | 个人主页资料卡原地编辑（点签名 / 背景 / 头像 / 昵称直接改，游戏区＋添加），空背景引导，统计和最喜欢的游戏按内容铺满 | — | t3/profile-card-editor-layout | 12-05 | 等 CI #1853 |
| 魚魚棟 · Claude | 游戏库「我的网盘 / NAS」入口放到工具栏，外部连接界面重做（引导页、面包屑、下载队列、失败原因） | #1814 #1852 | t3/remote-library-ui | 12-05 | 等 CI |
| Codex | 发布时沿用纯版本号、更新说明和登记提交之前的主线 CI | — | t3/release-trust-main-ci | 12-05 | 等 CI #1851 |
| Codex | 日文还原后的本地译文缓存、备份查找与配对状态 | — | t3/restore-translation-pairing | 12-05 | 在做 |
| Codex | 排查 Windows CI 测试分片的进程竞争，校准调度并连续实测 | — | t3/ci-shard-flakiness | 12-06 | 暂停：#1843 两轮 CI 均通过，实时对白每轮补跑两次，零补跑验收 0/3，保留草稿 |
| Codex | 官网静止页仅在滚动范围变化时重绘频谱滚动条 | — | fix/site-spectrum-scroll-range | 12-06 | 等 CI #1912 |
| Codex | 隔离假名拼写夹具时钟与 SQLite 建表耗时 | — | test/kana-spelling-fixture-clock | 12-06 | 等 CI #1913 |
| Codex | 隔离回放字体进程查询并避免测量透明文字 | — | fix/replay-fonts-and-transparent-text | 12-06 | 等 CI #1914 |
| Codex | 按实测耗时分四片，在每台 Windows runner 串行运行测试文件 | — | ci/windows-exclusive-file-shards | 12-06 | 等 CI #1915 |
| Codex | 等首页接管原声按钮的悬浮提示后再验证文字 | — | fix/game-voice-tooltip-ready | 12-06 | 等 CI #1910，独立合并 |
| 魚魚棟 · Claude | 详情页「作品简介」来源下拉首帧是大方框、「更新简介」掉到下一行，数据回来重绘后才变胶囊：详情页每次绘制都套共享下拉；合集详情排序下拉同理 | — | t3/synopsis-select-first-render | 12-05 | 进行中 |
| Codex | 统一汉化版换回日文工具名称和适用范围说明 | — | fix/jp-restore-naming | 12-05 | 等 CI |
| Codex | 排查 NeXAS 日文原版目录扫描与恢复提示 | — | t3/nexas-script-detection | 12-05 | 核对实机副本与面板判定 |
| 魚魚棟 · Claude | 新手引导重排：游戏内 16 步逐项亲手操作（校准当前句、拖动文本框、字号、译文自动缩小、选项样式、点读），图文教程加书架、书库与网盘两章 | — | t3/onboarding-text-options-calibration | 12-05 | 等 CI |
| Codex | 启动时提示新版，三次确认后本次继续使用旧版 | — | t3/force-update-legacy-confirm | 12-05 | 等 CI #1828 |
| Codex | Unity 滚轮归属测试等待插件收到指针状态（unity-wheel-hold） | — | t3/unity-wheel-hold-race (#1822) | 12-04 | 等 CI |
| Codex | 首页 QQ 卡片二维码加载验收 | — | t3/stabilize-flaky-ui-tests (#1819) | 12-04 | 等合并 |
| Codex | ファタモルガーナの館（海市蜃楼之馆）对白第 14 行坐标验收 | — | t3/fata-replay-line-position (#1820) | 12-04 | 等合并 |
| Codex | 排查 Anki 冷启动迟到窗口用例超时与后续用例取消 | — | t3/anki-window-test-timeout | 12-04 | 等 CI #1816 |
| 魚魚棟 · Claude | 游戏库筛选：按品牌、类型、题材、时长、年代等多选，卡片和详情页显示类型（VNDB 资料存 megulit.sqlite） | — | t3/library-metadata-filters | 12-04 | 在做 |
| 魚魚棟 · Claude | 书架「发现」做成统一入口：书目、成为小说家吧、哔哩轻小说的来源直接列出；网文能加入书架并带分类和阅读进度 | — | t3/webnovel-discovery-shelf (#1813) | 12-04 | 等 CI |
| 遠端存储 · Codex | 游戏库接自建 AList/OpenList、WebDAV、SMB 与 HTTP 目录，与书架共用连接管理 | — | t3/remote-library-download (#1814)、t3/remote-connections (#1810) | 12-04 | 等 CI |
| 魚魚棟 · Codex | 文库内置网文书源的搜索、目录和阅读实测及后端修复 | — | t3/novel-source-search (#1809), t3/novel-source-title-search (#1811) | 12-04 | 等 CI |
| 魚魚棟 · Codex | 自建书库 OPDS、Komga、LANraragi 接入和书架目录导入 | — | t3/library-source-integration | 12-04 | 等 CI #1817 |
| Codex | v1.4.30 隐藏游戏来源 | — | t3/hidden-game-visibility (#1800) | 12-04 | 等 CI |
| Codex | v1.4.30 空系列卡 | — | fix/library-empty-series (#1801) | 12-04 | 等 CI |
| Codex | v1.4.30 自动版本合集 | — | fix/retired-edition-collection (#1802) | 12-04 | 等 CI |
| Codex | v1.4.30 统计布面封面 | — | fix/statistics-cloth-cover (#1803) | 12-04 | 等 CI |
| Codex | v1.4.30 日报正文分享栏 | — | fix/daily-natalie-body (#1804) | 12-04 | 等 CI |
| Codex | v1.4.30 点读发音结束 | — | fix/lookup-playback-state (#1805) | 12-04 | 等 CI |
| Codex | v1.4.30 语法词块换行 | — | fix/grammar-token-wrap (#1806) | 12-04 | 等 CI |
| Codex | v1.4.30 掌握度筛选 | — | fix/study-mastery-filters (#1807) | 12-04 | 等 CI |
| Codex | v1.4.30 阅读进度提示 | — | fix/reader-progress-placement (#1808) | 12-04 | 等 CI |
| 魚魚棟 · Claude | 1.4.29 书架实测的界面与布局：设置面板首开空白、胶囊避让控件、漫画点读卡不盖对白、漫画框外拖选、点读卡读音预热、日报配图和正文排版、没封面的书的程序封面 | — | t3/shelf-ui-panel (#1785)、t3/shelf-ui-capsule (#1792)、t3/shelf-ui-comic-card (#1794)、t3/shelf-ui-comic-drag (#1795)、t3/shelf-ui-speak (#1796)、t3/shelf-ui-daily (#1797)、t3/shelf-ui-cover (#1798) | 12-04 | 等 CI |
| Codex | 1.4.29 书架实测：漫画识字升级、筛选计数及小说类型、点读词形、选区引擎、首启更新说明、小说原版书影数据 | — | fix/bookshelf-1429-ocr (#1789)、fix/bookshelf-1429-facets (#1791)、fix/bookshelf-1429-word (#1784)、fix/bookshelf-1429-translation (#1787)、fix/bookshelf-1429-notice (#1786)、fix/bookshelf-1429-covers (#1793) | 12-04 | 等 CI |
| Codex | 阅读层各面板滚轮隔离：KiriKiri 2、Unity IL2CPP 与指针命中 | — | t3/wheel-input-isolation | 12-04 | 等 CI #1790 |
| 魚魚棟 · Claude | Unity 游戏在点读卡上滚滚轮也推进游戏（ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉））：插件在游戏内丢弃归阅读层的滚轮（web/reader/modules/interaction.js、core/text-paths-unity.cjs、native/unitytext、setup/unity-text） | — | t3/reader-wheel-input-isolation | 12-04 | 等 CI #1783 |
| Codex | 排查文库详情页首次显示时开始阅读按钮只有 24px（web/novel-page.js、validation/novel-detail-layout.test.cjs） | — | t3/novel-detail-layout-flake | 12-04 | PR #1779 等 CI |
| Codex | 排查 Alt+T 作品翻译提示词编辑回归用例偶发读到空值（validation/altt-prompt-input.test.cjs） | — | t3/altt-prompt-flake | 12-04 | 等 CI（#1778） |
| Codex | 修复安装下载器 503 冷却后重新使用源的 Windows 测试偶发失败 | — | t3/setup-download-flake | 12-04 | 等 CI #1777 |
| 魚魚棟 · Claude | 漫画点读识字：没装识别模型时不再用通用 OCR 跨列拼句；Manga OCR 和 Comic Text Detector 改用 ONNX Runtime 运行（不再装 PyTorch），数据层给出每个字的位置 | — | t3/manga-ocr-runtime | 12-04 | 等 CI #1774 |
| 魚魚棟 · Claude | ひぐらしのなく頃に奉 綿流し編（寒蝉鸣泣之时 奉 棉流篇）原版 NVL：按住 Ctrl 跳过后阅读层显示帧数据和整页后文，首次启动整页被当成 3 个选项 | — | t3/higurashi-nvl-script-filter | 12-04 | 等 CI（#1773） |
| Codex | 修复 Windows 适配器测试启动器清理临时 MeguLit.exe 时的 EBUSY | — | t3/adapter-test-ebusy-cleanup | 12-04 | 等 CI（PR #1771） |
| 魚魚棟 · Claude | 书架顶部加分类筛选：全部 / 小说 / 漫画，再按细分、类型、题材、连载状态多选；分类取 AniList、Bangumi、国立国会图书馆 NDC，存进本地库；详情页可手动改 | — | t3/library-category-filters | 12-04 | 等 CI #1770 |
| 魚魚棟 · Claude | 顶部导航和各页文字的「文库」改名「书架」（Bookshelf / 本棚），三语同步 | — | t3/rename-library-to-bookshelf | 12-04 | 等 CI #1769 |
| Codex | 修复启动扫描大游戏库时阅读层状态等服务请求超时 | — | t3/library-scan-responsiveness | 12-04 | 等 CI #1772 |
| 魚魚棟 · Claude | 「游戏内功能未就绪」提示盖住首页、文库：启动时先开阅读层再扫游戏库（根因），提示只在游戏库 / 游戏页显示并改成不挡内容的可收起小条 | — | t3/reader-notice-context | 12-04 | 在做 |
| 魚魚棟 · Claude | 文库书籍详情页排版和按钮：封面与操作在上、作品资料和评分并排，主按钮与游戏详情页同一套，本机路径降为小号灰字并可复制 | — | t3/book-detail-layout-polish | 12-04 | 等 CI（#1765） |
| Codex | 修复已保存的作品翻译提示词无法再次修改 | #1758 | fix/1758-prompt-edit | 12-04 | 等 CI #1762 |
| 魚魚棟 · Claude | 文库、漫画、日报的点读框换成游戏阅读层（Alt+T）同一套点读框、胶囊和设置面板，删掉独立的黑金点读框；顺带修仰付匹配、漫画多列对白、封面、PDF 作者书名、书架流、缩略图条 | — | t3/unify-reader-lookup-ui | 12-04 | PR #1766（点读框）、PR #1776（封面 / PDF 作者书名 / 书架流）等合并 |
| 魚魚棟 · Claude | 正式包漏带 Unity 文本插件包，ひぐらしのなく頃に奉（寒蝉鸣泣之时 奉）原文没隐藏、和阅读层叠在一起：插件包随程序放进 setup/unity-text，发布前断言包里有它 | — | t3/higurashi-text-overlap | 12-04 | 等 CI（#1759） |
| 魚魚棟 · Claude | 提取日志的问题说明永远写「没有启动游戏」：查了 games 表不存在的列 | — | t3/log-export-current-game | 12-04 | 等 CI（#1760） |
| Codex | 追踪并修复 Windows 布局测试停止 Edge 后配置目录删除 EBUSY | — | t3/fix-edge-profile-lock | 12-04 | 等 CI（#1756） |
| Codex | Release.ps1 的主线 CI 复用、未签名打包输入检查、失败重试 | — | t3/release-trust-ci-guard-retry、t3/release-input-guard、t3/release-retry-assets | 12-04 | 等 CI（#1752、#1753、#1754） |
| Codex | 适配组件包签名下发、撤回和设置停用 | — | t3/component-pack-hot-update | 12-03 | PR #1751 等评审 |
| 魚魚棟 · Claude | 魔法少女ノ魔女裁判（魔法少女的魔女审判）新游戏手动校准前原文一直不藏：页面保存设置把隐藏路线改回读取 | — | t3/unity-no-read-wait | 12-03 | PR #1739 |
| 魚魚棟 · Claude | 新用户第一次开游戏时新手引导和新游戏提示同时出现、提示被压暗点不到（没有游戏时也报出了游戏标识） | — | t3/tour-waits-for-tip | 12-03 | PR #1732 |
| 魚魚棟 · Claude | 同一会话先开一部再开另一部，新游戏提示写成上一部作品（游戏关闭被当成新启动） | — | t3/new-game-tip-title | 12-03 | PR #1727 |
| 魚魚棟 · Claude | 内嵌面板「文字来源」卡片在英文、日文界面下仍是中文（跟进 #1711） | — | t3/embed-source-card-i18n | 12-03 | PR #1729 |
| Codex | 测试启动器按配置文件目录解析相对的测试包根目录 | — | t3/test-start-relative-root | 12-03 | 等 CI（#1719） |
| Codex | CI 桌面 PDF 识别请求大小测试的服务就绪条件 | — | t3/ci-pdf-request-limit | 12-03 | 等 CI #1720 |
| Codex | CI 无头 Edge 退出后清理专用配置目录 | — | t3/ci-edge-profile-exit | 12-03 | #1722 原生检查遇到 fontdot 整读失败 |
| Codex | CI 双主题面板文字对比度截图测量 | — | t3/ci-panel-contrast-sampling | 12-03 | 等 CI #1721 |
| Codex | CI fontdot 整字体读取自测的偶发字节不一致 | — | t3/ci-fontdot-read-oracle | 12-03 | 等 CI #1723 |
| 魚魚棟 · Claude | 「校准当前句」日志带上 WGC 截图助手各阶段耗时（ひぐらしのなく頃に奉 綿流し編 偶发未完成的诊断） | — | t3/calibration-capture-stages | 12-03 | 等 CI #1703 |
| 魚魚棟 · Claude | 星空鉄道とシロの旅（星空列车与白的旅行）新游戏第一句原文没隐藏：流被选中后补藏首句的文字组件（钩子 DLL） | — | t3/first-line-ui-hide | 12-03 | 等 CI #1705 |
| 魚魚棟 · Claude | 魔法少女ノ魔女裁判（魔法少女的魔女审判）新游戏第一句原文没隐藏：版本 Seed 登记剧情调用点，桥接预先开启并预选该流 | — | t3/first-line-dialogue-sites | 12-03 | 等 CI #1708 |
| Codex | CI 偶发失败：游戏库刷新、Anki 冷启动、服务超时、转区注册路径、详情释放、CDP 导航、语法与硬件探测 | — | t3/fix-flaky-ci-tests、test/ci-request-deadlines、test/ci-grammar-matching-budget、test/ci-detail-button-dataset、test/ci-edge-navigation-ready、test/ci-anki-window-events、fix/ci-windows-probe-ready | 12-03 | 等 CI #1695、#1696、#1697、#1698、#1699、#1700、#1701 |
| 魚魚棟 · Claude | 新作品开场第一句原文没隐藏：Unity 游戏的自动校准读不到当前画面却暂停隐藏（魔法少女ノ魔女裁判、星空鉄道とシロの旅） | — | t3/first-line-hide-unity | 12-03 | 等 CI #1687 |
| 魚魚棟 · Claude | 隐藏原文时「校准当前句」要先推进一句、等待期间原文和阅读层重叠（ひぐらしのなく頃に奉 綿流し編） | — | t3/calibrate-current-line-hidden | 12-03 | 等 CI #1688 |
| 魚魚棟 · Claude | 魔法少女ノ魔女裁判（魔法少女的魔女审判）「校准当前句」后阅读层比游戏原文高约 37px | — | t3/calibration-hide-first-line | 12-03 | 等 CI #1692 |
| Codex | ひぐらしのなく頃に奉 綿流し編（寒蝉鸣泣之时 第二章 棉流篇）译文位置、分句与引号，魔法少女ノ魔女裁判（魔法少女的魔女审判）剧本读音回放 | — | fix/1203a-script-ruby、fix/1203a-dialogue-quotes、t3/fix-translation-and-reading-issues | 12-03 | 等 CI #1685、#1689、#1691 |
| Codex | 魔法少女ノ魔女裁判（魔法少女的魔女审判）切换语言后的原文隐藏 | — | t3/1203a-naninovel-language-hide | 12-03 | 已合并 #1693，待归档 |
| Codex | Alt+T 校准预览、已保存状态和字号回退 | — | t3/1203a-style-preview | 12-03 | 已合并 #1690，CI 全过，取消校准后的字号与作品回放已复验 |
| Codex | 首次自动校准超时及窗口取样 | — | t3/1203a-first-calibration | 12-03 | PR #1710 已提交，可见台词复用 WGC，首句隐藏和两张实测截图回放已通过 |
| Codex | 测试启动器按可执行文件去重入库 | — | t3/1203a-launcher-library | 12-03 | 已合并 #1684，待归档 |
| Codex | 测试启动器在已打开的测试版定位目标游戏的启动按钮 | — | t3/1203a-launcher-button | 12-03 | 已合并 #1686，待归档 |
| Codex | 制服カノジョ３（制服女友3）光盘版 1203c 撤下标题数字、译文避开名牌 | — | #1726 t3/seifuku3-title-withdrawal、#1728 t3/seifuku3-nameplate-fit | 12-03 | 等 CI |
| Codex | 制服カノジョ３（制服女友3）日文光盘版 1203a 姓名粘连、注音串流和旁白重叠回放 | — | t3/uniform-girlfriend3-regressions | 12-03 | 等 CI #1694 |
| Codex | 修复收藏例句的长句进场动画观测偶发失败 | — | t3/sentence-focus-animation | 12-03 | 等 CI #1683 |
| 魚魚棟 · Claude | Alt+T 文字页新增「菜单」：菜单、图鉴、系统界面文字的字体和译文颜色、字号、位置可调；选项译文与选项注音加「恢复原版」 | — | t3/alt-t-custom-text-styles | 12-03 | 等 CI #1680 |
| Codex | 修复文库 PDF 和点读交互的无头 Edge 测试偶发 60 秒超时 | — | t3/reader-test-timeouts | 12-03 | 等 CI #1682 |
| Codex | 星空鉄道とシロの旅（星空列车与白的旅行）宴已读与未读文字颜色 | — | t3/utage-engine-read-color | 12-03 | PR #1679，待维护者复测 |
| Codex | 星空鉄道とシロの旅（星空列车与白的旅行）宴整句显示 | — | t3/utage-whole-line-reveal | 12-03 | PR #1676，待维护者复测 |
| Codex | 星空鉄道とシロの旅（星空列车与白的旅行）与共享阅读框译文到达时固定日文 | — | t3/utage-reader-display-fixes | 12-03 | PR #1675，待维护者复测 |
| 魚魚棟 · Claude | Alt+T 改字号后跟随的游戏字体变成默认字体（魔法少女ノ魔女裁判） | — | t3/game-font-kept-on-adjust | 12-03 | 在做 |
| 魚魚棟 · Claude | ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）：阅读层默认框译文换行宽度无效、译文窄 / 翻到日文上方（QQ 12-05） | — | t3/piofiore-reader-layout | 12-06 | PR #1888 待 CI |
| 魚魚棟 · Claude | 字幕拖动后记住位置 + 快捷键恢复跟随原文位置（QQ 12-05） | — | t3/subtitle-drag-remember | 12-06 | PR #1897 待 CI |
| 魚魚棟 · Claude | 热键主键漏进游戏轮询的按键状态（晚钟物语 Alt+T 回开头，QQ 12-05）：店主已定键盘钩子方案 | — | t3/hotkey-key-leak | 12-06 | PR #1896 待 CI |
| 魚魚棟 · Claude | 晚钟物语 seed 登记名牌区域，上移译文不压名牌（QQ 12-05） | — | t3/piofiore-dialogue-area | 12-06 | PR #1908 待 CI |
| 魚魚棟 · Claude | 游戏软重置（按 T 回开头）、全屏菜单、片头 logo 时阅读层留旧句（ピオフィオーレの晩鐘 -Ricordo-（晚钟物语），Artemis IET）：钩子上报脚本标签对消息层的显隐 / 销毁 / 重启 | — | t3/artemis-dialog-layer-state | 12-06 | PR #1928 待 CI；实机三场景已过（按 T、菜单、logo / 标题），连点六句不误收 |
| 魚魚棟 · Claude | Artemis IET 逐页窗口送到阅读层（ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）马可换框，接手 #1924，叠在 #1918 上） | — | t3/artemis-script-window | 12-06 | 在做：双语换框回放已修通（夹具不应答翻译请求），排队等实机 |
| 魚魚棟 · Claude | Artemis 译文不上翻（translationAbove，自适应开才缩小） | — | t3/artemis-translation-below | 12-06 | WIP，#1916 测试冲突未解 |
| 魚魚棟 · Claude | MeguLit 游戏提示卡弹在主屏而非游戏所在显示器（新游戏提示等） | — | t3/game-screen-cards | 12-06 | PR #1926 等 CI |
| 魚魚棟 · Claude | 热键被其他程序占用时热键面板提示；回到原文位置默认 Alt+R → Alt+B（NVIDIA 覆盖层占用） | — | t3/hotkey-taken | 12-06 | PR #1922 等 CI |
| 魚魚棟 · Claude | 手动校准读到游戏窗口的旧画面、始终匹配不到当前句（魔法少女ノ魔女裁判） | — | t3/manual-calibration-screen-retry | 12-03 | 在做 |
| Codex | 魔法少女ノ魔女裁判（魔法少女的魔女审判）图鉴按本地化键显示官方中文、修正段落与标题排版 | #1677、#1678 | t3/naninovel-official-translation-codex、t3/naninovel-catalog-typography-codex | 12-03 | 等合并 |
| 魚魚棟 · Claude | 阅读层日文默认字体从 MS Gothic 换成随包自带的 Noto Sans JP，旧默认值迁移一次，手选的不动 | — | t3/reader-default-noto-jp | 12-03 | 在做 |
| 魚魚棟 · Claude | Unity TMP 文本框里日文逐句缩字（ひぐらしのなく頃に奉 綿流し編）、缩小后 MS Gothic 变点阵、「校准当前句」不测量 | — | t3/reader-font-calibration-fixes | 12-03 | 在做 |
| Codex | 完整更新失败后重开旧版与恢复提示 | — | t3/update-failure-relaunch | 12-03 | 等 CI #1670 |
| 魚魚棟 · Claude | 主界面悬浮提示：原生 title 白框统一换成深色金边共享提示，首页封面游戏名并入单击/双击提示框 | — | t3/shared-styled-tooltips | 12-05 | 等 CI #1835 |
| Codex | 共用剧本字段的长度前缀写入 | — | cleanup/audit-frames | 12-03 | 等合并 #1666 |
| Codex | 测试版复用热更新 EXE 标识 | — | cleanup/audit-exe-stamp | 12-03 | 等合并 #1667 |
| Codex | 复用热更新 ZIP 测试夹具 | — | cleanup/audit-hot-zip | 12-03 | 等合并 #1668 |
| Codex | 删除阅读榜无调用的空标题函数 | — | cleanup/audit-leaderboard | 12-03 | 等合并 #1669 |
| 魚魚棟 · Claude | 文库 webnovel 迁到 #1400 的 websites / bilingual 架构，删重复实现（跟进 #1410） | — | （未开） | 11-29 | 暂停：等 #1400 合并 |
| 魚魚棟 · Claude | YU-RIS 引擎层：正文 N 倍逐字重复去重、正文线程选择 | — | engine-yuris | 11-26 | 暂停（已提交） |
| 魚魚棟 · Claude | 模拟器实验：Switch 模拟器（Eden/Ryubing）里读对话文本 + 换成等长空白隐藏原文、选项照常；样本 一部 Switch 乙游 + 海猫 Switch 版（DS 下… | — | exp/emulator-hook | 11-27 | 暂停：磁盘（E 盘剩余空间不足；adapt 下的 swit… |
| 魚魚棟 · Claude | 弹窗统一成网盘那套圆角毛玻璃（教程、开屏公告、更新、首启、确认框、游戏内引导卡），主按钮统一成毛玻璃胶囊（红色折角只留启动游戏） | — | t3/shared-glass-dialogs | 12-06 | PR #1893 等 CI |
| 魚魚棟 · Claude | CI 反复失败的用例分类并修根因（焦点环截图、Anki 迟到窗口、runner 关动画统一固定）；开 PR 前预检 tools/pre-pr-check.cjs | — | t3/ci-flaky-root-causes、t3/pre-pr-check | 12-07 | 等 CI #1975 #1976 |
| 魚魚棟 · Claude | 设置去掉「Hook 模式」下拉（读取原文/内嵌/euphoria 0.474/关闭），只留内嵌；旧存的 read/off 一次性迁移为 embed | — | t3/hide-hook-mode-setting | 12-08 | 在做 |
| 魚魚棟 · Claude | 设置·翻译：每个要密钥的引擎写清凭据叫什么、去哪申请（连接设置加说明和「获取密钥」按钮），「翻译怎么选？」教程跟随所选引擎，不再只写 DeepSeek | — | t3/translation-key-guides | 12-08 | 等 CI #1992 |
| 魚魚棟 · Claude | Alt+T 外观页顶上三张卡改成真实面板的缩小渲染（复用 #1999 的 panel-preview，一个渲染源），删掉 panel-look.js 的手绘 thumb() | — | t3/real-panel-preview-thumbs | 12-08 | 等 CI #2068（叠在 #1999 上） |

| 魚魚棟 · Claude | 书架网文阅读器右上工具栏面板过渡重做：从按钮方向展开、面板间交叉淡化+高度过渡、点读与翻译二级页左右推入推出且内容预渲染、可打断、无闪白黑屏（web/novel-web-book.*、web/reader/library-bootstrap.js、library-host.css、web/lookup-host.js） | — | t3/reader-panel-motion | 12-08 | 等 CI #2016 |
| 魚魚棟 · Claude | 书架网文「读取目录」「读取本话」太慢：目录/正文本地缓存先显示、分页并行、找中文版并行、预取前后话 | — | t3/novel-web-speed | 12-08 | 等 CI #2006 |
| 魚魚棟 · Claude | 设置·游戏内面板的实时预览改成游戏里真实的 Alt+T 菜单、对话记录、点读窗口（阅读层模块原样渲染，不再画示意图） | — | t3/7f02f964 | 12-08 | 等合并 #1999 |
| 魚魚棟 · Claude | 书架网文书本视图翻页重做：跟手的纸张卷曲（折线跟指针、任意速度、松手按位置和速度翻完或回弹），点击/键盘/滚轮同一动画；页边热区去掉越界描边，悬停改页角掀起 | — | t3/novel-page-curl | 12-08 | 等 CI #2020 |
| 魚魚棟 · Claude | 书架网文阅读页（真实书本/瀑布流/普通文档）拖选不了只能点读：正文恢复可选（主界面 body 全局 user-select:none），拖选出选区后查短语、小幅拖动算单击、复制不带注音；日报同一条路径一并修（web/novel-web-book.css、web/daily.css、web/lookup-host.js 的 bindTextLookup） | — | t3/web-novel-drag-select | 12-08 | 等 CI #2004 |
| 魚魚棟 · Claude | 测试偶发失败修根因：novel-reader-interaction 关 Edge 算进超时、credits-roll 按墙钟等帧、网文 ✦ 保存按钮和侧栏面板量在动画半路（daily 页面打不开未查明，只加了报错） | — | t3/reader-interaction-flake | 12-08 | 等 CI #2038 |
| 魚魚棟 · Claude | 测试偶发失败修根因（第二批）：release-input-guard Git Bash 下 tar、visual-check-budget 固定时长等 OCR（synopsis-moegirl / checkbox-square / profile-card-ui 未复现，game-copies 交 #2052） | — | t3/flake-batch-2 | 12-08 | 等 CI #2067 |
| 魚魚棟 · Claude | 测试偶发失败修根因（第三批）：backlog-missing-translation、altt-drag-glass（Fata）、altt-look-layout、altt-panel-contrast、altt-resize 高负载下失败 | — | t3/flake-batch-3 | 12-08 | 等 CI #2084 |
| 魚魚棟 · Claude | CI 失败修根因：GalNative.stop() 不等日志写完（wa2-movie-track 清目录 ENOTEMPTY） | — | t3/stop-flush-logs | 12-08 | 等 CI #2089 |
| 魚魚棟 · Claude | CI 失败修根因：Cardinal 启动 Edge 固定 5 s 等页面目标（CARDINAL_BROWSER_TARGET）、Page.enable 超时（altt-box-width-live） | — | t3/cardinal-launch-ready | 12-08 | 等 CI #2092 |
| 魚魚棟 · Claude | CI 失败修根因：cardinal-timing 首句在绑定重开 Hook 前送达被丢（固定 400 ms / 1.6 s 时间线） | — | t3/cardinal-timing-first-line | 12-08 | 等 CI #2097 |
| 魚魚棟 · Claude | library-title-from-work 依赖 shell 的 MEGULIT_RELAY_BASE（后台查共享适配连 cn-api）：测试自己关 relay | — | t3/title-from-work-relay | 12-08 | 等 CI #2098 |
| 魚魚棟 · Claude | CI 失败修根因：sentences-focus-reset-query 飞向书页 landed:false（书页模块点击时才首次 import，慢于落位等待 2.5 s） | — | t3/sentences-focus-landed | 12-08 | 等 CI #2107 |
| 魚魚棟 · Claude | 书架网文阅读器「阅读设置」(Aa) 面板重组：一级只留主题/字号/模式方向，排版、全部主题进二级页；「对照」移到 ✦ 下「译文」页，一书一种译文来源；分段控件滑动过渡；中文/中日显示主副强调修正 | — | t3/8e469a09 | 12-08 | 等 CI #2011 |
| 魚魚棟 · Claude | 清理死代码：可达性分析找未引用文件/导出、退役开关、重复实现、永不生效的 CSS，按目录小批 PR，不碰今晚其他会话在改的文件 | — | t3/dead-code-cleanup-1、t3/dead-code-web-modules、t3/dead-code-core-services、t3/dead-code-css | 12-08 | 等 CI #2003 #2010 #2009 #2024 #2040 #2050 #2053（#2040 等 #2010、#2024 合后 rebase） |
| 魚魚棟 · Claude | 测试与正确性：bug 台账（docs/bug-ledger.md）、按模块根因的属性测试（validation/prop-*.test.cjs）、隐含前提审计（docs/assumptions-audit.md）；分模块小批 PR，被其他会话改的模块只加测试/记反例 | — | t3/property-tests-bug-ledger | 12-08 | 等 CI #2005 #2012 #2015 #2017 #2026 #2028 #2029（#2015/#2026/#2028 依次叠在 #2005 上） |
| 魚魚棟 · Claude | 模拟器上的游戏完美内嵌：在 #1988 的客户机字符串写回上扩展到 yuzu 系各分支（suyu / sudachi / citron / Eden）的按标题读码表，再到 PPSSPP、Vita3K、PCSX2；隐藏原文时对话框里只剩 MeguLit 文字（只动模拟器钩子文件，不碰 KiriKiri / Unity / YU-RIS / BGI / Siglus / RealLive / Artemis / CatSystem2 / AdvHD） | — | t3/emulator-embed-text-hide | 12-08 | 草稿 #2056 #2057 #2058 #2059 #2060，等实机 |
| 魚魚棟 · Claude | 引擎内嵌：YU-RIS 在 RETURNCODE 指令处读整句、隐藏在画字入口、译文由引擎的 WORD 代码写回，选项读取点（#2027 草稿，等实机截图）；YU-RIS 0.5xx 明文剧本和 YPF 0x1F4（#2063）；BGI 零售版语音例程和读码表（#2049 草稿） | — | t3/yuris-bgi-engine-embed、t3/yuris-text-scenario、t3/bgi-engine-embed | 12-08 | 等 CI #2063；#2027 #2049 在做 |
| 魚魚棟 · Claude | 引擎内嵌：CMVS（Purple software）、Majiro、Softpal ADV 在引擎把剧本文本交给消息窗口的点写回 MeguLit 文字（正文、名字、选项、回想分开处理，新钩子默认不挂）；读码表 docs/engine-cmvs-embed.md、docs/engine-majiro-embed.md、docs/engine-softpal-embed.md | — | t3/engine-gap-cmvs-majiro-softpal | 12-08 | 在做 |
| 魚魚棟 · Claude | 引擎内嵌：NScripter（原版 nscr.exe 各版本）在解释器把正文行送进文字缓冲、select / csel 选项、lookback 回想的指令处写回 MeguLit 文字（默认不挂，seed 打开）；读码表 docs/engine-nscripter-embed.md；样本 うみねこのなく頃に（海猫鸣泣之时）EP1、ほたるゆき -SnowSky Edition-；只动 NScripter 自己的钩子文件，不碰 #1919 / #1923 的剧本逐句窗口 | — | t3/nscripter-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 书架本地书阅读器（真实书本）也用 novel-page-curl.js 跟手卷页、热区去越界描边；窄窗口单页时底栏让出页角，四个页角都能抓（叠在 #2020 上） | — | t3/novel-reader-curl | 12-08 | 等 CI #2036（叠在 #2020 上） |
| 魚魚棟 · Claude | 隐含前提审计反例：新装时文字设置每存一次注音下移 3px、译文间距减 8px（docs/assumptions-audit.md「设置存储与迁移」5） | — | t3/fix-text-preset-spacing-idempotent | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：设置文件带 UTF-8 BOM 时读成空、下一次保存覆盖其余值；解析失败不再用空对象覆盖原文件（「设置存储与迁移」6） | — | t3/fix-settings-bom-keep-file | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：同写法不同读音的生词（辛い つらい / からい）下划线颜色按写法+读音确定，不再取决于数据库返回顺序（「单词状态着色」3） | — | t3/fix-word-status-reading | 12-08 | 在做 |
| 魚魚棟 · Claude | 快进松开后停下的那一句原文和阅读层叠在一起（女装山脈（女装山脉））：快进期间写回 / 源头隐藏流照样答空白、不等答复，新键默认关、按引擎层开 | — | t3/skip-rehide | 12-08 | 草稿 #2079，等实机（依赖 #2027 的消息流） |
| 魚魚棟 · Claude | 回想共用通道（所有引擎唯一一条）：从 #2025 拆出 ToMe_ENGINE_LOG 开/关和回想行 kind b，加通用行上报 ToMe_ENGINE_TEXT role=log，和内核 LOG 判定分工，回想内容画回设计 | — | t3/backlog-channel | 12-08 | 草稿 #2083（叠 #2072），等发送方接上后实机 |
| 魚魚棟 · Claude | 卷页纸背质感：纸背比正面暗、带纸纹，折线旁圆柱明暗随卷曲半径变，底页投影随掀起加深，纸背隐约透出镜像的正面文字（叠在 #2036 上） | — | t3/page-curl-paper | 12-08 | 等 CI #2094（叠在 #2036 上） |
| 魚魚棟 · Claude | 名字牌隐藏总开关：设置 → 读取与显示「名字牌也换成 MeguLit 的字」（默认关）是所有引擎隐藏名字牌的唯一入口，内核 core/name-plate.cjs 统一把关；阅读层画的名字可点读 | — | t3/name-plate-switch | 12-08 | 等 CI #2106（叠在 #2072 上） |
| 魚魚棟 · Claude | follow-position-hotkey 偶发差 1px 修根因：切到翻译模式的入场缩放（megulit-box-in）不再作用于贴在游戏原文上的窗口，首句不再在缩放中被量歪 | — | t3/anchor-entrance-scale | 12-08 | 等 CI #2108 |
