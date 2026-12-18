# 性能基线与基准

## Windows 发版前复测

使用同一台机器、同一份独立测试包和运行时，分别构建改动前后的宿主。测试包根目录需有 MeguLit.exe、WebView2Loader.dll、native、runtime、core、services、web、setup 和 The Seed。不要指向日常安装或游戏目录。脚本会在隔离桌面内使用临时副本和新数据库，不复制个人设置、游戏或存档，运行时的分词与词典目录通过只读用途的链接复用。测试时关闭 Anki 自动启动、全局快捷键、在线中转和剧本预热。输出文件放在工作树外

```powershell
node tools/bench/release.cjs --build $testBuild --scenario boot   --json "$out/boot.json"
node tools/bench/release.cjs --build $testBuild --scenario routes --json "$out/routes.json"
node tools/bench/release.cjs --build $testBuild --scenario lines  --json "$out/lines.json"
node tools/bench/release.cjs --build $testBuild --scenario skip   --json "$out/skip.json"
node tools/bench/release.cjs --build $testBuild --scenario menu   --json "$out/menu.json"
```

- `boot` 只测一次冷启动，沿用其他场景首页可操作、没有弹窗遮挡的检查，随后退出。多次测量须分进程运行，交替测量改前和改后，保留各轮结果。其余场景也会记录启动数据
- `coldMs` 使用单调时钟计时。另在 `startupMs` 中按启动时的系统时间对齐宿主日志和 WebView 的导航、文档解析、首次内容绘制等时间点，单位为毫秒。各阶段可能重叠，缺失的时间点不填零，不能把这些数相加当作总耗时
- 每次新建进程、WebView2 配置和 100 部作品的合成库，含 400 次阅读、2,000 条对话、500 个词和 800 次查询。冷启动从创建宿主前开始，到首页发出 ready、库按钮可用且经过两帧，包含连接调试端口耗时。保留操作系统文件缓存
- 按副本 `web/about.js` 的版本在新配置中预置「当前版本不再提示」。合成数据已达到转职等级，在临时目录预选火元素。测得的是已有库、已看过本版提示用户的进程冷启动。首屏或采样时如有主窗口弹窗遮挡，本轮报错，改前改后都应使用同一版脚本
- routes 循环 18 次。依次点击库、左栏作品和首页，等目标内容连续两帧存在。详情要求作品 ID 对上、标题与统计已挂载。记录第一次、中位数和 P95
- lines 用默认逐字显示回放 1,000 句。skip 发送按住 Ctrl 时的 readerInput 消息，连续快翻 3,000 句。两组分开比较，默认速度为每秒 35 字，不能拿快翻耗时替代默认首字耗时
- 换句从阅读层 galStatus 收到本句开始，检查本句序号、首字、逐字隐藏标记和实际可见性。同一个可见首字跨过一次动画帧才计时，再送下一句。帧边界是浏览器绘制机会的近似值，不能测到屏幕扫描输出
- 无游戏回放在下一帧按 galHitRegions 的序号模拟 regionShown 确认，保留原有消息转发。时间不含游戏钩子、原生传输和真实窗口区域应用。menu 通过与 Alt+T 相同的入口开关 80 次。真实游戏需另测
- 启动只起窗口桥接（reader-startup.log 记 standby），阅读层窗口第一次需要时才建。idle、routes 在 standby 或 ready 后开始；lines、skip、menu 先按 Alt+T 同样的方式建阅读层窗口，`readerOpenMs` 记从请求到阅读层 ready 的毫秒数；idle 跑完最后也建一次，记首次创建耗时。主窗口这时不会被阅读层抢走焦点，和旧版比空闲 CPU 要两边都加 `--front`
- 就绪 3 秒后开始取 5 秒空闲样本。每组按进度取样，结束时静置 750 毫秒再次采样，最后单独报告一次 GC 后的页面对象数。可用 `--count` 改次数，未跑满检查 completed，不能与完整组等同
- 采样器用隔离桌面工具相同的 .NET 编译器在临时目录构建。按宿主 PID 和父子关系合计工作集、私有提交量、句柄和整机 CPU 百分比。工作集可能重复计算共享页，CPU 用相邻快照均存在且创建时间一致的进程算差值，除以采样器的实际读数间隔 `intervalMs` 和逻辑处理器数。短命进程可能漏计。children 每行是进程名、工作集 MiB、私有 MiB。JS 堆和节点数仅代表被测页面。使用相同 CPU 亲和性和相近负载，单组测试上限 120 秒

用户能感觉到的热路径，用 `tools/bench/run.cjs` 测。每个提速 PR 用同一套基准报前后数据；改了热路径的 PR 也应跑一下相关的几项。

## 怎么跑

```
node tools/bench/run.cjs                       不依赖仓库外部的项（服务端、数据库、封包、Anki）
node tools/bench/run.cjs --only page.home      只跑名字以此开头的项（逗号分隔多个）
node tools/bench/run.cjs --runtime <安装目录>\runtime   加上分词、注音、点读、词典（只读链接已安装 MeguLit 的 python/reading/dictionaries）
node tools/bench/run.cjs --edge                加上真实页面（无头 Edge，独立配置目录，不在桌面上开窗口）
node tools/bench/run.cjs --edge --runtime <安装目录>\runtime   加上阅读层页面（web.reader-*：真实阅读层页面 + 真实 Reader 与分词）
node tools/bench/run.cjs --json <文件>         同时写 JSON
node tools/bench/run.cjs --list                列出全部项
```

- 每一项在自己的 node 进程里、在新建的临时 `MEGULIT_ROOT` 上跑：第一轮（first）是冷的第一次调用，之后各轮取中位数和 p95。不读写真实安装和用户目录。
- 合成数据（`tools/bench/fixture.cjs`，固定随机种子）：2000 部游戏、4000 次阅读、2 万条对话、5000 个生词（各带例句）、8000 次查词。
- 页面项：真实 `web/` 界面 + 真实服务进程（`validation/library-views-perf.cjs` 的测试通道）。「打开」= 点标签到「没有在途的服务请求、页面 DOM 150 ms 内不再变」的最后一次变动；从「关于」页切过去计时。`web.boot` 是打开页面到首页就绪（`window_action ready`）再到稳定。
- 机器负载会让绝对值浮动（同一台机器上开着别的会话时，冷启动类数字能差一倍）。比较前后请在同一台机器、相近负载下各跑一次，看中位数。

## 基线（2026-12-08，main b3d97efaa）

16 核 Windows 11 台式机，Node 22，Edge 无头。单位 ms。

| 项 | 内容 | 第一次 | 中位数 | p95 |
|---|---|---:|---:|---:|
| service.start | 服务进程冷启动到首页数据返回（2000 部游戏） | 4125 | 4641 | 4706 |
| store.open | 每个请求都要打开一次数据库（建表、迁移检查） | 43 | 8.9 | 24 |
| page.home | 首页 / 游戏库数据（2000 部游戏） | 4014 | 3464 | 4264 |
| page.history | 历史页：阅读记录 | 55 | 21 | 31 |
| page.dialogue | 历史页：对话记录（1000 条） | 1086 | 820 | 1231 |
| page.settings | 设置页数据 | 174 | 78 | 117 |
| page.vocabulary | 生词本（5000 词） | 146 | 61 | 74 |
| page.study | 学习页：本作生词 | 502 | 271 | 524 |
| page.statistics | 学习统计 | 129 | 101 | 111 |
| reader.word_states | 阅读层单词状态批量查询（一句 200 个词形） | 14 | 21 | 106 |
| library.scan | 游戏库扫描（300 个文件夹，不联网） | 863 | 1357 | 1848 |
| archive.xp3 | XP3 封包：2 万个剧本的索引与读取（约 60 MB） | 12561 | 14490 | 24825 |
| anki.sync | Anki 同步（5000 张已关联卡片） | 2304 | 2592 | 3468 |
| learn.first-line | 阅读层第一句台词：分词+注音+词典（含词典加载）；之后每句 | **14887** | 4.0 | 54 |
| learn.lookup | 点读：点一个词到释义 | 12 | 0.17 | 5.3 |
| learn.dictionary | 词典页本地查词（冷启动含词典加载） | **9422** | 12 | 18 |
| novel.annotate | 小说 2 万字章节注音（无缓存） | 1708 | 1058 | 1088 |
| web.boot | 主界面冷启动到首页可交互（2000 部游戏） | 8217 | 13162 | 14808 |
| web.library | 游戏库页打开（页面已有首页数据） | 12 | 2.7 | 4.4 |
| web.home | 首页打开 | 29 | 32 | 91 |
| web.history | 历史页打开 | 34 | 30 | 41 |
| web.community | 社区（排行榜）页打开（离线） | 43 | 22 | 24 |
| web.settings | 设置页打开 | 155 | 18 | 19 |
| web.settings-search | 设置搜索：输入到结果画完 | 16 | 10 | 15 |
| web.reader-line | 阅读层：收到一句台词到注音画出（真实页面+真实分词） | 4878 | 47 | 68 |
| web.reader-click | 阅读层：点一个词到查词卡出现（真实鼠标事件） | 95 | 25 | 38 |

## 剖析结论（瓶颈清单）

用 `node --cpu-prof` 和 inspector Profiler 剖析上面的慢项，结论：

1. **阅读层第一句 15 s、词典页第一次查词 9 s**：`core/learning-native.cjs` 的 `load()` 和 `core/reading.cjs` 的读音索引各自完整解析一遍 68 MB 的 `jmdict.json`，中文界面也把 76 MB 的 `jmdict.english.json` 一起解析；全在服务主线程同步进行，堆涨到约 730 MB，GC 近 2 s，期间所有其他请求都卡住。
2. **首页 / 游戏库 3.5–13 s（2000 部游戏，程序文件在磁盘上时更慢）、服务冷启动到首页 4 s+**：`store.games()` 每部游戏都要判定作品号（`game-detail.cjs` `workIdentity`）：对 120 个 Seed 逐个打分（每次都重新算 NFKC 折叠、引擎名、标题 SHA-256），每次重新读取并解析 `exe-hashes.json`，向上三层探测 `steam_appid.txt`（不存在时抛异常）；一次首页请求里这套判定还重复两到三遍（`games()`、`refreshInBackground()`/`pending()` 里的 `wanted()`）；循环里反复 `require()`（仓库根没有 package.json，冷的 `require` 要向上找，首次首页光这一项 3 s）；每部游戏的「关联单词」相关子查询没有 `game_id` 索引，全表扫 `examples`。Windows 上每次 stat 约 70 µs，每部游戏每次首页十几次。
3. **对话记录 0.8–2.8 s**：每条对话找译文时对 `examples` / `saved_sentences` 按 `text` 全表扫描（没有索引），1000 条就是 1000 次全表扫描，每次还重新 prepare。
4. **每个请求固定 9–24 ms**：`openStore` 每次都执行整份建表 SQL、十几项迁移检查和多个迁移模块。
5. **Anki 同步 1.1–2.6 s**：每张卡片写关联时都经 `link()` 重新执行一遍建表与迁移检查（`schema()`），每条语句每张卡都重新 prepare；逐卡在事务外查 `anki_links`。
7. **全局：事务外的每条 SQL 约 90 µs**：数据库是 `journal_mode=delete`，事务外每条语句都重新加锁、检查日志文件。
6. **XP3 封包读取 12–14 s（2 万个剧本）**：`xp3.read` 每个条目都 open/close 一次文件（Windows 上 open 很贵），`parseKs` 正则开销次之。

各项提速 PR 的前后数据（与 main 在同一台机器上交替跑、取较好的一次；机器同时有别的会话，绝对值浮动大，看倍数）：

| PR | 项 | 前 | 后 | 倍数 |
|---|---|---:|---:|---:|
| #2044 首页/游戏库 | page.home 中位数（2000 部游戏） | 2952–3174 ms | 450–467 ms | 6.3–7.1× |
| #2044 | page.home 第一次（冷进程） | 3124–3167 ms | 722–742 ms | 4.3× |
| #2044 | service.start 进程启动到首页数据 | 3330–3435 ms | 871–934 ms | 3.8× |
| #2046 词典只解析一次 | learn.first-line 第一句（冷） | 8734 ms | 3534 ms | 2.5× |
| #2046 | learn.dictionary 词典页第一次查词 | 9008 ms | 3299 ms | 2.7× |
| #2046 | 第一句后堆占用 | 878 MB | 576 MB | −34% |
| #2047 对话记录 | page.dialogue 中位数（1000 行） | 1887 ms | 265 ms | 7.1× |
| #2054 Anki 同步 | anki.sync 中位数（5000 张卡） | 1088 ms | 88 ms | 12× |
| #2061 openStore | 每个请求打开数据库 | 10.0 ms | 3.0 ms | 3.3× |
| #2070 词典索引（叠在 #2046 上） | learn.first-line 第一句（冷，索引已建） | 9969 ms | 644–986 ms | 10–15× |
| #2070 | learn.dictionary 词典页第一次查词 | 7902 ms | 590–784 ms | 11–13× |
| #2070 | 阅读层页面第一句到注音（web.reader-line 第一次） | 4878 ms | 54 ms | 90× |
| #2070 | 第一句后堆占用 | 870 MB | 6 MB | — |
| #2074 XP3 一次扫描只开一次封包 | archive.xp3 中位数（2 万剧本） | 6690 ms | 3709 ms | 1.8× |
| #2080 小说注音段落并发 | novel.annotate 中位数（2 万字，叠在 #2070 上，13 次交替） | 719 ms | 369 ms | 1.87× |
| #2093 dictionaryWords 预判 + 分词辅助进程 | novel.annotate 中位数（叠 #2070+#2080，13 次交替） | 387 ms | 198 ms | 1.97×（对 #2070 共 3.7×） |

## 没做到 100 倍的地方和原因

- **阅读层第一句 / 词典首查**：#2070 之后冷启动 0.6–1 s，剩下的主要是 Python（Sudachi）分词进程启动。词典索引首次由服务在启动 20 s 后在工作线程里建（约 15 s，cache 里约 200 MB）；建好之前仍走 JSON 路径（#2046 的速度）。运行时包若带上 `tools/build-jmdict.cjs` 产出的 `jmdict-index.sqlite`，第一次启动就是快的，这属于发布流程。
- **首页（约 6.6×）**：缓存只在一次首页计算内有效（CI 抓到第一版把答案留到下一轮事件循环、异步流程读到旧文件，已改）；之前写的 57× 是被同一缺陷放大的（基准几轮请求落在同一宏任务里共用了缓存）。剩下的主要是每部游戏 2 次 stat（Windows 每次约 70 µs）和 120 个 Seed 的打分（标题包含匹配和正则无法直接建索引）。
- **小说章节注音（叠在 #2070 上共 3.7×：742 → 198 ms）**：#2080 段落并发后瓶颈在主线程 JS（`dictionaryWords` 对大多数拼接都算一遍读音再查词典）；#2093 先查索引再算读音，主线程空出后单个 Python 分词进程成了瓶颈，再加最多 2 个辅助分词进程（各约 170 MB，只在整章注音时起，空闲 1 分钟退出）。只做 JS 减量或只加进程池都几乎没有变化，两者叠加才见效。第一章仍约 0.44 s（辅助进程启动约 1 s）。
- **XP3 封包读取（1.8×）**：逐条「复用句柄 + 比对 mtime/size」实测只有 1.25×（Windows 上 stat 本身要开一次句柄，和 open 一样贵），改成一次扫描一次打开、按文件顺序批量读。剩下的时间在剧本解析（parseKs、语音标记、选项扫描），未动。
- **阅读层页面（web.reader-*）**：台词上屏约 15–35 ms、注音约 45 ms、点击到查词卡约 25–40 ms（第一次约 100 ms）。剖析页面侧：最大的是命中区域上报（`modules/interaction.js` report，打字机每帧一次），它的耗时是被提前的样式/布局计算——那一帧本来就要做；把其中重复的 `getComputedStyle` 提到循环外实测无变化，已撤回。没找到值得改的前端瓶颈。
- **事务外每条 SQL 约 90 µs（未改）**：改 WAL 能让所有读请求受益，但牵涉备份/还原对 `-wal` 文件的处理，留给维护者决定。
- **页面打开（web.*）**：首页、游戏库、历史、社区、设置在页面已有数据时都在几十毫秒内画完，瓶颈在服务端数据（见上）。
