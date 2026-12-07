# 性能基线与基准

用户能感觉到的热路径，用 `tools/bench/run.cjs` 测。每个提速 PR 用同一套基准报前后数据；改了热路径的 PR 也应跑一下相关的几项。

## 怎么跑

```
node tools/bench/run.cjs                       不依赖仓库外部的项（服务端、数据库、封包、Anki）
node tools/bench/run.cjs --only page.home      只跑名字以此开头的项（逗号分隔多个）
node tools/bench/run.cjs --runtime <安装目录>\runtime   加上分词、注音、点读、词典（只读链接已安装 MeguLit 的 python/reading/dictionaries）
node tools/bench/run.cjs --edge                加上真实页面（无头 Edge，独立配置目录，不在桌面上开窗口）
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

## 剖析结论（瓶颈清单）

用 `node --cpu-prof` 和 inspector Profiler 剖析上面的慢项，结论：

1. **阅读层第一句 15 s、词典页第一次查词 9 s**：`core/learning-native.cjs` 的 `load()` 和 `core/reading.cjs` 的读音索引各自完整解析一遍 68 MB 的 `jmdict.json`，中文界面也把 76 MB 的 `jmdict.english.json` 一起解析；全在服务主线程同步进行，堆涨到约 730 MB，GC 近 2 s，期间所有其他请求都卡住。
2. **首页 / 游戏库 3.5–4 s（2000 部游戏）、服务冷启动到首页 4 s+**：`store.games()` 每部游戏都要判定作品号（`game-detail.cjs` `workIdentity`）：对 120 个 Seed 逐个打分（每次都重新算 NFKC 折叠、引擎名、标题 SHA-1），每次重新读取并解析 `exe-hashes.json`，向上三层探测 `steam_appid.txt`（不存在时抛异常）；一次首页请求里这套判定还重复三遍（`games()`、`pending()`、`refreshInBackground()`），循环里还反复 `require`。
3. **对话记录 0.8–1.2 s**：每条对话找译文时对 `examples` / `saved_sentences` 按 `text` 全表扫描（没有索引），1000 条就是 1000 次全表扫描，每次还重新 prepare。
4. **每个请求固定 9–24 ms**：`openStore` 每次都执行整份建表 SQL、十几项迁移检查和多个迁移模块。
5. **Anki 同步 2.6 s**：每张卡片写关联时都经 `link()` 重新执行一遍建表与迁移检查（`schema()`），每条语句每张卡都重新 prepare。
6. **XP3 封包读取 12–14 s（2 万个剧本）**：`xp3.read` 每个条目都 open/close 一次文件（Windows 上 open 很贵），`parseKs` 正则开销次之。

各项提速 PR 的前后数据见下表（随 PR 合并更新）。

| PR | 项 | 前（中位数） | 后（中位数） | 倍数 |
|---|---|---:|---:|---:|
