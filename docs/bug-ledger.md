# Bug 台账

由 `node tools/bug-ledger.cjs` 从 `origin/main` 的提交历史、源码注释里的 E 号和 HANDOFF-done.md 生成，不要手改；补了属性测试或修了新 bug 后重新生成。

- **怎么算一条 bug**：提交标题里有修复或症状的说法（修复、报错、卡死、错位、不显示、fix、crash、no longer、instead of 等，见脚本里的 `FIX`），去掉 HANDOFF、发版、登记类提交。这是按措辞的启发式：个别功能提交会混进来，标题不写症状的修复会漏掉。
- **编号**：标题里的 E 号；没有就用 PR 号（标题末尾的 `(#1234)`），再没有就用标题里第一个 issue 号，最后用提交哈希。测试可以用标题里出现的任何一个号引用它（E 号、PR 号、issue 号、9 位提交哈希）。E 号是批次号，一个 E 号可能对应多处修复。
- **代码注释里的 E 号**：提交标题里没有、只在源码注释里出现的 E 号（多为 v1.0.0 导入前的修复），日期记为「v1.0.0 前」，现象取注释原文。
- **根因模块**：修复提交改动的源码文件（不含测试和文档），最多列两个，其余写 `+n`。
- **回归测试**：`属性` = 有 `validation/prop-*.test.cjs` 按编号引用它（生成输入上的不变量）；`例子` = 修复提交改了测试文件或有测试按编号引用它（固定输入）；`无` = 都没有。
- 属性测试和隐含前提的对应关系见 [assumptions-audit.md](assumptions-audit.md)。

## 概况

| 项 | 数 |
|---|---|
| main 上的提交（不含合并） | 4225 |
| 台账条目 | 1009 |
| 有属性测试 | 30 |
| 只有例子测试 | 695 |
| 没有回归测试 | 284 |

### 修复最多的模块

| 模块 | 修复数 |
|---|---|
| `services/original-engines` | 116 |
| `core/hook-native` | 69 |
| `web/reader` | 40 |
| `native/HookBridge` | 39 |
| `native/megulithook` | 32 |
| `web/app` | 24 |
| `core/gal-native` | 23 |
| `relay/src` | 23 |
| `services/bridge` | 19 |
| `native/GalWindowBridge` | 15 |
| `site/public` | 14 |
| `web/kana` | 13 |
| `core/hook-control` | 12 |
| `web/grimoire` | 12 |
| `native/MeguLitRenpy` | 11 |
| `core/game-style` | 11 |
| `web/home-tv` | 11 |
| `services/adapter-probe-core` | 11 |
| `native/GameCapture` | 11 |
| `web/grimoire-controls` | 11 |
| `desktop/src` | 9 |
| `services/reader` | 9 |
| `native/GpuHideLayer` | 9 |
| `core/overlay-placement` | 8 |
| `The Seed/kirikiri` | 7 |

## 条目

| 编号 | 日期 | 现象 | 根因模块 | 修复提交 | 回归测试 |
|---|---|---|---|---|---|
| #2037 | 2026-12-08 | 设置：新装时文字设置每存一次注音下移 3px、译文间距减 8px（读预设时带上间距标记） | services/settings | 33465138f | 属性 prop-settings.test.cjs |
| #2034 | 2026-12-08 | 网文中日对照重做：哔哩轻小说页面里藏着的重复段落不再混进汉化，逐句对上，正文里不再有「可能不对应」「原文无对应」 | desktop/src/linovelib_verify, services/novel/webnovel/align +6 | 55c460880 | 例子 novel-align-gold.test.cjs, novel-align.test.cjs 等 6 个 |
| #2005 | 2026-12-08 | 测试：bug 台账、属性测试框架，hook 去重与翻译上下文预算的属性测试 | tools/bug-ledger, tools/drop-tomoyo | 8e04d894e | 例子 bug-ledger.test.cjs, prop-context-budget.test.cjs 等 3 个 |
| #2090 | 2026-12-08 | Ren'Py：注入后存档崩溃（PicklingError）——不再改写 store.menu，包装函数按模块名可 pickle，剧本选项改从选项屏幕识别 | native/MeguLitRenpy, native/renpytext/selftest/host +1 | e0b1ff22a | 例子 renpy-save-pickle.test.cjs |
| #2091 | 2026-12-08 | 设置搜索框测试：聚焦红光按 canvas 读出的颜色判断，CI 上 Edge 输出 oklab() 时不再误判 | — | 1baaf64b1 | 例子 settings-design.test.cjs |
| #2017 | 2026-12-08 | 沙耶の唄（沙耶之歌）移植：script.pak / script.npk 损坏时报 PAK_DATA / NPK_DATA，导入页三语说明，不再显示 zlib、OpenSSL 原文 | core/nitroplus-npk, web/app | 90631d533 | 例子 npk-pak-damaged.test.cjs |
| #2012 | 2026-12-08 | hook 去重：句内三连重复不再被当成整句副本删字，逐字双发按字符（含 BMP 外汉字）去重 | core/repeat-normalizer | 841f2f76b | 例子 repeat-normalizer-evidence.test.cjs |
| #2003 | 2026-12-08 | tools：删掉 17 个早期迁移和一次性补丁脚本（依赖的 migration/ 快照和旧源码树都已不存在，再运行即报错或空转） | tools/apply-e194-fixes, tools/apply-e195 +15 | f8165f133 | 无 |
| #1993 | 2026-12-07 | Fix CatSystem2 probe scene discovery | engine/tests/catsystem2-runtime, services/original-engines/catsystem2 | 904a897f9 | 例子 catsystem2-who.test.cjs |
| #1990 | 2026-12-08 | 标记下划线宽度调到 1 以下时粗细不再和 1 一样 | Build, web/reader/underline-style +2 | 237ab8bde | 属性 prop-ruby-words.test.cjs |
| #1985 | 2026-12-08 | 设置去掉「Hook 模式」下拉，旧存的 read/off 一次性迁移为内嵌 | services/hook-profile-migration, services/settings-schema +3 | e72405155 | 属性 prop-settings.test.cjs |
| #1949 | 2026-12-06 | 修复解压版锁目录后浏览器数据目录对 WebView2 账户不可写 | desktop/Cargo, desktop/src/browser_access +3 | cab22e32a | 例子 elevation.test.cjs, webview-startup-failure.test.cjs |
| #1946 | 2026-12-06 | 修复 WebView2 缓存权限受限时备用目录也打不开首页 | desktop/src/webview_recovery | da1848f46 | 例子 webview-startup-failure.test.cjs |
| #1921 | 2026-12-06 | 修复 NScripter 读取《海猫鸣泣之时》EP1 时整本场景为空 | engine/src/nscripter, engine/tests/nscripter_program | 0b7666805 | 无 |
| #1890 | 2026-12-06 | 修复 WebView2 目录持续占用后首页打不开和托盘激活失效 | desktop/Cargo, desktop/src/main +5 | 5202aab1e | 例子 webview-startup-failure.test.cjs |
| #1909 | 2026-12-06 | 同一本书同一个词的重复查词去重窗口保证满 2 秒，学习统计测试固定时钟 | services/unknown-words | 6e97f69d2 | 例子 novel-learning.test.cjs, lookup-dedupe-clock.test.cjs |
| #1892 | 2026-12-06 | 哔哩轻小说请求不带 zh-CN 的 Accept-Language，修正已配对作品显示「中文版没读到」 | services/novel/webnovel/fetch, services/novel/webnovel/linovelib | 342d2d556 | 例子 novel-web-sources.test.cjs |
| #1902 | 2026-12-06 | 修复 GPU 字框在高 DPI 客户区的显示和点读位置 | core/compositor-host, core/text-paths | 38a2238ed | 例子 gpu-dialogue-dpi.test.cjs |
| #1884 | 2026-12-06 | 修复ライムライト・レモネードジャム（聚光灯下的青柠恋曲）练习室音效吞掉后续台词 | The Seed/kirikiri/limelight-lemonade-jam | 9e46b3b3a | 例子 limelight-inline-commands-replay.test.cjs |
| #1867 | 2026-12-05 | 冷测试：游戏启动时的更新 / 修正补丁提示自动点「否」 | native/ColdDesk, services/cold-input +1 | ae448fcf7 | 例子 cold-update-dialog.test.cjs |
| #1870 | 2026-12-05 | 官网手机端快速滑动不再崩溃，背景假名不放歌也一直漂浮 | site/public/assets/css/site, site/public/assets/js/app +5 | 56891337c | 例子 site-kana.test.cjs, site-mobile-scroll.test.cjs 等 3 个 |
| #1869 | 2026-12-05 | 修复发版上传停滞、草稿残件识别和分片续传 | Release, site/mirror/src/index +8 | 8b9f9d3cb | 例子 release-r2-upload.test.cjs, release-retry-assets.test.cjs 等 3 个 |
| #1866 | 2026-12-05 | 修复多源下载测速缓存跨块时的字节错位 | core/fast-download | 4d38b7246 | 例子 fast-download.test.cjs |
| #1848 | 2026-12-05 | 修复还原日文后零延迟译文丢失和旧移除提示 | services/original-engines/kit, services/original-engines/scenes +3 | a9a8a50d8 | 例子 patch-same-folder.test.cjs, patch-scenes.test.cjs 等 4 个 |
| #1816 | 2026-12-04 | 按两次真实窗口隐藏判定 Anki 冷启动测试并修复超时清理 | — | c4baba77c | 例子 anki-cold-start.test.cjs |
| #1785 | 2026-12-04 | 书架的设置面板第一次打开就有内容，没有改动时不显示「取消修改」 | web/reader/library-bootstrap, web/reader/library-host +3 | ff60c120f | 例子 library-settings-panel.test.cjs |
| #1781 | 2026-12-04 | -TrustMainCi 按 UTF-8 读取 gh 输出，修复 1.4.29 发版时 CI 核对解析失败 | Release | e9c436220 | 例子 release-trust-main-ci.test.cjs |
| #1772 | 2026-12-04 | 修复大游戏库启动扫描期间阅读层与其他服务请求超时 | core/library, services/kirikiri-cold +2 | e178e87c6 | 例子 kirikiri-hx.test.cjs, library-refresh-speed.test.cjs 等 4 个 |
| #1775 | 2026-12-04 | app.js 注释里的「文库」改为 bookshelf，修复 main 上的书架改名检查 | web/app | 9182b8837 | 无 |
| #1771 | 2026-12-04 | 修复 Windows 适配器测试清理临时程序时的 EBUSY | — | 028811332 | 例子 megulit-adapter-auto.test.cjs |
| #1755 | 2026-12-04 | 含中日文的 PowerShell 脚本加 BOM，修复 1.4.27 发布页乱码 | Release, services/cold-input +5 | a9ae7a902 | 例子 ps1-utf8-bom.test.cjs |
| #1726 | 2026-12-03 | 修复制服カノジョ３（制服女友3）标题画面撤流后仍显示数字 | core/hook-native, core/source-gates +1 | 5ede288ce | 例子 seifuku3-late-skip-rule.test.cjs, page-save-keeps-hook-route.test.cjs |
| #1725 | 2026-12-03 | uGUI 隐藏：记录「文字先于流设置、在等流开启」的那一句，补藏没发生时日志能看出卡在哪一步 | native/megulithook/Il2cppUiHide | a4de891b3 | 无 |
| #1690 | 2026-12-03 | 修复 Alt+T 取消校准预览并关闭后误存作品设置 | services/reader, web/reader/modules/gal | acecd096e | 例子 calibration-size-close.test.cjs |
| #1694 | 2026-12-03 | 修复制服カノジョ３（制服女友3）光盘版姓名粘连与注音抢占正文流 | native/megulithook/UnityEngine, services/original-engines/utage-rows +1 | 29a982f30 | 例子 seifuku3-tmp-streams.test.cjs |
| #1691 | 2026-12-03 | 按日文原句修正中文对白两端的直引号 | core/hook-native, core/providers +4 | d27f476de | 例子 steam-vn-krkr-siglus.test.cjs, translation-validation.test.cjs |
| #1693 | 2026-12-03 | 修复魔法少女ノ魔女裁判（魔法少女的魔女审判）切回日文后连续两句露出原文 | The Seed/unity/magical-girl-witch-trials, core/profiles/engines/naninovel +1 | 38fae6aba | 例子 naninovel-locale-redraw.test.cjs |
| #1697 | 2026-12-03 | 给语法例句回归明确的匹配预算 | — | bbaed3f47 | 例子 grammar.test.cjs |
| #1678 | 2026-12-03 | 修正魔法少女ノ魔女裁判（魔法少女的魔女审判）图鉴的标题断行、注音和段距 | The Seed/unity/magical-girl-witch-trials, core/profiles/defaults +10 | c17afc002 | 例子 engine-draw-rpgm.test.cjs, naninovel-catalog-layout.test.cjs 等 4 个 |
| #1682 | 2026-12-03 | 修复文库 PDF 和点读无头测试的偶发超时与翻页取样错误 | — | 7fe845391 | 例子 novel-pdf-cover.test.cjs, novel-reader-interaction.test.cjs |
| #1672 | 2026-12-03 | 阅读层日文默认字体改为自带的 Noto Sans JP，译文默认字体 Noto Sans SC 随包自带 | core/game-style, services/japanese-font-migration +7 | fbaeb943a | 属性 prop-settings.test.cjs |
| #1637 | 2026-12-01 | 测试页面服务器关闭时一并断开浏览器预连接，修复阅读层开场告示测试卡死到超时 | — | d21081d37 | 例子 page-server-close.test.cjs |
| #1636 | 2026-12-01 | 修复魔法少女ノ魔女裁判（魔法少女的魔女审判）启动后无响应 | native/megulithook/NaninovelCatalogGeometry, native/megulithook/NaninovelChoiceGeometry +2 | f6c61ccd6 | 例子 naninovel-il2cpp-attach.test.cjs |
| #1621 | 2026-12-01 | 识别已退出的无头浏览器，避免将延迟通知误报为超时 | services/cardinal/cdp | 1c9c4f993 | 例子 cardinal-cdp.test.cjs |
| #1622 | 2026-12-01 | 修复手动入库游戏的引擎识别和 Seed 资料补全 | services/game-detail, services/game-enrichment +5 | 5c15e883a | 例子 game-enrichment-aliases.test.cjs, manual-game-profile-details.test.cjs |
| #1589 | 2026-12-01 | 修复 GPU 绘制探针读取动态缓冲区导致的游戏卡顿 | core/hook-native, core/profiles/defaults +11 | d95d7f3e0 | 例子 profile-layers.test.cjs, seed-receipt-ui.test.cjs |
| #1609 | 2026-12-01 | 关闭服务时等待游戏库后台刷新结束，修复测试目录清理偶发失败 | core/bangumi, core/library +3 | 81a84dd56 | 例子 game-enrichment-stop.test.cjs, library-refresh-speed.test.cjs 等 4 个 |
| #1571 | 2026-12-01 | 修复 Unity TMP 当前句位置校准并补齐双架构测试运行时 | core/gal-native, core/game-style-sync +9 | fd0d420ba | 例子 calibration-adv-page.test.cjs, colored-current-calibration.test.cjs 等 5 个 |
| #1568 | 2026-12-01 | 修复图鉴和台词隐藏检查在截图取消后停采 | native/Build-GalWindowBridge, native/CaptureSchedule +11 | d48ccb86c | 例子 capture-fallback.test.cjs, ocr-page.test.cjs 等 6 个 |
| #1597 | 2026-12-01 | 修复阅读统计分词测试在慢速 CI 上的偶发失败 | — | 4dcb82771 | 例子 learning-insights.test.cjs |
| #1584 | 2026-12-01 | 停止静止选项组重复请求 OCR 定位 | core/gal-native, core/hook-native +3 | 64a68a241 | 例子 choice-idle.test.cjs, visual-check-budget.test.cjs |
| #1561 | 2026-12-01 | 修复魔法少女ノ魔女裁判（魔法少女的魔女审判）图鉴标题与说明缺少注音和译文 | The Seed/unity/magical-girl-witch-trials, core/gal-native +20 | 4ea58ba72 | 例子 art-text.test.cjs, naninovel-catalog-replay.test.cjs 等 8 个 |
| #1580 | 2026-11-30 | 修复切回无边框全屏游戏后阅读层仍隐藏的问题 | native/GalWindowBridge | ffb8b34d8 | 例子 visual-check-budget.test.cjs |
| #1560 | 2026-11-30 | 阅读层同步 Naninovel 正文的局部字色，修复魔法少女ノ魔女裁判（魔法少女的魔女审判）关键词显示 | core/gal-native, core/game-style-sync +13 | c8bf6b3e0 | 例子 hunex.test.cjs, naninovel-inline-colors.test.cjs 等 3 个 |
| #1559 | 2026-11-30 | 修复 Naninovel 选项按钮缺少注音和译文 | core/hook-native, core/naninovel-ui-source +5 | aabdad828 | 例子 naninovel-choice-replay.test.cjs |
| #1528 | 2026-11-30 | 修复关闭点读覆盖后游戏原文也消失 | core/hook-control, core/hook-native | efcb0c8f2 | 例子 calibration-placement.test.cjs, e415-blur-embed.test.cjs 等 3 个 |
| #1555 | 2026-11-30 | 修复 MeguLit 后台启动的 Anki 出现在任务栏 | core/anki-installer, core/anki-process +4 | d05a66f9a | 例子 anki-cold-start.test.cjs, anki-installer.test.cjs 等 5 个 |
| #1557 | 2026-11-30 | CI：忽略生成的 test-output.txt，修复旧代号检查误报 | — | e134cf1a6 | 例子 drop-tomoyo.test.cjs |
| #1553 | 2026-11-30 | 修复日报图片缓存导致首页重载失败 | web/reader/storage-names | 18b7ccb91 | 例子 home-startup-reload.test.cjs |
| #1554 | 2026-11-30 | 修复文库目录回退测试依赖真实 Bangumi 连接 | — | b14585bb6 | 例子 novel-source-routes.test.cjs |
| #1520 | 2026-11-30 | 修复 WHITE ALBUM2（白色相簿2）推进台词后上一句残留 | The Seed/leaf/white-album-2 | ebd8fbdf2 | 例子 wa2-adv-page.test.cjs, wa2-first-line-hide.test.cjs |
| #1524 | 2026-11-30 | 修复魔法少女ノ魔女裁判（魔法少女的魔女审判）审判与图鉴正文读取 | The Seed/unity/magical-girl-witch-trials, core/gal-native +4 | 591d06e64 | 例子 naninovel-dropped-streams.test.cjs, naninovel-ui-source.test.cjs |
| #1548 | 2026-11-30 | 修复剧本特殊注音覆盖单字读音 | core/game-reading, core/game-ruby +3 | 9e5bc19a1 | 属性 prop-ruby-words.test.cjs |
| #1545 | 2026-11-30 | 修复 Ren’Py 单句对话先显示未展开正文再刷新 | core/hook-native, core/renpy-adv-source | f68e13b56 | 例子 renpy-adv-source.test.cjs |
| #1541 | 2026-11-30 | 修复 Ren’Py 菜单选项缺少译文 | native/MeguLitRenpy, native/renpytext/selftest/control +1 | 64d42ade4 | 例子 renpy-choice-replay.test.cjs |
| #1544 | 2026-11-30 | 修复跟踪正文时手动校准不测量当前句 | core/game-style-sync, core/hook-control +4 | 864bf22d9 | 例子 anchor-chain.test.cjs, anchor-offset-slider.test.cjs 等 4 个 |
| #1540 | 2026-11-30 | 修复钩子连接失败后校准和保存一直等待 | core/hook-native, services/reader +3 | f6cc55d62 | 例子 calibration-save-response.test.cjs, clannad-reader-rebind.test.cjs 等 7 个 |
| #1534 | 2026-11-30 | 修复 WHITE ALBUM2（白色相簿2）切回日文后仍提示汉化版 | services/cn-version-guide, services/game-language | 39c2c10f9 | 例子 cn-guide-restore.test.cjs |
| #1535 | 2026-11-30 | 修复零延迟翻译未自动查找本地配对 | services/bridge, services/original-text +4 | 51ddfaec7 | 例子 original-text.test.cjs, zero-latency-auto-pair.test.cjs |
| #1521 | 2026-11-30 | 首页：封面顶部光效高度变成 0 看不见（改用专属高度变量） | web/grimoire | 218bad3c1 | 例子 home-glow-height.test.cjs |
| #1513 | 2026-11-30 | 修复集成测试版构建和启动失败提示 | tools/megulit-adapter/auto, tools/megulit-adapter/test-build-all +1 | 037c50d94 | 例子 megulit-adapter-auto.test.cjs |
| #1516 | 2026-11-30 | 修复机翻回显日文、台词串句和角色译名遗漏 | core/engines, core/game-memory +4 | cf6f39a26 | 例子 reader-cache-target.test.cjs, selection-translation.test.cjs 等 4 个 |
| #1515 | 2026-11-30 | 修复传火碑贴图加载并移除简化名单 | web/assets/torch/manifest, web/torch-bake +1 | e3e43c3d5 | 例子 torch-leave-loading.test.cjs, torch-startup.test.cjs |
| #1508 | 2026-11-30 | 修复日志定位提示并停止反馈后的自动适配检查 | core/explorer, services/bridge +1 | bfa8a1b42 | 例子 feedback-reveal-probe.test.cjs |
| #1507 | 2026-11-30 | 修复日报文章标题无法点读查词 | services/daily, web/daily-view | c2a09bb57 | 例子 daily-title-lookup.test.cjs, daily.test.cjs |
| #1505 | 2026-11-30 | 文库：书封切分、中日版本识别与阅读器交互（接手 #1492，补分卷配对、跨段译文、EPUB 注音和横版封面） | services/novel/annotate, services/novel/bilingual +10 | 9c9366d1d | 属性 prop-ruby-words.test.cjs |
| #1488 | 2026-11-29 | 剧本行颜色：KiriKiri [font color] 和 Artemis {"font", color} 整行同色时传到阅读层（游戏没画色时用），顺带修 tomoyo 改名打断的两个测试 | core/hook-native, services/original-engines/scenes +2 | 79c2170ff | 例子 cs2-position-canvas.test.cjs, page-text-declared.test.cjs 等 3 个 |
| #1468 | 2026-11-29 | 修 main：e700-fpd 测试按 #1466 的新约定检查 who（【士郎】不再是一行，是后面那句台词的说话人） | — | 18d16b85d | 例子 e700-fpd.test.cjs |
| #1460 | 2026-11-29 | UI 测试先热身服务再开页面（修 热键、我的主页 chip 偶发失败） | — | 09a5ceffc | 例子 mychip-layout.test.cjs, reader-notice-layout.test.cjs |
| #1455 | 2026-11-29 | 翻译上下文拉长：按 token 预算带最多 80 句前文（默认 40），前缀缓存可命中，设置页显示估算花费 | core/context-budget, core/preferences +12 | 82945fd8a | 属性 prop-context-budget.test.cjs |
| #1449 | 2026-11-29 | 修两条偶发测试：阅读器提示布局（服务冷启动）、后台预算 worker（3 s 太紧） | — | dcb4d82b2 | 例子 cpu-background-budget.test.cjs, reader-notice-layout.test.cjs |
| #1446 | 2026-11-29 | 修六条偶发失败的测试（SoftPal、YU-RIS、五十音、首页换卡、learning、传火碑） | — | a3fc20f82 | 例子 home-card-motion.test.cjs, learning-responsive.test.cjs 等 5 个 |
| #1409 | 2026-11-29 | 语法动手玩「哪一句是日本人会说的」：干扰项只用形近的日文活用替换，中文释义不再拼进句子，出不了像样的干扰项就跳过 | web/grammar | a6d907a48 | 例子 grammar-judge-distractors.test.cjs |
| #1401 | 2026-11-29 | 语音：「已就绪」却读不出声音——引擎离线启动，失败时写明原因 | core/services, services/bridge +6 | 041659926 | 例子 aivis-start-reasons.test.cjs, speech-first-run.test.cjs |
| 9cbb22d61 | 2026-11-28 | 修正列表中合集封面与文字的间距 | web/novel | 9cbb22d61 | 例子 novel-reader-interaction.test.cjs |
| #1408 | 2026-11-28 | 广场：三个作品榜、按游戏排名卡片、切换不再撞限流、交流「适配请求」、关于页统计修正 | relay/src/charts, relay/src/worker +13 | 2f4d1b5bd | 例子 about-stats.test.cjs, charts.test.cjs 等 6 个 |
| #1396 | 2026-11-28 | 运行时转储：修复游戏启动偶发卡死，运行时包升到 v1.0.2 | native/HookBridge, native/runtimedump/RuntimeDump +5 | d58a3b682 | 例子 runtime-dump-pack-manifest.test.cjs, runtime-dump-stale-pack.test.cjs 等 3 个 |
| #1393 | 2026-11-28 | アオイトリ（青鸟）：修复中央气泡和底框的字幕摆位 | core/hook-native, core/profiles/defaults +12 | f37e52830 | 例子 cmvs-gpu-body-recheck.test.cjs |
| #1395 | 2026-11-28 | 修复阅读器底框长句越出左框 | web/reader/modules/text-place | 797f72748 | 例子 text-place-long-bottom-row.test.cjs |
| #1382 | 2026-11-28 | 测试：DDLC Plus 真实游戏测试也按「装着」判断，卸载后的空目录跳过（#1381 漏掉的一处） | — | 0befa2060 | 例子 vgprompter.test.cjs |
| #1381 | 2026-11-28 | 修 main：真实游戏测试按「装着」判断，卸载后留下的空目录跳过；适配器流水线测试不读本机卡片目录 | — | a7ae17312 | 例子 artemis-multilang.test.cjs, drm-wrap.test.cjs 等 7 个 |
| #1379 | 2026-11-28 | 修 main：停浏览器测试——启动器已退出时仍等 Edge 写出调试端口 3 秒（#1364 误判为 EDGE_NO_PORT） | — | 86bc1ecc1 | 无 |
| #1377 | 2026-11-27 | 补齐 GPU 隐藏层的邻近名牌回归测试 | native/gpuhide/selftest/scope | e93c03e1f | 无 |
| #1373 | 2026-11-28 | 补齐 GPU 隐藏层的邻近名牌回归测试 | native/gpuhide/selftest/scope | 9a00ea883 | 无 |
| #1353 | 2026-11-28 | 注音字体默认 Noto Sans JP，优先用 MeguLit 自带的字体文件 | core/game-style, services/font-follow-migration +8 | ca722d06d | 属性 prop-settings.test.cjs |
| #1370 | 2026-11-28 | 修 main：适配器目录只放代码、致谢名单补 Craft Anything、QQ 群卡片字体栈 | tools/megulit-adapter-notes/nexas, web/credits +1 | 7fddff88c | 无 |
| #1358 | 2026-11-28 | 零延迟：汉化包识别通用修复（游戏目录里的汉化、汉化启动程序、借码位的外挂汉化） | services/align-sample, services/original-engines/yuris +5 | 700cc014e | 例子 patch-same-folder.test.cjs |
| #1355 | 2026-11-28 | 合并测试版本地编译：外壳和 C++ 部件用本机 cargo / MSVC 从集成树编，编不出来才用 PR 自己的 CI 产物 | tools/megulit-adapter/test-build-all, tools/megulit-adapter/test-build-local | fb04db2a5 | 例子 megulit-adapter-auto.test.cjs |
| #1349 | 2026-11-28 | 修 main：首页卡牌减少动效测试在慢 CI 上不稳 | — | 513bc06fa | 例子 home-card-motion.test.cjs |
| #1350 | 2026-11-28 | 修 main：统一提示接管 title 后，元素的 title 属性仍能读写提示文字（校准「回到游戏原字位置」的禁用原因） | web/reader/modules/tip | 7735a67bd | 例子 reader-tip.test.cjs |
| #1340 | 2026-11-28 | 致谢名单补上 PDF.js（#1325 带进来的依赖），修 main 上 credits-roll 测试 | web/credits | bbf4d01cb | 无 |
| #1323 | 2026-11-28 | fix(seed): 已种下的游戏按游戏社折叠，只展开第一个，显示细滚动条 | web/scrollbar, web/seed-catalog | abef2bf85 | 例子 seed-catalog-dialog.test.cjs |
| #1322 | 2026-11-28 | fix(about): 链接行悬停时星芒对准文字中线，右侧值不再位移 | web/about | a4480404e | 例子 about-link-hover-align.test.cjs |
| #1309 | 2026-11-28 | 制服カノジョ3（制服女友3）：TMP 富文本标签不再漏进原文和翻译，同句前半截不再重复 | core/hook-native, core/providers +5 | b13438774 | 例子 megulit-adapter-cold.test.cjs, megulit-adapter-disc.test.cjs 等 3 个 |
| #1306 | 2026-11-27 | 一句只出一份译文：当前句不进自己的翻译前文，快进时成对重画的句子只留一份（#1128） | core/double-line, core/hook-native +3 | 42d221f5e | 属性 prop-context-budget.test.cjs, prop-line-once.test.cjs |
| #1295 | 2026-11-27 | fix: euphoria HDリマスター（乐园 高清版）开头选项没有翻译，附带标题菜单和快进整段（#1143） | The Seed/yuris/euphoria, core/choice-capture +6 | 47a1d8867 | 例子 yuris-euphoria-hd-choice.test.cjs |
| #1268 | 2026-11-27 | 中文紧随日文保留日文换行（#1104）、Alt+H 再开当前句立刻回来（#1132）、写回译文按句判断（#1128） | core/hook-native, web/reader/modules/gal +1 | ec6a104fc | 属性 prop-context-budget.test.cjs, prop-line-once.test.cjs |
| #1298 | 2026-11-27 | 更新：启动更新程序慢时不再误报 UPDATE_LAUNCH_FAILED | services/update | c648cb6fc | 例子 update-launch.test.cjs, update.test.cjs |
| #1289 | 2026-11-27 | 按 RRFZ 的评审修 #1175 #1177 #1176 #1192 #1198 遗留问题（17 条） | core/choice-capture, core/compositor-host +11 | eb6402d23 | 属性 prop-ruby-words.test.cjs |
| #1290 | 2026-11-27 | 读音：词典驱动的通用短语读音 + JMdict 升级（何時の間にか 等） | core/context-reading, core/definitions +5 | f9145cfc9 | 属性 prop-ruby-words.test.cjs |
| #1284 | 2026-11-27 | 译文混进韩文的兜底（#1116）、魔法使之夜日文不显示（#1141） | core/hook-native, core/providers +2 | 3945c12ae | 例子 e415-blur-embed.test.cjs, translation-foreign-script.test.cjs 等 3 个 |
| #1287 | 2026-11-26 | fix(reading): fix month-count 1日 reading and longest-first gameTokens matching (#1192) | core/counter-reading, core/game-reading | a73d0a92c | 属性 prop-ruby-words.test.cjs |
| #1283 | 2026-11-26 | fix(daily): strip <rt> and <rp> ruby readings during news article extraction | services/news-article | e4363a6fd | 例子 news-article-strip-ruby.test.cjs |
| #1281 | 2026-11-26 | fix(kana): honor intro script selection and lock seq input during slot transition | web/kana/views/play | 61f5f8bfd | 例子 kana-play-intro-script-and-seq-lock.test.cjs |
| #1276 | 2026-11-26 | fix(speech): clear cached speakers when engine reports no installed voices | core/services | 31e5c0224 | 例子 speakers-cache-clear.test.cjs |
| #1278 | 2026-11-26 | fix(speech): stop MOJi audio on search clear, submit, and leaving dictionary page | web/app | dc4bbad62 | 例子 learn-pages.test.cjs, moji-audio-leave-stop.test.cjs |
| #1277 | 2026-11-26 | fix(speech): settle game-voice scan queue on worker exit and clear refreshing set | services/game-voice | 879f5a884 | 例子 game-voice-worker-exit.test.cjs |
| #1273 | 2026-11-26 | fix(furigana): strip all engine ruby markup and metadata in learning insights plainLine | services/learning-insights | 762b925fd | 例子 learning-insights-plain-ruby.test.cjs |
| #1272 | 2026-11-26 | fix(furigana): preserve ruby on marked grammar judge options and merged bluebook examples | web/grammar | 02c77226c | 例子 grammar-lesson-exr.test.cjs |
| #1271 | 2026-11-26 | fix(kana): exclude ん from pos intro fallback, record effective onlyPool, and run leaveHandlers on tab cleanup | web/kana/kana, web/kana/views/play | c10fbe355 | 例子 kana-pool-leave-fixes.test.cjs |
| #1265 | 2026-11-26 | test(library-only): release owned helper child with a deterministic gate instead of timer races | — | b990968f4 | 例子 library-only.test.cjs |
| #1261 | 2026-11-26 | fix(kana): link wrong kana in results to gojuon chart and support yoon jump | web/kana/views/gojuon, web/kana/views/results | 9ff54353c | 例子 kana-results-gojuon-jump.test.cjs |
| #1260 | 2026-11-26 | fix(furigana): preserve candidate game ruby in grammar scenes and bluebook examples | services/bluebook, services/grammar | 1f59eaec3 | 例子 grammar-scenes-bluebook-ruby.test.cjs |
| #1259 | 2026-11-26 | fix(kana): include completed lessons in records view study streak | web/kana/views/records | 77b5faead | 例子 kana-records-streak.test.cjs |
| #1255 | 2026-11-26 | fix(kana): cancel stale speech prefetch on view switch and new list | web/kana/kana | 4670df9db | 例子 kana-prefetch-cancel.test.cjs |
| #1254 | 2026-11-26 | fix(speech): stop sentence playback on leave and ignore detached play requests | web/sentence-voice, web/sentences-page | dd11d6d2d | 例子 sentence-leave-stop-voice.test.cjs |
| #1257 | 2026-11-26 | fix(insights): localize expand and collapse list buttons | web/reading-insights | 3c72da8f8 | 例子 reading-insights-expand-i18n.test.cjs |
| #1252 | 2026-11-26 | fix(anki): render and detect opus, webm, flac, and aac audio clips in review | core/anki-media-cache, services/anki-review | a07a58232 | 例子 anki-modern-audio.test.cjs |
| #1253 | 2026-11-26 | fix(words): update often-looked-up count and render empty state after deleting last word | web/detail-collect | d3c9f42ef | 例子 words-delete-empty-state.test.cjs |
| #1245 | 2026-11-26 | fix(speech): update preview volume live and ignore stale failures after leave | web/speech-settings | 98d65fce9 | 例子 speech-settings-preview-volume.test.cjs |
| #1247 | 2026-11-26 | fix(kana): wire speak-after-answer and weak-only options in games and play views | web/kana/views/games, web/kana/views/play | 4ae00122a | 例子 kana-games-options.test.cjs |
| #1246 | 2026-11-26 | fix(kana): strip engine ruby markup before matching game word examples | services/kana | f45a4c097 | 例子 kana-game-words-ruby.test.cjs |
| #1244 | 2026-11-26 | fix(furigana): strip katakana affixes from mixed katakana-kanji example ruby spans | core/example-ruby | 2213cf42e | 例子 example-ruby-katakana-core.test.cjs |
| #1241 | 2026-11-26 | fix(dict): use English JMdict entries for local lookups in English UI | services/bridge, web/app +1 | c70ff6e83 | 例子 dict-local-english-locale.test.cjs |
| #1243 | 2026-11-26 | fix(ui): stop speech preview and settings polling when leaving Settings | web/app, web/settings | 99a5dd516 | 例子 settings-leave-stop-speech.test.cjs |
| #1232 | 2026-11-26 | fix(anki): allow inline audio resolution alongside non-audio metadata blocks and filters | services/anki-media | a12930b5d | 例子 anki-media.test.cjs |
| #1231 | 2026-11-26 | fix(anki): persist practice progress after card load and skip deleted cards | services/anki-review | cae35e322 | 例子 anki-practice-resilience.test.cjs |
| #1215 | 2026-11-26 | fix(runtime): extract Reader.sendDialogConfig and sync dialogConfig after settings save | services/reader, services/runtime | 50beacfb0 | 例子 v4-settings-live-sync.test.cjs |
| #1214 | 2026-11-26 | fix(insights): ignore stale game filter responses and clear typing timer on unmount | web/reading-insights | 5fa48438f | 例子 reading-insights-race.test.cjs |
| #1234 | 2026-11-26 | fix(anki): keep one-click install view after reconnect reports missing Anki | web/anki-review | 591be2bf7 | 例子 anki-reconnect-install.test.cjs |
| #1237 | 2026-11-26 | fix(sentences): clear search query on focusSentence and cancel debounce on unmount | web/sentences-page | 64cc0bd53 | 例子 sentences-focus-reset-query.test.cjs |
| #1235 | 2026-11-26 | fix(kana): show counterpart script and sync stage progress in index card | web/kana/views/index | 5c02e0b5c | 例子 kana-index-card.test.cjs |
| #1224 | 2026-11-26 | fix(kana): cancel lesson speech and quiz timers on view leave | web/kana/views/lesson | a2224478a | 例子 kana-lesson-leave.test.cjs |
| #1219 | 2026-11-26 | fix(speech): resolve default speaker 0 and ignore null pick in kana_speak | services/runtime | d23c3482a | 例子 kana-speak-speaker.test.cjs |
| #1217 | 2026-11-26 | fix(dict): avoid caching failed MOJi details and allow retrying notes pagination | web/detail-collect | cfb574df8 | 例子 moji-detail-retry.test.cjs |
| #1216 | 2026-11-26 | fix(furigana): skip grammar map piece numbers and role labels during ruby hydration | web/grammar | 1d95a8ebe | 例子 grammar-map-ruby.test.cjs, learning-level.test.cjs |
| #1202 | 2026-11-26 | fix(ui): stop previous MOJi dictionary audio on replay or new search | web/app | 6a2595792 | 例子 moji-audio-playback.test.cjs |
| #1198 | 2026-11-26 | 绘制判定：旁路同句不再误判成选项、KiriKiri 让位后重新隐藏、译文末字不单独换行、未读破折号颜色 | core/choice-capture | b698bf52f | 例子 e980-dialogue-hide-scope.test.cjs, krkr-double-draw.test.cjs 等 3 个 |
| #1192 | 2026-11-26 | 读音注音：多音字语境消歧、人名读音优先级、三处读音统一、音调切换、异表记下拉 | core/compositor-host, core/context-reading +12 | f4276f94d | 属性 prop-ruby-words.test.cjs |
| #1233 | 2026-11-26 | Fix startup race in dict-saved-homophone-match test | — | 612333b2b | 例子 dict-saved-homophone-match.test.cjs |
| #1212 | 2026-11-26 | fix(anki): allow review autoplay on non-MeguLit cards without channel tags | web/anki-card | df59cf92f | 例子 anki-review-autoplay.test.cjs |
| #1223 | 2026-11-26 | fix(kana): filter kana drill only= pools per mode with safe fallback | web/kana/views/play | 7b024d3c1 | 例子 kana-play-only-pool.test.cjs |
| #1213 | 2026-11-26 | fix(anki): match kana-only Anki notes with blank WordReading against local vocabulary | services/anki-sync | 9189080b5 | 例子 anki-sync.test.cjs |
| #1211 | 2026-11-26 | fix(anki): replay visible-side card audio instead of answer-only clips | services/anki-review, web/anki-review | 8e2f45c31 | 例子 anki-card.test.cjs |
| #1207 | 2026-11-26 | fix(kana): cancel play countdown and pending timers on view leave | web/kana/views/play | 79f8917b7 | 例子 kana-play-leave.test.cjs |
| #1206 | 2026-11-26 | fix(kana): display personal best score and accuracy without undefined | web/kana/views/games, web/kana/views/records | 47b481389 | 例子 kana-best-score.test.cjs |
| #1210 | 2026-11-26 | fix(vocab): fall back to readings[0] when saving kana-only JMdict entries | services/learning-insights, services/reader +1 | f9d6a7ed8 | 例子 kana-word-spelling-fallback.test.cjs |
| #1208 | 2026-11-26 | fix(ui): clear stale CV? badge on relabel and drop out-of-order labelVoices responses | web/sentence-voice | 1f75f5135 | 例子 sentence-voice-label.test.cjs |
| #1205 | 2026-11-26 | fix(reader): live-sync v4 speech, Anki, and immersion settings to active reader | services/runtime, web/reader/modules/v4 | d3623f57f | 例子 v4-settings-live-sync.test.cjs |
| #1197 | 2026-11-26 | fix(anki): include deck summary stats when grading finishes a deck | services/anki-review | 35944ada5 | 例子 anki-review.test.cjs |
| #1196 | 2026-11-26 | fix(anki): support audio replay and prevent double-advance in practice mode | web/anki-review | 43e22bacb | 例子 anki-study-tools.test.cjs |
| #1195 | 2026-11-26 | fix(kana): cancel in-flight speech on stop and clean up when leaving kana tab | web/app, web/kana/kana | bf6feb9ae | 例子 kana-stop-on-leave.test.cjs |
| #1194 | 2026-11-26 | fix(speech): apply configured aivisVolume to synthesized sentence playback | services/runtime, web/sentence-voice | ea912a55b | 例子 sentence-playback.test.cjs |
| #1180 | 2026-11-26 | fix(anki): harden AnkiProcess lifecycle ownership, watcher cleanup, and safe repair | core/anki-process, web/anki-review | 8dd02bf32 | 例子 anki-process.test.cjs, anki-repair.test.cjs |
| #1183 | 2026-11-26 | fix(speech): allow selecting voice styles when aivisSpeaker is default 0 or unknown | web/speech-settings | e847574d9 | 例子 speech-settings-style.test.cjs |
| #1188 | 2026-11-26 | fix(jlpt): mark words asked only when jlpt_describe fires and retry on failure | web/jlpt-words | 40b352c50 | 例子 learning-insights.test.cjs |
| #1187 | 2026-11-26 | fix(furigana): chunk example_ruby requests past 120 items and hydrate mid-flight duplicates | web/example-ruby | 876548c93 | 例子 example-furigana.test.cjs |
| #1186 | 2026-11-26 | fix(furigana): keep okurigana outside daily ruby and exclude <rt> from phrase selection | web/daily-view, web/daily +1 | af48f191b | 例子 daily-reader-retry.test.cjs, daily.test.cjs |
| #1185 | 2026-11-26 | fix(kana): skip AivisSpeech warmup in recorded-voice modes and after unmount | web/kana/kana | cfd7bfc77 | 例子 kana-speech-warmup.test.cjs |
| #1184 | 2026-11-26 | fix(speech): unify default speaker 0 resolution between synthesize and cachedClip | core/speech, services/runtime | 4622b262c | 例子 learn-pages.test.cjs |
| #1182 | 2026-11-26 | fix(anki): label grammar Anki cards with their actual JLPT/N0 level | services/bridge, services/grammar +1 | 1856aae09 | 例子 grammar.test.cjs |
| #1181 | 2026-11-26 | fix(anki): render and cache non-wav game audio clips in review cards | core/anki-media-cache, services/anki-review | 9f2016880 | 例子 anki-cv-play.test.cjs |
| #1169 | 2026-11-26 | fix(ui): let game-voice sentence list buttons expand cleanly on one line | web/sentences-page | c9ae2f804 | 例子 sentence-list-voice-button.test.cjs |
| #1155 | 2026-11-26 | fix(anki): fall back to Reading in statsBatch when WordReading is empty | core/anki | b6fbbe720 | 例子 anki-sync.test.cjs |
| #1153 | 2026-11-26 | fix(anki): allow distinct cardKey and homograph notes sharing Word field | core/anki | 4ec9ffce6 | 例子 anki-resave-sentence.test.cjs |
| #1150 | 2026-11-26 | fix(anki): stage AnkiConnect install atomically and surface add-on errors | core/anki-installer, core/anki-process +1 | b89959ce2 | 例子 anki-installer.test.cjs, support-fixes.test.cjs |
| #1152 | 2026-11-26 | fix(anki): match homographs by reading during Anki sync resolution | services/anki-sync, services/bridge +1 | e1d9e781f | 例子 anki-sync.test.cjs |
| #1151 | 2026-11-26 | fix(anki): migrate legacy Reading values to WordReading before field removal | core/anki, services/anki-model | 658b061fa | 例子 anki-model.test.cjs |
| #1079 | 2026-11-25 | 修复 Steam 简中版 CLANNAD 日文还原不全和还原后无法启动 | core/japanese-restore, core/siglus-dbs-name-repair +2 | 4a326b129 | 例子 siglus-dbs-name-repair.test.cjs, siglus-restore-protection.test.cjs |
| #1069 | 2026-11-25 | 修复逐字出字游戏的整句聚合和字幕摆位 | core/overlay-placement, core/text-paths +8 | 15391c661 | 例子 glyph-locate.test.cjs, hide-gpu.test.cjs 等 4 个 |
| #1068 | 2026-11-25 | 修复图形层误认工具栏后对白原文透出 | native/gpuhide/GlyphQuads, native/gpuhide/GlyphTrace +2 | 49a5b4859 | 无 |
| #1056 | 2026-11-25 | 修复首页卡牌倾斜跳变并加入边缘感应缓动 | web/home-tv | 844ed3fff | 无 |
| #1064 | 2026-11-25 | 修复面板与封面悬停光效的淡入淡出 | web/home-tv | a93034ba8 | 例子 home-light-fade.test.cjs |
| #1063 | 2026-11-25 | 修复学习导航栏两侧遮挡背景的纯色色条 | web/grimoire | c0d08e762 | 例子 learning-theme-layout.test.cjs |
| #1051 | 2026-11-24 | 修复 QLIE 压缩包内密钥读取 | services/original-engines/qlie | 5cb303e5e | 例子 e581-engine-readers-c.test.cjs |
| #1009 | 2026-11-24 | 修复语法练习、启动公告和游戏详情的主题配色 | web/game-dialog, web/grammar-focus +3 | 40af38e2c | 例子 detail-hero-layout.test.cjs, grammar-notice-theme.test.cjs |
| #992 | 2026-11-24 | 修复学习页主题对比度与滚动布局 | web/grammar, web/grimoire +4 | dab6bcd42 | 例子 learning-theme-layout.test.cjs |
| #1000 | 2026-11-24 | fix(mages): identify non-Japanese script packs | services/adapter-probe-core, services/original-engines/mages | 55199051a | 例子 mages-charsets.test.cjs |
| #1010 | 2026-11-24 | fix(kit): skip false ZIP end records in comments | services/original-engines/kit | 2e4072d11 | 例子 e573-engine-kit.test.cjs |
| #1008 | 2026-11-24 | fix(readers): invalidate caches when companion files change | services/original-engines/hunex, services/original-engines/rugp +1 | cef040639 | 例子 hunex.test.cjs, rugp.test.cjs 等 3 个 |
| #988 | 2026-11-24 | 修复账号同步队列中的小数时间戳 | services/account | 9b9e71d58 | 例子 accounts.test.cjs |
| #1004 | 2026-11-24 | fix(kit): resolve PE resource directory and payload RVAs | services/original-engines/kit | 1917a850a | 例子 e581-engine-readers-c.test.cjs |
| #1005 | 2026-11-24 | 修复 Artemis 底层日文提取与来源指纹漏掉 .asb 和 scenario/*.txt | services/original-engines/scenes | 42553f5e9 | 例子 artemis-txt-asb.test.cjs |
| #1002 | 2026-11-24 | fix(yuris): decode Amano scripts separately from rioLoader | services/original-engines/yuris | 184cefbdb | 例子 yuris-amano.test.cjs, cold-update-dialog.test.cjs |
| #1001 | 2026-11-24 | fix(rugp): keep choice translations within their own record | services/original-engines/rugp | 97e2be9ab | 例子 rugp.test.cjs, cold-update-dialog.test.cjs |
| #999 | 2026-11-24 | 修复大索引 ASAR 的 TyranoScript 游戏被认成 HTML5、原文混入中文副本 | services/original-engines/registry, services/original-engines/tyrano | 6e8f602d9 | 例子 e565-engine-readers.test.cjs |
| #996 | 2026-11-24 | 修复 QLIE 汉化覆盖包压住日文原版时读不到底层日文 | services/original-engines/qlie | b9e452104 | 例子 chinese-build-underlay.test.cjs |
| #995 | 2026-11-24 | 修复 NPK2 未知密钥偶尔报成索引错误 | core/nitroplus-npk | 52b87e7a7 | 属性 prop-pack-readers.test.cjs |
| #993 | 2026-11-24 | 修复 KiriKiri 加密剧本的 PSB 头认不出、整款读出 0 行 | services/original-engines/cx-filter, services/original-engines/cx-worker +2 | e83a1480e | 例子 kirikiri-cx.test.cjs |
| #986 | 2026-11-24 | fix(naninovel): fall back per block to Chinese source in classic documents | services/original-engines/naninovel | efa73f9fc | 例子 naninovel.test.cjs |
| #989 | 2026-11-24 | fix(readers): keep readable entries when index counts overrun | services/original-engines/drv3, services/original-engines/evb +1 | 43c9907a1 | 例子 e630-engine-makers.test.cjs, patch-auto.test.cjs 等 3 个 |
| #984 | 2026-11-24 | fix(engines): guard truncated archive index reads in aoi, archive-scan and kogado | services/original-engines/aoi, services/original-engines/archive-scan +1 | eca27482c | 例子 e640-engines-f4a.test.cjs, e660-f4b-engines.test.cjs 等 3 个 |
| #987 | 2026-11-24 | fix(fsb5): preserve unterminated sample names | services/original-engines/fsb5 | daea7f97f | 例子 game-voice.test.cjs |
| #985 | 2026-11-24 | fix(webbundle): skip regex literals in jsStrings without breaking division | services/original-engines/webbundle | d54e38929 | 例子 e610-bundled-assets.test.cjs |
| #983 | 2026-11-24 | 修复 Malie、PAZ 装上适配包后仍用旧缓存 | services/original-engines/malie, services/original-engines/paz | 28e4106cf | 例子 e577-engine-readers-g2.test.cjs, steam-unity-paz.test.cjs |
| #982 | 2026-11-24 | 修复提到文件名的台词被当成资源、查不到补译 | services/original-engines/fill | 94500471a | 例子 fill.test.cjs |
| #981 | 2026-11-24 | 修复 CMVS 提到文件名的日文台词被当成资源丢掉 | services/original-engines/cmvs | 8539d79ab | 例子 cmvs-cpz6.test.cjs |
| #980 | 2026-11-24 | 修复 CatSystem2 汉化版未翻译句子显示成乱码 | services/original-engines/catsystem2 | 12db9bd72 | 例子 catsystem2.test.cjs |
| #978 | 2026-11-24 | 修复 WOLF GBK 汉化补丁被误认成 UTF-8 读出乱码 | services/original-engines/wolf | f463c7dcd | 例子 rpg-engines.test.cjs |
| #977 | 2026-11-24 | 修复 Unity 多语言文本把英文列当成中文译文 | services/original-engines/unity-text | 8c6366483 | 例子 steam-engines.test.cjs |
| #976 | 2026-11-24 | fix(webgal): split speakers only on unescaped ASCII colon | services/original-engines/webbundle | ef0f59332 | 例子 e610-bundled-assets.test.cjs |
| #975 | 2026-11-24 | fix(tyrano): handle [[ escapes, quoted tag brackets and inline iscript/html blocks | services/original-engines/tyrano | a0055bb74 | 例子 e565-engine-readers.test.cjs |
| #974 | 2026-11-24 | 修复共用读取函数遇到损坏文件时崩溃或读出半截数据 | services/original-engines/kit | b3f08fd1d | 例子 e573-engine-kit.test.cjs |
| #973 | 2026-11-24 | 修复 QLIE 3.0 换适配包或 key.fkey 后仍用旧密钥 | services/original-engines/qlie | 9f029130f | 例子 e581-engine-readers-c.test.cjs |
| #947 | 2026-11-24 | 修复 Naninovel 日文源解析剧本读不出台词、日文本地化包被滤掉 | services/original-engines/naninovel-voice, services/original-engines/naninovel | 9772ac05c | 例子 naninovel.test.cjs |
| #972 | 2026-11-24 | fix(nscripter): read ONScripter backtick text lines and case-insensitive/indented *define/*start | services/original-engines/nscripter | aa5310908 | 例子 nscripter-utf-ons2.test.cjs |
| #959 | 2026-11-24 | 修复《海市蜃楼之馆》旧句回放和正文过滤 | The Seed/kirikiri/fata-morgana, core/hook-native +4 | 33261d519 | 例子 fata-aux-routing.test.cjs |
| #961 | 2026-11-24 | 修复字幕框校准拖动与虚线框显示 | The Seed/kirikiri/fata-morgana, core/profiles/defaults +6 | e87c4e5d8 | 例子 altt-drag-glass.test.cjs |
| #971 | 2026-11-24 | fix(aokana): only strip leading 【...】 brackets in splitSlot and parseSelectSlot | services/original-engines/aokana | 1f3b696a0 | 例子 aokana.test.cjs |
| #969 | 2026-11-24 | 修复 CMVS 越界读文件名和超长无结尾文本 | services/original-engines/cmvs | fff64cd3c | 例子 cmvs-cpz6.test.cjs |
| #970 | 2026-11-24 | fix(malie): validate full index and header lengths before decoding LIB/LIBU/LIBP | services/original-engines/malie | a8879f1c0 | 例子 e577-engine-readers-g2.test.cjs |
| #968 | 2026-11-24 | fix(fvp): keep non-kana Japanese lines sent to the main text call | services/original-engines/fvp | 1bbf1d16f | 例子 gal-engines.test.cjs |
| #967 | 2026-11-24 | 修复 YU-RIS 更新包清空的场景仍显示旧台词 | services/original-engines/yuris | 4bd8b0155 | 例子 yuris-scenes.test.cjs |
| #965 | 2026-11-24 | 修复 AQUAPLUS 把日文资源文件名当成正文台词 | services/original-engines/aquaplus | eae75bae4 | 例子 scene-engines-more.test.cjs, voice-alignment.test.cjs |
| #966 | 2026-11-24 | 修复 FVP 丢一个字的台词和汉化孪生脚本未译串乱码 | services/original-engines/fvp | e49004df5 | 例子 gal-engines.test.cjs |
| #963 | 2026-11-24 | 修复 Circus 截断脚本末句少字、残缺指令被解析 | services/original-engines/circus | 9d61c2a79 | 例子 e660-f4b-engines.test.cjs |
| #953 | 2026-11-24 | 修复 Escude 半角浊音、半浊音没有合成为平假名 | services/original-engines/escude | 3bdc3a545 | 例子 e640-engines-f4a.test.cjs |
| #946 | 2026-11-24 | 修复 RealLive 引号台词里的半角字符和单字台词被丢 | services/original-engines/reallive | 4ccd0ab7c | 例子 reallive.test.cjs |
| #957 | 2026-11-23 | fix(nexas): include the 4-byte count field in codes() bounds check | services/original-engines/nexas | 314af7aca | 例子 e577-engine-readers-g2.test.cjs |
| #956 | 2026-11-23 | fix(catsystem2): guard peResource against empty or malformed executables | services/original-engines/catsystem2 | ebad17d35 | 例子 catsystem2.test.cjs |
| #955 | 2026-11-23 | fix(advhd): allow up to 255 extension records during legacy Will ARC discovery | services/original-engines/advhd | 75b9274eb | 例子 e640-engines-f4a.test.cjs |
| #951 | 2026-11-23 | fix(cx-filter): key forArchive() cache by adapter-pack scheme fingerprint | services/original-engines/cx-filter | 269600df5 | 例子 kirikiri-hash-xor.test.cjs |
| #950 | 2026-11-23 | 修复 Siglus 源码语音配错句和台词被逗号、注释截断 | services/original-engines/siglus-pck, services/original-engines/siglus-source | f4cb9729f | 例子 game-voice.test.cjs, siglus-pck.test.cjs |
| #949 | 2026-11-23 | fix(rgss): infer CommonEvents and Troops shapes in bare Marshal parse() | services/original-engines/rgss | 273bc73a3 | 例子 e574-rgss.test.cjs |
| #948 | 2026-11-23 | 修复 Marble 和 Entis 换适配器包密钥后仍用旧的封包缓存 | services/original-engines/entis, services/original-engines/marble | f00d85663 | 例子 e581-engine-readers-c.test.cjs |
| #939 | 2026-11-23 | 修复 KiriKiri 解析 KAG 转义左括号和 `@cm`/`[cm]` 清屏分页 | services/original-engines/krkr-lang, services/original-engines/scenes | 9438357ee | 例子 patch-scenes.test.cjs, woh-embed.test.cjs |
| #944 | 2026-11-23 | fix(qlie): check UTF-16LE BOM before NUL heuristic when decoding scripts | services/original-engines/qlie | 7572b338c | 例子 e581-engine-readers-c.test.cjs |
| #945 | 2026-11-23 | fix(malie): use arithmetic alignment in readDec for offsets past 2 GiB | services/original-engines/malie | 48527343a | 例子 e577-engine-readers-g2.test.cjs |
| #937 | 2026-11-23 | 修复 NeXAS PAC 把 type 3/6 等长压缩条目误当未压缩跳过 | services/original-engines/nexas | ddc61445c | 例子 e577-engine-readers-g2.test.cjs |
| #943 | 2026-11-23 | 修复排行榜上传失败导致的联网异常 | relay/src/community, services/leaderboard +1 | 2bbd8bd86 | 例子 community.test.cjs, relay-rate.test.cjs |
| #940 | 2026-11-23 | 修复 ShiinaRio 多个 WARC 封包中同名脚本文档互相覆盖 | services/original-engines/shiinario | 5c70f5609 | 例子 e577-engine-readers-g2.test.cjs |
| #938 | 2026-11-23 | 修复 Cyberworks 旧布局 Arc05.dat 被 Arc02.dat 遮住读不出脚本 | services/original-engines/archive-scan | 64d58e0b8 | 例子 e640-engines-f4a.test.cjs |
| #942 | 2026-11-23 | 修复 CMVS 和 Lucifen 封包缓存不认 start.ps3 和自定义参数 | services/original-engines/cmvs, services/original-engines/lucifen | 89f44db5a | 例子 e576-engine-readers-d.test.cjs |
| #941 | 2026-11-23 | 修复 Entis NOA 密码探测用首个加密二进制条目误拒正确密钥或选中错误密钥 | services/original-engines/entis | cc8ac6661 | 例子 e581-engine-readers-c.test.cjs |
| #936 | 2026-11-23 | 修复 Escude ESCR1_00 纯感叹号/问号台词被误判为锚点丢弃 | services/original-engines/escude | 62a4ad4d7 | 例子 e640-engines-f4a.test.cjs |
| #933 | 2026-11-23 | 修复 Siglus 源码解析中 `【说话人】` 后带空格或前缀时丢失说话人 | services/original-engines/siglus-pck | 69fd22c0f | 例子 siglus-pck.test.cjs |
| #935 | 2026-11-23 | 修复 Will ARC 目录解析在短名下把 13 字节名布局误判为 9 字节布局 | services/original-engines/advhd | bbd99c7e6 | 例子 e640-engines-f4a.test.cjs |
| #932 | 2026-11-23 | 修复 Eushully 字符串扫描把半角片假名误当双字节首字节 | services/original-engines/eushully | 8d7796f55 | 例子 eushully-age.test.cjs |
| #931 | 2026-11-23 | 修复 AliceSoft UTF-8 SCO 的普通台词和行内选项被按 Shift-JIS 解码 | services/original-engines/alicesoft | a45419f72 | 例子 e581-engine-readers-c.test.cjs |
| #930 | 2026-11-23 | 修复 Malie EXEC 头部遍历丢掉长度字段偏移 | services/original-engines/malie | ed1dd4420 | 例子 e577-engine-readers-g2.test.cjs |
| #929 | 2026-11-23 | 修复 Escude ESCR1_00 半角假名映射表错位 | services/original-engines/escude | d7053b752 | 例子 e640-engines-f4a.test.cjs |
| #916 | 2026-11-23 | 修复 CI 上两个因超时偶发失败的测试 | — | 37201c0bf | 例子 altt-drag-glass.test.cjs, cold-launch-audio.test.cjs |
| #917 | 2026-11-23 | 修复注音和喇叭读音不一致，以及数字、人名和分词读错 | core/counter-reading, core/example-ruby +9 | bc7b06cf0 | 属性 prop-ruby-words.test.cjs |
| #915 | 2026-11-23 | fix(renpy): fall back to Japanese tl layer when base scripts have no kana | services/adapter-probe-core, services/original-engines/scenes | f1c6d6707 | 例子 renpy-tl-japanese.test.cjs |
| #913 | 2026-11-23 | fix(probe): count Cyrillic and Hangul multi-word lines as dialogue prose | services/adapter-probe-core | 50ca0cdd6 | 例子 adapter-probe-language.test.cjs |
| #912 | 2026-11-23 | 修复两个会挂死或偶发失败的测试 | — | 2fae03fa1 | 例子 altt-drag-glass.test.cjs, story-analysis.test.cjs |
| #910 | 2026-11-23 | Report missing Ikura script keys as decryption failures | services/adapter-probe-core, services/adapter-sample | a003e418f | 例子 e585-engine-readers-e.test.cjs |
| #870 | 2026-11-23 | Fix Fata Morgana language launcher handoff | core/locale-emulator, services/bridge +3 | 775a8d1f7 | 例子 drm-wrap.test.cjs, engine-draw-rgss.test.cjs 等 8 个 |
| d7bd41f12 | 2026-11-23 | 修复切换焦点和拖动主界面时的字幕覆盖层级 | native/GalWindowBridge, native/ReaderLayerPolicy +1 | d7bd41f12 | 例子 altt-invariant.test.cjs, garbage-translation.test.cjs 等 3 个 |
| b63edac9e | 2026-11-23 | 修复学习面板拖动和滚轮交互 | core/glyph-dots, core/locale-emulator +8 | b63edac9e | 例子 altt-drag-glass.test.cjs, glyph-dots-launch.test.cjs 等 4 个 |
| 43ada0ad4 | 2026-11-23 | Fix local translations for Fata Morgana prologue captions | services/original-engines/krkr-lang, services/original-engines/scenes | 43ada0ad4 | 例子 woh-embed.test.cjs |
| 15b1c26ea | 2026-11-23 | Respect fixed Reader containing blocks when checking glyph visibility | web/reader/modules/cardinal-pair | 15b1c26ea | 例子 cardinal-display-dom.test.cjs |
| 637a9c7ca | 2026-11-22 | fix(text): let old saves of the global size follow Settings | core/game-profile, core/game-style-sync +2 | 637a9c7ca | 属性 prop-settings.test.cjs |
| 8047d3293 | 2026-11-22 | fix(settings): show a work's page sizes from the launch base | services/settings | 8047d3293 | 例子 issue-800-size.test.cjs |
| 2788d0ada | 2026-11-22 | fix(text): keep sizes an old release saved by hand | core/game-profile, web/reader/modules/game-profile | 2788d0ada | 例子 issue-800-size.test.cjs |
| 6bfbc674b | 2026-11-22 | fix(settings): read an old entry as one before releasing a running size | services/settings | 6bfbc674b | 例子 issue-800-size.test.cjs |
| ecad5ac67 | 2026-11-22 | fix(settings): keep a text size changed in Settings when the game starts | core/game-profile, core/game-style-sync +6 | ecad5ac67 | 例子 issue-119.test.cjs, issue-800-size.test.cjs |
| f0d9224a4 | 2026-11-22 | Fix avatar cropping from the profile panel | web/avatar-crop, web/leaderboard +2 | f0d9224a4 | 例子 leaderboard.test.cjs, profile-avatar-dialog.test.cjs |
| cda6b7092 | 2026-11-23 | Fix isolated process detection and replay native CG captures at recording time | native/GameProcess, services/game-process | cda6b7092 | 例子 runtime-cg.test.cjs |
| 5eb33ce0f | 2026-11-23 | fix(artemis): withdraw owned Reader text when input permission ends | core/text-paths-launch | 5eb33ce0f | 例子 artemis-reader-withdraw.test.cjs, artemis-session.test.cjs |
| 494355056 | 2026-11-23 | fix(calibration): ignore unmeasured local hide records | core/auto-profile, services/self-check-live | 494355056 | 例子 auto-profile-observations.test.cjs, auto-profile-relay.test.cjs 等 4 个 |
| 6a8572949 | 2026-11-23 | fix(calibration): require observations before selecting hide | core/auto-profile | 6a8572949 | 例子 auto-profile-observations.test.cjs, self-check-gate.test.cjs |
| 6aa15ef26 | 2026-11-22 | Fix overlay sinking and menu row translation, refresh release checks | native/GalWindowBridge, services/reader | 6aa15ef26 | 例子 altt-invariant.test.cjs, capture-compositor.test.cjs 等 9 个 |
| d95c281fc | 2026-11-22 | Isolate startup services in Cardinal server error regression | — | d95c281fc | 例子 cardinal-background.test.cjs |
| 51d1d00b6 | 2026-11-22 | fix(scene): count the pictures since a pause when giving up | native/GameSceneProbe | 51d1d00b6 | 无 |
| 2c5cc40fc | 2026-11-22 | fix(hook): a memo answer makes its line the shown line again | native/HookBridge | 2c5cc40fc | 例子 woh-embed.test.cjs |
| afd34aa7c | 2026-11-22 | fix(scene): ignore a print the probe missed while it was paused | native/GameCapture, native/GameSceneProbe | afd34aa7c | 例子 scene-hide.test.cjs |
| 2ac411cd2 | 2026-11-22 | fix(hook): drop the per-answer TTL from the shared answer buffer | native/HookBridge, native/megulithook/MeguLitEmbedWait +2 | 2ac411cd2 | 例子 embed-wait.test.cjs, woh-embed.test.cjs |
| c38ac53bf | 2026-11-22 | fix(capture): print a frozen window when its BitBlt fails or comes back blank | native/GameCapture | c38ac53bf | 例子 scene-hide.test.cjs |
| df4ee898a | 2026-11-22 | fix(capture): let readers of the same picture deliver in parallel | native/GameCapture | df4ee898a | 例子 scene-hide.test.cjs |
| 61fe4a74e | 2026-11-22 | fix(hook): keep a reselected stream's pending embedded translation | native/HookBridge | 61fe4a74e | 例子 unity-dialogue-rival.test.cjs, woh-embed.test.cjs |
| a5714d77f | 2026-11-22 | fix(capture): deliver window pictures in the order they were read | native/GameCapture | a5714d77f | 例子 scene-hide.test.cjs |
| 1e869bda9 | 2026-11-22 | fix(hook): answer an embedded translation only for the selection that asked | native/HookBridge, native/megulithook/MeguLitEmbedWait | 1e869bda9 | 无 |
| aee162f72 | 2026-11-22 | fix(hook): reconcile native UseEmbed calls through an ordered serial worker | native/HookBridge | aee162f72 | 例子 bgi-label-embed.test.cjs, e560-unity-replay.test.cjs 等 5 个 |
| 73e65a42a | 2026-11-22 | fix(capture): guard FreezeVote screen baseline and state updates by round and vote id | native/GameCapture | 73e65a42a | 例子 scene-hide.test.cjs |
| 24a413b66 | 2026-11-22 | fix(capture): skip stale BitBlt and partial reads when round or freeze state changes | native/GameCapture | 24a413b66 | 例子 scene-hide.test.cjs |
| e369e06bd | 2026-11-22 | fix(hook): track selection generation for queued unsafe and pending embed work | native/HookBridge | e369e06bd | 例子 unity-dialogue-rival.test.cjs |
| 266a96cb6 | 2026-11-22 | fix(hook): bind queued MarkUnsafe work to the triggering selection | native/HookBridge | 266a96cb6 | 例子 unity-dialogue-rival.test.cjs |
| d9d46e32e | 2026-11-22 | fix(capture): skip delivering stale frozen PrintWindow frames to callers | native/GameCapture | d9d46e32e | 例子 scene-hide.test.cjs |
| 1a63824ac | 2026-11-22 | Fix SADISTIC BLOOD trial NVL redraws and glyph placement | core/gal-native, core/hook-control +6 | 1a63824ac | 例子 sadistic-blood.test.cjs |
| 7b1edd325 | 2026-11-22 | fix(scene): evaluate frame change before timing out slow-frame scene probe | native/GameSceneProbe | 7b1edd325 | 无 |
| 573a42236 | 2026-11-22 | fix(hook): expire timed twin hide answers in the embed cache | native/HookBridge, native/megulithook/MeguLitEmbedWait +2 | 573a42236 | 例子 embed-wait.test.cjs |
| 15723f510 | 2026-11-22 | fix(capture): drop late PrintWindow prints from an earlier round when caching | native/GameCapture | 15723f510 | 例子 scene-hide.test.cjs |
| 3a23e72d6 | 2026-11-22 | Persist readable Markdown for direct uploads missing probe identity | relay/src/probe-issues, relay/src/probe-seed | 3a23e72d6 | 例子 adapter-pipeline.test.cjs, game-request-resolution.test.cjs |
| 6f6d98fcd | 2026-11-22 | fix(voice): distinguish AivisHub rate limits from GPU startup failures | core/services | 6f6d98fcd | 例子 aivis-startup.test.cjs |
| ee63dc3c6 | 2026-11-22 | fix(launch): keep TOTONO updater out of DRM launch selection | core/drm-wrap, services/bridge | ee63dc3c6 | 例子 drm-wrap.test.cjs |
| 1dc047860 | 2026-11-22 | Integrate saved calibration and Senren reader rendering fixes | core/gal-native, core/hook-control +6 | 1dc047860 | 例子 calibration-adv-page.test.cjs, e520-first-line-embed.test.cjs 等 7 个 |
| f793f0aa7 | 2026-11-22 | fix(hook): count a fourth twin, honour the hidden text window, forget the old line on reselect | native/HookBridge | f793f0aa7 | 例子 unity-dialogue-rival.test.cjs |
| fb805872b | 2026-11-22 | fix(hook): leave Japanese twins alone unless the selected line was written back | native/HookBridge, native/megulithook/MeguLitEmbedWait +1 | fb805872b | 例子 unity-dialogue-rival.test.cjs |
| 88b3d8e41 | 2026-11-22 | fix(capture): keep frozen windows unproven and give saved pictures the last print | native/GameCapture, native/GameSceneProbe | 88b3d8e41 | 例子 scene-hide.test.cjs, shot-own-overlay.test.cjs |
| 908832ed6 | 2026-11-22 | fix(hook): cache write-back answers per stream so every twin asks the bridge | native/HookBridge, native/megulithook/MeguLitEmbedWait +2 | 908832ed6 | 例子 embed-wait.test.cjs |
| 838e324e0 | 2026-11-22 | fix(capture): build GameCapture alone and drop freeze votes from an earlier round | native/GalWindowBridge, native/GameCapture | 838e324e0 | 例子 scene-hide.test.cjs |
| bf1f310a7 | 2026-11-22 | Fix isolated installer relaunch and show live setup status | setup/setup-runtime, setup/setup-test-scope +6 | bf1f310a7 | 无 |
| 3fead0e3a | 2026-11-22 | Fix RPG Maker glyph hiding and current page restoration | core/text-paths-rpgm, core/text-paths-web | 3fead0e3a | 例子 rpgm-hide-proof.test.cjs |
| 34c45a667 | 2026-11-22 | Fix overlapping sentence evidence in auxiliary page detection | core/hook-native | 34c45a667 | 例子 calibration-adv-page.test.cjs |
| 3c6b1d9b0 | 2026-11-22 | fix(reader): clear previous game visuals and pending replies on rebinding | services/reader, web/reader/modules/art-text | 3c6b1d9b0 | 例子 reader-game-visual-reset.test.cjs |
| bf057bacc | 2026-11-22 | fix(reader): keep ADV calibration from accumulating page history | core/game-style-sync, core/hook-control +3 | bf057bacc | 例子 calibration-adv-page.test.cjs |
| 9032e5ea6 | 2026-11-22 | fix(torch): integrate monument navigation and inertial controls | web/app, web/torch-controls +1 | 9032e5ea6 | 例子 torch-controls.test.cjs |
| 2eda0b805 | 2026-11-22 | fix(krkr): resolve choice regex through the global TJS context | — | 2eda0b805 | 例子 fata-control-dictionary.test.cjs |
| ccdde85be | 2026-11-22 | fix(reader): scope notice expiry to its operation | web/reader/learning-notice, web/reader/modules/learning | ccdde85be | 例子 learning-notice.test.cjs |
| aaae970fa | 2026-11-22 | fix(ui): preserve detail launch label and responsive actions | web/detail-story | aaae970fa | 例子 detail-hero-layout.test.cjs |
| e991efc11 | 2026-11-22 | fix(reader): ignore stale ruby errors and expire repeated notices | web/reader/learning-notice, web/reader/modules/gal +1 | e991efc11 | 例子 learning-notice.test.cjs, ruby-page-stale-error.test.cjs |
| 1297a80a4 | 2026-11-22 | fix(fata): keep pending choice candidates from consuming dialogue | core/hook-native | 1297a80a4 | 例子 fata-aux-routing.test.cjs |
| 98fed6bb5 | 2026-11-22 | fix(installer): respect execution policy in isolated entry points | tools/installer-owner-test/launch-installer-test | 98fed6bb5 | 无 |
| 952b70c6e | 2026-11-22 | Add fail-closed trusted Cardinal host runner and capture boundary | services/cardinal-trusted-runner, tools/cardinal-trusted-runner | 952b70c6e | 例子 cardinal-trusted-runner.test.cjs |
| beb2531fc | 2026-11-22 | fix: bind installer finalization to the shared owner lock | tools/installer-owner-test/finalize-runtime, tools/installer-owner-test/launch-installer-test | beb2531fc | 例子 installer-runtime-finalize.test.cjs |
| 1c46685bb | 2026-11-22 | fix: preserve library settings when writing scan results | core/library | 1c46685bb | 例子 library-config-preserve.test.cjs |
| 2691d94fe | 2026-11-22 | fix: launch private Circus tests through pinned publisher starter | core/owner-tests, services/bridge +1 | 2691d94fe | 例子 owner-publisher-launch.test.cjs |
| 8b846a754 | 2026-11-22 | fix(restore): normalize overlay results and recover legacy completion | services/bridge, web/original-scan | 8b846a754 | 例子 original-scan-legacy-runtime.test.cjs |
| 68f679a69 | 2026-11-22 | fix(iga): require all private runtime switches | native/megulithook/IgaText, native/megulithook/selftest/igatext-gate | 68f679a69 | 例子 iga-text.test.cjs |
| 98be02952 | 2026-11-22 | fix(artemis): preserve grant identity and scoped ruby lifecycle | core/artemis-session, core/text-paths-launch | 98be02952 | 例子 artemis-session.test.cjs |
| 750371ca1 | 2026-11-22 | fix(tyrano): retire dialogue under engine menus | core/text-paths-web | 750371ca1 | 例子 engine-draw-tyrano-live.test.cjs, engine-draw-tyrano.test.cjs |
| 05b69159b | 2026-11-22 | fix(tyrano): preserve DOM ownership and restore withdrawn text | core/text-paths-web | 05b69159b | 例子 engine-draw-dom.test.cjs, engine-draw-tyrano.test.cjs |
| 19b59f9c5 | 2026-11-22 | fix(kag): keep fitting body records within native transport budget | — | 19b59f9c5 | 例子 krkr-ruby-wire.test.cjs |
| 539f496a1 | 2026-11-22 | fix(rpgmaker): gate CDP wrappers and clear page state | core/profiles/engines/rpgmaker, core/text-paths-rpgm | 539f496a1 | 例子 engine-draw-rpgm.test.cjs |
| 972a481d8 | 2026-11-22 | fix(reader): consume native ruby without splitting codepoints | services/example-ruby, services/reader | 972a481d8 | 例子 native-ruby-consumer.test.cjs |
| df36c7485 | 2026-11-22 | fix(renpy): emit native glyph ruby and clear stale roles | native/MeguLitRenpy, native/renpytext/selftest/control +2 | df36c7485 | 例子 renpy-control.test.cjs, renpy-producer.test.cjs |
| df2685618 | 2026-11-22 | fix(kag): preserve native ruby and explicit choice roles | core/hook-native, core/text-paths | df2685618 | 例子 engine-draw-krkr.test.cjs, krkr-ruby-wire.test.cjs 等 3 个 |
| 44996cdb7 | 2026-11-22 | fix(renpy): request restoration redraw after the current frame | native/MeguLitRenpy | 44996cdb7 | 无 |
| a13609284 | 2026-11-22 | fix(renpy): rebuild cached screen when restoring original text | native/MeguLitRenpy | a13609284 | 无 |
| 6339af29b | 2026-11-22 | fix(renpy): keep embedded tags outside original say slice | native/MeguLitRenpy, native/renpytext/selftest/control +1 | 6339af29b | 无 |
| a28aad6ec | 2026-11-22 | fix(renpy): preserve control revocation and bind real menu roles | native/MeguLitRenpy, native/renpytext/selftest/control +1 | a28aad6ec | 例子 renpy-control.test.cjs |
| 7b26c7977 | 2026-11-22 | fix(bgi): restore revocable draw diagnostics and page replay | native/megulithook/BgiDraw, native/megulithook/selftest/bgidraw-control-fixture +2 | 7b26c7977 | 例子 engine-draw-opt-in.test.cjs |
| 7d92d40f8 | 2026-11-22 | fix(unity): retain Kemco permission in strict version domains | core/profiles/domains | 7d92d40f8 | 例子 engine-draw-opt-in.test.cjs, unity-kemco-opt-in.test.cjs |
| 0197d6ceb | 2026-11-22 | fix(mages): supersede stale refresh grants after install reentry | native/megulithook/MagesDraw, native/megulithook/selftest/mages-permission +1 | 0197d6ceb | 无 |
| 5dad04543 | 2026-11-22 | fix(mages): revoke draw observation and isolate return frames per thread | native/megulithook/MagesDraw, native/megulithook/selftest/mages-noop +3 | 5dad04543 | 无 |
| 7da01325f | 2026-11-22 | fix(mages): parse trusted first-line control and address metadata | native/megulithook/MagesDraw, native/megulithook/selftest/magesdraw-control-fixture +1 | 7da01325f | 无 |
| 913e708f3 | 2026-11-22 | fix(mages): bound signature reads and verify static sample identities | native/megulithook/MagesDraw, native/megulithook/MagesDrawSig +5 | 913e708f3 | 例子 engine-draw-sig-mages.test.cjs, mages-sample-identity.test.cjs |
| ae5698518 | 2026-11-22 | fix(softpal): bound original text write-back per callback thread | native/megulithook/Pal, native/megulithook/PalTextBounds +1 | ae5698518 | 无 |
| 2488617fe | 2026-11-22 | fix(story): bootstrap image preparation without changing host priority | services/game-cg, services/story-analysis +2 | 2488617fe | 例子 story-analysis.test.cjs, story-rating.test.cjs |
| d10f94023 | 2026-11-22 | fix(story): bound worker lifecycle and validate complete rule bodies | services/story-analysis, services/story-data +2 | d10f94023 | 例子 story-analysis.test.cjs, story-progress.test.cjs |
| 77845e049 | 2026-11-22 | fix(story): bound worker lifecycle and validate complete rule bodies | services/story-analysis, services/story-data +2 | 77845e049 | 例子 story-analysis.test.cjs, story-progress.test.cjs |
| 8e882f797 | 2026-11-22 | Revoke KEMCO source scope before negotiation can fail | core/text-paths-unity, core/unity-kemco-source | 8e882f797 | 例子 unity-kemco-source.test.cjs |
| 1ee367dda | 2026-11-22 | fix(renpy): request restoration redraw after the current frame | native/MeguLitRenpy | 1ee367dda | 无 |
| 56d484457 | 2026-11-22 | fix(renpy): rebuild cached screen when restoring original text | native/MeguLitRenpy | 56d484457 | 无 |
| cc5b3646f | 2026-11-22 | fix(renpy): keep embedded tags outside original say slice | native/MeguLitRenpy, native/renpytext/selftest/control +1 | cc5b3646f | 无 |
| 756cf544c | 2026-11-22 | fix(renpy): preserve control revocation and bind real menu roles | native/MeguLitRenpy, native/renpytext/selftest/control +1 | 756cf544c | 例子 renpy-control.test.cjs |
| dda92b6a3 | 2026-11-22 | feat(renpy): normalize shallow fixed-profile node state | services/original-engines/renpy-node-state | dda92b6a3 | 例子 renpy-node-state.test.cjs |
| 9fa988ef8 | 2026-11-22 | fix(probe): sample positive subminimum script windows | services/adapter-sample | 9fa988ef8 | 例子 probe-small-script.test.cjs |
| 805de212d | 2026-11-22 | fix: drop probe samples with damaged known structures | services/adapter-sample, services/desensitize +2 | 805de212d | 例子 probe-sample-blocks.test.cjs, probe-structure.test.cjs |
| c9dced1fe | 2026-11-22 | fix: bound RenPy track speaker metadata and reject sparse groups | services/original-engines/renpy-track | c9dced1fe | 例子 renpy-track.test.cjs |
| b34373264 | 2026-11-22 | fix(mages): supersede stale refresh grants after install reentry | native/megulithook/MagesDraw, native/megulithook/selftest/mages-permission +1 | b34373264 | 无 |
| 7e150836d | 2026-11-22 | Wait for pending and failed text paths before reader attachment | services/runtime | 7e150836d | 例子 reader-stop-retry.test.cjs |
| f1e4d99a6 | 2026-11-22 | Preserve failed teardown ownership for every rejection reason | services/reader, services/runtime | f1e4d99a6 | 例子 reader-stop-retry.test.cjs |
| e873bfbae | 2026-11-22 | fix: surface draw revocation failures and retain stop retries | core/engine-draw, core/hook-native | e873bfbae | 例子 engine-draw-stop.test.cjs |
| c0b9c3b07 | 2026-11-22 | Keep failed reader cleanup retryable and await all owned exits | core/gal-native, core/owned-exit +2 | c0b9c3b07 | 例子 reader-stop-retry.test.cjs |
| a255e3fdc | 2026-11-22 | fix(mages): revoke draw observation and isolate return frames per thread | native/megulithook/MagesDraw, native/megulithook/selftest/mages-noop +3 | a255e3fdc | 无 |
| 697d8d9d6 | 2026-11-21 | fix(cmvs): revoke diagnostic epochs and retain failed pair | native/megulithook/CmvsDraw, native/megulithook/selftest/cmvsdraw-gate | 697d8d9d6 | 例子 engine-draw-sig-cmvs.test.cjs |
| 430f2bf4f | 2026-11-21 | fix(mages): parse trusted first-line control and address metadata | native/megulithook/MagesDraw, native/megulithook/selftest/magesdraw-control-fixture +1 | 430f2bf4f | 无 |
| 60396725b | 2026-11-21 | Fail Siglus replay explicitly when control fixture writes fail | native/megulithook/selftest/siglusdraw-gate | 60396725b | 无 |
| 1c21b2001 | 2026-11-21 | fix(fvp): revoke append diagnostics across permission epochs | native/megulithook/FvpDraw, native/megulithook/selftest/fvpdraw-gate | 1c21b2001 | 无 |
| 676d34517 | 2026-11-21 | fix(siglus): revoke observation across glyph and idle paths | native/megulithook/SiglusDraw, native/megulithook/selftest/siglusdraw-control-fixture +2 | 676d34517 | 无 |
| 9e78d9fa0 | 2026-11-21 | fix: reject stale Unity drawing after reader teardown | core/text-paths-unity, services/runtime | 9e78d9fa0 | 例子 library-only.test.cjs |
| 45f0f9f48 | 2026-11-21 | fix(siglus): wrap relative call targets to x86 addresses | native/megulithook/SiglusDrawSig | 45f0f9f48 | 无 |
| aec56c83e | 2026-11-21 | fix(yuris): revoke draw observation and preserve glyph call state | native/megulithook/YurisDraw, native/megulithook/selftest/yurisdraw-control-fixture +2 | aec56c83e | 无 |
| 8c774853e | 2026-11-21 | fix(engine): enforce reversible BGI draw permissions | native/megulithook/BgiDraw, native/megulithook/selftest/bgidraw-control-fixture +2 | 8c774853e | 例子 engine-draw-opt-in.test.cjs |
| fb3a7c15a | 2026-11-21 | fix: preserve floating point state in draw site observer gate | native/megulithook/DrawSites, native/megulithook/selftest/drawsites-permission | fb3a7c15a | 无 |
| d7c87828d | 2026-11-21 | fix(engine): validate FVP diagnostic control header | native/megulithook/FvpDraw, native/megulithook/selftest/fvpdraw-gate | d7c87828d | 无 |
| 53f9c7315 | 2026-11-21 | fix: stop draw site observation when permission is revoked | native/megulithook/DrawSites, native/megulithook/selftest/drawsites-gate +1 | 53f9c7315 | 无 |
| 071fafe9f | 2026-11-21 | fix(hook): keep Japanese twins to the line itself and to two of them | native/HookBridge | 071fafe9f | 例子 unity-dialogue-rival.test.cjs |
| b19600310 | 2026-11-21 | fix(capture): read a window whose BitBlt picture froze through PrintWindow | native/GalWindowBridge, native/GameCapture +1 | b19600310 | 例子 scene-hide.test.cjs |
| 8793108a0 | 2026-11-21 | fix(hook): a page of the current line alone does not prove paging | core/hook-native | 8793108a0 | 例子 aokana-typewriter-page.test.cjs, issue-468-higurashi.test.cjs |
| 0b3c76fca | 2026-11-21 | fix(hook): count the line that won the stream switch for its twins | native/HookBridge | 0b3c76fca | 例子 unity-dialogue-rival.test.cjs |
| c1697a21b | 2026-11-21 | fix(hook): hide Aokana's opening lines and typewriter frames | native/HookBridge | c1697a21b | 例子 unity-dialogue-rival.test.cjs |
| 61ca114d9 | 2026-11-21 | fix(cardinal): reject wall clock drift across replay evidence | core/cardinal/timing, services/cardinal/driver | 61ca114d9 | 例子 cardinal-reliability.test.cjs, cardinal-timing.test.cjs 等 3 个 |
| 2d4a15707 | 2026-11-21 | Harden AdvHD diagnostics bounds and seed isolation regressions | native/megulithook/AdvhdDraw, native/megulithook/selftest/advhddraw-gate | 2d4a15707 | 例子 engine-draw-sig-advhd.test.cjs |
| 3a1cbd7f8 | 2026-11-21 | fix: recover owned Siglus name fields before launch | core/japanese-auto, core/japanese-restore +6 | 3a1cbd7f8 | 例子 japanese-auto.test.cjs, japanese-restore-feedback.test.cjs 等 6 个 |
| f72fa55e0 | 2026-11-21 | fix(nscripter): recover caller from actual glyph stack frame | native/megulithook/DrawSitesSig, native/megulithook/selftest/drawsites-gate | f72fa55e0 | 例子 engine-draw-nscripter-stack.test.cjs |
| 628284268 | 2026-11-21 | fix: preserve Siglus speaker fields during Japanese restore | The Seed/siglus/clannad, core/japanese-restore +5 | 628284268 | 例子 japanese-restore-options.test.cjs, japanese-restore-speaker-column.test.cjs |
| 7024a3077 | 2026-11-21 | 按实际安全静音调用链验证冷跑回归 | — | 7024a3077 | 例子 kirikiri-hx.test.cjs |
| 24bd15223 | 2026-11-21 | Keep unobserved Cardinal hiding fail-closed and require native dialogue evidence | core/cardinal/checks, core/cardinal/native-hide +4 | 24bd15223 | 例子 cardinal-choice.test.cjs, cardinal-hide-evidence.test.cjs 等 4 个 |
| ae1c8bd94 | 2026-11-21 | fix(cold): guard save recovery behind confirmed native exit | core/cold-test/saves, native/ColdDesk +1 | ae1c8bd94 | 例子 cold-save-cleanup.test.cjs, cold-stop-safety.test.cjs 等 3 个 |
| 9d7dc50ce | 2026-11-21 | fix: retain opted-in engine route when dialogue streams change | The Seed/kirikiri/fata-morgana, core/engine-routes/kirikiri +4 | 9d7dc50ce | 例子 fata-engine-route.test.cjs |
| 6e9595c70 | 2026-11-21 | fix: handle missing script pairing results without exceptions | core/hook-native | 6e9595c70 | 例子 embed-translation.test.cjs |
| b64d05add | 2026-11-21 | fix: keep Unity Steam plugins out of locale-emulator launches | core/locale-emulator | b64d05add | 例子 unity-steam-locale.test.cjs |
| 7a5ff368a | 2026-11-21 | Keep missing Cardinal observations in the score and drain replay failures safely | core/cardinal/checks, core/cardinal/score +3 | 7a5ff368a | 例子 cardinal-reliability.test.cjs |
| ba67eaf1c | 2026-11-21 | fix(hook): hide Aokana's second TMP_Text setter of the same line | native/HookBridge | ba67eaf1c | 例子 unity-dialogue-rival.test.cjs |
| b02e507c2 | 2026-11-21 | 修复CPU回归临时目录可移植性并保留墙视图布局帧 | web/grimoire | b02e507c2 | 例子 cpu-background-budget.test.cjs |
| #693 | 2026-11-21 | fix(library): 开发商图标和游戏名对齐 | web/developer, web/game-dialog | 0d3948ec6 | 无 |
| af19794ca | 2026-11-21 | 修复传火碑零号名字的定位与默认高亮 | web/torch-monument | af19794ca | 例子 torch-founder.test.cjs |
| 2517f5fa6 | 2026-11-21 | 修复传火碑日落后橙弧并改善徽章远景材质 | web/assets/torch/manifest, web/torch-hall | 2517f5fa6 | 例子 torch-sunset.test.cjs |
| 3fc1802b9 | 2026-11-21 | 修复冷跑音频 COM 签名及异常退出清理 | native/ColdCapture, native/ColdDesk +1 | 3fc1802b9 | 例子 cold-launch-audio.test.cjs |
| 2084a8db4 | 2026-11-21 | 修复 Windows CI 测试路径过长导致 Node 无法启动 | — | 2084a8db4 | 无 |
| 21a98d70f | 2026-11-21 | 修复冷跑静音遗留并在玩家启动前等待后台游戏退出 | native/ColdCapture, native/ColdDesk +9 | 21a98d70f | 例子 cold-launch-audio.test.cjs |
| 1c710d6d0 | 2026-11-21 | Cardinal：选项、复读、中文位置的判定修正，机器忙时不上传；用 ATRI / CLANNAD / 千恋＊万花 真实录音核对 | core/cardinal/checks, core/cardinal/score +8 | 1c710d6d0 | 例子 cardinal.test.cjs |
| 850519b02 | 2026-11-21 | 传火碑：碑座去掉五格重复装饰，整条用不重复的大理石纹；玻璃每扇单独着色（边缘被窗框压暗、上亮下暗、收饱和度、按朝向日月调亮），彩光淡淡溢到墙上 | web/assets/torch/manifest, web/torch-hall | 850519b02 | 无 |
| 4da698e0d | 2026-11-21 | Reader orphan path: one render owner, never a give way; ファタ seed placement.orphanDraw=false; acceptance 11/11 | The Seed/kirikiri/fata-morgana, core/profiles/defaults +2 | 4da698e0d | 例子 fata-advance-clear.test.cjs, placement-source-feed.test.cjs |
| 33ae82714 | 2026-11-21 | ファタ acceptance: whole-chain reader replay + 11 checks from the owner's logs; text-place: a cleared line is on… | tools/reader-replay/driver, tools/reader-replay/from-logs +3 | 33ae82714 | 无 |
| 7ae671c74 | 2026-11-21 | NSFW 遮罩改成服务端给封面打 #r18 标记（库里封面是 data: URL，按文件名认不出），评分到手后自动重画一次；确认框样式 | services/nsfw, services/store +3 | 7ae671c74 | 例子 nsfw.test.cjs |
| 2781dffb7 | 2026-11-21 | 传火碑：真实太阳——按当天日期和本机时间算太阳高度角、方位角（日出日落随季节变），只有一个太阳方向、只从朝阳的窗户照进；天光颜色、彩窗、雾、曝光和火把都跟太阳高度走（太阳低于 10° 开始点火把）；入夜换成月亮的弱冷光… | web/torch-hall | 2781dffb7 | 无 |
| #650 | 2026-11-21 | 修复桐桐引擎漏读校验值低字节非零的明文剧本 | services/original-engines/scenes | fc429d544 | 例子 kirikiri-hash-xor.test.cjs |
| b410f6105 | 2026-11-21 | engine-draw opt-in pinned: every engine-draw runtime (GDI draw sites, YU-RIS, SiglusEngine, MAGES, CatSystem2… | — | b410f6105 | 例子 engine-draw-opt-in.test.cjs |
| #662 | 2026-11-21 | 修复 Unity 将图片和界面资源误判为剧本 | services/original-engines/kit, services/original-engines/unity-assets +1 | 9ab1262d0 | 例子 unity-assets-perf.test.cjs, unity-i2.test.cjs |
| #658 | 2026-11-21 | Reapply reader word status to replaced character nodes | web/reader/word-status | 1c0cb4bae | 属性 prop-ruby-words.test.cjs |
| #653 | 2026-11-21 | 修复 Anki 首次读取较大音频时跳过播放 | core/anki-media-cache, services/anki-review | 06c903090 | 例子 anki-media.test.cjs |
| #651 | 2026-11-21 | 修复词典关联词遗漏已收藏的同音词 | services/bridge, services/dict-related +1 | ed37c5b7f | 例子 dict-related.test.cjs |
| 6b5487b92 | 2026-11-21 | 首位玩家提示框：反馈提示前加一行常见问题小标签（闪退也算排第一并高亮） | web/detail, web/first-player | 6b5487b92 | 无 |
| e35e97b44 | 2026-11-21 | 首位玩家提示框：反馈提示改成「遇到任何问题」，不再限于内嵌和闪退 | web/first-player | e35e97b44 | 无 |
| 9b8d6a0b3 | 2026-11-21 | 详情页：首位玩家提示框（引擎已认出、服务器与本地 The Seed 都没有这个 exe 的差分时，提示耐心玩 3–8 分钟参与传火；共享适配关闭时给开关；校准上传后变成感谢状态） | services/auto-profile-feed, services/bridge +4 | 9b8d6a0b3 | 例子 first-player.test.cjs |
| 1bc10c79a | 2026-11-21 | engine-draw GDI draw sites: CMVS signature fixed (the movups [ebp-..], xmm0 right before the call belongs to … | native/megulithook/DrawSitesSig, native/megulithook/selftest/drawsites-snippets | 1bc10c79a | 无 |
| aa61b3857 | 2026-11-21 | engine-draw GDI draw sites self-test: a routine without an EBP frame (NScripter's layout, frame 0xff8): via a… | native/megulithook/selftest/drawsites-gate | aa61b3857 | 无 |
| #634 | 2026-11-21 | Clean up card pictures when creation fails | services/card-wall | 79d32245b | 例子 card-wall.test.cjs |
| 1f8b3bae5 | 2026-11-21 | Calibration never strands the hide: engine-box games follow the boxes, every give way is capped at 2 s | core/hook-control, core/hook-native | 1f8b3bae5 | 例子 calibration-outcomes.test.cjs, calibration-placement.test.cjs 等 3 个 |
| 974eecd6a | 2026-11-21 | ファタ: a line the game cleared at the click is never redrawn by the reader (KiriKiri reports MessageLayer.clear… | The Seed/kirikiri/fata-morgana, core/engine-draw +5 | 974eecd6a | 例子 engine-draw.test.cjs, fata-advance-clear.test.cjs 等 3 个 |
| #628 | 2026-11-21 | 修复例句中同一个汉字被标上相同读音 | core/example-ruby, core/source-ruby +3 | 571bc62b8 | 例子 example-furigana.test.cjs |
| #626 | 2026-11-21 | 修复蓝宝书例句继续显示旧台词和译文 | services/bluebook, services/grammar +2 | 2f098ab83 | 例子 learning-level.test.cjs |
| #625 | 2026-11-21 | 修复主页台词被菜单提示挤掉 | services/home-lines, web/home-lines | 53c4f94a6 | 例子 home-lines.test.cjs |
| #623 | 2026-11-21 | 修复游戏改名或系列解散后仍显示旧推荐 | services/series | 1a71932ff | 例子 series.test.cjs |
| #608 | 2026-11-21 | 修复跨年后学习目标自动改报考年份 | services/learning-goal, web/learning-goal | 532e9ea99 | 例子 learning-goal.test.cjs |
| #607 | 2026-11-21 | 修复日报长段落只翻译前两千字 | services/daily, services/news-article +1 | 23fd34ca6 | 例子 daily-reader-retry.test.cjs, daily.test.cjs |
| #603 | 2026-11-21 | 修复假名课程漏算重复词和例句标错位置 | services/kana, web/kana/views/lesson | 9b013b2c8 | 例子 kana.test.cjs |
| c99c92764 | 2026-11-21 | Fata: an owner-ok/verified hide seed never switches to read mode on a text-effects verdict; pause a provider … | The Seed/kirikiri/fata-morgana, services/reader +1 | c99c92764 | 例子 chain-account-pause.test.cjs, fata-seed-keeps-hide.test.cjs |
| 52762ec71 | 2026-11-21 | Retire the dot glyphs ("打点", owner 2026-11-21: 精度差、容易漏点); 1.4.22 Fata calibration and leaked dots | core/glyph-dots, core/hook-native +1 | 52762ec71 | 例子 glyph-dots-launch.test.cjs, glyph-dots.test.cjs 等 3 个 |
| c49c9619f | 2026-11-21 | The Seed: plain lead sentence instead of the spell metaphor | web/the-seed | c49c9619f | 无 |
| 96d23c2a8 | 2026-11-21 | rc/1.4.22 full test fixes (7 red of 2953) | core/profiles/domains, services/cold-test-run +1 | 96d23c2a8 | 例子 foreign-source.test.cjs, library-wall-relayout.test.cjs |
| #600 | 2026-11-21 | 修复收藏句子混入其他作品的单词 | services/account, services/learning-insights +5 | db6f1025a | 例子 save-sentence.test.cjs |
| #599 | 2026-11-21 | 修复阅读记录写入失败后漏记台词和字数 | services/reading-statistics | bdcb33c62 | 例子 reading-dwell.test.cjs |
| #598 | 2026-11-21 | 修复日报丢弃首选引擎译文和长文漏段 | services/daily, services/news-article +1 | 7f8b7f717 | 例子 daily.test.cjs |
| 889f4784c | 2026-11-21 | 测试：修 1.4.21 Prepare 里的 6 条确定性红（全是测试过时，产品代码未改） | — | 889f4784c | 例子 e533-art-click-through.test.cjs, menu-disabled-button.test.cjs 等 7 个 |
| #590 | 2026-11-21 | 测试：隐藏验证服务的子进程并修正注册表测试的窗口检查 | — | dda8c3965 | 例子 locale-registered-path.test.cjs, service-pipe-close.test.cjs |
| #589 | 2026-11-21 | 修复首次扫描覆盖已有游戏目录和 Steam 路径 | services/bridge, services/settings +1 | 441750c1b | 例子 first-run-scan.test.cjs |
| fa7880ece | 2026-11-21 | relay THE SEED: show why a count failed, keep tree counts when GraphQL is refused, pane no longer stretches | relay/src/dashboard, relay/src/probe-stats +2 | fa7880ece | 例子 seed-stats.test.cjs |
| 68f599fa7 | 2026-11-21 | The Seed + seed-all on feat/diff-layers a1f2cab0 (当前权威接口): 55 seeds as game-diff documents with layer/prints/… | The Seed/README.md, The Seed/advhd/discord-under-the-moon +62 | 68f599fa7 | 例子 diff-maker.test.cjs, seed-all.test.cjs |
| 7bda19ea3 | 2026-11-21 | relay dashboard: fix the panels stuck on loading, add the gold THE SEED pane | relay/src/dashboard, relay/src/probe-stats +2 | 7bda19ea3 | 例子 seed-stats.test.cjs |
| 0d2ec82ef | 2026-11-21 | The Seed on feat/diff-layers e543e86e (core/game-print.cjs prints, layer documents): 55 seeds (verified 4, ow… | The Seed/README.md, The Seed/advhd/discord-under-the-moon +62 | 0d2ec82ef | 例子 diff-maker.test.cjs, seed-all.test.cjs |
| 7da5b7dbd | 2026-11-21 | repair queue tells a build that needs its own version layer from a broken one: a gate report whose reason sta… | relay/src/auto-profile | 7da5b7dbd | 例子 auto-profile-relay.test.cjs |
| cee5f8938 | 2026-11-21 | chaoschild-layout: the translation floor is 85 % of the user's size since 649b93ef (stale source assertion, n… | — | cee5f8938 | 例子 chaoschild-layout.test.cjs |
| 9a8f33fef | 2026-11-21 | no "cannot hide the original" hint while the original is hidden or shown on purpose; the hint is its own fixe… | core/hook-control, web/reader/modules/hook-panel | 9a8f33fef | 例子 embed-feedback-hint.test.cjs |
| d043a910e | 2026-11-21 | no "cannot hide the original" hint while the original is hidden or shown on purpose; the hint is its own fixe… | core/hook-control, web/reader/modules/hook-panel | d043a910e | 例子 embed-feedback-hint.test.cjs |
| 2c2296141 | 2026-11-21 | reader: a skip keeps the hide until the next line, game-fit never fits a line text-place anchors (千恋＊万花 incr1… | core/immersion, web/reader/modules/game-fit +1 | 2c2296141 | 例子 dialog-away.test.cjs, e542-page-fit.test.cjs |
| eb4fb51ae | 2026-11-21 | ファタモルガーナの館 fix moves into its game diff: four kernel keys (old behaviour by default), set only in games/fata-… | core/hook-native, core/profiles/defaults +1 | eb4fb51ae | 例子 kirikiri-page.test.cjs |
| 35bd4e636 | 2026-11-21 | runtime-dump 冷包升到 1.0.1（contract 3，含爆栈修复；已装旧包会后台重下） | setup/runtime | 35bd4e636 | 无 |
| 2be928154 | 2026-11-21 | page lines pair hook text by what they drew, held hook lines are never dropped, ellipsis options are no effec… | core/gal-native, core/hook-native +1 | 2be928154 | 例子 fata-effects-replay.test.cjs, kirikiri-page.test.cjs |
| 8835003da | 2026-11-21 | KiriKiri engine path is the primary source on 千恋＊万花: labels and name plates never start the engine-hide trial | core/overlay-placement, native/HookBridge | 8835003da | 例子 krkr-engine-primary.test.cjs |
| c29d6b94e | 2026-11-21 | placement: while the glyph layer blanks the selected writable stream, a line not yet seen hidden is drawn by … | core/gal-native, core/hook-native +1 | c29d6b94e | 例子 placement-blank-stream.test.cjs |
| 649b93ef5 | 2026-11-21 | reader: the Japanese stays on the game's text place; its translation grows down and only shrinks (at most 15 … | web/reader/modules/text-place | 649b93ef5 | 例子 cn-grows-down.test.cjs |
| 7673cca9e | 2026-11-21 | pairing: a repeated line follows the reading position however far (first occurrence at a new game); self-test… | services/original-text, tools/patch-pair-selftest | 7673cca9e | 无 |
| 80e661888 | 2026-11-21 | pairing: non-dialogue script lines never pair (counted apart); ruby/markup forms of every engine and full-wid… | core/hook-native, services/original-text +1 | 80e661888 | 无 |
| 184682014 | 2026-11-21 | reader: anchored placement decides with the translation's reserved room, so a late translation no longer push… | web/reader/modules/text-place | 184682014 | 例子 pin-reserve.test.cjs |
| 3749d1879 | 2026-11-21 | reader: room for the translation from the first frame (a late translation never moves the Japanese); read() n… | web/reader/modules/inject | 3749d1879 | 例子 translation-reserve.test.cjs |
| e012e4080 | 2026-11-21 | Orphan lines: an interleaved effect frame is never drawn, and one place keeps one line (ファタモルガーナの館: clump in … | web/reader/modules/text-place | e012e4080 | 无 |
| 171729f7e | 2026-11-21 | Test (fails before the next commit): an interleaved effect frame is never drawn as an orphan line; one place … | — | 171729f7e | 例子 krkr-orphan-stack.test.cjs |
| 0c8e9886e | 2026-11-21 | placement: the write-back shortcut only for games no engine reports lines for (r29 千恋＊万花 regressions from 9ff… | core/overlay-placement | 0c8e9886e | 例子 embed-not-game-drawn.test.cjs |
| fe89c4d39 | 2026-11-21 | Test (fails before the next commit): earlier lines of a left-aligned NVL page are shown and take clicks (STEI… | — | fe89c4d39 | 例子 nvl-left-page-lines.test.cjs, page-old-lines-hit.test.cjs |
| 7055ee960 | 2026-11-21 | translation: patch pairs stored and looked up under one normal key, near match for a sentence cut from a page… | services/reader | 7055ee960 | 例子 patch-translation-key.test.cjs |
| eeea2b43a | 2026-11-21 | Reader pointer gate: a failed write never ends the relay; a quiet mouse hook is reinstalled (CHAOS;CHILD clic… | native/ReaderPointerGate | eeea2b43a | 例子 pointer-gate-guard.test.cjs |
| ad5ae3818 | 2026-11-21 | 安装器缩放修复：页面边/角热区原先被 #chrome 的 pointer-events:none 继承而点不到，现为 auto 且宽度按物理像素随缩放；表单自带 5px 内边距环 + WM_NCHITTEST 作第二路… | desktop/src/runtime_setup, setup/setup-runtime +3 | ad5ae3818 | 例子 setup-player.test.cjs |
| 778dde65b | 2026-11-21 | reader: a game's text place never carries over to the next game or past placement off (owner: STEINS;GATE aft… | core/overlay-placement, web/reader/modules/text-place | 778dde65b | 例子 anchor-other-game.test.cjs |
| 257928b4e | 2026-11-21 | Alt+T：加粗开关移进日文/中文分页；分页不再重复显示折叠标题；内嵌页文字来源移到分页下方；逐字显示改一行「速度（字/秒）」+短提示 | web/reader/modules/altt-compact, web/reader/modules/embed-layout +2 | 257928b4e | 无 |
| de1e40455 | 2026-11-21 | P0: never load a runtime-dump pack older than the stack-overflow fix | native/HookBridge, native/runtimedump/RuntimeDump +1 | de1e40455 | 例子 runtime-dump-stale-pack.test.cjs |
| 033b9d621 | 2026-11-21 | P0: guessed-pointer reads never eat a stack guard page (千恋＊万花 crashed ~10 s in) | native/krkrtext/KrkrText, native/scncapture/ScnCapture +1 | 033b9d621 | 例子 p0-safe-read.test.cjs |
| c45395f44 | 2026-11-21 | 钩子 DLL 在宿主断开后不再全挂起线程检查能否卸载（同 fix/p0-safe-unhook 7a5afefc） | native/megulithook/main | c45395f44 | 无 |
| 0dc69bdb0 | 2026-11-20 | log-sink test: wait for the drop count instead of a fixed 40 ms, so a busy machine cannot fail it | — | 0dc69bdb0 | 例子 log-sink.test.cjs |
| 1fdf39dab | 2026-11-20 | 冷启动工具：同时读 events.log（setup-ui.log 被本工具占用时会丢行，run 6 被误判成没有首帧） | tools/setup-cold-video | 1fdf39dab | 无 |
| fb226f67b | 2026-11-20 | 安装器播放端：叠加层修正与玻璃完成态衔接 | setup/ui-web/player | fb226f67b | 例子 setup-player.test.cjs |
| d66139434 | 2026-11-20 | Startup wait: first play of an engine known from its files keeps early injection; the log says how long and w… | native/HookBridge | d66139434 | 例子 startup-settle-inject.test.cjs |
| a4e6f67a3 | 2026-11-20 | fix: hook-callback file writes go through one background disk thread | native/GpuHideLayer, native/HookBridge | a4e6f67a3 | 无 |
| 9216cc251 | 2026-11-20 | fix: a full or stuck log drive never freezes the game | core/hook-native, core/log-sink +2 | 9216cc251 | 例子 log-sink.test.cjs |
| #483 | 2026-11-20 | GPU canary learns a crash whose exit it never saw | native/GpuHideLayer | 1dc3e953b | 例子 gpu-canary-unseen-exit.test.cjs, quick-vanish-safe-mode.test.cjs 等 3 个 |
| #479 | 2026-11-20 | Probe: never time out empty-handed | services/adapter-probe-core | 9971e76cb | 例子 probe-early-progress.test.cjs |
| #470 | 2026-11-20 | GDI hide probe never arms a string conversion or C runtime hook | native/HookBridge | 5945d15df | 例子 gdi-probe-conversion.test.cjs |
| 7eb528a4e | 2026-11-20 | 两行句回归修复：窗口下方有地方时日文仍不进游戏按钮区，译文不缩小 | web/reader/modules/text-place | 7eb528a4e | 例子 two-row-room-below.test.cjs |
| 581c8009a | 2026-11-20 | 测试修正：重连竞态断言改用字面匹配（上一提交的正则未转义导致整个文件失败） | — | 581c8009a | 例子 bind-hotkey.test.cjs |
| 5a172a990 | 2026-11-20 | 安装器皮肤：不存在的盘符不再报错、窗口不超过工作区、隐藏的控制窗口不进 Alt+Tab | setup/setup-web, tools/setup-web-test | 5a172a990 | 无 |
| 84be64e7b | 2026-11-20 | 发版测试修复：游戏画字简报断言跟上新写法；窗口化时译文不再被按钮区规则压小 | web/reader/modules/text-place | 84be64e7b | 例子 game-line-brief.test.cjs |
| cd35cbd4a | 2026-11-20 | 内存探针：钩子重入标志改为零分配，修 TLS 扩展槽引发的无限递归爆栈 | native/runtimedump/RuntimeDump, native/runtimedump/modules/Cg +5 | cd35cbd4a | 无 |
| 86c4e2f28 | 2026-11-20 | 安装器场景：楼重新建模（8 种楼型、窗格/楼层线/雨棚/规整招牌/屋顶设备与广告架、外挂楼梯），logo 遮罩改按调色板判定、终点逐片归位修正 | setup/ui-web/glass, tools/setup-ui-capture | 86c4e2f28 | 无 |
| fd4f20f46 | 2026-11-20 | Embed: the game thread never waits seconds for a translation | native/HookBridge | fd4f20f46 | 例子 embed-translation.test.cjs, embed-wait.test.cjs |
| f34bbe1b4 | 2026-11-20 | altt-compact: hints clamp to two lines instead of one | web/reader/modules/altt-compact | f34bbe1b4 | 无 |
| #468 | 2026-11-20 | #468 Unity NVL: hooked text always wins over OCR, comma pieces never lost | core/hook-native, core/unity-source | f7150c994 | 例子 issue-468-higurashi.test.cjs, bind-hotkey.test.cjs 等 5 个 |
| #468 | 2026-11-20 | fix(#468): keep the reading layer while a screenshot tool holds the foreground | native/GalWindowBridge, native/ReaderLayerPolicy | 74bb703d5 | 例子 bind-hotkey.test.cjs, bug-ledger.test.cjs 等 5 个 |
| 15ac68e8b | 2026-11-20 | CHAOS;CHILD 跟进 2：对话框原文不再消失；译文别缩那么小；间距和注音的调整对已存设置也生效 | core/game-style, core/overlay-placement +5 | 15ac68e8b | 无 |
| dcc4bf37f | 2026-11-20 | CHAOS;CHILD：一句只出一条、整页重发不复读、排版按游戏行（居中旁白 / 对话框）、带名字的台词能放到位 | core/hook-native, core/page-text +5 | dcc4bf37f | 例子 page-text.test.cjs |
| cfaa42e02 | 2026-11-19 | Reset all settings: an open reader no longer writes the old per-game styles back | core/game-style-sync, services/runtime | cfaa42e02 | 例子 settings-reset.test.cjs |
| e8070bf2c | 2026-11-19 | Hot update packages are opened and, in tests, made with .NET ZipFile, never the Archive cmdlets, and the chil… | services/hot-update | e8070bf2c | 例子 hot-update.test.cjs, silent-hot-update.test.cjs |
| b53bff024 | 2026-11-19 | CI no longer hangs to its 30-minute limit: headless Edge is ended when its start fails (DevToolsActivePort re… | Build | b53bff024 | 无 |
| 002f7ad89 | 2026-11-19 | A glyph drawn on a memory surface counts as a screen position only when that surface is the frame (the client… | core/overlay-placement | 002f7ad89 | 例子 placement-offclient.test.cjs |
| aadcb595a | 2026-11-19 | cs2 regression guard skips with a reason where git is not on PATH (Release.ps1's build environment: spawnSync… | — | aadcb595a | 例子 cs2-position-canvas.test.cjs |
| f34cf8349 | 2026-11-19 | Notice: 1.4.17 mentions the LOG page fix | site/public/assets/updates | f34cf8349 | 无 |
| 377ea59ef | 2026-11-19 | A LOG or recollection page drawn through the dialogue hook no longer takes the dialogue stream; the context l… | native/HookBridge | 377ea59ef | 例子 log-page-stream.test.cjs |
| 5361cdbea | 2026-11-19 | No line stays untranslated: a fallback chain (local model, bound API, machine translation) with background re… | core/hook-native, services/original-text +4 | 5361cdbea | 例子 translation-chain.test.cjs |
| 1d159ca32 | 2026-11-19 | A grown line keeps a translation: the script finds it though the piece's own lookup moved the position, piece… | core/hook-native, core/sentence-pieces +2 | 1d159ca32 | 例子 growing-translation-retry.test.cjs, segmented-sentence.test.cjs |
| 99615804e | 2026-11-19 | While a calibration shows the game's original, the reader's own Japanese and translation step aside from the … | core/hook-control, web/reader/modules/game-style-sync-ui | 99615804e | 例子 auto-calibration-next-line.test.cjs |
| d08a66dd6 | 2026-11-19 | The leak stand-down sits in GlyphLine, GlyphWanted stays as it was | native/HookBridge | d08a66dd6 | 例子 calibration-outcomes.test.cjs, read-style-replay.test.cjs |
| ded53a2fd | 2026-11-19 | A leaking writable stream gets nothing from the font layer any more; dark text never has a dark outline | native/HookBridge, web/reader/modules/gal | ded53a2fd | 例子 calibration-outcomes.test.cjs |
| 7aa656f05 | 2026-11-19 | Typewriter: a character already shown stays in the window region and is never typed again | core/typewriter, web/reader/modules/hook-reader +2 | 7aa656f05 | 例子 typewriter-once.test.cjs |
| 98459354e | 2026-11-19 | Text language for the hide gate comes from the library and the dialogue stream, never an ini: a Steam emulato… | core/hook-native, native/HookBridge +2 | 98459354e | 例子 audit-1116-language.test.cjs, e980-dialogue-hide-scope.test.cjs |
| 00655d570 | 2026-11-19 | Anchored line: a start up to one and a half characters off on the same row is the same text box (narration in… | web/reader/modules/text-place | 00655d570 | 例子 text-place-indent.test.cjs |
| 6b850e271 | 2026-11-19 | 校准 gets 回到游戏原字位置 next to 拖动文本框: one click sets this game's anchored offset to 0, applies it and saves it to t… | core/game-style-sync, web/reader/modules/gal +1 | 6b850e271 | 例子 anchor-offset-per-game.test.cjs, anchor-reset-button.test.cjs |
| 23b746a3d | 2026-11-19 | OCR read lines: groups read once never linger in the screen count | core/hook-native | 23b746a3d | 例子 ocr-read-lines.test.cjs |
| cf4a71349 | 2026-11-19 | The anchored offset is per game: the defaults carry anchorDX/anchorDY 0, so a game without its own offset sta… | core/game-style, core/overlay-placement +1 | cf4a71349 | 例子 anchor-offset-per-game.test.cjs, placement-why.test.cjs |
| 56ab6d06e | 2026-11-19 | Back from another window the current line is there at once: the layer hides in place instead of sinking, the … | core/hook-native, core/immersion +3 | 56ab6d06e | 例子 altt-invariant.test.cjs, topmost-guard.test.cjs 等 3 个 |
| be950ee9b | 2026-11-19 | Position fields keep the meaning they were filled with: a menu opened on a line the game drew itself showed t… | web/reader/modules/gal, web/reader/modules/text-place | be950ee9b | 例子 text-place-sliders.test.cjs |
| e4c0bcafa | 2026-11-19 | Pre-rendered game fonts are recognised among real fonts instead of traced; fonts in other engines' archives t… | core/engine-font-scan, core/mages-font +5 | e4c0bcafa | 例子 game-font-auto.test.cjs |
| 3903a8cc2 | 2026-11-19 | Anchored line offset saved with the game's profile: while the line sits on the game's own place the box posit… | core/game-profile, core/game-style +4 | 3903a8cc2 | 例子 text-place-sliders.test.cjs |
| 567b1a475 | 2026-11-19 | In anchored placement the box position sliders (文本框左边距/上边距) move the line from the game's own place by their … | web/reader/modules/text-place | 567b1a475 | 例子 text-place-sliders.test.cjs |
| d7de072ce | 2026-11-19 | Alt+T menu: keyboard focus is a soft warm-gold hairline with a faint glow instead of a bright orange box (mou… | web/reader/modules/controls-b | d7de072ce | 无 |
| 547631a59 | 2026-11-19 | The translation under a placed line keeps the user's size and goes on below the game window while the monitor… | native/GalWindowBridge, web/reader/modules/text-place | 547631a59 | 例子 text-place-dom.test.cjs, text-place-workarea.test.cjs |
| 9b1528d0c | 2026-11-19 | Undo the step-back of 632b6819: hiding is never changed for a TextRender game without character boxes (steppi… | core/hook-native | 9b1528d0c | 例子 krkr-late-attach.test.cjs |
| 319d323a1 | 2026-11-19 | A KiriKiri game started before MeguLit that gives five dialogue lines without one character record is told on… | core/hook-native, services/runtime | 319d323a1 | 例子 krkr-late-attach.test.cjs |
| 4b34bcc4b | 2026-11-19 | OCR read lines: the periodic scan never uses PrintWindow; ocrReadLines can be turned off | core/game-style, native/GameCapture +1 | 4b34bcc4b | 例子 ocr-read-lines.test.cjs |
| da59b01c0 | 2026-11-19 | Layer-4 canary counts only a crash in play; an off record of another build is tried once more | native/GpuHideLayer, native/megulithook/main +2 | da59b01c0 | 例子 crash-witness.test.cjs |
| 3c5118d95 | 2026-11-19 | Crash witness in every game; ScnCapture's message hook runs guarded (0xC000041D in 千恋＊万花) | native/GpuHideLayer, native/HookBridge +5 | 3c5118d95 | 例子 crash-witness.test.cjs |
| b39c417a8 | 2026-11-19 | The reader window never shows a system frame: the chrome guard lives in the process that owns the window | desktop/src/main, desktop/src/window_chrome +3 | b39c417a8 | 例子 window-chrome.test.cjs |
| bb6aa7c30 | 2026-11-19 | Fit: the Japanese never shrinks or moves for its translation; the translation is made smaller once for a sent… | web/reader/modules/game-fit | bb6aa7c30 | 例子 fit-anchor-stable.test.cjs |
| 801048258 | 2026-11-19 | Calibration that never finds the original ends after four misses in all, so the Alt+T menu stops blinking | core/game-style-sync | 801048258 | 例子 calibration-no-flicker.test.cjs |
| 904d6e7e8 | 2026-11-19 | A line arriving while the engine's text window is hidden only for a moment (a sprite change) is dialogue: lin… | core/hook-native | 904d6e7e8 | 例子 island-relayout-log.test.cjs |
| 7aa55aee9 | 2026-11-19 | The game's LOG is told by evidence, not by any repeat: earlier lines read lately arriving while the story has… | core/hook-native | 7aa55aee9 | 例子 island-relayout-log.test.cjs |
| 994ea7702 | 2026-11-19 | The remembered game is its full program path: a bind saves gameExecutable and the bridge auto-binds a remembe… | core/gal-native, core/game-style +5 | 994ea7702 | 例子 autobind-path.test.cjs, bind-hotkey.test.cjs |
| 35e457a9e | 2026-11-19 | A label on the selected stream no longer switches a writable embed off for good, and a short all-hiragana pie… | native/EmbedTextPolicy, native/HookBridge | 35e457a9e | 例子 bgi-label-embed.test.cjs |
| #114 | 2026-11-19 | A line held while the dialogue box is gone is judged by why it is gone: only evidence (text window hidden, bo… | web/reader/modules/hook-reader | b4b959495 | 例子 settings-skip-noise.test.cjs, issues-112-114.test.cjs |
| e6b85c854 | 2026-11-19 | A text hook is freed only after no thread can still return into it (死に逝く君、館に芽吹く憎悪 exited with 0xC000041D at o… | native/megulithook/texthook | e6b85c854 | 例子 hook-remove-quiet.test.cjs |
| fc80e2bfd | 2026-11-19 | KiriKiri glyph colour: sampled again as the sentence fills in, dark outline never taken for the fill, sampler… | — | fc80e2bfd | 无 |
| 782ae48b2 | 2026-11-19 | A line is drawn once: ruby base/reading copies and redraws fold into one sentence (readings to the ruby), the… | core/hook-native, core/line-once +4 | 782ae48b2 | 属性 prop-line-once.test.cjs |
| c6dd753b3 | 2026-11-19 | KiriKiri TextRender lines carry the colour their glyphs are drawn in, so MeguLit follows read yellow to unrea… | core/overlay-placement, core/text-paths +2 | c6dd753b3 | 例子 e980-dialogue-hide-scope.test.cjs, textrender-drawn-color.test.cjs |
| 4e2bd3f82 | 2026-11-19 | KiriKiri TextRender: a renderer bound to no layer hides only the message layer KAG writes to (the ownership c… | — | 4e2bd3f82 | 例子 e980-dialogue-hide-scope.test.cjs |
| f729e2222 | 2026-11-19 | 探针：剧本归档头全零报 incomplete-file；unsupported 的读取器显示自己的错误码 | services/adapter-probe-core | f729e2222 | 例子 probe-routing.test.cjs |
| #324 | 2026-11-19 | 探针：没有任何对白的读取结果不算读到（#324 otomeki 加密 xp3 误判 not-japanese）；上报 tried/needs/budget | services/adapter-probe-core, services/adapter-sample | a17016ee3 | 例子 probe-routing.test.cjs |
| c1dfc63fe | 2026-11-19 | 探针：HyPack(Kogado) 读取器、AdvHD 新版 ARC(.ws2)；探针里 GARbro 已装就同步解包，没装报 needs-garbro | services/adapter-probe-core, services/engine-fingerprint +5 | c1dfc63fe | 例子 probe-packs-s5.test.cjs |
| #299 | 2026-11-19 | A layer-4 page never located (gh=0, asleep, no places) is no word on the text window: it hid the reader 0.1 s… | core/hook-native | f779042e1 | 例子 gpu-page-unlocated.test.cjs, altt-menu-only.test.cjs |
| #376 | 2026-11-19 | A Steam folder (steam_api beside the program) is never started through the Japanese-environment helper: resto… | core/locale-emulator, services/bridge +2 | b54b982e6 | 例子 steam-no-locale-helper.test.cjs |
| #338 | 2026-11-19 | Layer-4 crash canary counts only system exception codes: a game ending with 0xCFFFFFFF (STEINS;GATE 0) turned… | native/GpuHideLayer | 29989feef | 例子 hide-gpu.test.cjs, crash-witness.test.cjs |
| 0190440ba | 2026-11-19 | Add headless frame replay for the subtitle flow and fix the translation fade restart | web/reader/reader | 0190440ba | 例子 subtitle-flow.test.cjs |
| ee038c131 | 2026-11-17 | fix(library): preserve merged installs and saved scene pictures | services/library-dedupe, services/library +1 | ee038c131 | 例子 library-dedupe.test.cjs |
| b52da1b82 | 2026-11-17 | fix(anki): recover pending ratings on explicit reload | services/anki-review, services/bridge | b52da1b82 | 例子 anki-rating-recovery.test.cjs, anki-review.test.cjs |
| ced90efd2 | 2026-11-16 | fix(backup): preserve saved sentence pictures and voice | services/backup | ced90efd2 | 例子 backup-media.test.cjs |
| 416b2c632 | 2026-11-16 | fix: scope original-text hiding to confirmed dialogue | native/GpuHideLayer, native/HookBridge +7 | 416b2c632 | 例子 e667-glyph-hide.test.cjs, e980-dialogue-hide-scope.test.cjs 等 4 个 |
| 5a2ac767f | 2026-11-16 | fix: discard stale dialogue evidence across focus and reader menus | core/gal-native, core/immersion +3 | 5a2ac767f | 例子 altt-focus-replay.test.cjs |
| c1b5127de | 2026-11-16 | Anchored layout: the translation stays above the game's own bar (shrinks, never lower; the Japanese keeps its… | web/reader/modules/text-place | c1b5127de | 例子 text-place-dom.test.cjs |
| 18b347e22 | 2026-11-16 | Placement survives a focus change (a repaint of the placed line no longer releases it, which hid MeguLit's te… | core/overlay-placement, web/reader/modules/text-place | 18b347e22 | 例子 overlay-placement.test.cjs, text-place-dom.test.cjs |
| 66c95bd37 | 2026-11-16 | Repeat undo keeps repeated stretches inside a sentence (今日も明日も明後日も lost 日も明 on a stream learned as drawing tw… | core/repeat-normalizer, web/reader/modules/text-place | 66c95bd37 | 属性 prop-line-once.test.cjs |
| 79e060005 | 2026-11-16 | In-place translation: hard bottom limit 1.5 Japanese rows above the client bottom (never over a SAVE/LOAD bar… | web/reader/modules/text-place | 79e060005 | 例子 text-place-dom.test.cjs |
| a28f7be26 | 2026-11-16 | In-place text: characters aligned by longest common subsequence (repeated stretches like 日も明 and long runs of… | web/reader/modules/text-place | a28f7be26 | 例子 text-place-dom.test.cjs |
| #299 | 2026-11-16 | #299 Alt+T menu no longer vanishes as it opens: an open menu keeps the reading layer up before its hit region… | native/GalWindowBridge | 8dc331a8e | 例子 altt-menu-only.test.cjs, gpu-page-unlocated.test.cjs |
| cde1bfe40 | 2026-11-16 | Dashes: one thin line, never the glyph under it (a game style's fill/outline outranked the dash rule; pinned … | web/reader/modules/text-place | cde1bfe40 | 例子 text-place-dom.test.cjs |
| 95962d8e0 | 2026-11-16 | Japanese is never auto-sized any more (game fit scales the translation only); in-place translation: one size … | web/reader/modules/game-fit, web/reader/modules/text-place | 95962d8e0 | 例子 e542-page-fit.test.cjs, text-place-dom.test.cjs |
| ca8cba8ca | 2026-11-16 | In-place translation: one size from the Japanese glyphs (no small-then-large), kept inside the text box (wide… | web/reader/modules/text-place | ca8cba8ca | 例子 text-place-dom.test.cjs |
| 48e2df723 | 2026-11-16 | Alt+T: closing the menu hands the page the host's own settings instead of the snapshot taken when the menu op… | services/reader | 48e2df723 | 例子 altt-menu-only.test.cjs |
| 837c967b9 | 2026-11-16 | Engine markup (KiriKiri %x…; with arguments, RPG Maker escapes, rich text and KAG inline tags) is stripped in… | core/hook-native, core/language-tracks | 837c967b9 | 例子 engine-markup.test.cjs |
| b6ea40f26 | 2026-11-16 | 通用兜底：剧本无日文时不隐藏游戏原文（FSN 汉化版全空白）；游戏未确认隐藏前不在猜测位置叠画日文（WHITE ALBUM 双重错位） | core/hook-native, core/overlay-placement | b6ea40f26 | 例子 never-hidden-blank.test.cjs |
| 0dcd508a2 | 2026-11-16 | 1.4.15 regressions: a restarted game's first line is no longer taken for a LOG replay (沙耶の唄 first line missin… | core/double-line, core/hook-native | 0dcd508a2 | 例子 e408-double-line.test.cjs |
| 60e266e8c | 2026-11-16 | 适配探针：文档文件不算剧本/封包；CMVS CPZ5/6 打不开报自己的版本（CMVS_CPZ6_KEY → decrypt-failed）；unsupported 的引擎写进 engines 列表 | services/adapter-probe-core, services/engine-fingerprint +1 | 60e266e8c | 例子 cmvs-cpz7.test.cjs, engine-fingerprint.test.cjs |
| c8f72cf2e | 2026-11-16 | Alt+T only toggles the menu: closing it no longer reverts the embed | core/gal-native, native/GalWindowBridge +4 | c8f72cf2e | 例子 altt-menu-only.test.cjs |
| c16f83e39 | 2026-11-16 | In-place text: the translation never goes above the Japanese | web/reader/modules/text-place | c16f83e39 | 例子 text-place-dom.test.cjs |
| d067c21b1 | 2026-11-16 | Reader never puts a plate behind text: when the game still draws its own line, it keeps its Japanese and the … | web/reader/modules/text-place | d067c21b1 | 例子 page-elsewhere.test.cjs, saya-garble.test.cjs |
| 2a0a4d643 | 2026-11-16 | Fix probe worker send (title was out of scope in probeOne); register Enigma Virtual Box fingerprint for evbox… | services/adapter-probe, services/original-engines/registry | 2a0a4d643 | 无 |
| 25d8ea6d0 | 2026-11-16 | Remove a stray regression output file | MeguLit-Workprobe-triageregressaoi | 25d8ea6d0 | 无 |
| efd77b62c | 2026-11-16 | Relay: a probe from a newer app release replaces the stored one and reopens its closed issue while the game s… | relay/src/adapters | efd77b62c | 无 |
| 07aa06830 | 2026-11-16 | CMVS: ASCII dialogue of an English release is text, not anchors; probe judges a correctly read English build … | services/adapter-probe-core, services/original-engines/cmvs | 07aa06830 | 例子 cmvs-cpz7.test.cjs |
| 551423014 | 2026-11-16 | probe: build cx caches in the probe so cx KiriKiri games stop reporting decrypt-failed | services/adapter-probe-core, services/original-engines/scenes | 551423014 | 例子 probe-cx-sync.test.cjs |
| 25a2764da | 2026-11-16 | 看板网点改白配红，去掉所有红青错位 | relay/src/dashboard | 25a2764da | 无 |
| 32e9ed459 | 2026-11-16 | 看板 logo 换成纯代码 M 字标（黑块白字红斜切+红青错位）；今日活跃按北京时间零点算 | relay/src/dashboard, relay/src/probe-stats | 32e9ed459 | 无 |
| e9ca6950a | 2026-11-16 | 看板 logo 换成纯 SVG 矢量骷髅：尖角红眼、白色裂痕、红青错位残影 | relay/src/dashboard | e9ca6950a | 无 |
| cf68aaae9 | 2026-11-16 | 看板改成 DedSec 街头黑客海报风：白色反色大标题条、Anton 粗压缩大数字+红青错位、红色马克笔高亮、贴纸胶带、半调网点+颗粒、像素字标签、周期切片故障、WE ARE IN 开场 | relay/src/dashboard | cf68aaae9 | 无 |
| 37a2a6a9f | 2026-11-16 | runtime-harvest test: report where a leak sits (path, decoding, nearby code units) | — | 37a2a6a9f | 例子 runtime-harvest.test.cjs |
| 76f0b831d | 2026-11-16 | validation: dialog hidden button test from fix/dialog-hidden-button (same fix landed via fix/upload-dead-btn) | — | 76f0b831d | 例子 dialog-hidden-button.test.cjs |
| 0eedd4a7d | 2026-11-16 | A DRM launcher MeguLit started is ended when that start fails, and hidden copies left by an earlier start are… | services/bridge, services/launcher-cleanup | 0eedd4a7d | 例子 launcher-cleanup.test.cjs |
| bbab200eb | 2026-11-15 | In-place text never drops the Japanese: an unarmed layer-4 page is only the window state (a line hidden by wr… | core/gal-native, core/overlay-placement +1 | bbab200eb | 例子 page-elsewhere.test.cjs, saya-garble.test.cjs |
| 91caf5660 | 2026-11-15 | Anki review: a piece of a voiced line plays the whole line's game CV instead of a synthesized sentence; a syn… | core/anki-media-cache, services/anki-media +7 | 91caf5660 | 例子 saved-line-voice.test.cjs |
| bba8b791d | 2026-11-15 | The stream the engine marks as the displayed dialogue (role 1) is never left for an unmarked context of the s… | native/HookBridge | bba8b791d | 例子 glyph-dots.test.cjs |
| deb8257f4 | 2026-11-15 | Topmost guard self-test judged inside a 2 s window (50 ms polls, pumping) instead of on one sample / a fixed … | native/GalWindowBridge, native/TopmostGuard | deb8257f4 | 无 |
| E600 | 2026-11-15 | E600 game page launch warning: one short line with a warning mark and a 日文原版恢复 link that opens this game's re… | web/game-detail, web/icons +2 | 43e26b32a | 例子 adapter-probe-language.test.cjs |
| ce58f77a7 | 2026-11-15 | A clip recorded from the game sound is never kept or played for a line the script leaves unvoiced or for a pi… | services/anki-review, services/bridge +4 | ce58f77a7 | 例子 saved-line-voice.test.cjs, voice-trim.test.cjs |
| 7c1e8ed62 | 2026-11-15 | Topmost guard self-test: stand-in windows are shown already at the bottom of the z-order (off screen, no acti… | native/TopmostGuard | 7c1e8ed62 | 无 |
| e5be7a5e2 | 2026-11-15 | MeguLit's layers never hold the top of the user's desktop: a foreground / minimise WinEvent hook (TopmostGuar… | native/Build-GalWindowBridge, native/GalWindowBridge +4 | e5be7a5e2 | 例子 topmost-guard.test.cjs |
| bb7ff6347 | 2026-11-15 | Dashes: one rule for every path (reader box, flow page, in-place): a stroke across the token's whole box at m… | web/reader/modules/text-place | bb7ff6347 | 例子 dash-stroke.test.cjs |
| E598 | 2026-11-15 | E598 (user's Steam The Shell Part I went black at boot after the automatic switch wrote TheShell.pfs.061): Ar… | core/artemis-language, core/japanese-auto +2 | 33bd6d21e | 例子 japanese-auto.test.cjs |
| E609 | 2026-11-15 | E609 a selected stream that never carries dialogue is left for the stream that does; a second setter repeatin… | core/hook-native, native/HookBridge | ab9dfd1bc | 例子 foreign-source.test.cjs, unity-dialogue-rival.test.cjs |
| E597 | 2026-11-15 | E597 a checkbox hidden behind a drawn switch (.review-switch) no longer gets the global checkbox skin: in 日文原… | web/controls-b, web/grimoire-controls | 201a9362d | 无 |
| 8891e5157 | 2026-11-15 | Steam direct start: companion launches use the steam_appid.txt shadow; exit 53 waits for Steam instead of fai… | services/bridge, services/steam-restart +1 | 8891e5157 | 例子 steam-restart.test.cjs |
| E595 | 2026-11-15 | E595 a Chinese patch over the Japanese release in one folder (死に逝く君、館に芽吹く憎悪 汉化硬盘版: unsigned patch.xp3 over si… | core/japanese-auto, core/japanese-import-original +5 | c0a806db4 | 例子 overlay-patch.test.cjs |
| 989569d4e | 2026-11-15 | Overlay placement never draws at the corner or outside the game: zero / stacked / off-client boxes are not pl… | core/overlay-placement, web/reader/modules/text-place | 989569d4e | 例子 overlay-placement.test.cjs, text-place-dom.test.cjs |
| 0beb3b8c3 | 2026-11-15 | Silent hot updates: a fitting small package downloads, verifies and applies with no card once the user is idl… | services/bridge, services/hot-update +5 | 0beb3b8c3 | 例子 silent-hot-update.test.cjs |
| c8dd3b9c3 | 2026-11-15 | Page model: no per-line screen check (it stalled the place messages up to 2 s mid-sentence); blanks-have-glyp… | core/hook-control, native/GpuHideLayer +4 | c8dd3b9c3 | 无 |
| 0d757eff9 | 2026-11-15 | In-place drawing: the fit-to-client pass stays out (it switched the translation's height limit every frame: t… | web/reader/modules/game-fit, web/reader/modules/text-place | 0d757eff9 | 无 |
| d78b88b49 | 2026-11-15 | P0: never draw the OCR cover (maskAssist) when the original is still visible | core/hook-control | d78b88b49 | 无 |
| 65be7685a | 2026-11-15 | Layer 4 stays armed for games the font layer cannot blank; it is armed in in-place mode; per-game calibration… | core/hook-native, native/EmbedTextPolicy +4 | 65be7685a | 无 |
| c70f4749d | 2026-11-15 | Saya live test fixes: fresh line sheets hidden anywhere on the page, $ before half-width kana is text, script… | core/gal-native, core/hook-native +1 | c70f4749d | 例子 art-text.test.cjs, hide-gpu.test.cjs |
| 2a3990c20 | 2026-11-15 | 首页月历：每一天自带网格行列，修复 2、3 日溢出到多余列导致整月错开一天；加 4 个时区 × 6 个时刻的回归测试 | web/home-tv | 2a3990c20 | 例子 home-month-calendar.test.cjs |
| be3822a8c | 2026-11-15 | Saya: the game's noise lines are script text on a readable stream; same-hook aux lines never go to art; in-pl… | core/hook-native, core/overlay-placement +3 | be3822a8c | 例子 hide-gpu.test.cjs, saya-garble.test.cjs |
| 16ab8398d | 2026-11-15 | Tabs: selected tab carries a plain red underline instead of the gold diamond (detail, settings, daily, histor… | web/controls-b, web/grimoire-controls | 16ab8398d | 无 |
| 87e69b0a9 | 2026-11-15 | Launch button: progress fills the plate itself and follows the real launch stages (launch_progress); failed l… | services/bridge, web/app +1 | 87e69b0a9 | 例子 launch-plate.test.cjs |
| 72e7cdb7d | 2026-11-15 | Game detail: same header geometry for every game (fixed 3:4 card, two-line title box that shrinks long titles… | web/game-detail, web/judge-r2 | 72e7cdb7d | 无 |
| 1113bd702 | 2026-11-15 | 关联单词 / 学习 › 单词: click to switch, rows never shift, wheel scrolls the list | web/detail-collect | 1113bd702 | 例子 study-words.test.cjs |
| 8579f7e8c | 2026-11-15 | Saya garble: never write, hide, translate or select unreadable text; reader steps aside | core/hook-native, core/overlay-placement +7 | 8579f7e8c | 例子 hide-gpu.test.cjs, saya-garble.test.cjs 等 3 个 |
| f01a32e12 | 2026-11-15 | Card maker: decode save CGs in a low-priority background pool, never block the poll | services/card-image, services/card-wall +2 | f01a32e12 | 例子 card-wall.test.cjs |
| c96eb5857 | 2026-11-15 | Game detail: the status note under 'last played' gets its own grid row, so a missing-game note no longer over… | web/judge-r2 | c96eb5857 | 无 |
| E417 | 2026-11-15 | Validation green: hook stream list keeps syncEmbedMode first (E417), library search fades the rails through b… | Release, core/hook-native +2 | c1b14f212 | 例子 woh-embed.test.cjs, e417-old-bgi-hide.test.cjs 等 3 个 |
| beec47694 | 2026-11-15 | 游戏库多轨：修复远景封面重生后被立刻绕回顶部、每帧随机换位的死循环（高频抖动） | web/library-drift | beec47694 | 无 |
| 095717cf8 | 2026-11-15 | relay: drop インサイド news source (from fix/home-restore) | relay/src/daily | 095717cf8 | 无 |
| bc00854f2 | 2026-11-15 | 游戏库：修复无限墙搜索进出过渡（动画误指向隐藏的选择角标）；取消搜索时封面直接滑回墙上原位，进入搜索时匹配的封面原地滑上轨道 | web/app | bc00854f2 | 无 |
| e9508786a | 2026-11-15 | 定位标记只给不缓存字形的引擎：RasterVerdict 按句统计重复字是否重新光栅化（≥10 次机会、≥90%、未见缓存），缓存引擎不打标记并报 marks-off；两句窗口从判定完成后开始；match 自测覆盖缓存… | core/hook-native, native/HookBridge +3 | e9508786a | 例子 glyph-locate.test.cjs |
| 3699c2287 | 2026-11-15 | Overlay placement: option boxes from glyph extra lines feed the choice overlay instead of the OCR locate | core/gal-native, core/overlay-placement | 3699c2287 | 例子 overlay-placement.test.cjs |
| 9fd59818e | 2026-11-15 | 首页：台词列与封面分开、去序号、去重复括号、标题断行、选中卡不越线 | web/home-tv | 9fd59818e | 无 |
| E591 | 2026-11-14 | E591 Artemis multi-language builds switch to Japanese text: one added archive <base>.pfs.NNN after the game's… | core/artemis-language, core/japanese-auto +1 | 28d41072d | 例子 japanese-auto.test.cjs, e585-engine-readers-e.test.cjs 等 3 个 |
| E590 | 2026-11-14 | E590 automatic Japanese: localized builds with Japanese data switch by themselves (own setting first, redirec… | core/japanese-auto, core/japanese-restore +4 | d3abaaed6 | 例子 japanese-auto.test.cjs |
| 228ee5d33 | 2026-11-14 | conv 来源：只由合成器确认（CONV ok/off），千恋实测是误判；Danganronpa 引擎级 hook 需求 | native/fontprobe/FontProbe | 228ee5d33 | 无 |
| aa8b36ea9 | 2026-11-14 | Steam 直启：合成器模式下 Steam 游戏走 MeguLitLaunch（SteamAppId；无 steam_appid.txt 时用同卷硬链接影子 + steam_appid.txt，游戏目录不写），点阵字体… | core/text-paths-launch, core/text-paths-unity +3 | aa8b36ea9 | 例子 glyph-dots-launch.test.cjs, text-paths.test.cjs |
| 48d037a8e | 2026-11-14 | Text marks follow the compositor heartbeat: the player never sees 「・」 | native/GpuHideLayer, native/HookBridge +1 | 48d037a8e | 例子 hide-gpu.test.cjs |
| acfde7d26 | 2026-11-14 | 字形打点：合成器心跳闸门——只在 MeguLitCompositorBeat 显示中且 1 s 内新鲜时出点（未见心跳时 20 s 宽限），否则立即恢复真字形并上报 needs-relaunch/paused/live… | native/fontprobe/FontProbe, native/fontprobe/selftest/dothost | acfde7d26 | 例子 glyph-dots.test.cjs |
| 7c94046df | 2026-11-14 | 文字架构：源头打点字体 MeguLitFontDot（TrueType/CFF 原地把字形换成点，尺寸不变；读文件与内存两路）；实机 夏末盛开的花（Ren'Py）对白变成逐字点 | native/fontdot/FontDot, native/fontdot/FontDotPatch +2 | 7c94046df | 例子 text-paths.test.cjs |
| 0ac56a8db | 2026-11-14 | ISLAND（汉化补丁版）恢复：流把同一行再推一遍（原文或两遍）时当作同一行；①先于行到达的点记录先缓存；画面静止时新行数据到达后对上一帧重查；学颜色只看点状平台、整帧学（带①字数）、动画背景/静止画面/颜色失效按时间… | core/hook-native, native/compositor/Compositor +2 | 0ac56a8db | 无 |
| 455c9f445 | 2026-11-14 | 启动器换窗口：合成器发现窗口关闭即重新绑定同进程的新窗口；崩溃金丝雀只认异常退出码（0xC0000000–0xCFFFFFFF），强制结束（0xFFFFFFFF/1）不再把第 4 层和文字路径关掉，自测补上；③ 影子目… | core/compositor-host, core/gal-native +3 | 455c9f445 | 无 |
| 920df148e | 2026-11-14 | 素晴らしき日々（BGI）跑通：盲打点（k=b，行到后对应到字）送进合成器；按实测点距把引擎大字号光栅的度量缩放到画面；学颜色只认孤立点、参考①报的字数（避开闪烁的等待光标），点数暴涨或长期过少时重新学 | core/compositor-host, core/gal-native +3 | 920df148e | 例子 capture-compositor.test.cjs |
| 39f136d99 | 2026-11-14 | 文字合成器接管游戏文字：合成器运行时阅读器浮层对白与选项菜单全部关闭；卡在半截的行（字形缓存留下的真字）不再交还浮层，已成点的字照画、按显示完毕处理 | core/compositor-host, core/gal-native +2 | 39f136d99 | 例子 capture-compositor.test.cjs |
| 2cebbd3c0 | 2026-11-14 | 字体探针：字形索引的光栅化也计入对白字体排名；一次性上报 GetGlyphOutline 调用构成（字符/索引/度量） | native/fontprobe/FontProbe | 2cebbd3c0 | 无 |
| ccf5bcf89 | 2026-11-14 | 隐藏第 4 层：每次 draw 用设备 Get* 刷新状态（注入前设好的顶点声明/缓冲也算）；挂 D3D9Ex 的 Present/PresentEx；每个槽位最多 8 个目标；实机 Danganronpa（D3D9E… | native/gpuhide/GpuHide | ccf5bcf89 | 无 |
| 11e567b50 | 2026-11-14 | 崩溃金丝雀的文件逻辑拆成可测函数，并进 HookBridge --self-test：布防、正常退出、普通非零退出不算崩溃、0xC0000005 后拒绝加载、重置后恢复 | native/GpuHideLayer, native/HookBridge | 11e567b50 | 例子 hide-gpu.test.cjs |
| 7fcc7bf51 | 2026-11-14 | 隐藏第 4 层崩溃金丝雀：按游戏版本 data/gpu-hide/<exe>-<size>.json，加载前布防、桥等游戏结束；异常退出码（0xC0000000 起）即对该游戏关闭第 4 层，之后启动不再注入；GpuC… | native/GpuHideLayer | 7fcc7bf51 | 例子 hide-gpu.test.cjs |
| e07ceed6e | 2026-11-14 | 隐藏第 4 层：顶点声明+顶点着色器（MAGES 图集）、多页图集合并计数、窄字不误合并；只用系统 d3d9 建假设备（修 WA2 崩溃） | native/gpuhide/GlyphQuads, native/gpuhide/GpuHide +2 | e07ceed6e | 例子 hide-gpu.test.cjs |
| e781899a4 | 2026-11-14 | 文字架构③ KiriKiri：实机 ファタモルガーナの館 跑通；按字统计隐藏（换开关后字形仍是透明的）、空白不出框、状态里带 chars 计数 | — | e781899a4 | 例子 text-paths.test.cjs |
| 2b7e504d1 | 2026-11-14 | 字形打点：点模式下推送对白行时立即上报 ToMe_GLYPHDOT line（先于任何点，②可预知点数） | native/fontprobe/FontProbe | 2b7e504d1 | 无 |
| E578 | 2026-11-14 | E578 live beta39 (ダストマニア, off screen): a switched-on read-only stream no longer waits ~1 s per character | native/megulithook/MeguLitGdiHide, native/megulithook/embed_util +1 | 5e35f980b | 例子 e578-bruns-gdi-hide.test.cjs, e578-art-menu-scene.test.cjs 等 4 个 |
| b549bdc9d | 2026-11-14 | 文字架构③：Ren'Py/KiriKiri/网页引擎自己隐藏当前句并报告每个字的位置（ToMe_CHARS），崩溃金丝雀 | core/hook-native, core/text-paths-web +8 | b549bdc9d | 例子 renpy-page.test.cjs, text-paths.test.cjs |
| c7ed1c4d4 | 2026-11-14 | 合并 beta 后对齐 feat/example-furigana：「怎么接」的例句、公式例和你读过的台词改走共享注音渲染（exAttr，跟随假名注音开关），删掉重复的 grammar_ruby / grammar-r… | core/grammar-ruby, services/bluebook +5 | c7ed1c4d4 | 例子 grammar-howto.test.cjs, learning-level.test.cjs |
| E667 | 2026-11-14 | 所有随包 native 二进制由 Build.ps1/CI 构建并自测，比源码旧就不能发布（E667） | Build, Release +3 | 0f2f064af | 例子 e667-glyph-hide.test.cjs |
| 988126809 | 2026-11-14 | Reader overlay never turns into a blue "MeguLit tools" ghost frame | desktop/src/main, desktop/src/window_policy +2 | 988126809 | 例子 no-ghost-windows.test.cjs |
| c6a28d76c | 2026-11-14 | 学习页修复：词典首页不再把释义预读记成查词、布局不跳；清空搜索回到首页；点常查词直接开详情；朗读命中缓存不等语音引擎；句子条单卡隐藏箭头；统计日历说明复位 | core/speech, services/runtime +5 | c6a28d76c | 例子 learn-pages.test.cjs |
| 1662e73ed | 2026-11-14 | 语法页 stage 点击修复：点 stage 后该阶段课程直接在它那一行下面展开（之前五列网格把课程列表挤到一屏外，看起来点了没反应），下一课/开始这一课跟着切到所选阶段的第一节未学课；去掉 700ms 强制回滚滚动条… | web/grammar, web/unify | 1662e73ed | 例子 grammar-stages.test.cjs |
| 1da2fd2ac | 2026-11-14 | 首页手牌：抽到手牌外的卡时场牌收回手牌落点偏 5-6px——收牌落点改为测量一张隐藏的同款手牌（同类名、扇面最终 transform、无动画）的盒子，不再按「手牌盒子原点+版面点」推算：手牌绕 transform-or… | web/home-hand | 1da2fd2ac | 例子 home-hand-landing.test.cjs |
| 554146a53 | 2026-11-14 | 学习页修复：复习 HUD 的字体选择器在未挂到文档时找不到 datalist 导致整页「载入失败」 | web/app, web/select-control | 554146a53 | 例子 web-packaged-modules.test.cjs |
| E578 | 2026-11-14 | E578 BRUNS (ダストマニア・グロテスク) game text not hidden: generic GDI hide. The Bruns hook (std::wstring::push_back, pe… | native/HookBridge, native/megulithook/MeguLitGdiHide +4 | c78f38a29 | 例子 e578-bruns-gdi-hide.test.cjs, e578-art-menu-scene.test.cjs 等 4 个 |
| dbe47d9b1 | 2026-11-14 | Fix 日文原版与语言环境 dialog: responsive buttons, Chinese launcher exe, shared Japanese check | core/hook-native, services/bridge +6 | dbe47d9b1 | 例子 jp-original-dialog.test.cjs |
| 8f4e992f2 | 2026-11-14 | Hook text: judge each stream as Shift-JIS or Shift-JIS-read-as-GBK and lock it; never draw an unreadable line | core/hook-native, core/text-sanity +1 | 8f4e992f2 | 例子 garbage-translation.test.cjs |
| ddb9720d8 | 2026-11-14 | Garbage source and translator meta replies never reach the screen; reading layer stays above the game only | core/art-filter, core/hook-native +3 | ddb9720d8 | 例子 garbage-translation.test.cjs |
| fd1c402dc | 2026-11-14 | 卡面墙：修制卡入套交接时闪空一下：飞行卡停在卡套口等墙上的卡在原位出现后才移走（墙发 megulit:cards-handoff，飞行卡同帧移除，3 秒兜底），墙读状态比飞行慢时不再空几帧 | web/card-maker, web/card-wall | fd1c402dc | 无 |
| a489cf02b | 2026-11-14 | 卡面墙：制卡到入套的过渡连成一个动作：制卡器的飞行卡直接落到卡套口正上方（墙上插卡开始的位置），落地那一刻墙上的卡在同一位置接手，继续按下、滑进卡套，不再先消失再从上方重新出现 | web/card-maker, web/card-wall | a489cf02b | 无 |
| 8ae940872 | 2026-11-14 | 卡面墙：镭射检视修正：彩虹改为柔和的连续循环带、移动速度减半、只在跟随倾斜的光斑里显现、强度降低，转动时不再出现硬边色块和整卡偏色 | web/card-maker, web/card-wall | 8ae940872 | 无 |
| 57e8b2a37 | 2026-11-14 | 卡面墙：抽出后不再铺全屏书桌，改成一块带透视和厚度的天鹅绒桌垫（细金边、绒面光泽、落地阴影），去掉陈设、法阵和全屏台面；闪卡收敛成 maimai PRiSM DX Pass 式的细碎冰面：碎片加密到 26×36、碎面用… | web/card-maker, web/card-wall | 57e8b2a37 | 例子 card-maker.test.cjs |
| d1395440d | 2026-11-14 | 卡面墙打磨：检视里抽卡/放卡改成无极惯性拖动（不再用按钮）：卡在卡套里只能沿套滑动、前 14px 被塑料夹住，卡底边离开卡口就自由跟手，松手按手速带惯性滑行并停在窗口内，拖到卡口上方松手就入套；抽卡时镜头拉远到毛毡工作… | web/card-maker, web/card-wall | d1395440d | 例子 card-wall-eject.test.cjs, card-wall-page.test.cjs 等 3 个 |
| E605 | 2026-11-14 | 二轮查重与合流修复（E605）：41 个读取器各自 new TextDecoder('shift_jis') 和手写的定长档名截 NUL 解码收进 kit.SJIS / kit.cname，archive-scan 的… | services/original-engines/advhd, services/original-engines/alicesoft +40 | f3594e4c7 | 例子 e573-engine-kit.test.cjs |
| E602 | 2026-11-14 | ShiinaRio 加密 WARC 1.2–1.7 原生解密（E602）：移植 GARbro WarcEncryption.cs 的 Decoder（DecryptIndex / Decrypt / Encrypt /… | services/adapter-packs, services/original-engines/shiinario-acos +6 | cc9f930ce | 例子 e602-warc-decrypt.test.cjs |
| E580 | 2026-11-14 | 查重第四、五批（E580）：剧本读取器以外的引擎格式代码也合并——字体扫描改用 Ren'Py 读取器的 pickle / RPA / rpyc 分段（删掉整套复制）；Siglus .dbs 解压改用 kit.lzDis… | core/engine-font-scan, core/japanese-restore +13 | a53fd3522 | 属性 prop-pack-readers.test.cjs |
| E599 | 2026-11-14 | 探针样本改成脱敏后 gzip 压缩整段上传（E599 补）：脚本整份（≤16MB）、封包整份或头尾各 8MB，按压缩后大小设上限（每样本 2MB，超了窗口缩到 1/4 重取；整包 8MB），本机每游戏最多读 64MB/… | services/adapter-sample, services/desensitize +2 | 8d6d3a7ab | 例子 adapter-pipeline.test.cjs, adapter-sample-compress.test.cjs 等 4 个 |
| E596 | 2026-11-14 | 运行时读取游戏结构（E596–E599）：玩家玩着的游戏已经把自己的封包解开了，开启后（默认关，可按游戏关）在绑定后 4 分钟只读地读一次内存——native/RuntimeHarvest.exe 只拿查询/读取/等待… | Build, Release +15 | 71ae3c4f8 | 例子 runtime-harvest.test.cjs, adapter-sample-compress.test.cjs 等 5 个 |
| E570 | 2026-11-14 | 引擎补缺组 1：System-NNN（spt 按 dword 异或解密，PRINT/SELECT 按命令顺序出行，依据公开的引擎源码）；codeX RScript 即 Liar-soft 引擎（.xfl 归档可嵌套 +… | core/library, services/original-engines/ast +4 | db662ce1b | 例子 e570-engine-readers-a.test.cjs |
| 08e4de868 | 2026-11-13 | 首页：抽卡得来的场牌在点手牌时用飞行甩出桌面，不再凭空消失造成场上空一下；窗口矮时场牌按手牌上方的空间缩小，不再被推出顶部裁掉；抽卡用的牌堆跟着场牌位置走；补测试 | web/home-hand, web/home-tv | 08e4de868 | 例子 home-flights.test.cjs |
| 9d1f6ea1d | 2026-11-13 | 首页场牌位置修正：居中改为测量场牌的静止盒子（不受抽卡发牌动画影响，之前抽卡时测到动画中的位置导致场牌在两个位置间跳），并比手牌中心略偏左；收回手牌不再闪：手牌显隐去掉 0.2s 透明度过渡，飞行期间手牌不随悬停变形，… | web/home-hand, web/home-tv | 9d1f6ea1d | 例子 home-flights.test.cjs |
| 08078563f | 2026-11-13 | MeguLitDump 核心防死锁：DumpHook/DumpUnhook 期间本线程标记为 MeguLit 内部，MinHook 冻结其他线程时我们的钩子一律透传；CloseHandle 钩子拿不到锁就跳过不等；in… | native/runtimedump/RuntimeDump, native/runtimedump/selftest/cases/Deadlock +1 | 08078563f | 无 |
| 36db83533 | 2026-11-13 | 语音模块审查 3 修复 1-12：格式未知不录、每段 16MB/待写 64MB/静态缓冲 16MB/FMOD 32MB 封顶；RAII 锁+try/catch、大拷贝在锁外、Fault 不分配、Tick/Look 自保… | native/runtimedump/selftest/cases/Voice, services/game-voice +1 | 36db83533 | 例子 voice-harvest.test.cjs |
| 6cb9ae7bc | 2026-11-13 | AudioMore 防崩修复（review2-audiomore 1-7、merge 10）：XAudio2 只挂应答 IID_IXAudio2 的对象（不再把 XAPO 当 IXAudio2），2.0-2.3 不挂；… | native/runtimedump/modules/AudioMore, native/runtimedump/selftest/fakedll/OpenAL32 | 6cb9ae7bc | 无 |
| 7b27e1759 | 2026-11-13 | Krkr 模块按审查 3 修：只读 xp3 包内成员+脚本扩展名白名单、上限 8MB、mode2 预留按压缩量封顶；流的 Seek/Read 走 SEH 小函数并用 RAII 倒回 0，BCB 异常/AV 不出钩子；P… | native/runtimedump/RuntimeDump, native/runtimedump/modules/Krkr +2 | 7b27e1759 | 无 |
| 70407d0f0 | 2026-11-13 | Cg 审查修复：候选改 shared_ptr、只在 CgTick 删（修释放后再用/重复释放）；日志和 jsonl 拼 std::string，不再 sprintf 长路径；RAII 锁，大拷贝和分配都在锁外，异常不穿… | native/runtimedump/modules/Cg, services/card-wall +1 | 70407d0f0 | 例子 runtime-cg.test.cjs |
| 2e24a1f94 | 2026-11-13 | 关于页：右栏顺序改为 链接 → 支持开发 → 一起走过（中等窗口不用滚就能看到收款码）；二维码旁的小彩蛋除了每次进页面随机，切换支付宝/微信时也换一个，且不和当前重复 | web/about | 2e24a1f94 | 无 |
| 7d48297bf | 2026-11-13 | Hook signature: other-build memory never restored (shared exe names), pre-arm off the injection path; fix Tri… | native/HookBridge | 7d48297bf | 例子 hook-signature.test.cjs |
| 2df411778 | 2026-11-13 | voice-harvest 接 CRI/Wwise cue 事件（AudioMore 的无文件 events 行）：cue 按时间窗绑句子后固定不再漂移，剧本语音名/编号（id:42=0042）命中 cue 优先于时间… | services/voice-harvest | 2df411778 | 例子 voice-harvest-cue.test.cjs |
| 56e38e7d9 | 2026-11-13 | 自动更新镜像源改为内容寻址 files/<sha256>/<包名>：按文件名会被重定向到镜像最新版（新版发布后同步前会拿到旧包），且 cn-dl 按文件名会跳回 dl，国内入口失效；测试补 cn-dl 断言 | services/update | 56e38e7d9 | 例子 update.test.cjs |
| 3e6fa5d19 | 2026-11-13 | MeguLitDump 崩溃安全修复（审查 1-10、12 项）：钩子保留 GetLastError；x86 不挂 zlib（stdcall 栈错位）；索引行和路径不用定长缓冲；zlib 流缓冲有上限、钩子体 try/… | native/HookBridge, native/runtimedump/RuntimeDump +3 | 3e6fa5d19 | 无 |
| adbbc0b93 | 2026-11-13 | Hook signature: fix review findings | native/HookBridge, native/HookSignature | adbbc0b93 | 例子 hook-signature.test.cjs |
| 23567f839 | 2026-11-13 | runtime-dump 冷包：runtime-packs 加 silent 的 dump 包（files 自定义校验、状态里不显示），hook 启动前后台静默下载、DLL 放到 native 旁，失败 30 分钟后再… | core/hook-native, core/runtime-packs +1 | 23567f839 | 例子 runtime-dump-pack.test.cjs |
| 068cf1819 | 2026-11-13 | 首页：去掉背景头条大图和左下角文字，改为热力图卡片下第四张更大的头条图（只有图，标题译成界面语言放在悬停提示里，失败时用完整原文）；学习活动一年无记录时显示本周空格加说明，不再是整片灰格；手牌下移、可超出底边；去掉「全… | web/home-picker, web/home-today +2 | 068cf1819 | 例子 home-picker.test.cjs, home-today.test.cjs |
| 43e6abaf6 | 2026-11-13 | 适配总览改版 + 零延迟列修正：运行时剧本索引带读取器指纹（读取器修好后旧索引重读、汉化重建，修ファタモルガーナの館汉化被误清回落机翻）；手动选的汉化不再被全盘搜索覆盖/清空，搜索失败恢复原状态；零延迟列区分 汉化就绪… | services/original-text, web/adaptation-overview +1 | 43e6abaf6 | 例子 adaptation-overview-zero-latency.test.cjs |
| 88d523aef | 2026-11-13 | 游戏库搜索胶囊恢复用户原版外观：撤回 2c18f0c（实底+金边）、44ae14d/65b7423（圆角改方）、3dc8564（描边与红色开关）对胶囊的覆盖规则；浅色主题可读性与性能修复保留 | web/judge-r2, web/theme | 88d523aef | 无 |
| 995f32ac1 | 2026-11-13 | Anki 复习 HUD：浮动布局工具条、截图自由比例、块不重叠、全屏修复 | desktop/src/main, web/anki-card +3 | 995f32ac1 | 例子 anki-hud.test.cjs |
| 9c795bce0 | 2026-11-13 | kana: AP is 惠惠's seal, not a rank; 101 ranks SSS+ with achievement().ap; fix results TDZ crash | web/kana/data, web/kana/kana +1 | 9c795bce0 | 例子 kana-choices.test.cjs, kana.test.cjs |
| 26cd17806 | 2026-11-13 | P0: never take the foreground from a full-screen game (Alt+T, overlay restore) | native/GalWindowBridge | 26cd17806 | 例子 p0-fullscreen-focus.test.cjs |
| 53474c3c6 | 2026-11-13 | 启动公告排版与更新日志加载修复 | web/app, web/feedback-ui +2 | 53474c3c6 | 例子 notice-updates.test.cjs |
| 3841787db | 2026-11-13 | 修 bug（第 2 轮）：第一句替换去说话人时 /^s*/ 误删字母 s 且不去空白，改为 /^[\s ]*/；字体跟随迁移读不到（被锁）的偏好文件时不再照样写一次性标记，失败的 rename 会清掉 .tmp | services/font-follow-migration, services/original-text | 3841787db | 例子 bug-sweep-1113.test.cjs |
| 914ce581d | 2026-11-13 | 减重：删 web/preview 4 个没人引用的设计稿页，删 leaderboard/rite-stage/dict-impact/grammar 里从未调用的函数及随之失效的常量 | web/dict-impact, web/grammar +6 | 914ce581d | 无 |
| 04094d7e9 | 2026-11-13 | 修 bug：语言切换 .cf 明文路径不再抛错、撤销还原全部键、替换值里的 $ 不再被展开、中途失败也写清单；Jisho 坏缓存条目重新查；日报断网恢复监听不再累积、切分类不再盖住别的页；Anki HUD 离开页面即解… | core/game-language-switch, desktop/src/broker +5 | 04094d7e9 | 例子 game-language-switch.test.cjs, jisho-dictionary.test.cjs |
| 03d932b73 | 2026-11-13 | CLANNAD 隐藏原文：标题菜单阶段已插入可内嵌钩子(E 码)时不再提示暂时不能隐藏，等剧情第一句 EmbedSiglus 出现后自动内嵌；HookBridge 发 hookEmbedPending | core/hook-control, core/hook-native +1 | 03d932b73 | 例子 e531-siglus-embed-pending.test.cjs |
| 289e8392c | 2026-11-13 | 1.4.8 热修：答错爆炸不再全窗口闪白（改为爆点小范围暖光淡入淡出，减少动态时不显示）；账号面板在任何主题/自定义颜色下都用深色底浅色字、标题恢复正常衬线标题；等宽小字补中文黑体后备，不再落到点阵字 | web/burst-fx, web/detail-tv +9 | 289e8392c | 无 |
| E520 | 2026-11-13 | 内嵌成功过的游戏重启后第一句就替换：流记忆在只读启动也加载并通知界面，跳过屏幕基线与自动样式校准；同 hook 码换地址仍认记忆；无阅读位置时同文重复句直接匹配剧本 (E520) | core/gal-native, core/hook-control +3 | 7e62a56ab | 例子 e520-first-line-embed.test.cjs, original-text.test.cjs |
| 42c269d18 | 2026-11-13 | 阅读器：游戏离开对话界面（对白流静默 12 秒且其他流出现 3 个以上菜单标签）时清空阅读器，修 DDLC Plus 开机提示残留；MEGULIT_SIDE_BY_SIDE=1 允许并行测试实例不退役主安装 | core/hook-native, desktop/src/main | 42c269d18 | 例子 e530-leave-dialogue.test.cjs, two-installations.test.cjs |
| 3dd4b5d60 | 2026-11-13 | 字体探针：忽略 Segoe UI 等系统界面字体（实测ファタ/WA2 启动窗口误报） | core/engine-font, services/reader | 3dd4b5d60 | 例子 font-probe.test.cjs |
| 3bb9258cb | 2026-11-13 | 开场双语实测修正：同一日文行在多张表里时按所有副本续接顺序、图片自有译法只在共享词时取下一行；简体特有字判外文；外文组一读即显示；艺术字样式内联 !important 防游戏样式覆盖、按游戏画面居中、同色柔光 | native/PageLocator, services/original-text +2 | 3bb9258cb | 例子 opening-art.test.cjs |
| 0978b935a | 2026-11-13 | 汉化版向导推荐网站：每站一行，加复制和打开按钮（行内文字无法拖选）；免责声明从单个网站说明里提出来，在列表下方统一显示一次；网站数据文件不改 | web/cn-version-guide, web/detail | 0978b935a | 例子 cn-guide-sites.test.cjs |
| f9832f058 | 2026-11-13 | 游戏字体自动导入：MeguLitFont 探针读游戏真正画字的字体与内存私有字体，游戏原字体优先（一次性迁移+恢复选项） | Release, core/engine-font +14 | f9832f058 | 属性 prop-settings.test.cjs |
| 65b742367 | 2026-11-13 | 全站外观统一：新增 theme.css 共享变量与面板/标签/进度规则，清理重复补丁 CSS；公告弹窗按钮整理；设置页铺满与导航细滚动条；蓝宝书导入改次级按钮 | web/grammar, web/judge-r2 +2 | 65b742367 | 无 |
| e16638486 | 2026-11-13 | 修复：整句重绘帧不再进阅读器，繁中轨粘在日文句后会被切掉，开机标签流不再吃掉第一句，窗口标题文字任何流都不显示 | core/hook-native, core/language-tracks +1 | e16638486 | 例子 e500-text-noise-grammar.test.cjs, foreign-source.test.cjs |
| d64796d66 | 2026-11-13 | 语法页易读性：下一课卡去重复副标题、按钮紧跟说明，侧栏改为本级进度+进度条，学完时给「接着学下一级」按钮；总览卡标题置顶；阶段卡只用红色标下一站、日文全对比度；顶部两条与小字放大提亮；蓝宝书横幅移到下一课卡下方（新增 … | web/grammar-focus, web/grammar +1 | d64796d66 | 无 |
| b609c9e24 | 2026-11-13 | 修复（查 bug 第 3 轮）：图标刷新的 C:\Windows 回退路径少了反斜杠；首页小电视被新切换取消的淡出不再报未处理拒绝；场景截图存满时低分新图直接跳过不再写了又删还报已保存；考试倒计时日期按本地日历不再在 … | services/learning-goal, services/scene-shots +2 | b609c9e24 | 例子 bug-sweep-round3.test.cjs |
| #141 | 2026-11-13 | 修复（查 bug 第 2 轮）：#141 无括号的单独人名行在引号台词前出现两次后自动记为说话人，不再进文本流；跑游戏检测失败时不再当成未运行去改游戏文件；Unity 字体下载卡住 30 秒中止可重试且写入出错不崩；书… | core/hook-native, core/japanese-restore +2 | 4431b9947 | 例子 bug-sweep-round2.test.cjs, i141-speaker-split.test.cjs |
| 6771bce6f | 2026-11-13 | 修复（查 bug 第 1 轮）：取消模型下载不再把残缺文件装成模型、416 续传完成；单实例命令先改名再读不丢；关窗同步记录尺寸；换语言不再重复绑定后退键/对话框监听；统计页切子页不叠加点击；更新卡关闭后报错不崩；CG… | core/model-store, core/runtime-packs +6 | 6771bce6f | 例子 bug-sweep-round1.test.cjs, model-store-download.test.cjs |
| 32dedc299 | 2026-11-13 | 修复：打字机帧/音效标签/窗口标题不再进阅读器，英文省略号短句可隐藏，语法页下一课编号按阶段顺序且统计不先闪 00/— | core/hook-native, core/language-tracks +3 | 32dedc299 | 例子 e500-text-noise-grammar.test.cjs, grammar.test.cjs |
| e8279a285 | 2026-11-13 | 界面：评委第三轮（首页标题上移、数字缩小、去重复装饰；游戏库行距加大让工具条落在行间、四周渐暗；详情页标题贴封面底边、数字两列；词典按窗口高度控制行数、零值日显示圆点；语法总览中性描边；Anki 复习卡组略高于中心加暗… | web/dict-home, web/grimoire +1 | e8279a285 | 无 |
| 991b9de54 | 2026-11-13 | 修复：外语界面（DDLC Plus 打字机插件钩子、外语选流可被对白流接管、英文散文不再当资源行、9-nine 另一条流画的英文一起隐藏）；新句出现时立即清掉上一句译文；中文字体栈去掉借码 SubahibiFont、雅… | core/game-style, core/hook-control +7 | 991b9de54 | 例子 foreign-display.test.cjs, foreign-source.test.cjs 等 4 个 |
| 96c777674 | 2026-11-13 | 修复：封面墙去掉祖先 :has() 整页重算（改为 main-kids 属性），备用封面按空闲时段分批；英文模式自动选中能映射回日文的文本流；中文剧本行不画注音；本地测试找祖先目录 build-tools 的 taur… | core/hook-native, services/original-text +15 | 96c777674 | 例子 foreign-source.test.cjs, furigana-chinese-line.test.cjs 等 4 个 |
| 64e8711b3 | 2026-11-13 | 界面：游戏库封面墙停下后对齐到行间空隙不再压住标题；首页不显示旧的剧本标识台词；背景遮罩加深、词典漂浮字减淡；游戏库首次拖动不再被备用封面批量插入卡一下（147ms） | web/grimoire, web/home-tv +1 | 64e8711b3 | 无 |
| bad4b3f05 | 2026-11-13 | 修复：下划线开头的场景标识（_幻想パート80）也不当台词 | core/language-tracks | bad4b3f05 | 例子 language-tracks.test.cjs |
| b10e0b3e5 | 2026-11-13 | 修复：剧本/场景标识（如 10_プロローグ0725___for_summerpockets_language___）不再被当成台词读取和绘制（Summer Pockets 实测） | core/hook-native, core/language-tracks | b10e0b3e5 | 例子 language-tracks.test.cjs |
| 41d0c7766 | 2026-11-13 | 修复：艺术字的隐形可选文字被游戏样式同步的颜色和描边覆盖，变成白色描边字压在画面上（STEINS;GATE 车站招牌实测） | web/reader/modules/art-text | 41d0c7766 | 无 |
| a2463e226 | 2026-11-13 | 修复：多语言剧本里中文轨从日文行末同一行开始时，第一句会把「嗨，午安啊。」混进日文导致阅读器重复显示译文（9-nine 实测） | core/language-tracks | a2463e226 | 例子 language-tracks.test.cjs |
| bfca6769e | 2026-11-13 | Text source: patch version 3 so stored KiriKiri cx pairings are rebuilt with the Simplified slot and bracket … | services/original-text | bfca6769e | 无 |
| fa1ee5154 | 2026-11-13 | 修复：STEINS;GATE 必须带启动器给的参数才能直接启动，从启动器读取命令行，读不到就仍走 Steam | services/bridge, services/steam-companion | fa1ee5154 | 例子 foreign-source.test.cjs |
| 7f289173f | 2026-11-13 | Embed: a line's other-language slots passed through the same call (ATRI: Simplified and Traditional Chinese a… | services/reader | 7f289173f | 例子 steam-vn-krkr-siglus.test.cjs |
| 77a883378 | 2026-11-13 | 修复：KiriKiri 行内指令不再挡住译文配对；旧补丁补齐配对统计 | services/original-text | 77a883378 | 例子 krkr-inline-tags.test.cjs, pairing-backfill.test.cjs |
| 3c9400545 | 2026-11-13 | Cycle 2: on-demand pack wait no longer restarts a failed download; runtime.json parsed once per change; share… | core/runtime-packs, services/original-engines/aquaplus +15 | 3c9400545 | 例子 runtime-pack-ensure.test.cjs |
| 577386405 | 2026-11-13 | Steam VN engines (KiriKiri Z cx, Siglus multi-language): cx program generator keeps its random state across s… | core/library, services/game-voice +1 | 577386405 | 例子 gal-engines.test.cjs, steam-vn-krkr-siglus.test.cjs |
| 00f21aa9c | 2026-11-13 | Bug sweep round 5: stale leaderboard errors, fx loops idle while hidden, no per-frame rock filter | web/element-fx, web/leaderboard-view +1 | 00f21aa9c | 无 |
| 2dc731fb3 | 2026-11-13 | Bug sweep rounds 3-4: word delete button after await, missing word guard, reset-undo timer, single daily tran… | web/app, web/daily-view +1 | 2dc731fb3 | 无 |
| 482b6d664 | 2026-11-13 | Bug sweep round 2: guard locale JSON, explorer/icon spawn error handlers, history lookup map | services/bridge, services/update +1 | 482b6d664 | 无 |
| e6150ad46 | 2026-11-13 | Bug sweep round 1: worker/child-process safety, bounded caches, poll overlap guards, lighter grid layout | desktop/src/broker, desktop/src/home_transition +11 | e6150ad46 | 无 |
| 7ace22569 | 2026-11-13 | Saved sentences: play and delete sit in the card's meta row after the date instead of absolutely on top of it… | web/app, web/sentences-page | 7ace22569 | 无 |
| 94d2a4c50 | 2026-11-13 | Library wall: wheel zoom no longer restyles every cover mid-glide (the zoom tier, which switches captions, sh… | web/grimoire | 94d2a4c50 | 无 |
| c2447bb08 | 2026-11-13 | Home: the heat map no longer vanishes after a draw. fitLeft measured the title mid-change (not laid out or st… | web/home-tv | c2447bb08 | 无 |
| E477 | 2026-11-13 | E477 1.4.7 opened to an empty window: web/game-language.js had '},,' in all three pairReasons tables (left by… | web/game-language | 37771d409 | 例子 web-syntax.test.cjs, e477-small-window-embed.test.cjs |
| E477 | 2026-11-13 | E477 small game windows: embed size follows the game client even with the menu open (re-fit recomputes), auto… | core/game-style, core/hook-control +4 | 0d409a128 | 例子 e477-small-window-embed.test.cjs |
| a54615d92 | 2026-11-13 | Uninstaller window redesign: summary chips and cards (program, games to restore, traces) instead of a raw pat… | setup/uninstall | a54615d92 | 无 |
| 8f39dd6af | 2026-11-13 | Uninstaller: say what it is checking while the plan loads (a few seconds) instead of an empty box | setup/uninstall | 8f39dd6af | 无 |
| 8ea51b6d0 | 2026-11-12 | Notice: 1.4.6 urgent photosensitivity fix (no whole-screen flashing at game launch) | site/public/assets/updates | 8ea51b6d0 | 无 |
| E475 | 2026-11-12 | Journal: engine font is E475 (E472 stays the KiriKiri invisible-drawing fix) | core/engine-font | 430e8a93c | 例子 engine-font.test.cjs, e550-fata-calibration.test.cjs 等 3 个 |
| 92fc9c68b | 2026-11-12 | Home: choose the five background lines per game (picker with search, max 5, saved per game), story lines only… | services/bridge, services/game-detail +4 | 92fc9c68b | 例子 home-lines.test.cjs |
| f37067b82 | 2026-11-12 | Game capture never flashes the game at launch: a plain black or white opening screen (warning, logo, fade) re… | native/GameCapture | f37067b82 | 无 |
| 5a4b57280 | 2026-11-12 | Game capture never flashes the game at launch: a plain black or white opening screen (warning, logo, fade) re… | native/GameCapture | 5a4b57280 | 无 |
| 853d252f6 | 2026-11-12 | Art text with no hook stream (opening pictures, credits, chapter cards in every engine): while no hook line i… | core/gal-native, core/hook-native +4 | 853d252f6 | 例子 art-text.test.cjs |
| 977b756da | 2026-11-12 | Account: sign in with a password by e-mail or user name (code or password tabs), choose the user name once (w… | relay/src/accounts, relay/src/worker +3 | 977b756da | 例子 account-password.test.cjs |
| 6defb5756 | 2026-11-12 | Relay: user name (chosen once, never changed) and password sign-in by e-mail or user name (PBKDF2-SHA256, per… | relay/src/accounts | 6defb5756 | 无 |
| c4f732128 | 2026-11-12 | One player, one leaderboard row: an install that posts signed in is linked to the account (install_links) and… | relay/src/worker, web/app | c4f732128 | 无 |
| da4ac2047 | 2026-11-12 | Engine font: checked with every refresh (the per-sentence report never ran on ファタモルガーナの館), and a face name re… | native/HookBridge | da4ac2047 | 无 |
| 028b5d8f5 | 2026-11-12 | While the engine reports its text window hidden (KiriKiri ToMe_DIALOG), a line is art text: HookBridge writes… | core/hook-native, native/HookBridge | 028b5d8f5 | 无 |
| E469 | 2026-11-12 | E469 KiriKiri wrappers can never raise in the game (a probe that wrapped a layer twice raised "メンバ old が見つかりま… | — | 22b92beb4 | 无 |
| E468 | 2026-11-12 | E468 KiriKiri: the game draws, MeguLit is the output. MeguLitKrkr wraps every message layer's drawText (and i… | core/hook-native, core/immersion +2 | 9fe749069 | 无 |
| 6db8885d0 | 2026-11-12 | OCR never covers a game's original text (user: 禁止使用ocr遮盖): the setting is gone and an older saved OCR choice … | core/game-style, core/hook-control +2 | 6db8885d0 | 无 |
| #134 | 2026-11-12 | #134 an open look-up or selection card keeps the subtitles up (reader reading); file paths a generic stream c… | native/EmbedTextPolicy, native/HookBridge +3 | 4485fd514 | 例子 import-source.test.cjs, issues-127-129.test.cjs |
| E466 | 2026-11-12 | E466 no Windows feature install window, no restart, for any game: DirectPlay DLLs a game loads are placed in … | Release, core/compat-manifest +6 | 9b95546cd | 例子 directplay.test.cjs |
| E465 | 2026-11-12 | E465 ファタモルガーナの館 engine error at start: a short string with no sentence punctuation (a KAG image named in Japa… | native/EmbedTextPolicy, web/grimoire +1 | feaa5785b | 无 |
| E464 | 2026-11-12 | E464 Anki review and practice were blank for everyone ("Anki 暂时无法完成此操作"): the auto-play setting the card fram… | web/anki-review, web/home-tv | 9a6409eca | 例子 anki-review-autoplay.test.cjs |
| 587fa7553 | 2026-11-12 | Home: the background lines' scramble no longer stutters: noise from a small pool (kana and the coming lines' … | web/home-tv | 587fa7553 | 无 |
| 18f984c68 | 2026-11-12 | One-click Anki, found in a simulated China run (mirror down, GitHub bytes, fake msiexec): AnkiConnect is put … | core/anki-installer, core/anki-process | 18f984c68 | 无 |
| d10d8d597 | 2026-11-12 | Guide: learning taught as a routine instead of a list of tabs: once before you start (goal, level, kana, Anki… | web/guide-content | d10d8d597 | 无 |
| #135 | 2026-11-12 | Issue #135 (Magpie) third part: outside the Alt+T menu the reading layer hands the foreground straight back t… | native/GalWindowBridge | 92215bfb5 | 无 |
| #133 | 2026-11-12 | Issue #133 (the speaker button still advanced WHITE ALBUM2): a click Windows delivers to the overlay is alway… | native/GalWindowBridge, native/ReaderPointerGate | 8089a80d9 | 无 |
| #133 | 2026-11-12 | Issue #133 (WHITE ALBUM2: clicking a word went to the next line): with the overlay unbound, the pointer gate … | native/GalWindowBridge | 7e3c6be6c | 无 |
| E463 | 2026-11-12 | E463 YU-RIS embed crash while skipping (サイコロジック・ラブコメディ: テキストサイズ情報 error, then the game closed): a raw line wi… | native/HookBridge, native/megulithook/Yuris | b76b48f0c | 例子 woh-embed.test.cjs |
| 9d9d4451e | 2026-11-12 | Anki practice: a card's [anki:play] markers map to their audio by the template's ord when cardsInfo gives no … | services/anki-media | 9d9d4451e | 无 |
| 9fb2e7270 | 2026-11-12 | Detail card turns over on a click: lift, diagonal turn with a light across the edge-on face, overshoot and se… | services/bridge, services/game-cg +3 | 9fb2e7270 | 无 |
| E461 | 2026-11-12 | E461 voices matched to the wrong line (user: 例句的配音对不上例句): WHITE ALBUM2 messages read the string their bytecod… | core/gal-native, core/voice-trim +4 | a8cf6d6f3 | 例子 game-voice.test.cjs, voice-alignment.test.cjs 等 3 个 |
| 11c9f1e87 | 2026-11-12 | Library wall: the cover tilt's 3D layer and blended sheen exist only on the cover under the pointer (and whil… | web/card-tilt, web/unify | 11c9f1e87 | 无 |
| c43ec3af0 | 2026-11-12 | UI: smooth goal glyphs (gradient fill, no stroke); dev notice fits its content with buttons on the right; no … | services/update, web/home-tv +2 | c43ec3af0 | 无 |
| E461 | 2026-11-12 | China network: the update check asks the relay (api.megulit.com/api/release, GitHub's JSON kept in D1 and ref… | relay/src/worker, services/daily +1 | 36e62eaad | 例子 china-network.test.cjs, voice-alignment.test.cjs |
| 239aa3062 | 2026-11-12 | First notice: the game-name rule (1.4.4) has its own place right under the name field in the right column, in… | web/unify | 239aa3062 | 无 |
| a0ebb3168 | 2026-11-12 | 转职 corners (user review): ice keeps its frost; wind, water, light and dark get procedural corners of a real t… | web/element-corners, web/rite-stage | a0ebb3168 | 无 |
| e431759dd | 2026-11-12 | User review: tools without 01/02 and without the second 'open' on hover; the home lines decode faster and nev… | web/home-tv, web/reader-class +2 | e431759dd | 无 |
| 533629520 | 2026-11-12 | Effects (judge fx9): dictionary — the smear is blurred along the motion and joined to its glyph, sharp glyphs… | web/dict-idle, web/dict-impact +3 | 533629520 | 无 |
| 9a60bcf35 | 2026-11-12 | Effects (judge fx8): dictionary — the landing line is feathered gold and never clipped, glyphs ease back to t… | web/dict-idle, web/reader-class +2 | 9a60bcf35 | 无 |
| d055e3b10 | 2026-11-12 | Round 11 pages (judge r10): every settings page stays inside the search bar's 960px column, the per-game sele… | web/account-ui, web/anki-review +6 | d055e3b10 | 无 |
| abcf45255 | 2026-11-12 | 转职 (judge fx7): fire's arms are tapered crescents with hot cores; the idle disc lies at about 0.58 under the … | web/reader-class, web/rite-stage +1 | abcf45255 | 无 |
| 960d69d73 | 2026-11-12 | Dictionary field: no fixed places, the glyphs stay where they are pushed; the pointer pushes them by its spee… | web/dict-idle | 960d69d73 | 无 |
| E451 | 2026-11-12 | E451 逆転裁判123 (Unity PWAAT): encrypted GS<n>/scenario .mdt read with the game's own command table and page com… | services/original-engines/pwaat, services/original-engines/scenes | 4aea1dc72 | 属性 prop-settings.test.cjs |
| 5fa3961bb | 2026-11-12 | Dictionary: the column is its own stacking context above the field, so the flying box is never hidden; no pun… | web/dict-idle, web/dict-impact +1 | 5fa3961bb | 无 |
| 2074b1b68 | 2026-11-12 | One right answer heals every pit at once, rippling out from the answer within 300 ms; inputs keep the dark th… | web/dict-impact, web/practice-fx +1 | 2074b1b68 | 无 |
| 49a94a486 | 2026-11-12 | Dictionary field as one canvas: about 70 glyphs in three depths, placed without overlap and clear of the sear… | web/burst-fx, web/dict-idle +2 | 49a94a486 | 无 |
| 3b5c38312 | 2026-11-12 | element-forms: create its scratch canvas on first use, so modules importing it load without a DOM (fixes the … | web/element-forms | 3b5c38312 | 无 |
| 2b2864237 | 2026-11-12 | site: text box height slide measured in its own CSS pixels (the box is zoomed), so it no longer jumps at the … | site/public/assets/js/heroplay | 2b2864237 | 无 |
| f7214c4c2 | 2026-11-12 | Effects after judge fx3, and the 转职 type tags redesigned: no tag in the header; each type as smooth serif tex… | web/burst-fx, web/dict-impact +4 | f7214c4c2 | 无 |
| 8801fd0a6 | 2026-11-12 | Round 8 components: one second-level tab style (plain text, red underline) for leaderboard, metrics, periods,… | web/settings-fold, web/unify | 8801fd0a6 | 无 |
| 6e52f1a40 | 2026-11-12 | Effects after judge fx2: warm sideways kana shards and a held gold flash on the dictionary hit; Explosion pil… | web/burst-fx, web/dict-impact +3 | 6e52f1a40 | 无 |
| f28959518 | 2026-11-12 | Effects after the judge: dictionary hit with a gold flash, flattened ring and decaying shake, results drop in… | web/burst-fx, web/dict-impact +4 | f28959518 | 无 |
| aa6d0d1ea | 2026-11-12 | Fix the falling chips: the flake outline read a third Array.from argument that does not exist, so no chip was… | web/burst-fx | aa6d0d1ea | 无 |
| 0d91a7033 | 2026-11-12 | Tools page as a titled ruled list instead of two oversized boxes; the primary button loses its cut corner so … | web/grimoire, web/unify | 0d91a7033 | 无 |
| E451 | 2026-11-12 | Anki: a dialog hidden with Anki is shown again when MeguLit shows Anki, so the window is never left blocked a… | core/anki-process | 09596278f | 属性 prop-settings.test.cjs |
| E450 | 2026-11-12 | E450 Naninovel bilingual pairing by source line: each localization document's entries are read by document li… | services/original-engines/naninovel-voice, services/original-engines/naninovel | 8e3661182 | 例子 game-voice.test.cjs |
| 3a41c6d4b | 2026-11-12 | Impact effects: the dictionary's cracks are a quarter as strong, a dent knocked out with chips falling; in pr… | web/burst-fx, web/dict-impact +4 | 3a41c6d4b | 无 |
| E450 | 2026-11-12 | E450 Voice cold-run tests: names handed to the capture DLL, once per gap, never for engines without a hook, n… | — | b6734acaa | 例子 game-voice.test.cjs |
| fef5925f4 | 2026-11-12 | UI editorial 3: words in one calm column (fixed headword column, reading under it, regular-weight meaning, th… | web/unify | fef5925f4 | 无 |
| b0f80d5f0 | 2026-11-12 | UI unify 7: unify.css rules now outrank the older .home-glass / #id-scoped sheets (two-id prefix), so the ear… | web/unify | b0f80d5f0 | 无 |
| 3eaebfb1c | 2026-11-11 | UI unify 2: learning statistics (one quiet range switch, wine heat, gold diamonds), read words hud and status… | web/unify | 3eaebfb1c | 无 |
| E453 | 2026-11-11 | E453 Issue 121: the old follow-the-original switch is removed from the settings page, its help text and the A… | services/settings-schema, web/reader/modules/gal +2 | 75187b374 | 例子 issues-120-121.test.cjs |
| E452 | 2026-11-11 | E452 Issues 120-121: the OCR page locator no longer reads the screen while MeguLit has replaced the original … | core/hook-native | a9e641956 | 例子 issues-120-121.test.cjs, chinese-only-script.test.cjs 等 3 个 |
| E451 | 2026-11-11 | E451 Issue 119: Japanese text size changes take effect: home settings rebuild the live reader from the global… | core/game-profile, core/game-style +7 | ff4f199ae | 属性 prop-settings.test.cjs |
| E450 | 2026-11-11 | E450 Issues 115-116: lookup card picture taken before the card shows (+ Anki no longer flashes the card), car… | native/HookBridge, services/account +5 | 91ee5ee40 | 例子 issues-115-116.test.cjs, game-voice.test.cjs |
| E449 | 2026-11-11 | E449 Issues 112-114: speech start/synthesis deadlines with clear errors (kana stops retrying and says why); b… | core/immersion, core/speech-deadline +6 | d09eeab2c | 例子 e210.test.cjs, issues-112-114.test.cjs 等 4 个 |
| 5deb86963 | 2026-11-11 | Detail holo card survives the metadata refresh (only the image is swapped, the card stays); page fade-out onl… | web/app, web/game-detail +1 | 5deb86963 | 无 |
| 4d53d5542 | 2026-11-11 | Home: draw pile moved out of the 3D canvas into a flat layer under it, placed from the cover's rect, so a til… | web/home-tv | 4d53d5542 | 无 |
| E445 | 2026-11-11 | E445 Home heat map: styled tooltip with date, weekday and minutes instead of the browser title box | web/home-tv | dc7df43bf | 无 |
| 9eecc4e91 | 2026-11-11 | One stage for every styled page: the veil follows the page (home, detail, leaderboard, history) and the blurr… | services/bridge, services/store +8 | 9eecc4e91 | 例子 home-showcase.test.cjs |
| E459 | 2026-11-11 | E459 学习页单词/句子/读过的词/统计卡在「…」：语法报告同步计算卡住服务 | services/bluebook, services/bridge +3 | 501cb1307 | 例子 learning-responsive.test.cjs |
| E456 | 2026-11-11 | E456 选日语水平报 SERVICE_FAILED：bridge 先关了数据库 | services/bridge, services/learning-level | 10d94d5d9 | 例子 bridge-await.test.cjs, bug-ledger.test.cjs |
| 1d0482f53 | 2026-11-11 | site: text box a size smaller, name tag no longer clipped while it resizes; plainer notice headline | site/public/assets/css/site, site/public/assets/js/i18n +1 | 1d0482f53 | 无 |
| 0ff76b00c | 2026-11-11 | Notice: plainer, smaller second headline; site hero box a little smaller with its name tag inside so it is ne… | site/public/assets/css/site, site/public/assets/js/i18n +3 | 0ff76b00c | 无 |
| a0cedfe35 | 2026-11-11 | Notice: tonight's updates and fixes | site/public/assets/updates | a0cedfe35 | 无 |
| E453 | 2026-11-11 | E453 修语法首屏紧凑布局的错位 | web/grammar | 0e58c6b1d | 无 |
| E451 | 2026-11-11 | E451 除首页外的页面加 megu-edit 竖向滚动条 | web/index, web/scrollbar | 0ba30aea3 | 属性 prop-settings.test.cjs |
| 070372955 | 2026-11-11 | Home: greeting and heatmap card share one column so they never overlap; daily pick width follows the grid; pi… | web/home-tv, web/preview/home-tv-mine | 070372955 | 无 |
| E427 | 2026-11-11 | E427 Lookup card: picking another homograph in the styled dropdown no longer closes the card; the list on <bo… | web/reader/modules/selection | f121ed910 | 例子 e427-homograph-switch.test.cjs |
| 9f3188234 | 2026-11-11 | Home: 25 draw animations picked at random (7 from a pile that only appears for those), never the same twice i… | web/home-tv | 9f3188234 | 无 |
| b55a26be0 | 2026-11-11 | site: less memory: clips warm the cache instead of sitting in video elements, off-screen videos drop their fi… | site/public/assets/js/app, site/public/assets/js/fx +4 | b55a26be0 | 无 |
| E415 | 2026-11-11 | E415 日报 hot words: the AI note reads every related headline and takes identities from them instead of guessing | relay/src/daily, relay/wrangler | 18fd8b907 | 例子 daily.test.cjs, e415-blur-embed.test.cjs |
| E426 | 2026-11-11 | E426 Top bar regrouped (首页/游戏库/历史/学习 \| 排行榜/日报 left, 工具/设置/关于 right) with a 个人主页 pill by the window buttons th… | web/app, web/grimoire | 3ede11761 | 例子 leaderboard.test.cjs, e426-readability.test.cjs 等 5 个 |
| E415 | 2026-11-11 | E415 日报 hot words: short person notes such as 日本演员 are no longer taken for a restated name; a retry keeps the… | relay/src/daily | 7491c8642 | 例子 daily.test.cjs, e415-blur-embed.test.cjs |
| E426 | 2026-11-11 | E426 Wall no longer half-drawn after simple -> infinite switch; a stale MeguLit host no longer blocks reopeni… | desktop/src/single_instance, services/server +2 | 57a6eae4d | 例子 library-wall-relayout.test.cjs, e426-readability.test.cjs 等 4 个 |
| E425 | 2026-11-11 | E425 Update notice: fixed size, every update kept, the list scrolls with a slim accent scrollbar (app and sit… | services/bridge, site/public/assets/css/site +3 | 4944060b9 | 无 |
| E424 | 2026-11-11 | E424 Start-up notice never grows past the window: the dialog scrolls and the update list has its own scroll, … | web/settings-grimoire | 8d16209a5 | 无 |
| 44e826749 | 2026-11-11 | Reset all settings with backup and undo; wait marker switches default off | core/game-style, services/bridge +8 | 44e826749 | 属性 prop-settings.test.cjs |
| E416 | 2026-11-11 | E416 safety: per-line alignment only where the hook cannot hide the game text, colour sampling back to its ea… | core/choice-capture, native/GameStyleProbe +2 | 76ac7e568 | 例子 e416-bgi-dialogue.test.cjs |
| E416 | 2026-11-11 | E416 BGI spoken lines: the 【name】 stream and typewriter fragments of the current line are no longer taken for… | core/choice-capture | b7b3b1f02 | 例子 e416-bgi-dialogue.test.cjs |
| E415 | 2026-11-11 | E415 blurred translation: keep translationBlur through the service-side cleaner; with blur on the game no lon… | core/game-style, core/hook-control +1 | fd43057b8 | 例子 e415-blur-embed.test.cjs, daily.test.cjs |
| E422 | 2026-11-11 | E422 page drag lookup: no native selection on lines; a drag never highlights through other sentences | web/reader/modules/selection | d41048043 | 例子 woh-embed.test.cjs |
| 4b6f77c3b | 2026-11-11 | Notice: 2026-11-11 fixes, 14 newly embedded games and updates; daily hot-word raw log | relay/src/daily, site/public/assets/updates | 4b6f77c3b | 无 |
| E417 | 2026-11-11 | Leaderboard: rounded-square avatars, plain numerals instead of laurel circles (E417) | web/leaderboard-view, web/leaderboard | 715c82583 | 例子 e417-old-bgi-hide.test.cjs, e578-bruns-gdi-hide.test.cjs |
| E415 | 2026-11-11 | E415 日报 reader: article text fetched on this PC with DoH + fastest-IP acceleration (relay full text only for … | relay/src/daily, relay/src/worker +7 | d72b9d21d | 例子 daily.test.cjs, e415-blur-embed.test.cjs |
| E415 | 2026-11-11 | E415 日报: hot-word hover marker is a small diamond instead of a side bar | web/daily | ffffd014b | 例子 daily.test.cjs, e415-blur-embed.test.cjs |
| E409 | 2026-11-11 | E409 gradient outline filter on characters only so ruby no longer turns into outline-coloured blobs | web/reader/modules/gal | 5e5cf07fc | 例子 e409-gradient-ruby.test.cjs, saya-script-port.test.cjs |
| E407 | 2026-11-11 | E407 read colour only from the game's own read flag; MeguLit history no longer paints lines as read | core/gal-native | 805f25624 | 例子 e407-read-colour.test.cjs, e407-choices.test.cjs |
| E406 | 2026-11-11 | E406 no local model downloaded: uncovered lines use the free online engine instead of an error | services/reader | eb7df13c5 | 例子 translation-chain.test.cjs |
| #79 | 2026-11-11 | reader: skipped lines no longer inflate read characters, optional blurred translation revealed on hover, drop… | services/reading-statistics, web/reader/modules/gal +4 | 3902f1bd9 | 例子 reading-dwell.test.cjs |
| e063693dd | 2026-11-10 | site: the SoundCloud iframe never moves in the DOM (a fixed dock laid over the label's strip), so floating th… | site/public/assets/css/site, site/public/assets/js/nowplaying | e063693dd | 无 |
| e8a8a2d45 | 2026-11-10 | site: lyric lines no longer pile up when the song loops; lyrics also drift on the background layers (pointer … | site/public/assets/css/site, site/public/assets/js/app +3 | e8a8a2d45 | 无 |
| E400 | 2026-11-10 | E400 signatures keep kaomoji and emoji; profile saves report why they fail and save while typing | relay/src/validate, services/leaderboard +1 | 7de6a60b4 | 例子 leaderboard.test.cjs, social.test.cjs |
| E401 | 2026-11-10 | E401 hotfix uploads the new package before removing the old one; edge-cached old file does not fail a verifie… | Release | 11b38cf61 | 例子 leaderboard.test.cjs, social.test.cjs |
| E398 | 2026-11-10 | E398 objection button: 一斤鸭梨！ in Chinese with a 驳回举报 tooltip, 異議あり！ in Japanese | web/profile-settings | 88ced0692 | 例子 social.test.cjs |
| 76e2a8af1 | 2026-11-10 | About page: links in two roomier columns instead of five tight rows | web/about | 76e2a8af1 | 无 |
| 8b47b4798 | 2026-11-10 | relay: website feedback saved to R2 first, then synced to GitHub issues, with a 30-minute retry; site: contra… | relay/src/feedback, relay/src/worker +2 | 8b47b4798 | 例子 relay.test.cjs |
| 9d8993576 | 2026-11-10 | site: review fixes (first-run size by both download buttons, mirror note true without script, file check step… | site/public/assets/audio/megulit-bgm, site/public/assets/css/site +4 | 9d8993576 | 无 |
| 492b04104 | 2026-11-10 | site: changelog skip link and nav fixed, section links skip the entrance, back-to-top, smaller Chinese title … | site/public/assets/css/site, site/public/assets/js/app +4 | 492b04104 | 无 |
| 5403043ac | 2026-11-10 | site: music keeps playing down the page, download slab wipes instead of snapping, Anki deck rebuilt from real… | site/public/assets/css/site, site/public/assets/js/app +3 | 5403043ac | 无 |
| E380 | 2026-11-10 | E380 reading time is the first and default leaderboard metric; fix a 1-in-16 flaky signed-link test | relay/src/validate, services/leaderboard +1 | 93640ffad | 例子 community.test.cjs, relay.test.cjs |
| E379 | 2026-11-10 | E379 hot-word list ranks 11-13 no longer get the top-3 gold colour | web/leaderboard | 533631bf0 | 例子 community.test.cjs, leaderboard.test.cjs |
| cbb3cd7c4 | 2026-11-10 | Site: stronger light-theme muted text, specimen no longer a card inside a card | site/public/assets/css/site | cbb3cd7c4 | 无 |
| 3c1f37a00 | 2026-11-10 | fix(library): verify Steam AppIDs before matching visual novels | core/library, services/bridge +4 | 3c1f37a00 | 例子 steam-identity.test.cjs |
| 78708513c | 2026-11-09 | Learning: sub-tab bar no longer jumps right when 复习 finishes loading | web/app | 78708513c | 无 |
| 375465b4e | 2026-11-08 | fix: short auto-calibration pause, dark engine colour, hint below menu, Anki cold detection | core/anki-process, core/anki +3 | 375465b4e | 无 |
| e7da47ad8 | 2026-11-08 | fix(reader): page lines keep the game's line breaks | tools/adapt-reader-ui, web/reader/modules/island-page | e7da47ad8 | 无 |
| 38c40b23a | 2026-11-08 | build: fix node version probe, rc lookup and offline flag; use committed startup artwork | Build, native/Build-StartupIsland +1 | 38c40b23a | 无 |
| ab50b64ee | 2026-11-07 | Fall back to the VNDB cover when the Steam capsule is missing | services/game-enrichment | ab50b64ee | 例子 game-enrichment-cover.test.cjs |
| 43c4d530e | 2026-11-08 | Setup: fix unpack exit code, styled buttons, clearer unpack errors | setup/setup-runtime | 43c4d530e | 无 |
| 2259d783e | 2026-11-08 | Fix doubled BOM in setup script | setup/setup-runtime | 2259d783e | 无 |
| E215 | v1.0.0 前 | 批次号，23 个文件的注释提到；首处：(user): Anki has to be open for mining. MeguLit can find it, start it together with MeguLi… | core/anki-process, core/anki +21 | 代码注释 | 属性 prop-line-once.test.cjs |
| E339 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：disc images for the Japanese import (user 2026-11-10: "让光盘镜像的文件也可以拿来替换日化"). Reads ISO 9660 … | core/disc-image, core/japanese-import-original +1 | 代码注释 | 例子 japanese-import-original.test.cjs |
| E503 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：engine font readers for engines that never draw text through Windows (the E498 GDI/DirectWr… | core/engine-font-scan, core/engine-font +1 | 代码注释 | 例子 engine-font-scan.test.cjs |
| E498 | v1.0.0 前 | GDI/DirectWrite probe sees nothing | core/engine-font-scan | 代码注释 | 例子 engine-font-scan.test.cjs |
| E532 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：the closest installed face, drawn glyph by glyph against the atlas (core/mages-font.cjs + s… | core/engine-font-scan, core/hook-native | 代码注释 | 例子 e532-flow-title-card.test.cjs, mages-font-match.test.cjs |
| E306 | v1.0.0 前 | 批次号，6 个文件的注释提到；首处：OCR page locator (PageLocator.cs): sentence boxes go through the same page path as the nati… | core/gal-native, core/hook-native +4 | 代码注释 | 例子 ocr-page.test.cjs |
| E337 | v1.0.0 前 | (user 2026-11-10, 女装山脈: a stream decoded as garbage was picked, "文本流捕捉错了要加个手动刷新重新选取"): pick the | core/gal-native | 代码注释 | 例子 stream-reselect.test.cjs |
| E350 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：a tooltip/menu-help stream is never picked, in any game | core/gal-native, core/hook-native +1 | 代码注释 | 例子 update.test.cjs, woh-embed.test.cjs |
| E349 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：on a flow page (WoH) a menu/hint stream is never the pick | core/gal-native, core/hook-native +2 | 代码注释 | 例子 kirikiri-page.test.cjs, woh-embed.test.cjs |
| E270 | v1.0.0 前 | 批次号，8 个文件的注释提到；首处：a re-sent line with other breaks is the same line | core/gal-native, core/hook-native +6 | 代码注释 | 例子 language-tracks.test.cjs |
| E282 | v1.0.0 前 | 批次号，6 个文件的注释提到；首处：(user: 爱上火车 turned pure black after a manual calibration): the read colour came out #030304… | core/game-style-sync, core/hook-native +4 | 代码注释 | 例子 kirikiri-cx.test.cjs, patch-auto.test.cjs |
| E335 | v1.0.0 前 | (user 2026-11-10, 女装山脈: new lines showed in the read colour): a line comes back several times (voice end, rep… | core/game-style-sync | 代码注释 | 例子 read-lines.test.cjs |
| E264 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：per-row furigana Y offsets, px, comma separated, row 1 first | core/game-style, web/e255-polish +2 | 代码注释 | 无 |
| E351 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：a flow page (WoH) is laid out on the game's own page grid; the automatic box calibration me… | core/hook-control, web/reader/modules/island-page | 代码注释 | 例子 kirikiri-page.test.cjs |
| E285 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：(user: CLANNAD got blocks over the credits and scenery): with the translation written back … | core/hook-control, core/hook-native +3 | 代码注释 | 例子 patch-auto.test.cjs |
| E531 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(CLANNAD / Siglus: title menu strings came first, the EmbedSiglus dialogue stream only appe… | core/hook-control, core/hook-native +1 | 代码注释 | 例子 e531-siglus-embed-pending.test.cjs |
| E346 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user 2026-11-10): every engine that ends here tells the user how to get the game adapted. | core/hook-control, web/reader/modules/hook-panel | 代码注释 | 例子 embed-feedback-hint.test.cjs |
| E300 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：Ren'Py (E301), | core/hook-native, core/island-page +3 | 代码注释 | 例子 kirikiri-page.test.cjs, renpy-page.test.cjs |
| E301 | v1.0.0 前 | 批次号，7 个文件的注释提到；首处：（代码注释） | core/hook-native, core/island-page +5 | 代码注释 | 例子 renpy-page.test.cjs |
| E305 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：full-screen (NVL) games whose engine reports no line positions or page turns (魔法使いの夜 / WITC… | core/hook-native, web/reader/modules/island-page | 代码注释 | 例子 hunex.test.cjs, kirikiri-page.test.cjs |
| E352 | v1.0.0 前 | 批次号，8 个文件的注释提到；首处：(2026-11-10) switched a full-screen page game with its own translation table to | core/hook-native, core/japanese-auto +6 | 代码注释 | 例子 artemis-multilang.test.cjs, embed-translation-per-line.test.cjs 等 3 个 |
| E294 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(user: a friend's Steam CLANNAD was read as Japanese while the game showed Simplified Chine… | core/hook-native, core/japanese-restore +1 | 代码注释 | 例子 patch-auto.test.cjs, patch-scenes.test.cjs |
| E501 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(live DDLC Plus beta.24: 「Skip Intro」 stayed in the reader and the first story line was los… | core/hook-native, core/language-tracks +1 | 代码注释 | 例子 e500-text-noise-grammar.test.cjs, foreign-source.test.cjs |
| E347 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user 2026-11-10, Steam 沙耶の唄 with a Chinese patch): Chinese text read as Shift-JIS comes ou… | core/hook-native, web/reader/modules/hook-panel | 代码注释 | 例子 chinese-build-notice.test.cjs |
| E530 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：unless a newer line has replaced it meanwhile. A | core/hook-native, native/GalWindowBridge | 代码注释 | 例子 altt-invariant.test.cjs, e530-leave-dialogue.test.cjs |
| E243 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：; streams that deliver every line several times (or every character doubled) are learned an… | core/hook-native, core/language-tracks +2 | 代码注释 | 例子 language-tracks.test.cjs |
| E320 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：WITCH ON THE HOLY NIGHT (flow page): its title-screen help ("Change text display speed.Chan… | core/hook-native, native/EmbedTextPolicy +1 | 代码注释 | 例子 woh-embed.test.cjs |
| E353 | v1.0.0 前 | (offline replay of the whole WoH table): the table only ever says YES. A line it holds is story even when the | core/hook-native | 代码注释 | 无 |
| E345 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：the hook engine (MeguLitHook32/64.dll) comes with the runtime pack, which is downloaded onc… | core/hook-native, native/megulithook/Yuris | 代码注释 | 例子 shipped-hook.test.cjs, unify-hook-runtime.test.cjs 等 3 个 |
| E334 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(user 2026-11-10, 女装山脈 with Ctrl held): some engines (YU-RIS) hand over every skipped line … | core/hook-native, core/profiles/engines/yuris +1 | 代码注释 | 例子 merged-skip.test.cjs, yuris-amano.test.cjs |
| E247 | v1.0.0 前 | (user: a game settings screen looped its prompts into the text bar): when lines already shown in the last | core/hook-native | 代码注释 | 无 |
| E323 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：(user: WoH kept the old page's lines when the game cleared the page). A full-screen page ha… | core/hook-native, core/immersion +2 | 代码注释 | 例子 kirikiri-page.test.cjs, woh-embed.test.cjs |
| E246 | v1.0.0 前 | style sampling pauses the embed replacement so the game draws one original line, then resumes it. | core/hook-native | 代码注释 | 无 |
| E277 | v1.0.0 前 | (user, 2026-11-09): the hook often reads the next line while the game is still in a transition or on a black | core/immersion | 代码注释 | 例子 e210.test.cjs |
| E263 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：the auto-calibrated box probe (any game, no setup). A visible wait marker or an engine sign… | core/immersion, native/DialogBoxProbe +1 | 代码注释 | 无 |
| E348 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：InstallShield cabinets (data1.hdr + data1.cab, data2.cab, ...) for the Japanese import (use… | core/installshield, core/japanese-import-original | 代码注释 | 例子 installshield.test.cjs |
| E278 | v1.0.0 前 | Siglus crashed on shared strings) | core/japanese-auto | 代码注释 | 例子 japanese-auto.test.cjs |
| E327 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：Import from a Japanese original the user already has (user 2026-11-10): a folder, its game … | core/japanese-import-original, core/zip-extract +3 | 代码注释 | 属性 prop-pack-readers.test.cjs |
| E338 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user 2026-11-10, The Song of Saya: the Steam build is Saya_Steam.exe + *.npk, the 2003 Jap… | core/japanese-import-original, web/app | 代码注释 | 例子 japanese-import-original.test.cjs |
| E280 | v1.0.0 前 | 批次号，8 个文件的注释提到；首处：Japanese import (user report 2026-11-10, 装甲悪鬼村正 Chinese repack): some packages are Chinese … | core/japanese-import, desktop/src/main +6 | 代码注释 | 例子 japanese-import.test.cjs, patch-auto.test.cjs 等 3 个 |
| E237 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：Japanese restore: a game that ships its Japanese text can be switched back to it, per engin… | core/japanese-restore, services/bridge +3 | 代码注释 | 例子 japanese-restore.test.cjs |
| E373 | v1.0.0 前 | (Summer Pockets chara_name/namae_all, 2026-11-13): a one-word English name (Shiroha, Umi) is a translation, | core/japanese-restore | 代码注释 | 例子 japanese-restore-names.test.cjs |
| E326 | v1.0.0 前 | YU-RIS (user 2026-11-10, 女装山脈 with the 1.1 Chinese patch had no Japanese): the Japanese scripts stay in | core/japanese-restore | 代码注释 | 无 |
| E310 | v1.0.0 前 | (live test 2026-11-13, 9-nine first line showed 「ハァイ…かしら」「嗨，午安啊。): the Chinese track can start on the same row | core/language-tracks | 代码注释 | 无 |
| E296 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：(user, 2026-11-10, ライムライト・レモネードジャム: "%n;あの瞬間の…ない。あの瞬間の…ない。V" on screen): KiriKiri inline co… | core/language-tracks, native/scncapture/ScnCapture +3 | 代码注释 | 例子 kirikiri-ks.test.cjs, patch-auto.test.cjs |
| E312 | v1.0.0 前 | (live test 2026-11-13, Summer Pockets: 10_プロローグ0725___for_summerpockets_language___for_summerpockets and a ha… | core/language-tracks | 代码注释 | 无 |
| E500 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：(live test 2026-11-13, 千恋＊万花: a per-glyph draw stream sent 「『『『『『『『『おお『お『『おお客客…」 and the ar… | core/language-tracks, native/EmbedTextPolicy +2 | 代码注释 | 例子 e500-text-noise-grammar.test.cjs, grammar.test.cjs |
| E295 | v1.0.0 前 | (user report 2026-11-10: Steam's "Tomoyo After ~It's a Wonderful Life~ English Edition" was not listed): a fo… | core/library | 代码注释 | 例子 patch-auto.test.cjs |
| E333 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(user 2026-11-10, 女装山脈): LEProc sometimes crashes on start (0xC0000005) before the game app… | core/locale-emulator, services/bridge +1 | 代码注释 | 例子 yuris-amano.test.cjs |
| E470 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处："archives": GARbro (morkt, MIT) downloaded only when a game's scripts sit in an archive Meg… | core/runtime-packs, services/original-engines/garbro +1 | 代码注释 | 例子 garbro-pack.test.cjs |
| E331 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：automatic scan area (user 2026-11-10: "扫描区自动跟随窗口大小和位置实时调整 兼容全屏游戏"). The scan area (where the | core/scan-area, services/original-engines/nscripter +1 | 代码注释 | 例子 scene-engines-more.test.cjs |
| E283 | v1.0.0 前 | (user, 2026-11-10: immersion on by default): saved settings from before 1.2.3 had it off only because that wa… | core/v4-config | 代码注释 | 例子 patch-auto.test.cjs |
| E268 | v1.0.0 前 | (user: Alt+M showed a translucent ghost frame that shrank to a bottom strip): the old region clip left the DWM | desktop/src/window_policy | 代码注释 | 无 |
| E139 | v1.0.0 前 | （代码注释） | native/GalWindowBridge | 代码注释 | 无 |
| E533 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Pass = painted (inside the window region) but never takes the pointer: art-text translation… | native/GalWindowBridge, web/reader/modules/interaction | 代码注释 | 例子 e533-art-click-through.test.cjs |
| E322 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user, 2026-11-10: "the whole layer suddenly fades out", in several games). The probe read … | native/GameSceneProbe, services/reader | 代码注释 | 例子 scene-hide.test.cjs |
| E87 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：（代码注释） | native/GlassLayer, web/reader/modules/background | 代码注释 | 无 |
| E137 | v1.0.0 前 | （代码注释） | native/GlassLayer | 代码注释 | 无 |
| E148 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：and three panels reading on their own made | native/GlassLayer, web/reader/modules/background | 代码注释 | 无 |
| E140 | v1.0.0 前 | ; while dragging, read a margin around the panels so they stay inside for a while. | native/GlassLayer | 代码注释 | 无 |
| E293 | v1.0.0 前 | 批次号，5 个文件的注释提到；首处：KiriKiri Z games with strong archive encryption (サノバウィッチ): MeguLitScn<bit>.dll saves the sc… | native/HookBridge, native/scncapture/ScnCapture +3 | 代码注释 | 例子 kirikiri-dump.test.cjs |
| E244 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：per-game stream memory: the dialogue stream that last replaced text is remembered per game … | native/HookBridge, services/shared-adaptation | 代码注释 | 无 |
| E213 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：after E212 made it read-only). | native/HookBridge, web/reader/host-surface +2 | 代码注释 | 无 |
| E212 | v1.0.0 前 | made it read-only). | native/HookBridge | 代码注释 | 无 |
| E216 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Siglus engine processes use the Siglus-only build whose scenario search also covers newer S… | native/HookBridge, web/grimoire | 代码注释 | 无 |
| E252 | v1.0.0 前 | + 2026-11-19 one hook runtime. Our own full MeguLitHook build (runtime/megulithook) is the runtime of every g… | native/HookBridge | 代码注释 | 无 |
| E321 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user, 2026-11-10: ライムライト never switched to page layout and nothing said why) | native/HookBridge | 代码注释 | 例子 kirikiri-page.test.cjs |
| E980 | v1.0.0 前 | （代码注释） | native/HookBridge | 代码注释 | 例子 read-style-replay.test.cjs |
| E261 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：(user: a line already read came back glued to the next one, 「うーい」「うーい」「あ、ナツく……」x4): some en… | native/HookSourceFrames, web/app +2 | 代码注释 | 无 |
| E251 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: Ctrl-skip still dumped several lines): two or more recent lines at the end are enoug… | native/HookSourceFrames, web/grimoire-controls | 代码注释 | 无 |
| E262 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: EmbedKrkrZ showed 「あんたこそ誰よ」 four times): engines that draw one line several times (s… | native/HookSourceFrames, web/e255-polish | 代码注释 | 无 |
| E267 | v1.0.0 前 | (user: ATRI came up in Traditional Chinese): multilingual scripts hand the draw hook every language of a line | native/HookSourceFrames | 代码注释 | 无 |
| E201 | v1.0.0 前 | original ruby with the source text). | native/megulithook/MeguLitSg | 代码注释 | 无 |
| E000 | v1.0.0 前 | Shift-JIS string at x1, LunaHook filter F0100509013040000 drops 「^」) | native/megulithook/selftest/guesttext | 代码注释 | 无 |
| E563 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：hook for the probe pipeline: the last local probe (step, reader, lines, pairing) and the ad… | services/adaptation-overview, services/adapter-actions +2 | 代码注释 | 例子 adaptation-overview-zero-latency.test.cjs, adapter-pipeline.test.cjs |
| E562 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：adapter feed: adapter packs arrive between app releases. | services/adapter-feed, services/server | 代码注释 | 无 |
| E561 | v1.0.0 前 | 批次号，6 个文件的注释提到；首处：public keys that may sign adapter packs (docs/ADAPTER-PACKS.md). Private keys never go in t… | services/adapter-pack-keys, services/adapter-packs +4 | 代码注释 | 例子 adapter-packs.test.cjs |
| E496 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user, 2026-11-12: "from the old/original version we only want a Japanese script that lines… | services/align-sample, services/original-text | 代码注释 | 例子 import-sampling.test.cjs |
| E274 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(user: some pictures could not be used as a background): browsers save JPEGs as .jfif / .jp… | services/assets, web/app +1 | 代码注释 | 无 |
| E303 | v1.0.0 前 | Steam may prepare a first start (cloud sync, install scripts) for longer than 15 s; wait up to 45 s for its w… | services/bridge | 代码注释 | 无 |
| E299 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：a boxed release whose protection plug-in wants the original DVD quits on start; say so (dis… | services/bridge, services/disc-check +1 | 代码注释 | 例子 disc-check.test.cjs |
| E290 | v1.0.0 前 | (user, 2026-11-10: 月姬 v1.4 / 月姬 v1.6 / 月姬PLUS+DISC had no cover): folder titles from Chinese releases carry | services/game-enrichment | 代码注释 | 例子 patch-auto.test.cjs |
| E292 | v1.0.0 前 | (user, 2026-11-10: 魔法使之夜 picked the Chinese 魔法使之夜.exe next to the original 魔法使いの夜.exe): a translated | services/game-language | 代码注释 | 例子 patch-auto.test.cjs |
| E291 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: CLANNAD and 魔法使いの夜 are on Steam but showed 未收录): games added from a folder have no a… | services/game-reviews, web/game-reception | 代码注释 | 例子 patch-auto.test.cjs |
| E359 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：belongs to the build that saw it. It is stamped with that build's version | services/hook-verdict, services/reader | 代码注释 | 例子 prewarm-status.test.cjs |
| E328 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：after the game is switched to Japanese, the files moved aside are the translation patch: bu… | services/japanese-actions, services/original-text +1 | 代码注释 | 例子 japanese-import-original.test.cjs |
| E654 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：Willadv (Will's engine before AdvHD) keeps scripts beside images in one ARC, so WSC need no… | services/original-engines/advhd, services/original-engines/registry +1 | 代码注释 | 例子 e640-engines-f4a.test.cjs |
| E583 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：AliceSoft before System4: System 3.5–3.9 (鬼畜王ランス, ランス4.1/4.2, 闘神都市II, 大悪司 era, ランス5D …) and… | services/original-engines/alicesoft, services/original-engines/garbro +1 | 代码注释 | 无 |
| E662 | v1.0.0 前 | SystemAoi (SofthouseChara: BUNNYBLACK, 忍流, ウィザーズクライマー): script archives *.box, as in GARbro (morkt, MIT: | services/original-engines/aoi | 代码注释 | 无 |
| E330 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：AQUAPLUS / Leaf KCAP archives (WHITE ALBUM2). script.pak holds one <scene>.txt string table… | services/original-engines/aquaplus, services/original-engines/scenes +1 | 代码注释 | 例子 scene-engines-more.test.cjs, yuris-amano.test.cjs |
| E344 | v1.0.0 前 | The Chinese patch (ck-gal.pak + fon.pak, WA2_chs.exe) keeps the Shift-JIS bytes and redraws the font atlases … | services/original-engines/aquaplus | 代码注释 | 例子 scene-engines-more.test.cjs |
| E645 | v1.0.0 前 | –E652 engines of family F4a whose archives are documented but whose script grammar is not public: each opens … | services/original-engines/archive-scan | 代码注释 | 无 |
| E652 | v1.0.0 前 | engines of family F4a whose archives are documented but whose script grammar is not public: each opens its | services/original-engines/archive-scan | 代码注释 | 无 |
| E700 | v1.0.0 前 | 批次号，11 个文件的注释提到；首处：CRI CPK (ゆのはな and other CRIWARE titles): files read through cri-cpk.cjs, then the generic … | services/original-engines/archive-scan, services/original-engines/cri-cpk +9 | 代码注释 | 属性 prop-pack-readers.test.cjs |
| E356 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Blowfish (Schneier) for CatSystem2 archives. The initial P-array and S-boxes are the hexade… | services/original-engines/blowfish, services/original-engines/catsystem2 | 代码注释 | 例子 blowfish.test.cjs, catsystem2.test.cjs |
| E343 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Capcom Unity Ace Attorney collections (Steam 逆転検事 1&2 御剣セレクション, GK12.exe). The dialogue of … | services/original-engines/capcom-msg, services/original-engines/scenes | 代码注释 | 例子 steam-engines.test.cjs |
| E661 | v1.0.0 前 | DDSystem (Daisy2 / PIL / SLASH: フランス少女, 絶対階級学園, 三国恋戦記): *.dat archives "DDP2" / "DDP3", as in GARbro | services/original-engines/ddsystem | 代码注释 | 无 |
| E589 | v1.0.0 前 | EAGLS (SQUEEZ, Cuckoo and friends: ~60 company releases). Format references (read, not copied): GARbro ArcFor… | services/original-engines/eagls | 代码注释 | 无 |
| E588 | v1.0.0 前 | ExHIBIT (Exhibit / Yuzusoft-era small brands; ~100 company releases: 白銀のソレイユ, プリンセスエヴァンジール, 桜の森ドリーマーズ …). | services/original-engines/exhibit | 代码注释 | 无 |
| E329 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(女装山脈 1.1 patch: its SimHei 1.01 copy has other hinting than Windows' SimHei, so only 30% o… | services/original-engines/font-unmap, services/original-engines/scenes +1 | 代码注释 | 例子 scene-engines-more.test.cjs, yuris-scenes.test.cjs |
| E665 | v1.0.0 前 | F4b engines whose archives GARbro opens but this list missed: SystemAoi .box, BlueGale .snn, Fairytale | services/original-engines/garbro | 代码注释 | 例子 e660-f4b-engines.test.cjs |
| E341 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：th Expansion / MangaGamer Unity engine (Steam ひぐらしのなく頃に 奉). Each bilingual line is: | services/original-engines/higurashi, services/original-engines/scenes | 代码注释 | 例子 steam-engines.test.cjs |
| E304 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user, 2026-11-10: 魔法使いの夜 / WITCH ON THE HOLY NIGHT, Steam): HuneX engine releases keep eve… | services/original-engines/hunex, services/original-engines/scenes | 代码注释 | 例子 hunex.test.cjs |
| E587 | v1.0.0 前 | Ikura GDL / Digital Romance System (Ikura, Hearty Soft, Marvelous-era Japanese brands; ~60 company releases). | services/original-engines/ikura | 代码注释 | 无 |
| E663 | v1.0.0 前 | KID engine (Ever17, Remember11, Memories Off PC): "LNK\0" *.dat archives, as in GARbro (morkt, MIT: Kid/ArcDA… | services/original-engines/kid | 代码注释 | 无 |
| E571 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：codeX RScript — Liar-soft's engine (also raiL-soft, Studio Ubai, SUKARADOG …: 腐り姫, 赫炎のインガノッ… | services/original-engines/liar, services/original-engines/registry +1 | 代码注释 | 无 |
| E642 | v1.0.0 前 | Luca System (Prototype's PC ports of Key / Visual Arts titles: files\SCRIPT.PAK). Family F4a. | services/original-engines/luca | 代码注释 | 无 |
| E342 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：; only the container differs: cri-cpk.cjs lists the CPK, each | services/original-engines/mages-cpk, services/original-engines/mages +1 | 代码注释 | 例子 steam-engines.test.cjs |
| E631 | v1.0.0 前 | Macromedia / Adobe Director .dxr .dir .cxt .cst (RIFX / XFIR imap -> mmap) and Afterburner .dcr .cct | services/original-engines/makers | 代码注释 | 无 |
| E632 | v1.0.0 前 | Hot Soup Processor 3: start.ax "HSP3" header (pt_cs / max_cs / pt_ds / max_ds), the code segment is u16 | services/original-engines/makers | 代码注释 | 无 |
| E633 | v1.0.0 前 | Clickteam Fusion / MMF2: the exe overlay holds "PAME" (ANSI) / "PAMU" (UTF-16) + chunk list {u16 id, u16 | services/original-engines/makers | 代码注释 | 无 |
| E634 | v1.0.0 前 | Adventure Game Studio: every compiled script "SCOM" {u32 version, u32 global data, u32 code (dwords), u32 | services/original-engines/makers | 代码注释 | 无 |
| E635 | v1.0.0 前 | SRPG Studio data.dts "SDTS": u32 encrypted, project data from u32@20 + 168 to the end, RC4 with MD5 of | services/original-engines/makers | 代码注释 | 无 |
| E636 | v1.0.0 前 | Java / libGDX: .jar (kit.zipList) text assets (.properties with \u escapes, json, csv, xml, txt) and the | services/original-engines/makers | 代码注释 | 无 |
| E637 | v1.0.0 前 | MonoGame / XNA / FNA: Content/*.xnb ("XNB" + platform + version + flags; 0x40 LZ4 block, 0x80 LZX is not | services/original-engines/makers | 代码注释 | 无 |
| E638 | v1.0.0 前 | OHRRPGCE .rpg lumped file (name NUL, u32 PDP-endian size); .say text boxes, 400-byte records of 8 × 38 | services/original-engines/makers | 代码注释 | 无 |
| E355 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Naninovel (Unity) games with official localization (Steam 魔法少女ノ魔女裁判 / manosaba). The locali… | services/original-engines/naninovel, services/original-engines/unityfs | 代码注释 | 例子 naninovel.test.cjs |
| E586 | v1.0.0 前 | NekoSDK (NEKOPACK4 / ADVSCRIPT2; ~30 company releases, 10 since 2016). Format references (read, not copied): … | services/original-engines/nekosdk | 代码注释 | 无 |
| E641 | v1.0.0 前 | PJADV (Pajamas Adventure System, ぱじゃまソフト and the brands using it). Family F4a. | services/original-engines/pjadv | 代码注释 | 无 |
| E621 | v1.0.0 前 | Suika 2 since 2.x (and its successors OpenNovel / Polaris Engine, MIT, src/file.c) obfuscate data01.arc: every | services/original-engines/plaintext | 代码注释 | 无 |
| E001 | v1.0.0 前 | inside a message are | services/original-engines/re-pak | 代码注释 | 无 |
| E568 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：Softpal keeps PAL.dll in dll\ (時計仕掛けのレイライン); its archives start "PAC " (NeXAS: "PAC" + a ve… | services/original-engines/registry, services/original-engines/scenes +1 | 代码注释 | 例子 e565-engine-readers.test.cjs |
| E643 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Propeller's .mpk (index offset first, XORed names) before MAGES, whose test takes any .mpk … | services/original-engines/registry, services/original-engines/stuff | 代码注释 | 无 |
| E567 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：TyranoScript: loose scripts, Electron ASAR, NW.js archives and executables with appended bu… | services/original-engines/registry, services/original-engines/scenes +1 | 代码注释 | 例子 e565-engine-readers.test.cjs |
| E669 | v1.0.0 前 | F4b proprietary engines (research: H:\MeguLit-Work\f4b, notes E660–E669). Readers: Circus (adv32) and Whale | services/original-engines/registry | 代码注释 | 无 |
| E566 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Ren'Py games that ship no .rpy sources: compiled .rpyc scripts, loose or inside .rpa archiv… | services/original-engines/renpy-rpyc, services/original-engines/scenes | 代码注释 | 无 |
| E286 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user report 2026-11-10, CLANNAD: the speaker name was given as each line's translation and… | services/original-engines/scenes, services/original-text | 代码注释 | 无 |
| E340 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Unity TextAssets with 日本語※简体※繁體 lines (月に寄りそう乙女の作法): unity-text.cjs. E341 07th Expansion Un… | services/original-engines/scenes, services/original-engines/unity-text | 代码注释 | 例子 steam-engines.test.cjs |
| E403 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：DDLC Plus (StreamingAssets/AssetBundles/Windows/lang*.cy): vgprompter.cjs. | services/original-engines/scenes, services/original-engines/vgprompter | 代码注释 | 例子 vgprompter.test.cjs |
| E664 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：F4b | services/original-engines/scenes, services/original-engines/whale | 代码注释 | 无 |
| E23 | v1.0.0 前 | +mFOkVAP/nWdKk97/zbz/5wU9ffOErg7DcgplMt7HqdCTCMECUMM46FXGpT2DoyTnTqY7ynoTEnoFqwbelaiil8M5b463x3hMTB5HOU9Oq50E… | services/original-engines/shiinario-schemes | 代码注释 | 无 |
| E644 | v1.0.0 前 | AI5WIN scripts (TesterTesterov AI5WINScriptTool ai5win_mes.py, GPL-2.0, read for the layout): three versions. | services/original-engines/silky | 代码注释 | 无 |
| E653 | v1.0.0 前 | STCM2 / STCM2L scripts (Idea Factory / Otomate titles and their PC ports). Family F4a. | services/original-engines/stcm2 | 代码注释 | 无 |
| E619 | v1.0.0 前 | （代码注释） | services/original-engines/webbundle | 代码注释 | 无 |
| E360 | v1.0.0 前 | one word for the game page and the library, from the saved state only (no scan): patch = the translation | services/original-text | 代码注释 | 例子 prewarm-status.test.cjs |
| E288 | v1.0.0 前 | (user: the dialog stayed on 正在查找 for good after removing a patch): every status poll starts autoPatchLater, so | services/original-text | 代码注释 | 例子 patch-auto.test.cjs |
| E287 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：translate the next few lines the script leaves untranslated, so they are ready before the g… | services/reader, services/script-prefetch | 代码注释 | 例子 patch-scenes.test.cjs |
| E987 | v1.0.0 前 | cut to 20 of 21 when the table crossed a 4 KB edge) | services/runtime-harvest-scan | 代码注释 | 例子 learning-responsive.test.cjs, runtime-harvest.test.cjs |
| E361 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：Reading a game's script for zero-latency translation takes up to several seconds on big gam… | services/script-prewarm, services/server | 代码注释 | 无 |
| E289 | v1.0.0 前 | (user report 2026-11-10, Henan: the download failed right at the end): ghfast.top added as a third relay; rel… | services/update | 代码注释 | 例子 update.test.cjs |
| E273 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：(user: the close button did nothing when maximized): the invisible top-right resize corner … | web/app, web/e255-polish +1 | 代码注释 | 无 |
| E275 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：ignore clicks while a switch is running, otherwise the stored state and the shown layout dr… | web/app, web/library-switch-motion | 代码注释 | 无 |
| E245 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：(user): entering a search, the wall fades out in place as dominoes from the centre outwards… | web/app, web/grimoire-controls +2 | 代码注释 | 无 |
| E272 | v1.0.0 前 | 批次号，6 个文件的注释提到；首处：leaving the orbit, covers fall back into the capsule (reverse of their entrance) | web/app, web/e255-polish +4 | 代码注释 | 例子 host-mode.test.cjs |
| E271 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：overlap: no blank frame between out and in | web/app, web/grimoire +1 | 代码注释 | 无 |
| E276 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：orbit -> orbit has no single on either side; undefined===undefined used to skip every orbit… | web/app, web/reader/modules/gal | 代码注释 | 无 |
| E238 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：picker: a small searchable library (covers, title filter) instead of a long select | web/app, web/detail +1 | 代码注释 | 无 |
| E281 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: polish the add game dialog): the program comes first as one large card that shows th… | web/app, web/game-dialog | 代码注释 | 无 |
| E255 | v1.0.0 前 | 批次号，4 个文件的注释提到；首处：a settings row is a <label>; only the control itself should react, not the descriptive text | web/app, web/e255-polish +2 | 代码注释 | 例子 settings-pages-apply.test.cjs |
| E248 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: after quitting a game the home window came back with only the shelf painted, the res… | web/app, web/grimoire-controls | 代码注释 | 无 |
| E240 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：详情页：按钮行与封面底部对齐 | web/detail, web/grimoire-controls +1 | 代码注释 | 无 |
| E242 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：封面放大，高度对齐右侧整列 | web/detail, web/grimoire-controls | 代码注释 | 无 |
| E259 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：悬停只认封面本身；去掉过渡中的亚像素帧（漏色来源） | web/e255-polish, web/grimoire +1 | 代码注释 | 无 |
| E260 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：下拉框按内容收窄，文字居中 | web/e255-polish, web/tray-menu | 代码注释 | 无 |
| E266 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：切换入场前只隐藏卡片，不动容器（暗角不闪） | web/e255-polish, web/game-detail +1 | 代码注释 | 无 |
| E269 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：无限墙放大时清晰：静止时不让封面成为独立合成层（否则按原尺寸栅格化再被放大而发糊）；拖动/缩放中才提升图层保流畅 | web/e255-polish, web/reader/modules/gal | 代码注释 | 无 |
| E219 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：魔导书控件：封蜡按钮 / 书页按钮 / 魔导石开关 / 书签滑条 / 菱形勾选 / 书页对话框。最后加载 | web/grimoire-controls, web/range-fill | 代码注释 | 无 |
| E234 | v1.0.0 前 | 编辑设计控件（书籍排版 × 现代交互）。主按钮：爆裂红实底，图标单独一格，用细线和文字隔开，像章节号；次按钮：文字加一小段底线，悬停拉满 | web/grimoire-controls | 代码注释 | 无 |
| E220 | v1.0.0 前 | 作品详情：书页排版，沿用首页魔导书（无玻璃卡片、金色细线、衬线标题） | web/grimoire-controls | 代码注释 | 无 |
| E235 | v1.0.0 前 | 设置页（编辑设计）：左侧是一本书的目录，组名是小号章名，项目右侧是衬线页码；选中项变亮并拉出红色细线，没有菱形 | web/grimoire-controls | 代码注释 | 无 |
| E236 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：开关换回皮带：皮带上一道缝线，黄铜搭扣滑过去扣上，打开时皮带翻出爆裂红 | web/grimoire-controls, web/settings-grimoire | 代码注释 | 无 |
| E239 | v1.0.0 前 | 主按钮金线：改用文字下划线，永远与文字等宽对齐 | web/grimoire-controls | 代码注释 | 无 |
| E241 | v1.0.0 前 | Anki 按钮布局修正：网格两行，按钮不折行 | web/grimoire-controls | 代码注释 | 无 |
| E249 | v1.0.0 前 | compact settings controls, sized for their content | web/grimoire-controls | 代码注释 | 无 |
| E253 | v1.0.0 前 | quiet smoked glass plate, with colour confined to the left edge | web/grimoire-controls | 代码注释 | 无 |
| E254 | v1.0.0 前 | full-size quiet controls; keep short left inset, remove the decorative baseline | web/grimoire-controls | 代码注释 | 无 |
| E250 | v1.0.0 前 | (user: the greeting and stats column did not line up; make it look better): the column spans exactly the jack… | web/grimoire-controls | 代码注释 | 无 |
| E218 | v1.0.0 前 | 批次号，3 个文件的注释提到；首处：hover veil: overscan past the clipped frame so no cover sliver shows at the edges; only the… | web/grimoire, web/moji | 代码注释 | 无 |
| E222 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：perf: covers on the field skip the per-card mask layer and shadow, the two costliest paints… | web/grimoire | 代码注释 | 无 |
| E224 | v1.0.0 前 | (user: smooth when zoomed in, laggy when zoomed out): every cover gets its own compositor layer, so moving, | web/grimoire | 代码注释 | 无 |
| E225 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：(user: blurry after zooming out then in): layers are promoted only while moving; at rest th… | web/grimoire | 代码注释 | 无 |
| E279 | v1.0.0 前 | row offset for the open wall; below / diagonal neighbours (stride, stride+-1 mod n) must not be the same game. | web/grimoire | 代码注释 | 例子 library-wall-unique.test.cjs |
| E223 | v1.0.0 前 | (user): covers stay on the grid; the wall is a plain background behind the search capsule. | web/grimoire | 代码注释 | 无 |
| E393 | v1.0.0 前 | no page title: the top bar already says 排行榜 (rule: never repeat a first-level menu item on its page); only my… | web/leaderboard-view | 代码注释 | 无 |
| E95 | v1.0.0 前 | showed the game even over the desktop. | web/reader/modules/background | 代码注释 | 无 |
| E138 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：as they scroll into view, so a long log is never tokenized all at once. | web/reader/modules/backlog, web/reader/modules/gal | 代码注释 | 无 |
| E257 | v1.0.0 前 | 批次号，2 个文件的注释提到；首处：an inline-block drops the letter-spacing after its last glyph, so the next glyph overlapped… | web/reader/modules/gal, web/tray-menu | 代码注释 | 无 |
| E284 | v1.0.0 前 | (user: the restore dialog jumped taller and shorter on every click): the status keeps two lines of room | web/settings-grimoire | 代码注释 | 无 |
| E203 | v1.0.0 前 | compact dashboard: both charts fit one screen; plots render in real pixels | web/statistics | 代码注释 | 例子 e203.test.cjs |
| E256 | v1.0.0 前 | compact | web/tray-menu | 代码注释 | 无 |
| #1119 | 11-26 | 查词/文字：未读长音符号用未读颜色；译文行尾不留孤字；Alt+T 保存设置后译文偶尔不出现；词典页同音词被误判为已收录；纯假名词收录后词头… | — | — | 例子 dash-stroke.test.cjs |
