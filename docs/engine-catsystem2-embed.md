# CatSystem2 内嵌读码表

目标（店主 2026-12-08）：隐藏原文时，对话框里的正文、名字、选项只出现 MeguLit 的文字。这份表按 `cs2.exe` 的版本记录每一类文字在哪里读、在哪里写回、怎么隐藏、什么时候清，以及在哪部游戏上验证过。没有实机验证的格子写「未实机」，不写推测的结论。

改 CatSystem2 的钩子、给一部 CatSystem2 游戏加差分之前读这一篇。画字协议见 [engine-draw-protocol.md](engine-draw-protocol.md)，逐字合成钩子的细节见 [engine-draw-native.md](engine-draw-native.md) 的 CatSystem2 一节。

## 引擎怎么画字

CatSystem2 有两个能读到文字的地方：

| 位置 | 是什么 | 读到什么 | 能不能写 |
|---|---|---|---|
| 剧本文字拷贝点（`call <取串>; mov esi,<缓冲>; mov ecx,eax; sub esi,eax` 之后，LunaHook `EmbedCS2`） | 剧本指令把一段字符串拷进引擎缓冲的地方，正文、名字、选项记录都经过它 | 整段字符串；角色按内容猜：最小的 groupId 是剧本线程，其中数字开头的是选项记录（`<序号> <标签> <文字>`），不带标点且不到 16 字节的是名字，其余是正文 | 能，原地覆盖引擎缓冲 |
| 逐字合成点（`mov eax,[rec+X]; add eax,[esp+bx]; (add eax,[esp+ox])`，`CS2Draw.h`） | 每个文字对象把一个字形记录合成到自己字串表面的地方 | 每个字的字码、字号、颜色、字串表面坐标；从栈上找到这段字的主人对象，按 MSVC RTTI 类名分角色：`kcTaskStringPlane*` 正文或名字，`kcFEScriptObjButton` / `kcTaskButton` 选项或按钮，`kcFEScriptObj*String` / `kcTaskMesList` 系统文字和回想 | 只读 |

## 逐版本读码表

| `cs2.exe` 版本（链接日期 / 特征） | 剧本文字拷贝点 | 逐字合成点 | 正文 | 名字 | 选项 | 回想 | 清页 / 窗口消失 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 2015-04，只有 Shift-JIS 文字类 | `0x503aeb`（钩在 +5） | origin `0x545aa2`（记录在 `edi`）、direct `0x543d06`（记录在 `esi`） | ISLAND 精确适配器（`ToMeIslandDraw.h`，按 exe 哈希）在字形绘制处不画，带注音和换页；其他同版本游戏走 `EmbedCS2` 写回空白 | 未做：游戏自己画 | 未做：游戏自己画；选项记录进选项识别（`choice.selectRecords`） | 未做 | ISLAND 适配器上报 `ToMe_PAGE` / `ToMe_DIALOG engine=cs2`；`CS2Draw` 的 `page` 是启发式 | ISLAND，exe SHA-256 `474cc11d…05f1`（汉化补丁 exe 是同一份代码） | 正文已实机；名字、选项、回想未做 |
| 2023-03，带 `*UTF8` 文字类（`kcTaskStringPlaneUTF8` 等） | `0x588c4b`（钩在 +5） | direct `0x5d8d05`（记录在 `edi`），origin 两处：`0x5e0c37`、`0x5e2717`（记录都在 `ebp`，主人对象的字段偏移不同：一处是 Shift-JIS 类，一处是 `*UTF8` 类，哪处是哪类从文件看不出来） | `EmbedCS2` 写回空白（引擎通用） | 未做 | 未做 | 未做 | 无 | アマカノ2+，exe SHA-256 `69a06b96…e1f1` | 逐字合成点静态认出，未实机 |
| 2014-11，加壳 | 静态看不到 | 静态看不到 | `EmbedCS2` 写回空白（运行时在解开后的代码上找特征码） | 未做 | 未做 | 未做 | 无 | アマカノ，exe SHA-256 `308bfe2d…`（文件是壳：入口在最后一节，节名随机，代码节熵 7.99；另有 `.detour` 节） | 要运行中的内存镜像才能核对两个点，未做 |

三个版本的字形记录布局相同：字码 `+4`、填充色 `+8`、x `+0x10`、y `+0x14`、字号 `+0x1c`。

### 2023 版和旧版的差别（`CS2Draw` 这次为它改了什么）

- **两个 origin 合成点**。带 `*UTF8` 类的版本，每一族文字类有自己的消息窗口合成函数，代码形状相同。以前要求「origin 正好一处」，这一版整个不挂。现在 1 到 4 处 origin、至多 1 处 direct、记录布局一致就挂，每处一个钩子。
- **落点检查按指令边界**。钩子替换 7 个字节，是两条完整指令（`mov eax,[rec+X]` 3 字节、`add eax,[esp+bx]` 4 字节），真正的跳转只可能落在两条指令之间（+3）。以前只要有任何「看起来像跳转」的字节对指向这 7 个字节里就拒绝。アマカノ2+ 两处 origin 合成点后面 0x79 字节各有一条 `mov [esp+0x70],eax`，它的位移字节 `0x70` 连同下一个字节被读成 `jo`，指向 +6，两处因此都被拒绝。
- **字码可能是 UTF-16**。`*UTF8` 类的记录里字码推测是 UTF-16 码元（LunaHook 的 `catsystem` 钩子在光栅化函数上按一个标志区分 Shift-JIS 和 UTF-16）。一段字上报时再判断：有一个码元不可能是 Shift-JIS 字符（假名、全角标点的 UTF-16 码都不是），整段按 UTF-16；全部两种都说得通时看主人是不是 `*UTF8` 类。**未实机**：记录里到底是不是 UTF-16 要跑一次才知道。

## 名字、选项、回想还差什么

逐字合成点已经知道每段字的主人和角色，下一步是在这里对名字和选项不画、并把位置交给阅读层（共用通道见 `core/overlay-placement.cjs` 的 `extras`，带画布坐标的入口）。还缺：

1. 字串表面坐标到游戏画布的偏移。合成点给的是字串表面的像素，不是屏幕位置；ISLAND 适配器是按版本量出来的。
2. 2023 版的实机一次：确认两处 origin 合成点各对应哪族类、字码编码、角色分得对不对。
3. 2014 加壳版的内存镜像。
4. 回想：等回想的共用叠层通道。

## 样本怎么核对

`node tools/engine-sigs/cs2-draw.cjs <cs2.exe>` 打印合成点、两个锚点和文字类。静态测试 `validation/engine-draw-sig-cs2.test.cjs` 在夹具字节上跑同一个匹配器；本机有样本时用环境变量指给它：`MEGULIT_CS2_AMAKANO2PLUS=<アマカノ2+ 的 cs2.exe>`，其他版本用 `MEGULIT_CS2_EXES=<exe>;<exe>`。原生匹配器 `native/megulithook/CS2DrawSig.h` 由 `native/megulithook/selftest/cs2draw.cpp` 在同一批字节上核对。

## 默认消息窗口（2026-12-12）

仅在玩家按游戏开启 `placement.messageWindow` 时，读取 startup.xml 的画布、config.int 中 meswnd.xml 的默认窗口和 fes.int 的布局。MES_SHIFT 的普通分支决定平面位置。正文和名字的 POS2、SIZE2 引用同一 HG-3 帧时，用 stdinfo 裁切范围加上平面位置。VRAM 槽号不参与定位

アマカノ2＋（甜蜜女友2＋）2023 样本静态读到 1600×900、正文 (365,745) 940×150、名字 (425,691) 452×46。两框有效且没有现有定位时，阅读层使用正文框，译文布局避开名字框，沿用已有可写正文流并跳过首句字形试探。没有新增名字或选项隐藏。特殊样式、移窗和实际写回均未实机验证，未开 Seed
