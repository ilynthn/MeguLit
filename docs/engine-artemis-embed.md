# Artemis 内嵌读码表

目标（店主 2026-12-08）：隐藏原文时，对话框里的正文、名字、选项只出现 MeguLit 的文字。这份表按引擎版本记录每一类文字在哪里读、在哪里写回、怎么隐藏、什么时候清，以及在哪部游戏上实测过。没有实测的格子写「未实机」，不写推测的结论。

改 Artemis 的钩子、给一部 Artemis 游戏加差分之前读这一篇。画字协议见 [engine-draw-protocol.md](engine-draw-protocol.md)，分层规则见 [diff-layers.md](diff-layers.md)。

## 引擎怎么画字

Artemis 的 ADV 层是脚本（Lua，或 IET 标签脚本）。所有文字都经过同一套引擎标签：

| 标签 | 作用 | MeguLit 读它得到什么 |
|---|---|---|
| `[chgmsg id=<层> layered= stack=]` | 选定接下来文字排进哪个消息层；`stack=0` 直接替换当前层，否则由 `[/chgmsg]` 回到上一层 | 当前文字属于哪一层 |
| `[/chgmsg]` | 回到上一层 | 同上 |
| `[font left= top= size= ...]`、`[fontinit]` | 当前消息层的字号和层内起点 | 字高、层内偏移 |
| `[lyprop id=<层> left= top= visible= xscale= ...]` | 移动、显示或隐藏一个层；`a.b.c` 是 `a.b` 的子层，坐标相对父层 | 层在画布上的位置、是否显示 |
| `[lytween id=<层> param=left\|top to=]` | 滑动一个层 | 层最终停在哪 |
| `[lydel id=<层>]` | 删除层和它的子层 | 文字消失 |
| `[print data=]`、`[rp]` | 排一段文字、清当前页 | 文字本身由排版函数的钩子拿到，见下表 |
| 启动例程（读 `ini.Boot`） | 软重置或读档后重跑启动脚本 | 所有层作废 |

正文、说话人名字、每个选项按钮、回想的每一行都是各自的消息层。层的编号由游戏脚本自己定，同一部游戏的所有版本相同，所以「哪一层是名字、哪些层是选项」属于游戏层差分（`draw.layerRoles`）。

## 逐版本读码表

「排版函数」是引擎把一段 UTF-8 文字排进当前消息层的函数，钩子名沿用 LunaHook。x86 版在入口读 `[esp+4]` 的字符串，`ecx` 是层对象。

| 引擎版本（链接日期 / 特征） | 排版函数钩子 | 正文 | 名字 | 选项 | 清页 / 窗口消失 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|
| x86，2019-11（`EmbedArtemis` 签名：`sub esp,3C` 开头，每次调用一整段） | `EmbedArtemis`，可写回 | HookBridge 按 IET 页面索引判断是不是正文片段，是就写回等宽空白 | 钩子按 `[chgmsg]` 的层认出名字层，引擎拿到等宽空白，阅读层画在名字层的位置（`draw.layerRoles`） | 同名字，按选项层 | `[lydel]`、`[lyprop visible=0]`、启动例程上报 `ToMe_ARTEMIS_LAYER`；名字和选项另报 `ToMe_ENGINE_TEXT engine=artemis ev=gone / show` | ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-），exe SHA-256 `7a33f61c…28fd51` | 正文、名字已实机；选项见「实机记录」 |
| x86，2020-06（`Artemis2` 签名：`push -1` 的 SEH 开头，每次调用一个字或一个注音底字） | `Artemis2`，可写回，按层对象分流 | 选中的正文层逐片段写回空白（`source.embedGlyphPieces`） | 同上一行（层号要用 `probe` 找，标准 Lua 框架的宏还没有接进 `auto`） | 同上一行 | 同上一行 | ハミダシクリエイティブ（常轨脱离Creative），exe SHA-256 `541452b1…6fbfac7` | 正文已实机；名字、选项未实机 |
| x86，旧版（`Artemis1`：`add esp,0xc; movzx eax,al`） | `Artemis1`，只读 | 只读，隐藏走字形层 | 无 | 无 | 无 | 无本机样本 | 未做 |
| x86，GDI 版（`Artemis4A` / `Artemis4W`：`GetGlyphOutline` 调用点） | 只读 | 只读，隐藏走 GDI 字形层 | 字形层的名字规则 | 字形层的选项规则 | 无 | 无本机样本 | 未做 |
| x64（`Artemis64x`，可写回） | `Artemis64x` | HookBridge 写回空白；带引号的台词按片段重组（`source.artemisQuoteSpans`） | 未做 | 未做 | 无 | THE SHELL Part I–III、アマカノ3 体验版有 seed；本机现在没有可运行的 x64 程序 | 见下面单列的两行 |

单列的两项，后面接着做：

| 项 | 版本 | 现状 | 缺什么 |
|---|---|---|---|
| 回想（backlog） | x86 | `draw.artemisBacklog` 配合 `draw.layerRoles` 的 `=log` 规则，把回想层交给阅读层。父层移动、隐藏和删除同步更新行 | 默认关闭。手动开启后从游戏自己的 IET 脚本辨认回想名字和正文两层，未识别的布局保持游戏原文。已用ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）的脚本核对。字位按字号推算，游戏内滚动和自动折行未验证 |
| x64 的名字、选项和正文位置 | `Artemis64x` | 标签表和属性表已按一部 2024 年的程序核对（注册是 `lea rdx,<标签名>` 后面的 `lea rax,<处理函数>`，属性 `std::map` 在 `+0x28`），`Artemis64.cpp` 和 32 位版共用 `ArtemisLayers.h` | 引擎自己的重置键没有标签，层的位置要等脚本重新摆放；名字、选项未实机 |

标签处理函数怎么找（x86）：引擎注册标签的代码是 `push offset "<标签名>" / lea ecx,[name] / call std::string(const char*) / … / mov edx, offset handler`，从标签名字面量的引用往后找第一个指向函数序言的 `mov edx, imm32`。两部本机样本的 `lyprop`、`lydel`、`chgmsg`、`/chgmsg`、`font`、`fontinit`、`lytween`、`reset` 字面量都在，注册形状都是 `lea ecx,[ebp-disp32]`。标签对象的属性是 `+0x1c` 处的 `std::map<std::string,std::string>`。任何一个处理函数找不到，名字和选项这一层整体不启用，游戏照原样画。

## 名字层和选项层怎么隐藏

1. 游戏差分打开：`draw.layerRoles: ["auto"]`。`auto` 由 Artemis 引擎层从这部游戏自己的脚本读出名字层和选项层（`core/artemis-layer-roles.cjs`）；读不出来就什么都不做。也可以直接写层号：`"<层号>=name"`、`"<层号>=choice"`，`*` 代表层号的一段，`**` 单独写代表所有层。内核默认是空表，没有角色的层一个字节都不动。
2. 内核把角色写进这个游戏进程的控制文件（`%TEMP%\MeguLit\draw\<pid>.txt` 的 `#layer <层号>=<角色>` 行），钩子每秒读一次。名字和选项的行只在阅读层正在隐藏游戏原文时写出去（「隐藏游戏原文」关着、阅读层收起、读模式时不写），所以这几行本身就是开关：读档后的第一句、快进停在选项上，都在第一帧就是空白。
3. 排版函数被调用时，钩子看当前 `[chgmsg]` 的层有没有角色、位置能不能知道。有角色时把传给引擎的字符串换成等宽空白（全角字符换全角空格，ASCII 换空格），按钮的点击区域不变。宿主照常收到原文，选项识别不受影响。脚本常常先排名字、再摆名字窗口：位置还没到的文字先留空，等层被摆好再上报。
4. 钩子上报这一层的文字、画布坐标、字高、引擎是否拿到了空白：`ToMe_ENGINE_TEXT engine=artemis ev=text role= id= x= y= size= hidden= text=`。层被隐藏或显示报 `ev=show`，层被删除或位置不再可知报 `ev=gone`。
5. 不分引擎的 `core/engine-text-rows.cjs` 把 `hidden=1` 且层在显示的文字按画布比例换算成游戏客户区的逐字框，走字形层的名字和选项已经在用的通道（`hookGlyphExtra` → `OverlayPlacement.extras` → 阅读层 `textPlaceExtra` 和选项叠层）。画布大小由 Artemis 引擎层读游戏自己的 `system.ini`（`[WINDOWS] WIDTH / HEIGHT`，`core/artemis-canvas.cjs`），注册给这个模块。`hidden=0`（隐藏关了、快进中）的文字游戏自己画了，阅读层不再画一遍。

不跟随的情况：层带缩放（`xscale` / `yscale` / `zoom` 不是 100）或旋转时，位置算不出来，这一层不留空白、不上报，游戏照原样画。

名字层另受用户开关管：设置 → 游戏中 → 读取与显示「名字牌也换成 MeguLit 的字」（默认关，`core/name-plate.cjs`）。关着时控制文件没有 `#names` 行，钩子把名字层当作没有角色，名字照游戏原样画；`auto` 推出来的名字层内核拆不开，所以由钩子按这一行判断（`ArtemisTags.h` `Roles::Line`）。选项不受这个开关影响。

### `auto` 认哪些脚本

| 脚本家族 | 读什么 | 得到 |
|---|---|---|
| IET ADV 库（ピオフィオーレの晩鐘 -Ricordo- 等移植作） | `system/adv_gptran.lua` 的 `POSZ_NAME_WIN`、`POSZ_SELECT_WIN`；`adv_talk_name.lua` 把名字排进 `root_id..".1"`；`adv_select_win.lua` 的按钮 `"%d.%d"` 和文字层 `"%s.1.%d"` | `<名字窗口>.1=name`、`<选项窗口>.*.1.*=choice` |
| 标准 Lua 框架（`system/msg/message.lua` 的 `mw_getmsgid`、`system/adv/select.lua`） | 核对 Windows 窗口表、初始化和实际绘字函数 | 按 `game.mwid` 构造名字层，按窗口表中的 select 编号找普通和选中态的选项层 |

旧配置 `auto` 和单独的 `draw.artemisBacklog` 只识别 IET 脚本。设置页分别写入 `auto-name` 和 `auto-choice`，主动开启回想时同时写入 `draw.artemisBacklog` 和 `auto-log`。标准 Lua 框架按这些逐项授权核对脚本，某一项对不上就不接管该项。回想仅在 `view_backlog` 从缓存按行打印时读取名字、正文和存在的副文本层。已核对脚本和回放，实机未验证。

### 没有种子的游戏

`core/profiles/engines/artemis.cjs` 的 `uncalibrated` 块，只在没有种子、也没有共享差分时生效：

| 内容 | 怎么做 | 认不出时 |
|---|---|---|
| 正文隐藏 | `draw.artemisLayerHide`：桥对一段文字回了空白时，不改字，改用引擎自己的 `[lyprop id=<正文层> alpha=0]` 让这一层不画（`native/megulithook/ArtemisBody.h`）。关掉隐藏、Alt+H、MeguLit 退出后十分之一秒内把层的透明度还回去，当前句立刻出现；这个标签不进存档记录。同一层里混着没交给阅读层的字、层由游戏自己淡入淡出时，那一页退回写空白 | 处理函数的形状对不上、标签线程没有窗口：由排版函数写回空白，当前句要等下一句才回来。从画面校准的游戏不接受这样的藏法：第一句藏住后先关掉隐藏看一眼，当前句没有当场回来就不再藏，照常显示游戏原文（`core/layout-learn.cjs` 的 `returns`）。只读版本（`Artemis1`、GDI 版）没有写回，游戏照原样画 |
| 正文位置和字号 | `placement.engineBody`：控制文件最后加一行 `#layer **=probe`，钩子只上报每一层的文字、位置、字号，不留空。文字和刚读到的台词对得上的那一层就是正文层，台词放在那一层的位置（`core/engine-body-row.cjs`）。剧本自带窗口位置时（`placement.scriptLayout`）用剧本的 | 用默认框 |
| 画面上的字号、折行、行距 | `placement.calibrateThenHide`：脚本里的字号不等于画面上的字高（写 40，画出来约 26 像素），窗口多宽也没有标签说。前几句留给游戏画，从画面读出字号、行距、行宽和起点，之后隐藏原文、逐字放在原位。版面按程序存下来，下次启动从第一句起就用 | 游戏照原样画 |
| 括号和没有假名的短句 | 引擎把「」和正文分几次排，`source.embedGlyphPieces` 让正文层的每一段都留空。可写回的三种版本都按层分流，单独一层的名字不受影响；字号写成 0 的字（只为进回想而排的名字）不交给阅读层 | — |
| 名字、选项、回想 | `auto-name`、`auto-choice`、`auto-log` 加 `artemisBacklog`，层号只从游戏自己的脚本读 | 游戏自己画 |
| 对话框不在 | 正文层被隐藏或删除满 300 毫秒，阅读层收起；层回来或下一句到了就恢复 | 不收起 |

脚本从不给正文层起名的游戏用引擎启动时自己造的层（编号是一串随机数字）。钩子跟着 `[chgmsg id=…]` 找到引擎对象里存当前层号的那个字符串，之后没有名字的层也有编号，藏层和恢复走同一条路（`native/megulithook/ArtemisTags.h` 的 `Current`）；找不到就按没有层号处理。

正文层的宽度引擎不报，按左右边距相等推算；起点在画面右半边时不给位置。同一页里留着前面几句时，后一句的起点不知道，用默认框。`[rp]` 清页后，被探测的文字从头累计。探测占用的行不会挤掉名字和回想的行。

测试：`validation/artemis-uncalibrated.test.cjs`，钩子自测 `native/megulithook/selftest/run-artemisbody.cmd`（x86、x64）。

没有差分的游戏由钩子直接读引擎排好的字（`draw.artemisLines`，`ArtemisLines.h`）。台词层认出来以后，这一层里没有标点的短句（「これは」）也是台词；层编号说过两句后存进本机（`core/engine-learned.cjs`，`v=1 line=<层号> whole=1`），下次启动第一句之前就藏。

### 给一部游戏找层号

把这部游戏的差分临时设成 `draw.layerRoles: ["**=probe"]`。`probe` 只上报不留空白，每个排了文字且位置已知的层在追踪日志里出现一行 `artemis layer <层号> at <x>,<y> size <字高>: <文字>`。对着画面认出名字层和选项层，写进差分。

## 实机记录

ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-），Windows 简体中文汉化版，1280×720 窗口，2026-12-08，完整 MeguLit 测试副本：

- 八个标签处理函数全部找到，控制文件的角色表读到。
- 正文层 `900.1`：上报的位置随说话人换框（x=355 / x=115），和 #1924 手量的窗口位置一致。
- 名字层 `910.1`：脚本先排名字、后摆窗口，位置在窗口摆好时才出来（马可 x=408、罗伯特 x=168、莉莉安娜 x=275，y=454，字高 34）。引擎拿到空白，名字牌上只有阅读层画的名字。
- 选项层 `950.<序号>.1.<0|1>`（0 平时，1 指针悬停，靠 `visible` 切换）：层号和位置已读到；按住 Ctrl 快进停在选项上时这一轮还没有留空（当时按「正文流是否正在被写回」判断，快进时不成立）。已改成由控制文件的角色行决定，这一项待下一次实机确认。
- 这部汉化版的字体文件里没有简体字，游戏靠后备字体画，字宽约是字号的三分之二；空白用的全角空格在游戏字体里是一个字号宽。所以留空以后按钮按「字数 × 字号」居中，和阅读层按字号画的框一致。

## 没做的

- x64 的名字、选项与回想未实机。
- 标准 Lua 框架名字、选项和回想的实机验证。
- `Artemis1`、GDI 版：没有本机样本。
- 名字层居中排版（层设了宽度和居中对齐）时，阅读层的名字从层的左上角起画，没有读对齐属性。
