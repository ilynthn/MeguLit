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
| 魚魚棟 · Claude | 影视每集标题：上面原文，下面界面语言的译名，旧作品也补上 | — | #3018 | 01-01 | 草稿，等维护者看图 |
| 魚魚棟 · Claude | 没适配过的游戏第三轮余下：换句时空一下、旧句压在标题上、选项被当成乱字（重装 DLL 后钩子接回 #3027 已合） | — | 待开 | 01-02 | 在做 |
| 魚魚棟 · Claude | 影视单独一个界面：影视首页、详情页重做、每集缩略图、找片 | — | 待开 | 01-01 | 在做 |
| 魚魚棟 · Claude | 软件首页：游戏、影视、漫画、小说混合推荐，语言分区 | — | 待开（feat/home-mixed-recommend） | 01-02 | 在做 |
| 魚魚棟 · Claude | 日报并进社区，顶栏去掉日报；社区界面一起优化 | — | #3024 | 01-01 | 草稿，在改 |
| 魚魚棟 · Claude | 复测没过的显示问题：弹窗开着推进不关、字色、三行句行距和译文位置 | — | 待开 | 01-01 | 在做 |
| 魚魚棟 · Claude | 复测没过的时机问题：重启后第一句、注音和字一起出现、NScripter 和 Ren’Py 两部老游戏；日记页字号和漏注音 | — | #3026 #3032 #3033 | 01-01 | 在做 |
| 魚魚棟 · Claude | 添加资源：各类型共用一个添加窗口和列表，网页默认用系统浏览器打开 | — | #3020 | 01-01 | 草稿，等维护者看图 |
| 魚魚棟 · Claude | 详情页显示日语难度、库里按难度筛；学习页按语言推荐卡组、管理 Anki 账号 | — | #3013 #3015 | 01-01 | 草稿，等维护者看图 |
| 魚魚棟 · Claude | 影视播放页重做：进度条、字幕菜单、字幕列表、学习操作 | — | #3012 | 01-01 | 草稿，等维护者看图 |
| 魚魚棟 · Claude | 没适配过的游戏看一句台词就能定准文字位置，亮底暗字也认 | — | feat/one-line-place PR #2955 | 12-31 | 草稿，在做 |
| 魚魚棟 · Claude | 群反馈：9-nine- 开着隐藏原文只有几帧，銀色、遥か（银色，遥远）和魔法使いの夜（魔法使之夜）复查 | — | （未开） | 12-31 | 掉帧已修（PR #2931）；三部的完整版还没拿到，到了实测 |
| 魚魚棟 · Claude | 群反馈：廃村少女、大穢、アマカノ3（甜蜜女友3）、星屑ヘリオグラフ 的旧句残留、没有译文、闪退 | #2835 | （未开） | 12-31 | 旧句残留、译文不显示已修通用部分（PR #2939 #2932）；大穢、星屑ヘリオグラフ的完整版到了实测 |
| 魚魚棟 · Claude | 仓库根目录整理归类，第一步只动没有在途 PR 碰到的文件，第二步等在途 PR 合完 | — | t3/repo-tidy-1、t3/repo-tidy-2 | 12-23 | 第一步已合并 PR #2693；第二步等在途 PR 合完 |
| Codex | 全引擎读码与阅读层（点读层、译文层）体检，按类修复，避开姓名、排版、NScripter 切流和多语言专项 | — | t3/engine-reading-layer-audit | 12-15 | 体检已交，修复各自登记，深化待确认 |
| Codex | 接手新版作品库视觉重做，调整两行顶栏、左栏类型多选和时钟、搜索与筛选布局，保留旧版样式 | — | t3/library-visual-redesign | 12-15 | 在做 |
| Codex | KAG、Siglus、Ren’Py 逐句窗口及 NScripter 整本语义恢复 | — | t3/kag-line-window、t3/siglus-line-window、t3/renpy-line-window、t3/nscripter-ep1-scenes | 12-06 | #1921、#1925 等合并；#1923 暂停，整本 473/48280，立绘宏仍丢窗口状态；Siglus 暂停，正文换框待验证 |
| Codex | 排查剧情中按 Alt+T 返回标题、阅读层保留旧句 | — | t3/alt-t-input-isolation | 12-06 | 暂停：隔离桌面无法确认剧情画面，待可验证的现场或日志 |
| Codex | 排查 NeXAS 日文原版目录扫描与恢复提示 | — | t3/nexas-script-detection | 12-05 | 核对实机副本与面板判定 |
| 魚魚棟 · Claude | 文库 webnovel 迁到 #1400 的 websites / bilingual 架构，删重复实现（跟进 #1410） | — | （未开） | 11-29 | 暂停：等 #1400 合并 |
| 魚魚棟 · Claude | YU-RIS 引擎层：正文 N 倍逐字重复去重、正文线程选择 | — | engine-yuris | 11-26 | 暂停（已提交） |
| 魚魚棟 · Claude | 模拟器实验：Switch 模拟器（Eden/Ryubing）里读对话文本 + 换成等长空白隐藏原文、选项照常；样本 一部 Switch 乙游 + 海猫 Switch 版（DS 下… | — | exp/emulator-hook | 11-27 | 暂停：磁盘（E 盘剩余空间不足；adapt 下的 swit… |
