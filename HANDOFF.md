# HANDOFF：谁在做什么

多人（RRFZ、魚魚棟的 Claude 会话、其他 agent）同时在修 MeguLit，为了不撞车、不重复修，所有人共用这一份登记表。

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
| Claude | 默认管理员 PR 修：等待者被中途重开打断、side-by-side 副本提权改共用计划任务 | — | feat/default-admin | 12-01 | #1623 在做 |
| Codex | 修复集成测试版构建与启动失败提示 | — | fix/testbuild-integration | 11-30 | 等 CI 和评审 #1513 |
| 魚魚棟 · Claude（主界面 UI） | 游戏详情页「游戏档案」：角色表、术语表可看可改可删可恢复 | — | feat/game-memory-ui | 11-29 | 等合并 #1489 |
| 魚魚棟 · Claude（主界面 UI） | 文库发现页和阅读器侧栏外观对齐 | — | novel/redesign-2 | 11-29 | 等合并 #1490 |
| 魚魚棟 · Claude（主界面 UI） | 设置→本地模型「帮我选」：读配置推荐、一键安装并使用、试译 | — | feat/model-picker-ui | 11-29 | 等合并 #1491 |
| 魚魚棟 · Claude | 适配贡献默认开启：不提示，所有版本默认开，每次更新对所有人重新开启；设置 → 游戏库可关到下次更新 | — | fix/contrib-default-on | 11-28 | 完成（PR #1356） |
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
| アイキス3 sexy | v32132 | 豪華版 DVD（r84077）+ Ver.1.03 | NeXAS | 进行中（skeleton，待测试员实测：选项修了未见中文选项上屏） | 魚魚棟 · Claude | nexas/ai-kiss-3-sexy（MeguLit-Adapter） PR #1304 |
| OZMAFIA!! | v7833 | OZMAFIA!!（r15697） + 汉化外挂整包 | YU-RIS | 进行中 | 魚魚棟 · Claude | yuris/ozmafia（MeguLit-Adapter） PR #1312 |

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| Claude | 魔法少女ノ魔女裁判（魔法少女的魔女审判）启动未响应：图鉴类查询双重脱离 il2cpp 线程 | — | t3/fix-manosaba-admin-hang | 12-01 | #1636 CI 绿，等合并 |
| Codex | 适配组件包本地验签、启动快照与回滚 | — | t3/adapt-component-hot-update | 12-01 | #1629 等 CI 和评审 |
| Codex | 官网首页与子页空闲 CPU、动效及资源按需加载 | — | t3/website-performance-optimization | 12-01 | #1627 等 CI 和评审 |
| Codex | 完整更新并发、占用文件和失败提示 | — | fix/update-held-files | 12-01 | 在做 |
| Codex | 正式包 Defender 静态扫描及 CI 检查 | — | ci/defender-package-check | 12-01 | 在做 |
| Codex | fontdot read/scan lock contention replay | - | fix/fontdot-read-lock-replay | 12-01 | CI diagnosis |
| Codex | fontprobe Direct2D DrawText self-test | - | fix/fontprobe-drawtext-replay | 12-01 | CI diagnosis |
| Codex | SiglusEngine 剧本指令、角色与选项同步 | — | feat/siglus-script-semantics | 12-01 | 等审 #1605 |
| Codex | TyranoScript 日文剧本与翻译轨的指令语义 | — | feat/tyrano-script-semantics | 12-01 | 等审 #1612 |
| Codex | advhd 剧本指令语义与已有读取路径回放 | — | feat/advhd-script-semantics | 12-01 | 等审 #1616 |
| Codex | fvp 剧本指令语义与已有读取路径回放 | — | feat/fvp-script-semantics | 12-01 | 等审 #1617 |
| Codex | nexas 剧本指令语义与已有读取路径回放 | — | feat/nexas-script-semantics | 12-01 | 等审 #1615 |
| Codex | malie 剧本指令语义与已有读取路径回放 | #1620 | feat/malie-script-semantics | 12-01 | 等审，日文体验版 EXEC 回放通过 |
| Codex | shiinario 剧本指令语义与已有读取路径回放 | — | feat/shiinario-script-semantics | 12-01 | 等审 #1619 |
| Codex | RenPy 日文剧本与翻译轨的指令语义 | — | feat/renpy-script-semantics | 12-01 | 等审 #1613 |
| Codex | BGI 剧本指令语义与原有读取路径回放 | — | feat/bgi-script-semantics | 12-01 | 等审 #1606 |
| Codex | QLIE 剧本指令语义与原有读取路径回放 | — | feat/qlie-script-semantics | 12-01 | 等审 #1607 |
| Codex | Majiro 剧本指令语义与原有读取路径回放 | — | feat/majiro-script-semantics | 12-01 | 等审 #1608 |
| Codex | Softpal 剧本指令语义与原有读取路径回放 | — | feat/softpal-script-semantics | 12-01 | 等审 #1610 |
| Codex | 星空鉄道とシロの旅（星空列车与白的旅行）简体中文版静态适配 | #1200 | adapt/hoshizora-shiro | 12-01 | 宴 IL2CPP，待实机 |
| Codex | Artemis AST 剧本语义与选项组 | — | feat/artemis-script-semantics | 12-01 | 待评审 #1587 |
| Codex | YU-RIS 按 YSCM 指令识别正文与选项组 | — | feat/yuris-script-semantics | 12-01 | 待评审 #1591 |
| Codex | CatSystem2 正文、选项组与双语剧本同步 | — | feat/catsystem2-script-semantics | 12-01 | 待评审 #1595 |
| Codex | NScripter 剧本正文、选项组与注音 | — | feat/nscripter-script-semantics | 12-01 | 待评审 #1596 |
| Codex | RealLive 按剧本指令同步正文、样式与选择组 | — | feat/reallive-script-semantics | 12-01 | 待评审 #1598 |
| Codex | CMVS 真实消息调用接入统一剧本行模型 | — | feat/cmvs-semantics-yuris | 12-01 | 待评审 #1603 |
| Codex | 修复自动取帧取消与持续退避，核对手动校准 | — | fix/reader-capture-retry | 11-30 | 在做 |
| Codex | Unity TMP 正文位置与当前句彩字校准 | — | fix/tmp-current-calibration | 11-30 | 回放 |
| Codex | 前台事件与 tick 恢复守卫回放 | #1580 | test/foreground-restore-guards | 12-01 | 等 CI |
| Codex | 图鉴 TMP 行坐标和滚动视口 | — | feat/naninovel-menu-geometry | 12-01 | 在做 |
| Codex | Rust 宴剧本语义与阅读层行同步 | — | t3/utage-script-semantics | 11-30 | 在做 |
| Codex | 07th 与 Naninovel 在当前正文组件切换游戏与阅读层显示通道 | — | t3/07th-naninovel-display-channels | 12-01 | 待评审，依赖 #1525 |
| Codex | 07th 剧本行分类与同步 | — | t3/07th-script-semantics | 11-30 | 在做 |
| Codex | Naninovel 剧本命令及选项同步 | — | t3/naninovel-script-semantics | 11-30 | 在做 |
| Codex | KiriKiri 剧本行语义与运行时同步 | — | feat/kirikiri-script-semantics | 12-01 | 在做 |
| Codex | 制服カノジョ３（制服女友3）姓名页离开后恢复正文 | — | adapt/seifuku3-1367639-reader | 12-01 | 等评审 #1564 |
| Claude | 制服カノジョ3（制服女友3）开场 WARNING 数字串当台词 | — | t3/seifuku3-warning-noise | 12-01 | 等 CI #1631 |
| Claude | 制服カノジョ3（制服女友3）注音译文跟角色色、分角色列出说话人 | — | t3/seifuku3-reader-speaker-fixes | 12-01 | 等 CI #1632 |
| Claude | 制服カノジョ3（制服女友3）姓名框文字粘在台词后 | — | t3/seifuku3-name-glued | 12-01 | 等 CI #1634 |
| Claude | 制服カノジョ3（制服女友3）两行台词只读到第二行 | — | t3/seifuku3-two-line | 12-01 | 等 CI #1635 |
| Claude | 制服カノジョ3（制服女友3）作品配置晚到时撤下被禁的文本流（开场数字串） | — | t3/seifuku3-late-skip-rule | 12-01 | 等 CI #1640 |
| Claude | 星空鉄道とシロの旅（星空列车与白的旅行）宴标签 <dash=2> 漏进阅读层和译文 | — | t3/utage-dash-tag-reader-fix | 12-01 | 等 CI #1639 |
| Claude | 星空鉄道とシロの旅（星空列车与白的旅行）两行译文超出游戏窗口下沿 | — | t3/hoshizora-translation-overflow | 12-01 | 等 CI #1641 |
| Codex | 游戏过场、指针与输入法同时卡顿的性能对照诊断 | — | t3/gpu-dwm-perf-diagnostics | 12-01 | #1589 已完成标题菜单六组实测与 OP 对照，修复 GPU 探针读取写合并缓冲区的阻塞，待审 |
| Codex | 选项静止期间停止重复 OCR 定位 | — | fix/choices-on-change | 11-30 | 回放 |
| Codex | Naninovel 选项按按钮字形定位注音和翻译 | — | t3/naninovel-choice-positioning | 11-30 | 等评审 |
| Codex | 无边框全屏切回游戏恢复阅读层 | — | fix/borderless-reader-return | 11-30 | 前台事件回放 |
| Codex | Unity SerializedFile 托管引用的类型树与对象数据 | — | t3/unity-managed-reference-types | 11-30 | PR #1582 |
| Codex | Naninovel 选项按钮的注音、翻译与清除 | — | t3/naninovel-choice-hooks | 11-30 | 等 CI |
| Codex | 修复 Anki 复习与积压译文浏览器测试启动时序 | — | fix/anki-backlog-browser-readiness | 11-30 | 完成（PR #1563） |
| Codex | Naninovel 图鉴字段与可滚动段落接入阅读层，跟随全屏菜单显隐 | — | t3/naninovel-catalog-ui | 11-30 | 等评审 |
| Codex | 修复首页重载时日报缓存挤满界面状态请求 | — | t3/startup-reload-failure | 11-30 | 等 CI（PR #1553） |
| Codex | Naninovel 正文局部字色同步到阅读层 | — | t3/naninovel-inline-text-colors | 11-30 | 等 CI |
| Codex | 游戏钩子拒绝访问时记录 Win32 错误码、停止重连并提示权限处理 | — | t3/hook-permission-error | 11-30 | 等 CI 和实机复测（PR #1549） |
| Codex | 游戏钩子拒绝访问时记录 Win32 错误码、停止重连并提示权限处理 | — | t3/hook-permission-error | 11-30 | PR #1549 已回放普通实例退出、管理员 profile 分离与原生托盘退出，实际高权限启动待复测 |
| Codex | 热更新安装时校验缓存包并隔离解包输入 | — | t3/secure-elevated-launch | 11-30 | 等 CI |
| Codex | 阅读层把剧本中的「人（にほんじん）」借给普通的「人」 | — | t3/fix-reading-person-pronunciation | 11-30 | 等 CI #1548 |
| Codex | ひぐらしのなく頃に奉 綿流し編（寒蝉鸣泣之时 第二章 棉流篇）群主实测反馈，Unity/07th-Mod 共用层 | #1512 | adapt/higurashi-wata | 11-30 | 待群主重测（PR #1525，和全章节 #1531 衔接） |
| Codex | 限制自动截图频率并保留原文隐藏确认 | — | t3/disable-runtime-screenshots | 11-30 | 等 CI 和评审 #1562 |
| Codex | 陰キャラブコメ インシツマシマシ（孤僻爱情喜剧）：Ren'Py 正文先显示未展开的剧本再刷新 | — | t3/reader-stream-flicker | 11-30 | #1545，离线回放通过，待 CI 和实机复测 |
| Codex | Alt+T 手动校准：跟踪正文时仍可测量当前句的宽度、行距和字号 | — | fix/manual-calibration-following | 11-30 | PR #1544，本地回放通过，待 CI 和实测 |
| Codex | 游戏动画卡顿：排查 Unity 游戏进程 CPU 与 D3D11 绘制探针 | — | t3/investigate-game-cpu-stutter | 11-30 | 草稿 PR #1542，待实机确认及 CI |
| Codex | Ren'Py 选项旁缺少译文及陰キャラブコメ インシツマシマシ（孤僻爱情喜剧）开场注意图 | #715 | fix/renpy-screen-choices / fix/ocr-notice-pages | 11-30 | #1541、#1543、#1522 待 CI 和实机复测 |
| Codex | 魔法少女ノ魔女裁判（魔法少女的魔女审判）测试包：钩子连接失败时结束探测、恢复校准操作并记录失败原因 | — | t3/naninovel-calibration-stream | 11-30 | PR #1540，本地回放通过，待 CI 和实机日志 |
| Codex | WHITE ALBUM2（白色相簿2）零延迟翻译自动查找 | — | t3/local-translation-auto-pair | 11-30 | 等 CI（PR #1535） |
| Codex | WHITE ALBUM2（白色相簿2）切回日文版后仍显示汉化版向导 | — | t3/wa2-japanese-detection | 11-30 | 等 CI #1534 |
| Codex | 翻译回包校验、上下文串句和游戏档案译名传递 | — | fix/translation-validate | 11-30 | 已开 PR #1516 |
| Codex | 魔法少女ノ魔女裁判（魔法少女的魔女审判）：Naninovel 被丢弃文本流诊断 | #1495 | diag/naninovel-dropped-streams | 11-30 | 等 CI（PR #1510） |
| 魚魚棟 · Claude | 翻译上下文拉长、每部游戏的「游戏档案」（剧本离线生成，翻译只带相关片段，可选模型补全）、按档案自动写独立提示词（不覆盖手写）、本地模型（推荐、llama-server 窗口、实际窗口、Sakura/GalTransl 官方格式、模型名下拉） | — | feat/hardware-advisor、feat/auto-prompt、feat/local-window、feat/sakura-format、feat/local-model-picker、feat/llama-args、feat/memory-complete | 11-29 | #1455 #1458 #1467 已合并；等 CI：#1469 推荐、#1472 自动提示词、#1474 实际窗口、#1475 Sakura 格式、#1478 模型名、#1479 llama-server 窗口；审查中：档案模型补全 |
| 魚魚棟 · Claude | 剧本行颜色：KiriKiri [font color]、Artemis {"font", color} 整行同色时传到阅读层（游戏没画色时用）；顺带修 tomoyo 改名打断的两个测试 | — | feat/script-line-colors | 11-29 | 等 CI（PR #1488） |
| 魚魚棟 · Claude（服务器/官网/账号/CI） | api.megulit.com 撞 1027（免费 Workers 每天 10 万次用完）：测试不连线上、缩略图走 R2 公共域名 img.megulit.com、The Seed 少重连、额度用完提示「北京时间 8 点恢复」并停止重试 | — | fix/tests-offline、fix/relay-quota、fix/daily-thumbs、fix/seed-live-quiet | 11-29 | #1432 CI 全绿等合并（CI 查出的偷连已修：测试起的服务订阅 The Seed、排行榜、save_game 查 Seed）；#1431、#1433、#1434 等 #1432 合并后重跑；relay 北京时间 8 点后部署（0043、0044 迁移 + #1435，先问总指挥） |
| 魚魚棟 · Claude | 点「原声」不发音：游戏删除或移动后仍标原声、点了读不到也不说原因；改为按能否读到标注，读不到时写明原因并改用合成朗读 | — | fix/game-voice-replay | 11-28 | 在做 |
| 魚魚棟 · Claude | 文库 webnovel 迁到 #1400 的 websites / bilingual 架构，删重复实现（跟进 #1410） | — | （未开） | 11-29 | 暂停：等 #1400 合并 |
| 魚魚棟 · Claude | 语音「已就绪」却读不出声音（1.4.26 群反馈）：引擎启动卡在连 huggingface.co，改离线启动；已就绪按引擎实际响应；读取失败写明原因和下一步 | — | fix/aivis-ready-voices | 11-28 | 在做 |
| 魚魚棟 · Claude | 注音字体默认 Noto Sans JP，随 MeguLit 自带、优先用自带文件；下拉框标「自带」；旧默认 Meiryo 的老用户迁移过去 | — | claude/bundled-noto-ruby | 11-28 | 在做 |
| 魚魚棟 · Claude | 点过按钮后按 Shift 等键冒出黄色焦点框：只在键盘导航时显示，焦点框统一重做 | — | fix/focus-ring | 11-27 | 在做 |
| 魚魚棟 · Claude | 热键全部可自定义：Alt+M / Alt+T / Alt+H / Alt+L 可改组合键，也可绑鼠标侧键或中键加修饰键；冲突提示，Alt+T 菜单和设置里同一个「热键」面板，所有热键提示跟着设置变 | — | feat/custom-hotkeys | 11-27 | 在做 |
| 魚魚棟 · Claude | YU-RIS 引擎层：正文 N 倍逐字重复去重、正文线程选择 | — | engine-yuris | 11-26 | 暂停（已提交） |
| 魚魚棟 · Claude | 模拟器实验：Switch 模拟器（Eden/Ryubing）里读对话文本 + 换成等长空白隐藏原文、选项照常；样本 一部 Switch 乙游 + 海猫 Switch 版（DS 下… | — | exp/emulator-hook | 11-27 | 暂停：磁盘（E 盘剩余空间不足；adapt 下的 swit… |
| 魚魚棟 · Claude | Alt+T 关于：MeguLit 介绍里加 QQ 交流群复制和二维码卡片 | — | feat/altt-qq-group | 11-29 | CI 只剩 main 已有的 kana-yoon-special 失败，等合并（PR #1438） |
| sugar787878 · Codex | 文库下载目录、中文书评、作品资料与阅读器改进 | — | fix/novel-detail-layout | 11-30 | 等 CI（PR #1567） |
| sugar787878 · Codex | 文库 Bangumi 连接与公开书目缓存 | — | fix/novel-bangumi-connectivity | 11-30 | 等 CI |
| sugar787878 · Codex | PDF 漫画点读、四角校订与识别组件下载 | — | feat/novel-comic-reader-pr | 11-30 | 等 CI（PR #1538） |
| Codex | 阅读统计分词测试解除真实时间预算 | — | fix/learning-insights-batch-clock | 12-01 | 等 CI（PR #1597） |
| Codex | 游戏库刷新关闭时等待后台扫描、清理测试目录 | — | fix/library-refresh-shutdown | 12-01 | 等 CI（PR #1609） |
| Codex | 无头 Edge 已退出却报告退出超时 | — | fix/cardinal-observe-process-exit | 12-01 | 等 CI（PR #1621） |
| Codex | 手动入库游戏的引擎、Seed 与详情补全 | — | fix/manual-game-profile-details | 12-01 | 待审核（#1622） |

