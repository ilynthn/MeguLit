# Ren'Py 内嵌读码表

目标（店主 2026-12-08、12-10）：隐藏原文时，对话框里的说话人名字、正文、选项和回想界面都不出现游戏原文，由阅读层在原位画；游戏永远不画 MeguLit 的字。这份表按 Ren'Py 版本记录每一类文字在哪里读、怎么隐藏、什么时候清，以及在哪部游戏上实测过。没实测的格子写「未实机」。

改 `native/MeguLitRenpy.py`、给一部 Ren'Py 游戏开 `draw.*` 之前读这一篇。画字协议见 [engine-draw-protocol.md](engine-draw-protocol.md)，以前的隔离实测见 [re-renpy-live.md](re-renpy-live.md)。

## 引擎怎么画字

Ren'Py 的所有文字（对话框、名字、选项按钮、回想、NVL 整页）都是 `renpy.text.text.Text` 这一个可显示对象。它在 `render()` 里发现自己脏了就调 `update()`：把 `self.text` 切成记号、套样式、排版成 `Layout`（逐字 `Glyph`，注音字形 `ruby` 为 2 / 3）。包住 `Text.render`：排版照旧（逐字框从 `Layout` 读），只把这一帧的 `Render` 画成不可见，原文一帧都不会上屏，Text 里的文字不动。

MeguLit 不改游戏文件：`MeguLitRenpy32/64.dll`（`native/renpytext`）注入后在游戏自己的 Python 里每两秒跑一次 `MeguLitRenpy.py`，脚本第一次只装包装函数，后面只检查包装还在。

| 文字 | 游戏怎么给出 | MeguLit 怎么认 |
|---|---|---|
| 正文 | `renpy.character.display_say(who, what, show_function, ...)`；标准 `say` 屏幕 `text what id "what"`，`what_args` 带 `substitute False`（替换变量在 Character 里已经做完） | 包 `display_say` 记下这一句（`what` 和 `DialogueTextTags` 去掉 `{w}` 等之后的文字）；排版前按文字认出对应的 Text |
| 名字 | 同一次 `display_say` 的 `who`；`say` 屏幕 `text who id "who"` | `renpy.display.screen.get_widget('say', 'who')` 的对象身份；NVL 和回想里的名字按说过的名字认 |
| 选项 | `menu` 语句调 `store.menu`（注入前就绑好的别名）→ `display_menu(items)` → `choice` 屏幕的 `textbutton i.caption` | 包 `renpy.exports.display_menu` 记下有去向的选项文字（值为 `None` 的是标题）；剧本经 `store.menu` 弹的菜单从 `choice` 屏幕的 `items` 读（#2090：不写 store） |
| 回想 | `Character.add_history` 往 `store._history_list` 追加 `HistoryEntry(who, what)`；`history` 屏幕逐条 `text h.what` | 每帧比对 `_history_list` 的长度和最后一项，变了才重算其中的句子和名字 |
| NVL | `nvl_show_core` 按 `store.nvl_list` 整页重画 | 说过的句子按文字认 |

## 逐版本读码表

| 版本 | Python | 渲染器 | 文本入口 | 隐藏点 | 隐藏方式 | 回想 | 清页 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 8.4（8.4.0.25071206） | 3.12 | gl2 | `display_say`、`store.menu`、`render_screen` | `Text.render` 返回的 `Render`（不改文字） | `Render.alpha = 0` + `renpy.alpha` 着色器 `u_renpy_alpha = 0`（gl2 不看 `alpha`） | `_history_list` | 新的 `display_say`；NVL 的 `nvl_list` 只剩一项时换页 | 自写日文样本（`re-renpy-live.md`） | 回放通过；embedAll 未实机 |
| 8.0–8.3（8.0.3.22090809） | 3.9 | gl2 | 同上 | 同上 | 同上 | 同上 | 同上 | 陰キャラブコメ インシツマシマシ（孤僻爱情喜剧，Steam 版） | 回放通过；未实机 |
| 7.4–7.6 | 2.7 | gl2（默认），gl 可选 | 同上 | 同上 | 同上（`render.models` 为真走着色器，否则 `alpha`） | 同上 | 同上 | 无本机样本 | 静态；未实机 |
| 7.0–7.3（7.3.5.606） | 2.7 | gl / angle | 同上 | 同上 | `Render.alpha = 0` | 同上 | 同上 | 転生してない悪役令嬢はまだ運命を知らない（飛石企画，freem 免费版 1.12） | Python 2.7 编译通过；未实机 |
| 6.99.x | 2.7 | gl / angle | 同上（`get_widget` 在） | 同上 | `Render.alpha = 0` | 6.99.11 起有 `_history_list` 和 `history` 屏幕；更早没有回想屏幕，跳过 | 同上 | 无本机样本 | 静态；未实机 |
| 6.18 以前 | 2.7 | gl | `display_say` 在，`get_widget` 可能没有 | 同上；名字只能按说过的名字认 | 同上 | 无 | 同上 | 无 | 未做 |

逐项说明：

- **脚本要能当 Python 2 源码跑**：7.x 和更早用 `PyRun_SimpleStringFlags` 执行 `MeguLitRenpy.py` 时没有编码声明，文件必须全是 ASCII（`validation/renpy-embed-all.test.cjs` 检查）。字符串一律 `u''`，游戏给的 `str`（Python 2 的字节串）先按 UTF-8 解码再算键。
- **`render_screen` 在 Cython 模块里**：`renpy/display/render.pyx` 是编译模块，但 `renpy.display.core` 用 `renpy.display.render.render_screen(...)` 按属性取，换掉模块属性就生效；`Text` 是纯 Python 类，`Text.render` 直接换。
- **`display_say` 的分段**（`{w}`、`extend`）：每段调一次 `show_function`，Ren'Py 照旧按 `start` / `end` 切片；每段都是同一个 Text，一直不可见。
- **存档不变**：只改这一帧的 `Render`，Text 的文字、`store`、`HistoryEntry.what`、`nvl_list` 和存档里的字符串都是游戏原来的。`show text` 这类会进存档的场景层 Text 不在认领范围（它们不是说过的句子、名字或选项）。

## embedAll：游戏里不出现原文，阅读层原位画

店主 2026-12-10：任何游戏都不让游戏自己画 MeguLit 的字。内嵌 = 对话框、名字、选项、回想里不出现游戏原文 + 阅读层在原位画。#2043 曾在 `Text.render` 前用 `set_text` 把 MeguLit 的注音和中文交给游戏排版，这条路已撤掉。

开关：`draw.embedAll`（`core/profiles/defaults.cjs`，默认关；不再需要 `draw.embed`）。有种子的游戏仍默认关；没有种子的游戏用下面「没有种子的游戏」一节的分项开关，不用这个总开关。控制文件头带 `embedAll=1`。只有 MeguLit 正在隐藏原文（HookBridge 置 `Local\MeguLitRenpyHide-<pid>`，管道连着）时生效；Alt+H 或 MeguLit 退出，所有 Text 立刻照常画。

名字、选项、回想也可分别用 `draw.renpyNameHide`、`draw.renpyChoiceHide`、`draw.renpyBacklog` 开启，均默认关闭。名字另受全局名字牌开关控制。旧配置首次拆开 `draw.embedAll` 时保留其他角色的值

回想默认认 `history`。自定义屏幕在游戏差分设置 `draw.engineTable = {engine:"renpy", historyScreen:"story_log"}`，屏幕名只接受 ASCII 标识符。回想行按 `_history_list` 核对，缩放分支把裁剪框四角映射到画面坐标后再检查整行。Ren’Py 8.4 的自写屏幕在 1280×720 窗口和 1920×1080 全屏下验证。全屏的虚拟渲染节点和其子节点可能同时列出同一个 Text，按控件和原点保留首次出现的虚拟坐标。未验证商业游戏和完整阅读层

旧组合开关下，每个 Text 排版时（`Text.render`，脚本 `hides`）：

1. 当前句（`display_say` 记下的 `what`）→ 画成不可见，和普通隐藏一样
2. 说话人名字（`say` 屏幕的 `who`，或说过的名字）、当前选项的文字、说过的句子、`_history_list` 里的句子和名字 → 也画成不可见
3. 认不出角色 → 照常画，一个字节不动

不可见 = 这一帧 `Render` 的 `alpha = 0`（gl2 另加 `renpy.alpha` 着色器的 `u_renpy_alpha = 0`）。Text 的文字、`store`、`HistoryEntry`、存档都不改，所以不会碰到 #2090 的 PicklingError。

上报（阅读层照这些画）：

| 文字 | 记录 | 阅读层 |
|---|---|---|
| 正文 | 照旧的 `ToMe_CHARS engine=renpy line=N hidden=1 ... rects=`（逐字框） | 原位画，和普通隐藏一样 |
| 名字 | `role=name id=N:0 hidden=1`，逐字框，`text` 为名字 | UiTracker → art-text `originalHidden`，原位画；`speakerPlate` 不再在句子上方另画一个名字 |
| 选项 | `role=choice id=C:<n> hidden=1`，逐字框；菜单返回时空快照 `C:` | 原位画，旁边补译文；点击照样落到游戏的按钮上 |
| 回想 | 回想屏幕（`get_screen('history')`）在时：`ToMe_ENGINE_LOG engine=renpy ev=open`，可见的每一行一条 `role=system id=H:<n> hidden=1`（同一快照，最多 64 行；滚出视口裁剪区的行不报）；关掉时 `ev=close` 和空快照 `H:` | 当前句让开（`core/engine-log.cjs`），回想行原位画 |

隐藏开关切换时：名字、选项、回想先发空快照，再按当前状态重报（关掉隐藏后，开着 `draw.roles` 的名字和选项按游戏自己画的 `hidden=0` 报）。

## 没有种子的游戏（2026-12-23，`renpy.cjs` 的 `uncalibrated`）

没有种子、没有官方差分的 Ren'Py 游戏由引擎自己给出一切，不用逐个校准。有种子的游戏一项都不变（`validation/profile-snapshot.test.cjs`、`uncalibrated-gates.test.cjs`）。

| 键 | 作用 |
|---|---|
| `source.engineLines` | 脚本报出的句子（文字、逐字框）就是台词，每句只交一次。报过一句以后，这个进程里 LunaHook 的 `PyUnicode_Format` 文本流不再当台词，存档名、变量拼接、界面文字不会混进来 |
| `source.engineLinesFirst` | 脚本说自己已就位（`uncalibratedReady`）后，报出第一句之前文本流也不当台词：Ren'Py 在标题和读条时会先格式化后面的几十句，文本流把它们拼成一大段交出来。脚本说跟不上时立刻放行；连续三段短文本都没被报出来也放行，超过 300 字的不是一句台词，不放行 |
| `hide.engineOnly` | 桥从不往文本流写回空白。`PyUnicode_Format` 的返回值就是剧本字符串，写成空白会把 `what` 弄坏（见下面 7.3.5 第一轮） |
| `hide.preflight:false`、`drawsHidden`、`glyphTrial:false`、`engineAlone`、`awayWithoutLine`、`engineResync` | 直接用脚本的隐藏，不等试隐藏，也不挂字形钩子 |
| `page.reportClear` | 控制文件多一行 `#clearline`，脚本改为每帧跟踪（下一段） |
| `page.engineRows`、`engineRowsFit`、`pageVerdict` | NVL 整页按脚本给的行画 |
| `draw.renpyNameHide`、`renpyChoiceHide`、`renpyBacklog`、`placedRubyFit` | 名字（仍受名字牌开关控制）、选项、回想在原位画，注音按行距缩 |

`#clearline` 的跟踪（`Core.follow`）：每帧走一遍渲染树，把页面上的句子和屏幕上的 Text 对上，位置、版面、隐藏状态变了就重报（同一句 50 ms 内最多一次）；句子离开画面就发一条空记录，再把还在的句子重报。这样打开菜单、存读档界面、隐藏对话框、`{w}` 分段、NVL 滚动时，阅读层跟着走，不留残影。画成不可见的 Text 如果还在画面上却没有对应的句子（剧本从别处改了文字），马上恢复游戏自己的显示。任何异常都会恢复全部 Text、发空记录、停止跟踪，游戏照常显示；一次查找超过 2 ms 就按比例放慢。

回放：`validation/renpy-uncalibrated.test.cjs`（`native/renpytext/selftest/host.py --sink-follow`）。

## 实机记录

下面 12-08 两轮测的是已撤掉的 `set_text` 写回路线，留作 Ren'Py 侧的历史（存档、HookBridge 放行、控制文件时序这几条对现在的路线仍然成立）。12-10 的不可见路线还没实机。

### 7.3.5（転生してない悪役令嬢はまだ運命を知らない，12-08 第一轮，完整测试版 MeguLit）

- 桥在 Python 2.7 里装上（`renpy positions loaded / connected / ok`）。游戏自己用自己的对话框排出 MeguLit 的文字：日文 + `{rb}{rt}` 注音 + 小一号中文。回滚后马上是 MeguLit 的文字，不再请求
- 这一轮发现并已修好的问题：
  1. **游戏日文字体没有简体字**：中文那行缺字。中文段改用系统中文字体（`{font=<Windows\Fonts\msyh.ttc 等>}`）
  2. **控制文件晚于第一句到达**：切到全内嵌时，之前已经排版的 Text 没有重画。现在任何时候都记住最近排版的 Text，切换时撤销旧的透明并重新定位
  3. **HookBridge 的引擎放行**：要求每一句都有 `hidden=1` 确认，两句没确认就关掉放行，LunaHook 在 `python27.dll!PyUnicodeUCS2_Format` 上的通用流把台词写回成全角空白（回滚后 `what` 全是 U+3000，对话框空着）。现在请求记录一律 `hidden=1`，已有替换的句子补一条 `A:shown`，内核只把它当确认
  4. **存档崩溃**：main 上本来就有的缺陷，注入后 `store.menu` 被换成闭包，存档报 PicklingError。单独修在 #2090：不写 store，包装函数按模块名可 pickle，剧本选项改从选项屏幕识别；本表的选项识别也改成在排版之前从选项屏幕读
### 第二轮（12-08 22:00Z）

- 存档（#2090）：7.3.5 和 8.0.3 在四种状态（不开 MeguLit、main 版脚本、#2090 脚本、关掉 MeguLit 重启）下都验证过：旧档完好，没有半截文件。详见 #2090
- 全内嵌构建、完整测试版：7.3.5 存档、读档都正常，读档后对话框是游戏排出的 MeguLit 文字
- 叠画还没解决：
  - 已查明：阅读层处于 `megulit-anchor-mode`，`body` 上没有 `megulit-place-game-drawn`
  - 内核侧每句都判为「游戏自己画」（hook-events 里是 `placement not placed: line N is drawn by the game itself (hidden=0)`），并发出了 `textPlace visible embedded=2`
  - 但 `web/reader/modules/text-place.js` 的 `gameDrawn()` 没有成立。疑似 Ren'Py 属于页面引擎（`PAGE_ENGINES` 里有 renpy）：`ToMe_RENPY begin` 的页面消息，或者 LunaHook 新句到达的先后顺序，把 `drawnByGame` 清空了
  - 下一轮在阅读层页面里读 `drawnByGame` 和 `readerLine()` 确认
- 待下一轮：叠画、选项、回想、自动、关隐藏再开；8.0.3 的全内嵌
- 还没测：8.0.3、8.4

## 没做的

- 6.18 以前的 `Text` 接口
- 自定义屏幕里不叫 `who` 的名字控件：说过的名字按文字也能认出来，但名字是图片的游戏不在此列
- 使用自建历史数据、没有 `_history_list` 对应条目的回想界面
