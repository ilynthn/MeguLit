# KiriKiri / KAG 内嵌读码表

分引擎版本的读码表：每条路线的文本入口、正文 / 名字 / 选项 / 回想（backlog）的读取点、写回点、隐藏方式、清页时机、已验证的游戏和状态。验收标准（店主 2026-12-08）：游戏对话框里不出现游戏自己画的原文，只有 MeguLit 的文字；推进不闪不叠；读模式只由用户手动开；不改游戏文件、不用 OCR 遮盖；单部游戏的特殊性只进它的 The Seed 差分，内核默认不动

协议见 [engine-draw-protocol.md](engine-draw-protocol.md)，分层见 [diff-layers.md](diff-layers.md)，各引擎总览见 [engine-draw-matrix.md](engine-draw-matrix.md)。本文只管 KiriKiri

状态用语：**实机** = 在本机真实游戏上看过截图；**回放** = 生产函数在替身环境里跑过（`validation/*.test.cjs`）；**静态** = 只读文件或源码；没写的就是没验证

## 一张总表

| 路线 | 认法（exe / 插件） | 文本入口 | 正文读取 | 名字 | 选项 | 回想 | 隐藏 / 写回点 | 清页 | 已验证 |
|---|---|---|---|---|---|---|---|---|---|
| A. KiriKiri 2 + KAG3（标准 `MessageLayer`） | exe 资源串 `TVP(KIRIKIRI) 2 core`，`data.xp3` 里 `system/MessageLayer.tjs` 有 `processCh` | TJS：`MessageLayer.processCh(ch)`（`native/krkrtext/script.inc` 逐层包一层）；文本流：`Krkr2wcs`（wcslen / wcscpy 特征）、`KiriKiri1/2`、`tTVPNativeBaseBitmap::DrawText` | 每个字画完后读 `lineLayerPos` / `lineLayerBase` / `fontSize`，一句 = 第一个字到点击等待（`showLineBreak` / `showPageBreak`）；记录 `ToMe_KRKR begin/end` + `ToMe_CHARS` 逐字框 | 高度不到屏高 20 % 的消息层 = 名字层。默认随正文一起不画、不上报，阅读层用自己的说话人名牌；`draw.roles` 上报 `role=name`（游戏照画）；`draw.hideNames` 不画并上报 `role=name hidden=1`，阅读层在原位置画 | `[link]`（`inLink>=0`）或选项框图（`choice.pageFrames` 对 `frameGraphic`）；永不隐藏，`draw.roles` 时逐项上报 `role=choice id=L<层>:<link>` | KAG `HistoryLayer`：游戏自己画，未接管 | 行图层 `lineLayer.drawText` 包一层，隐藏时以不透明度 0 调原函数（排版、换行、点击等待都是引擎自己的）；`draw.embed` 时游戏自己画原文，句末附绘注音和译文 | `MessageLayer.clear` 包装：结束当前句，`page.reportClear` 时补一条空记录 | ファタモルガーナの館（`fata_jp.exe`）：正文隐藏、选项页；见「实机记录」 |
| B. KiriKiri Z + KAGParserEx + TextRender（柚子社系） | exe 资源串 `TVP(KIRIKIRI) Z core`，`plugin\textrender.dll`、`KAGParserEx.dll`、`yuzuex.dll` | 剧本串：exe 内 UTF-8 解码函数（LunaHook `EmbedKrkrZ`，可写回，`EMBED_AFTER_NEW`）；渲染输入：`textrender.dll`（`TextRender` 流）；TJS：`TextRender.done` 之后 `getCharacters(0,n)`（`script.inc trDone`） | `getCharacters` 每项 `text / x / y / cw / size`，原点 = 消息层绝对位置 + `marginL / marginT`，记录号 `100000+n` | `MessageLayer.processName` 收到的名字 + `nameLayer`（独立的 `RelativeLayer`）。`draw.roles` 上报名字牌的框（游戏照画）；`draw.hideNames` 把名字的像素从名字牌上取走，上报墨迹框、颜色和 `hidden=1`，阅读层在原位置画（回放；实机待复验） | KAG `links[i].x/y/w/h` 热区里的字（`role=choice id=K<层>:<link>`）；默认保留游戏文字，`draw.krkrLinkHide` 可接管独立的纯选项文字层 | 游戏自己的回想界面重新走 `TextRender`；未接管，见「缺口」 | 两条：① 引擎侧不画（`textLayer.opacity = 0`，由 `ToMe_CHARS hidden=1` 证明）；② 写回（`EmbedKrkrZ` 把剧本串换成空白或译文，游戏排版的就是 MeguLit 给的串）。HookBridge 的 `hide.engineTrial.*` 决定用哪条 | 空快照 `n=0 rects= text=`（层隐藏、换层、空布局都退休旧行） | 千恋＊万花（`SenrenBanka.exe`）、ライムライト・レモネードジャム：正文隐藏；见「实机记录」 |
| C. KiriKiri Z + KAG3（没有 TextRender） | `TVP(KIRIKIRI) Z core`，没有 `textrender.dll` | 同 A（64 位游戏用 `MeguLitKrkr64.dll`，同一份源码） | 同 A | 同 A | 同 A | 同 A | 同 A | 同 A | 无本机样本 |
| D. KiriKiri 2，自家消息系统（没有 KAG `processCh`） | `kag.fore.messages` 不存在或没有 `processCh`（`script.inc` 返回 `wait kag`） | `tTVPNativeBaseBitmap::DrawText`（图层级画字，逐字）；读正文用 `KiriKiri2`（`GetTextExtentPoint32W`） | HookBridge 按句接片段（`KrkrNoKag`） | 线程拆分值区分（人名线程不锁） | 选项线程不锁，保留原样 | 未接管 | 「源头不画」：`MeguLitDrawSkip.h` 在画字入口把文本换成空 `ttstr`，只对被选中的正文线程 | 按句接器的静默 / 句尾 | オルフレール（冷测试，11-27） |
| E. 旧版 KiriKiri 2（TJS2 2.25 之前，stdcall 导出） | `MeguLitKrkr32` 认出 stdcall 接口后换成 `MeguLitKrkr32Std.dll`（同一份源码） | 同 A | 同 A | 同 A | 同 A | 同 A | 同 A | 同 A | TRUE REMEMBRANCE（`true.exe`，资源包在 exe 内）：窗口模式从开头连点 54 句正文隐藏、说话人、满页译文、菜单和回想都对；全屏未验 |

多语言：同一个 exe 带几种语言的 xp3（ファタモルガーナの館 `data_jp / data_en / data_zh`，千恋＊万花 Steam 版在标题画面切换语言）。路线不变，画出来是哪种语言由游戏决定；读取器按语言分表（`services/original-engines/krkr-lang.cjs`），seed 用 `sourceLangs` 和 `lang.<bcp47>` 描述。实机测试前先把游戏切到日文

## 版本表（本机样本）

| 作品 | exe | SHA-256 | PE 版本@链接时间 | 引擎串 | 文本相关插件 | 路线 |
|---|---|---|---|---|---|---|
| ファタモルガーナの館（海市蜃楼之馆） | `fata_jp.exe` 3658478 B | `17b5941ae0fe1e46894c34e7f1c5bae9a2ef7cdc85fb490c52e305e2c84bde42` | `2.31.2013.411@516666b8` | `TVP(KIRIKIRI) 2 core` | 无 KAGParser 插件（内置）、`extrans.dll`、`layerExImage.dll` | A |
| 千恋＊万花（千恋万花） | `SenrenBanka.exe` 4412928 B | `fd37d708774f8f45fa32375ec067f58c04038e17fc1c4e5180e9eed9092434d3` | `1.2.0.3@5a1fee71` | `TVP(KIRIKIRI) Z core` | `KAGParserEx.dll`（`a84b79deee820276…`）、`textrender.dll`（`7c12d13d68a3237b21db4af0840cb223ef86a3a64a652b2325e4ea906eab23ee`）、`yuzuex.dll`、`layerExDraw.dll` | B |
| サノバウィッチ（魔女的夜宴） | `SabbatOfTheWitch.exe` 4631256 B | `32f1d186c2f1ddea18c1f6a0c823bc1537fa29004be1f6d63b0c08c86f2a54da` | seed 里登记的是 `SabbatOfTheWitch_crack.exe`（`dce3f850…`，`1.2.0.3@619cbbc5`） | `TVP(KIRIKIRI) Z core` | `KAGParserEx.dll`（同上）、`textrender.dll`（`da1c09f846aa0b2dc2e54bc28d39cc3a21725429416227e33348dcb14fadbfac`）、`msdfrender.dll`、`yuzuex.dll` | B（未实机） |

千恋＊万花 和 サノバウィッチ 的 `KAGParserEx.dll` 是同一个文件，`textrender.dll` 不同：B 路线的 TJS 成员名（`getCharacters`、`nameLayer`、`processName`）在每个 `textrender.dll` 版本上要各看一次，没看过的版本只算静态

LunaHook 这一侧的钩子按特征码找，不钉版本：`EmbedKrkrZ` 找「`mov reg,ecx` + `mov r8,[esi]` + 七个 UTF-8 首字节比较（80 / C2 / E0 / F0 / F8 / FC / FE）」的解码函数，可能命中不止一处（千恋＊万花 命中 `…1FA3` 和 `…2198` 两处，正文在后者）；`EmbedKrkr2` 找 KAG 解析器取行处（`66 8B 06 66 83 F8 3B … 66 83 F8 2A`）；`TextRender` 在 `textrender.dll` 里找 `GetString` 的返回

## 各路线细节

### A：KAG3 `processCh`

- 装载：HookBridge 把 `MeguLitKrkr32.dll` 送进带 `.xp3` 的 32 位游戏；DLL 取 `TVPGetFunctionExporter`，在游戏线程上用 `Scripts.eval` 跑 `script.inc`，每 3 秒刷新一次（新建的消息层补包）
- 包装只落在实例上：`MessageLayer.processCh`、`clear`，窗口的 `showLineBreak` / `showPageBreak` / `showPageBreakAndClear`，行图层（`new Layer`）的 `drawText`。游戏自己的子类方法不动，任何一步出错都退回引擎原函数
- 隐藏开关：HookBridge 置位事件 `Local\MeguLitKrkrHide-<pid>` 且管道连着时 `__megulitKrkrHide()==1`；MeguLit 一走游戏立刻自己画
- 已读颜色：句子的颜色取自行图层 `drawText` 的实参（`paint=f:rrggbbaa…`），淡入中的句子带 `a:1`
- 对话框可见性：每 100 ms 看最近一句所在层及其父层，变化时报 `ToMe_DIALOG engine=krkr visible=0|1`
- KAG3 消息层没有引擎给出的姓名角色。`st.nameLayer` 沿用低于屏高 20% 的条件，读码和绘制共用。链接和选项页先按选项处理。独立名字层默认照常画，不进正文，`draw.roles` 只控制角色上报
  - 单行字幕条等很矮的正文窗（720p 下不到 144 px）仍可能被当成名字层。此时原字可见，正文不会进入阅读层。需要按该窗口的真实用途校准，不能把这一类计为点读通过
  - 名字和正文写在同一消息层时，`draw.hideNames` 无法单独控制行首名字。只有 `ToMe_CHARS` 明确给出整行已隐藏且姓名和正文都与当前句相符，才保留阅读层的补画。正文坐标和注音从拆下姓名后的位置起算，清空或原行恢复显示时撤掉补画。详见[说话人排查表](speaker-routing.md)
  - 名字是图片的游戏没有文字可报
  - 所以 `draw.hideNames` 只由单部游戏的 seed 在实机看过之后打开，不放引擎层
- 用户主动替换且配置打开 `draw.hideNames` 时，名字层的字以不透明度 0 画，在它下面的句子开始时（或两个节拍没有新字时）上报 `role=name hidden=1 color=<chColor>`。名字层清空或不再显示时补一条空的名字快照，层回来时原样再报

### B：KiriKiri Z + TextRender

- 正文不走 `processCh`：`textrender.dll` 原生排版，画进消息层的 `textLayer`
- `TextRender.done` 在类上包一次（所有实例都经过），之后读 `getCharacters`。归属判定：渲染器的 `textLayer` 等于消息层的，或渲染器没有 `textLayer` 成员且 KAG 正往这个消息层写（`kag.current`）
- 后页写、`[trans]` 拷到前页的游戏（死に逝く君、館に芽吹く憎悪）：记录搬到前页的孪生层，隐藏的也是那一层
- 颜色：游戏不改 `chColor`，已读黄 / 未读白直接画进像素，所以从 `textLayer` 的字框里采最常见的不透明像素
- 两条隐藏路并存：`EmbedKrkrZ` 被选为正文流且可写回时，HookBridge 先试「引擎侧不画」（一句被 `hidden=1` 证明就算通过），证明不了就写回空白。写回空白后 `TextRender` 排的是空白，`trDone` 记 `blank`，没有逐字框，阅读层按校准 / 默认位置画

名字牌（2026-12-08 在运行中的 千恋＊万花 里用 TJS 反射看的，只读对象成员）：

- `kag.current` 是 `CustomMessageLayer > MessageLayer > AnimKAGLayer > KAGLayer > Layer`，内部分辨率 1920×1080，消息层在 (0,817)、1920×263
- `nameLayer` 是 `MyCustomNameLayer > CustomNameLayer > NameLayer > RelativeLayer > …`，792×53，没有子图层，`left / top` = (450,13) 是相对 owner 消息层的值，它的父层不是消息层。所以名字牌的屏幕位置 = owner 消息层的位置 + (`left`,`top`)；按父层链累加会算到屏幕顶部
- `textLayer` 同样是 `RelativeLayer`（`CustomMessageTextLayer > MessageTextLayer > RelativeLayer`）；正文的原点用消息层位置 + `marginL / marginT`（468,58），不受影响
- 名字牌自己的成员里有 `currentName`、`nameTextRect`、`getNameTextColor`、`getNameTextOffsetX`、`_drawNameText`、`processName`、`processNameText`、`processNameTextShrink`、`processNameImage`、`redrawName`；消息层上有 `processName`、`names`、`setNameImage`、`nameImageMap`（说明有的名字可以是图片）。这些成员的参数和返回值没有看，实现没有依赖它们，只用了 `processName`（包一层）和 `currentName`（当候选字符串）
- 把 `nameLayer.opacity` 设成 0：画面上只少了名字，窗框、正文、工具栏都在
- 游戏把两个字的名字画成【 将臣 】（两侧各一个空格），三个字以上是【運転手】

`draw.hideNames` 在这条路线上的做法：`processName` 返回的同一次调用里，把名字牌上的像素拷进我们自己的一个不可见图层，再把名字牌清空；停止隐藏时原样拷回。不动名字牌的不透明度、可见性和位置（游戏对它做的淡入、移动照常）。墨迹框和颜色从拷出的像素取样得到；画出来的字符串在几个候选（传进来的名字、`currentName`、加【】、加【 空格 】）里取名字牌字体量出来最接近墨迹宽度的。每个节拍还会粗查一遍前后两页的名字牌，不经 `processName` 画上去的名字也会被取走

### D：没有 KAG 的 KiriKiri 2

见 [notes/ENGINE-ADAPTATION-NOTES-krkr-nodraw.md](notes/ENGINE-ADAPTATION-NOTES-krkr-nodraw.md)。画字对象在 Borland 寄存器调用里（`eax / edx / ecx` = this / x / y），文本在栈上；线程拆分值是 y，一页正文是一组线程

## 配置键和控制文件

| 键（`core/profiles/defaults.cjs`） | 默认 | 作用 | 控制文件 `%TEMP%\MeguLit\draw\<pid>.txt` |
|---|---|---|---|
| `draw.roles` | false | 名字 / 选项 / 按钮按角色上报，游戏照画，阅读层只在旁边补注音和译文 | `#cfg roles=1` |
| `draw.hideNames` | false | 名字随正文隐藏，上报 `role=name hidden=1`，阅读层在原位置画可点读的名字；同时关掉阅读层自己的说话人名牌。A 路线：名字层的字以不透明度 0 画；B 路线：名字的像素从名字牌上取走、停止隐藏时放回。两条都只有回放，没有实机 | `#hidename` |
| `draw.embed` / `draw.embedTranslation` | 停用（2026-12-10） | 游戏不画 MeguLit 的字；控制文件一律 `embed=0`，`script.inc` 的补画分支收不到开关 | `#cfg embed=0 zh=1` |
| `page.reportClear` | false | 被清掉的句子补一条空记录 | `#clearline` |
| `choice.pageFrames` | [] | 这些框图上的字是选项页，不隐藏 | `#choiceframe <正则>` |
| `hide.engineTrial.*` | null | HookBridge 的引擎侧隐藏试验（版本层） | 不走控制文件 |

`#cfg` 行的字段严格校验（多一个不认识的字段整份作废）；`#` 开头的指令行不认识就跳过，所以新开关都加成 `#` 行，旧 DLL 读到新控制文件也不会关掉别的功能

`ToMe_CHARS` 里 UI 项的 `hidden=1`（本文新增的约定）：引擎层已经把这一项自己的字拿掉了，内核把它交给阅读层时带 `originalHidden`，阅读层在原位置画可点读的副本，颜色用记录里的 `color`。`hidden=0` 的 UI 项照旧只补注音和译文

## 实机记录

| 日期 | 作品 / 版本 | 构建 | 看到什么 | 结论 |
|---|---|---|---|---|
| 2026-12-08 | 千恋＊万花（千恋万花）Steam 版，`SenrenBanka.exe` `fd37d708…`，日文，新游戏 CHAPTER 1-1 | main `1a7070b2f`（1.4.37 外壳） | 正文：游戏画面里对话框是空的，阅读层在原位置画日文 + 注音 + 译文；名字牌【将臣】【運転手】是游戏自己画的；打开回想：游戏的回想正文是空白（剧本串被写回成空白），名字是原文，阅读层把回想重排的几句拼成一行画在对话框位置 | 正文过；名字牌、回想界面不过 |
| 2026-12-08 | 千恋＊万花（千恋万花）同上 | #2030 的分支 + 调试版 `MeguLitKrkr32.dll` | TJS 反射拿到名字牌的类链、尺寸、相对定位（见「B」一节）；`nameLayer.opacity = 0` 时画面只少名字。这一轮三次启动里两次桥没挂好：一次启动接口超时返回 `GAME_WINDOW_NOT_READY`、阅读层没激活，再调一次启动接口后恢复；一次第一只桥报「LunaHook 加载失败」，之后每只新桥都报 `All pipe instances are busy`（疑似旧桥进程没退干净，原因未查） | 只拿到结构，隐藏后的效果没来得及看 |
| 2026-12-08 | 千恋＊万花（千恋万花）同上 | #2055 + #2088 + #2035 合成构建（`draw.hideNames`、`draw.backlogSignal` 在测试副本的 seed 里打开） | 名字句：游戏画面里名字牌和对话框都空，【 将臣 】【運転手】由阅读层画在原位（`hidden=1 color=eedefe box=472,837,…`）；旁白句：名字撤掉；关隐藏：游戏自己画回名字和正文（`hidden=0`）；游戏内整牌取样 1.26 ms / 次、每节拍粗查 0.03 ms；打开回想：`ToMe_ENGINE_LOG` 开 / 关都到了，但阅读层仍在回想页上画了一句旧台词（回想解码的一批被内核按「快进合并、只留最后一句」读成新句） | 名字牌过；回想不过（内核问题，另修） |

这一局里正文走的是写回（`guarded replace EmbedKrkrZ`），`krkr trwhy blank` 逐句增长：`TextRender` 排的是空白，所以没有逐字框。打开回想时被选中的流一次送来 647 个字（最近几句重新解码），`TextRender.done` 记 `layer`（没有可见的消息层）

## KAG3 一级证据（ファタモルガーナの館）

按 [engine-draw-matrix.md](engine-draw-matrix.md) 的一级要求（静态区分正文 / 名字 / 选项或样本签名唯一命中，回放全绿，全部 JS 通过 `node --check`，新钩子默认不挂）在 2026-12-08 核了一遍。只有静态和回放，实机在排队

- 样本：`fata_jp.exe` `17b5941a…bde42`（`TVP(KIRIKIRI) 2 core`，`2.31.2013.411@516666b8`），`data_jp.xp3` 的 `system/MessageLayer.tjs`、`MainWindow.tjs`、`HistoryLayer.tjs`
- `script.inc` 包的成员在这份 `MessageLayer.tjs` 里都有：`function processCh`、`lineLayer`（`new global.KAGLayer(window, this)`：是 `Layer` 不是 `MessageLayer`，符合「只包行图层」的条件）、`lineLayerPos / lineLayerOriginY / lineLayerBase`、`fontSize`、`marginR`、`vertical`、`inLink`、`frameGraphic`、`clear`、`chColor`、`edge* / shadow*`、`currentRuby`、`keyLink / numLinks`；`MainWindow.tjs` 里有 `showLineBreak`、`showPageBreak`、`showPageBreakAndClear`、`scWidth / scHeight`
- 角色的静态依据：选项页是宏 `[choice]` 把 `message0` 换成框图「選択肢」（`scenario/macro.ks`：`[position layer="message0" frame="選択肢" …]`），对应 seed 的 `choice.pageFrames: ["^選択肢$"]`；`[link]` 文字由 `inLink>=0` 认；这部作品没有名字牌（`message1` 只在 `others/*.ks` 里当 800×600 的整屏层用）
- 回想：`HistoryLayer.tjs` 自己 `drawText`，不经过消息层，游戏照画原文（缺口）
- 回放：KAG3 / ファタ 相关 26 个测试文件 190 项全过；`MEGULIT_GAMES=fata-morgana` 的 `games-regression.test.cjs` 里 `game fata-morgana` 通过（这一项在 CI 上有偶发失败的历史，#1934 处理过，这次本机跑了一遍没有复现，没有继续查）
- `node --check`：受版本控制的 2659 个 JS / CJS / MJS（不含 `preserved/`）全部通过
- 默认不挂：`draw.roles`、`draw.hideNames` 没有任何 seed 打开（`draw.embed` 已停用），`engine-draw-opt-in.test.cjs` 通过

## 真引擎自检（不开游戏）

`validation/krkr-real-tjs.test.cjs`（可选：环境变量 `MEGULIT_KRKRZ` 指向官方 KiriKiri Z 发行包里的 `tvpwin32.exe`，没设就跳过）把 `script.inc` 原样交给真 TJS2 引擎，在用真实图层搭的替身 KAG 上跑名字相关的路径。引擎不开窗口、不加载任何游戏，跑完自己退出

为什么要有：其他 KiriKiri 测试都是把 TJS 改写成 JavaScript 跑在 JavaScript 替身上，看不到 TJS 语法错误，也看不到引擎自己的 `Layer` 实际怎么做。2026-12-08 第一次跑就抓到一处：`Layer.getMainPixel` 返回的像素**不带 alpha**（用 `0xff112233` 填过的像素读回来是 `0x112233`），alpha 在 `getMaskPixel` 里。按最高字节判断有没有墨迹的写法在真引擎上永远找不到名字，替身却把它建模成了带 alpha（已改）。`trSample` 里同样的 alpha 判断也因此从不命中，它一直是靠后面的「最亮像素」兜底取到颜色的（日志里 `opaque=0/6 lit=136`），这次没有动它

2026-12-08 在官方 1.4.0r2（`Kirikiri Z core 1.4.0.8`，TJS2 2.4.28）上的结果：

- 整份脚本解析、安装通过（KAG3 替身 `ok layers=2`）
- A 路线：开 `#hidename` 且要求隐藏时，名字层和正文的行图层上一个像素都没有；名字记录 `hidden=1`、带颜色和逐字框；清空时发空快照；不要求隐藏时引擎照画、记录 `hidden=0`
- B 路线（名字牌是父层为底层、位置相对 owner 的独立图层）：`processName` 返回时名字牌上没有墨迹；记录给出墨迹框、颜色和画出来的字符串（【 将臣 】、【ムラサメ】）；停止隐藏后像素逐个相同地放回
- 耗时（这台机器）：取一次名字（取样 + 拷贝 + 清空 + 上报）约 0.75 ms；每个节拍的粗查约 0.01–0.06 ms

这是引擎本体加替身对象，不是游戏：游戏自己的 `MessageLayer` / `NameLayer` 做了什么（淡入、没有说话人时怎么清名字牌）仍然只有实机能看

## 缺口

- B 路线名字牌：实现只有回放。实机要看四件事：有名字的句子名字是不是由阅读层画在原位置、没有说话人的句子名字是不是消失（游戏是 `processName('')`、隐藏图层，还是只清像素，没有看到）、名字有淡入时有没有闪、取像素在游戏里的耗时（官方引擎上约 0.75 ms 一次）。サノバウィッチ 的 `textrender.dll` 是另一个版本，没有实机
- 回想界面（A、B）可用 `draw.backlogSignal` 跟踪开关，收起当前句。设置页把已开启的旧开关显示为开，读取时保留原行为。关闭时同时撤销旧开关和 `draw.krkrBacklog`，重新打开后使用 `draw.krkrBacklog`。新开关默认关闭，开启后同时跟踪开关。仅当横排 ExtendedHistoryLayer 使用独立且不接收点击的 messageLayer 时，按可见行号、行首缩进和该层字体宽度定位回想行。全部有效才隐藏文字子层，保留父层和按钮。滚动到无法完整定位的页、关闭或撤销时恢复透明度并清除旧行。普通 HistoryLayer 仍由游戏画。仅在 KiriKiri Z 测试图层验证，商业游戏未验证
- 选项：A 路线 `[link]` 文字和选项页永不隐藏（阅读层在旁边补注音和译文）；B 路线的 `draw.krkrLinkHide` 默认关闭。开启后要求每个字只落入一个链接热区、每个链接都有可定位的字。只暂时隐藏独立文字层，保留点击区，撤销时恢复原透明度。混排、重叠和缺字时由游戏照画
- A 路线的名字层隐藏（`draw.hideNames`）只有回放，没有实机；ファタモルガーナの館 的剧本里 `message1` 是 800×600 的整屏层，不是名字牌（只看了脚本），要另找一部带名字层的 KAG3 作品
- C、E 路线没有本机样本
