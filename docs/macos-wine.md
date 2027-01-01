# 在 macOS 上用 MeguLit 阅读 Wine 游戏

## 安装与发布正式版

用户按随包的[中英日安装说明](../tools/macos/MeguLit-macOS-Install.md)选择架构、核对摘要并在「隐私与安全性」里放行。需要 macOS 12 和 Safari 17 或更新，旧系统上会弹窗说明。打不开时看 `~/Library/Logs/MeguLit/startup.log`，每次启动都会写。正式版使用独立的 `MeguLit.app` 和数据目录，升级时退出应用后手动替换，Mac 不安装 Windows 更新包

维护者发布正式版时，`macos.yml` 在推送 `vX.Y.Z` 标签后构建两种架构，验证解压后的临时签名并做隔离自检，等待对应的公开正式 Release 最多 15 分钟。其他 `v*` 标签只运行检查

推送标签触发的运行即使重跑也不带 `--clobber`。上传失败或只传了部分资产时，确认已有正式 Release 和标签提交无误，在 GitHub Actions 的 macOS 工作流中用 **Run workflow** 填写 `tag`，或执行以下命令（将示例版本换成目标版本）

```sh
gh workflow run macos.yml --ref main -f tag=v1.4.44
```

只有这种手动补传会替换同名的两个 macOS ZIP、安装说明和校验清单。留空 `tag` 只运行检查。镜像每 10 分钟最多同步一个 Mac 文件，四个新文件通常需要四轮。确认 `latest.json` 中的 `macos` 包含两个架构和安装说明后再检查下载

## 安装开发测试包

1. 在对应提交的 GitHub Actions **macOS** 作业里下载测试工件。Apple 芯片选 `MeguLit-Dev-ARM64`，Intel 选 `MeguLit-Dev-X64`。解开工件和其中的 `MeguLit-Dev.zip`，把 `MeguLit Dev.app` 放到固定位置
2. 用 Finder 打开应用。这是临时签名、未经公证的测试构建。请核对仓库及提交，按所在设备的应用运行策略使用。窗口、翻译设置和学习数据由 Mac 主程序管理
3. 用平常的 Wine 或 CrossOver 启动游戏，进入有台词的画面。测试应用自带 Windows 桥、原生 Node、Vision 助手、钥匙串助手、Python、分词器和词典。游戏使用玩家现有的 bottle 和 Wine 运行器

## 选择阅读层窗口

1. 点击菜单栏的 MeguLit 图标，选「选择 Wine 游戏窗口」，然后选中正在显示游戏画面的窗口。这个入口用于绑定阅读层的位置。游戏进程与台词来源的一键配对由后续版本接入
2. 阅读层跟随所选窗口，切到其他应用或最小化时收起。游戏在前台时按 **⌥T** 打开阅读设置，**⌥L** 打开日志。可在快捷键设置中改用带修饰键的字母或数字
3. 若窗口标题为空或无法截图，在菜单栏选择「阅读快捷键与权限…」，查看屏幕录制状态并进入系统设置。该面板也会提示组合键注册失败

### 学习服务与数据

- 分词、注音和本地查词使用应用内的日文词典。第一次分词可直接验证「猫」是否读作「ねこ」。应用移动后可继续使用原有设置，手动修复词典写入开发版的用户数据目录
- Anki 使用 Mac 上的 Anki.app。安装并启用 AnkiConnect，在 MeguLit 的 Anki 设置中检查本机连接。配置 Aivis 或本机翻译服务时，先启动相应服务，再在 MeguLit 设置里填写它实际监听的本机地址。测试包包含连接代码，Anki 收藏、语音引擎和模型由玩家管理
- 开发版的默认数据目录为用户资源库中的 `Application Support/MeguLit Dev`。它保存设置、学习记录和缓存。测试其他构建时保留此目录即可继续原进度

### 当前验收范围

测试包工作流检查打包组件、应用移动后启动和离线注音。引擎写回、字形隐藏和渲染隐藏由专门的 Wine 夹具分别验证。商业游戏、不同图形后端和 Mac 实机的显示、全屏、权限及按键仍为**未验证**

## 初始设计与架构对照

**建议优先验证方案 B。** 游戏、现有 Windows 钩子和需要 HWND 的助手留在玩家选定的 Wine bottle（prefix）内，主窗口、阅读层和 Node 服务运行在 macOS。这样即使玩家的 bottle 无法渲染 WebView2，也有机会完成从读台词、点词到复习卡片的整条路径。首要未知是能否在真实 Mac 上将台词、游戏窗口和鼠标命中区持续对应起来。两种方案都依赖现有钩子在目标 Wine 构建上工作

本稿基于仓库基线 `f2044157d` 的静态核对。下表的「保留」「替代」「降级」是设计目标。所有 Wine、macOS、实机游戏和性能结论均未实测。本次只请求评审设计及是否开展第一项实验

## 两种运行方式

| 决策项 | A · 整套 Windows 程序进同一 bottle | B · 原生宿主 + 同 bottle 的 Windows 桥 |
|---|---|---|
| 从哪里启动 | 用游戏原来的 runner 在该 bottle 启动 Windows 桌面端，沿用 PE Node、桥和 DLL | 玩家明确选 runner 和 bottle；原生 Tauri 启动本机 Node，再用该 runner 启动 PE 助手。游戏可已在运行 |
| 界面 | 现成主程序、托盘、阅读层一起经过 Wine 和 WebView2。先测现行 Evergreen 或相应固定版本的主窗口、第二窗口和透明渲染；固定版本仍是 WebView2 | 复用现有 HTML/CSS/JS，以 WKWebView 承载。阅读层单独实现 AppKit 窗口策略及点词命中 |
| 有机会直接复用 | Windows 路径、位数选择、进程发现、桥间通信和用户已安装的运行时 | 同样的游戏侧 ABI、引擎策略及 Seed；原生 Python、模型服务和 Anki 可绕开 Windows 进程管理 |
| 首要风险 | 白屏、Wine 合成器窗口、媒体/WinRT、Windows 安装器。换嵌入式浏览器还需移植 Tauri 命令、输入和透明窗口；外部浏览器只够诊断页面加载 | Wine 窗口与 macOS 窗口的绑定、焦点和多屏坐标、服务及数据根拆分。WKWebView 有独立的媒体、字体布局和透明度行为 |
| 估算，单人且有测试机后 | 2–4 人日完成去留实验；若三项关键验证均通过，约 1–3 人周完成首个可测包。WebView2 或合成器不成立时无法据此估算完整支持 | 约 4–7 人周完成一个 runner、一种位数的读词和制卡闭环；另预留 3–6 人周验证其他位数、图形路径、权限及安装升级。估算不含取机、外部授权或逐游戏修订 |

Tauri 明确区分 Windows WebView2 与 macOS WKWebView；微软的支持平台清单没有提供 Wine 运行保证。Wine 用户的成功安装或特定版本的白屏都不能替代本应用的双窗口测试。A 只有在同一配置下同时通过主界面交互、透明阅读层的点穿及目标窗口取帧，才值得作为该配置的简化方案。[Tauri WebView 后端](https://v2.tauri.app/reference/webview-versions/) · [Microsoft WebView2 支持平台](https://learn.microsoft.com/en-us/microsoft-edge/webview2/) · [Wine 兼容性讨论，供复验](https://github.com/MicrosoftEdge/WebView2Feedback/discussions/5756)

## 组件、用户可见行为与改动归属

表中路径均相对于仓库根。A 栏是需要先证实的 Wine 行为；B 栏说明预期支持范围及能力缺失时会影响什么

| 功能 | A · Wine 现状与风险 | B · 目标和文件落点 |
|---|---|---|
| 主界面、阅读层页面 | 依赖 WebView2 初始化、媒体播放和双窗口；安装成功只说明有运行时 | **替代宿主，保留前端**。`desktop/Cargo.toml`、`desktop/tauri.conf.json`、`desktop/src/main.rs` 选择原生后端；验证页面 IPC、CSP、日文字体、ruby、音频和三语。生成的 reader 模块由现有生成器维护 |
| 本地 Node 与生命周期 | Windows Node、Python、子进程及路径均在同一环境；要测冷启动、退出清理 | **保留业务、替代启动器**。`desktop/src/broker.rs` 固定启动 `runtime/node.exe`，与 `services/server.cjs` 通过 stdio 交换 JSON 行；保留请求 ID 和事件契约。分出只读资源根与可写应用数据根（`core/layout.cjs`），子进程按会话退出 |
| 游戏库、启动与识别 | 直接启动和 Steam 接管可能得到不同 PID；多个 bottle 可有同名游戏 | **保留**。`services/bridge.cjs`、`services/game-process.cjs`、`core/game-print.cjs`。由所选 runner 解释盘符和 Steam 路径，对同一 PE 运行现有指纹算法。库记录单独关联 bottle；不以宿主路径重新计算游戏身份 |
| 文本钩子与读取 | HookBridge、LunaHost64、LunaHook32/64、MeguLitHook32/64 和 HookInjector 受位数、旧运行时选择、.NET 类库及翻译层影响 | **保留，逐组合验收**。`core/hook-native.cjs`、`native/HookBridge.cs`、`native/HookInjector.cs`、`native/native-builds.json`。沿用现有运行时选择、启动与解绑，只对已绑定的游戏报告首句、换页、退出结果。WoW64 能运行 PE32 仅是前提 |
| 隐藏原文、内嵌翻译、字体 | 读到字不代表游戏已隐藏字；GDI 字体、字形位置、字体替换和游戏自身回写路径各异 | **保留已验组合，其余降级**。`native/EmbedTextPolicy.cs`、`native/megulithook/MeguLitDrawSkip.h`、`native/fontdot/FontDot.cpp`。分测原文消失与恢复、译文只出现一次、选项和姓名仍可见；未通过时保留游戏原画并显示能力状态，阅读模式由玩家手动切换 |
| Unity Mono / IL2CPP | 托管组件、原生 IL2CPP setter 及具体 UI 组件不是同一条链，必须分别观察首句和选项 | **保留既有入口**。`native/unitytext/UnityTextBootstrap.cs`、`native/unitytext/MeguLitUnityText.IL2CPP.cs`、`core/unity-il2cpp-source.cjs`、`native/megulithook/Il2cppDraw.h`。验证桥加载、场景切换、隐藏与还原；缺失能力单列，不改游戏目录 |
| GPU/D3D 探针与帧合成 | D3D9、D3D11、OpenGL 路径及 WineD3D、DXVK、DXMT、D3DMetal 的可见调用和读回成本可能不同 | **按渲染路径降级**。`native/D3D9Probe.cs`、`native/gpuhide/GpuHide11.h`、`core/compositor-host.cjs`、`native/compositor/Compositor.cpp`。原生截图只能提供像素；逐帧合成还需要同步、字形位置、命中测试和帧时间单独达标 |
| 窗口截图、截图制卡 | `BitBlt` 的窗口 DC 可能返回旧帧或黑帧；`PrintWindow` 可阻塞重绘。WGC 依赖 WinRT/D3D，规划为不可依赖，特定 runner 需单测 | **保留能通过的窗口采集，替代 WGC**。`native/GameCapture.cs`、`native/wgcshot/WgcShot.cpp`、`services/window-shot.cjs`。B 试验 ScreenCaptureKit 单窗口过滤；确认授权、目标、帧号及来源才交付。不向周期采集加入 PrintWindow；拒绝授权时可制纯文字卡 |
| 窗口覆盖、显示位置、点词输入 | layered/topmost/no-activate/click-through 在 macOS 合成器、全屏 Space 上的效果未验证 | **替代窗口管理**。`desktop/src/main.rs` 的非 Windows reader attach 传 HWND 0；`native/GalWindowBridge.cs` 不能控制 WKWebView。改由 macOS 非激活面板管理层级、点穿和命中区，复用 `core/overlay-placement.cjs` 的定位语义；检查 `desktop/src/reader_pointer.rs` 的输入语义。单测移动、遮挡、最小化、切屏、输入法和 Retina。透明窗口相关 Tauri 配置与分发限制需评审 [Tauri 配置](https://v2.tauri.app/reference/config/) |
| OCR、校准、图像文字 | Windows.Media.Ocr、系统日语识别器、PowerShell WinRT 路径在 Wine 内按不可用设计，不能要求玩家装语言包来证明兼容 | **替代识别器**。`native/PageLocator.cs`、`native/GameStyleProbe.cs`、`services/cold-ocr.ps1` 接原生 Vision 适配器。运行时查询日语支持；返回原图坐标、文字和候选置信度，验证纵排、小字、缩放与空结果。无法识别时停该项校准；不拿 OCR 遮盖原文 [Microsoft OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr) · [Apple Vision](https://developer.apple.com/documentation/vision/vnrecognizetextrequest) |
| 注音、点读查词、学习记录 | JS 规则可复用；分词实际依赖可运行的 Python 和词典 | **保留**。`core/learning-native.cjs`、`core/reading-worker.py`、`core/reading.cjs` 为宿主架构选择解释器和兼容词典依赖；用同句比对分词、读音、字符区间和制卡字段 |
| 翻译与本地 llama | 现有提供方请求可复用；自动拉取的 llama 是 Windows x64 Vulkan 包 | **保留翻译接口，替代模型启动**。`core/translate.cjs`、`core/local-llm.cjs`、`core/hardware-advisor.cjs`。先接用户已运行的本地 llama-server，后评估匹配架构的 CPU/Metal 包。测首次加载、上下文上限及退出；模型缺失不改变用户所选提供方 [llama.cpp](https://github.com/ggml-org/llama.cpp) |
| TTS、Aivis 和游戏原声 | Aivis HTTP 与安装引擎分开；原声的资源读取和 Windows 进程回环录音也分开 | **保留 Aivis 合成、可读取的游戏语音；降级实时录音**。`core/speech.cjs`、`core/speech-setup.cjs` 向用户本机 Aivis 发请求；`services/game-voice.cjs` 复用脚本与原声配对。只有能隔离到目标游戏时才替代 `native/GameAudio.cs`；两个同 bottle 程序同时放音时不得把另一程序录入卡片 [AivisSpeech Engine](https://github.com/Aivis-Project/AivisSpeech-Engine) |
| Anki 制卡、媒体、复习 | macOS Anki 在 Wine 外。由 Wine 内 Node 向已配置的 AnkiConnect 回环地址发起 HTTP，需实测地址可达、版本、权限和媒体传递 | **保留协议，替代发现及安装**。`core/anki.cjs` 默认经配置访问本机 8765；B 的 Node 与 Anki 都在 Mac 上。`core/anki-process.cjs`、`core/anki-installer.cjs` 的进程与 MSI 行为按平台拆分。用隔离牌组测创建、重连、媒体及一次评分；不直接读写集合数据库 |
| The Seed、引擎差分 | 同一 PE 的档案应可复用；宿主驱动能力并非游戏发行版属性 | **保留**。`core/game-print.cjs`、`core/profiles/seed.cjs`、`services/seed-catalog.cjs` 沿用已有指纹、数据及验证；本机会话另外记录能力。既有共享开关继续生效，本实验不发布新 Seed 或改变包格式 |
| 全局热键、托盘 | Wine 的 RegisterHotKey、鼠标侧键和通知区可能仅在部分焦点状态生效 | **替代**。`native/BridgeHotkeys.cs`、`core/hotkeys.cjs`、`desktop/src/tray_menu.rs` 对接 macOS 快捷键和菜单栏。只由一方注册每组键；验证游戏前台、输入法、快捷键冲突、等候绑定及退出释放。鼠标监听需授权的路径在拒绝时显示不可用，菜单仍可操作 |
| 密钥、存档、学习数据 | Wine 的 DPAPI 行为和密文可移植性均不能当作迁移保证 | **替代密钥库，保留数据**。`core/secrets.cjs`、`native/KeyVault.cs` 在 Mac 走 Keychain。旧 DPAPI 文件保留，需用凭据时重新录入。新安装独立数据根；若以后提供导入，先复制到暂存区校验再切换，失败时沿用原目录。游戏存档由原游戏和 bottle 持有 |
| 安装、热更新、自动更新 | 现有 Windows 安装器、PowerShell、VC 运行库、WebView2、包内 EXE 和重启过程均需验证 | **替代，原型期降级为手动启动**。`setup/SetupLauncher.cs`、`setup/runtime.json`、`desktop/src/runtime_setup.rs`、`services/update.cjs`、`services/hot-update.cjs`、`Release.ps1`。实验使用独立目录，禁用 Windows 包下载及覆盖。正式 .app、架构清单、助手版本配对、失败回滚、签名与公证方式另案审批 |

对于 A，若 Wine 不提供日语 WinRT OCR，纯 bottle 的候选是局部图像上的离线日语 OCR 引擎；需单独验证竖排和词框，再评估依赖体积与许可证。若需要调用宿主 Vision 或 ScreenCaptureKit，便已引入跨边界助手，应直接计入 B 的开发量。现有 Windows 帧合成器使用 WGC、D3D11、Direct2D 和 DirectWrite；即使单张截图通过，实时合成链仍须独立验收

## B 的边界与断开行为

1. **选择运行环境**。用户选择游戏所用的 runner 和 bottle；由该 runner 启动桥，枚举该会话的游戏并回报 Windows PID、启动标识、HWND 和客户区。不要从 macOS PID 的数值猜 Windows PID。原生窗口通过进程归属、窗口几何及一次用户确认绑定；同名窗口有歧义时停止附着。窗口销毁立即作废映射
2. **本地通信**。保留宿主到 Node 的 stdio。Node 与 Wine 桥首选仅绑定 IPv4 回环的临时 TCP socket（WinSock 与宿主均可测试）；不假设 Wine 命名管道可以从 macOS Unix socket 直接打开。启动器经受控输入传入一次性会话凭据，先验证协议版本、会话和能力。仅接受绑定会话的文本、几何、帧请求与生命周期事件，控制消息限长；像素单独按需传输并丢弃过期帧。密钥、剧本文本及原始帧不进诊断
3. **统一坐标**。同一序号携带游戏客户区尺寸、DPI、目标显示器、捕获内容矩形及缩放。Windows 客户区像素先还原为窗口内容比例，再映射至 macOS 屏幕点和 WKWebView CSS 坐标；显式处理上下原点差、黑边、负屏幕坐标及两屏缩放切换。窗口移动后丢弃旧几何的帧和点击
4. **会话终止**。解绑、桥断开、进程重启或权限被撤销时，隐藏阅读层，停止帧/音频采集，撤销当前会话已启用的原文隐藏。需用断连实验确认游戏能自行恢复原文；无法恢复的组合不得开启隐藏。重连建立新会话；不重放嵌入、制卡、评分或上一游戏的点击。只回收本应用启动的助手，不关闭玩家的游戏、wineserver、Anki 或模型服务

## 分层测试与验收

| 环境 | 操作 | 能支持的结论 |
|---|---|---|
| 本机 Windows，无 Mac | 在临时 `MEGULIT_ROOT`、`MEGULIT_WORK` 重放合成台词和几何；沿用 `validation/overlay-placement.test.cjs`、`validation/anki-model.test.cjs`。用假桥制造旧帧、错会话、断连、同名窗口和重复评分请求。需要 GUI 的基线用 `tools/run-isolated.cjs`；PE32/PE32+ 夹具各自显示可识别的页码、文本与色块 | 比较现有 Windows 基线与后续改动，包括默认路径、热键及用户数据；这些结果不能确认 Wine 的实际读词或绘制 |
| Windows 上的 Linux VM／容器 | 固定 Wine 构建与镜像摘要，以临时 prefix、Xvfb 和自有 Win32 夹具运行 GUI 助手；先测现有 HookBridge 自测、真实 CLR 依赖、两种 PE 位数、回环和窗口帧序号，再测试断连。只用获准来源的构件；`native/native-builds.json` 中 megulithook 的完整构建有外部源码前提且未启用普通 CI，缺匹配二进制单列为阻塞 | 证明该 Linux/Wine 构建的协议及兼容性。X11／软件渲染结果不覆盖 macOS 的窗口合成与 Metal |
| GitHub Actions macOS 虚拟机（待批准新增作业） | Windows 作业先产出自有测试 EXE、桥和校验清单，macOS 作业下载同一批工件；分别固定 Intel、arm64 runner 标签、Wine 版本及映像记录。临时 bottle 中先启动夹具，再连本机 Node，验证首句、下一句、退出、WKWebView 页就绪和本地 HTTP；每种位数单独报结果。缺翻译运行时、图形会话、屏幕权限或授权组件时报「未覆盖」 | 可从 Windows 发起 CI 并获取架构级冒烟结果；公开 runner 不预置商业 CrossOver、GPTK 或游戏。带 GPU 的 runner 类型与普通 runner 分开记录，均不代替实体机验收 [GitHub runner 规格](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) |
| 借用或维护者操作的实体 Mac | 首测 Apple Silicon + CrossOver，另测上游 Wine；Intel 单列。自有夹具通过后，用合法本地样本覆盖 32 位 GDI、64 位 D3D11、Unity Mono/IL2CPP，记录 runner 版本、实际 CPU 翻译方式、后端、显示缩放和窗口模式。Whisky 仅记录存量 bottle，GPTK 在许可允许的评估环境单列 | 从启动到读句、点词、制卡、复习、退出走完一轮。覆盖窗口/全屏 Space、双屏 Retina、遮挡、切应用与拒绝录屏；只为已通过的配置标记支持 |

第一轮可取仓内自有字体测试宿主 `native/fontdot/selftest/readhost.cpp` 和 D3D11 预算夹具 `native/gpuhide/selftest/d3d11-draw-budget.cpp` 作起点，另加能翻页并显示固定短句的测试窗。Windows 作业同时产出预期文本、客户区和像素坐标，Mac 作业按相同页号对照。记录每项能力的通过、失败或未覆盖及对应环境；桥自测退出码 0 与真实窗口返回第一句分列

建议验收口径：同一夹具连续 100 次换页，首末页和页序匹配，无错绑、漏句或重复句。固定字体的定位夹具在各缩放下按字符中心点词，必须命中预期字符；点空白时游戏收到原点击，操作前后前台窗口满足预期。截取运动色块核对帧号，静止黑场不误判，卡片截图不含阅读层或另一窗口。三次冷起和重连均仅生成预期的一张卡及一次评分；合成器/探针分别测关、开时的帧时间 p50/p95/p99 和输入延迟，提交差值与环境，由维护者按游戏体验决定是否启用。真实数据在本地做脱敏记录，公开工件只使用自有夹具

CrossOver 支持对选定 bottle 执行命令并单独配置图形后端与高分辨率；Wine 11 的 WoW64 与旧纯 32 位 prefix 存在差异。Whisky 上游已停止积极维护；GPTK 的定位是评估与移植工具，应单独核对适用版本与许可。截取目标窗的原生候选是 ScreenCaptureKit 的窗口过滤；必须在真实授权及重叠窗口条件下验证结果。[CrossOver 用户手册](https://support.codeweavers.com/en_US/user-guides/crossover-mac-user-guide) · [Wine 11 发布说明](https://list.winehq.org/hyperkitty/list/wine-releases%40list.winehq.org/message/UL6L2GJ55VYUJ5KUMBZ3TZSXRFJ52QG6/) · [Whisky 维护声明](https://github.com/Whisky-App/Whisky) · [Apple GPTK](https://developer.apple.com/games/game-porting-toolkit/) · [Apple 窗口采集过滤](https://developer.apple.com/documentation/screencapturekit/sccontentfilter)

## 建议的审批顺序

本次建议只批准下一份「同 bottle 的现有桥与双位数夹具」实验 PR，同时用同一台 Mac 对 A 做一次双窗口对照。若桥拿不到正确的首句，先保留该 runner、位数和失败环节；同一阻塞复验两次仍失败即交回。若桥通过，下一份 PR 单独验证 B 的窗口绑定与输入；通过后才逐项做原生采集、学习服务、Anki 集成和安装更新。每项独立 PR，平台选择显式限定在 macOS。新的游戏进程注入或写入、网络服务、适配包格式及签名发布均需另行设计和维护者决定
