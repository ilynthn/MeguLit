# SiglusEngine 内嵌读码表

SiglusEngine 的对话框文字怎么读、怎么让游戏不画原文，按引擎版本逐版登记。改 Siglus 的钩子、给一部 Siglus 游戏开 Seed 之前读这一篇。画字钩子的逆向过程和签名细节在 [engine-draw-native.md](engine-draw-native.md) 的 SiglusEngine 一节，上报格式在 [engine-draw-protocol.md](engine-draw-protocol.md)。

## 两条通道

| 通道 | 位置 | 做什么 | 开关 |
|---|---|---|---|
| 文本流 | LunaHook `EmbedSiglus`，挂在 `msg::add_msg` 入口（`native/megulithook/Siglus.cpp` ScenarioHook） | 读每次排版的字符串；写回开着时把字符串换成空白，引擎照空白排版 | 一直有，写回由桥接按「隐藏游戏原文」决定 |
| 画字 | `vector<moji>::push_back`、`msg::clear`、`msg::frame`（`native/megulithook/SiglusDraw.h`，按结构找，不写死地址） | 每个字的角色、文字区内坐标、字号、颜色、注音；可在这里把字码换成全角空格（源头隐藏） | 控制文件 `#cfg … roles=1`（`draw.roles`）上报，`srcHide=<位>`（`draw.sourceHide`）隐藏；都没有就不装钩子 |

写回要等桥接答复，答复晚了这一句就照原文画出来（2026-12-08 CLANNAD 实机：「そう、雪だ。」答复晚 136 ms，原文留在对话框）。源头隐藏在游戏进程内当场决定，不等任何答复；引擎自己的字符串、回想记录、已读判定都不变，排版位置也是原文的位置。

## 角色

`push_back` 的调用点和 `add_msg` 的调用方合起来给出角色：

| 角色 | 引擎里是什么 | 怎么认 | `srcHide` 位 | 隐藏后谁来显示 |
|---|---|---|---|---|
| line | `mwnd.print` 的正文，加上它的注音字 | push 调用点 print / ruby，`add_msg` 返回地址 = 台词调用方 | 1 | 阅读层正文（日文 + 注音 + 译文） |
| name | 名字窗（`mwnd.namae`）；写在消息里的名字 | push 调用点 name；或 print + `add_msg` 返回地址 = namemsg | 2 | 阅读层画在名字窗原位（名字窗的屏幕原点来自 `name::frame`）；这一版没有 `name::frame` 签名时退回阅读层名牌（`hookSpeakerPlate`） |
| choice | `mwnd.sel` / `selmsg` 的项 | push 调用点 msgsel | 4 | 阅读层画在选项项原位（位置来自选项项自己的 frame）；没有这个签名的版本不隐藏选项 |
| choice | `global.selbtn` 的项 | push 调用点 selbtn | 不隐藏 | 游戏自己画（还没有它的屏幕位置） |
| system | 回想页（每条先名字后正文） | print + `add_msg` 返回地址 = backlog | 8 | 走回想共用通道（#2083，[hide-layers.md](hide-layers.md)「Backlog channel」）：阅读层逐行画在回想页原位（kind `b`），滚动时跟着移动；有行放着就报回想页打开（`ToMe_ENGINE_LOG engine=siglus ev=open`），阅读层的句子窗收起，条目全清掉报关闭。只在阅读层画得出来时才下发 |

名字、选项走各引擎共用的通道，不另造：`core/siglus-draw.cjs` 把留空的名字和选项变成引擎文字行（`ToMe_ENGINE_TEXT engine=siglus ev=text role=name|choice id=name|sel.<选项项> x= y= size= canvas=<宽>x<高> hidden=1 text=`，名字窗离开画面时 `ev=show value=0`、回来时 `value=1`，收回时 `ev=gone`），交给 `core/engine-text-rows.cjs`。画布 = Gameexe `#SCREEN_SIZE`。之后是 `hookGlyphExtra`（`placed` / `gone`）→ `OverlayPlacement.extras` → 阅读层 `textPlaceExtra` / 选项叠层。引擎文字行每个字按字号算一个框（半角半宽），和引擎实际的字距（`gw=`，名字 35px / 字号 36）差 1px 一字。只有画得出来才隐藏：选项的位只在阅读层在游戏原位画字、并且读到了 `#SCREEN_SIZE` 时才写进控制文件（`HookNative.sourceHideWanted`），否则留给游戏自己画；回想页的位（8）一律不下发，版本差分要了也不下发。隐藏了名字或选项时原生一侧自动上报记录，不需要 `draw.roles`。

`add_msg` 的返回地址也用在文本流上：钩子装上以后，回想页的排版不再上报（以前会被当成新台词，并在回想里被写回成空白），消息里的名字走名字流（从不写回）。台词流的身份不变。

## 读码表（按 exe 版本）

地址是 ImageBase 0x400000 下的 VA，只作核对用；运行时全靠签名定位。字段偏移三个版本相同：`msg+0x1ac` 字表，`+0xe0` 笔位 x，`+0xe8` 笔位偏移，`+0x14c` 注音串，`+0x180/0x184` 注音起点；moji `+0` 类型、`+4` 字码、`+8` 字号、`+0xc` 颜色号、`+0x18/0x1c` x / y。

| 项 | 1.1.102.1 | 1.1.134.0 | 1.1.137.0 |
|---|---|---|---|
| 样本 | 銀色、遥か（银色、遥远）`SiglusEngine.exe` | CLANNAD Steam 版 `SiglusEngine_Steam.exe` | Summer Pockets `SiglusEngine_Steam.exe` |
| exe SHA-256 | `da87e1ac…1dabd7d5` | `116a1b6a…97dea2d` | `c9c5d963…fd0f392a` |
| 文本入口 `msg::add_msg` | 0x5b57c0 | 0x5ddaa0 | 0x5ddc00 |
| 台词调用方（`mwnd.print`） | 0x623566，`lea eax,[ebp-x]; mov ecx,esi; push eax; lea eax,[ebp+x]; push eax; call` | 0x5de2f8，`push [ebp+c]; push [ebp+8]; call` | 0x5de458，同 1.1.134.0 |
| 消息内名字调用方 | 0x5b6089 | 0x5de359 | 0x5de4b9 |
| 回想页调用方（两处） | 0x5aaeac、0x5aaf38 | 0x5d329c、0x5d3328 | 0x5d33ec、0x5d3478 |
| 画字 `push_back` | 0x58ccd0 | 0x5b4a00 | 0x5b4b50 |
| 正文 push | 0x5b5e34 | 0x5de0d2 | 0x5de232 |
| 注音 push（两处） | 0x5b678b、0x5b6a32 | 0x5deaba、0x5ded7a | 0x5dec1a、0x5deeda |
| 名字窗 push | 0x5b7c89 | 0x5e0009 | 0x5e0169 |
| 选项 push（msgsel / selbtn） | 0x5b9aa6 / 0x58c096 | 0x5e1d96 / 0x5b3dc6 | 0x5e1ef6 / 0x5b3f16 |
| 清页 `msg::clear` | 0x5b3d70 | 0x5dbf60 | 0x5dc0b0 |
| 屏幕原点 `msg::frame` | 0x5b4b40 | 0x5dcd30 | 0x5dce80 |
| 名字窗原点 `name::frame`（可选） | 0x5b7670 | 0x5df9d0 | 夹具里没有这一段，未核对 |
| 选项项位置 `selitem::frame`（可选） | 0x5b96d0 | 0x5e1960 | 夹具里没有这一段，未核对 |
| 颜色表 | 0xad3d80 | 0xbac4c0 | 0xbad4c0 |
| 写回点 | `add_msg` 的字符串参数（Type2：第一个栈参数） | 同左 | 同左 |
| 源头隐藏 | `push_back` 入口换字码，返回后还原 | 同左 | 同左 |
| 清页时机 | `msg::clear`（换页、清屏）；回放见 `ToMe_DRAWRUN … clear id=` | 同左 | 同左 |
| 状态 | 签名静态通过（夹具 + 本机整文件）；未实机 | 完整 MeguLit 实机：正文、名字、选项只有 MeguLit 的文字，快进约 450 句没有一行按原文画（那一轮回想页也在源头藏、由阅读层画；现在回想页留给游戏） | 签名静态通过（夹具）；本机现在没有这份 exe，未实机；名字窗和选项项的两条可选签名没核对，对不上时名字退回名牌、选项不隐藏 |

别的版本：签名对上就走同一套；对不上时日志写 `ToMe_DRAWRUN engine=siglus off: <原因>`，钩子不装，源头隐藏不生效，只剩写回。新版本先跑 `node tools/engine-sigs/siglus-draw.cjs <exe>`，再用 `node tools/engine-sigs/siglus-draw-fixture.cjs add <名字> <exe>` 和 `… header` 把它加进夹具。

## 记录

`roles=1` 时每一行文字一条：

```
ToMe_DRAWRUN engine=siglus run=N role=line|name|choice|system id=<布局>:<字表地址> n= x0= y0= x1= y1= size= color= [rgb=] [ox= oy=] [hid=1] [gw=<间距>x<个数>,…] [ruby=起:长:读音|…] text=
```

- `ox oy`：这块文字区在游戏画面（Gameexe `#SCREEN_SIZE`）里的原点，字的屏幕 x = `x0 + ox`。CLANNAD 正文区 `ox=252 oy=788`（1280×960），和截图里第一个字的位置一致。名字窗和选项项没有原点
- `gw`：相邻两个字的间距，按「间距 x 连续个数」分组，逐字位置 = `x0` 加前面的间距
- `hid=1`：这一行是按源头隐藏画的；`text` 仍是原文。正文位开着时，只含空白的写回不再写进引擎的字符串（引擎自己的回想记录保持原文）；MeguLit 写回的是可见文字（让游戏画译文）时照写，那一行不隐藏

另外三种记录：

```
ToMe_DRAWRUN engine=siglus origin id=<字表地址> ox= oy=        文字区（消息区、名字窗、回想条目）的屏幕原点，稳定 3 帧且变了才报
ToMe_DRAWRUN engine=siglus origin gone id=<字表地址>           名字窗带着名字离开画面（进选项、开回想、开菜单）；回来时原点重新上报
ToMe_DRAWRUN engine=siglus sel id=<选项项> n=<字数> box=左,上,右,下 ox= oy=    屏幕上的一个选项项：点击区和它的字的原点
ToMe_DRAWRUN engine=siglus sel gone id=<选项项>               选项项 400 ms 没有 frame（选完了）
```

选项的字先排进临时区再拷进选项项，run 的地址对不上选项项；按顺序和字数配对（`core/siglus-draw.cjs matchChoices`）。

## 控制文件

`%TEMP%\MeguLit\draw\<pid>.txt`，UTF-16LE 带 BOM，只认第一行：

```
#cfg roles=0 embed=0 zh=1 srcHide=3
```

`srcHide` 是 0–15 的十进制数，出现两次、不是数字、超范围都当 0。钩子装上后每 250 ms 读一次；文件没有了（MeguLit 退出、暂停隐藏、读模式）就不再换字。已经排进文字区的字不会变回来，下一次排版（下一句、翻页）恢复。

开关默认关（2026-12-08 转正合并：完整 MeguLit 实机没全过之前引擎层不打开）：`core/profiles/engines/siglus.cjs` 不设这个键，所有 Siglus 游戏和以前一样。要打开，在这部游戏的版本差分（`The Seed/siglus/<游戏>/versions/<exe 的 SHA-256>.json`）`settings.draw` 里加 `"sourceHide": 7`（正文、名字、选项），连回想页一起是 15（回想行经回想共用通道画，#2083），重启游戏生效。原生一侧只有签名对上的版本才装钩子，对不上的版本照旧只有写回。

内核只在正在隐藏原文时写 `srcHide`（`core/hook-native.cjs engineDrawProfile`）：「隐藏游戏原文」关着、校准要看原文、游戏没绑定时控制文件里没有这个键。

### 没有种子的游戏（2026-12-23）

`core/profiles/engines/siglus.cjs` 的 `uncalibrated` 块对没有种子、没校准过的游戏打开 `sourceHide: 7` 和 `draw.engineBody`，控制文件第一行是 `… srcHide=7 body=1`。带 `body=1` 时，被藏的正文也按行上报（多一个 `msg=<第几次排版>`），阅读层用它在原位画字，不再等写回的答复。正文只在说得出位置的构建上藏：找到 `msg::frame`（窗口在屏幕上的位置）、台词钩子就是新版 `add_msg`（每句有号）；藏了两句还没等到任何位置时，后面的句子留给游戏画。有种子的游戏没有这一层，行为不变；种子写了 `ext.engineLayout: true` 的（CLANNAD（克兰娜德））在引擎一侧报 `ready` 后也走这条路。隐藏关掉时引擎报 `restored id=<文字区>`，这一句归游戏画；重新打开隐藏后日文仍是游戏那一份，译文画在它下面，下一句起照常藏。格式和共同规则见 [engine-draw-protocol.md](engine-draw-protocol.md)。

## 已验证的游戏

| 游戏 | 版本 | Seed | `draw.sourceHide` | 实机 |
|---|---|---|---|---|
| CLANNAD Steam 版 | 1.1.134.0 | `The Seed/siglus/clannad` | 引擎报 `ready` 后 7（`ext.engineLayout`），之前 0 | 2026-12-26 全新配置第一次启动：第 1 句起每句都只有 MeguLit 的文字；开关右键菜单、停 25 秒、Alt+H 关了再开，当前句都在。更早：2026-12-08 完整 MeguLit（测试副本 + 阅读层），新游戏开局：正文、名字窗、第一个选项都只有 MeguLit 的文字（那一轮引擎层是 15，回想页也由阅读层画；改成 7 以后的回想页没实测）；按住 Ctrl 快进约 450 句，906 行记录全部 `hid=1`；选完选项后选项文字收回。读档后没测 |

## 回归

- `node --test validation/siglus-source-hide.test.cjs`：键、控制文件、随隐藏开关写和撤、名牌、选项和回想只在画得出来时隐藏
- `node --test validation/engine-body-siglus.test.cjs`：没有种子的游戏，正文从第一句起画在引擎排的位置上，一页多段、清页
- `node --test validation/siglus-draw-channel.test.cjs`：记录行 → 名字 / 选项（引擎文字行）→ 真实 HookNative 和 OverlayPlacement → 阅读层；回想行不进通道
- `node --test validation/engine-draw-sig-siglus.test.cjs`：三个版本的签名
- `native\megulithook\selftest\run-siglus-permission.cmd`：真实 gate + MinHook，`siglusdraw-hide.cpp` 回放每个角色的隐藏、返回后还原、寄存器
