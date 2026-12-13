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
| 画面宽（高在其后 4 字节）/ 字高 / 竖排开关 | 0x6a348 / 0x167e58 / 0x3a99fc | 0x70560 / 0x13e2a0 / 0x363870 |
| 格子画字 cell | 0x22610 | 0x25af0 |
| 选项界面 select | 0x28740–0x29295 | 0x2be10–0x2c965 |
| 回想界面 | 0x1f9f0 | 0x22e40 |
| 系统调用（右键菜单、存读档、回想入口） | 0x2a410 | 0x2def0 |
| 点击等待 | 0x15c30 | 0x19780 |
| 文字精灵（`lsp ":s/…"`，csel 的选项） | 0xf540 | 0xf150 |
| 格子换算的全局量：横距 / 横原点 / 纵距 / 纵原点 / 画面高（宽在它前 4 字节） | 0xadde8 / 0xed5bc / 0x16838c / 0xf2a44 / 0x6a34c | 0x88228 / 0xc79fc / 0x13e7d4 / 0xc8e88 / 0x70564 |
| 文本行指令集 | `@ \ ! # & ( ) / < > _ {` 和空白 | 同左 |

两个构建的地址、寄存器、分类表的类号都不同，结构一样。月姬 v1.4 / v1.6（Tsukihime.exe，2000 年的构建）本轮没有重新读，现有的只有 `DrawSites` 的 mode 1 字形点（[engine-draw-native.md](engine-draw-native.md)），正文显示例程是不是同一结构**未验证**

## MeguLit 在哪里读、怎么隐藏

| 项 | 读取点 | 隐藏 / 写回 | 清页 | 状态 |
|---|---|---|---|---|
| 正文 | show 入口，`[esp+4]` 是这一段。流名 `NScripter`，角色 = 正文，文本 = 去掉文本行指令和注音读音后的字。位置：同一入口按引擎自己的算法读笔位（`列 × 横距 + 横原点`，`行 × 纵距 + 纵原点`，游戏画布像素）、画面宽高和字高，文字发出去之前先报 `ToMe_NSCRIPTER_POS`，内核转成 `nscripter_adv_v1` 画布位置，阅读层不用校准就把这一句放在游戏原本要画的地方。竖排（开关不为 0）不报 | 阅读层在隐藏时（内核在控制文件第一行写 `nscripterHide=1`，跟着用户的隐藏开关走，0.25 秒内生效），从第一段起每一段都不画，不等桥选流、也不等桥的答复：这一段原样交给引擎，只把 show 里装着 TextOutA 的寄存器换成一个什么都不画的函数，注音例程从 show 进来时把它那次 TextOutA 的长度改成 0。等待、换页、文字速度、回想日志都照引擎自己的走。桥回空白时再核对一次隐藏开关，切回原文或校准后到达的空白答复不能再次隐藏。桥回别的（原样放行：快进、标签、用户要看原文；或译文）都交给游戏照原样画：这一段从不改写，所以任何代码页、任何长度都不会弄坏它的等待和换页。嵌入译文不由这里写 | 引擎自己清页；每一段进 show 时先恢复成「画」，再按隐藏开关和答复决定 | 见下节 |
| 名字 | 引擎没有名字框，名字写在正文里（如「【戦人】」或对话的引号前） | 随正文 | — | 不单独处理 |
| 选项（select / selgosub / selnum） | select 入口：`[esp+4]` 项数、`[esp+16]` 各项字符串的指针数组；它每画一项调一次 cell（`[esp+4]` 字串、`[esp+8]` / `[esp+12]` 指向格子坐标，负数是像素） | 获得选项权限且阅读层在隐藏时（`nscripterHide=1`）：cell 收到的字串换成等长全角空白（select 的命中区按字数算，不变），每一项按格子换算出画布位置后报一行不分引擎的 `ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s<菜单>.<序号> x= y= size= canvas=WxH hidden=1 text=`（#2072，`core/engine-text-rows.cjs`），阅读层经 `hookGlyphExtra placed`（#2065）在原位画。没在隐藏时照报 `hidden=0`，阅读层不画第二遍。菜单含单字节或损坏的标签、超过 16 项或每项 120 字节时不动。单项越出画布时该项交回游戏，高亮重画时复核权限和位置 | select 返回时每一项报 `ev=gone`（入口处把返回地址换成一小段转发） | 见下节 |
| 选项（csel） | 剧本用文字精灵自己画，每部作品不同 | 未做 | — | 未做 |
| 脚本回想 | 2009-05 构建的样本用 `getlog` 取记录、`logsp` 画到精灵。版本表指定 `logSprite` | 只对能完整定位的整页向绘制例程传等格空白副本，原记录不改。阅读层按 `role=log` 逐行画 | 同一精灵重画时先撤销旧行。`vsp` 负责显隐，`csp` 删除单个或全部时撤销 | 见下节 |
| 内置回想 | `systemcall lookback` 的模态循环 | 保留原字 | — | **未做** |

第一轮实机（12-08）看到海猫的第一段原文漏出：这一段建出了桥里的 `NScripter` 流，桥只等已选中的流，所以没人答它，照常画了。现在由 `nscripterHide` 决定，不再依赖选流（`validation/engine-draw-nscripter-text.test.cjs`「第一段也不画」）。

打开正文后，桥忽略窗口菜单和转码产生的副本，保持 `NScripter` 正文流，并用 `skipHidden` 在快进时继续隐藏。只开标准选项时仅排除转码流，防止多条标签连成一句正文。两项都关时沿用原来的选流规则。

2009-05 构建在带系统菜单的 640×461 客户区内画 640×480 的画布，下侧裁去菜单高度，文字坐标不缩放。仅当当前窗口有菜单、客户区等宽且高度差符合系统菜单高度（含共享边框）时，上报可见高度，避免阅读层二次缩放。保留其他分辨率和全屏的原始画布。

控制文件（`%TEMP%\MeguLit\draw\<pid>.txt`）第一行的 `nscripterRoles` 按位组合正文 `1`、标准选项 `2`、脚本回想 `4`。旧的 `nscripterText=1` 只相当于正文和标准选项，设置中第一次单独切换时拆分。两个标记混用、重复或非法值都不开。新配置不向旧 DLL 发送总开关，避免只开一项却把两项都留白；可选的 `#table nscripter show=<hex> glyph= ruby= rubyGlyph=`（版本层 `draw.engineTable`）把构建钉死，和签名找到的不一致就不装。日志（hook-diagnostics.log）：

```
ToMe_NSCRIPTER found: show=26340 glyph=26ab5 reg=7 ruby=1db00 rubyGlyph=1defe     找到例程（每个 NScripter 游戏一行）
ToMe_NSCRIPTER on: …                                                             钩子装上了
ToMe_NSCRIPTER off: <原因>                                                        这个构建不认 / 版本表不一致 / 钩子没装上
ToMe_NSCRIPTER pen: col=1c34b8 row=1dbc80 …                                      笔位全局量也找到了（否则 pen: not found，只读和隐藏、没有位置）
ToMe_NSCRIPTER_POS line=3 x0=26 y0=50 x1=390 y1=76 size=24 n=14 canvas=640x480  下一段从哪里开始画
ToMe_NSCRIPTER hidden pieces: about N characters not drawn                       隐藏在生效
ToMe_NSCRIPTER choices found: cell=22610 select=28740-29295                      选项例程也找到了（否则 choices off: <原因>，只做正文）
ToMe_ENGINE_TEXT engine=nscripter ev=text role=choice id=s1.0 x=60 y=220 size=26 canvas=640x480 hidden=1 text=…   一项选项和它在画布上的位置
ToMe_ENGINE_TEXT engine=nscripter ev=gone id=s1.0                                 选项界面返回（每一项一行）
```

选项例程的找法：cell 里「格子 → 像素」那段换算（先 x 后 y，除了五个全局量的地址，两个构建字节相同）定位 cell 和窗口格子的全局量；select 是调用 cell 至少三次、自己以 `ret 10h` 返回的那一个（它没有异常帧，起点取 16 字节对齐的 `sub esp,imm32`）。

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
| 月姬 v1.4 / v1.6 | 未读 | 无 | 无 |

笔位的找法：show 里横排分支的 `mov eax,[横距]; imul eax,[列]; mov edi,[横原点]; … mov eax,[纵距]; mov ebx,eax; imul ebx,[行]; add ebx,esi` 一段（两个构建除地址外字节相同），它前面那条 `cmp [竖排开关],ebp; je` 必须正好跳到这里；`esi` 是前面 `mov ecx,[画面宽]; … mov esi,[纵原点]; lea eax,[ecx+ecx*2]` 装的；字高取 CreateFontA 之前 `mov esi,[字宽]; mov ecx,[字高]; mov eax,[竖排开关]; test; jne` 里的那个，开关地址要和前面一致。

新构建怎么加：`node tools/engine-sigs/nscripter-text.cjs <exe>` 看认不认；认就 `node tools/engine-sigs/nscripter-text-fixture.cjs <名字>=<exe>` 把它加进夹具，再在上表补一列。不认时它会说差在哪（指令集不同、找不到序言、字形调用不是经寄存器……），那是新的一种构建，要重新读

## ONScripter 系

ONScripter、ONScripter-EN、ONScripter-jh、PONScripter、ONScripter-RU 是用 SDL 重写的开源解释器，二进制和上面完全不同：字形走 SDL_ttf，不经 GDI。仓库里只有 LunaHook 自带的只读钩子（`engine32/Onscripter.cpp`、`PONScripter.cpp`、`ONScripterru.cpp`），没有隐藏。本机没有 ONScripter 打包的日文作品，**未做**；要做时对照它们的源码（GPL）里 `ONScripter::processText` 和 `drawChar`，语法与上面的分类表基本相同
