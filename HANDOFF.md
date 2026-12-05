# HANDOFF：谁在做什么

多人（RRF| 魚魚棟 · Claude | 个人主页 Discord 式资料卡：自定义背景、互看资料卡、设置分组、登录用户默认共享（1.4.32） | — | t3/profile-sharing-redesign-1 | 12-05 | 等 CI #1836 |
Z、魚魚棟的 Claude 会话、其他 agent）同时在修 MeguLit，为了不撞车、不重复修，所有人共用这一份登记表。

## 规矩
1. **开工前先跑查重**：`node tools/claim-check.cjs <关键词> <要改的文件>`。它只列出撞车的行（改同文件的 open PR、进行中、已完成、已合并），不用通读本文件和 HANDOFF-done。列出来的事有人在做、状态不是「完成」，就别做，换一条
2. **开工就登记、推分支**：在「进行中」表里加一行，写清谁、做什么、对应 issue、分支；分支当场推上去（或开 draft PR），别人的查重才看得到你改了哪些文件
3. **做完就挪走**：合并（或放弃）的当天，把这一行从「进行中」删掉，在 `HANDOFF-done.md` 最上面加一行：`- 日期 · 谁 · 做什么 · issue · PR`（放弃写「放弃」和原因）。HANDOFF 只留正在做的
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

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| 魚魚棟 · Claude | 个人主页资料卡原地编辑（点签名 / 背景 / 头像 / 昵称直接改，游戏区＋添加），空背景引导，统计和最喜欢的游戏按内容铺满 | — | t3/profile-card-editor-layout | 12-05 | 等 CI #1853 |
| 魚魚棟 · Claude | 游戏库「我的网盘 / NAS」入口放到工具栏，外部连接界面重做（引导页、面包屑、下载队列、失败原因） | #1814 #1852 | t3/remote-library-ui | 12-05 | 等 CI |
| Codex | 发布时沿用纯版本号、更新说明和登记提交之前的主线 CI | — | t3/release-trust-main-ci | 12-05 | 等 CI #1851 |
| Codex | 日文还原后的本地译文缓存、备份查找与配对状态 | — | t3/restore-translation-pairing | 12-05 | 在做 |
| Codex | 排查 Windows CI 测试分片的进程竞争，校准调度并连续实测 | — | t3/ci-shard-flakiness | 12-05 | 在做：#1843 阅读层文本对齐、首次绑定与四分片验收 |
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

