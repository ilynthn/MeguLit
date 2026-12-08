# Ren'Py 内嵌读码表

目标（店主 2026-12-08）：隐藏原文时，对话框里的说话人名字、正文、选项和回想界面只出现 MeguLit 的文字。这份表按 Ren'Py 版本记录每一类文字在哪里读、在哪里写回、怎么隐藏、什么时候清，以及在哪部游戏上实测过。没实测的格子写「未实机」。

改 `native/MeguLitRenpy.py`、给一部 Ren'Py 游戏开 `draw.*` 之前读这一篇。画字协议见 [engine-draw-protocol.md](engine-draw-protocol.md)，以前的隔离实测见 [re-renpy-live.md](re-renpy-live.md)。

## 引擎怎么画字

Ren'Py 的所有文字（对话框、名字、选项按钮、回想、NVL 整页）都是 `renpy.text.text.Text` 这一个可显示对象。它在 `render()` 里发现自己脏了就调 `update()`：把 `self.text` 切成记号、套样式、排版成 `Layout`（逐字 `Glyph`，注音字形 `ruby` 为 2 / 3）。所以只要在 `Text.render` 调原函数之前把它的文字换掉，Ren'Py 就用自己的字体、样式、换行和注音排版画出 MeguLit 的文字，原文一帧都不会排版。

MeguLit 不改游戏文件：`MeguLitRenpy32/64.dll`（`native/renpytext`）注入后在游戏自己的 Python 里每两秒跑一次 `MeguLitRenpy.py`，脚本第一次只装包装函数，后面只检查包装还在。

| 文字 | 游戏怎么给出 | MeguLit 怎么认 |
|---|---|---|
| 正文 | `renpy.character.display_say(who, what, show_function, ...)`；标准 `say` 屏幕 `text what id "what"`，`what_args` 带 `substitute False`（替换变量在 Character 里已经做完） | 包 `display_say` 记下这一句（`what` 和 `DialogueTextTags` 去掉 `{w}` 等之后的文字）；排版前按文字认出对应的 Text |
| 名字 | 同一次 `display_say` 的 `who`；`say` 屏幕 `text who id "who"` | `renpy.display.screen.get_widget('say', 'who')` 的对象身份；NVL 和回想里的名字按说过的名字认 |
| 选项 | `menu` 语句调 `store.menu`（注入前就绑好的别名）→ `display_menu(items)` → `choice` 屏幕的 `textbutton i.caption` | 包 `store.menu` / `renpy.exports.display_menu` 记下有去向的选项文字（值为 `None` 的是标题） |
| 回想 | `Character.add_history` 往 `store._history_list` 追加 `HistoryEntry(who, what)`；`history` 屏幕逐条 `text h.what` | 每帧比对 `_history_list` 的长度和最后一项，变了才重算其中的句子和名字 |
| NVL | `nvl_show_core` 按 `store.nvl_list` 整页重画 | 说过的句子按文字认 |

## 逐版本读码表

| 版本 | Python | 渲染器 | 文本入口 | 写回点 | 隐藏方式（等替换时） | 回想 | 清页 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 8.4（8.4.0.25071206） | 3.12 | gl2 | `display_say`、`store.menu`、`render_screen` | `Text.render` 前 `set_text`（清掉旧的 `start` / `end` 切片） | `Render.alpha = 0` + `renpy.alpha` 着色器 `u_renpy_alpha = 0`（gl2 不看 `alpha`） | `_history_list` | 新的 `display_say`；NVL 的 `nvl_list` 只剩一项时换页 | 自写日文样本（`re-renpy-live.md`） | 回放通过；embedAll 未实机 |
| 8.0–8.3（8.0.3.22090809） | 3.9 | gl2 | 同上 | 同上 | 同上 | 同上 | 同上 | 陰キャラブコメ インシツマシマシ（孤僻爱情喜剧，Steam 版） | 回放通过；未实机 |
| 7.4–7.6 | 2.7 | gl2（默认），gl 可选 | 同上 | 同上 | 同上（`render.models` 为真走着色器，否则 `alpha`） | 同上 | 同上 | 无本机样本 | 静态；未实机 |
| 7.0–7.3（7.3.5.606） | 2.7 | gl / angle | 同上 | 同上 | `Render.alpha = 0` | 同上 | 同上 | 転生してない悪役令嬢はまだ運命を知らない（飛石企画，freem 免费版 1.12） | Python 2.7 编译通过；未实机 |
| 6.99.x | 2.7 | gl / angle | 同上（`get_widget`、`set_text(text, substitute=)` 都在） | 同上 | `Render.alpha = 0` | 6.99.11 起有 `_history_list` 和 `history` 屏幕；更早没有回想屏幕，跳过 | 同上 | 无本机样本 | 静态；未实机 |
| 6.18 以前 | 2.7 | gl | `display_say` 在，`Text.set_text` 的参数可能不同 | `set_text` 被拒时这一个 Text 保持不可见并报 `error embed` | 同上 | 无 | 同上 | 无 | 未做 |

逐项说明：

- **脚本要能当 Python 2 源码跑**：7.x 和更早用 `PyRun_SimpleStringFlags` 执行 `MeguLitRenpy.py` 时没有编码声明，文件必须全是 ASCII（`validation/renpy-embed-all.test.cjs` 检查）。字符串一律 `u''`，游戏给的 `str`（Python 2 的字节串）先按 UTF-8 解码再算键。
- **`render_screen` 在 Cython 模块里**：`renpy/display/render.pyx` 是编译模块，但 `renpy.display.core` 用 `renpy.display.render.render_screen(...)` 按属性取，换掉模块属性就生效；`Text` 是纯 Python 类，`Text.render` 直接换。
- **`display_say` 的分段**（`{w}`、`extend`）：每段调一次 `show_function`，然后只在 `what_text.text[0] == what_string` 时才设 `start` / `end` / `slow`。MeguLit 的文字是一整句：第一段就整句显示；后面几段 Ren'Py 比对不上就不再切片，玩家照常点击推进。`config.developer` 为真（未打包的开发版）时这里会报异常，打包发行的游戏不会。
- **`substitute`**：选项按钮的 Text 会在屏幕更新时用 `self.substitute` 重新替换 `[...]`，所以写回时沿用它原来的 `substitute`，MeguLit 文字里的 `[` 写成 `[[`；`{` 一律写成 `{{`。
- **存档不变**：只改 Text 对象，`store`、`HistoryEntry.what`、`nvl_list` 和存档里的字符串都是游戏原来的。`show text` 这类会进存档的场景层 Text 不在认领范围（它们不是说过的句子、名字或选项）。

## embedAll：游戏只显示 MeguLit 的文字

开关：`draw.embed` 和 `draw.embedAll` 同时为真（`core/profiles/defaults.cjs`，默认都关）。引擎层（`core/profiles/engines/renpy.cjs`）也没有打开，因为阅读层叠画的问题还没修；实测时手动把那一行改成 `settings:{source:{scriptSemantics:true},placement:{scriptLayout:true},draw:{roles:true,embed:true,embedAll:true}}`，然后重启 MeguLit。控制文件头 `#cfg ... embed=1 embedAll=1`。只有 MeguLit 正在隐藏原文（HookBridge 置 `Local\MeguLitRenpyHide-<pid>`，管道连着）时生效；Alt+H 或 MeguLit 退出，所有被换过的 Text 拿回原文、等待中的 Text 恢复可见。

每个 Text 第一次排版前（`prepare`）：

1. 已经是 MeguLit 的文字 → 照常画
2. 认不出角色（不是当前句、名字、当前选项、说过的句子、回想里的句子）→ 照常画，一个字节不动
3. 替换表里有它 → `set_text` 成 MeguLit 的文字再排版：日文 + `{rb}{/rb}{rt}{/rt}` 注音，正文、选项、回想再加一段小一号的中文；名字只加注音
4. 还没有 → 这一帧画成不可见，发一次请求 `ToMe_CHARS ... role=system id=A:<kind> box=0,0,0,0 text=<键>`（kind：line / name / choice / log）。当前句的请求排在它自己的 `ToMe_CHARS` 记录之后发，游戏自带的注音先到 MeguLit

替换到了（控制文件变了）：等待中的 Text 和最近排版过的 Text 都 `redraw`，下一帧进第 3 步；已经换成「只有注音」的 Text 收到译文后换成带中文的版本。

内核和阅读层：

- `core/hook-native.cjs` 把 `A:<kind>` 记录当请求，不进阅读层；`core/engine-draw.cjs` `ask()` 表里已有就把答案再写一次，没有就交给阅读层（脚本对每个键只问一次）；挤出最新 64 句的键，对白记录也可以再问
- `services/reader.cjs` `drawEmbed` 对这种请求一定回答：先回注音，译文到了再回一次；名字只回注音；不是日文的原样回（不然游戏那边一直不可见）
- 正文记录一律 `hidden=0 emb=2`（游戏画，阅读层不画字也不画中文，只做查词定位）；名字和选项替换后报 `emb=2` 和日文部分的逐字框，阅读层只留查词副本，不在旁边再画译文
- 回想一次最多 32 句在等，回来了再问下一批；控制文件只放最新 64 句，脚本自己记得收到过的所有替换（上限 4096）

所以 Ren'Py 不需要阅读层的名字牌 / 选项 / 回想画回通道：这些文字都是游戏自己排版的。

### 不可见的 Text 一定等得到替换（谁负责）

| 环节 | 保证 | 负责方 |
|---|---|---|
| 隐藏开着 | 只在 HookBridge 置了隐藏事件、管道连着时才会让 Text 等待；阅读层没起来、叠层不在游戏上、MeguLit 退出，事件都会复位，所有 Text 立刻拿回原文 | `native/HookBridge.cs`（隐藏事件），脚本 `full_frame` |
| 请求必达 | 每个等待的键都发一次 `A:<kind>`；内核表里已有就把答案再写一遍 | 脚本 `ask`，`core/engine-draw.cjs` `ask()` |
| 回答必回 | 阅读层对这种请求一定回答：注音先回（本地词典，不依赖翻译；注音算不出就回空注音），译文是第二次回答，翻译超时、报错、没配翻译时停在注音版，不会停在不可见；不是日文的原样回 | `services/reader.cjs` `drawEmbed` |
| 键一致 | 两边去掉的空白是同一组字符（JavaScript `\s` 加 U+001F），注音、标签也按同样规则去掉 | 脚本 `blank` / `key_str`，`keyOf` |
| 换代 | 阅读层只在换游戏、解绑时丢掉进行中的回答；那时游戏进程也换了。MeguLit 停止再开始隐藏时，没收到回答的键会重新请求 | 脚本 `restore_full` |
| 回滚、读档 | 重建的 Text 按键查脚本自己记住的替换（最多 4096 句），第一帧就是 MeguLit 的文字，不再请求 | 脚本 `prepare` |

快进（Ctrl）时一句话停留的时间可能比注音回答（本机约百毫秒级）还短，那几句一闪而过时是空的，不会露原文；停下来的那一句在注音到达后显示。

## 实机记录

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
- 请求和替换都按同一个 Text 排版前的文字算键，自定义文本标签改写过的句子也对得上；阅读层换了一轮（绑定别的游戏）时丢掉的回答，在下一次 MeguLit 停止再开始隐藏时重新请求，期间那一句保持不可见
