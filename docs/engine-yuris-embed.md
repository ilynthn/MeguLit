# YU-RIS 内嵌读码表

YU-RIS 各版本从哪里读正文、名字、选项、回想，在哪里写回，怎么隐藏。改 `native/megulithook/Yuris.cpp`、`YurisMessage.h`、YU-RIS 的 seed 之前读。画字上报（DRAWRUN）见 [engine-draw-native.md](engine-draw-native.md)「样板：YU-RIS」，剧本读取见 `services/original-engines/yuris.cjs` 和 `engine/src/yuris.rs`。

> 2026-12-10（店主：游戏永远不画 MeguLit 的字）：「写回译文」那条分支停用。内核不再向 HookBridge 要译文模式、也不再回答译文（`core/hook-native.cjs` 的 `embedReply` / `fixedSizeEmbed`、`services/reader.cjs` 的 `embedTranslate` 已删），消息流收到的回答只会是空白，下面「回答是文字（译文）」的一段只剩原生代码里，收不到。

## 引擎怎么显示一句话

YU-RIS 的剧本编译成 YSTB（`ysbin\yst?????.ybn`），每条指令一个字节的指令号，指令号的含义由同一份封包里的 YSCM（`ysbin\ysc.ybn`）给出，各版本不同。引擎启动时把每个指令号对应的处理函数填进一张表（`mov dword [表+4*指令号], 处理函数`），载入场景时再把每条指令的处理函数预先取好。和显示文字有关的指令：

| 指令 | 作用 |
|---|---|
| `WORD` | 一段原样文字。追加到「消息上下文」的文字缓冲区，同时每个字符写一个尺寸码（半角 `'1'`、全角 `'2'`），并把当时的文字属性写进几个按字符排的数组 |
| `_` | 一个变量或表达式的值（整数、小数、字符串），转成文字后同样追加。常见用法是句中换行 |
| `RETURNCODE` | 一句结束。在尺寸码末尾追加 `'E'`（以及 `'C'` `'R'` `'P'`），置「消息就绪」标志。之后 ERIS 脚本的文字例程才读消息、量尺寸、逐字画、存进回想 |
| `GOSUB` | 调 ERIS 脚本的例程：`es.SND`（语音）、`ES.SEL.SET`（选项，参数 21 到 30 是选项文字）、`es.CHAR.NAME`（人名定义）等 |

ERIS 的文字例程通过「系统字符串变量读取函数」拿消息文字（LunaHook 的 YU-RIS6 就挂在这个函数的一个分支上），拿到的是一份拷贝。名字不是单独的指令：ERIS 按 `es.CHAR.NAME.MARK.SET` 登记的括号（`「` `『` `（`）把消息开头的人名切出来放进名字框，OZMAFIA!! 则是名字和正文各一条 `WORD`，仍在同一句消息里。

## 读码表

「WORD」「RETURNCODE」两列是处理函数入口；「消息上下文」是全局指针指向的结构，四个偏移依次是文字缓冲区、尺寸码缓冲区、已用字节数、已用条目数。地址只是样本上的结果，运行时一律靠签名找，不写死。

| YSTB 版本 | 样本（exe 链接时间） | WORD 指令号 / 入口 | RETURNCODE 入口 | 消息上下文（文字 / 尺寸码 / 字节数 / 条目数） | YU-RIS6（系统字符串读取分支） | TextOutA 调用点 | 正文从哪来 | 状态 |
|---|---|---|---|---|---|---|---|---|
| 0.450 | 女装山脈（女装山脉），`女装山脈.exe`（2011-05） | 0x5b / 0x4464c8 | 0x43b74c | `[0x7d2654]` +0x38 / +0x3c / +0x58 / +0x5c | 0x41a9ac，`[ctx+0x38]` | 0x435cc2 | `WORD`，名字和正文在同一条里（`行人「…」`），少数句是两条 `WORD`；名字牌是图片（见「名字牌」） | 完整 MeguLit 隐藏实机通过；译文写回待实机（见下） |
| 0.474 | OZMAFIA!!（OZMAFIA!!），`ozmafia.exe`（2012-09） | 0x5a / 0x450780 | 0x444cd0 | `[0x7e0584]` +0x38 / +0x3c / +0x60 / +0x64 | 0x41dec0，`[ctx+0x38]` | 0x43d5b6 | 名字一条 `WORD`、正文一条 `WORD`，句中换行是 `_` | 签名和回放通过，未实机 |
| 0.474 | euphoria HD（euphoria HD），`euphoriaHD.exe`（2014-03） | 0x5b / 0x451af8 | 0x445bf4 | `[0x7e4534]` +0x38 / +0x3c / +0x60 / +0x64 | 0x41e3a4，`[ctx+0x38]` | 0x43e292 | `WORD`，句中换行是 `_` | 仍用精确匹配的绘制隐藏（`EuphoriaHD474Draw.h`），消息写回在这个 exe 上不挂 |
| 0.500 | euphoria（euphoria），`euphoria.exe`（2011-06） | 0x5a / 0x446ed8 | 0x43c0d8 | `[0x7d3654]` +0x38 / +0x3c / +0x58 / +0x5c | 0x41ac8c，`[ctx+0x38]` | 0x43663a | `WORD`，名字在句首（`恵輔「…」`），句中换行是 `_` | 签名和回放通过，未实机 |
| 0.555 | Monochrome Empire 体験版，`MonochromeEmpire.exe`（2018-07） | 0x6c / 0x4582ec | 0x44b940 | `[0x83458c]` +0x18 / +0x1c / +0x20 / +0x24（没有属性数组） | 0x41d9ce，`[ctx+0x18]`，从不出文字 | 0x4421b2 | 剧本里只有 1 句 `WORD`：正文是明文 `scenario\*.txt`，ERIS 在运行时逐行读、自己拼、直接用文字层画 | 签名和回放通过；正文不经过 `WORD`，要在画字循环按文字层做，未做（见「0.555 起的剧本文本版本」） |

各版本的读取点和写回点：

| | 0.450 / 0.474 / 0.500（`WORD` 剧本） | 0.555（宏剧本） |
|---|---|---|
| 正文读取点 | `RETURNCODE` 入口：消息上下文里是整句（`WORD` 和 `_` 都已追加） | 画字循环的段，按目标文字层区分（未做）；现在只有 TextOutA 逐字流（YU-RIS2，每字重复 N 次，HookBridge 折叠） |
| 名字 | 在同一句消息里，ERIS 按括号切出（`es.TX.CHARNAME.CHK`）后交给 `es.NameSet` 放进名字框，是单独的框。登记了名字图片的角色贴图片，其余按文字画（见「名字牌」）。随整句一起读；按文字画的名字在画字入口留空；图片名字牌在载图的 `CG` 处不贴，名字交给阅读层在名字框位置画（版本层数据，见「名字牌」） | 同上，未做 |
| 选项 | `GOSUB ES.SEL.SET` 的字符串参数（PSTR1 起，参数号 21 到 30；0.555 每类 16 个参数）。剧本读取器离线读出（`engine/src/yuris.rs`）；运行时在 `GOSUB` 处理函数求值之后读出，流 `YURISChoice`（只读，见下文「选项」）。画的时候和正文走同一个画字循环 | 读取点同左（`GOSUB` 的参数表结构一致，每类 16 个参数）；这一版的选项宏未核对 |
| 回想 | ERIS 用 `es.LOG.W1` / `es.LOG.WRITE` 把读到的消息存进回想。隐藏不动消息，回想里是原文；写回译文时回想里是译文。回想页的开 / 关按共用回想通道报出（见「回想页」），开着时画字层不留空 | 未做 |
| 写回点 | `RETURNCODE` 入口：清空消息上下文（保留句首的属性条目），用引擎自己的 `WORD` 追加代码把 MeguLit 的回答重建成这一句。只在回答是文字（译文）时做 | 未做 |
| 隐藏方式 | 回答只有空白时不改消息：在画字入口（画字循环调字形位块函数的那一处，`YurisDraw.h`）把属于这一句的段换成等宽空白，对话框和名字框从第一帧起就是空的，阅读层在原位画日文、注音和译文 | YU-RIS2 的 GDI 隐藏（选项会被一起藏，见 [hide-layers.md](hide-layers.md)） |
| 清页时机 | 一句一条消息：下一句的 `RETURNCODE` 就是换页 | TextOutA 流按静默间隔合句 |

## 消息写回（`draw.yurisMessage`）

键 `draw.yurisMessage`（版本层，默认 `false`）。seed 打开后，内核在控制文件 `%TEMP%\MeguLit\draw\<pid>.txt` 首行写 `yurisMessage=1`，`YurisMessage.h` 的监视线程（每 2 秒）看到后才在 `RETURNCODE` 入口挂钩子，流名 `EmbedYURISMessage`。关掉后钩子留着但每句原样放行。两个处理函数不是各正好一处时不挂，日志 `YURIS_MESSAGE off: N WORD and M RETURNCODE handlers`。

读和答都在引擎的脚本线程上、`RETURNCODE` 处理函数执行之前：

1. 读：消息上下文的文字缓冲区和字节数就是整句，经 `Yuris6Clean`（去掉 `≪本文／读音≫`、`＜…／…＞` 和 `\xEF\xF0` 到 `\xF5` 的控制码）后交给宿主，和 YU-RIS6 流给的文字一样，剧本对句不受影响
2. 等宿主回答（和其他内嵌流一样的同步等待）
3. 回答只有空白（隐藏；或空白加「・」，标记模式）：消息不动。记下这一句「画出来的样子」（`YurisMessageHide.h`：注音标记只留本文，读音另记，控制码去掉），之后画字循环每画一段（名字框的名字、正文的一行、注音的读音各是一段，引擎一次画一段），只要这一段是这一句的一部分，就把交给字形位块函数的字符换成等宽的空白（标记模式换成「・」）。下一句的 `RETURNCODE` 到了就停。回想、存档读的是消息本身，所以还是原文
4. 回答是文字（译文）：把旧消息的文字和尺寸码连同结束符清零，字节数清零，条目数退回「第一个字符之前的条目数」（句首的属性变更条目保留），把参数全局量（长度、参数数据偏移）临时指向回答，调一次 `WORD` 的追加代码，再把参数全局量恢复。追加代码是原处理函数的序言（几条 `push` 和一条 `sub esp`）加一条跳到「取参数之后」的跳转，所以文字、尺寸码、属性数组都由引擎自己生成，长短随意。引擎对一句的上限是 0x1ffe 字节，回答截到 0x1000

画字循环的钩子就是 `YurisDraw.h` 原有的那一处（按结构找，`YurisDrawSig.h`），`draw.yurisMessage` 打开时一并挂上，不需要 `draw.roles`。找不到画字循环的版本，空白回答照旧写进消息（这时回想里这一句是空白）。

打开这个流时，同一句文字的两个寄存器流（YU-RIS6 / EmbedYURIS6）不再出文字，否则宿主会把写回后的空白或译文当成新的一句。euphoria HD 那个精确匹配的 exe 不挂消息写回。

清零不能省：ERIS 的文字任务按 C 字符串读文字和尺寸码（系统字符串 `H$70` / `H$71`，`es.TX.100.2` 拷进自己的 `H$3365` / `H$3371`），`RETURNCODE` 把 `E` 写在 `WORD` 留下的结束符上、后面不再补结束符。只清第一个字节时，比原文短的译文后面还留着旧尺寸码：女装山脈第一句 `ザッザッザ……`（7 字）写回 `沙沙沙……`（5 字）后，脚本读到的尺寸码是 `22222E2`，过了 `E` 又去画第 6 个字，那个字的字号（`es.TX.BUFSET.SIZE` 只按正文的 5 个字填了 `V@3376`）是 0，`es.FONT.DRAW.SET` 报「フォントサイズが不正です」，HookBridge 的弹窗守卫随即关掉写回。

和 E345（EmbedYURIS6）的区别：E345 改的是 ERIS 读走的那份拷贝，尺寸码早已按原文生成，所以回答只要长度或字符宽度不同就报「テキスト内部エラーです。テキストサイズ情報を正しく格納できませんでした」，只能原位写等长空白（内核 `fixedSizeEmbed`，现在只对 `EmbedYURIS<数字>` 生效）。消息写回在尺寸码生成之前，没有这个限制。

已知边界：

- 写回译文时，句中的属性变更条目（一句中途换颜色、换字号）不保留，整句用句首的属性；回想和存档里这一句是译文
- 隐藏按「这一段是不是当前这句的一部分」判断：打开回想时，最新一条正是当前这句，它在回想页里也是空的，更早的各条是原文
- 名字框显示的名字和消息里的名字不一样时（`es.CHAR.NAME` 给了别的显示名），名字框那一段不属于这一句，照原样显示
- 名字牌是图片时不经过画字循环，见下
- 选项、0.555 的宏剧本正文不经过 `WORD`，这一层管不到

### 名字牌

`es.NameSet`（0.450 在 `yst00028` 的第 1260 条起）有两条路，取决于 `es.CHAR.NAME.SEARCH` 给出的两个值：

- 名字图片键 `H$3444` 不空：`CG "_NAMETMP"` 从 `V$1102[38,8] + H$3444` 指的文件载入一张现成的名字图片，按名字框按钮 `ES.GAMEMAIN.TIP.NAMEW.TX` 的位置居中贴上。女装山脈在 `yst00069` 用 `es.CHAR.NAME`（PSTR1 剧本里的名字、PSTR2 显示名、PSTR3 图片键）登记角色，「行人」的图片是 `cgsys.ypf` 里的 `cgsys\name\行人.png`：名字牌上的字是图片，画字循环里没有它，字形层留空管不到（实机：正文藏住时名字牌照样显示「行人」）
- 只有名字文字 `H$3443`：设字号、颜色、阴影后 `es.BT.FONT.DRAW.SET` 把名字当文字画进名字框，和正文走同一个画字循环，能按段留空

图片名字牌的处理（`native/megulithook/YurisNamePlate.h`，挂在消息流上）：

- 这一版的数据放在版本层已有的 `draw.engineTable`（默认 null），内核原样写进控制文件第二行：`#table yuris nameCg=1 nameLayer=_NAMETMP nameFile=29 nameAt=168,403 nameSize=24 canvas=800,600`。`nameCg` 是 `CG` 的指令号（YSCM 给出，0.450 / 0.474 / 0.500 都是 1），`nameFile` 是文件参数号，`nameAt` 是名字图片在画布上的中心，`nameSize` 是字号，`canvas` 是画布（这一作的背景图是 800×600）。六项缺一项就整行不用
- 钩子位置：处理函数表里 `CG` 的处理函数，求值之后（`mov eax, 1; call 求值; movsx eax, al; test eax, eax; je 继续` 的 `je` 目标，三个版本字节相同）。处理函数表由 `WORD` 处理函数的登记指令（`mov dword [表 + 4 * 指令号], 处理函数`）反推
- 旧表跟随正文。这一句被隐藏或写回了、图层名是 `nameLayer`、给了文件：把类型表里文件参数那一格清 0（「没给文件」，`CG` 照常建图层，只是不载图；类型表每条指令都重新求值），名字牌就是空的。名字取这一句的句首名字（`「` `『` `（` 之前；没有就用图片文件名），按 #2072 的格式报一行 `ToMe_ENGINE_TEXT engine=yuris ev=text role=name id=name x= y= size= canvas=800x600 hidden=1 text=<名字>`，`x` 是中心减去名字宽度的一半；阅读层（`core/engine-text-rows.cjs`）在名字框的位置画。下一句开始时报 `ev=gone`
- 带 `nameMode=separate` 的版本按独立的 `draw.yurisName` 和全局名字牌开关处理。只开正文时游戏保留图片。只开名字时仍读取句首说话人，确认与图片文件名一致、能生成原位行，才省去载图。进入回想暂时撤下名字行，退出再恢复，旁白清掉名字行
- 显示原文时，`yurisKeep=1` 让本次绘制保留原字，即使此时收到了正文的空白答复。已经画好的缓存图层在游戏重绘时恢复
- 测试：原生自检的表行解析（缺项、非法图层名、出画布、别的引擎的表都不用）、句首名字、UTF-8 转换、行的坐标、`CG` 求值后清文件参数（别的图层、没给文件、下标越界都不动）、`CG` 和 `GOSUB` 求值之后的位置（0.450 的真实字节）、经钩子的完整一遍（被遮住的一句报名字、放行的一句不动、没有表不动）；`validation/engine-sig-yuris-message.test.cjs` 核对表行写进控制文件
- 女装山脈（女装山脉）0.450 窗口实测，读档后保留正文，名字行起点 (144,391)。显示原文后重读同一存档，游戏重新贴出名字图

### 签名

`native/megulithook/YurisMessageSig.h`（纯字节，不调 Windows）和 `tools/engine-sigs/yuris-message.cjs`（同一个算法的参考实现）：

- `WORD`：`cmp ecx, 0x1ffe; jge`，前面是 `mov L, [长度全局量]; mov edx, [消息上下文]; mov eax, [edx+字节数]; lea ecx, [eax+L-1]`，后面是 `mov S, [场景全局量]; mov S, [S+参数数据]; add S, [偏移全局量]; mov edx, [edx+文字]; add edx, eax; push L; push S; push edx; call [memcpy]; add esp, 0xc`；再往前是 `mov eax, 指令号; call 取参数; movsx eax, al; test eax, eax; jne`，序言只能是 `push` 和一条 `sub esp, imm8`
- `RETURNCODE`：`mov c, [ctx+条目数]; lea n, [c+1]; mov [ctx+条目数], n; mov s, [ctx+尺寸码]; mov byte [c+s], 'E'`，紧跟 `mov r, [场景全局量]; mov byte [r+9], 1; mov eax, -1; pop; ret`
- 两个入口都必须是指令表里登记的处理函数（代码里有 `mov dword [abs], 入口`），`RETURNCODE` 里必须读同一个消息上下文全局量
- 各正好一处才采用

### 测试

| 部分 | 文件 |
|---|---|
| 夹具 | `validation/fixtures/engine-sigs/yuris-message.json`、`native/megulithook/selftest/yurismessage-snippets.h`：五个版本的两条指令表登记、整个 `WORD` 处理函数、整个 `RETURNCODE` 处理函数，带 exe 的 SHA-256 |
| 静态签名测试 | `validation/engine-sig-yuris-message.test.cjs`：夹具上各一处、字段正确；去掉指令表登记、换上限常数、序言里有调用、`'E'` 换成别的码都不认；两处 `WORD` 不采用；本机有 exe 时整段代码同样结果；键默认关、版本层、控制文件、`fixedSizeEmbed` 的范围 |
| 原生自检 | `native/megulithook/selftest/yurismessage.cpp`（`selftest/run.cmd`）：同样的字节给 C++ 匹配器；32 位下把每个版本真实的 `WORD` 处理函数字节放进本进程执行，按该版本的消息上下文布局摆好数据，让「剧本」追加名字和正文，再用生产的 `Text` / `Embed` 读整句、写回更长的回答和空白回答，检查文字、尺寸码、条目数一致，参数全局量恢复；关着时原样放行；控制文件首行的各种写法 |

### 实机

| 游戏 | 版本 | 结果 |
|---|---|---|
| 女装山脈（女装山脉） | YU-RIS 0.450，`女装山脈.exe` SHA-256 `00f49985…` | 2026-12-08 两局，新开局前台跑、静音。控制文件到后 `RETURNCODE 0043B74C` 处挂上，HookBridge 把 `EmbedYURISMessage` 自动选成正文流（`auto-select EmbedYURISMessage (first dialogue stream of 3)`），66 句和 61 句全部应答写回（`YURIS_MESSAGE #n bytes=26->26 … result=0`），游戏不报错、不退出；对话框里没有原文（游戏窗口截图见 PR #2027）。第一句是内核原有的试探句，照旧原样显示。同一份录制换成旧流名回放，Cardinal 的行分数在同一水平（0.44 对 0.37） |



## 逐字位置（`draw.yurisBody`）

键 `draw.yurisBody`（版本层，默认 `false`；要和 `draw.yurisMessage` 一起开）。引擎文件的 `uncalibrated` 层把两个键都打开，所以没有种子、没人校准过的 YU-RIS 游戏第一次启动就走这条路；有种子的游戏不受影响，要用就在自己的版本差分里开。

做两件事：

1. **第一句就藏**。消息到 `RETURNCODE` 时，只要控制文件说 MeguLit 正在隐藏（没有 `yurisKeep=1`），当场记下这一句并开始在画字循环里换成空白，不等宿主回答。原来的流程里宿主要先把这条流选成正文才会回答，而选流发生在第一句交出去之后，所以第一句总是由游戏画出来。HookBridge 带这个键时第一句就把 `EmbedYURISMessage` 认作正文流；宿主附着后、选流前就算在隐藏（`core/profiles/engines/yuris.cjs pendingBody`），所以那时的控制文件不带 `yurisKeep=1`
   - 藏早了要还得回来：宿主被问到这一句却没有给出空白（过滤掉的句子、标签、超时、原样返回），`GiveBack` 在引擎画字之前撤掉隐藏，这一句由游戏画。玩家手动选了别的流时控制文件不带 `yurisBody=1`，回到「等宿主回答才藏」
2. **报告每个被藏的字画在哪**。画字循环每画一个字，位块函数调用处的栈上有这个字在图层里的笔位和字号；图层对象里有脚本用 `CG` 给它的 X / Y。画布坐标 ＝ 图层 X / Y ＋ 笔位。记录是 `ToMe_DRAWRUN engine=yuris body=<第几句> at=<这一句的第几次画字> layer=<图层> size=<宽>,<高> canvas=<宽>,<高> pen=x,y;… text=<字>`，一条最多 16 个字，一段画完立即发出

宿主 `core/yuris-draw.cjs` 把记录对到钩子给的这一句上，出一条 `ToMe_CHARS engine=yuris`（每字一个框，画布坐标），阅读层照它画：

- 脚本画阴影或描边时同一个字会在差一两像素的位置画两遍，后一遍覆盖前一遍，不算两个字
- 名字框的名字和正文走同一个画字循环，但宿主只画正文，所以这一层不藏名字、也不报位置，由游戏自己画（`YurisMessageHide.h NameRuns`）。说话人的切法和 `splitSpeaker` 一样；正文开始前画的、属于名字的段就是名字，正文开始后只认画过名字的那个图层。有种子的游戏没有 `yurisBody`，名字照旧一起藏
- 字色是贴图函数的 EDX（`FONT COLOR`）。ECX 是第二个颜色（`COLOR2`，没有时是 -1），`FONT GRADATION` 不为 0 时引擎从第一个颜色渐变到第二个；阅读层一行只用一个颜色，所以报两者的中间色（`YurisBody.h InkOf`）
- 名字、注音用的是别的图层或别的字号：正文的第一个字定下图层和字号，之后只收同图层同字号的字，按句子的顺序对
- 游戏还在逐字打出这一句时，先按已经画出的部分画（只用于绘制，不进识别和历史），整句画完才成为一行
- 画字先于这一句到达宿主时等这一句到了再对；中间少了一条记录，或有字框的中心落在画布外，这一句就不落位
- 阅读层开 `page.engineRows` 和 `page.engineRowsFit`：行和字距都用引擎的，不用自己字体的

三处「每个构建不一样」的数据从游戏里读：

| 数据 | 从哪来 |
|---|---|
| `CG` 的指令号、X / Y 是第几个参数 | 游戏自带的指令表 `ysbin\ysc.ybn`（`YSCM`），`services/original-engines/yuris.cjs drawTable` |
| 画布 | `ysbin\yscfg.ybn`（`YSCF`） |
| 图层对象里放 X / Y 的两个字段 | `CG` 处理函数里按结构找（`YurisBody.h Fields`，参考实现 `tools/engine-sigs/yuris-layer.cjs`）：`movzx eax, byte [类型表+参数号]; test eax, eax; jz; mov ecx, [ebp+图层]` 之后第一条往图层对象里写的指令，X 和 Y 各恰好一处，且 Y ＝ X ＋ 8 |

前两项经控制文件的 `#table yuris cg= cgX= cgY= canvas=` 行交给原生。

还有几处是固定距离，和笔位签名一起在见过的构建上量的：笔位槽往前 0x14 / 0x10 是字号，往后 12 是图层节点，节点 + 0x34 是图层对象。没见过的构建可能不同，所以每个字都检查读到的值（`YurisBody.h PenOf`、`LayerOf`、`OnCanvas`）：字号在 4 到 400 之间且宽高相差不超过 4 倍，节点和图层对象是对齐、可读的地址，X / Y 是 64 位整数（高 32 位必须是低 32 位的符号）。字框的中心在画布外的字照样报告，只影响它自己那一句（滑入的消息框会这样）；从来没有一个字落在画布上、又整句都在画布外，才算这个构建读错了。

前两项宿主读不出来，这次运行关掉这个键（`yuris body off`），其余照 `draw.yurisMessage` 走。原生读不出字段，或有一个字没通过检查（或整句都在画布外），就停下：不报位置，也不藏字，这一句由游戏画，并报一次 `ToMe_DRAWRUN engine=yuris body=off`（日志 `YURIS_MESSAGE body off: …`）。宿主收到后这次运行不再用 `uncalibrated` 层（运行事实 `advice`，见 `core/hook-native.cjs runInput`），撤下消息流，回到没有这一层时的读取和隐藏方式。

HookBridge 重启后再连上同一个游戏进程时，原来的钩子都已撤掉，引擎检测会重跑一遍：`YurisMessage::Arm` 第二次被调用时撤下上一句的隐藏，巡检线程把消息钩子重新装上。

### 开关和退出时原文立刻回来（`YurisRedraw.h`）

游戏停在一句上时不会自己重画，所以关掉「隐藏游戏原文」、按 Alt+H、退出 MeguLit 都由钩子让引擎把这一句画回来，再打开时立刻擦掉：

- 画字循环每次调贴图函数，记下寄存器、16 个栈参数和这个字；第一次画之前留一份图层像素。图层里像素、宽高、「已改动」标志这几个字段在贴图函数里按结构找，找不到就没有这一项，等下一句才变
- 重画在游戏线程上做（`WH_GETMESSAGE` 或下一条脚本指令）：恢复那份像素，再用同样的参数调引擎自己的贴图函数，字换成原文或空白。引擎按「已改动」标志自己刷新画面
- 重画前核对图层还是那个图层、像素里只有这一句画过的东西；不一致就放弃，不往别的画面上写
- 退出时（`MeguLitYurisBeforeDetach`）最多等 400 ms，画完再撤钩子
- 一句逐字打到一半时切换，后面的字跟着前面的走，直到整句重画过

### 句子中途等点击、写在台词前面的名字

- 消息流一开始就给出整句，字却可能画到一半停下来等点击。停了 450 ms（`core/yuris-draw.cjs PAUSE_MS`）就把没画的字按这一句的字距行距补在后面，整句留在原位。引擎接着画时换成真位置。
- 剧本行里没有单独的说话人、名字写在台词前面时（「名字「…」」），`deliverSource` 用引擎层的 `splitSpeaker` 拆开。「…」在句子中间就闭合的是叙述，不拆。

### 回想页和选项

- 回想页里最新一条就是当前句。ERIS 剧本库的游戏，标签表 `ysbin\ysl.ybn` 里有 `ES.LOG.INIT` 和 `ES.LOG.END`，`drawTable` 看到两个都在就把 `logOpen` / `logClose` 一起交给原生，那一页开着时不留空。没走 `ES.LOG.END` 就离开的（从回想跳转、读档），下一句结束时算页面已收起
- 不用 ERIS 的游戏没有这两个标签，回想页里和当前句相同的那一行还是空的
- 选项的字由游戏显示，MeguLit 读得到。YU-RIS2 每画一个字拿到的是「从这个字到末尾」，拼起来是「園へ行くへ行く行くく」这样的后缀串，`core/language-tracks.cjs typedOut` 认出后不当成选项

已见构建的字段偏移：euphoria 0x248 / 0x250，女装山脈 0x58 / 0x60，euphoria HD 1.474 0x68 / 0x70，OZMAFIA!! 0x60 / 0x68。

2026-12-23 又见到两种写法。一种 `CG` 处理函数在 `test eax, eax` 之后是 `jnz` 跳到那条取数指令，取进哪个寄存器也不固定（字段 0x68 / 0x70）；`FieldOf` 顺着跳转去看，两种都认。另一种在取当前字体之后先读几张字节表，才读到按字体编号取的指针表；`YurisRedraw.h FontOf` 只要求那张指针表紧跟在字体变量后面。以前这两种构建分别没有逐字位置、不能当场把原文画回来。

测试：`validation/yuris-uncalibrated.test.cjs`（未校准层、控制文件、落位、游戏数据里的表）、`validation/yuris-stream-choice.test.cjs`（用真的 HookBridge 看选了哪条流）、`validation/engine-sig-yuris-layer.test.cjs` 和 `native/megulithook/selftest/yurisbody.cpp`、`yurismessage.cpp`（提前藏和还回、每种读错的情形）、`yurisredraw.cpp`（重画、擦回、放弃的条件；四个构建的 `CG` 处理函数片段，夹具 `validation/fixtures/engine-sigs/yuris-layer.json`）。

没做的：名字牌和选项在未校准的游戏上还没有位置（`draw.yurisName` / `draw.yurisChoice` 要版本层的布局表）；0.555 起的宏剧本正文不经过 `RETURNCODE`，这条路管不到。所以 YU-RIS2 / YU-RIS 只在消息流真的出过字之后才不参加自动选流（`native/HookBridge.cs BodyMessageSpoke`）：宏剧本的版本照旧走 YU-RIS2，别的版本就算标题画面先选中了 YU-RIS2，第一句对白也会换到消息流。

## 选项（`GOSUB #="ES.SEL.SET"`）

剧本用 `GOSUB #="ES.SEL.SET" PSTR1="否定する" PSTR2="………………"` 把选项文字交给 ERIS，跳转目标在随后的 `ES.SEL.GO`。`GOSUB` 处理函数先求值参数（`mov eax, 指令号; call 求值; movsx eax, al; test eax, eax; jne`），求值结果放在几张全局表里：

- 「参数类型表」`T`：每个参数号一个字节，值是这个参数在值表里的下标，0 表示没给。`T[0]` 是标签（`#=`），`T[1..N]` 整数，`T[N+1..2N]` 小数，`T[2N+1..3N]` 字符串；`N` 在 0.450 / 0.474 / 0.500 是 10，在 0.555 是 16
- 「字符串值表」：`值表[下标]` 是求值后的字符串指针

所以在「求值之后」这一点，`值表[T[0]]` 是被调例程的名字，等于 `ES.SEL.SET`（不分大小写）时 `值表[T[2N+k]]` 就是第 k 个选项。`RETURN` 是另一个读同一组表的处理函数（参数号整体低一位，没有标签）。

| 版本 | `GOSUB` 指令号 / 入口 | 求值之后 | 参数类型表 `T` | 字符串值表 | 每类参数数 |
|---|---|---|---|---|---|
| 0.450 女装山脈（女装山脉） | 0x1d / 0x436480 | 0x43649c | 0x64e740 | 0x64e5c0 | 10 |
| 0.474 OZMAFIA!!（OZMAFIA!!） | 0x1d / 0x43ddc8 | 0x43dde4 | 0x660ca0 | 0x660b00 | 10 |
| 0.474 euphoria HD（euphoria HD） | 0x1d / 0x43eaa4 | 0x43eac0 | 0x662a40 | 0x6628a0 | 10 |
| 0.500 euphoria（euphoria） | 0x1d / 0x436df8 | 0x436e14 | 0x64f740 | 0x64f5c0 | 10 |
| 0.555 Monochrome Empire 体験版 | 0x2b / 0x4429b8 | 0x4429d4 | 0x66a960 | 0x66a7c0 | 16 |

签名（`YurisCallSig`，在 `YurisMessageSig.h`；参考实现 `tools/engine-sigs/yuris-message.cjs` 的 `findCall`）：指令表里登记的处理函数，开头是上面那段求值序言，函数体里有三处 `movzx r, byte [i+D]`，位移是 `D`、`D+N`、`D+2N`（`N` 为 10 或 16），其后 0x60 字节内有 `mov r, [r*4+值表]; call`。正好两个处理函数满足、`D` 相差 1、值表相同时采用，`D` 大的那个是 `GOSUB`。

`draw.yurisMessage` 打开时，在「求值之后」挂一个只读钩子，标签是 `ES.SEL.SET` 时把各选项一行一个作为一条文字发出（流 `YURISChoice`，角色「其他」），时机在选项画出来之前。该流保留只读语义。独立的 `draw.yurisChoice` 默认关闭，要求版本表给出按钮文字层 `choiceLayer`、绘图目标前缀 `choiceTarget` 和画布大小

`YurisChoices.h` 在 `es.BT.X.SET` 和 `es.BT.Y.SET` 记录按钮位置，加上 `es.FONT.XY.SET` 给出的文字偏移。只有 SET、`es.BT.FONT.DRAW.SET` 和 `es.FONT.DRAW.SET` 的文字相同、图层匹配、尺寸在画布内且首个字形带有完整的同一段文字，才在已有的字形入口留空。按钮的编号、点击区和背景仍由游戏处理，描边与填充共用同一行。只处理已核对的 10 参数布局，混有空白或超出边界的项保留原字

测试：夹具里每个版本带 `GOSUB` 和 `RETURN` 两个处理函数的字节；`validation/engine-sig-yuris-message.test.cjs`（五个版本各找到、只剩一个读表的处理函数或值表读取后没有调用都不采用）；原生自检里按 0.450 的布局摆好类型表和值表，读出 `ES.SEL.SET` 的两个选项、别的例程不读、关着不读、下标越界不跟。女装山脈（女装山脉）0.450 的窗口副本快进至两项选择，进出回想、悬停和选择后核对了行的清除与重建。其他版本及全屏未验证

## 0.555 起的「剧本文本」版本（Monochrome Empire 体験版）

这一版的 ERIS 不把正文编译成 `WORD`：

- 剧本是 `pac\scenario.ypf` 里的明文 `scenario\track1.txt` 等（Shift-JIS，zlib）：`//` 注释、`#标签`、`\BG(…)` `\BGM(…)` 这类反斜杠宏、其余每行就是一句（`咲耶「おねえちゃん、今日は寒いね」`，行内 `\R` 之类的控制）。ERIS 自己的脚本在 `pac\script.ypf`（`script\eris\…\*.txt` 的源文件）和 `ysbin.ypf`（编译后的 YSTB）
- 整个 `ysbin.ypf` 里只有 1 句 `WORD`、没有用于正文的 `RETURNCODE`：ERIS 在运行时逐行读 txt，自己拼字符串、自己做打字机，直接用文字层画。所以 `RETURNCODE` 处的消息流在这一版不会出正文（钩子和签名都在，只是没有消息经过），系统字符串读取分支（YU-RIS6）也从不出文字
- 引擎一侧这一版和旧版共有的只有两处：画字循环（`YurisDrawSig` 命中一处，0x427778）和 `GOSUB` 的参数表
- 封包是 YPF 0x1F4：文件名的异或掩码不是 0xFF（这一部是 0xC9），长度字节的换位表也和旧版不同。`services/original-engines/yuris.cjs` 现在靠场景名 `yst?????.ybn` 推掩码，所以只读得了 `ysbin.ypf`，`scenario.ypf` / `script.ypf` 读不出

覆盖方案（都没做，按先后）：

1. 读剧本：YPF 0x1F4 的掩码改成从扩展名的 `.` 推（任意条目的倒数第 4 字节），长度按「解出来的名字是可打印文字且以扩展名结尾、后面的字段合理」逐条确定；`scenario\*.txt` 按行读成台词（说话人取句首 `名字「`），反斜杠宏和注释不算台词
2. 隐藏和读取放在画字循环：这一版没有「当前这句」的指令点，要靠文字层区分。画字循环的调用方传入目标层（位块函数的参数之一），先在 `ToMe_DRAWRUN` 里把目标层记出来，实机确认消息层、名字层、回想层、选项层各是哪个，再用版本层的表（做法同 BGI 的 `draw.viaRoles`）给角色：消息层和名字层的段留空并上报，其余不动
3. 现状不变：这一版仍走 YU-RIS2（TextOutA 逐字流，HookBridge 折叠 8 倍重复）加 GDI 隐藏，选项会被一起藏

## 回想页（共用回想通道，docs/hide-layers.md「Backlog channel」）

ERIS 的模式管理器按名字调一个模式的标签：回想页出来时 `GOSUB <模式> + ".INIT"`，收起时 `<模式> + ".END"`（女装山脈 0.450：`ES.LOG.INIT` 搭起回想页，`ES.LOG.END` 把 `LOGTX` 等图层 CGEND 掉；两个标签都不是字面量调用，标签名是运行时拼出来的，所以只能在求值之后看）。#2027 的 `GOSUB` 求值后钩子（流 `YURISChoice`）读到的就是拼好的标签。

- 这一版的两个标签放在版本层已有的 `draw.engineTable`（默认 null）：`#table yuris logOpen=ES.LOG.INIT logClose=ES.LOG.END`。两个都给、不相同才用（`native/megulithook/YurisBacklog.h`）
- `GOSUB` 求值到 `logOpen` 时报 `ToMe_ENGINE_LOG engine=yuris ev=open`，到 `logClose` 时报 `ev=close`。内核（#2083 `core/engine-log.cjs`）据此让阅读层的当前句在回想页上让开
- 只给开关页标签时，回想页保留游戏文字。正文隐藏不会套用到内容相同的回想行
- 逐行显示还要求版本层提供 `logCg`、`logLayer`、`logDraw`、`logReady` 和 `canvas`。游戏设置的 `draw.yurisBacklog` 默认关闭，独立于 `draw.yurisMessage`。仅开回想时保留游戏正文，预览和回想的逐字流不自动选作正文
- 女装山脈（女装山脉）0.450 在 `es.LOG.DRAW` 中把名字和分行的台词画到 `LOGTX<n>` 上。读取经两个指令处理程序交叉确认的整数参数表，用图层位置加 `es.FONT.XY.SET` 的局部坐标得到画布位置。只在引擎即将绘制 `es.FONT.DRAW.SET` 指定的同一层、同一字符时交给原有字形隐藏路径，描边和填充合为一个字。位置、尺寸或字符对不上时保留原字
- `ES.LOG.LOOP` 汇报可见的 `ToMe_ENGINE_TEXT role=log`。翻页时图层能直接移动或复用，移出画面和退出时撤回。隐藏开关关闭后，新绘制的回想页恢复游戏文字，已经缓存的图层等游戏重画
- `native/megulithook/selftest/yurismessage.cpp` 覆盖开关页、逐字绘制、翻页和复用，`validation/engine-sig-yuris-message.test.cjs` 检查五份参数表和不匹配的分支，`validation/game-engine-options.test.cjs` 检查开关与控制文件
- 实机待锁窗

## 没做的

- 其他版本的选项布局、图片按钮以及带换行或空白的选项
- 0.555 起的剧本文本版本（见上一节的方案）
- 名字框在原位画回：现在隐藏后名字框是空的，说话人由阅读层按句首的名字显示在它自己那一行上方；要画回名字框的位置，需要画字循环的画布坐标到屏幕的换算
- euphoria 0.500 完整 MeguLit 实机通过（2026-12-08，隐藏、快进松开停句；截图在 #2027 评论）
- OZMAFIA!! 0.474 实机：消息流每句应答、原文的字不画，但画字层换上的全角空白 0x8140 被画成「丂」样的字形（正文行和名字框）。替换本身生效（字符指针就是 pushad 保存的 EAX，三个版本相同），像是这一版的画字路径按 GBK 解读了这个码位。不能改成半角空格：位块函数按返回的步进累加 x，阅读层用这个位置原位画。下次实机先抓这一版的字体、字符集和画字调用，再定换什么字符；查清前它的 seed 不开 `draw.yurisMessage`
- UTF-8 的国际版（`codepagechecker` 认出的版本）没有样本
