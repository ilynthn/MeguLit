# HANDOFF：谁等 CI #2037什么
| 魚魚棟 · Claude | Alt+T 菜单：滑条值统一两位小数、拖滑条/切选项卡顿查根因修掉；外观页背景图模式发灰和横接缝、右下角暗角、顶栏和保存按钮重排成胶囊；文字、记录等页下半部分统一行布局（学习页除外） | — | t3/alt-t-slider-precision-perf | 12-14 | 在做 |
| 魚魚棟 · Claude | 游戏库合集卡封面和单作卡统一为同一个 3:4 封面矩形、标题行对齐；合集后层卡片重做为不被裁切的真实叠卡，悬停扇开 | — | t3/library-cover-size-stack | 12-14 | 等 CI #2275 |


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
| Codex | Defender ? CI #2419??? WinDefend ????????? | ? | t3/defender-provider-startup-race | 12-15 | ?? |
| 魚魚棟 · Claude | 游戏详情加「游戏设置 · 原位显示」：按引擎开关名字牌/选项/回想（1.4.38 说明里说的入口），写进这个 exe 的用户层 | — | t3/engine-game-settings-toggles | 12-11 | draft #2141 |
| 魚魚棟 · Claude | 两行句译文字号 ≤25px 时留在 CHAOS;CHILD（混沌之子）AUTO/SKIP 按钮上：译文让开的按钮区高度改为配置键，CHAOS;CHILD 设 2 行 | — | t3/translation-row-height-boundary | 12-11 | 等合并 #2138 |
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

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| Codex | 教程引导模态框「上一步」点击偶发失败（validation/tutorial-center.test.cjs） | — | t3/tutorial-prev-click-race | 12-17 | 在做 |
| Codex | 独立副本测内存和延迟，优化服务与阅读层，排除 #2483 范围 | — | t3/measure-and-reduce-performance | 12-17 | 在做 |
| Codex | 仓库整理，首页与文档导航、嵌套测试发现、工具索引、过期认领归档 | — | t3/repo-docs-and-discovery、t3/repo-nested-tests-1217、t3/repo-tools-1217、t3/repo-sweep-1217 | 12-17 | 等 CI #2484 #2485 #2486 #2487 |
| Codex | 修复 Alt+T 自定义翻译提示词中文输入法组字 | — | t3/fix-chinese-ime-prompt | 12-17 | 等 CI #2482 |
| Codex | 排查并修复 1.4.45 主窗口切页内存增长 | — | t3/webview-memory-leak | 12-17 | 等 CI #2483 |
| Codex | 修主线设置页分段控件的旧渐变断言 | — | t3/settings-subnav-ci-1445 | 12-16 | 已合并 #2479 |
| Codex | 1.4.45 双平台发布准备及同步已有子导航和版本抽屉分支 | #2451 #2452 | t3/release-1445-sync | 12-16 | 已发布 v1.4.45 Windows 和 macOS #2478 |
| Codex | 从库的更多菜单再次打开新旧版选择窗口 | — | t3/library-edition-more | 12-16 | 已合并 #2476 |
| Codex | 库侧栏分组标题移除实底和遮挡 | — | t3/library-group-labels | 12-16 | 已合并 #2475 |
| Codex | 作品库按公开作品标识自动解析和缓存标题标志 | — | t3/library-work-marks | 12-16 | 已合并 #2474 |
| Codex | 学习模式只控制游戏内伴读，恢复主窗口学习导航、首页和作品详情 | — | t3/learning-mode-overlay-scope | 12-16 | 等 CI #2449 |
| Codex | 修复 fontprobe 控制连接先建立时丢失 ready 回执及字点自测偶发失败 | — | t3/fontprobe-ready-race | 12-16 | 已合并 #2450 |
| 魚魚棟 · Claude | 下载管理重做（1.4.45）：删顶栏下载图标，入口统一在底部（作品库底栏「管理下载」，其他页底部胶囊），面板按正在下载/需要处理/排队/暂停/完成分组，排队可调序 | — | t3/downloads-management-redesign | 12-16 | 等 CI #2453 |
| 魚魚棟 · Claude | 作品详情页重做：顶部首页光晕、删返回、作品资料默认第一、统计右侧竖排、标签在启动行上、下一步引导、游戏档案和回想加载态 | — | t3/redesign-detail-page | 12-16 | 等 CI #2448 |
| 魚魚棟 · Claude | 1.4.45 主窗口界面统一（作品库风格）：首页、历史、日报、设置各页、工具、个人主页、教程、帮助、关于、外部网站/NAS/网盘/下载站、阅读器外框、弹窗与首启；字阶、次要文字对比度、按钮与分段样式、整块暗底、对齐与滚动（下载窗口已移交另一会话） | #2454 #2451 | t3/main-window-ui-unification、t3/main-window-subnav（叠在 #2447 上） | 12-16 | 等 CI |
| 魚魚棟 · Claude | 学习页各子页与社区页重做：共用二级标签组件 mg-subnav、词典搜索框、读过的词、成长对比度、交流帖子列表 | — | t3/learning-ui-redesign | 12-16 | 进行中 |
| 魚魚棟 · Claude | 社区页全面重做：阅读榜/每周热词/作品榜/关注/交流/帖子/发帖逐元素缝合，去重复标题和我的主页胶囊，未登录入口弹登录 | — | t3/community-page-redesign（叠在 #2447 上） | 12-16 | PR #2457 等 CI |
| Codex | 1.4.44 热修，恢复主窗滚动、作品库封面稳定和同版去重、小说译文 | — | t3/fix-1445-regressions | 12-16 | 等 CI #2445 |
| 魚魚棟 · Claude | 作品库同一作品多个版本：左栏一行可展开的版本抽屉、主区一张卡标版本数、详情页启动下拉切换版本 | — | t3/library-version-drawer | 12-16 | 等 CI #2452 |
| Codex | 沙耶の唄（沙耶之歌）2003 版汉化及恢复日文，接 #2346 画字行到原位阅读层 | — | t3/saya-embedded-replacement | 12-16 | 等 CI #2441 |
| Codex | ダンガンロンパ 希望の学園と絶望の高校生（弹丸论破 希望的学园和绝望的高中生）、スーパーダンガンロンパ2 さよなら絶望学園（超级弹丸论破2 再见绝望学园）PC 对话正文隐藏与阅读层原位显示 | — | t3/danganronpa-embed-replacement | 12-16 | #2440 待评审，日文版待店主实测 |
| Codex | macOS 双架构 Release 自动打包、镜像同步和 Windows 更新兼容测试 | — | t3/macos-release-bundles | 12-16 | 等 CI #2439 |
| Codex | 修复 kana-prefetch-cancel 测试慢加载超时 | — | t3/kana-prefetch-cancel-race | 12-15 | 等 CI #2432 |
| 魚魚棟 · Claude | Unity 接入 XUnity.AutoTranslator 的组件族（NGUI、TextMesh、FairyGUI、IMGUI、Utage），默认关，由 Seed 打开；审 Unity 写回：去掉换中文字体、输入框只读 | #2422 | t3/unity-xunity-text-components | 12-15 | 待审，等 CI 和店主实机 |
| Codex | 本地书日中对齐后可选 MiniLM 漏译提示及模型镜像（接 #2416） | — | t3/vecalign-labse-alignment | 12-15 | 等复审 #2424，截图待店主补，不进本次发版 |
| Codex | 缺日文自动获取清单发布与端点回归 | — | t3/fix-japanese-data-catalog | 12-15 | 等 CI #2423 |
| Codex | 本地小说按章节逐句对齐、缺译提示与漫画注音开关 | — | t3/bilingual-alignment-furigana | 12-15 | 等 CI #2416 |
| Codex | 书架预置公开小说漫画站、首次免责与导入后中日版本查找（接 #2412） | — | t3/book-comic-source-acquisition | 12-15 | 等 CI #2417 |
| Codex | 本地模型硬件探针冷启动超时 | — | t3/hardware-probe-ci-timeout | 12-15 | 等 CI #2415 |
| Codex | 书架双语书自动配对、保留各版书名及手动配对与取消 | — | t3/bilingual-book-pairing | 12-15 | 等 CI #2412 |
| 魚魚棟 · Claude | 开屏公告（正在开发中 → The Seed → 教程）缩小并重排：760×572 圆角毛玻璃、两栏、按钮统一，只改外观 | — | t3/polish-splash-notices | 12-15 | #2408 等 CI，界面截图待店主补 |
| 魚魚棟 · Claude | 点读卡细节打磨（游戏和书架共用）：对齐间距、字号层级、按钮状态、毛玻璃与拉条统一，只改呈现 | #2411 | t3/polish-lookup-card-ui | 12-15 | PR 待审，截图待店主补 |
| Codex | 接手复审，清理 Nitroplus 自测夹具和工具链路径，修正窗口桥首次绑定及断开处理，合入书架网页分支的主线变更 | — | t3/nitro-engine-hide、t3/reading-window-reconnect、t3/shelf-sources-inline-window | 12-15 | 已交接 #2346、#2331，#2375 已修复审意见，待复审 |
| Codex | 书架点读层及兄弟宿主启动等待回归，阅读框拖角、无限墙筛选避让与 PR 脚本 Defender 更新偶发失败 | — | t3/reader-readiness-race | 12-15 | 等 CI #2400 |
| Codex | CLANNAD（克兰娜德）Steam 版读档后漏藏和旧背景、行距与阴影、点读卡避让注音，排查校准及未响应，名牌策略沿用 #2385 | — | t3/clannad-load-state、t3/clannad-reader-layout-fixes、t3/clannad-calibrate-visible、t3/hookbridge-hang、t3/hook-pipe-read-disconnect | 12-15 | #2403 晚到姓名已改运行时回放，等 CI #2402、#2403、#2404、#2407、#2409，#2349 已补两部作品的临界排版，等 CI，实机复验交店主 |
| 魚魚棟 · Codex | 选项与菜单译文保留用户字号，只在自适应开启时缩小 | #2349 | t3/choice-menu-translation-size | 12-15 | 等 CI #2395 |
| Codex | 读码已解析变量或条件分支后，同等候选间避免借用其他场景的录音，仅补原声歧义判断和回归 | — | t3/reader-voice-templates | 12-15 | 等 CI #2387 |
| Codex | 按读码给出的完整路径取回章节原声，接入 RenPy 语音封包，沿用 #2361 的收藏和制卡绑定 | — | t3/reader-voice-paths | 12-15 | 等 CI #2383 |
| Codex | 读码换句后防抖期内旧译文回包覆盖当前点读行，以及快速折返漏译，不碰排版、多语或重试时序 | — | t3/reader-translation-turnover | 12-15 | 等 CI #2379 |
| Codex | 读码普通入口与详细入口按同一剧本语句读完整跨行台词及选项，含 RenPy 盲样转回归 | — | t3/reader-script-logical-lines | 12-15 | 等 CI #2377 |
| Codex | 读码与阅读层的补丁译文、预取富文本解释统一，保留换行与字面量 | — | t3/reader-patch-rich-text | 12-15 | 等 CI #2371 |
| Codex | 按 RenPy 剧本 ID 对齐原文与 tl 正文和选项语种，供多语言阅读和启动取证 | — | t3/renpy-script-language-evidence | 12-15 | 英法标注和混排日译配对已修，等 CI #2364 |
| Codex | 按 RPG 剧本实际对白和选项取证语种，排除界面与语音，不改启动和制卡 | — | t3/rpg-script-language-evidence | 12-15 | 第三轮复审已修，等 CI #2357 |
| Codex | 读码到 Anki 与收藏句的原声精确绑定及跨游戏同文隔离，不改 BGI 解包与制卡语言 | — | t3/line-voice-binding | 12-15 | 等 CI #2361 |
| Codex | 全引擎读码与阅读层（点读层、译文层）体检，按类修复，避开姓名、排版、NScripter 切流和多语言专项 | — | t3/engine-reading-layer-audit | 12-15 | 体检已交，修复各自登记，深化待确认 |
| Codex | 学习语言与辅助语言双行阅读，英韩中点读、分语言制卡和缺失剧本获取，沿用启动选项 | — | t3/multilingual-study-mode、t3/study-dictionaries、t3/study-anki-languages、t3/study-script-sources | 12-15 | 等 CI #2392、#2378、#2382、#2390 |
| Codex | 全引擎排查说话人读码、游戏名牌隐藏和阅读层重复补画，分离台词与名字 | — | t3/filter-speaker-names | 12-15 | 在做 |
| Codex | 修复うみねこのなく頃に（海猫鸣泣之时）EP1 日文版自动选到字体名、切流后叠字和无响应 | — | t3/nscripter-reading-stream-fix | 12-15 | 等 CI #2362 |
| Codex | 学习模式总开关和按作品记忆启动选项，只玩游戏按同发行版可用语言切换剧本并支持中断恢复 | — | t3/learning-mode-launch-choice、t3/launch-language-choice | 12-15 | 等 CI #2355、#2366，第二层待接语言控件 |
| Codex | 接手新版作品库视觉重做，调整两行顶栏、左栏类型多选和时钟、搜索与筛选布局，保留旧版样式 | — | t3/library-visual-redesign | 12-15 | 在做 |
| Codex | 接手统一作品库 #2351 新旧版切换、截图和前序栈回归，补游戏与书的单项/批量状态标记、打开目录和按作品类型细分筛选、动态收藏夹 | #2351 #2353 #2356 | t3/unified-library-switch t3/unified-library-status-folder t3/unified-library-facets | 12-15 | 等 CI #2353 #2356 |
| 魚魚棟 · Codex | 阅读层全局译文按整行留在日文下方，空间不足时上移，滚轮查看并避开按钮 | #2349 | t3/translation-stays-under | 12-15 | 等 CI #2349 |
| 魚魚棟 · Claude | WHITE ALBUM2（白色相簿2）阅读层三项：沉浸模式游戏文本框消失/转场时 MeguLit 文本不再自动隐藏（回归）；台词出现时一两秒只显示半截字形；打字机逐字显示时注音闪现，改为随底字渐入（可调） | #2307 | t3/fix-immersive-autohide-regression | 12-14 | 等 CI #2307 |
| Codex | 接手 #2350，修复网文阅读、PDF 点读、库扫描响应和 Windows CI 夹具偶发失败 | — | t3/stabilize-flaky-ci-tests | 12-15 | 完成 #2350 |
| 魚魚棟 · Codex | Alt+T 按作品调译文模糊程度和各文字层透明度，阅读层与 LOG 同步 | — | t3/translation-layer-opacity | 12-15 | 等 CI #2352 |
| 魚魚棟 · Claude | CI 偶发：书架导入界面测试 window.ready 30 秒超时（测试服务器逐请求读盘，读错误当 404，页面模块失败） | — | t3/fix-novel-acquire-ui-ready | 12-15 | CI 绿 待合 #2344 |
| 魚魚棟 · Claude | 阅读层译文守卫竞态：CPU 紧张时 600 ms 补问先于该行 220 ms 延迟请求发出，带着上一行序号（translation-guard.test.cjs 偶发） | — | t3/fix-translation-guard-race | 12-15 | CI 绿 待合 #2336 |
| 魚魚棟 · Claude | ハミダシクリエイティブ（常轨脱离Creative）隐藏原文后阅读层只画出最后一个字（「い」/「是的」）：Artemis2 字形片段被当成行，整句被截成最后一字 | — | t3/alt-t-hide-original-partial-lines | 12-15 | 等 CI #2335 |
| 魚魚棟 · Claude | ダンガンロンパ 希望の学園と絶望の高校生（弹丸论破 希望的学园和绝望的高中生）Steam 版：阅读层、翻译、记录带着 <CLT 4>…<CLT> 显示控制码（QQ 群友日志）；Spike Chunsoft 引擎层 source.stripCodes 剥掉 | — | t3/danganronpa-clt-tag-strip | 12-15 | 等 CI #2325 |
| 魚魚棟 · Claude | 下载站做成 shinnku 式原生目录：后台浏览器会话按站点规则读 otoame / touchgal / kungal；资源打开是网盘里的文件（TouchGal 资源盘等 Cloudreve 直接下载不开窗口，夸克列文件、下载时窗口登录），聚合搜索和主搜索框网页结果不跳系统浏览器；书架网页读成原生目录/正文，网文进阅读器，只在验证时弹窗 | — | t3/download-sites-inline-browser | 12-15 | 等 CI #2328、#2331（书架网页原生界面，叠在 #2328 上） |
| 魚魚棟 · Claude | CI 偶发：阅读页语音预热测试轮询 300 次就用页面，页面没就绪时报 __megulitLibraryHost is not defined；改为等页面自己的就绪信号或启动错误 | — | t3/fix-ci-flaky-speech-warmup-ready | 12-14 | 等 CI #2321 |
| 魚魚棟 · Claude | 一个框搜所有：游戏库和书架主搜索框输入后本地在前、在线（SearchGal / 下载站 / 书源）接在同一结果区；书架去掉独立「搜索小说漫画」按钮和两个「?」；「外部网站 / NAS / 网盘」的聚合搜索页和添加/管理连接重做（不再叠弹窗） | — | t3/shelf-search-unify-online | 12-14 | PR #2315 待审 |
| 魚魚棟 · Claude | Nitroplus（system.dll 一代）引擎层隐藏原文：沙耶の唄（沙耶之歌）汉化版与恢复日文后开隐藏时正文仍压在阅读层下 | — | t3/nitro-engine-hide | 12-15 | 待审 #2346：画字例程入口按打字机分支认出正文、换全角空格，引擎层开 draw.sourceHide=1，实机两种状态已过 |
| 魚魚棟 · Claude | 作品页「换成日文」：恢复时显示真实进度和预计剩余时间、不锁弹窗；扫描并进恢复，打开即判断能否恢复；找不到日文剧本时说明原因并引导一键换生肉/外部下载站；Steam 版自带日文资源直接还原 | — | t3/restore-japanese-progress-scan | 12-14 | 等 CI #2301 |
| 魚魚棟 · Claude | 引擎百科：作品页「技术资料 → 游戏引擎」点开引擎卡，工具页加引擎百科列表（资料来自 Galgame-Engine-Collect，CC BY-NC-SA 4.0），卡上写 MeguLit 支持程度 | — | t3/engine-encyclopedia | 12-14 | 等 CI #2272 |
| 魚魚棟 · Claude | 真红小站生肉（galgame0）下载点了就报「账号或密码不对」：改走站点签名路由拿预签名链接、过期重签；公开下载站被拒/限流按真实原因提示 | — | t3/fix-shinnku-download-signature | 12-14 | 等合并 #2269 |
| 魚魚棟 · Claude | 外部网站 / NAS / 网盘窗口加「聚合搜索」：调 SearchGal 公开 SSE 接口（地址可配），按站点分组显示平台标签三语胶囊，单站报错只在本组提示；真红小站结果走下载面板，其他站在内置网页窗口打开 | — | t3/searchgal-aggregate-search | 12-14 | 等 CI #2273 |
| 魚魚棟 · Claude | 外部网站 / NAS / 网盘窗口搜索结果显示站点自带的标签（真红小站分区名、moyu 的类型和语言），生肉、熟肉不同颜色 | — | t3/site-search-tags | 12-14 | 等 CI #2270 |
| 魚魚棟 · Claude | 作品页确认没有日文剧本时一键换成生肉：免责确认后从常用下载站找日文原版，下载校验、备份替换日文剧本和数据，删掉下载包和临时文件 | — | t3/raw-japanese-one-click | 12-14 | 等 CI #2271（叠在 #2270 上） |
| Codex | 下载面板后端、日文任务汇总与阅读器申请转发 | — | t3/download-panel-backend | 12-12 | 等 CI #2184 |
| 魚魚棟 · Claude | 设置 → 翻译 → 本地模型重做为两步：先选运行环境（内置 llama.cpp / Ollama / LM Studio / 自定义地址）再选模型；模型清单数据文件（Sakura/GalTransl 各版本量化、显存、提示词格式、许可证），按显存推荐并标能跑/勉强/不够，旧设置自动迁移 | — | t3/local-model-settings-redesign | 12-12 | 等 CI #2181 |
| 魚魚棟 · Claude | 等级统一为一条成长线：语法页去掉红魔族/魔力/RANK 改用个人主页同一个 Lv 和经验；新经验服务按学习行为加经验（阅读、查词、加词、Anki、五十音、语法等，每日上限防刷），各学习板块、首页、详情页、历史、阅读层升级提示都显示同一等级，新增「成长」页 | — | t3/unify-learning-levels | 12-12 | 在做 |
| 魚魚棟 · Claude | 反馈窗口重做（圆角毛玻璃、图标分组、自动带游戏、截图、发送预览、单号与历史）；Yui 匿名故障统计默认开启、设置开关、启动/闪退/没出字/钩子/下载故障采集、按阶段去重、本机限频、排队重试、日志包 yui/faults.json 对齐 QQ bot | — | t3/redesign-feedback-yui | 12-12 | #2177 CI 全绿，待维护者合并 |
| 魚魚棟 · Claude | 使用教程扩充与互动引导：教程中心（搜索、进度、动画演示）、主界面聚光灯引导、页面和设置旁的「?」上下文帮助、首次进入提示、完成事件留给等级系统 | — | t3/expand-interactive-tutorials | 12-12 | PR #2183 等 CI |
| 魚魚棟 · Claude | 顶栏「工具」页重做：盘点已有维护工具分类成卡（修复游戏、清理与空间、诊断与日志、数据备份、运行环境），统一清理缓存（先算大小再勾选清理），搜索和常见问题入口 | — | t3/redesign-tools-page | 12-12 | 等 CI #2179 |
| Codex | 修复文字渐变预览的正文与注音颜色，核对阅读层 | — | t3/fix-text-gradient-ruby | 12-12 | 等 CI #2173 |
| 魚魚棟 · Claude | 游戏库系列合集重做：按 VNDB 前作／续作／FD 关系分系列，同作品多版本归一，自动合集名不再取单个安装的名字（修 verify1428 泄漏名），正式版不收代理测试副本；合集卡和合集页重新设计 | #2178 | t3/game-collection-redesign | 12-12 | PR 已开，CI 中 |
| 魚魚棟 · Claude | 主界面浅色主题全面检查：对比度、顶栏、书籍详情、历史、复习空状态、弹窗毛玻璃 | #2185 | t3/light-theme-polish | 12-12 | CI 全绿待合 |
| Codex | 书架统一搜索、网文中转与公开书源、漫画归类和压缩包导入后端 | — | t3/bookshelf-sources | 12-12 | 草稿 #2158，等界面接续 |
| 魚魚棟 · Claude | 书架界面接续：搜索按可读程度分组、导入前确认卷册、按原因给下一步、排行页 | — | t3/bookshelf-sources | 12-12 | 等合并 #2158 |
| Codex | 网站文件索引后端、真红小站浏览搜索与下载 | — | t3/website-file-index-download | 12-12 | 等 CI #2172 |
| Codex | 网文卷页注音随纸遮挡、全屏阅读层文本框中文组字与焦点归还 | — | t3/reader-ruby-flip-ime-focus | 12-12 | 等 CI #2156 |
| Codex | 修复本地翻译快速换句积压、重复乱码与机翻缓存污染 | — | t3/local-translation-reader-fixes | 12-12 | 等 CI #2155 |
| Codex | 修复 BGI 撤权自测和网文侧栏测试偶发失败 | — | t3/fix-test-race-flakes | 12-11 | 等 CI #2150 |
| Codex | 新手引导切换游戏进程后续接当前步骤 | — | t3/persist-tour-progress | 12-11 | 等 CI #2144 |
| 魚魚棟 · Claude | 高缩放下新手引导点不动：卡片放不下时盖住要点的胶囊；按键中继换算改用页面自己的 devicePixelRatio；reader-pointer.log 记中继收到时间和事件循环延迟 | — | t3/onboarding-video-step-stall | 12-11 | 等 CI #2147 |
| Codex | 游戏档案固定译名随正文、名字牌和假名别名进入模型请求 | — | t3/bangumi-character-name-consistency | 12-11 | 等 CI #2140 |
| 魚魚棟 · Claude | 全屏游戏上 Alt+T 提示词框打不进字（接手上条排查：已实机复现，键盘留在全屏游戏上） | — | t3/alt-t-prompt-input-fix | 12-11 | 等 Claude 审 #2146 |
| 魚魚棟 · Claude | Ren'Py 引擎完美内嵌（6.x / 7.x Python 2 / 8.x）：在 Text 排版入口写回 MeguLit 文字，说话人名字、正文、选项、回想界面都不露原文；按版本细分读码表（docs/engine-renpy-embed.md） | — | t3/renpy-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 设置页按「常规与外观」重排：特效、翻译、辞典、查词、语音、文字与注音、内嵌、沉浸、位置、游戏内面板；个人主页去掉空标题栏；账号区分昵称与登录 ID | — | t3/compact-settings-panels | 12-06 | 在做 |
| 魚魚棟 · Claude | 卡面墙只留挂卡墙：删掉简洁列表和胶囊切换开关，列数和卡套大小随窗口宽度适配 | — | t3/919d66b8 | 12-07 | 在做 |
| Codex | 排查并修复主窗口弹窗关闭按钮焦点环测试偶发失败 | — | t3/focus-ring-flake-fix | 12-06 | 暂停：四倍 CPU 降速仍有截图差异，草稿 #1935 |
| Codex | KAG、Siglus、Ren’Py 逐句窗口及 NScripter 整本语义恢复 | — | t3/kag-line-window、t3/siglus-line-window、t3/renpy-line-window、t3/nscripter-ep1-scenes | 12-06 | #1921、#1925 等合并；#1923 暂停，整本 473/48280，立绘宏仍丢窗口状态；Siglus 暂停，正文换框待验证 |
| 魚魚棟 · Claude | 书架里外观设置不生效（点读框、Alt+T 一直实色）、语音页音量/语速滑条太短 | — | t3/reader-controls-appearance | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架阅读页控件合并：底部胶囊和右下角阅读菜单合成一套 | — | t3/shelf-reader-controls | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架网文阅读页 ✦ 点读与翻译设置做进右侧侧栏二级菜单，不再弹悬浮面板 | — | t3/reader-settings-submenu | 12-06 | 在做 |
| 魚魚棟 · Claude | 「发现」书页导入书架 + 待读书（#1889）；哔哩轻小说正文「中文版没读到」修复（#1892）；去掉单独哔哩来源、作品等待页 / 作品页 / 配对卡 / 目录重排（#1900）；哔哩验证码后备（#1904） | — | t3/discover-book-import-flow、t3/linovelib-chapter-language、t3/discover-web-redesign、t3/linovelib-captcha | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架统一搜索 + 下载管理：书架搜索框同时搜本地、联网书源、自建书库，同一作品按来源/版本分组显示；点本地直接读、点联网直接导入，封面 iOS 式进度环，书架出现占位；工具栏下载管理器（并行、暂停/取消/重试、重启后恢复） | — | t3/unified-book-search（#1905 草稿，叠在 #1895 #1889 上）、t3/unified-book-downloads（#1906 草稿，叠在 #1905 上） | 12-06 | 等依赖合并 |
| Codex | 排查剧情中按 Alt+T 返回标题、阅读层保留旧句 | — | t3/alt-t-input-isolation | 12-06 | 暂停：隔离桌面无法确认剧情画面，待可验证的现场或日志 |
| Codex | WHITE ALBUM2（白色相簿2）原文显示异常诊断与验收 | #1872 | t3/wa2-text-overlay-fix | 12-05 | 在做 |
| Codex | 日文还原后的本地译文缓存、备份查找与配对状态 | — | t3/restore-translation-pairing | 12-05 | 在做 |
| Codex | 排查 Windows CI 测试分片的进程竞争，校准调度并连续实测 | — | t3/ci-shard-flakiness | 12-06 | 暂停：#1843 两轮 CI 均通过，实时对白每轮补跑两次，零补跑验收 0/3，保留草稿 |
| Codex | 排查 NeXAS 日文原版目录扫描与恢复提示 | — | t3/nexas-script-detection | 12-05 | 核对实机副本与面板判定 |
| 魚魚棟 · Claude | 游戏库筛选：按品牌、类型、题材、时长、年代等多选，卡片和详情页显示类型（VNDB 资料存 megulit.sqlite） | — | t3/library-metadata-filters | 12-04 | 在做 |
| 魚魚棟 · Claude | 「游戏内功能未就绪」提示盖住首页、文库：启动时先开阅读层再扫游戏库（根因），提示只在游戏库 / 游戏页显示并改成不挡内容的可收起小条 | — | t3/reader-notice-context | 12-04 | 在做 |
| 魚魚棟 · Claude | Alt+T 改字号后跟随的游戏字体变成默认字体（魔法少女ノ魔女裁判） | — | t3/game-font-kept-on-adjust | 12-03 | 在做 |
| 魚魚棟 · Claude | Artemis IET 逐页窗口送到阅读层（ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）马可换框，接手 #1924，叠在 #1918 上） | — | t3/artemis-script-window | 12-06 | 在做：双语换框回放已修通（夹具不应答翻译请求），排队等实机 |
| 魚魚棟 · Claude | 手动校准读到游戏窗口的旧画面、始终匹配不到当前句（魔法少女ノ魔女裁判） | — | t3/manual-calibration-screen-retry | 12-03 | 在做 |
| 魚魚棟 · Claude | 阅读层日文默认字体从 MS Gothic 换成随包自带的 Noto Sans JP，旧默认值迁移一次，手选的不动 | — | t3/reader-default-noto-jp | 12-03 | 在做 |
| 魚魚棟 · Claude | Unity TMP 文本框里日文逐句缩字（ひぐらしのなく頃に奉 綿流し編）、缩小后 MS Gothic 变点阵、「校准当前句」不测量 | — | t3/reader-font-calibration-fixes | 12-03 | 在做 |
| 魚魚棟 · Claude | 文库 webnovel 迁到 #1400 的 websites / bilingual 架构，删重复实现（跟进 #1410） | — | （未开） | 11-29 | 暂停：等 #1400 合并 |
| 魚魚棟 · Claude | YU-RIS 引擎层：正文 N 倍逐字重复去重、正文线程选择 | — | engine-yuris | 11-26 | 暂停（已提交） |
| 魚魚棟 · Claude | 模拟器实验：Switch 模拟器（Eden/Ryubing）里读对话文本 + 换成等长空白隐藏原文、选项照常；样本 一部 Switch 乙游 + 海猫 Switch 版（DS 下… | — | exp/emulator-hook | 11-27 | 暂停：磁盘（E 盘剩余空间不足；adapt 下的 swit… |
| 魚魚棟 · Claude | 设置去掉「Hook 模式」下拉（读取原文/内嵌/euphoria 0.474/关闭），只留内嵌；旧存的 read/off 一次性迁移为 embed | — | t3/hide-hook-mode-setting | 12-08 | 在做 |
| Codex | 清理游戏绘制 MeguLit 文字的原生及页面残留，写回只留隐藏原文 | — | t3/remove-game-text-rendering | 12-11 | 等审 #2142 |
| 魚魚棟 · Claude | Alt+T「学习」页和设置里的 Anki 制卡重排：连接状态一眼可见、一个按钮连上 Anki、高级项折叠、开关讲人话、按钮改毛玻璃胶囊；删掉早期 demo ToMe 的提及与专用路径（已有笔记类型和卡片不动） | — | t3/study-anki-redesign-remove-tome | 12-14 | 等 CI #2302 |
| 魚魚棟 · Codex | Alt+T 菜单整体重做：十页信息结构重排（哪组在一起、常用在前、少用折叠）、短开关一行两个、开关控件重新设计、滑条/下拉/子标签/分组标题/保存条统一组件，中英日文案重写；给译文模糊程度、各层透明度、顶部胶囊外观留好位置 | — | t3/redesign-alt-t-menu | 12-15 | 等 CI #2358 |
| 魚魚棟 · Claude | 多语言学习 E 段界面：启动框缺剧本提示、下载站检索结果、下载与清理两次确认、分步进度、试译与本地模型选择 | — | t3/study-language-source-ui-e | 12-15 | 等 CI #2399 |
| 魚魚棟 · Claude | 引擎内嵌通用写空：原型 hide.rawBlank（直接类钩子写空保留控制码，默认关）draft 不合并；冷启动驱动两处修复（自有副本无存档目录照跑、竖排误读菜单重组）拆到 #2426；在查隐藏桌面输入送不进游戏（あやかしびと、System-NNN、制服カノジョ3 都停在标题） | #2425 #2426 | t3/shared-engine-embed-framework t3/cold-driver-save-ocr | 12-15 | #2425 draft 原型；#2426 等 CI；输入调研中 |

| 魚魚棟 · Claude | 引擎内嵌：YU-RIS 在 RETURNCODE 指令处读整句、隐藏在画字入口、译文由引擎的 WORD 代码写回，选项读取点（#2027 草稿，等实机截图）；YU-RIS 0.5xx 明文剧本和 YPF 0x1F4（#2063）；BGI 零售版语音例程和读码表（#2049 草稿） | — | t3/yuris-bgi-engine-embed、t3/yuris-text-scenario、t3/bgi-engine-embed | 12-08 | 等 CI #2063；#2027 #2049 在做 |
| 魚魚棟 · Claude | 引擎内嵌：NScripter（原版 nscr.exe 各版本）在解释器把正文行送进文字缓冲、select / csel 选项、lookback 回想的指令处写回 MeguLit 文字（默认不挂，seed 打开）；读码表 docs/engine-nscripter-embed.md；样本 うみねこのなく頃に（海猫鸣泣之时）EP1、ほたるゆき -SnowSky Edition-；只动 NScripter 自己的钩子文件，不碰 #1919 / #1923 的剧本逐句窗口 | — | t3/nscripter-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：新装时文字设置每存一次注音下移 3px、译文间距减 8px（docs/assumptions-audit.md「设置存储与迁移」5） | — | t3/fix-text-preset-spacing-idempotent | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：设置文件带 UTF-8 BOM 时读成空、下一次保存覆盖其余值；解析失败不再用空对象覆盖原文件（「设置存储与迁移」6） | — | t3/fix-settings-bom-keep-file | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：同写法不同读音的生词（辛い つらい / からい）下划线颜色按写法+读音确定，不再取决于数据库返回顺序（「单词状态着色」3） | — | t3/fix-word-status-reading | 12-08 | 在做 |
| Codex | 随 #2142 重编安装包内的 Unity Mono 文本插件并核对清单 | — | t3/rebuild-unity-text-2142 | 12-11 | 等 CI |
| Codex | 第三轮引擎实机验收、原声与回想修复、scriptReading 实包回放、R4 坐标与 D2/D3 剧本入口 | — | t3/engine-game-validation | 12-13 | 等复审和 CI #2233 #2243 #2249 #2251 #2254 #2256，YU-RIS 离线回放中，实机暂停 |
| 魚魚棟 · Claude | 游戏库默认改为「侧栏 + 主区」管理视图：左侧搜索/筛选/按最近游玩分组的紧凑列表，右侧最近货架 + 排序 + 统一尺寸封面网格，点侧栏直接看作品页；筛选条件胶囊、网格/列表切换、封面大小、分组方式、多栏筛选浮层 + 动态合集（统一库阶段 1；阶段 2 书进库+类型维度+右栏详情宿主 #2323、阶段 5 顶栏合成「作品库」#2330、阶段 3 收藏夹+卷册一张卡 #2345、阶段 4 右键菜单+多选批量 #2347 依次叠在上面） | #2317 #2323 #2330 #2345 #2347 | t3/game-library-steam-view | 12-14 | 待审 |
| 魚魚棟 · Codex | 游戏顶部 MeguLit 胶囊：悬停展开有时只显示一半（拖窗口才恢复）修根因；胶囊重新设计；外观可调项进 Alt+T「外观」（大小、透明度、平时隐藏等，可按作品保存） | — | t3/reader-capsule-redesign t3/reader-capsule-appearance | 12-15 | 首帧修复 #2359、外观设置草稿 #2394 已推，离线预检通过，待店主实测与补图 |
| 魚魚棟 · Claude | 添加游戏可选 .bat/.cmd/.lnk 启动脚本：按脚本目录启动、不弹控制台、转区作用到脚本拉起的游戏，跟踪子进程认出真正的游戏进程 | — | t3/add-bat-launcher-support | 12-14 | 等 CI #2319 |
| 魚魚棟 · Claude | 统一库详情页 A 方案：游戏和书共用 Steam 式头部（横幅、立体翻卡、主胶囊下拉、吸顶条、本机收藏），信息区+动态+右栏卡片（笔记、我的评价）叠在上面 #2334 | #2324 #2334 | t3/book-detail-grid-redesign t3/detail-activity | 12-14 | #2324 #2334 等 CI |
| 魚魚棟 · Claude | 游戏库重新扫描清空作品的中文名等其他标题（详情页标题下中文名变空）：同一部作品重扫改为并入 | — | t3/library-rescan-keeps-names | 12-15 | #2327 等 CI |
| 魚魚棟 · Claude | 书架网文阅读页 Aa 一级直接调正文 / 注音 / 译文：字体、字号、注音显示与大小、译文大小，改了立刻生效、重开保留 | — | t3/novel-reader-text-settings | 12-14 | 等 CI #2312 |
| 魚魚棟 · Claude | 书架小说阅读器版心改 Van de Graaf 边距：上 48 下 96 外 64、中缝 64，关闭按钮退到外边距 | — | t3/novel-reader-margins | 12-14 | 等 CI #2314 |
| 魚魚棟 · Claude | 网文阅读页：翻译 API 拒绝了密钥 / 余额不足时整话每段「这段没取到译文 · 点一下重试」、不说原因；汉化话名不带卷名看着像配错（無職転生 第十二話 ↔ 书籍版第 2 卷第一话） | — | t3/fix-novel-bilibili-translation-match | 12-14 | 等 CI #2305 |
| 魚魚棟 · Claude | 网格与版式审计落地：全站令牌（4px、字阶、12 栏）+ 输入框/按钮统一、去 HUD 尖角；学习/历史/作品页/设置/社区/统计子标签栏统一组件；每页字阶与行高、分隔线改间距、页边对齐 60/1476（不碰游戏库外壳、详情页、Alt+T、外部网站、换成日文、小说阅读器） | #2322 #2326 #2329 #2333 | t3/grid-layout-audit-batches、t3/grid-subtabs、t3/feedback-clip、t3/grid-type-margins | 12-14 | ① 令牌+控件 #2322、② 子标签栏 #2326、反馈弹窗被裁 #2329 等 CI、③ 字阶与页边 #2333 等 CI；Alt+T 设计统一等 #2302 和滑条 PR 合并后开做 |
| 魚魚棟 · Claude | 关闭首页（Alt+F4 / 任务栏）后 MeguLit 不退出、再次启动只弹 WebView2 报错：首页所有关闭方式走同一路径 | — | t3/webview2-show-running-recovery | 12-14 | 等 CI #2318 |
| 魚魚棟 · Claude | PR 上的 macOS 检查合成一个工作流、一台机器按改动跑需要的项，重推自动取消旧运行；触发路径按测试实际读到的文件收窄（main/发版照常验证） | — | t3/macos-ci-concurrency-paths | 12-15 | 在做 |
| Codex | Godot Dialogic 封包与散装项目台词、角色和格式标签一致性 | — | t3/dialogic-packed-rows | 12-15 | #2237 已变基，格式标签回归与评审已处理，等 CI |
| Codex | BGI 语音库与分段原声的可播放状态，保留其他引擎的原声匹配 | — | t3/bgi-voice-archive | 12-15 | #2232 已解冲突，分段可播放性回归与评审已处理，等 CI |
| 魚魚棟 · Claude | 主窗口设计：标志改两行高刊头、第一行改安静菜单栏、主导航和作品条改无衬线（等店主定稿）；作品库字号落字阶；未安装方形封面重影；设置搜索移到左栏顶部；所有滑杆缩小菱形（含 Alt+T，统一 9px）；作品库在线结果去掉卡片套卡片 | #2391 #2393 | t3/main-window-topbar-type t3/library-square-cover-ghost t3/library-online-flat t3/settings-search-left t3/slider-thumb-smaller | 12-15 | 顶栏等店主看图；#2391 #2393 等 CI |
| 魚魚棟 · Claude | 作品库筛选浮层改小：贴着搜索框的紧凑浮层，常用组展开、其余收起显示已选数，隐藏 0 计数、合并重复分组、长列表组内搜索/更多，已选条件标签可逐个移除 | — | t3/compact-library-filter-panel | 12-15 | 草稿 #2405，等 CI 和店主看图 |
| 魚魚棟 · Claude | 「发现」书籍详情页改成统一作品库详情页同一套（横幅、镭射封面卡、按钮栏、作品资料），加入书架不再弹框改按钮原地变+轻提示 | — | t3/book-detail-ui-refresh | 12-15 | 等 CI #2414（base #2331） |
| Codex | 整页插图融入书本模式纸面 | — | t3/reader-paper-illustration | 12-16 | 已合并 #2467 |
| Codex | 聚合搜索下载队列匹配作品标题与横幅 | — | t3/search-download-art | 12-16 | 已合并 #2468 |
| Codex | 作品库在详情保留左栏并从主页入口返回，显示完整作者 | — | t3/library-home-entry | 12-16 | 已合并 #2469 |
| Codex | 新版库首次进入提示与旧版样式设置入口 | — | t3/library-edition-hint | 12-16 | 已合并 #2470 |
| Codex | 新版库半透明侧栏、主页入口与游戏小说漫画并发配图搜索 | — | t3/library-search-surface | 12-16 | 已合并 #2471 |
| Codex | 从首页卡牌跳转时根据库版本定位游戏，兼容已有筛选 | — | t3/home-card-library-selection | 12-16 | 已合并 #2472 |
