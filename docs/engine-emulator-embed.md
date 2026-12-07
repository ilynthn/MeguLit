# 模拟器上的游戏：读码表与隐藏原文

主机游戏（Switch、PSP、PS Vita、PS2）跑在模拟器里时，文字是游戏自己在模拟出来的机器里画的。模拟器进程上的 GDI、字形、GPU 隐藏层（[hide-layers.md](hide-layers.md)）都看不到这些字，所以隐藏原文只能在一个地方做：钩子读到的那段客户机字符串本身。

这一页说明这套「客户机字符串写回」怎么工作、每种模拟器做到哪一步；逐作品的读码表（标题 ID、钩子地址、编码、参数、能否写回）在 [engine-emulator-readcodes.md](engine-emulator-readcodes.md)，由工具生成。

## 各模拟器现状

| 模拟器 | 进程名 | 钩子挂在哪 | 作品怎么认 | 写回 | 状态 |
|---|---|---|---|---|---|
| yuzu 系（Switch）：yuzu、suyu、sudachi、sumi、citron、Eden | `yuzu.exe` `suyu.exe` `sudachi.exe` `sumi.exe` `citron.exe` `eden.exe` | Dynarmic 注册 JIT 块时拿到客户机函数入口，在入口下断点 | 「Booting game」日志里的标题 ID 和版本号 | 直读整串的钩子、读 `System.String` 对象的钩子 | 未实机 |
| Ryujinx（Switch） | `Ryujinx.exe` | 无 | 无 | 无 | 不支持：固定版本的 LunaHook 对 Ryujinx 只提示「不支持」，它的 ARM 翻译器是 .NET 代码，没有可挂的 JIT 块注册点 |
| PPSSPP（PSP） | `PPSSPPWindows64.exe` `PPSSPPWindows.exe` 等 | JIT 块入口（32 位和 64 位都有） | 光盘号（窗口标题或启动日志） | 直读整串的钩子 | 未实机 |
| Vita3K（PS Vita） | `Vita3K.exe` | JIT 块入口 | 标题 ID（窗口标题） | 直读整串的钩子 | 未实机 |
| PCSX2（PS2） | `pcsx2-qt.exe` 等 | 重编译块入口；部分作品是轮询固定地址 | 光盘号 | 重编译块入口上直读整串的钩子；轮询固定地址的作品（表里 185 行）只读 | 未实机 |

PPSSPP、Vita3K、PCSX2 的钩子文件是 `native/megulithook/PpssppEngine.cpp`、`Vita3kEngine.cpp`、`Pcsx2Engine.cpp`。yuzu 系各分支共用同一份钩子文件（`native/megulithook/YuzuEngine.cpp`）：分支之间只有「JIT 块注册函数怎么找」和客户机地址偏移不同（citron 的地址平移、Eden 0.0.4-rc2 之后的随机基址），写回发生在这之后，对所有分支一样。

## 按客户机引擎

LunaHook 的表是按作品写死地址的，表里没有的作品就没有钩子。要做到「模拟器上任意游戏」，得按游戏在主机上用的引擎来找文本入口，不靠逐作品的地址。目前的进度：

| 客户机引擎 | 怎么认 | 文本入口 | 写回方式 | 已验证 | 状态 |
|---|---|---|---|---|---|
| Unity（IL2CPP） | 客户机内存里有 `global-metadata.dat` 这个名字（IL2CPP 运行时加载元数据用的文件名） | `TMPro.TMP_Text.set_text` / `SetText`、`UnityEngine.UI.Text.set_text`、`UnityEngine.TextMesh.set_text`。地址从 IL2CPP 运行时自己的 `MethodInfo` 记录里读出来（方法名在元数据字符串表里只有一份，找指向它的指针，再看所属的类），每部作品、每个版本都不用单独写。每个文本组件（`this`）是一条独立的流 | 参数里的 `System.String` 原地换等长空白 | 无 | 实验：默认关，模拟器进程带环境变量 `MEGULIT_GUEST_ENGINE=1` 启动才扫描。只在自造的内存映像上回放过（`selftest/guestil2cpp.cpp`），未实机。静态：ときめきメモリアル Girl's Side 4th Heart 的主程序是 Unity 2020.1.10f1，对应 IL2CPP 元数据 v27，`MethodInfo` 的方法名在 +0x10，是扫描认的两种布局之一；主程序里的 `set_text` 字样都是引擎内部调用名（如 `UnityEngine.TextMesh::set_text`），不是单独的方法名，不会被误认 |
| Unity（表里有的作品） | 标题 ID | LunaHook 表里的 `ReadUnityString` 行和 UTF-16 直读行 | 同上 | 无 | 未实机 |
| MAGES | 标题 ID（LunaHook 表里 `mages_readstring` 的 36 行） | 脚本文本读取函数，字符是 MAGES 字库索引 | 未做：空白要写成字库里的空白索引，得按字库表做 | 无 | 只读 |
| オトメイト（アイディアファクトリー）的 ADV 引擎 | 主程序字符串：`advTalkMsg`、`adv_disp_text`、`AdvLogTextMsg`、`MgsExec2D`、`#Color[%d]`、`Ruby[`，贴图是 `.tid`、模型是 `ism2`；脚本文本里带 `#Ruby[正文,读音]`、`#Color[n]`、`#n`（换行）标记。LunaHook 表里 15 部作品共用同一个去标记的过滤函数（`F0100BDD01AAE4000`） | 每部作品三类函数：台词（LunaHook 注作 handlerMsg）、名字（handlerName）、选项（handlerPrompt），整串（表里这 15 部作品的 45 行：40 行 UTF-8、5 行 Shift-JIS，都没有自带读法）。ピオフィオーレの晩鐘 -Ricordo- 1.0.0 上这三个地址都落在函数入口，开头 12 到 16 条指令在整个主程序里各只出现一次，可以作为按指令找入口的候选签名 | 整串直读，原地换等长空白（表里这 15 部作品的行已经可写回） | 无 | 表里的作品未实机。表里没有的オトメイト作品：候选签名只在一部样本上核对过，没有第二部样本证明它跨作品成立，所以没有写进钩子；另外按反汇编推测台词函数里被当成字符串用的是 x0，表里写的是 x2（x2 在函数里只当 32 位整数用），实机时要核对 |
| OZMAFIA!! -vivace- 的自研引擎 | 主程序里没有上面任何一种引擎的字样；脚本解释器按 3 个字符的指令码分派（`0x80059DF0` 起的大 switch） | LunaHook 表里的 `80058544` 在画字调用前：x1 是 Shift-JIS 字符串，后面跟画面坐标和缩放 | 整串直读，Shift-JIS 原地换等长空白 | 无 | 未实机，只此一部 |
| 其他引擎（KiriKiri Z 移植、Siglus 移植、PROTOTYPE / ENTERGRAM 等移植框架、MAGES 的 Switch 移植） | 还认不出：没有样本 | 只有 LunaHook 表里按作品写的地址 | 表里是直读整串的行可写回 | 无 | 表里有的作品未实机，表里没有的作品没有钩子 |

样本情况（2026-12-08）：下载工在允许的来源名单里查过，MAGES.（CHAOS;CHILD、この世の果てで恋を唄う少女YU-NO）、PROTOTYPE（CLANNAD、Summer Pockets）、ENTERGRAM（千恋＊万花、9-nine-）、KiriKiri Z 移植（ATRI -My Dear Moments-、9-nine-）、Siglus 移植（Summer Pockets REFLECTION BLUE、クドわふたー Converted Edition）这几类的 Switch 版都只有 eShop 的购买版，名单上的站点没有可下的 XCI / NSP；名单里只有乙女向的站点收了 Switch 游戏。所以这几行只能等有样本再做。本机现有的 Switch 样本：ときめきメモリアル Girl's Side 4th Heart（Unity）、OZMAFIA!! -vivace-（自研引擎）、ピオフィオーレの晩鐘 -Ricordo-（オトメイト引擎）、Blackish House sideA→ -Retour-（Unity，LunaHook 表里是直读 `System.String` 字符区 x0+0x14 的 UTF-16 行，可写回；它要 `master_key_13`，本机模拟器的密钥只到 `master_key_12`，解不开主程序，也还跑不起来）。

## 读法分类

读码表里每条钩子按 LunaHook 表里的读法分成下面几类。只有前两类写回。

| 读法 | 钩子拿到什么 | 写回点 | 说明 |
|---|---|---|---|
| 直读整串 | 参数寄存器（加偏移）指向一段以 0 结尾的字符串，UTF-16 / UTF-8 / Shift-JIS / UTF-32 | 这段字符串本身 | LunaHook 表里没有读取函数、标志只有编码和 `FULL_STRING` 的行 |
| IL2CPP 字符串对象 | 参数寄存器指向 `System.String`：长度在 +0x10，UTF-16 在 +0x14 | 对象里的字符 | LunaHook 的两种读法：`ReadUnityString`（大多数 Unity 作品的行），和 `YuzuGuestText.h` 表里那两个 setter 所用的读法（标题 0100B0100E26C000，#1988；同一读法的选项、帮助文本钩子一并可写回）。两种读法都先在一段自造的字符串上验证过行为再用 |
| 自带读法 | 表里那一行自己的读取函数（MAGES 字库编码、带控制码的脚本缓冲区等） | 无 | 只读。要写回得先认清那种读法的字符串结构，按作品单独做 |
| 逐字 | 一次一个字符 | 无 | 只读 |
| 轮询固定地址 | 定时读一个固定的客户机地址（PCSX2 的 `DIRECT_READ`） | 无 | 只读 |

## 写回怎么做

代码：`native/megulithook/GuestText.h`（纯逻辑，自测直接跑它）、`GuestTextHook.h`（接到 LunaHook 钩子上）、`YuzuGuestText.h`（把答复对回客户机原串的配对算法，#1988）。

1. **读**：钩子的读取函数把客户机字符串的字节交给 LunaHook。如果这个地址上是之前写过的空白，先把原文放回去再读。这样游戏重画同一句、读档回到看过的句子时，阅读层照样拿得到这一句；隐藏关掉之后，再次经过钩子的句子就是游戏写的原样。
2. **发出**：表里那一行原来的过滤函数照常运行一次（很多过滤函数靠「和上一句相同就丢掉」去重，不能跑第二遍）。发出去的那一行记下来等答复。过滤函数把这一行丢掉时没有答复，刚放回去的原文立刻再换成空白。
3. **答复**：桥回的是这一行的空白版（`EmbedTextPolicy.Hide`，标记模式是 `Mark`）。把它和客户机原串配对，配上的每个字符换成**同样字节数**的空白：

| 编码 | 原字符 | 写成 |
|---|---|---|
| UTF-16 / UTF-32 | 一个码元 | 答复里的那个字符（U+3000、空格，标记模式是「・」「･」） |
| UTF-8 | 3 字节 | U+3000（标记模式「・」） |
| UTF-8 | 1 或 2 字节 | 等量的空格 |
| UTF-8 | 4 字节 | U+3000 加一个空格 |
| Shift-JIS | 2 字节 | `81 40`（标记模式 `81 45`） |
| Shift-JIS | 1 字节（半角假名、ASCII） | `20`（标记模式 `A5`） |

保证的事：

- 只写空白或标记。答复不是「原句把可见字符换成空白」的形式（比如是译文）就什么都不写：客户机内存放不下更长的串，也不能假定游戏的字体画得出中文。译文由 MeguLit 自己画。
- 字符串的长度、结尾的 0、过滤函数去掉的字节（控制码、标签、换行）都不动，不分配内存。
- 只有认出了正在运行的作品（标题 ID 对得上表里那一行）才写回。yuzu 系上，钩子在游戏启动之后才注入时拿不到启动那一刻的标题 ID，这时从模拟器自己的日志文件里读「Booting game」行（`YuzuGuestText.h` 的 `TitleFromEmulatorLog`，#1988；便携目录 `user\log` 或 `%APPDATA%\<模拟器名>\log`，只认本次进程启动之后写的日志）；日志也读不到就只读不写。Eden 0.0.4-rc2 以后客户机地址带随机偏移，偏移只在游戏启动那一刻读得到，所以 Eden 上仍要先连上 MeguLit 再启动游戏。
- 客户机内存只读、读和答复之间字符串变了、字符串超过 4096 字节：都不写，这一句照旧只读。
- 游戏把空白过的字符串复制到别处（回想列表）再经过钩子时，这份副本不会当成新台词发给阅读层。

## 正文、名字、选项、回想

- 每条钩子是一条文本流。桥只对它选中的流回空白，别的流不动，所以名字和选项藏不藏由桥的选流规则决定，和 PC 引擎一样。表里同一部作品常有正文、名字、选项各一条钩子，都可写回的话可以一起藏。
- 名字和台词在同一次调用里画、又没有钩子读名字的作品（标题 0100B0100E26C000 的 1.0.0 台词 setter：名字在 x1、台词在 x2）：名字那段字符串跟着台词一起换成空白、一起放回；同时名字作为同一个钩子的另一条只读流先于台词发出，内核按「旁流上的短名字是下一句的说话人」的已有规则接走，阅读层在自己那一行上方画说话人，不需要坐标。
- 回想：只有屏幕上那一句是空白。同一条流写下一句时，上一句的字符串立刻还原成原文，所以游戏自己的回想列表和存档里拿到的都是原文（阅读层画回想的共用通道做好之前，回想不在源头隐藏）。
- 钩子在客户机函数的入口，写回发生在函数体执行之前，所以这一句从头到尾没有画出来过，不会先闪一下原文。
- 隐藏关掉、或者 MeguLit 退出：所有还是空白的字符串都还原。关隐藏靠桥把那条流关掉来认（每 250 毫秒看一次），退出时在摘钩子之前还原。还原只在客户机里还留着写进去的空白时做，游戏已经释放或改写的字符串不动。

## 已验证

实机验证过（对话框里只有 MeguLit 文字、推进不闪、关掉隐藏能恢复）的作品记在这里；没在这张表里的作品，读码表里的状态都是「未实机」，只做过静态核对和回放自测（`native/megulithook/selftest/guesttext.cpp`）。

| 作品 | 模拟器 | 标题 ID / 光盘号 | 版本 | 结果 |
|---|---|---|---|---|

## 维护

- 读码表不手改。升级固定的 LunaHook 树之后重新生成：`node tools/emu-readcode-table.cjs <LunaHook 树>/LunaHook/emulators --emulators yuzu,ppsspp,vita3k,pcsx2 > docs/engine-emulator-readcodes.md`。
- 某部作品写回后出问题（显示异常、卡住），先看读码表里它是哪种读法；需要单独处理的作品在引擎文件里按标题 ID 加例外，不改通用规则。
- 给「自带读法」的作品加写回：认清它的字符串结构后，在对应引擎文件的 `GuestLocate` 里加一种定位方式（像 IL2CPP 字符串对象那样），读、发出、答复三步不用改。
