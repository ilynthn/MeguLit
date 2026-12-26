# RealLive 内嵌读码表

RealLive 的对话框文字怎么读、怎么让游戏不画原文，按引擎版本逐版登记。改 RealLive 的钩子、给一部 RealLive 游戏开 Seed 之前读这一篇。逆向只读本机的原版 exe（静态，capstone 反汇编），夹具只存匹配要用的代码窗口（`validation/fixtures/engine-sigs/reallive-draw.json`）。

## 两条通道

| 通道 | 位置 | 做什么 | 开关 |
|---|---|---|---|
| 文本流 | LunaHook 的 "RealLive" 钩子，挂在画字例程第一条指令（第一次 `GetGlyphOutlineA` 时由 `ebp` 找到；`native/megulithook/Reallive.cpp`，参数和上游一样） | 读每个字（大端 Shift-JIS），按调用方（上下文 = 返回地址）和入口处的 `esp`（split）分流；**只读，不能写回** | 总开 |
| 画字 | 同一个画字例程 +0x30（`push ebx`；`native/megulithook/RealliveDraw.h`、`RealliveDrawSig.h`，按结构找，不写死地址） | 每个字的调用方（= 哪个文字区）、字、笔位、目标面；按角色把字换成全角空格 | `draw.sourceHide` / `draw.roles` / `draw.realliveBacklog`，默认关 |

文本流不能写回，所以以前 RealLive 只能读：通用 GDI / 字形隐藏探测也藏不住（引擎把字形缓存在自己手里，2026-12-08 智代アフター实机日志 `hide probe off RealLive`），正文和名字一直是游戏原文。

## 画字例程

`drawChar(dst, 0, w, h, ch, x, y, …)`，cdecl，无帧指针。先看字体设置有没有变（变了刷新），再在引擎自己的字形缓存里找这个字，找不到才 `GetGlyphOutlineA` 栅格化，最后贴进 `dst`。`ch` 是大端 Shift-JIS 数（`0x82a0`），`x` / `y` 是 `dst` 里的笔位。

```
sub esp,10h; push A; push B; call changed?; add esp,8; test eax,eax; jz +17h; call refresh; push A; push B;
call copy; add esp,8; push ebx; push ebp; push esi; lea eax,[esp+18h]; push edi; mov edi,[esp+34h]
```

钩子在 +0x30（`push ebx`）：那里 `esp` 比入口低 0x10，调用方返回地址 `[esp+10h]`，`dst` `[esp+14h]`，`ch` / `x` / `y` 在 `[esp+24h]` / `+28h` / `+2Ch`。LunaHook 的钩子已经在第一条指令读过这个字，所以把 `[esp+24h]` 换成 `0x8140` 只影响画出来的字，读到的文本还是原文。

## 调用方 = 文字区

每个 `call drawChar` 是一种排版（两个版本都是 11 个）。调用方在调用前从拥有者对象取目标面和尺寸，按这个认：

| 种类 | 怎么认 | 是什么 | 角色 | `srcHide` 位 |
|---|---|---|---|---|
| type | 调用前 40 字节取消息窗的面 `[obj+14h]`、尺寸 `[obj+368h]` / `[obj+36Ch]`；前 72 字节取笔位 `[win+90h]` / `[win+94h]` | 逐字打字（正在显示的这一句） | line | 1 |
| page | 同一个面；字从记录 `{word x, word y, word ch}` 里读（`mov r16,[reg+4]`） | 整页重画：消息窗里显示的回想页、关回想 / 关菜单 / 读档后恢复的那一页 | 无 | 按布局区分 |
| string | 同一个面，其余的那一个（一个循环画一串，调色板颜色） | 往消息窗里画的一串（1.4.8.8 实测有注音） | 无 | 随正文处理已定位的注音 |
| name | 名字窗的面 `[obj+1Ch]`、`[obj+20h]` / `[obj+24h]`，离 type 比离 page 近 | 名字窗的实时名字（双字节、单字节各一个） | name | 2 |
| pgname | 同一个面，离 page 比离 type 近（和整页重画在同一个函数里） | 整页重画时的名字：回想页条目的名字、恢复页的名字 | 无 | 按布局区分 |
| 其他 | 全局表、普通字串 | 不是对话框（两个版本各 4 个） | 无 | 不隐藏 |

缺少布局时，整页重画保留游戏原字。版本差分的 `draw.viaRoles`（`#role <调用点 rva>=<角色>`）仍可标注调用方。已确认的版本按下文区分两种重画。

## 源头隐藏和回报

- 控制文件 `#cfg … srcHide=<位>`：1 正文、2 名字（4 选项、8 系统在 RealLive 上还没有调用方对应）。角色在位里的字换成 `0x8140`；空白、控制码、不是这 11 个调用方的返回地址都不动。
- **文本流不改**：`Reallive.cpp` 只多两行（引入 `RealliveDraw.h`、attach 时先读镜像），"RealLive" 钩子的参数、分流和上游逐条相同，开不开键都一样。
- 正文第一字隐藏时写 `MeguLit_SRCHIDE hit engine=reallive stream=<例程>:<返回地址 - 模块基址>:<钩子处 esp + 0Ch> n=<个数>`，这就是上游给这个字的文本流键（上游的 split 比入口处 esp 小 4：2026-12-08 实机第一次按入口 esp 报成 `19fd84`，上游流是 `19fd80`，桥接对不上，流一直只读；改后对上，流变成隐藏专用）（例如实机选中的台词流 `415b00:9a595:19fd80`，`9a595` 是打字调用点 `9a590` 的返回地址）；换了一条流立刻再报，同一条流最多一秒一次。HookBridge（`SourceHideHit`）把它点名的那条流变成隐藏专用（`embed` + `hideOnly`，不写回），通用 GDI / 字形探测对它停手；流还没出现时先记下，出现时补上。名字流、回想流（role 2 / 3）、能写回的流不受影响。阅读层接手画这一句。
- 开关默认关（2026-12-08 转正合并：完整 MeguLit 实机没全过之前引擎层不打开，所有 RealLive 游戏和以前一样）。要打开，在这部游戏的版本差分（`The Seed/reallive/<游戏>/versions/<exe 的 SHA-256>.json`）`settings.draw` 里加 `"sourceHide": 3, "sourceHideProbe": true`，重启游戏生效。文本流本来只读，阅读层要等流变成隐藏专用才开始隐藏；可流要等第一句真被留空才变。所以「隐藏游戏原文」开着、选中的流还只读时（hook-control 打开隐藏探测），`HookNative.sourceHideWanted` 就下发正文和名字两位；探测停（隐藏关掉）就撤；校准要看原文时不下发。别的引擎（`sourceHideProbe` 默认 false）照旧只在阅读层隐藏时下发。
- 缺少布局时，名字隐藏后由阅读层的名牌显示说话人（`HookNative.speakerPlate`，位 2）；说话人来自剧本（`services/original-engines/reallive.cjs` 的 `speaker`，例如 `SEEN0628` 的 `【朋也】「やっと、ひとりで回らせてもらえるようになったよ」`）。名字不画在名字窗原位。
- 记录（`roles=1` 时）：`ToMe_DRAWRUN engine=reallive run=N site=<rva> role=<角色|-> kind=<type|page|string|name|pgname|-> dst= n= x0= y0= x1= y1= [hid=1] text=`。装上时一行 `on: draw <rva> hook <rva> sites=<rva>:<t|p|s|n|g>,…`；签名对不上时 `off: <原因>`，钩子不装，一切照旧。

## 读码表（按 exe 版本）

| 版本 | 作品（样本） | 画字例程 | type | page | string | name | pgname | 其他 |
|---|---|---|---|---|---|---|---|---|
| 1.3.5.4 | 智代アフター ～It's a Wonderful Life～（智代After） | `0x415b00`，钩 `0x415b30` | `9a590` | `c2972` | `999ff` | `993b3`、`9946b` | `c2bf1`、`c2c27` | `1cea1`、`1ceed`、`cf8f8`、`cfc51` |
| 1.4.8.8 | 鬼畜眼鏡（鬼畜眼镜） | `0x410000`，钩 `0x410030` | `116570` | `818f7` | `1159a5` | `11534a`、`11541a` | `81ce1`、`81d17` | `264a1`、`264ed`、`8da2d`、`8ddb0` |

（调用点是 rva。）

实机（1.3.5.4，2026-12-08，HookBridge 直连，不是完整 MeguLit）：`9a590` 是逐字打字；`c2972` 画回想页，也画关回想后恢复的那一页；`993b3` 是实时名字，`c2c27` 是回想页条目和恢复页的名字。`#role` 标注、`srcHide=3` 时消息窗和名字窗都是空的，记录全是 `hid=1`、原文完整（那一轮 `c2972` / `c2c27` 也藏了，回想页是空的，旧版因此不藏这两类）。按结构认出的结果和实机标注一致。当时 1.4.8.8 只做了静态检查。

## 确认布局的版本

在这两版的窗口模式中，回想与恢复页在同一调用点传入不同的前景色表项。`draw.engineTable` 由版本差分提供，包含 `canvas`、正文面 `textBox`（原点、尺寸、字距、首行偏移、行距）、名字面 `nameBox`（原点、最小宽度、高度、字距、最大实测宽度）、`ink`（常规、回想、阴影三项的模块内偏移）和 `sites`（逐字打字和读写档菜单的两个调用点）。引擎核对表和调用点，绘字时还会核对表面尺寸。缺表和未确认版本不提供回想开关

- 正文沿用 `draw.sourceHide` 位 1，`RealliveRows.h` 把游戏留空的最终页按原笔位分块送给 `core/reallive-draw.cjs`。打字中的笔位只供临时绘制，整句到来后由阅读层接管。只有完整的一页与刚收到的文本流末尾匹配，才去掉快进连入的前几页。名字沿用位 2 和全局名字开关，按实际笔位发送，遇到旁白或存档界面撤掉
- 回想开关 `draw.realliveBacklog` 独立于正文、名字，默认关闭。隐藏原文时才发送 `realliveLogHide=1`。匹配回想色和阴影的整页重画才按回想逐行显示，保留折行缩进和独立注音。翻页删除多余旧行，退出清空回想。恢复页只继续隐藏与当前已隐藏正文相符的字，读档得到的新正文仍走逐字打字
- 启用上述通道后，桥接自动选流只认当前逐字打字的返回地址，手选不受影响。未识别的选项仍由游戏绘制

## 没校准过的游戏

没有种子、没人校准过的 RealLive 游戏走引擎层的 `uncalibrated` 块（`core/profiles/engines/reallive.cjs`），不需要 `draw.engineTable`。有种子或本机校准过的游戏不走这一层，行为不变；例外是种子写了 `ext.engineLayout: true` 的智代アフター ～It's a Wonderful Life～（智代After，2026-12-26）：引擎侧报 `ready` 后走这一层，自己量的文字区（`draw.engineTable`）不再发（两样都发时引擎按文字区走，不藏正文）；没报 `ready` 就还是原来的种子

- 控制文件多 `body=1`（`draw.engineBody`，只在 `srcHide` 含正文位时发），画字例程照原来的笔位排版，正文和名字画成空白
- 位置从引擎自己的消息窗对象读：`native/megulithook/RealliveBodySig.h` 按结构认出窗口坐标、笔位、名字面和边距的字段，`RealliveBody.h` 每个字读一次。两个样本的字段偏移不同（笔位 `3584h` / `3580h`，边距 0/−1 与 −6/−6），所以字段从代码里取，不写死
- 整句画完或停在等点击处报一条完整记录；打字过程中报 `typing`，只让已画出的字占住位置，不当台词读；注音先于正文报 `ruby`；换页、窗口收起、进回想和菜单报 `cleared`。格式见 `native/megulithook/EngineBodyRows.h`，阅读层入口是 `core/engine-body.cjs`
- 窗口对象认出来以后，每次连上 MeguLit 说一声 `ready`，这时才免去先看游戏自己的画面、试藏一句（引擎文件的 `uncalibratedReady` 块）。画字例程认得出、窗口对象认不出时日志写 `body off: <原因>`，什么都不藏，由「先看见再藏」或用户手动开的悬浮框接手
- 关掉「隐藏游戏原文」、Alt+H、按住快进键、退出 MeguLit（包括崩溃）时不再藏，没画的字由引擎自己的例程在游戏线程上补画，再告诉引擎整屏要重画（打字例程自己画完每个字也这样告诉它），原文当场完整回来
- 不藏的时候仍跟着记这一页（笔位、名字、读音）。再打开隐藏时，屏幕上的这一句当场归 MeguLit，不等下一句：引擎每页新建一块全零的透明文字面，上面只有这一页的字，所以在游戏线程上把这些字的格子清零、整屏重画，再用新编号把整页重报一遍。正在看回想时先不动，退回当前页才接回
- 名字按全局名字开关决定藏不藏；没有名字时引擎把名字面释放，按这个撤名字

两代都一样：引擎侧认出这一版以后，HookBridge 的通用字形隐藏不再动手（`hide.engineAlone`）。打开回想翻到最后一页就是当前句，引擎重排时重新取汉字字形，被它弄成空白会存进引擎自己的字形缓存，这一页就缺汉字。

### RealLiveMax（最后一代）

1.6 起的程序里没有旧版那个画字例程：窗口不再把整页画进一张图，每个字各有自己的小图。`native/megulithook/RealliveMaxBodySig.h` 按代码形状认出窗口数组、页面的字表、字的节点和每帧轮到一个窗口的例程，`RealliveMaxBody.h` 在旧例程找不到时接手

- 每帧轮到窗口时引擎写好每个字的屏幕位置和不透明度，随后把阅读层有的字的不透明度改成 0，引擎自己把它们从画面上擦掉。关掉隐藏后不再改，下一帧原文自己回来，不需要补画
- 位置、正文、字号、颜色都从节点和字表读。行上方的小字是读音。名字窗的名字、写在正文前面的名字单独报
- 是不是回想只看引擎重排窗口时给的回想色标记：进入和翻看回想都带，留给游戏。退出回想时引擎用历史里最新一页的字表、不带回想色重排，这已经是正文；之后逐字打出的句子不再重排，所以不能拿「字表是历史的」当回想。打进窗口的选项、带图片或带阅读层没有的字的一页，整页由游戏画
- 正文走观察器自己的文本流：引擎每次重排窗口都会把整页再画一遍，画字例程上的文本钩子会重复。连上时说 `ready stream=own`，桥接这一版只认 `MeguLitBody`，旧版本仍用原来的流

### AVG32

RealLive 之前的 AVG32 用同一个引擎设置，观察器是另一份：`native/megulithook/Avg32BodySig.h` 按代码形状认消息窗，`Avg32Body.h` 藏字报位置，记录同样写 `engine=reallive`

- 窗口把每个字存在 80×20 的半角格子里，画到屏幕是另一步。只跳过「剧本打字 → 0 号窗口」这条路的画字，格子照旧由游戏写。窗口重画时把正文的格子临时清空，画完放回
- 剧本用【】包住名字，引擎不画括号，只记一个「正在写名字」的标记。名字和正文按这个标记分开，名字照全局名字开关决定藏不藏
- 格子里还是这几个字，就还是这一页；游戏清空格子就是翻页。回看旧文时引擎有一个全局标记，这时一个字都不藏
- 选项、名字窗和别的窗口走别的调用点，由游戏画。关掉隐藏时在游戏自己的线程上让引擎把窗口重画一遍，原文回到画面
- LunaHook 的 `avg3216d` / `avg3217d` 只能逐字读，名字和正文混在一起。开始藏之后按打字例程和名字标记分成角色 1（正文）、2（名字）、3（其他）
- 只认 Shift-JIS 的版本。换过代码页的汉化版认不出，照旧显示

签名在さよならを教えて ～comment te dire adieu～（告诉我再见的方法）的程序上核对过。Air（青空）汉化版除了被改过的代码页字节，其余代码形状都对得上。没有实机验证。

## 测试

- `node --test validation/reallive-source-hide.test.cjs`：两个版本的签名、调用方种类和角色（只有 type、name 有角色）、差一点的不认、原生头文件和夹具同步、引擎层的键、探测期间下发 / 撤掉 `srcHide`、回报的流键和上游一致、`Reallive.cpp` 的钩子参数和上游一样。
- `native\megulithook\selftest\run-reallive.cmd`（x86，无游戏）：同一份窗口上的 C++ 签名、隐藏闸门（每个掩码；`srcHide=3` 时整页重画和它的名字不变；`#role` 覆盖）、回报（流键、一次、换流再报）、控制文件。
- `node --test validation/reallive-uncalibrated.test.cjs`：未校准层的控制文件、两个版本的窗口字段、记录走到阅读层的位置和注音、有种子的游戏不变。`run-reallive.cmd` 里的 BodyTest 断言原生一侧的记录。
- RealLiveMax：签名对照 `node tools/engine-sigs/reallive-max-body.cjs scan <exe>`，夹具 `add` / `header`；`selftest/reallivemaxbody.cpp` 断言藏字、位置、名字、读音、回想、选项和关掉隐藏。
- 新版本先跑 `node tools/engine-sigs/reallive-draw.cjs <exe>`；对得上再 `node tools/engine-sigs/reallive-draw-fixture.cjs add <名字> <exe>` 和 `… header`。

## 没做 / 未验证

- 完整 MeguLit 下的实机（阅读层画正文、名牌、`SRCHIDE` 回报后流变成隐藏专用、快进、读档、回想）：未验证。
- 每句的台词流是不是同一条（`esp` 不变）：实机那一轮打字流的键一直是 `415b00:9a595:19fd80`；换流时回报会再点名新流，没实测。
- 两版已验证窗口模式游戏底帧和阅读层 DOM 回放。完整桌面实时合成、全屏及其他发行版本未验证。
- 未校准层只有夹具和原生自测，未实机。
- 选项：RealLive 的选项窗还没认出来，不隐藏。
- rlBabel 版本（`InsertRlBabelHook`）不走这条路。
