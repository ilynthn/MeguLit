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

| 引擎版本（链接日期 / 特征） | 排版函数钩子 | 正文 | 名字 | 选项 | 回想 | 清页 / 窗口消失 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|
| x86，2019-11（`EmbedArtemis` 签名：`sub esp,3C` 开头，每次调用一整段） | `EmbedArtemis`，可写回 | HookBridge 按 IET 页面索引判断是不是正文片段，是就写回等宽空白 | 钩子按 `[chgmsg]` 的层认出名字层，引擎拿到等宽空白，阅读层画在名字层的位置（`draw.layerRoles`） | 同名字，按选项层 | 未做：回想是独立界面，层不在对话框里 | `[lydel]`、`[lyprop visible=0]`、启动例程上报 `ToMe_ARTEMIS_LAYER`；名字和选项另报 `ToMe_ARTEMIS_TEXT ev=gone / show` | ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-），exe SHA-256 `7a33f61c…28fd51` | 正文已实机；名字、选项见下文「实机记录」 |
| x86，2020-06（`Artemis2` 签名：`push -1` 的 SEH 开头，每次调用一个字或一个注音底字） | `Artemis2`，可写回，按层对象分流 | 选中的正文层逐片段写回空白（`source.embedGlyphPieces`） | 同上一行 | 同上一行 | 未做 | 同上一行 | ハミダシクリエイティブ（常轨脱离Creative），exe SHA-256 `541452b1…6fbfac7` | 正文已实机；名字、选项未实机 |
| x86，旧版（`Artemis1`：`add esp,0xc; movzx eax,al`） | `Artemis1`，只读 | 只读，隐藏走字形层 | 无 | 无 | 无 | 无 | 无本机样本 | 未做 |
| x86，GDI 版（`Artemis4A` / `Artemis4W`：`GetGlyphOutline` 调用点） | 只读 | 只读，隐藏走 GDI 字形层 | 字形层的名字规则 | 字形层的选项规则 | 无 | 无 | 无本机样本 | 未做 |
| x64（`Artemis64x`，可写回） | `Artemis64x` | HookBridge 写回空白；带引号的台词按片段重组（`source.artemisQuoteSpans`） | 无：标签表的编译形状和 x86 不同，`ArtemisTags.h` 只认 32 位 MSVC 的布局 | 无 | 无 | 无 | THE SHELL Part I–III、アマカノ3 体验版有 seed；本机现在没有可运行的 x64 程序 | 名字、选项未做，未实机 |

标签处理函数怎么找（x86）：引擎注册标签的代码是 `push offset "<标签名>" / lea ecx,[name] / call std::string(const char*) / … / mov edx, offset handler`，从标签名字面量的引用往后找第一个指向函数序言的 `mov edx, imm32`。两部本机样本的 `lyprop`、`lydel`、`chgmsg`、`/chgmsg`、`font`、`fontinit`、`lytween`、`reset` 字面量都在，注册形状都是 `lea ecx,[ebp-disp32]`。标签对象的属性是 `+0x1c` 处的 `std::map<std::string,std::string>`。任何一个处理函数找不到，名字和选项这一层整体不启用，游戏照原样画。

## 名字层和选项层怎么隐藏

1. 游戏差分给层定角色：`draw.layerRoles: ["<层号>=name", "<层号>=choice"]`。`*` 代表层号的一段，`**` 单独写代表所有层。内核默认是空表，没有角色的层一个字节都不动。
2. 内核把它写进这个游戏进程的控制文件（`%TEMP%\MeguLit\draw\<pid>.txt` 的 `#layer <层号>=<角色>` 行），钩子每秒读一次。
3. 排版函数被调用时，钩子看当前 `[chgmsg]` 的层有没有角色、位置是否已知。有角色、位置已知、而且正文那条流正在被隐藏时，把传给引擎的字符串换成等宽空白（全角字符换全角空格，ASCII 换空格），所以按钮大小、居中位置、点击区域都不变。宿主照常收到原文，选项识别不受影响。
4. 钩子上报这一层的文字、画布坐标、字高、引擎是否拿到了空白：`ToMe_ARTEMIS_TEXT ev=text role= id= x= y= size= hidden= text=`。层被隐藏或显示报 `ev=show`，层被删除或位置不再可知报 `ev=gone`。
5. `core/artemis-layer-text.cjs` 把 `hidden=1` 且层在显示的文字按画布比例换算成游戏客户区的逐字框，走字形层的名字和选项已经在用的通道（`hookGlyphExtra` → `OverlayPlacement.extras` → 阅读层 `textPlaceExtra` 和选项叠层）。画布大小读游戏自己的 `system.ini`（`[WINDOWS] WIDTH / HEIGHT`）。`hidden=0`（隐藏关了、快进中）的文字游戏自己画了，阅读层不再画一遍。

不跟随的情况：层带缩放（`xscale` / `yscale` / `zoom` 不是 100）或旋转时，位置算不出来，这一层不留空白、不上报，游戏照原样画。

### 给一部游戏找层号

把这部游戏的差分临时设成 `draw.layerRoles: ["**=probe"]`。`probe` 只上报不留空白，每个排了文字且位置已知的层在追踪日志里出现一行 `artemis layer <层号> at <x>,<y> size <字高>: <文字>`。对着画面认出名字层和选项层，写进差分。

## 实机记录

（待补：ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）名字、选项的实机结果和层号。）

## 没做的

- 回想（backlog）界面里的原文。回想是独立界面，每一行是一个层，留空白以后阅读层要有整页的替代画法，这一轮没有做。
- x64 版的名字和选项：需要先找到 x64 标签表的注册形状和属性表布局。
- `Artemis1`、GDI 版：没有本机样本。
- 名字层居中排版（层设了宽度和居中对齐）时，阅读层的名字从层的左上角起画，没有读对齐属性。
