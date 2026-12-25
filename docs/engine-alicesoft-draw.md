# AliceSoft：System4 和 System 3.x 的对白位置与隐藏

没有 Seed 的 AliceSoft 游戏，对白每个字的位置和「这一刻画了哪些字」取自引擎自己的调用，不认像素，也不按 exe 钉地址。开关是 `draw.aliceText`（默认关），只在 `core/profiles/engines/system4.cjs`、`system3.cjs` 的未校准层打开；有 Seed 的游戏不受影响。

代码：`native/megulithook/AliceDraw.h`（观察器）、`AliceDrawView.h`（2018 年起那一代）、`AliceDrawSig.h`（不依赖进程的部分）、`core/alice-draw.cjs`（控制行和把记录拼成行）、`services/original-engines/system4-hll.cjs`（读 .ain 的库表）。

## 六种画字方式

| 年代 | 例 | 对白怎么画 | 观察器怎么取 |
|---|---|---|---|
| System 3.x | Rance 1–4.2、鬼畜王ランス（SYSTEM35.EXE）、Rance5D（System39.exe） | 每个字一次 GDI `TextOutA`，画进游戏自己的屏幕位图，再 `BitBlt` / `StretchBlt` 到窗口 | 改写游戏模块导入表里的这三个函数 |
| System4，库是 DLL（2004–2006） | Rance VI、戦国ランス | 脚本调 `SACT2.SP_TextDraw` 把字画进精灵，画之前把这段文字交给 `MsgLogManager.AddString` | 挂这两个 DLL 按名导出的函数 |
| System4，一个字一个精灵的 DLL（2007–2010） | 带 `DLL\StoatSpriteEngine.dll` 的作品 | 脚本自己排版，一个字一个精灵（`SP_SetTextSprite`）；连着的破折号「――」是一个精灵，只给宽高不给文字（`SP_SetDashTextSprite`），按台词接下来的那几个破折号认；回看上一幕时脚本删掉当前句、一次画出别的句子，也没有新的消息指令，所以重画的字要整页都对得上才接回，引擎把每个字的图缓存起来，重复的字不再经过 GDI | 挂这个 DLL 按名导出的函数；没有回想库，对白文字取自脚本虚拟机的消息指令（LunaHook 的 System42 钩子，在游戏线程上） |
| System4，一个字一个精灵、库在 exe 里（2010–2012） | ランス・クエスト | 脚本先问每个字多宽（`SP_GetFontWidth`），再给每个字一个精灵（`CharSprite_SetChar` / `SetPos`），画之前把这段文字交给 `ADVLogList_AddText` | exe 按名字查库函数，照名字找到每个函数各自挂上；同名函数取离本库最近的 |
| System4，库在 exe 里（2011 年起） | Rance 01、Rance IX、Rance 03 | 脚本自己排版，一个字一个部件（`Parts_SetText`），画之前把这段文字交给 `ADVLogList_AddText` | 按库名在 exe 里找到库的分发函数，函数序号取自这部游戏自己的 .ain |
| System4，引擎排版（2018 年起，D3D11） | ランスX | 脚本把整段文字交给 `PartsEngine.SetMessageWindowText`，引擎自己排版，每帧重画 | 按 exe 里自带的类名（RTTI）找到对白窗口 `CGUIMessageWindowView` 和文字精灵 `CTextSprite`，挂窗口的更新、文字精灵的绘制和每个字都要经过的画字函数 |

哪一种由游戏文件决定：游戏目录有 `*SA.ALD`（System 3.x 的剧本档）走第一种；否则读 .ain 的库表（HLL0），带部件库和回想库的走第三种，带 SACT 库和 `DLL\<库名>.dll` 的走第二种，库里有 `SP_SetTextSprite` 且 `DLL` 下有它和 `Sys42VM.dll` 的走「一个字一个精灵」，有 `CharSprite_*` 的走「库在 exe 里的一字一精灵」，部件库里有 `SetMessageWindowText` 的走最后一种。都不是就不请求观察器，照旧走通用文字钩子。

## 控制文件

沿用 `%TEMP%\MeguLit\draw\<pid>.txt`（`core/engine-draw.cjs` `krkrControlText`）。`#cfg` 行加 ` aliceText=1`，隐藏原文时再加 ` aliceHide=1`（用户要隐藏、阅读层还没拿到第一条完整的行时是 ` aliceHold=1`，`SP_TextDraw` 和部件、精灵一个字一个的那两条路用它：从第一个字起先藏着，1.5 秒没等到阅读层就还给游戏；另外几条路要等阅读层拿到第一句才藏）；末尾跟观察器要的行：

```
#alice parts <库名> n=<函数个数> text=<序号> alpha= getalpha= release= x=<序号>[f] y= w= h=
#alice log <库名> n=<函数个数> add=<序号>
#alice sact <库名> n=<函数个数>
#alice sactlog <库名> n=<函数个数>
#alice gdi <任意名> n=1
#alice view <库名> n=<函数个数> text=<序号>
#alice sprite <库名> n=<函数个数>
#alice chars <库名> n=<函数个数>
#alice window x= y= w= h= site=<8 位十六进制>
```

序号是该函数在这部游戏 .ain 库表里的下标，`f` 表示返回浮点。观察器只在控制文件要求时才挂钩。

## 记录

观察器经 `ToMe_DRAWRUN engine=alicesoft ev=...` 上报，HookBridge 原样转给 `core/hook-native.cjs`，`core/alice-draw.cjs` 拼成 `ToMe_CHARS engine=alicesoft`（[engine-draw-protocol.md](engine-draw-protocol.md)）：

- `ev=msg m= win= text=`：脚本交给回想库的一段文字（System4）
- `ev=g m= hid= g=<部件>:<第几个字>:<字数>:<x>:<y>:<w>:<h>,... text=`：这段文字里已经摆好的字（System4）
- `ev=c hid= s= sw= sh= g=<id>:<x>:<y>:<w>:<h>,... [c=rrggbb] text=`：画进屏幕位图的字（System 3.x）；`s` 是画它的那段引擎代码（文字输出之上第 3–5 层函数入口的散列）。`c` 是字在屏幕上的颜色（8 位位图查它的颜色表），一行里占多数的是行色，别的字色随句子一起给阅读层。隐藏开关或对白窗口变了，屏幕上的字重报一遍
- `ev=gone ids=`：这些字没了；`ev=hid v=`：隐藏开关变了（System4）；`ev=reset`：不再观察
- `ev=shut`：对话框连同里面的字一起收了（System4 部件库）。库里没有「收框」这个调用，认法是：和台词挂在同一个父部件下、把整页台词都装在里面的那张图，被 `SetComponentShow` / `Parts_SetShow` 关掉了，而台词也放掉了。翻页时只有旁边的等待标记被关，不报。阅读层翻页时会把旧句留 0.3 秒等下一句，收到这个就立刻收走
- `on: ...`：观察器装上了（一个字一个精灵那一代：第一次有对白的字给了精灵才报，对白不这样画的作品照旧走通用文字流）；`off: ...`：这个进程里装不上

System4 的脚本把一句话按行交出来，一段文字是一行。窗口里同时在的各段合成一页，一页是阅读层的一行、一个句子：引号闭合时立刻报句子，没有引号的旁白等窗口静下来再报。

## 句子来源

观察器在这个进程里报了 `on:` 之后，句子只由观察器给（`hook-native.cjs` `aliceOwnsText`）；没报之前和报了 `off:` 之后，都照旧用通用文字流，也不藏字。画面尺寸先看 ini，ini 里没有就用窗口客户区。这两代引擎的通用文字钩子流里混着资源名和设置名，内核照常选流、写回的话，会把它们当成句子显示，还会往里写空。所以 HookBridge 收到 `textTarget=alicesoft` 后不选流、不写回；「隐藏游戏原文」不等文本流出现，跟用户开关走，但要等阅读层拿到第一条完整的行（`aliceReady`）才真的藏。

## System 3.x 怎么分出对白

消息、菜单、状态栏在这一代是同一种画字调用。分两步认：

1. 剧本（`*SA.ALD`）里消息指令打印的文字和 `$标签…$` 菜单项是两种指令。一块字的某一行以剧本里一整段带句读的消息开头，就是对白；各行全是菜单项的是选项。
2. 认出对白后记下它的窗口和画字代码，写进 `#alice window`。之后从这个窗口开头的字都是对白（脚本拼出来的句子也算），原生只藏窗口里、同一段代码画的字，以及紧接着对白往右、往下续的字。

打字时就认：一块字的开头四个字起和剧本里某句消息的开头对得上，先当对白，窗口立刻交给观察器；整块静下来不是消息就撤回。认准的窗口按 exe 哈希存在本机（`core/engine-learned.cjs` 的 `alicesoft` 层），下次启动从第一个字起就在控制文件里。窗口里往里缩着写的块，已经被藏掉的也归阅读层画，不然没人显示它。观察器接手以后，不再为启动检查或量字的样子把原文放出来。

打字时的记录带 `inks=<起>-<止>:rrggbb,...`（和字格一样数），阅读层在句子到之前就按每个字的颜色画。

一块字按行距拼：行距突然变大就是另一个窗口（Rance 1 的状态栏紧贴在对白上方）；同一行里隔得很开的两段，上面几行的宽度盖得到它们，就是同一个窗口的两栏。

画在游戏画面以外的字不认：ランス4（兰斯4）把开场白写在画面下方的位图里再滚进来，写的位置不是看到的位置，留给游戏自己显示。

字宽不一、却按固定间距摆的字体（ランス4：字宽 12–25，间距 18），每个字的格子按间距算。照字宽算的话，每句的字号都不一样。

选项按 `role=choice hidden=0` 报给阅读层，字留给游戏自己画。认不出的块不藏也不报。菜单要是由对白的代码画在对白窗口里，这段代码就不再藏字。剧本读不出来时当作 `off:`。

## 隐藏

- 库在 exe 里的 System4：对白的部件保持透明度 0，脚本问透明度时照它设过的值回答，淡入和等待照常。别的部件（按钮、菜单、战斗文字、回想）不是对白文字，不动。开关即时生效。一个字一个精灵那一代同样处理，透明度是 `SP_SetBlendRate`。
- 库是 DLL 的 System4：`SP_TextDraw` 画对白时，交给它的字串换成等长空格（库会留着画过的字形，出现过的字不再经过 GDI，所以换字串，不换 GDI 调用）。已经画进精灵的字收不回，所以从第一句的第一段起就扣住不画，记下这次调用的参数和笔位（`aliceHold=1`）。阅读层收到这一句就一直扣着；1.5 秒内没收到，或者用户关掉隐藏，就在游戏画下一帧时按记下的参数把字补画回精灵。两份真 `SACT2.dll`（ランスVI、戦国ランス）的 `SP_TextDraw` 只向字串对象要字节、向字体对象要 0x00–0x30 的 13 个值，记下的东西够用；别的版本要得更多时，第一次扣住就会发现（那一次已经用记下的副本去画），当场改用游戏自己的调用画出来，这个进程里不再扣也不再藏。重新打开隐藏从下一段文字起生效。
- 引擎排版的 System4：文字精灵绘制的那一次调用里把绘制参数的透明度改成 0，画完还原。打字、等待和滚动照常，开关下一帧生效。字的位置是引擎给画字函数的笔位经绘制矩阵换算到游戏画面的位置；注音不算对白的字。
- System 3.x：游戏的位图不改。每个字记下画之前和画之后的像素；显示位图的那一次 `BitBlt` 期间把画之前的像素放回去，拷完立刻还原。像素和画完时不一样了，就是游戏把字清掉了。开关即时生效。阅读层还没拿到第一行时（`aliceHold=1`），已知窗口里的字先扣着，最后一个字之后 1.5 秒没人接就还给游戏；一个窗口都不知道的首次启动，新画的字先等 0.4 秒看是不是对白，没人认领就照常显示，同一段画字代码以后不再等。

- `CharSprite` 那一代：库不回答字的位置，所以记下脚本给的位置。字体报的是行高，字身的高取全角字的宽，底边按字体的下伸量（`SP_GetFontDescent`）定；精灵四周的描边不算进字格。脚本放掉一个字有三条路：`CharSprite_Release`、`CharSpriteManager_ReleaseHandle`、`CharSpriteManager_Clear`。
- 部件库那一代的字色取自 `Parts_SetFont` / `Parts_SetPartsFontColor`（控制行的 `font=`、`ink=`），只认按钮没被指着时的状态 1。
- 一字一精灵的 DLL（`StoatSpriteEngine`）：脚本每帧拿对话框旁边的每个按钮去问 `SP_IsPtIn` / `SP_IsPtInRect`。被问到、正显示着、又不压着台词的精灵就是按钮，位置随 `ev=btn` 报出来；阅读层的译文行让开它们，点击归游戏。
- 同一代读档时，库一次清光全部精灵（`SP_DeleteAll`），再把存档那一句整句画出来，脚本机不报消息。清光之后没有新消息时，站在原来台词位置上的那块字就是这一句；这一局还没出现过台词的，要求它是屏幕上唯一的字，并且以句末标点结尾。回看上一幕是逐个 `SP_Delete`，不走这条；回想页也清光，但字不在台词的位置上。
- 库是 DLL 的 System4：画在游戏画面以外的字（控制行 `#alice screen`，大小取自启动 ini）不算对白，不藏也不读进句子。人物卡片上的数字就是在卡片还停在画面外时画的。
- 游戏写存档时先把藏着的字的透明度还回去，写完再藏，存档里不会留下看不见的字。回看画面（バックシーン）显示的也是这样存下来的画面，一页一份，由 `SaveBackScene` 写（控制行的 `saveback=`）；取回来的部件观察器不认识，存的时候没还就再也还不了。回看开着的时候（`LoadBackScene` 到 `ClearBackScene`，控制行的 `back=`、`backend=`）当前句在它后面，按离场报 `ev=gone`，关掉再报回来。
- MeguLit 被直接结束时控制文件还留在磁盘上，所以还要看主机连接（`host_connected`）：断了就当没有请求，下一帧还给游戏。
- 库是 DLL 的 System4：MeguLit 不在时（被关掉，或者学习模式关着），对白用过的精灵里的字仍然记着。再接上时把站着的那一句按行报出来，MeguLit 收到就藏，不用等下一次推进。游戏运行中第一次接上时没有这份记录，靠读屏或下一句。

## 自检和测试

- `native/megulithook/selftest/run-alicedraw.cmd`：控制行、按库名找分发函数（合成映像）、对白文字归属、部件库的藏字和还原、GDI 位图上的盖字和还原
- `validation/alice-draw.test.cjs`：.ain 读取、控制行、profile 门控、记录拼行、一页一句、观察器独占句子来源
- HookBridge `--self-test`：`textTarget=alicesoft` 时通用文字流不被选中
