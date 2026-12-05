# 剧本消息窗口

阅读层需要的是**当前正文可排字的区域**。同一扇窗口里的姓名栏、装饰边框、内边距和选项都可能有自己的坐标。读取器应在处理台词时保存当时的窗口状态，随后换框不得改变已经生成的记录

## 逐句接口

`Line.layout` 可省略。坐标和长度使用游戏画布像素。例子中的 `client` 是画布宽高，`x,y` 是排字区域左上角，`w,h` 是扣除内边距后的宽高，`size` 是字号，`step` 是相邻两行基线的距离，`align` 可取 left、center、right。后三项可独立省略

```json
{"client":[1280,720],"x":110,"y":518,"w":1100,"h":130,"size":26,"step":38,"align":"left"}
```

Rust 记录由 `engine/src/model.rs` 定义，经 `rust-reader.cjs` 转为语义行。JS 读取器可在同一条语义行上写同形字段。匹配台词后随 `hookSourceLayout` 交付。引擎通过 `placement.scriptLayout` 开启消费，内核默认关闭。跟随游戏的位置模式使用现有画布映射，按客户区等比缩放并居中。逐句框优先于实测框和差分里的固定框。显式字号、行距与位置偏好仍然生效。未匹配、画布未知、动态分支不能确定窗口时应省略对应数据

## 读取器审计

基线为 MeguLit 提交 `5202aab1e`。核对入口为 `services/script-model.cjs` 的 backend/bind、三个 Unity 框架的识别，以及 `engine/src` 和 `services/original-engines` 下的实际解析器。该基线所有语义后端均未向阅读层交付逐句矩形。表中列出已读取的相关语义，以及实现逐句排版时需要验证的输入。专有字节码没有可核对的窗口指令名时，只列待识别的调用，不将编号猜成指令

| 引擎 | 已有读取或使用 | 窗口证据与后续工作 |
|---|---|---|
| KiriKiri / KAG | KS 标签、SCN/PSB 正文等；运行时也有 MessageLayer 字框 | [#1923 草稿](https://github.com/ilynthn/MeguLit/pull/1923) 读取 Config.tjs 画布、current、position、locate、前后台页和显式样式，追踪条件宏和跨剧本入口。ファタモルガーナの館（海市蜃楼之馆）日版 Steam 整本有 473 / 48280 条获得布局（0.98%），第九章连续三句的正文上沿 420 → 100 → 420 已在阅读层回放。第八章 char_setopt 执行 TJS 循环，后续立绘宏在运行时注册，读取器尚不能证明它们对消息层的影响。整本过半覆盖、deffont/defstyle 和编译 SCN 待做 |
| TyranoScript | KS 标签、宏、字体颜色与注音 | [#1920](https://github.com/ilynthn/MeguLit/pull/1920) 已实现。current、position、font/resetfont、layopt 和 ptext 分别影响层、框、字形、可见性和独立文字。画布来自 Config.tjs。读取外框、内层固定偏移和文字留白，再按当前层选择。真实样本的两个窗口宏分别设置 message0 和 message1。无法静态判断的 JS、切页和条件分支清除布局 |
| NScripter | 读取点击分段、分页、语音和注音 | [#1919](https://github.com/ilynthn/MeguLit/pull/1919) 已实现经典横排字面量。setwindow 的正文原点、字数、行数、字号、字间和行间距决定文本矩形；末尾的背景区域可大于正文。setwindow2 只改背景。默认 640×480 及显式 320/400/640/800 模式已接。子程序、未决命令及动态参数清除布局。うみねこのなく頃に（海猫鸣泣之时）EP1 的窗口摘录可回放。基线读取整本得到 0 个场景，第 20622 行首次触发字符串显示缺陷。[独立修复 #1921](https://github.com/ilynthn/MeguLit/pull/1921) 已用整本回放得到 22 个场景、14104 行 |
| Ren’Py | 源码或编译 AST 的 Say、菜单和角色；运行时可另取字形框 | [#1925](https://github.com/ilynthn/MeguLit/pull/1925) 读取桌面标准 say 的 window/what 样式、GUI 变量，以及 nvl clear 后首个固定高度条目。Ren'Py Tutorial（Ren'Py 教程）日文摘录两种模式的阅读层回放通过。动态样式、后续 NVL 条目、仅有编译 screen 的布局待做。[引擎文档](https://www.renpy.org/doc/html/screen_special.html) |
| Siglus | Scene.pck 中编译调用、read flag 与对应 .ss 源行，读取消息、选择和颜色 | 待做。set_mwnd 的整数重载选择 Gameexe 的 MWND 编号。銀色、遥か（银色遥远）的原版 _00_mess.ss 根据 SIDE 动态选择，LIME 模式将系统窗移出画布并用对象绘字。CLANNAD（团子大家族）的 Steam 版中 1/0 来自 _system_adv.ss 的互斥分支，剧情中 2 与 0 的正文坐标相同，且该版正文经 DBS。需把实际执行的选择和当前显示正文配对，再验证 WINDOW_POS、MESSAGE_POS、MOJI_CNT、MOJI_SIZE、MOJI_SPACE 及注音留白 |
| BGI / Ethornell | BurikoCompiledScriptVer1.00 正文、名字、注音；运行时可用字形位置 | 待做。在同版调用表识别文字层的窗口选择、坐标与字体设置 |
| CatSystem2 | CST 消息和选择；运行时 CS2 位置可以直接供阅读层使用 | 待做。对照 CST 的命令记录、窗口资源和运行时活动窗口，区分正文起点与单字位置 |
| FVP | HCB 的具名系统调用、语音、注音、选择 | 待做。从该发行版的调用表确认消息窗口配置、选择和字体实参 |
| Majiro | MJO 字节码中的文本、控制码与系统调用 | 待做。核对窗口切换及消息层调用的哈希、操作数和字体单位 |
| YU-RIS | YSTB 通过该发行版的 YSCM 映射识别指令 | 待做。对照该版命令表、消息窗口定义和选择参数，验证定义与正文使用的是同一层 |
| AdvHD / WillPlus | WS2 名字、正文、语音、菜单记录 | 待做。核实消息窗资源选择、字体和位置对应的 WS2 操作数 |
| CMVS | 读取场景字节码中的文本与调用 | 待做。识别窗口模式、画布及字体调用；逐发行版验证操作数 |
| RealLive | 读取 SEEN 场景命令及台词 | 待做。对照 Gameexe.ini 的 WINDOW 配置和脚本的活动窗口号、字号覆盖 |
| NeXAS | 读取带服务号和参数个数的消息、选择调用 | 待做。识别切框服务及窗口资源坐标，与正文服务的状态关联 |
| ShiinaRio | 读取 SCN 中可确认的消息记录 | 待做。按版本确认窗口命令、参数宽度及资源中的文字区 |
| SoftPal | Sv20 服务调用、字符串、颜色 | 待做。辨认修改正文框的服务调用，补画布和字体参数 |
| QLIE | 解析场景脚本、对话和选择 | 待做。定位正文框的创建/选择；customdialog 等菜单资源不能直接当正文框 |
| Malie | EXEC 场景调用和 UTF-16 消息控制码 | 待做。把窗体资源与正文调用关联，再验证样式控制码 |
| Artemis | AST 语义行；#1916 从 IET 初始化配置取得整局字号和步长 | 由 Artemis 会话负责。会话级配置没有逐句身份，动态换窗需再绑定到相应正文 |
| Unity / Naninovel | 语义消息、角色与选项；可取得运行中 UI 文本 | 待做。跟踪选中的 text printer 和 prefab 的 RectTransform、TMP 字号、行距及对齐 |
| Unity / Utage | 工作簿消息、角色、富文本 | 待做。核实当前 MessageWindow、切换指令及对应 prefab 的正文 RectTransform |
| Unity / Higurashi | OutputLine 与分页等语义；已有运行时 ADV/NVL 活动框 | 待做。将脚本模式和该版本的窗口定义关联，保留运行时分页行为 |
| MAGES | SC3 和字符表供原文配对；没有接入上述语义 backend | 待做。先让 SC3 的消息记录可按行匹配，再验证窗口模式和文本样式控制码 |
| RPG Maker MV/MZ、RGSS | 离线读取事件 101/401 等的文本，未接逐句模型 | 待做。101 自带窗口位置类型，需结合 Window_Message 的行数、内边距、插件覆盖和画布 |

其余已注册的离线读取器见 `services/original-engines/registry.cjs` 的 READERS。这里区分“注册了文本读取”和“有逐句窗口状态”。这些后端均待接逐句语义，窗口绑定、字形度量、画布三项都需从同一发行版核实。下列清单包含共享同一后端的引擎和按指纹选择的兼容读取器

| 离线入口 | 读取器标识 |
|---|---|
| Kogado (HyPack) | kogado |
| SIA-Soft | sia |
| System 3.x (AliceSoft) | alicesoft |
| System4 (AliceSoft) | system4?alicesoft |
| Entis / Cotopha | entis |
| Spike Chunsoft (WAD) | spike-wad |
| Spike Chunsoft (DRV3) | drv3 |
| CRIware (CPK / AFS) | mages-cpk、cpk |
| minori (PAZ) | paz |
| Nitroplus (NPK) | nitroplus-n4?nitro-npk |
| Nitroplus (NPA) | nitro-pak、nitro-npa |
| Innocent Grey (IGA) | iga |
| Musica (PAZ) | paz |
| Bruns | bruns |
| HuneX | hunex |
| EAGLS | eagls |
| Ikura GDL | ikura |
| Silky's | silky |
| System-NNN | systemnnn |
| codeX RScript (Liar-soft) | liar |
| AST | ast |
| Tmr-Hiro ADV | tmrhiro |
| Interheart (FPK) | interheart |
| FPD (fz engine) | fpd |
| NekoSDK | nekosdk |
| KaGuYa | kaguya |
| Lucifen | lucifen |
| Yuka | yuka |
| NEKOPACK | nekosdk |
| Marble | marble |
| rUGP (age) | rugp |
| Will ARCG | arcg |
| Seraph | seraph |
| ExHIBIT | exhibit |
| Escude | escude |
| ARCGameEngine (Eushully) | eushully |
| PJADV | pjadv |
| Luca System | luca |
| ISM | ism |
| Enigma Virtual Box | evbox |
| GLib2 | glib2 |
| Cyberworks (C,system) | cyberworks |
| DxLib | dxlib |
| SLG System | slg |
| Stuff Script (Propeller) | stuff |
| STCM2 | stcm2 |
| Tanuki Engine | tanuki |
| Yaneurao | yaneurao |
| Rits | rits |
| BlueGale | bluegale |
| Leaf / AQUAPLUS | aquaplus |
| AQUAPLUS PCK | aquaplus-pck |
| Leaf PAK | leaf-pak |
| LC-ScriptEngine | lcse |
| Wolf RPG | wolf |
| Unity (Utage) | utage、unity-text、unity-assets |
| Unity (Naninovel) | naninovel |
| Unity (Yarn Spinner) | yarnspinner、unity-text、unity-assets |
| Unity (Adventure Creator) | unity-text、unity-assets |
| Visual Novel Maker | vnmaker |
| Twine / SugarCube | twine |
| WebGAL | webgal |
| Monogatari | monogatari |
| RenJS | renjs |
| Narrat | narrat |
| ink (inkle) | ink |
| Bitsy | bitsy |
| GB Studio | gbstudio |
| GDevelop | gdevelop |
| Construct | construct |
| Decker | decker |
| Cocos2d | cocos |
| LÖVE | love |
| Defold | defold |
| Corona / Solar2D | solar2d |
| O2 Engine / Novelsphere | html5 |
| NVLMaker | html5 |
| CloudNovel | html5 |
| HTMLVN | html5 |
| HTML5 / Electron / NW.js | html5 |
| Circus (adv32) | circus |
| Whale | whale |
| DDSystem | ddsystem |
| SystemAoi | aoi |
| KID Engine | kid |
| Unity (Game Creator) | unity-text、unity-assets |
| Unity (Aokana) | aokana |
| GameMaker | gamemaker |
| SRPG Studio | srpg |
| Adventure Game Studio | ags |
| Macromedia Director | director |
| Hot Soup Processor | hsp |
| Clickteam Fusion | clickteam |
| MonoGame / XNA | xna |
| RPG Paper Maker | rpgpaper |
| libGDX | java |
| Java | java |
| OHRRPGCE | ohrrpgce |
| RE Engine (Capcom) | re-pak |
| Unity | unity-text、naninovel、utage、yarnspinner、higurashi、capcom-msg、vgprompter、pwaat、unity-assets |
| Suika 2 | plaintext |
| NVList | plaintext |
| VNDS | plaintext |
| pymo | plaintext |
| PyWright | plaintext |
| INSTEAD | plaintext |
| AIRNovel | plaintext |
