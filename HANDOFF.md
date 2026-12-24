# HANDOFF：谁在做什么

多人（RRFZ、魚魚棟的 Claude 会话、其他 agent）同时在修 MeguLit，为了不撞车、不重复修，所有人共用这一份登记表。

## 规矩
1. **开工前先跑查重**：`node tools/claim-check.cjs <关键词> <要改的文件>`。它只列出撞车的行（改同文件的 open PR、进行中、已完成、已合并），不用通读本文件和 docs/HANDOFF-done.md。列出来的事有人在做、状态不是「完成」，就别做，换一条
2. **开工就登记、推分支**：在「进行中」表里加一行，写清谁、做什么、对应 issue、分支；分支当场推上去（或开 draft PR），别人的查重才看得到你改了哪些文件
3. **做完就挪走**：合并（或放弃）的当天，把这一行从「进行中」删掉，在 `docs/HANDOFF-done.md` 最上面加一行：`- 日期 · 谁 · 做什么 · issue · PR`（放弃写「放弃」和原因）。HANDOFF 只留正在做的
4. agent 也照做：每个任务开始前跑 claim-check，开工时自己往里写一行，结束时更新；只改自己那一行，不用通读全文
5. 一条只认领一次；认领超过 3 天没动静的，可以在群里问一声再接手
6. **代码不要直接 push 进 main**（包括 RRFZ、魚魚棟的 Claude 会话、其他 agent）：推自己的分支 → 开 PR → CI 通过、确认没问题 → **squash 合并**
7. **HANDOFF.md 例外，可以直接 push 进 main**：认领、改状态、写「修了啥」都直接改直接推，第一时间让大家看到，不用等 PR。只改这一个文件，别夹带代码
8. **撞车时 RRFZ 优先**：RRFZ 已经在做的，或者他想接手的，直接在那一行把「谁」改成他、状态写一句，Claude 会话看到就停手，不争、不覆盖他的改动
9. **适配好一部游戏就登记**（所有人，包括 RRFZ、魚魚棟的 Claude 会话、其他 agent）：某部游戏的某个发行版本适配好了（验收过，seed 已合并或 PR 已开），马上在下面「已适配的游戏」表里加一行。**用 VNDB 作品号（v 开头）认游戏，用发行版本认版本**（平台 / 版本名，例如 Steam 版、DL 版、DVD 版、HD リマスター、汉化硬盘版；查得到就附 VNDB 发行号 r 开头），不用 exe 哈希去重（打补丁、免 DVD、汉化都会改 exe）。**开始适配前先查这张表**（`node tools/claim-check.cjs v<作品号>` 只列那一行）：同作品同发行版已在表里的不要再做；同作品不同发行版也别从零做，先拿已有的 seed 跑，游戏层一般能直接用，只补版本层
10. **所有游戏适配都走 MeguLit-Adapter**（`node tools/megulit-adapter.cjs <游戏目录>`）：不再写一次性的适配脚本。每适配一部学到的东西（新的引擎特征、隐藏方式、版本指纹、踩的坑）都写回适配器的引擎层或规则表（`tools/megulit-adapter/engines.cjs`、`plan.cjs`、`checkpoints.cjs`，剧本格式写回 `services/original-engines/`），这部游戏自己的设置只进 The Seed
11. **状态栏只写一句话**：在做 / 等 CI / 等合并 / 暂停：原因。过程、根因、实测细节写进 PR 正文（AGENTS.md 本来就要求「问题 / 改动 / 验证」），不写在这里
12. **开工前查重**：claim-check 已经搜 `docs/HANDOFF-done.md` 和已合并的 PR；issue 已关并写了修复 PR 的，不再重做

## 已适配的游戏

按「VNDB 作品号 + 发行版」去重，不按 exe 哈希。状态：verified = 官方验收过；owner-ok = 店主确认能用；read = 能用但只能读模式、待修；进行中 = PR 已开未合并

| 游戏 | VNDB | 发行版 | 引擎 | 状态 | 谁 | PR / seed |
|---|---|---|---|---|---|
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
| 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女） | v56767 | Switch 日版 本体 1.0.0（01007FF023A0E000）；1.0.1 更新（v65536）按名字查找共用一行，待实测 | yuzu/Eden + Unity 6 IL2CPP（App.TMPRuby.SetTextAndExpandRuby） | 进行中（read＋隐藏原文：隐藏桌面实机通过，原位画面待店主实测；选项未进阅读层，待定方案） | 魚魚棟 · Claude | PR #2533 |

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| RRFZ | 注音：「金を払え」读 かね，「側にいて」读 そば | — | rrfz/kane-reading | 12-24 | 在做 |
| RRFZ | 文库：青空文庫的生僻字按 JIS X 0213 编号还原，不再显示〓 · services/novel/parse-aozora.cjs | — | rrfz/aozora-gaiji | 12-24 | 在做 |
| RRFZ | 文库：青空文庫的部名（大見出し）带进章名 · services/novel/parse-aozora.cjs | — | rrfz/aozora-parts | 12-24 | 在做 |
| RRFZ | 文库：青空文庫英文和假名上的注音 · services/novel/parse-aozora.cjs | — | rrfz/aozora-ruby | 12-24 | 在做 |
| RRFZ | 网文：成为小说家目录翻页后，接着的话丢了章名 · services/novel/webnovel/syosetu.cjs | — | rrfz/syosetu-volume | 12-24 | 在做 |
| RRFZ | 注音：一対一、十分前、数十分、三軒目 · core/counter-reading.cjs | — | rrfz/count-readings | 12-24 | 在做 |
| RRFZ | 我的辞典：表格里有单个引号，后面的词条不再丢 | — | rrfz/user-dict-quotes | 12-24 | 在做 |
| 魚魚棟 · Claude | 没有种子的游戏通用层：屏幕上游戏没在画的字不显示也不翻译、阅读层不画出游戏窗口、渐变字风格下破折号画成两条、第一句缺失与选错流、TyranoScript 新句闪原文、RPG Maker 关开显示后原文不重新藏、自动校准自己降成读模式 | — | t3/generic-onscreen-rules | 12-23 | 已合并 PR #2686 |
| 魚魚棟 · Claude | 没有种子的网页类引擎（TyranoScript、RPG Maker MV / MZ）：逐句开头原文闪现、逐字途中隐藏中断、多进程窗口差一个标题栏高、选项文字点不动 | — | t3/web-engines-live、t3/typing-leftover | 12-23 | 已合并 PR #2707；打字途中的剩余问题和 RPG Maker MV 旧运行时的连接并入 #2720，塩味の夢の中、Trace Tag、ふるえ 待实测 |
| 魚魚棟 · Claude | 没有种子的 YU-RIS 和 CatSystem2 游戏原位显示：位置取自引擎自己的画字调用和游戏数据里的窗口矩形，不再靠字形打点 | — | t3/uncalibrated-yuris-cs2 | 12-23 | 草稿 PR #2692 |
| 魚魚棟 · Claude | N2System 引擎族原位显示，含竖排：装甲悪鬼村正（装甲恶鬼村正） | — | t3/n2system-vertical-rendering | 12-23 | 并入 #2720，实测中 |
| 魚魚棟 · Claude | AliceSoft System4 / System 3.x 引擎族原位显示：ランス全系列（兰斯系列） | — | t3/alicesoft-native-dialogue-rendering | 12-23 | 草稿 PR #2691 |
| 魚魚棟 · Claude | KEMCO 的 Unity 逐字精灵对白原位显示：レイジングループ（人狼村之谜） | — | t3/kemco-unity-sprites | 12-23 | 并入 #2720，实测中 |
| 魚魚棟 · Claude | 没有画字观察器的引擎：前一两句原文照常显示并用来校准位置，校准通过后藏原文、原位画字（校准结果只存本机） | — | t3/calibrate-then-hide | 12-23 | 已合并 PR #2689，键默认关；在未校准层打开的 PR 在做（t3/calibrate-on-uncalibrated） |
| 魚魚棟 · Claude | 没有种子的 Siglus、BGI、MAGES、Majiro 游戏原位显示：位置取自引擎自己的排版调用；含素晴らしき日々（素晴日）全屏文字页 | — | t3/uncalibrated-layout-hooks | 12-23 | 草稿 PR #2696，实测中 |
| 魚魚棟 · Claude | 没有种子的 RealLive、Softpal、FVP、AdvHD、CMVS、minori、Musica、BRUNS 和旧 Nitroplus 游戏原位显示：位置取自画字点位 | — | t3/uncalibrated-gdi-sites | 12-23 | 草稿 PR #2695，实测中 |
| 魚魚棟 · Claude | 没有种子的 LiveMaker、Wolf RPG 和直接用 DxLib 画字的游戏原位显示：位置和隐藏取自逐字贴图那一步 | — | t3/uncalibrated-wolf-livemaker | 12-23 | 草稿 PR #2709，原生自测已过，等云端样本 |
| 魚魚棟 · Claude | 没有种子的 Ren'Py、Artemis、RGSS 和通用 Unity 游戏原位显示：位置取自文字对象 | — | t3/uncalibrated-script-runtimes | 12-23 | 草稿 PR #2694，实测中 |
| 魚魚棟 · Claude | 整页文字的译文摆放：日文留在原位原大小，译文放不下时按自适应开关缩小或原位滚动（#2688 撤出的那一项重做） | — | t3/page-translation-fit | 12-23 | 已合并 PR #2701 |
| 魚魚棟 · Claude | 云端 Windows 并行实测：手动触发，一台机器测一部作品，出截图和结论汇总 | — | t3/cloud-windows-matrix | 12-23 | 已合并 PR #2699；一半样本在云端机器上起不来（日文区域、运行库、下载页），另开一个 PR 修 |
| 魚魚棟 · Claude | 浏览器会话接管文件的完成事件偶发等不到（CI 上 site-browser 用例连续失败），查根因 | — | t3/site-browser-ci-flake | 12-23 | 已合并 PR #2697 |
| 魚魚棟 · Claude | CI：草稿 PR 不占 macOS 机器，等合并的 PR 才排得到；三处机器忙时偶发失败的浏览器测试 | — | t3/flaky-tests-1223 | 12-23 | 已合并 PR #2717 |
| 魚魚棟 · Claude | README 重做、换成现在的界面图，官网补上空着的配图 | — | t3/readme-site-1223、t3/ui-fix-1223 | 12-23 | 已合并 PR #2700、#2713，官网已更新 |
| 魚魚棟 · Claude | 仓库根目录整理归类，第一步只动没有在途 PR 碰到的文件，第二步等在途 PR 合完 | — | t3/repo-tidy-1、t3/repo-tidy-2 | 12-23 | 第一步已合并 PR #2693；第二步等在途 PR 合完 |
| 魚魚棟 · Claude | NScripter 2001 到 3.07 以及 2015、2018 官方构建都能认出正文、藏原文、原位画字 | — | t3/nscripter-builds | 12-23 | 草稿 PR #2698，实测中 |
| 魚魚棟 · Claude | 悬浮框（手动开启的兜底显示）：窗口跟随、置顶、不抢焦点、点击不漏给游戏重做一遍，任何游戏都能盖稳 | — | t3/stabilize-overlay-coverage、t3/overlay-live-fixes | 12-23 | 已合并 PR #2702、#2716；Magpie 保持比例模式未测 |
| 魚魚棟 · Claude | 12-21 复测时改好但没提交的修复补进 main（接手 t3/desktop-retest-1221 留在本机的改动，逐项对照现在的 main 后移植） | — | t3/retest-1221-salvage | 12-23 | 已合并 PR #2688；分页段落出网格那项在 PR #2701 重做 |
| 魚魚棟 · Claude | 磁盘忙的时候 MeguLit 停住几秒，随后把正常的 HookBridge 当成没响应结束掉，那一句丢失 | — | t3/host-stall-heartbeat | 12-23 | 已合并 PR #2708 |
| 魚魚棟 · Claude | 修漏句：不相干的两句被当成同一句的汉字版和注音版，后一句被丢掉 | — | t3/line-once-one-reading | 12-23 | 已合并 PR #2711 |
| 魚魚棟 · Claude | 直接启动：引子程序另起的程序也认作这部游戏，不再报游戏已退出 | — | t3/launch-handoff | 12-23 | 已合并 PR #2710 |
| 魚魚棟 · Claude | 没有种子的 Malie、NeXAS 游戏原位显示：藏原文、逐字位置和字号取自引擎自己的画字调用，含 Malie 全屏文字页 | — | t3/uncalibrated-malie-nexas | 12-23 | 草稿 PR #2714，叠在 #2696 上 |
| 魚魚棟 · Claude | 启动：起得慢的游戏窗口已经出来却被判成没有窗口；库里设了日文区域，启动时没有转区 | — | t3/launch-slow-start | 12-23 | 并入 #2720 |
| 魚魚棟 · Claude | 没有种子的吉里吉里游戏：名字行没画、台词低一行、白底上画成白字、设置画面的示例文字被当成台词；各引擎共用：关掉 MeguLit 那一刻当前句立刻还原 | — | t3/kirikiri-uncalibrated-rest | 12-23 | 并入 #2720，实测中 |
| 魚魚棟 · Claude | 没有种子的各引擎合成一个 PR：由引擎自己藏原文、报每个字的位置，认不出的构建先看见再藏（并入 #2687 #2690 #2691 #2692 #2694 #2695 #2696 #2698 #2709 #2712 #2714 #2715 #2718） | — | t3/uncalibrated-engines | 12-23 | 草稿 PR #2720，云端全量实测中，各引擎按结果继续修 |
| 魚魚棟 · Codex | 跟进原有实测反馈，处理原位换字等待、隐藏与记录同步、旧版分页和校准、例句注音长帧 | — | t3/desktop-retest-1221 | 12-21 | 改好的部分已随 PR #2688 并进 main |
| Codex | 全引擎读码与阅读层（点读层、译文层）体检，按类修复，避开姓名、排版、NScripter 切流和多语言专项 | — | t3/engine-reading-layer-audit | 12-15 | 体检已交，修复各自登记，深化待确认 |
| Codex | 接手新版作品库视觉重做，调整两行顶栏、左栏类型多选和时钟、搜索与筛选布局，保留旧版样式 | — | t3/library-visual-redesign | 12-15 | 在做 |
| Codex | KAG、Siglus、Ren’Py 逐句窗口及 NScripter 整本语义恢复 | — | t3/kag-line-window、t3/siglus-line-window、t3/renpy-line-window、t3/nscripter-ep1-scenes | 12-06 | #1921、#1925 等合并；#1923 暂停，整本 473/48280，立绘宏仍丢窗口状态；Siglus 暂停，正文换框待验证 |
| Codex | 排查剧情中按 Alt+T 返回标题、阅读层保留旧句 | — | t3/alt-t-input-isolation | 12-06 | 暂停：隔离桌面无法确认剧情画面，待可验证的现场或日志 |
| Codex | 排查 NeXAS 日文原版目录扫描与恢复提示 | — | t3/nexas-script-detection | 12-05 | 核对实机副本与面板判定 |
| 魚魚棟 · Claude | 文库 webnovel 迁到 #1400 的 websites / bilingual 架构，删重复实现（跟进 #1410） | — | （未开） | 11-29 | 暂停：等 #1400 合并 |
| 魚魚棟 · Claude | YU-RIS 引擎层：正文 N 倍逐字重复去重、正文线程选择 | — | engine-yuris | 11-26 | 暂停（已提交） |
| 魚魚棟 · Claude | 模拟器实验：Switch 模拟器（Eden/Ryubing）里读对话文本 + 换成等长空白隐藏原文、选项照常；样本 一部 Switch 乙游 + 海猫 Switch 版（DS 下… | — | exp/emulator-hook | 11-27 | 暂停：磁盘（E 盘剩余空间不足；adapt 下的 swit… |
