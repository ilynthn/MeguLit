# 隐含前提审计

逐模块列出代码默认成立、但没有写出来的前提（编码、非空、有序、唯一、文件存在、时钟、并发写同一文件……），每条给出结论：

- **证明**：有测试固化（多为 `validation/prop-*.test.cjs` 的属性测试，固定种子和次数），测试名写在「依据」里。
- **调用方保证**：模块本身不检查，但所有调用方都满足；「依据」写调用方的代码位置。调用方变了要重新看。
- **反例**：前提不成立，给出最小反例和用户能看到的后果；修复走单独 PR（写 PR 号），没修的标「待修」。
- **未证明**：暂时既没测试也没找到反例，写清楚缺什么。

属性测试的写法见 `validation/helpers/prop.cjs`；每个属性测试按编号引用 [bug-ledger.md](bug-ledger.md) 里的条目。本地加大次数找反例：`MEGULIT_PROP_RUNS=20000 node --test validation/prop-<模块>.test.cjs`，换种子用 `MEGULIT_PROP_SEED`。

## 汇总

| 模块 | 证明 | 调用方保证 | 反例 | 未证明 |
|---|---|---|---|---|
| hook 文本去重 | 7 | 0 | 2 | 0 |
| 翻译上下文预算 | 6 | 1 | 0 | 1 |
| 封包读取 | 5 | 0 | 1 | 1 |
| 设置存储与迁移 | 3 | 1 | 2（待修） | 1 |

## hook 文本去重

`core/line-once.js`（整句重画、注音副本折叠、舞台说明）、`core/repeat-normalizer.cjs`（按流学习的重复因子）。台账：782ae48b2、#1306（#1128）、E215、66c95bd37。测试：`validation/prop-line-once.test.cjs`。

| # | 前提 | 结论 | 依据 |
|---|---|---|---|
| 1 | 一帧里同一整句（3 个字母以上）画了 k 次，结果是这句一次；重放同一帧结果不变 | 证明 | `782ae48b2 #1128: a whole sentence drawn 2-6 times…`；`collapse never returns more text… and is stable on its own output`（幂等、不变长） |
| 2 | 互不相同的几句拼成一帧时原样保留（不按「相似」误删） | 证明 | `a frame of different sentences is drawn as it came`（前提：两两不是汉字/假名变体，且没有一句是后一句的开头） |
| 3 | `variant(a,b)` 与参数顺序无关 | 证明 | `variant() is symmetric` |
| 4 | 编码：输入是合法 UTF-16，输出也合法（不切开代理对）；空帧、`null` 不报错 | 证明 | `well-formed text in, well-formed text out…` |
| 5 | 每句都画 k 次的流，学到因子后每句只出一次，句子自己内部的重复保留 | 证明 | `E215 66c95bd37: a stream drawing every line k times…` |
| 6 | 不重复的流原样通过（不靠字符串相等删字） | **反例** | 连续三句各自带一段三连重复：`「ねえねえねえ」「ほらほらほら」「待って待って待って」` → 第三句显示成 `「待って」`；`「本当に本当に本当に？」` → `「本当に？」`。根因：流的重复因子把句内重复也算成「整句副本」的证据。修复：PR #2012（回归测试 `validation/repeat-normalizer-evidence.test.cjs`） |
| 7 | 逐字双发按「字」去重 | **反例** | 含 BMP 外汉字（`𠮷`、`𩸽`）的行逐字双发时不去重：`𠮷𠮷野野家家…` 原样显示。根因：`charFactor` 和去重循环按 UTF-16 码元比较。修复：PR #2012 |
| 8 | 记忆有界：流再多也只记最近 64 个，每流 5 行 | 证明 | `the normalizer keeps a bounded memory…` |
| 9 | `runs()` 拼回去就是原文（换行除外） | 证明 | `runs() covers the block…` |

## 翻译上下文预算

`core/context-budget.cjs`（`pick`、`migrate`）和它在 `core/providers.cjs` 里的调用。台账：#1455、#1306（#1128）。测试：`validation/prop-context-budget.test.cjs`。测试同时兼容按 token 计（`TOKENS`/`lineTokens`）和按字数计（`CHARS`/`lineChars`，PR #1994）两种预算。

| # | 前提 | 结论 | 依据 |
|---|---|---|---|
| 1 | 送出的前文不超过行数上限，也不超过预算 | 证明 | `#1455: the window stays within the line limit and the budget…` |
| 2 | 前文按原顺序、只含翻译句之前的句子，且是最近的一段（中间不缺句） | 证明 | 同上 |
| 3 | 预算够时窗口从块边界开始，能放下的一句不丢 | 证明 | `with room to spare the window is every line since the block boundary…` |
| 4 | 同一块里连续几句的窗口从同一句开始（服务商前缀缓存命中） | 证明 | `consecutive lines of one block open their window on the same line…` |
| 5 | 位置 `position` 严格递增 | 调用方保证 | `pick` 自己不检查（位置重复时能超过行数上限）。调用方：`core/providers.cjs` `rememberSource` 没给位置时 `serial` 自增；给位置的只有 `services/script-prefetch.cjs`，用的是 `services/original-text.cjs` `upcoming()` 的 `contextAt`，是递增的剧本行号，每次预取前 `clearContext()` |
| 6 | 翻译句不进自己的前文 | 证明 | `#1128 #1455: through the service, the context is earlier shown lines only…`（真实 `createTranslationService`，假模型记录请求） |
| 7 | `migrate()` 只跑一次、不改用户自己选的值和其他键，第二次不重写文件 | 证明 | `migrate() runs once, keeps the user's own values…` |
| 8 | 并发写同一个 `preferences.json` | 未证明 | `migrate()` 读改写之间没有锁，靠 tmp+rename 保证文件完整；只在 `services/runtime.cjs` 构造时同步调用一次，同进程里没有别的写者。两个 MeguLit 实例同时启动时是否会丢写，依赖单实例机制，未测 |

## 封包读取

用户自己选的文件进来的读取器：`core/zip-extract.cjs`（日文原版导入、EPUB、热更新、词典、远程游戏）、`core/nitroplus-npk.cjs`（NPK2/NPK3、沙耶の唄（沙耶之歌）2003 版 script.pak）、`core/nitroplus-npa.cjs`（N2System 的 NPA）、`services/original-engines/lzma.cjs`（Unity 资源包）。台账：E327、#995、E580、E700。测试：`validation/prop-pack-readers.test.cjs`，用测试里的参考写入器生成包，再做三种损坏：截断、改字节、尾部加垃圾。

| # | 前提 | 结论 | 依据 |
|---|---|---|---|
| 1 | 合法的包读回来逐字节相同（zip 存储/deflate、UTF-8 名；NPK2；不加密的 NPA，压缩与否） | 证明 | `E327: a zip reads back…`、`#995 E580: an NPK2 reads back…`、`NPA: an unencrypted archive reads back…` |
| 2 | 截断或损坏的 zip 不崩溃，只抛 `IMPORT_*`（界面有三语文案），读出的成员不超过上限；有上限和无上限两种调用都测 | 证明 | `E327: … a damaged one throws only IMPORT_* codes` |
| 3 | 损坏的 NPK2 索引只抛 `NPK_NOT_NPK2` / `NPK_HEADER` / `NPK_KEY`；损坏的 NPA 索引只抛 `NPA_*` | 证明 | `#995 E580: …`、`NPA: …` |
| 4 | 损坏的数据段报读取器自己的错误码 | **反例**（修复：PR #2017） | 沙耶の唄（沙耶之歌）2003 版 `script.pak` 截断后，`readPak` / `read()` 抛 zlib 的 `unexpected end of file`、`incorrect data check` 或 `RangeError`；NPK2 数据段改一个字节，`npkData` 抛 OpenSSL 的 `bad decrypt`。这些消息不在 `web/app.js` 的错误表里，导入页把原文当提示显示。修复 PR #2017（回归测试 `validation/npk-pak-damaged.test.cjs`）：在 `core/nitroplus-npk.cjs` 把这几处包成 `PAK_DATA` / `NPK_DATA`，并在 `web/app.js` 三种语言的错误表里加文案 |
| 5 | LZMA 遇到随机字节在限定时间内返回或抛 `LZMA_*`，输出不超过给定大小 | 证明 | `E700: LZMA on random bytes…` |
| 6 | 加密的 NPA（按作品的密钥表） | 未证明 | 参考写入器只写不加密的包；加密分支（`keyTable`、`entryKey`）只有 `validation/` 里的真实样本例子测试 |

## 设置存储与迁移

`services/settings.cjs`（设置页的 `save` / `read`）、`services/store.cjs` 的 `readJSON`，以及启动时跑一次的迁移：`services/font-follow-migration.cjs`、`hook-profile-migration.cjs`、`japanese-font-migration.cjs`、`ruby-font-migration.cjs`、`wait-marker-migration.cjs`。台账：E451、637a9c7ca、#1985、f9832f058、#1672、#1353、44e826749。测试：`validation/prop-settings.test.cjs`。设置页正被其他会话改，本节只加测试和记录反例，不改业务代码。

| # | 前提 | 结论 | 依据 |
|---|---|---|---|
| 1 | 任一分组、任一字段，设置页保存的值读回来就是保存的值（数字按字段范围夹住、按步长取整）；把读回的整张表单再存一次，什么都不变 | 证明（前提：已有 `gal-preferences.json`，即玩过一次游戏） | `E451 637a9c7ca: a value saved for any field reads back as saved…`（临时 `MEGULIT_ROOT`，路径带空格和日文） |
| 2 | 每个一次性迁移跑第二次什么都不改（不重写文件），不改它不负责的键（全局设置、文字预设、每部作品的 Alt+T 设置和历史），读不了的文件（不是 JSON、数组、`null`）原样不动 | 证明 | `… runs once, keeps every key it does not own, leaves an unreadable file alone`（五个迁移各一项）。等待符迁移会给 `prefs` 不是对象的作品补上它负责的两个键，这是设计行为 |
| 3 | 迁移只跑一次 | 调用方保证 | 每个迁移在 `meta` 表记一个 FLAG，`services/store.cjs` `openStore` 依次调用；文件被锁时 `font-follow` 一族的 `rewrite` 抛错，FLAG 不记，下次启动重试。`wait-marker-migration.cjs` 自带的 `rewrite` 吞掉所有读错误，锁住时也会记 FLAG（这次迁移就丢了；v1.4.1 的迁移，影响面已过） |
| 4 | `save` 接受的值读回来都在（校验与清洗一致） | 调用方保证 | 两处 `save` 比读时的清洗宽：颜色接受 `#rgb` 到 `#rrggbbaa`，`core/game-style.js` 的 `clean` 只留 `#rrggbb`（其他读回来是默认色）；Azure 的 `region` 接受任意文字，`core/preferences.cjs` 只留 `[a-z0-9-]`（其他读回来是空）。设置页的取色器只产生 `#rrggbb`；region 输入框没有限制，输错时保存提示成功但读回为空（体验问题，未单列反例） |
| 5 | 新装（还没有 `gal-preferences.json`）时，文字设置存几次都不变 | **反例**（待修） | 存 `{rubyOffsetY:5, gap:4, japaneseSize:40}`，读回 `8 / -4`；照读回的再存，变成 `11 / -12`、`14 / -20`……每存一次，注音下移 3 px、译文间距少 8 px。根因：`Settings.read('text')` 合并预设时带上 `layoutVersion:22`，会话文件为空，所以合并结果没有 `spacingDefaults:1`，`gameStyle.clean` 把预设里用户自己输的值当成旧存档，又做了一次「注音 +3、间距 -8」的一次性搬移。测试：`fresh install: saving the text settings twice…`（skip，去掉 skip 即失败） |
| 6 | 设置文件是不带 BOM 的 UTF-8 | **反例**（待修） | `services/store.cjs` 的 `readJSON` 和迁移的 `rewrite` 都直接 `JSON.parse`。文件开头有 BOM（PowerShell 5.1 的 `Set-Content -Encoding utf8`、部分编辑器的「UTF-8 with BOM」）时读成 `{}`：设置全回默认，下一次保存把文件里其余的值都覆盖掉；迁移把它当成「没有文件」，FLAG 照记。测试：`a settings file saved with a UTF-8 BOM…`（skip）。修法：读之前去掉开头的 `﻿`（`core/context-budget.cjs` 的 `migrate` 已经这么做） |
| 7 | 两个进程同时写同一个设置文件 | 未证明 | 所有写入都是 tmp+rename（tmp 名带 pid），文件不会写坏；但读改写之间没锁，两个写者会丢一方的改动。是否只有一个写者（单实例）未测 |
