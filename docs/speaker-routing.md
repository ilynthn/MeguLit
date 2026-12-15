# 学习模式的说话人、正文和名牌

默认开启正文隐藏、关闭 `hookHideNames`。游戏画独立名牌，MeguLit 画可点读的正文。`hookSource` 是正文，`hookSpeaker` 是说话人字段，`hookSpeakerPlate` 才请求阅读层额外画名牌。台词里实际说出的名字仍是正文。改动沿用现有设置和协议，不改变读模式、选项、回想和设置页的开关。

## 怎么读这份表

- **实机**只代表表中版本和场景。对照游戏单窗、合成画面、阅读层节点和实际点击。游戏画面和日志只在隔离环境留存
- **回放**包括真实记录和合成夹具。`validation/speaker-plate.test.cjs` 对下表 28 个配置和未知引擎逐个测试带括号的输入、默认角色权限和补画标志。这能证明软件收到相同输入时的行为，不能证明每个游戏都发出这种输入
- **代码**表示能确定这个入口的读码、隐藏条件或绘制意图。标为**未知**的格子需要原始事件或实机对照。能识别引擎、读出文字或申请隐藏都不能单独证明像素结果
- 以下表格记录本次排查的版本。引擎层指 `core/profiles/engines/<id>.cjs`，原版读取器指 `services/original-engines/`，测试文件位于 `validation/`

## 为什么曾经会画两份名字

[#1436](https://github.com/ilynthn/MeguLit/pull/1436) 尝试按字号分开 GDI 名牌，通用规则经 [#1439](https://github.com/ilynthn/MeguLit/pull/1439) 撤回。[#1442](https://github.com/ilynthn/MeguLit/pull/1442) 复查的 Ciel 日志中有 77 条带括号姓名的记录。游戏的 GDI 匹配串含姓名，即使读码已经拆开，名牌字仍会一起消失。Ciel 随后声明了 `hide.nameChannel=inline` 和 `hide.nameBrackets=【】`。

同一次改动还让其他引擎在缺少这项声明时默认补画。只要有已知说话人、正在隐藏正文、走普通覆盖路线且没有独立原位绘制的排除条件，阅读层就会补一份。**有名字数据不等于游戏名牌被藏**。例如脚本单独给出姓名，或者旁路在正文之后才报告姓名，都会触发这条旧逻辑。未收到姓名时，这条补画路径从未触发。

下图由真实阅读页与合成名牌组成。两次都用同一个回放，左侧是模拟的游戏名牌，正文上方的黑色名牌是旧版多画的那份

| 修改前 | 修改后 |
| --- | --- |
| ![游戏和阅读层各显示一次葵](images/speaker-routing/before.png) | ![只保留游戏名牌和阅读层正文](images/speaker-routing/after.png) |

## 读取、隐藏与显示入口

| 入口 | 读码交付什么 | 由谁绘制和隐藏 | 证据及边界 |
| --- | --- | --- | --- |
| LunaHook 普通流和手选流 | `HookBridge.OnOutput` 收到角色 2 时只报 `hookName` 或丢弃超长姓名，不落入正文。原先部分旁路仍能进入后续候选处理 | 角色 2 不可写。普通正文的名称元数据不再开启名牌。手选未知流的实际内容未知 | `native/EmbedTextPolicy.cs`、`native/HookBridge.cs` 桥接自测。`ctx2` 仅在有嵌入角色协议时解释为 1 至 3，Yuzu 有专用旁路标记 |
| 普通句、手选文本和晚到的旁路 | `HookNative.emitSource` 先用引擎的流规则，再用共有的 `splitSpeaker` 处理明确格式和已知名字。独立姓名或 `hookName` 进入姓名状态。晚到的姓名更新当句的字段 | `speakerPlate` 默认关闭。仅更新姓名不会重发正文、切场景或增加名牌 | `aux-speaker-replay.test.cjs` 和 `fixtures/games/shiniyuku/integration-20261126.hook-events.txt` 中的晚到姓名。未知的裸短词仍无法凭长度判定 |
| 对齐原文、剧本读模式与普通剧本匹配 | `core/script-line-sync.cjs` 以角色列、姓名指令和精确正文确认同包姓名。兼容姓名在前、在后及紧贴引语的包。剧本中本来就有的整行和选项受到保护 | 读码只挑正文。读取器本身没有隐藏权限，游戏名牌由当前运行时决定 | `script-reading.test.cjs`、`script-reading-named-repeat.test.cjs`。`services/original-text.cjs` 的对齐键可忽略前缀，匹配键本身不授权隐藏 |
| GDI、字体探针、GPU、合成器 | `native/HookBridge.cs` 控制 `EXTRA n`，默认不再下发姓名字形请求。`core/hook-native.cjs` 在关掉开关时撤销已显示的字体姓名 | `MeguLitGdiHide.h` 使用引擎声明排除 Ciel 前缀。`native/fontprobe`、`native/gpuhide` 和 `core/compositor-host.cjs` 处理句子的字形或坐标，没有通用的独立名牌证据 | `glyph-place.test.cjs`、`e578-bruns-gdi-hide.test.cjs`。任意字形命中、同字同坐标或整张纹理是否误藏名牌仍未知，未重加字号猜测 |
| 原生角色行 `ToMe_ENGINE_TEXT` 和 `ToMe_CHARS` | `core/engine-text-rows.cjs`、`core/engine-draw.cjs`、`core/text-paths.cjs` 将 `name`、`choice`、`log` 等与正文分流 | 游戏已画的角色行不再画一次。原位补画由明确的隐藏记录控制。KAG 同一行的例外见下表 | `engine-draw-krkr.test.cjs`、`krkr-hide-names.test.cjs`、`art-text.test.cjs`。角色标记缺失的普通文字不能视为角色行 |
| 网页、Ren’Py、Unity 专用读取 | 各自的角色、DOM 或脚本命令分流。显式姓名上报不作为对白 | `core/name-plate.cjs` 先处理用户授权，`core/engine-draw.cjs` 下发给各入口。默认保留独立名牌 | `name-plate-switch.test.cjs`、`renpy-embed-all.test.cjs`、`unity-name-hide.test.cjs`、`engine-draw-tyrano.test.cjs` |
| OCR 整句、页面和脚本修正 | OCR 进入 `core/hook-native.cjs` 的来源与页面流程。明确标记的姓名可拆分。未标明的独立框、裸名字或合并行可能仍夹名 | OCR 本身不改游戏，不增加遮罩，也不借姓名元数据要求画名牌。仅凭 OCR 无法证明游戏正文已经隐藏 | `speaker-plate.test.cjs` 覆盖带括号姓名及带书名引语的旁白。纯图像里的角色框未做实机验证 |
| 主界面、设置、历史和阅读层 | `core/gal-native.cjs`、`services/reader.cjs` 传正文和状态。`web/settings-compact.js`、`web/settings-help.js` 管设置。`core/cardinal/display-pairs.cjs` 使用实际交付的正文 | 主界面不替游戏画名牌。`web/reader/modules/hook-reader.js`、`island-page.js`、`text-position.js`、`art-text.js` 使用读码结果、明确补画标志或已隐藏的定位行。正文配色、配对、阅读层不再各自猜一句的开头是不是人名 | `cardinal-display-contract.test.cjs`、`speaker-plate.test.cjs`、`speaker-colors.test.cjs`。保留读音、词典和人名学习数据。游戏自己的回想、菜单及设置页的显示策略未扩展 |
| macOS 转发入口 | `services/macos/reader-events.cjs` 校验来源后调用 `sourcePage`，共用正文和姓名分流 | 转发本身不藏名牌，不决定是否补画 | 代码。未做 macOS 实机校验 |

## 运行时引擎层逐项结论

「游戏」表示默认路径不请求替换独立名牌，也不请求额外补画。下表的「旧补画」表示过去命中了上面的普通隐藏条件时，阅读层会另画一个名字。**游戏名牌是否实际保留**单列在第四栏。只有少数入口有逐层画面证据。

| 配置或入口 | 夹名与过滤位置 | 旧行为 → 本次默认 | 游戏名牌及依据 |
| --- | --- | --- | --- |
| `advhd` | WS2、WSC 的角色行和台词可相邻。通用流可能夹名 | 旧补画 → 游戏 | 独立名牌是否被其他隐藏层命中未知。`advhd-window.cjs` 只说明窗口 |
| `artemis` | 脚本角色与正文可分列，`ArtemisTags.h` 也支持角色层 | 旧补画 → 游戏 | `layerRoles` 的姓名项默认移除，自动识别还要有 `#names`。下述实机名牌在，`engine-draw-artemis.test.cjs` |
| `bgi` | 有角色流和脚本指令。普通句也可由旁路报告姓名 | 旧补画 → 游戏 | `EmbedTextPolicy.Role` 保护明确姓名流。下述实机独立名牌区域像素未变。只隐藏正文的桥接同步另案处理 |
| `bruns` | GDI 字符流没有统一角色列。未标记的短行未知 | 旧补画 → 游戏 | `e578-bruns-gdi-hide.test.cjs` 证明的是 GDI 隐藏路径。同字命中名牌的风险未排除 |
| `catsystem2` | `EmbedToMeCS2_DrawPreserve` 可连发姓名与引语。`core/island-source.js` 和 `ToMeIslandFlow` 的正文边界一致，字框与正文对齐 | 旧补画或混在正文 → 游戏 | 此路径的字形只从正文起算。`speaker-plate.test.cjs`、`cs2-select-records.test.cjs`。其他未声明流的像素未知 |
| `ciel` | `【姓名】「正文」` 由共有读码拆分，`HookBridge.SyncNameSpan` 传给 GDI 排除姓名前缀 | 游戏 → 游戏 | #1442 的声明保留。若游戏正文也含名牌同字，单字级碰撞仍需实测 |
| `cmvs` | `CmvsMessage.h` 能辨认独立姓名行 `0x2154`，字形碎片另行处理 | 旧补画 → 游戏 | 专用路径无 `#names` 不清姓名行，选项授权独立。`engine-cmvs-message.test.cjs` |
| `fvp` | 脚本事件可交付姓名列。普通流的无标记前缀未知 | 旧补画 → 游戏 | `fvp.cjs` 启用语义读取，其他通用隐藏是否伤及名牌未知 |
| `higurashi` | 按 07th 脚本指令读取正文，不能把旁白中提到的名字删掉 | 旧补画 → 游戏 | `engine-unity-embed.md` 所记 07th 样本无独立姓名框。其他版本未知 |
| `kirikiri` | KAG 标签、`processCh`、TextRender 和普通流。`parseKs` 及 Rust `kirikiri/ks.rs` 将同行标签和引语分开。单独名字层不进正文 | 旧补画 → 游戏，同行隐藏例外 | 旧 KAG3 关闭角色报告时仍把独立姓名画成透明。现共用 `st.nameLayer`，只在主动替换时隐藏。TextRender 另有独立层。`krkr-hide-names.test.cjs` 对照旧夹具，只有四个姓名字形从 0 恢复到 255。矮正文窗误判风险见[引擎说明](engine-kirikiri-embed.md) |
| `majiro` | `MajiroRows.h` 可区分姓名行。旧 `MajiroMessage` 会按整条消息匹配片段 | 旧补画 → 游戏，旧整段路径例外 | `NameDisplay` 有有效布局和角色时保护独立行。`engine-majiro-message.test.cjs`，未实机 |
| `malie` | 32 位有 `NameRole` 分支，脚本可识别角色。未标记流可能夹名 | 旧补画 → 游戏 | 明确角色 2 不可写，其他流和实际名牌未知 |
| `naninovel` | Unity 子框架，打印机正文和作者区域可独立上报 | 旧补画 → 游戏 | `UnityRoles.h`、`Il2cppUiHide.h` 受姓名授权控制。自行拼接作者字符串的定制打印机未知 |
| `nexas` | 剧本的名字指令与消息指令独立。`speaker-plate.test.cjs` 覆盖脚本给出姓名 | 旧补画 → 游戏 | `glyphAfterLine` 保护句后其他字形，不能据此保证每个名牌可见 |
| `nscripter` | 脚本可提供角色、布局和独立历史行，原始流未必有姓名 | 旧补画 → 游戏 | `logLayout` 只针对历史行。其他隐藏层对姓名的影响未知 |
| `qlie` | 32 位有 `NameRole` 分支，脚本语义可另给角色 | 旧补画 → 游戏 | 明确角色 2 不可写，其他流及像素未知 |
| `reallive` | 同一个字绘制函数可显式区分姓名和正文 | 旧补画 → 游戏 | `draw.sourceHide` 默认清除姓名位 2。`RealliveDraw.h`、`siglus-source-hide.test.cjs` |
| `renpy` | `MeguLitRenpy.py` 分开 `who` 与 `what`，姓名不作为正文 | 旧补画或全角色授权 → 游戏 | 旧 `embedAll` 会连姓名一起清空，默认拆成选项和回想两个授权。显式开启时保留旧值。`renpy-embed-all.test.cjs` |
| `rgss` | 32 位的 `RPGMakerRGSS3` 有姓名分支。旧脚本的手写消息格式未知 | 旧补画 → 游戏 | 明确角色 2 受保护。原始文本中自行排版的姓名未验证 |
| `rpgmaker` | 网页姓名框与正文窗分流，脚本内自行拼接的前缀未知 | 旧补画 → 游戏 | `core/text-paths-web.cjs` 下发 `names` 决定是否隐藏姓名框，不能外推到 RGSS |
| `shiinario` | 32 位 `ShinaRio` 有姓名分支，脚本可按指令区分角色 | 旧补画 → 游戏 | 明确角色 2 不可写，其他版本和实际名牌未知 |
| `siglus` | `NameRole`、PCK 脚本和定位行各有独立角色信息 | 旧补画 → 游戏 | `draw.sourceHide` 默认清除姓名位 2，主动替换后已有定位行不再画第二份。`siglus-source-hide.test.cjs` |
| `softpal` | `PalMessage.h` 独立处理姓名，脚本可给出姓名和正文 | 旧补画 → 游戏 | `softpalMessage` 还需要 `#names` 才清姓名。`engine-softpal-message.test.cjs` |
| `spikechunsoft` | PC 专用流和通用转换流会清理显示指令。资源内角色 ID 不能直接当名字 | 旧补画 → 游戏 | `core/danganronpa-pc-source.cjs` 和引擎配置。没有统一的名牌像素保证 |
| `tyrano` | 角色指令、姓名区域和消息区域分别读取 | 旧补画 → 游戏 | 网页 `drawConfig.names` 默认关闭，`engine-draw-tyrano-live.test.cjs` |
| `unity` | IL2CPP 文字组件、Mono 插件和 TMP 字符框可分角色。`role=name` 不交给对白 | 旧补画或 uGUI 连带隐藏 → 游戏 | 过去 `unityUiHide` 单独生效也清空同窗姓名。现在必须有姓名授权，早到、晚到、同流、切换均有原生自测。`MeguLitUnityText.cs` 独立上报可见角色 |
| `utage` | Unity 子框架，角色列、姓名组件和正文分别处理。独立脚本姓名行可排除 | 旧补画或 uGUI 连带隐藏 → 游戏 | 星空鉄道とシロの旅（星空列车与白的旅行）的差分启用了 `unityUiHide`。修后只做了原生自测，未实机 |
| `yuris` | WORD、纯文本、补丁行和对应 `YU-RIS6` 流按引擎的姓名前缀语法拆分。ERIS 槽和登记名走自己的语义解析，`EmbedYURISMessage` 识别引擎的姓名分隔符 | 旧补画或混在正文 → 游戏，整段例外 | `YurisNamePlate.h` 独立 CG 需显式授权。女装山脈（女装山脉）版本 `00f49985` 有独立布局，不能与整段例外混为一类。`yuris-scenes.test.cjs`、`yuris-text-scenario.test.cjs` |
| Yuzu / Eden | 同一调用中姓名与正文是两个参数，名字旁路 `0x4E414D45` 只作角色 2 元数据 | 同时替换两串 → 游戏 | `GuestText.h` 仅在既有写入路线且收到 `#names` 时替换姓名参数。切回默认恢复，`selftest/guesttext.cpp` 和桥接自测。未实机 |
| MAGES、专用游戏流、其他模拟器和未知引擎 | 专用流按各自结构送词，未经角色标记的原始行可能夹名，见后附注册表 | 旧补画 → 游戏 | `MagesDraw`、`GuestText`、通用字形与来源路径的角色识别能力不同。未确认独立姓名绘制的入口均记为未知 |

## 例外和仍需实机确认的风险

| 保留旧补画的条件 | 为什么不能直接去掉 | 后续能做什么 |
| --- | --- | --- |
| 旧 Majiro 的 `Majiro` 流，启用 `draw.majiroMessage`，且没有生效的独立姓名行 | `Majiro.cpp` 先交给 `MajiroRows::Piece`，未接管才到旧 `MajiroMessage::Piece`。后者会对消息调用和匹配的文本片段置空，单凭这一路无法区分名字。当前官方差分未见开启。能从代码证明条件，未证实具体作品画面 | 确认版本的 `NameDisplay` 指令和姓名区域，使独立行先接管。`Majiro2` 不套用这个例外 |
| `EmbedYURISMessage` 且开启 `draw.yurisMessage`，没有有效的 `nameMode=separate` 布局 | `YurisMessageHide::Belongs` 把消息开头的名字也算作命中片段。WORD 退路按整条消息给空白。官方差分中 euphoria（euphoria）版本 `d30b992f` 启用了此项，实际选流和像素未验证 | 需要按角色或渲染窗口区分姓名片段，独立 CG 可走已有布局。普通 `YU-RIS6` 和同一作品的其他版本没有自动继承 |
| KiriKiri 的同一 `ToMe_CHARS` 记录中含可拆分的姓名与正文，整行 `hidden=1` 且当前进程、姓名和正文吻合 | KAG3 逐字绘制时共享一层。整行确定时名字已经被画成透明。保留原先的补画，同时把位置和注音裁到正文。仅见带名字的钩子字符串没有补画权限 | 可在已确认的脚本或窗口结构中更早拿到姓名范围。回放覆盖先出正文、先出字框、清空、重绘和不同台词，未做真实 TJS 或游戏验证 |

以上条件仍受原来的隐藏状态、绘制路线、已定位名字和引擎配置约束。有能力连带隐藏的代码与实际启用某版本分开记录。未确认的 GDI 单字、合成纹理、图片名字和无标记文字都没有加入例外名单。下一步需在同一画面比对游戏单窗和叠加画面，再核对角色记录。

### 用户主动替换名牌

`hookHideNames=true` 的既有路线单列。保留原有键、默认值和引擎授权。姓名行有自己的坐标时按原位置显示，其余依照原先的名牌路径。Ciel 仍按声明由游戏画。`draw.hideNames`、`unityNameHide`、`renpyNameHide`、`embedAll`、`sourceHide`、`layerRoles`、`yuzuNameTitles`、`engineTable.nameCg`、`#names` 和网页 `names` 的归属见[隐藏层说明](hide-layers.md)。[#2352](https://github.com/ilynthn/MeguLit/pull/2352) 的 `nameOpacity` 只作用于 MeguLit 画的文字。两个改动合在临时目录测试，没有在这里复制透明度实现。

### 实机证据

- **Artemis IET**，ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-），简体中文补丁版，程序摘要 `7a33f61c`，1280×720。原版脚本索引精确命中，`script model none`，因此这是原版对齐路径的验证。游戏单窗保留原名牌，正文区没有原字。合成画面只有一处名牌，阅读层 14 个点读节点，句中实际提到的名字仍在。点击打开对应词典。此句 `hookSpeaker` 为空，不能证明已知姓名时的补画逻辑，后者另有回放和 BGI 样本
- **旧 BGI**，穢翼のユースティア（秽翼的尤斯蒂娅），1.520.6，程序摘要 `17a4dc70`，1280×720。读码提供独立 `hookSpeaker`，阅读层 8 个点读节点，无重复名牌，实际点击可查词。第一次旁白与对白的游戏原字未藏。另案 [#2372](https://github.com/ilynthn/MeguLit/pull/2372) 修正已有桥接开关同步后，同场景两组截图的差异都只在正文区域，名牌、背景、框与按钮区域无差异。这里不包含该桥接修复
- 两次均为 1.4.43 隔离开发副本，测试时已关闭主动替换。实机先于后续 KAG 和模拟器修正。完整最终包和其他引擎没有实机覆盖，普通 Ciel GDI 仅做桥接对照。单窗与阅读层截图、日志和进程信息不进仓库

## 原版与语义读取器清单

`registry.cjs` 的 `ENGINES` 有 164 条声明、163 个名称，`Majiro` 有两条。`READERS` 的 149 个标签引用 141 个不同 ID。与 `scenes.cjs` 的 140 个入口、`services/script-model.cjs` 的 122 个语义及 Web 入口取并集，下表共 148 个不同 ID。另七个为 `adapter-pack`、`gss`、`htmlvn`、`ivory-ntk`、`novelsphere`、`nvlmaker` 和 `willadv`。这里按入口能力分组，每个 ID 只列一次。不同格式可能委托同一模块。

这些读取器只提供数据，**都不画也不藏游戏名牌**。能取到姓名时，旧版普通隐藏可根据该字段补画，现在只作元数据。运行时是否能保留原名牌见上表。剧本行、资源行和显示行并非总是一一对应，原始索引存在姓名行也不能据此判为正文夹名。

| 读取方式 | ID | 夹名、分离依据与未知项 |
| --- | --- | --- |
| KAG 脚本和语言变体 | `kirikiri`、`kirikiri-cx`、`kirikiri-dump`、`kirikiri-ks`、`kirikiri-lang` | `scenes.cjs` 的 `parseKs` 与 `engine/src/kirikiri/ks.rs` 解析姓名标签。独立行和同一行的引语进入 `who` 或 `speaker`，正文从引语开始。变体按实际走到的解析器判断。 |
| WORD 和 ERIS | `yuris` | `yuris.cjs` 与 `engine/src/yuris.rs`。旧 WORD、纯文本和补丁对齐曾保留姓名前缀，现有角色列与正文分开。脚本槽和登记名称仍由 ERIS 解释。 |
| 正文有独立的来源或姓名列 | `artemis`、`catsystem2`、`cmvs`、`fvp`、`godot-dialogic`、`lightvn`、`livemaker`、`nexas`、`renpy`、`siglus-pck`、`softpal`、`unity-text`、`utage` | 在 `scenes.cjs`、同名模块、对应 `*-rows.cjs` 或 Rust 解析结果中分出 `who`、`speakers` 或 `speaker`。只对相应结构成立。 |
| 角色和台词为相邻指令或相邻记录 | `advhd`、`eagls`、`nekosdk`、`tyrano`、`willadv` | 原文对齐索引可以包含独立的姓名行。语义入口处理 WS2/WSC、`#` 命令或两段字符串。索引中的姓名行不能直接当作阅读层对白。 |
| 带角色、角色槽或说话人指令的语义读取 | `bgi`、`malie`、`nscripter`、`qlie`、`reallive`、`shiinario` | `engine/src/` 对应模块。角色由指令、槽位或已声明的注释前缀确定。空角色和未识别的原始调用不代表具备姓名数据。 |
| 指令或配套行解析器能提供姓名、引用或编号 | `air-was`、`aoi`、`aokana`、`aquaplus`、`aquaplus-pck`、`arcg`、`ast`、`avg32`、`azsys`、`bluegale`、`bruns`、`circus`、`cyberworks`、`ddsystem`、`dxlib`、`entis`、`escude`、`eushully`、`exhibit`、`higurashi`、`iga`、`ikura`、`interheart`、`ism`、`ivory-ntk`、`kaguya`、`kogado`、`lcse`、`leaf-pak`、`liar`、`lucifen`、`mages`、`majiro`、`marble`、`naninovel`、`nitro-npa`、`nitro-npk`、`nitro-pak`、`nitroplus-n4`、`paz`、`pjadv`、`pwaat`、`rgss`、`rpgmaker`、`rpgpaper`、`rugp`、`sia`、`silky`、`slg`、`srpg`、`stcm2`、`systemnnn`、`tanuki`、`tmrhiro`、`whale`、`wolf`、`xna`、`yarnspinner`、`yuka` | 对应模块及 `*-rows.cjs`、`scenario-events.cjs`、`semantic-rows.cjs` 或原生脚本模块。命中结构时姓名、ID 或引用和正文分开。引用和内部编号不能直接当作屏幕上的名字。其余记录是否夹名未知。 |
| 有独立场景语法的 Web 入口 | `ink`、`monogatari`、`narrat`、`renjs`、`twine`、`vnmaker`、`webgal` | `webbundle.cjs` 及 Web 场景解析器。按实际命令处理角色和正文。非该语法的字符串不承诺分离。 |
| 通用页面、打包文本与运行时项目 | `bitsy`、`cocos`、`construct`、`decker`、`defold`、`gbstudio`、`gdevelop`、`html5`、`htmlvn`、`love`、`novelsphere`、`nvlmaker`、`solar2d` | `webbundle.cjs` 及各项目解析器。部分引擎共用同一读取器。没有统一姓名字段的证据，裸文本可能夹名。 |
| 文字与模板等多种载体 | `ags`、`glib2`、`java`、`plaintext`、`unity-assets` | 只在相应事件、模板、角色 ID 或资源结构出现时有独立信息。`plaintext` 覆盖 suika2、nvlist、vnds、pymo、pywright、instead、airnovel。裸行未知。 |
| 有正文或资源行，未确认每条都有独立姓名 | `alicesoft`、`capcom-msg`、`clickteam`、`director`、`gamemaker`、`gss`、`hsp`、`kid`、`luca`、`mages-cpk`、`ohrrpgce`、`seraph`、`stuff`、`system4`、`yaneurao` | 例如 `kid`、`luca`、`stuff` 的部分命令给出 `unknown` 和 `role=body`，无姓名证明。其余只确认能到达各自的读取入口，不能推断无夹名。 |
| 资源、档案、旧格式与离线补充 | `a98sys`、`adapter-pack`、`cpk`、`drv3`、`evbox`、`fc01`、`fpd`、`fweditor`、`garbro`、`gsd`、`hunex`、`re-pak`、`rits`、`sakanagl`、`siglus`、`spike-wad`、`ue-locres`、`valkyria`、`vgprompter` | 按 `registry.cjs`、`scenes.cjs` 和 `script-model.cjs` 分派。部分提供姓名字段或离线角色编号，部分只提供资源或另一层入口。没有统一分离保证。`siglus` 的运行时语义转到 `siglus-pck`。 |

以下 15 个名称在 `ENGINES` 中没有非空的独立读取器列表，其中 `Kaleido ADV Workshop` 在 `READERS` 里对应空数组。它们的专用脚本姓名字段没有得到确认。Ciel 另有上面的 GDI 证据，其他名称不能仅由识别规则推断画面

`GameCreator`、`AGES Mk2`、`PIX STUDIO`、`Kaleido ADV Workshop`、`Yeti/Regista Engine`、`Media.Vision Game Library`、`DebonosuFactory`、`Yox ADV+++`、`Ciel`、`Rejet Engine`、`iFAction Game Maker`、`OROCHI`、`RPG Developer Bakin`、`Visionaire Studio`、`Smile Game Builder`

## 原生钩子注册清单

按本次构建的 `enginecollection32.cpp` 和 `enginecollection64.cpp` 中实际注册的类分组，架构分开计数。同一个类可以安装多个候选流。`lunahook-fingerprints.json` 的 172 条文件检测规则用于识别，不能当作 172 个正在工作的流，也不能推断用户选中了哪个钩子。

以下各组都受前述桥接和阅读层的默认规则约束。独立名牌默认交给游戏。旧版可依据已知姓名额外补画。对没有列出实机证据的条目，**名牌最终像素均未知**。

| 分组 | 姓名是否会进台词 | 名牌会不会跟着藏 |
| --- | --- | --- |
| 源码有 `NameRole` 分支 | 有效的嵌入角色 2 仅报姓名。类中其他分支可能仍送混合文本 | 角色 2 不可写，通用字形层是否误中未知 |
| 专用入口或带引擎规则 | 对照上方逐项表。`V8`、`cef` 还需看网页实际使用的引擎。其他未列出结构的专用入口未知 | 按实际入口的角色授权。没有证据的路径不作可见承诺 |
| 模拟器 | Yuzu 的双参数路线区分姓名，其他依具体脚本与标记，未证实 | 双参数姓名替换需显式授权。其余路径未知 |
| 同名源文件有 `EMBED_ABLE` 标记 | 可写回不代表有独立角色。未证实的混合文本仍可能夹名 | 若游戏把两者放在同一字符串内，存在一起被藏的风险，尚无逐项画面证据 |
| 同名源文件未见 `EMBED_ABLE` 标记 | 普通文字只能按已知结构或对齐证据拆分，其他未知 | 仍可能走通用 GDI、字体或 GPU 路径，不能从源文件标记排除误藏 |
| 共用实现、别名或其他目录 | 注册名不能单独证明当前版本的具体分支，未知 | 需查看命中的实际钩子及原文隐藏方式，未知 |

### 32 位，共 276 个注册项

**源码有 `NameRole` 分支（20）**

`BGI`、`CatSystem`、`Circus`、`Cotopha`、`Elf`、`Escude`、`Malie`、`Minori`、`Nexton`、`Pal`、`QLIE`、`RPGMakerRGSS3`、`ShinaRio`、`Siglus`、`Silkys`、`System4x`、`SystemAoi`、`Unicorn`、`Waffle`、`WillPlus`

**专用入口或带引擎规则（22）**

`AdvPlayerHD`、`Artemis`、`Bruns`、`cef`、`Ciel`、`CMVS`、`FVP`、`KiriKiri`、`Majiro`、`MeguLitIgaText`、`NeXAS`、`Onscripter`、`PONScripter`、`Reallive`、`Renpy`、`RPGMaker`、`ToMeDanganronpaPc`、`ToMeIsland`、`ToMeSteinsGate`、`Unity`、`V8`、`Yuris`

**模拟器（1）**

`PPSSPPWindows`

**同名源文件有 EMBED_ABLE 标记（40）**

`_5pb`、`A98SYS`、`ADVSystem`、`AGE_System`、`AIL`、`akatombo`、`Anim`、`Aromarie`、`Atelier`、`Azurite`、`Bishop`、`CodeX`、`Debonosu`、`EntisGLS`、`Eushully`、`GASTRO`、`GROOVER`、`GXP`、`H_do_C`、`HorkEye`、`KISS`、`LCScript`、`Leaf`、`Lucifen`

`LunaSoft`、`Mink`、`Nitroplus2`、`Ohgetsu`、`Pensil`、`R11`、`Retouch`、`RScript`、`sakanagl`、`SmartAdv`、`Sprite`、`SRPGStudio`、`Tanuki`、`Taskforce2`、`Wolf`、`XUSE`

**同名源文件未见 EMBED_ABLE 标记（148）**

`AB2Try`、`Abalone`、`Abel`、`AbogadoPowers`、`ACTGS`、`AdobeAir`、`AdobeFlash10`、`Ages3ResT`、`AGS`、`Aksys`、`AksysGames`、`Alice`、`Anex86`、`AniSeed`、`Anisetta`、`ANOS`、`antique`、`AOS`、`ArcSystemWorks`、`Arcturus`、`AXL`、`AZScript`、`AZSystem`、`BKEngine`

`Bootup`、`Broccoli`、`BunBun`、`C4`、`Cage`、`Candy`、`CaramelBox`、`CisLugI`、`CoffeeMaker`、`DAC`、`DISCOVERY`、`Diskdream`、`DxLib`、`e_Erekiteru`、`Eagls`、`EME`、`Erogos`、`Exp`、`Fizz`、`FocasLens`、`Footy2`、`For`、`FrontWing`、`Furaiki`

`GameMaker`、`Giga`、`GJ`、`GLuer`、`godot`、`GSX`、`hibiki`、`Hug`、`HXP`、`InteractiveNovelEngine`、`Interheart`、`Interlude`、`IronGameSystem`、`ivory`、`Jellyfish`、`Jisatu101`、`jukujojidai`、`Lightvn`、`littlecheese`、`Live`、`LizardFactory`、`LovaGame`、`LucaSystem`、`MarineHeart`

`MBLMED`、`MBSTRUTH`、`MerRouge`、`Milk`、`mirage`、`MixwillSoft`、`Monochrome`、`Moonstone`、`morning`、`Nekopack`、`Nekotaro`、`Nijyuei`、`Nitroplus`、`NNNConfig`、`NUGSystem`、`ONScripterru`、`OVERDRIVE`、`Overflow`、`Palette`、`PiAS`、`PinkQuestion`、`Pinpai`、`PixelGameMakerMVplayer`、`Purple`

`ransel`、`Regista`、`Rejet`、`RibbonMagic`、`RpgmXP`、`RRE`、`RUGP`、`RUNE`、`Ryokucha`、`Sakuradog`、`sakusesu`、`Sceplay`、`ScrPlayer`、`Seraphim`、`ShinyDaysGame`、`shyakunage`、`SideB`、`solfasys`、`Speed`、`splushwave`、`Stronger`、`Suika2`、`SYSD`、`Syuntada`

`T2U`、`TACTICS`、`TAKUYO`、`Tamamo`、`TamaokaSoft`、`Tarte`、`TEANAM`、`TeethingRing`、`Tenco`、`TERIOS`、`TerraLunar`、`TinkerBell`、`Tomato`、`Triangle`、`Troy`、`TSSystem`、`TYPEMOON`、`UnisonShift`、`UnknownEngine`、`utawarerumono`、`VALKYRIA`、`VanillawareGC`、`VitaminSoft`、`Winters`

`Xbangbang`、`Yatagarasu`、`YukaSystem2`、`ZeroEscape`

**共用实现、别名或其他目录（45）**

`_5pb_2`、`Aisystem6`、`ApRicoT`、`ApRicoTlast`、`ApRicoTOld`、`Atelier2`、`avg3216d`、`Bishop2`、`CaramelBox2`、`CaramelBoxMilkAji`、`Chartreux`、`DPM`、`ElfFunClubFinal`、`Escude_ignore`、`FrontWing2`、`gazelle`、`lua51`、`Mink2`、`Mink3`、`MusicaBasic`、`Nexton1`、`Nitroplusplus`、`oldSystem40ini`、`Patisserie`

`Purple2`、`Reallive_old`、`RealliveX`、`RPGMakerRGSS300`、`Ryokucha2`、`Ryokuchaold`、`ScenarioPlayer_last`、`Siglusold`、`SilkysOld`、`Silkyssakura`、`Silkysveryveryold`、`TamaSoft`、`Tanuki_last`、`TinkerBellold`、`Triangle2`、`TriangleM`、`Unicorn_Anesen`、`UnisonShift2`、`Willold`、`WillowSoft`、`WillPlusETERNAL`

### 64 位，共 33 个注册项

**专用入口或带引擎规则（8）**

`Artemis`、`BGI`、`CMVS`、`KiriKiri`、`Renpy`、`Unity`、`V8`、`WillPlus`

**模拟器（6）**

`PCSX2`、`PPSSPPWindows`、`rpcs3`、`Ryujinx`、`vita3k`、`yuzu`

**同名源文件有 EMBED_ABLE 标记（3）**

`lucasystem`、`sakanagl`、`TYPEMOON`

**同名源文件未见 EMBED_ABLE 标记（14）**

`_5pb`、`AGES7`、`CAPCOM`、`Chunsoft`、`GameMaker`、`Godot`、`Kincaid`、`LightVN`、`livecaptions`、`MKXPZ`、`Suika2`、`THLabyrinth3`、`UnrealEngine`、`YOX`

**共用实现、别名或其他目录（2）**

`_5pb_2`、`lua51`
