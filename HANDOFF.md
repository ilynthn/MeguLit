# HANDOFF：谁等 CI #2037什么
| 魚魚棟 · Claude | 遮盖关着（内嵌）时右键隐藏对话框再恢复，阅读层停在「框隐藏」：场景探针自己藏的框，暂停期间玩家输入后仍取帧看框回来，字一回来就恢复（与 #2590 共存） | — | t3/fix-cover-mode-restore-after-hide | 12-18 | PR #2600 等 CI |
| 魚魚棟 · Claude | 阅读层：文字带里行首是汉字时它的注音被删掉（读音比字宽就越过文字带左沿，同一行别的注音也跟着丢）；内嵌共用路径，遮盖模式 #2545 另修 | — | t3/reader-ruby-clipping | 12-18 | 等 CI #2552 |
| 魚魚棟 · Claude | 库和详情：左栏状态列出没设状态、列表视图合集行写状态、回想/分支图对没有剧情目录的游戏直说不支持（KiriKiri 读不到任何 CG 不再报支持 0 张）、小说家吧站名统一、设置页默认打开第一页 | — | t3/ui-tour-library-detail | 12-18 | 等 CI #2551 |
| 魚魚棟 · Claude | 阅读层打字机：区域确认丢一条后字永久不显示（几何相同不重发、同序号只确认一次、派发失败直接丢） | — | t3/region-confirm-delivery | 12-18 | 在做 |
| 魚魚棟 · Claude | 首页和日报的数据与文字：Bangumi 简介繁转简收到服务端一处、日文简介改用同作中文版本、去掉「文庫未収録」这类尾注；日报新的一天第一次打开不再等中转现抓超时变空；日报分栏多余的红线和金线 | — | t3/ui-tour-data-text | 12-18 | 等 CI #2547 |
| 魚魚棟 · Claude | 钩子中途接上（如魔法少女ノ魔女裁判（魔法少女的魔女审判）安全软件放行后）的那一句：游戏原文还在，阅读层又在原位画一份日文叠在上面 | — | t3/hook-attach-first-line-double | 12-18 | PR #2542 |
| 魚魚棟 · Claude | 首页：主角牌信息栏改成落定后拉开的抽屉；下半部分重做（两列新作与热门、今天的一句、类型大横幅）；去掉板块导航横栏；标题改无衬线 | — | t3/home-lower | 12-17 | 等 CI #2529 |
| 魚魚棟 · Claude | 首页：游戏 / 小说 / 漫画三个分区，每个分区一整套首页（发牌、主角牌和抽屉、新作与热门、按类型浏览），换分区收牌重发、记住分区，搜索范围跟着分区 | — | t3/home-sections | 12-17 | 等 CI #2531（叠在 #2529 上） |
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
| 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女） | v56767 | Switch 日版 本体 1.0.0（01007FF023A0E000）；1.0.1 更新（v65536）按名字查找共用一行，待实测 | yuzu/Eden + Unity 6 IL2CPP（App.TMPRuby.SetTextAndExpandRuby） | 进行中（read＋隐藏原文：隐藏桌面实机通过，原位画面待店主实测；选项未进阅读层，待定方案） | 魚魚棟 · Claude | PR #2533 |

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| 魚魚棟 · Claude | 吉里吉里（KiriKiri）没有种子的游戏按引擎的绘制记录原位显示，识别数据包内嵌在程序里的发行 | — | t3/uncalibrated-inplace（原 t3/krkr-live-1222） | 12-22 | 已合并 #2677；全屏、选项、真实点击、读档、Alt+H 还原待实测 |
| 魚魚棟 · Claude | NScripter 没有种子的游戏默认用引擎自己的读取显示正文和选项（叠在 t3/krkr-live-1222 上） | — | t3/uncalibrated-inplace（原 t3/nscripter-uncalibrated） | 12-22 | 已合并 #2677 |
| 魚魚棟 · Claude | 扫描出的日文游戏按库里显示的转区启动，建议不拦启动 | — | t3/locale-scan-launch | 12-22 | 已合并 #2669 |
| 魚魚棟 · Claude | 网页类引擎（TyranoScript、RPG Maker MV/MZ）没有种子的游戏原位显示 | — | t3/web-engines-uncalibrated | 12-22 | 已合并 #2684；隐藏桌面验收通过（两句之间继续隐藏、Alt+H、最小化、被盖住、解绑）；12-23 可见桌面实测通过（选项点击交给游戏、点词、Alt+H 关开），测出的两个 RPG Maker 选项画面问题并入 #2686 |
| 魚魚棟 · Claude | 官网小问题：语言参数不生效、日文示例卡、更新日志重复句、手机宽度贴边、404 页三语 | — | t3/site-fixes-1222 | 12-22 | 已合并 #2676，官网已部署 |
| 魚魚棟 · Claude | 官网与文档措辞整理（第二轮），自动登记的 issue 标题改用中性分类名 | — | t3/public-wording-2 | 12-22 | 已合并 #2674，官网已部署 |
| 魚魚棟 · Claude | 内置入口只保留正版商店（Steam、DLsite、FANZA GAMES、GOG），入口清单数据由一处读取，支持本机清单文件 | — | t3/source-lists-local-packs | 12-22 | 已合并 #2675 |
| 魚魚棟 · Claude | 按入口写的读取代码移出仓库，改由本机签名组件提供（沿用适配组件的签名校验），叠在 #2675 上 | — | t3/local-signed-readers | 12-22 | 已合并 #2682 |
| 魚魚棟 · Claude | 界面文字和注释统一为管理说法（库、清单、条目、入口），三语一起；本机清单可带自己的显示文字；替换带版权正文的测试夹具 | — | t3/app-wording-neutral | 12-22 | 已合并 #2683 |
| 魚魚棟 · Claude | 两条主界面测试改为等设置真正生效再量（背景细线、标记下划线宽度）；测试用的后台浏览器窗口都放到屏幕外（原 #2680 并入），点读卡测试把窗口位置一起给定 | — | t3/ci-ui-test-waits | 12-22 | 已合并 #2678 |
| 魚魚棟 · Claude | 主界面反馈逐项复测后的修复：五十音小窗口一屏放下、发音切换三语、网文从库返回回到原页；第二批：界面尺寸选项被藏、致谢页英日夹中文、库搜索提示被截、学习目标弹窗、库标题与详情错位 | — | t3/ui-verify-1222 | 12-22 | 已合并 #2679 |
| 魚魚棟 · Claude | 五十音各子页面（课程、五十音图、游戏、结果、记录、汉字）补英日文 | — | t3/kana-pages-i18n | 12-22 | PR #2681 已合并 |
| 魚魚棟 · Claude | 没有种子的游戏通用层：屏幕上游戏没在画的字不显示也不翻译、阅读层不画出游戏窗口、渐变字风格下破折号画成两条、第一句缺失与选错流、TyranoScript 新句闪原文、RPG Maker 关开显示后原文不重新藏、自动校准自己降成读模式 | — | t3/generic-onscreen-rules | 12-23 | 草稿 PR #2686，已改为基于 main；破折号、屏幕上没有的字、不出窗口已做 |
| 魚魚棟 · Claude | 没有种子的 YU-RIS 和 CatSystem2 游戏原位显示：位置取自引擎自己的画字调用和游戏数据里的窗口矩形，不再靠字形打点 | — | t3/uncalibrated-yuris-cs2 | 12-23 | 草稿 PR #2692 |
| 魚魚棟 · Claude | N2System 引擎族原位显示，含竖排：装甲悪鬼村正（装甲恶鬼村正） | — | t3/n2system-vertical-rendering | 12-23 | 草稿 PR #2690 |
| 魚魚棟 · Claude | AliceSoft System4 / System 3.x 引擎族原位显示：ランス全系列（兰斯系列） | — | t3/alicesoft-native-dialogue-rendering | 12-23 | 草稿 PR #2691 |
| 魚魚棟 · Claude | KEMCO 的 Unity 逐字精灵对白原位显示：レイジングループ（人狼村之谜） | — | t3/kemco-unity-sprites | 12-23 | 草稿 PR #2687 |
| 魚魚棟 · Claude | 没有画字观察器的引擎：前一两句原文照常显示并用来校准位置，校准通过后藏原文、原位画字（校准结果只存本机） | — | t3/calibrate-then-hide | 12-23 | 草稿 PR #2689（隐藏检查证据收紧那一组已撤出，另行处理） |
| 魚魚棟 · Claude | 没有种子的 Siglus、BGI、MAGES、Majiro 游戏原位显示：位置取自引擎自己的排版调用；含素晴らしき日々（素晴日）全屏文字页 | — | t3/uncalibrated-layout-hooks | 12-23 | 开工 |
| 魚魚棟 · Claude | 没有种子的 RealLive、Softpal、FVP、AdvHD、CMVS、minori、Musica、BRUNS 和旧 Nitroplus 游戏原位显示：位置取自画字点位 | — | t3/uncalibrated-gdi-sites | 12-23 | 开工 |
| 魚魚棟 · Claude | 没有种子的 Ren'Py、Artemis、RGSS 和通用 Unity 游戏原位显示：位置取自文字对象 | — | t3/uncalibrated-script-runtimes | 12-23 | 开工 |
| 魚魚棟 · Claude | 整页文字的译文摆放：日文留在原位原大小，译文放不下时按自适应开关缩小或原位滚动（#2688 撤出的那一项重做） | — | t3/page-translation-fit | 12-23 | 开工 |
| 魚魚棟 · Claude | 云端 Windows 并行实测：手动触发，一台机器测一部作品，出截图和结论汇总 | — | t3/cloud-windows-matrix | 12-23 | 开工 |
| 魚魚棟 · Claude | 浏览器会话接管文件的完成事件偶发等不到（CI 上 site-browser 用例连续失败），查根因 | — | t3/site-browser-ci-flake | 12-23 | 开工 |
| 魚魚棟 · Claude | README 重做、换成现在的界面图，官网补上空着的配图 | — | t3/readme-site-1223 | 12-23 | 开工 |
| 魚魚棟 · Claude | 仓库根目录整理归类，第一步只动没有在途 PR 碰到的文件，第二步等在途 PR 合完 | — | t3/repo-tidy-1、t3/repo-tidy-2 | 12-23 | 开工 |
| 魚魚棟 · Claude | 12-21 复测时改好但没提交的修复补进 main（接手 t3/desktop-retest-1221 留在本机的改动，逐项对照现在的 main 后移植） | — | t3/retest-1221-salvage | 12-23 | PR #2688：原位换字等待、沙耶の唄（沙耶之歌）半角字和回想页、例句注音长帧、DAI_SYSTEM 识别、YU-RIS / BGI 重复句；分页段落出网格那项评审后撤出，另行重做 |
| 魚魚棟 · Claude | 清单条目的作品页按所在那一栏挑发行（日文原版那一栏不再挑成更大的中文版）；带大写字母的标记词在比较作品名时生效 | — | t3/pick-release-by-column | 12-23 | 已合并 #2685 |
| 魚魚棟 · Claude | 书架「登录或验证」「在浏览器打开」报无法连接：MeguLit 以管理员运行时 Edge 启动即退出；后台会话 UA 与验证窗口不一致；连不上时说明具体原因 | — | t3/website-source-elevated-browser | 12-07 | 等合并 #1959 |
| 魚魚棟 · Codex | 跟进原有实测反馈，处理原位换字等待、隐藏与记录同步、旧版分页和校准、例句注音长帧 | — | t3/desktop-retest-1221 | 12-21 | 实测中，补首次导入的引擎窗口识别与回归测试 |
| 魚魚棟 · Codex | 接手 12-18/19 反馈，修主线选择浮层滚动条回归检查，核对 #2604、#2613、#2614、#2619 与原 #2609，补阅读层胶囊、下划线和背景 | — | t3/selection-scroll-1220、t3/reader-b6-b8、t3/owner-smooth-1220、t3/owner-hud-1220 | 12-20 | #2613、#2614、#2619、#2630–2633 已合，实测跟进 t3/owner-bars-1220（统一滚动条与库左栏）、t3/owner-shots-1220（首页加载与截图语言）、t3/owner-pair-1220（同目录双启动程序切换），#2604 已合。t3/owner-reader-1220 遮盖框手柄与滑动 #2642 已合并、t3/owner-study-1220 学习译文模糊与排版、t3/owner-voice-1220 点读计时和播放、t3/owner-visibility-1220 原位换字与隐藏同步、t3/owner-density-1220 库侧栏密度、t3/owner-shelf-1220 学习书架跳转、t3/owner-kana-1220 五十音主题、t3/owner-log-1220 记录点读窗和胶囊、t3/owner-tone-1220 面板色阶、t3/owner-ruby-1220 单句特殊注音不覆盖已知人名、t3/owner-word-1220 句子词卡送假名、t3/owner-launch-ui-1220 启动方式菜单回归检查、t3/owner-sentence-1220 句子页切句卡顿与注音错层、t3/owner-board-1220 五十音首屏布局、t3/owner-alias-1220 书架数字简称与别名服务限流回退 #2648 已合并、t3/owner-queue-1220 取消任务与双窗口同步 #2649 已合并、t3/owner-cachebook-1220 网文已有译文离线恢复 #2650 已合并、t3/owner-defaults-1220 启动器与阅读器来源配置 #2652 已合并、t3/owner-public-text-1220 启动器与阅读器三语使用说明 #2655 已合并、t3/mirror-cache-consistency 镜像缓存一致性校验 #2662 已合并、t3/site-build-snapshot 官网构建时更新版本清单 #2663 已合并、t3/titlebar-notice-check 顶栏阅读提示位置回归检查 #2664 已合并、t3/owner-saya-1220 v97 旧版校准与画字同步 |
| 魚魚棟 · Claude | 适配组件包第二步：原生组件（剧本读取程序、钩子 DLL、Unity 插件）随签名包下发，验过的字节写到和安装文件同等保护的目录，启动游戏时取包里的版本；旧客户端按能力名整包跳过（#1628 设计的剩余部分） | #1628 | t3/adapt-native-components | 12-18 | PR #2599 待合（含测试组频道，按安全审查改完） |
| 魚魚棟 · Claude | 性能第二轮：The Seed 打包时预建索引，启动只读一个文件（对不上就照旧逐个读）；阅读层窗口改成第一次需要时才建（开机只起窗口桥接，Alt+T、进游戏时再建），按发版基准测冷启动和空闲内存 | #2591 后续 | t3/perf-coldstart-index-lazy-reader | 12-18 | PR #2593 待合 |
| 魚魚棟 · Claude | main 全量 CI 红：库视图切换「慢机器上照样有入场动画」测试偶发失败（#2586 之前就有）：没有 GPU 合成时背景光斑让每帧多花 130-250 ms，切换期间停住光斑 | — | t3/fix-library-switch-motion-ci | 12-18 | 已放弃：#2591 已去根因 |
| 魚魚棟 · Claude | 库：游戏标题每次启动在文件夹名「1」和作品名之间来回跳（扫描把文件夹名当作品名顶掉补资料的名字） | #2610 发现 | t3/game-title-flap | 12-19 | 等 CI #2612 |
| 魚魚棟 · Claude | 后台空转：每次启动白白重补资料两次、扫描每次报新增一部（日文原版导入后同程序两行致扫描判不明；扫描把没变的作品也算已更新；无封面作品绕过缓存） | #2610 后续 | t3/idle-rework-scan | 12-19 | 等 CI #2615 |
| 魚魚棟 · Claude | 性能第三轮：打开 MeguLit 风扇狂转（独立副本分进程测冷启动/首页/库/托盘的 CPU 和 GPU，去掉看不见还在耗资源的东西）；首页时不时无故重载查根因 | #2593 后续 | t3/perf-idle-cpu-home-reload | 12-19 | 等 CI #2610 |
| 魚魚棟 · Claude | 冷启动、空闲内存和空闲 CPU 各减半（对比 main）：进度读取共用一个工作线程，宿主提早启动服务等，按发版基准前后实测；另列可删远程分支清单给店主批 | #2591 | t3/perf-startup-idle-memory-cpu | 12-18 | 待合（冷启动 −31%、空闲 CPU −68~77%，内存未减半，见 PR） |
| 魚魚棟 · Claude | 遮盖模式改行级原位换字：只抹游戏这一句画了字的几行（TextDetect 找行、Telea 快补，GPU 上 AOT 精修，只有 CPU 时半透明框退回模糊），阅读层在原位画；字消失即撤（叠在 #2588 TextPresence 上） | — | t3/cover-inplace-row-replace | 12-18 | 已合并 #2590 |
| 魚魚棟 · Claude | 遮盖模式：游戏对话框不在了（进 CG、右键隐藏）阅读框跟着收起，对话框回来或来新句再出现 | — | t3/cover-mode-dialog-hide | 12-18 | 等 CI #2588 |
| 魚魚棟 · Claude | 库和详情页：库左栏和分支图无极拖宽（共用 pane-resize.js），回想 CG 大小可调，CG 右键制卡（卡片墙制卡流程） | — | t3/library-left-pane-free-resize | 12-18 | PR #2580 等 CI |
| 魚魚棟 · Claude | 教程测试偶发 ENOENT：书架问一次引导后读 tutorial-progress.json 早于服务保存完成，改为等这次保存的服务应答再读 | — | t3/tutorial-progress-write-race | 12-18 | PR 等 CI |
| 魚魚棟 · Claude | 小说阅读器测试：本地书迟到缺译用例在 CI 偶发超过 30 s，文件内用例共用一个 Edge、启动关闭移出用例时限 | — | t3/stabilize-reader-timeout | 12-18 | 在做 |
| Codex | 发版基准、进程与阅读层内存增长和延迟、仓库未使用代码与资源清理及选测核对 | — | t3/performance-memory-repo-tidy | 12-18 | 复测中，基准 #2544 #2557 #2574，阅读层 #2546 #2548 #2550 #2554 #2562 #2570 #2572，页面 #2553 #2563 #2565 #2566 #2567 #2568 #2575 #2576，仓库 #2555 #2556 #2558 #2561 |
| 魚魚棟 · Claude | 遮盖模式：用户在 Alt+T 手动开启，阅读框盖住游戏对话框，框里画现有阅读层；三种框（像游戏原框 / 模糊背景 / 玻璃面板），游戏配置只定默认样式 | #2545 | t3/reader-cover-mode | 12-18 | PR 等 CI，实机待店主测 |
| 魚魚棟 · Claude | 遮盖模式开启且要找框时后台预热文字检测模型（加载、建会话、按游戏画面尺寸跑一次），第一句不再等模型冷启动 | — | t3/prewarm-cover-text-detect-model | 12-18 | PR 等 CI #2579 |
| 魚魚棟 · Claude | 遮盖模式：没适配的游戏用文字检测模型（PP-OCRv4 检测，Windows ML，GPU 优先）找对话框和文字行；模型发版时下载校验进安装包，缺失或失败退回 Windows OCR | — | t3/cover-text-detector | 12-18 | #2573 CI 绿，待审，实机待店主测 |
| 魚魚棟 · Claude | Switch 上不在表里的 Unity 作品不逐部适配也能读：客体扫描和 PC Unity 共用 setter 表、按组件加调用方分流、打字机按调用取整句、CRIWARE 日志流不当台词（source.logStreamLines）、点击补全并回台词流；Switch 层默认开（source.yuzuUnitySetters，GS4 和薄桜鬼異聞关表行实测通过） | — | t3/switch-vn-engine-hooks | 12-19 | #2537 ready，等 CI |
| 魚魚棟 · Claude | CI 偶发：Cardinal 关无头 Edge 后删配置目录 EBUSY（主进程已退、别的 Edge 进程仍占文件），先结束这些进程再删 | — | t3/cardinal-cleanup-process-tree | 12-18 | 等 CI #2535 |
| 魚魚棟 · Claude | 守住根元素 :has() 引起的整页样式重算：守卫测试禁止 :root/html/body 上挂 :has()，卡牌墙插入元素的耗时回归测试（根因已由 #2507 去掉） | — | t3/has-recalc-css | 12-17 | 等 CI #2528 |
| 魚魚棟 · Claude | 库视图切换在慢机器上照样播入场：动画首帧压住、过了切换那帧才开始计时，入场期间卡牌墙不插窗外封面；修 main 偶发的 library-switch-motion 测试 | — | t3/library-motion-slow-cpu-fix | 12-17 | 等 CI #2526 |
| 魚魚棟 · Claude | 库里显示 Steam 成就：详情页「进度」页（任何来源有数据就显示，隐藏项不剧透）、库卡片细进度线；通用进度来源接口（CG、结局、路线按 PR 正文接入） | — | t3/steam-achievement-progress | 12-17 | 等 CI #2516 |
| 魚魚棟 · Claude | 详情页「进度」加 CG 收集和结局进度：按引擎只读系统存档（Siglus、KiriKiri、YU-RIS、HuneX、Ren'Py 等）+ 用剧本结构和已读台词推算，接到 Steam 成就的进度来源接口 | #2519 | t3/cg-ending-progress-data | 12-17 | 待合并 |
| Codex | 学习数据修复：过滤机翻自述，合并同步产生的空写法重复词并保留复习进度 | — | t3/translation-data-cleanup | 12-17 | 等 CI #2510 |
| Codex | 修复 main 全量 CI 的教程定位、库筛选重载、引擎详情和官网手机滚动测试 | — | t3/fix-main-ci-four-failures | 12-17 | 等 CI #2509 |
| 魚魚棟 · Claude | 库 v3：主页 CG 横幅大卡、左栏 v3（类型下拉旁的最近/已安装开关，分组折叠记住）、没设状态放最后、多版本叠卡边、底栏下载进度、搜索页标签与空结果 | #2515 | t3/library-v3 | 12-17 | 在做 |
| 魚魚棟 · Claude | 游戏详情页统一到库 v3 外壳：去模糊大图底、按钮和分段控件同库、数字在上标签在下、去说明小字和字母方块、浅色对比度 | — | t3/library-detail-v3 | 12-17 | 在做 |
| 魚魚棟 · Claude | 官网首屏以下重做：六步故事、三平台下载卡、已适配名单，导航改纯文字（首屏不动） | — | t3/redesign-site-content | 12-17 | 等 CI #2505 |
| Codex | 整理内部命名，保留旧设置与鸣谢 | — | t3/internal-naming | 12-17 | 等 CI #2508 |
| Codex | 作品库合集封面悬停测试等待叠卡过渡结束 | — | t3/collection-cover-transition-test | 12-17 | 等 CI #2506 |
| Codex | 小说阅读器长章翻页、点读与开书性能排查（web/novel-reader.js） | — | t3/novel-reader-performance | 12-17 | 等 CI #2507 |
| 魚魚棟 · Claude | 小说漫画导入先选语言版本，小说可选双语，导入后自动配对对齐；阅读器在任意两种已有语言间切换和换前后；缺的语言就地去找（接 #2412 #2416，并入 #2417 的详情页查找） | — | t3/multilingual-download-pairing | 12-17 | 待合 #2513 |
| 魚魚棟 · Claude | 首页重做（方向 B 编辑推荐）：保留问候、等级和光晕，加搜索（search-all）、The Seed 推荐和按发行版选源下载、因为你在玩、小说/漫画/VNDB 高分、继续入口；去掉小装饰 | — | t3/home-discovery-design | 12-17 | 等 CI #2503 |
| 魚魚棟 · Claude | 库主题系统（学 Playnite）：主题注册表、更多菜单和设置里带缩略预览的主题选择，现有新版/旧版整理成「标准」「原创」两个主题，沿用 megulit-library-edition 并兼容旧值 | — | t3/library-theme-system | 12-17 | 等 CI #2500；第三个主题静态稿在做 |
| 魚魚棟 · Claude | 库里只筛小说/漫画时的视图（小说「翻开的书」、漫画「系列大格」）和小说、漫画详情页头部（清晰封面、章节、页带、这个系列）；读到处摘一段的只读接口；浅色主按钮对比度 | #2511 | t3/novel-manga-library-view | 12-17 | 等 CI |
| Codex | 正式版 macOS 双架构下载镜像同步 404 | — | t3/mirror-macos-release-assets | 12-17 | 等 CI #2497 |
| Codex | 1.4.46 热更新与 macOS 双架构发布 | — | t3/release-1446 | 12-17 | 等 CI #2494 |
| Codex | 教程引导模态框「上一步」点击偶发失败（validation/tutorial-center.test.cjs） | — | t3/tutorial-prev-click-race | 12-17 | 等 CI #2495 |
| Codex | 独立副本测内存和延迟，回收空闲分词进程、限制词典缓存、释放详情封面监听器 | — | t3/measure-and-reduce-performance、t3/dictionary-cache-1217、t3/detail-tilt-release-1217 | 12-17 | 等 CI #2488 #2491 #2492 |
| Codex | 仓库整理，首页与文档导航、嵌套测试发现、工具索引、过期认领归档 | — | t3/repo-docs-and-discovery、t3/repo-nested-tests-1217、t3/repo-tools-1217、t3/repo-sweep-1217 | 12-17 | 等 CI #2484 #2485 #2486 #2487 |
| Codex | 修复 Alt+T 自定义翻译提示词中文输入法组字 | — | t3/fix-chinese-ime-prompt | 12-17 | 等 CI #2482 |
| Codex | 排查并修复 1.4.45 主窗口切页内存增长 | — | t3/webview-memory-leak | 12-17 | 等 CI #2483 |
| Codex | 本地书日中对齐后可选 MiniLM 漏译提示及模型镜像（接 #2416） | — | t3/vecalign-labse-alignment | 12-15 | 等复审 #2424，截图待店主补，不进本次发版 |
| Codex | 书架预置公开小说漫画站、首次免责与导入后中日版本查找（接 #2412） | — | t3/book-comic-source-acquisition | 12-15 | 等 CI #2417 |
| Codex | 全引擎读码与阅读层（点读层、译文层）体检，按类修复，避开姓名、排版、NScripter 切流和多语言专项 | — | t3/engine-reading-layer-audit | 12-15 | 体检已交，修复各自登记，深化待确认 |
| Codex | 全引擎排查说话人读码、游戏名牌隐藏和阅读层重复补画，分离台词与名字 | — | t3/filter-speaker-names | 12-15 | 在做 |
| Codex | 接手新版作品库视觉重做，调整两行顶栏、左栏类型多选和时钟、搜索与筛选布局，保留旧版样式 | — | t3/library-visual-redesign | 12-15 | 在做 |
| 魚魚棟 · Claude | 等级统一为一条成长线：语法页去掉红魔族/魔力/RANK 改用个人主页同一个 Lv 和经验；新经验服务按学习行为加经验（阅读、查词、加词、Anki、五十音、语法等，每日上限防刷），各学习板块、首页、详情页、历史、阅读层升级提示都显示同一等级，新增「成长」页 | — | t3/unify-learning-levels | 12-12 | 在做 |
| 魚魚棟 · Claude | Ren'Py 引擎完美内嵌（6.x / 7.x Python 2 / 8.x）：在 Text 排版入口写回 MeguLit 文字，说话人名字、正文、选项、回想界面都不露原文；按版本细分读码表（docs/engine-renpy-embed.md） | — | t3/renpy-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 设置页按「常规与外观」重排：特效、翻译、辞典、查词、语音、文字与注音、内嵌、沉浸、位置、游戏内面板；个人主页去掉空标题栏；账号区分昵称与登录 ID | — | t3/compact-settings-panels | 12-06 | 在做 |
| 魚魚棟 · Claude | 卡面墙只留挂卡墙：删掉简洁列表和胶囊切换开关，列数和卡套大小随窗口宽度适配 | — | t3/919d66b8 | 12-07 | 在做 |
| Codex | 排查并修复主窗口弹窗关闭按钮焦点环测试偶发失败 | — | t3/focus-ring-flake-fix | 12-06 | 暂停：四倍 CPU 降速仍有截图差异，草稿 #1935 |
| Codex | KAG、Siglus、Ren’Py 逐句窗口及 NScripter 整本语义恢复 | — | t3/kag-line-window、t3/siglus-line-window、t3/renpy-line-window、t3/nscripter-ep1-scenes | 12-06 | #1921、#1925 等合并；#1923 暂停，整本 473/48280，立绘宏仍丢窗口状态；Siglus 暂停，正文换框待验证 |
| 魚魚棟 · Claude | 书架里外观设置不生效（点读框、Alt+T 一直实色）、语音页音量/语速滑条太短 | — | t3/reader-controls-appearance | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架阅读页控件合并：底部胶囊和右下角阅读菜单合成一套 | — | t3/shelf-reader-controls | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架网文阅读页 ✦ 点读与翻译设置做进右侧侧栏二级菜单，不再弹悬浮面板 | — | t3/reader-settings-submenu | 12-06 | 在做 |
| 魚魚棟 · Claude | 「发现」书页导入书架 + 待读书（#1889）；中文版「没读到」修复（#1892）；作品等待页 / 作品页 / 配对卡 / 目录重排（#1900）；验证码后备（#1904） | — | t3/discover-book-import-flow、t3/linovelib-chapter-language、t3/discover-web-redesign、t3/linovelib-captcha | 12-06 | 在做 |
| 魚魚棟 · Claude | 书架统一搜索 + 任务管理：书架搜索框同时搜本地和自建书库，同一作品按版本分组显示；点本地直接读，封面 iOS 式进度环，书架出现占位；工具栏任务管理器（并行、暂停/取消/重试、重启后恢复） | — | t3/unified-book-search（#1905 草稿，叠在 #1895 #1889 上）、t3/unified-book-downloads（#1906 草稿，叠在 #1905 上） | 12-06 | 等依赖合并 |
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
| 魚魚棟 · Claude | 引擎内嵌写空：hide.rawBlank（直接类钩子写空保留控制码）与 hide.glyphFontBlank（缓存字形引擎按对白字号整字号写空），内核默认都关；冷启动驱动隐藏桌面输入、无存档目录副本、竖排误读菜单 | #2425 #2426 | t3/shared-engine-embed-framework、t3/cold-driver-save-ocr | 12-15 | 已变基 ready，等 CI |
| 魚魚棟 · Claude | 组件缺失时「游戏内功能未就绪」横幅太占位置：改成顶栏学习模式开关旁的小状态胶囊，点开毛玻璃浮层里重新连接、复制诊断 | — | t3/reader-notice-status-pill | 12-17 | 等 CI #2525 |
| 魚魚棟 · Claude | 薄桜鬼異聞 ベレジンスキーの魔女（薄樱鬼异闻 贝雷津斯基的魔女）Switch：字典词红字（TMP <color>）带进阅读层颜色，差分开 source.inlineColors，yuzu 流读颜色 | — | t3/hakuouki-switch-colors | 12-18 | 进行中 |
| 魚魚棟 · Claude | 库搜索结果按作品分块：每块四行等高、名字加标签、去外链、网文封面、旧式 rar 分卷装完清理 | — | t3/library-online-search-rework | 12-18 | PR #2586 等 CI |
| 魚魚棟 · Claude | 1.4.47 前清积压草稿：Naninovel 三项并入 #2367、Spike 三项并入 #2365、月姫（月姬）四项并入 #2381、点读按下快照 #2374、本地书漏译提示 #2424（只限日→中），旧 PR 已关 | — | t3/naninovel-debate-reader、t3/spike-runtime-decoding、t3/tsukihime-full-adaptation、t3/click-input-conflict、t3/vecalign-labse-alignment | 12-18 | 已变基 ready，等 CI |
| 魚魚棟 · Claude | 店主 12-19 实测反馈一批：小说卷页透字渐隐/跟手/落页放平，看书中途点进库再返回回到那一页，库里小说章节下拉去掉、全部章节原地展开，翻卡不被裁，详情主按钮放大，游戏启动下拉并进齿轮菜单 | — | t3/reader-ui-feedback-fixes | 12-19 | 等 CI |
| 魚魚棟 · Claude | 店主 12-19：社区「阅读榜」「关注」重做（关注页同好卡片字挤成一列、按钮压字；轻小说 AniList 一直「整理中」） | — | t3/rank-follow-redo | 12-19 | 等店主定方向 |
| 魚魚棟 · Claude | 启动时选显示方式：一部游戏第一次带学习启动时问一次用原文替换还是遮盖框，记到这部作品，详情页「启动选项」可改 | — | t3/launch-display-mode-choice | 12-22 | 已合并 #2670 |
| 魚魚棟 · Claude | 遮盖框改名「悬浮框」（全应用三语）、外观重做（玻璃默认，和纸、夜幕可选主题），加个性化（模糊、圆角、边缘光、恢复默认） | — | t3/floating-frame | 12-22 | 已合并 #2672，修改前后截图待维护者补 |

| 魚魚棟 · Claude | 引擎内嵌：YU-RIS 在 RETURNCODE 指令处读整句、隐藏在画字入口、译文由引擎的 WORD 代码写回，选项读取点（#2027 草稿，等实机截图）；YU-RIS 0.5xx 明文剧本和 YPF 0x1F4（#2063）；BGI 零售版语音例程和读码表（#2049 草稿） | — | t3/yuris-bgi-engine-embed、t3/yuris-text-scenario、t3/bgi-engine-embed | 12-08 | 等 CI #2063；#2027 #2049 在做 |
| 魚魚棟 · Claude | 引擎内嵌：NScripter（原版 nscr.exe 各版本）在解释器把正文行送进文字缓冲、select / csel 选项、lookback 回想的指令处写回 MeguLit 文字（默认不挂，seed 打开）；读码表 docs/engine-nscripter-embed.md；样本 うみねこのなく頃に（海猫鸣泣之时）EP1、ほたるゆき -SnowSky Edition-；只动 NScripter 自己的钩子文件，不碰 #1919 / #1923 的剧本逐句窗口 | — | t3/nscripter-engine-embed | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：新装时文字设置每存一次注音下移 3px、译文间距减 8px（docs/assumptions-audit.md「设置存储与迁移」5） | — | t3/fix-text-preset-spacing-idempotent | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：设置文件带 UTF-8 BOM 时读成空、下一次保存覆盖其余值；解析失败不再用空对象覆盖原文件（「设置存储与迁移」6） | — | t3/fix-settings-bom-keep-file | 12-08 | 在做 |
| 魚魚棟 · Claude | 隐含前提审计反例：同写法不同读音的生词（辛い つらい / からい）下划线颜色按写法+读音确定，不再取决于数据库返回顺序（「单词状态着色」3） | — | t3/fix-word-status-reading | 12-08 | 在做 |
| Codex | 第三轮引擎实机验收、原声与回想修复、scriptReading 实包回放、R4 坐标与 D2/D3 剧本入口 | — | t3/engine-game-validation | 12-13 | 等复审和 CI #2233 #2243 #2249 #2251 #2254 #2256，YU-RIS 离线回放中，实机暂停 |
| 魚魚棟 · Claude | PR 上的 macOS 检查合成一个工作流、一台机器按改动跑需要的项，重推自动取消旧运行；触发路径按测试实际读到的文件收窄（main/发版照常验证） | — | t3/macos-ci-concurrency-paths | 12-15 | 在做 |
| 魚魚棟 · Claude | ダンガンロンパ 希望の学園と絶望の高校生（弹丸论破 希望的学园和绝望的高中生）开了隐藏游戏原文仍显示原文：句子授权不再要求控制器计划不是 read；同一句停留 12 秒不再误判离开对话 | — | t3/danganronpa-hide-original-1 | 12-17 | 等 CI #2532 |
| 魚魚棟 · Claude | 修 #2593 回归：已记住的游戏在 MeguLit 外启动、没按 Alt+T 时不再自动绑定（待机的窗口桥接跳过了自动绑定扫描） | #2593 后续 | t3/fix-standby-autobind-overlay | 12-18 | PR #2595 等 CI |
| 魚魚棟 · Claude | 阅读层实测反馈五项：注音有时整句消失、注音描边加载中淡完成后变重、外观背景图预览过饱和、点读框图标不居中、记录里点选拖选失效且指针落到底下的文字层 | — | t3/reader-cover-feedback-fixes-2 | 12-19 | 在做 |
