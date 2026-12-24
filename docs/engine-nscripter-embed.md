# NScripter 内嵌读码表

NScripter（高橋直樹的 nscr.exe，各作品把它改名后随游戏发行）没有公开源码，每部游戏带的构建都不一样。这份表按构建记录：文本从哪里进、正文 / 选项 / 回想各在哪个例程、MeguLit 在哪里读和隐藏、验证到哪一步。ONScripter 系（SDL，开源重写）是另一套二进制，见文末

相关代码：`native/megulithook/NScripterTextSig.h`（按结构找例程 + 一段正文的语法，纯字节）、`native/megulithook/NScripterText.h`（运行时钩子）、`tools/engine-sigs/nscripter-text.cjs`（同一算法的 JS 版，夹具和测试用它）。正文和标准文字选项分别使用 `draw.nscripterBody` 和 `draw.nscripterChoice`，旧的 `draw.nscripterText` 仍允许两者（内核和 NScripter 引擎层都默认关，完整 MeguLit 下逐构建实机通过前由游戏差分打开；打开后钩子 DLL 按结构找例程，找不到的构建不挂任何钩子）

## 引擎怎么显示一行正文

以下例程名是我们起的，exe 没有符号。地址见下一节的表

1. **解释器主循环**逐字节读解码后的剧本。一行的开头不是字母就是正文：它把这一段抄进栈上的缓冲，途中把 `$字符串变量`、`%数值变量`、`?数组` 展开成全角字，遇到行尾结束；有两个全局开关（推测是 `textgosub` 和 `linepage` 置的）开着时在每个 `@` / `\` 处就结束一段
2. 这一段交给**正文显示例程** `__thiscall show(this, const char *piece, int noWait)`。它用一张字节分类表走这一段：

   | 字节 | 含义 |
   |---|---|
   | `@` `\` | 等待点击 / 等待点击后换页 |
   | `!w数字` `!d数字` `!s数字` `!sd` | 等待、可跳过的等待、文字速度 |
   | `#rrggbb` | 换色 |
   | `&数字`、`<数字…>` | 行内按钮 |
   | `(本文/读音)` | 注音，读音由**注音例程**画 |
   | `/` | 行尾不换行 |
   | `_` | 取消紧跟其后的 `@` `\` |
   | `{…}` | 行内赋值 |
   | 空格、Tab | 跳过 |
   | 其余 | 一个两字节字符：写进回想日志，再用 `TextOutA` 画进字形位图、合成到文字层 |

3. **回想日志**在显示例程里逐字写入，内容取自传进来的那一段。所以把这一段换掉，回想里也会跟着变
4. `select` / `selgosub` / `selnum` 的指令处理读完各选项字符串后调**选项界面例程** `__thiscall select(this, int count, int x, int y, char **texts)`，它用**格子画字例程** `__thiscall cell(this, const char *text, int *x, int *y, color)` 画每一项，自己做鼠标命中和高亮重画。`csel` 只把选项存起来，由剧本自己用文字精灵（`lsp ":s/…"`，**文字精灵例程**）画
5. **回想界面例程**是一个模态循环：从日志取一页，自己画（含注音例程），处理翻页。点击等待、选项界面、`systemcall lookback` 都会进它

## 逐构建的地址（相对镜像基址）

| | うみねこのなく頃に（海猫鸣泣之时）EP1 | ほたるゆき -SnowSky Edition- |
|---|---|---|
| exe | `うみねこのなく頃に.exe`，450560 字节，PE 时间戳 0x46114c47（2007-04） | `data\hotaru.exe`，737280 字节，PE 时间戳 0x4a0f427f（2009-05）；根目录的 `hotaruyuki.exe` 只是启动器 |
| SHA-256 | `7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034` | `16788a182f59f624f8f8e9ccf8e70acdaee45b25c0885b06434cb29476a492b8` |
| 剧本 | `nscript.dat` | `data\nscript.dat` |
| 解释器主循环 | 0x13100 | 0x18590 |
| 指令分派（一个 6–8 万字节的函数） | 0x2d940，指令名比较时跳过首字母 | 0x32150，比较整个指令名 |
| 正文显示 show | 0x26340–0x28680 | 0x29880–0x2bd54 |
| 字节分类表 / 跳转表 | 0x286bc / 0x28680 | 0x2bd94 / 0x2bd54 |
| show 里装载 TextOutA 的寄存器 | edi，钩子在 0x26ab5 | esi，钩子在 0x2a4b6 |
| 注音例程 / 它的 `call [TextOutA]` | 0x1db00 / 0x1defe | 0x20e20 / 0x2121e |
| 笔位全局量：列 / 行 / 横距 / 纵距 / 横原点 / 纵原点 | 0x1c34b8 / 0x1dbc80 / 0xadde8 / 0x16838c / 0xed5bc / 0xf2a44 | 0x199910 / 0x199a34 / 0x88228 / 0x13e7d4 / 0xc79fc / 0xc8e88 |
| 画面宽（这两个构建的高在其后 4 字节）/ 字高 / 竖排开关 | 0x6a348 / 0x167e58 / 0x3a99fc | 0x70560 / 0x13e2a0 / 0x363870 |
| 格子画字 cell | 0x22610 | 0x25af0 |
| 选项界面 select | 0x28740–0x29295 | 0x2be10–0x2c965 |
| 回想界面 | 0x1f9f0 | 0x22e40 |
| 系统调用（右键菜单、存读档、回想入口） | 0x2a410 | 0x2def0 |
| 点击等待 | 0x15c30 | 0x19780 |
| 文字精灵（`lsp ":s/…"`，csel 的选项） | 0xf540 | 0xf150 |
| 格子换算的全局量：横距 / 横原点 / 纵距 / 纵原点 / 画面高（宽在它前 4 字节） | 0xadde8 / 0xed5bc / 0x16838c / 0xf2a44 / 0x6a34c | 0x88228 / 0xc79fc / 0x13e7d4 / 0xc8e88 / 0x70564 |
| 文本行指令集 | `@ \ ! # & ( ) / < > _ {` 和空白 | 同左 |

两个构建的地址、寄存器、分类表的类号都不同，结构一样

### 其余构建（2026-12-23）

2001 年到 3.07 的构建由同一套代码认出，下表是找到的地址，代码里没有按构建分的分支。夹具名是 `validation/fixtures/engine-sigs/nscripter-text.json` 里的名字，SHA-256 也在那里

| | build-2001 | build-2002 | build-2006 | build-2015 | build-2018 | build-3.05 | 3.06 | build-3.07 |
|---|---|---|---|---|---|---|---|---|
| 来源 | 2001-07 的作品 | 月姫（月姬）2002-12 的构建 | 月姫（月姬）v1.4 / v1.6 用的 2006-01 构建 | 官网 2015-09 版 | 官网 2018-02「旧ビルド環境」版 | 官网 2026-08 | 官网 2026-08 | 官网 2026-11 |
| 正文 show | 12ca0–13e48 | 1b100–1c80c | 23780–253c4 | 4bdc0–4e3f8 | 4fe90–525a8 | 2f3f0–31d34 | 2f210–31b54 | 2f0f0–319c8 |
| 这一段从哪里进 | `[esp+4]`，没有 noWait（`ret 4`） | `[esp+4]`（`ret 8`） | 同左 | ecx，this 在栈上（`ret 4`，链接时优化） | 同左 | `[esp+4]`（`ret 8`） | 同左 | 同左 |
| 画字处用的 TextOutA | 两处直接 `call [TextOutA]` | esi、直接、esi | edi | esi、直接、esi | esi、直接、esi | ebx | ebx | ebx |
| 注音例程 / 它的 `call [TextOutA]` | 没有注音 | 1af40 / 1b055 | 1c730 / 1cb2e | 43f10 / 442e0 | 47ed0 / 482a0 | 2e1f0 / 2e5d3 | 2e010 / 2e3f3 | 2ded0 / 2e2b3 |
| 列 / 行 | 1523f4 / 1523fc | 1b0354 / 1b035c | 1f2e60 / 20b624 | 144b7c / 144d9c | 14fb84 / 14fda4 | 16a074 / 15cbb4 | 同左 | 同左 |
| 横距 / 横原点 | 1522e8 / 1521dc | 1b0248 / 1b013c | a3dc8 / 121d9c | ab6cc / ebfc8 | b26d4 / f6fd0 | 151b84 / 16b480 | 同左 | 同左 |
| 纵距 / 纵原点 | 1522ec / 1521e4 | 1b024c / 1b0144 | 19c964 / 127024 | edb80 / ed550 | f8b88 / f8558 | 108aac / 15e6cc | 同左 | 同左 |
| 画面宽 / 高 | 495f0 / 495f4 | 44680 / 44684 | 60330 / 60334 | 965ec / 967f0 | 9d5e4 / 9d7e8 | aeafc / aeaf8 | 同左 | 同左 |
| 字高 / 竖排开关 | 152400 / 没有竖排 | 1b0360 / 2bd52c | 19c438 / 3d6f24 | ed660 / 18fe34 | f8668 / 19ce44 | 1524b8 / 1707d0 | 同左 | 1524b8 / 171094 |
| 格子画字 cell | 16250 | 1fc80 | 20240 | 45d20 | 49ce0 | 36720 | 36540 | 363c0 |
| 选项界面 select | 15940–1620e | 1f0e0–1fc65 | 25460–25fb4 | 4b210–4bdbf | 4f2e0–4fe8f | 35b40–36717 | 35960–36537 | 357e0–363b7 |
| 文本行指令集里没有的 | `& ( ) {` | `& {` | `{` | — | — | — | — | — |

- 画面高不一定在宽的后 4 字节，单独找
- 链接时优化的两个构建：cell 的纵坐标指针在 ecx、this 在 edx（`ret 0Ch`），select 的 this 也在栈上，后面的参数都往后一格（`ret 14h`）
- 2007-09 的 Moonlight Wedding 和 EP1 是同一代编译结果，地址不同（show 267d0）

## MeguLit 在哪里读、怎么隐藏

| 项 | 读取点 | 隐藏 / 写回 | 清页 | 状态 |
|---|---|---|---|---|
| 正文 | show 入口，`[esp+4]` 是这一段（链接时优化的构建在 ecx）。流名 `NScripter`，角色 = 正文，文本 = 去掉文本行指令和注音读音后的字。位置：同一入口按引擎自己的算法读笔位（`列 × 横距 + 横原点`，`行 × 纵距 + 纵原点`，游戏画布像素）、画面宽高和字高，文字发出去之前先报 `ToMe_NSCRIPTER_POS`，内核转成 `nscripter_adv_v1` 画布位置，阅读层不用校准就把这一句放在游戏原本要画的地方。竖排（开关不为 0）不报 | 阅读层在隐藏时（内核在控制文件第一行写 `nscripterHide=1`，跟着用户的隐藏开关走，0.25 秒内生效），从第一段起每一段都不画，不等桥选流、也不等桥的答复：这一段原样交给引擎，只把 show 里装着 TextOutA 的寄存器换成一个什么都不画的函数，注音例程从 show 进来时把它那次 TextOutA 的长度改成 0。等待、换页、文字速度、回想日志都照引擎自己的走。桥回空白时再核对一次隐藏开关，切回原文或校准后到达的空白答复不能再次隐藏。桥回别的（原样放行：快进、标签、用户要看原文；或译文）都交给游戏照原样画：这一段从不改写，所以任何代码页、任何长度都不会弄坏它的等待和换页。嵌入译文不由这里写 | 引擎自己清页；每一段进 show 时先恢复成「画」，再按隐藏开关和答复决定 | 见下节 |
| 名字 | 引擎没有名字框，名字写在正文里（如「【戦人】」或对话的引号前） | 随正文 | — | 不单独处理 |
| 选项（select / selgosub / selnum） | select 入口：`[esp+4]` 项数、`[esp+16]` 各项字符串的指针数组（链接时优化的构建各往后一格）；它每画一项调一次 cell（`[esp+4]` 字串、`[esp+8]` / `[esp+12]` 指向格子坐标，负数是像素） | 获得选项权限且阅读层在隐藏时（`nscripterHide=1`）：cell 收到的字串换成等长全角空白（select 的命中区按字数算，不变），每一项按格子换算出画布位置后报一行不分引擎的 `ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s<菜单>.<序号> x= y= size= canvas=WxH hidden=1 text=`（#2072，`core/engine-text-rows.cjs`），阅读层经 `hookGlyphExtra placed`（#2065）在原位画。没在隐藏时照报 `hidden=0`，阅读层不画第二遍。菜单含单字节或损坏的标签、超过 16 项或每项 120 字节时不动。单项越出画布时该项交回游戏，高亮重画时复核权限和位置 | select 返回时每一项报 `ev=gone`（入口处把返回地址换成一小段转发） | 见下节 |
| 选项（csel） | 剧本用文字精灵自己画，每部作品不同 | 未做 | — | 未做 |
| 脚本回想 | 2009-05 构建的样本用 `getlog` 取记录、`logsp` 画到精灵。版本表指定 `logSprite` | 只对能完整定位的整页向绘制例程传等格空白副本，原记录不改。阅读层按 `role=log` 逐行画 | 同一精灵重画时先撤销旧行。`vsp` 负责显隐，`csp` 删除单个或全部时撤销 | 见下节 |
| 内置回想 | `systemcall lookback` 的模态循环 | 保留原字，当前句跟着文字窗口收走 | — | 列表里的字**未做** |

第一轮实机（12-08）看到海猫的第一段原文漏出：这一段建出了桥里的 `NScripter` 流，桥只等已选中的流，所以没人答它，照常画了。现在由 `nscripterHide` 决定，不再依赖选流（`validation/engine-draw-nscripter-text.test.cjs`「第一段也不画」）。

没有种子的游戏（引擎层的 `uncalibrated`）带 `draw.engineBody`，控制文件写 `nscripterPlaced=1`。引擎照常排版、折行、打字，每个字在被画的那一刻读出列和行，位置就是游戏自己排的格子，不另算折行（`NScripterBody.h`）。记录和其他引擎同一套（`core/engine-body.cjs`）：打字时 `typing=`，整段到齐后 `ruby=` 和 `body=`，引擎清页（列和行回到 0）后 `cleared=`。脚本用 `rubyon` 给注音留了行距时，字落在行底，比「行 × 纵距 + 纵原点」低「纵距 − 字高」。正文例程只在这种时候执行 `sub r32,[字高]`，这条指令上的钩子（`NScripterRaise`）就是依据。紧跟着读的另一个全局量会让行本身也变高，它开着时不猜位置，留给游戏画。竖排、找不到笔位的构建、含有自定义外字或解不出的字的段，都留给游戏画。找到笔位后报一次 `ready`，阅读层才免去校准；没报的照旧先校准。有种子的游戏控制文件一字不变，也不发这些记录。

引擎对每个字只画一次，画进自己的文字层，漏掉的字要到换页才会再有。所以没画的字连同位置、颜色和游戏自己的字体按页记下（`NScripterGive.h`），有没有种子都一样，条件是找到了笔位。玩家关掉隐藏、按 Alt+H 或者 MeguLit 退出后，0.25 秒内把这一页用游戏自己的字画回游戏窗口，期间每帧看一次，游戏重绘盖掉了马上再画（有动态光标的游戏一秒重绘好几次，隔 0.25 秒才补会一闪一闪）；引擎清页后不再画。注音读音不画回。画回用自己的线程，读控制文件的是另一个：系统第一次用某个字体画字可能卡几秒，这期间重新打开隐藏也要马上生效，否则下一句会留给游戏画。第一次用字体也不留到画回的时候：字还藏着，画回线程就先用同一个字体在屏幕外画一遍（`MakeReady`），字体一直留着，这样按下 Alt+H 原文马上回来；这一遍不占页锁，游戏不会跟着停。MeguLit 重新连上时钩子会重新装上，上一次连接时藏掉的字新的阅读层没见过，继续由画回显示到换页。

没有种子的游戏里，阅读层的整页跟着游戏自己的文字窗口走。解释器有两个全局量：文字窗口在不在（`textoff`、右键菜单、内置回想、存读档、`erasetextwindow 1` 时的画面切换，收窗口都走同一个例程，它先比较这个量是不是 1，再写 0），和 `texthide` / `textshow` 之间「只收文字」的那个（2001、2002 年的构建没有这条命令）。`NScripterWindow.h` 按这两种写法找到它们，每 50 毫秒看一次，收走报 `window=0`，回来报 `window=1`，新的一段开始显示时也算回来；`core/engine-body.cjs` 转成 `hookDialog`。所以剧本自己画的回想、菜单和内置的一样处理，不看画面。窗口收走期间也不画回原文。`erasetextwindow 0` 的游戏在窗口还立着时把精灵盖在上面，这时窗口没收，阅读层也不收。

钩子要么全部装上，要么一个不留：中途有一处挂不上，前面挂好的都撤掉。

打开正文后，桥忽略窗口菜单和转码产生的副本，保持 `NScripter` 正文流，并用 `skipHidden` 在快进时继续隐藏。只开标准选项时仅排除转码流，防止多条标签连成一句正文。两项都关时沿用原来的选流规则。

2009-05 构建在带系统菜单的 640×461 客户区内画 640×480 的画布，下侧裁去菜单高度，文字坐标不缩放。仅当当前窗口有菜单、客户区等宽且高度差符合系统菜单高度（含共享边框）时，上报可见高度，避免阅读层二次缩放。保留其他分辨率和全屏的原始画布。

控制文件（`%TEMP%\MeguLit\draw\<pid>.txt`）第一行的 `nscripterRoles` 按位组合正文 `1`、标准选项 `2`、脚本回想 `4`。旧的 `nscripterText=1` 只相当于正文和标准选项，设置中第一次单独切换时拆分。两个标记混用、重复或非法值都不开。新配置不向旧 DLL 发送总开关，避免只开一项却把两项都留白；可选的 `#table nscripter show=<hex> glyph= ruby= rubyGlyph=`（版本层 `draw.engineTable`）把构建钉死，和签名找到的不一致就不装。日志（hook-diagnostics.log）：

```
ToMe_NSCRIPTER found: show=26340 glyph=26ab5 reg=7 ruby=1db00 rubyGlyph=1defe     找到例程（每个 NScripter 游戏一行）
ToMe_NSCRIPTER on: …                                                             钩子装上了
ToMe_NSCRIPTER off: <原因>                                                        这个构建不认 / 版本表不一致 / 钩子没装上
ToMe_NSCRIPTER pen: col=1c34b8 row=1dbc80 …                                      笔位全局量也找到了（否则 pen: not found，没有种子的游戏就不藏）
ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480  下一段从哪里开始画
ToMe_DRAWRUN engine=nscripter body=3 at=0 canvas=640,480 size=26 color=ffffffff pen=24,54,26;… text=…   这一段每个字画在哪
ToMe_NSCRIPTER window: shown=1b9dc0 hidden=3a9768                                文字窗口在不在的全局量（not found：菜单和回想打开时整页不收）
ToMe_DRAWRUN engine=nscripter window=0                                           游戏收走了文字窗口（window=1 回来了）
ToMe_NSCRIPTER hidden pieces: about N characters not drawn                       隐藏在生效
ToMe_NSCRIPTER choices found: cell=22610 select=28740-29295                      选项例程也找到了（否则 choices off: <原因>，只做正文）
ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s1.0 x=60 y=220 size=26 canvas=640x480 hidden=1 text=…   一项选项和它在画布上的位置
ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s1.0                                 选项界面返回（每一项一行）
```

选项例程的找法：直接调用三次以上的例程里，把坐标取负两次（负数是像素）、又各做一次「格子 × 间距 + 原点」的那个是 cell，横坐标是紧跟字串的那个指针；select 是调用 cell 至少三次、以 `ret 10h`（链接时优化的构建 `ret 14h`）返回的唯一一个。

右键系统菜单也用这个选项例程，而且会在选项的等待循环里再进一次。两者按调用处区分：剧本的三个指令把正文的列和行（两个全局量）压栈后调用，菜单压的是 0、0 和自己的条目表，9 个夹具构建都是这样，菜单条目一律由游戏自己画。钩子换掉了例程的返回地址，所以每次进入各记一份（返回地址、它在栈上的位置、各项和行号），返回时按栈位置取回。只记一份的话，外层选项返回时会跳到菜单那边的调用处，拿着剧本这边的栈往下跑，2018 版走到菜单函数末尾的 /GS 检查（+0x2E511，返回地址 +0x2E516）就以 0xc0000409 退出。

长句打到一半时关掉隐藏，这一段剩下的字仍然不让游戏画，跟着这一页一起画回；否则它们会留在游戏画面里，再开隐藏也收不掉，要等翻页。这一段里剩下的注音读音不画回，和这一页已经收走的注音一样。

### 脚本回想的识别与换行

- 「阅读窗口」能接管正文，不能在游戏里绘制选项和回想。打开「隐藏游戏原文」并授权正文时只发送 `nscripterRoles=1 nscripterHide=1`，切回原位绘制后恢复各项授权。读模式仍保留游戏原文
- `draw.nscripterBacklog` 默认关闭，只有已核对的程序版本和脚本精灵才提供这个选项。精灵编号用十进制，范围为 0 至 999。2009-05 样本用 301。只开回想时，正文流继续读取，游戏保留正文
- 在 `logsp` 生成精灵的调用处核对坐标、行列数、字体、横排间距与禁则表。按脚本换行和实际列宽分行，避免在行首放句号、行尾放前引号。只接管完整的双字节横排文字。遇到分隔线、控制指令、竖排、越界或不能完整解码的行时将整页留给游戏
- 收起当前句与绘制回想行分开处理。打开回想时即使某页由游戏自绘，当前句也保持收起。脚本翻页时撤下旧行，返回正文时撤下全部回想字框。撤销隐藏后已经生成的精灵要等下一次原生重画才恢复，此前保留阅读层文字

## 验证

| 构建 | 静态 | 回放 | 实机 |
|---|---|---|---|
| うみねこのなく頃に（海猫鸣泣之时）EP1 | 整个 exe 里签名只命中一处 | `validation/engine-draw-nscripter-text.test.cjs`、`native/megulithook/selftest/run-nscripter.cmd` | 见 PR |
| ほたるゆき -SnowSky Edition- | 同上 | 同上 | 见 PR |
| 2001 / 2002 / 2006 / 2015 / 2018 / 3.05 / 3.07 | 整个 exe 里各只命中一处 | 同上 | 见 PR |
| 3.06、Moonlight Wedding | 整个 exe 里各只命中一处 | 无夹具 | 见 PR |

正文例程的找法：先找「`cmp eax,7Bh`（或 5Fh）、查字节分类表、经跳转表跳走」，分类表的指令集必须是已知的那些。例程里要用到的东西不按某个编译器的字节去匹配，而是从例程实际计算的内容读出来（`tools/engine-sigs/x86-flow.cjs` 和 `native/megulithook/X86Flow.h` 是同一套：小型 x86-32 解码器，加上一遍从前往后的数据流）：

- 这一段是「例程按字节读的那个参数」，栈上或 ecx，和 `ret` 的字节数对得上才算
- 画字处是例程里对 TextOutA 的每一次使用，有一处不认得就整个不挂
- 画面宽是算 24 位行距用的那个全局量；之后第一个被减一比较的别的全局量是画面高
- 列和行都归零时，待定的竖排开关写进生效的那个，这一处同时给出列、行、竖排开关；没有竖排的 2001 版用 cell 的格子区分横竖
- 横坐标是「列 × 横距 + 横原点」，纵坐标是「行 × 纵距 + 纵原点」；字高是放大三倍的两个全局量里的第二个
- 有一项对不上或不唯一就没有笔位，只读字

新构建怎么加：`node tools/engine-sigs/nscripter-text.cjs <exe>` 看认不认；认就 `node tools/engine-sigs/nscripter-text-fixture.cjs <名字>=<exe>` 把它加进夹具，再在上表补一列。不认时它会说差在哪（指令集不同、找不到序言、画字处不认得、参数和返回对不上……），那是新的一种构建，要重新读

## PONScripter

PONScripter 是 ONScripter 的一支，SDL 和 FreeType 都静态链接在 exe 里，画字不经过 GDI，`MeguLit_GDIHIDE` 装上也藏不到东西。没人校准过的游戏由 `native/megulithook/PonscripterBody.h` 接手，库里仍认作 NScripter，用同一份配置（`core/profiles/engines/nscripter.cjs`）和同一组控制文件开关

这个解释器把正文画在一张自己的图（`text_info`）上，每帧再叠到画面上，所以：

- **藏**：`drawGlyph` 每画一个字（先影子后正字），把裁剪矩形换成图外的，图就一直是空的。文本缓冲、笔位、等待、回想都是游戏自己的，照常走
- **位置**：横坐标是笔位，字号取字体信息；行里的字框高低用汉字实际画出来的位置学（汉字在字框正中），第一个汉字之前的字先等它
- **换页**：图被清空、笔位也回到开头是新的一页；清空时笔位还在是菜单或回想占了位置，阅读层的页收走
- **回来**：`restoreTextBuffer` 用文本缓冲把页重画一遍。缓冲就是当前页的那个，照样藏，阅读层的页回来；是别的缓冲就是回想里的旧页，留给游戏
- **文字窗**：`display_mode` 和 `refresh_shadow_text_mode` 说文字窗在不在，阅读层跟着收放
- **关隐藏、Alt+H、MeguLit 退出**：在游戏自己的线程上调它的 `restoreTextBuffer` 和 `textshow`，整页由游戏重画
- **文本**：整句由观察器自己的文本流 `MeguLitBody` 给（`ready stream=own`），上游的 `PONScripter2` 流不当台词
- 有阅读层画不出的字（字体自己的替换字形）的页、竖排，整页留给游戏

位置全部按代码结构找，不写地址（`tools/engine-sigs/ponscripter-body.cjs`，原生 `PonscripterBodySig.h`，两边吃同一份夹具）：`drawGlyph`（退栈 28h）被 `drawChar`（退栈 1Ch）调两次；`blendText`（退栈 18h）被 `drawGlyph` 调两次；`restoreTextBuffer` 第一个调用用四个 0 清图，接着取当前页的缓冲；`textshow` 把显示方式写成 13 再调 `refreshMode`。有一处对不上或不唯一就整部放弃。GCC 4.8、10、12、13、15 编的七个构建都认得，加夹具用 `node tools/engine-sigs/ponscripter-body-fixture.cjs <名字>=<exe>`

自测 `native/megulithook/selftest/run-ownstream.cmd`（`ponscripterbody.cpp`）

## ONScripter 系

ONScripter、ONScripter-EN、ONScripter-jh、ONScripter-RU 是用 SDL 重写的开源解释器，二进制和上面完全不同：字形走 SDL_ttf，不经 GDI。仓库里只有 LunaHook 自带的只读钩子（`engine32/Onscripter.cpp`、`ONScripterru.cpp`），没有隐藏。本机没有 ONScripter 打包的日文作品，**未做**；要做时对照它们的源码（GPL）里 `ONScripter::processText` 和 `drawChar`，语法与上面的分类表基本相同
