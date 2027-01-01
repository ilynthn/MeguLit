# Unity 内嵌读码表

Unity 游戏的对话框文字都经过文字组件的 setter，MeguLit 在 setter 上读原文、把原文藏掉，阅读层在原位置画自己的文字。这份表按框架记录：正文、名字、选项、回想各自从哪个入口读，藏在哪里，什么时候清，哪些游戏实机验证过。改 Unity 的内嵌先查这张表，做完把结果写回这张表。

相关文档：[隐藏分层](hide-layers.md)、[画字协议](engine-draw-protocol.md)、[差分分层](diff-layers.md)、[KEMCO 消息组件](re-unity-kemco.md)、[IL2CPP 插件来源路径](engine-unity-il2cpp-play.md)。

## 通用入口（所有框架、所有版本）

`native/megulithook/UnityEngine.cpp` 按名字找方法，Mono 用 JIT 后的地址，IL2CPP 用 il2cpp API，不依赖地址和版本。

| 入口 | 组件 | 读 | 藏 |
|---|---|---|---|
| `TMPro.TMP_Text.set_text`、`TextMeshPro.set_text`、`TextMeshProUGUI.SetText(2)` | TextMeshPro | 第 2 个参数（C# 字符串） | 写回：整句包一层全透明颜色 `<color=#01010100>`（`EmbedTextPolicy.UnityVeil`），游戏读回去的仍是自己的字；组件字体不动 |
| `UnityEngine.UI.Text.set_text` | uGUI Text | 同上 | 同上；`draw.unityUiHide` 打开时改为 CanvasRenderer 透明度 0（剥掉透明度调用的构建改用 cull），不动文字 |
| `UIElements.TextElement.set_text`、`GUIText.set_text`、`TextMesh.set_text`、NGUI `UILabel.set_text` | 其他文字组件 | 同上 | 写回空白（`EmbedTextPolicy.Hide`，脚本结构原样保留）；`draw.unityComponents` 含 `ngui` 时 `UILabel.set_text` 只读，由插件藏 |
| `UIElements.TextField.set_value` | 输入框 | 同上 | 只读：值是玩家输入的内容，可能进存档 |
| FairyGUI `TextField.set_text` | FairyGUI | 同上；`draw.unityComponents` 含 `fairygui` 时才出字 | 只读；隐藏由 Mono 插件做（见「组件族」） |
| `System.String` 的 `Replace` / `Substring` / `IndexOf` 等 | 无组件 | 兜底流 | 只读 |

- 桥接（`native/HookBridge.cs`）只对选中的那一个流写回，名字流和别的流不写。
- 组件指针取方法的第 1 个参数（x64 是 rcx，x86 是第一个栈参数），两种运行时相同。
- 清页：setter 收到空串或只有空白和标签的串。
- 写回只写空白或全透明的原文，游戏永远不画 MeguLit 的字。2026-12-15 按这条审过：去掉了 LunaHook 给 TextMeshPro 换 LunaTranslator 中文字体的路径（`apply_font`、`cache\unity-font`、HookBridge 的 `UseUnityFont`）。换字体只对「游戏画译文」有用，还会让透明原文按另一套字体重新排版，阅读层的原位就跟着偏了。

## 名字框

默认由游戏绘制名字框。阅读层只显示正文，独立说话人字段仍可用于读音和分角色配色。过去单开 `draw.unityUiHide` 也会隐藏同窗口的名字框，现在这项只控制正文。

用户主动打开 `hookHideNames` 时，`core/name-plate.cjs` 保留 `draw.unityNameHide`，也为旧的 `draw.unityUiHide` 配置补上这项授权。控制文件带 `unityNameHide=1` 后，`native/megulithook/Il2cppUiHide.h` 按以下规则处理同一个消息窗口的名字框

- TextMeshPro 名字框改 `TMP_Text.alpha`。名字用了后备字体时由子网格画，只改 CanvasRenderer 会漏。
- uGUI 名字框改 CanvasRenderer 透明度（或 cull）。
- 每帧在 `CanvasUpdateRegistry.PerformUpdate` 里保持；游戏给名字设新颜色不会让它露出来，还原时还给游戏最后设的值。
- 还原时机：隐藏关掉、桥接断开、卸钩子；桥接放行的一行（快进连发、读不出的行）由游戏自己画，名字框跟着回来。
- 游戏在 setter 里把桥接写回的空白或透明串再设一遍，不算新的一行。

哪个组件是名字框，先查框架读码表，查不到用物体名规则。框架自己的名字字段有值时，只藏那个字段指向的组件。

### 物体名兜底的范围和风险

- 生效条件，两种之一：对话行所在的组件不属于任何框架行（各厂自研框架、还没登记的框架）；或者框架行的名字字段都是空的（游戏自己另画名字牌）。
- 规则：候选必须是被 setter 设置过文字的组件，它所在的物体或往上两级的物体名含 name / speaker / author；并且和被藏的对话行有共同祖先（对话行往上 3 级以内，候选往上 4 级以内）。
- 误藏风险：同一个消息窗口里，物体名带 name 但不是名字框的文字（例如改名按钮上的标签）会在对话行隐藏期间一起不画。窗口以外的文字不受影响，走框架字段的游戏不受影响。
- 后果有限：只改透明度，不改文字和布局，点击区域不变；隐藏关掉、桥接放行一行、卸钩子时都会还原。
- 本机样本：星空鉄道とシロの旅、制服カノジョ3 按 Utage 的字段认，不走兜底。魔法少女ノ魔女裁判的名字牌由游戏自己拼串，`authorNamePanel` 是否有值待实机确认。

## 框架读码表

表在 `native/megulithook/UnityRoles.h`，JavaScript 对照表在 `tools/engine-sigs/unity-roles.cjs`，两边由 `validation/unity-name-hide.test.cjs` 逐项比对。框架把文字组件放在自己组件（拥有者）的具名字段里，字段名是框架的，Mono 和 IL2CPP 相同，同一行对一个框架的所有版本都成立。拥有者在它的入口方法被调用时登记（钩子只读 `this`），字段按运行时给的偏移从对象内存里读，不调用游戏的任何方法。

| 框架 | 拥有者 | 入口方法（参数个数） | 正文字段 | 名字字段 | 包装组件 |
|---|---|---|---|---|---|
| Utage 3 / 4 | `Utage.AdvUguiMessageWindow` 及子类 | `OnTextChanged(1)` | `text`（uGUI `UguiNovelText`）、`textPro` | `nameText`（uGUI）、`nameTextPro` | `Utage.TextMeshProNovelText.textMeshPro`（Utage 4 的 `*Pro` 字段指向它，它再指向 `TMP_Text`） |
| Naninovel | `Naninovel.UI.RevealableTextPrinterPanel` 及子类 | `SetMessages(1)`、`AddMessage(1)`、`AppendText(1)`、`SetAuthorNameText(1)`；旧版 `set_PrintedText(1)`、`set_AuthorNameText(1)` | `revealableText`（`RevealableText` 本身就是 TMP 组件） | `authorNamePanel` | `Naninovel.UI.AuthorNameTMProPanel.textCompCache` |
| Fungus | `Fungus.SayDialog` | `SetCharacterName(2)`、`SetActive(1)` | `storyText`（uGUI） | `nameText`（uGUI） | 无；经 `TextAdapter` 设的 TextMeshPro 文字没有字段，走物体名规则 |

框架各角色的入口：

| 框架 | 正文 | 名字 | 选项 | 回想 |
|---|---|---|---|---|
| Utage | `AdvUguiMessageWindow.OnTextChanged` → `text` / `textPro`；剧本语义来自 `services/original-engines/utage.cjs` | 同一方法里设 `nameText` / `nameTextPro` | `AdvUguiSelection.Init(2)` → `text` / `textMeshPro` | Utage 3：`AdvUguiBacklog.Init(1)` → `text`、`characterName`；Utage 4：`InitTextIfMulti` / `InitTextIfSingle` / `InitCharacterName` → 另有 `textMeshProLogText`、`textMeshProCharacterName`；全屏回想 `AdvUguiBacklogManager.fullScreenLogText` |
| Naninovel | `RevealableText.SetTextValue(1)`（打印机专用钩子），内层再走 `TMP_Text.set_text` | `RevealableTextPrinterPanel.SetAuthorNameText` → `AuthorNameTMProPanel.set_Text` | `ChoiceHandlerPanel.AddChoiceButton(ChoiceState)` → `ChoiceHandlerButton.Initialize`；`native/megulithook/NaninovelChoices.h` 读选项和按钮的屏幕框 | `BacklogPanel.AddMessage` / `AppendMessage` → `BacklogMessageUI.SetText`、`SetAuthor` |
| Fungus | `Writer.Write` 及协程 → `SayDialog.storyText` | `SayDialog.SetCharacterName` | `MenuDialog.AddOption` | `NarrativeLogMenu.UpdateNarrativeLogText` |
| KEMCO（レイジングループ） | `Message.Mes(string,bool)`，逐字 `TextMesh` 精灵；进度看 `waitArray` / `CurrentFrame` | `MainScene.nameMessage` | `MainScene.dialogList` 里启用的 `Button.Text` | 未读 |
| 07th（ひぐらしのなく頃に奉） | `Assets.Scripts.Core.TextWindow.TextController.SetText(4)`，日文槽在前 | 同一调用的说话人参数 | 未读 | 未读 |

选项和回想的隐藏点（写回点）：

| 框架 | 选项文字的组件 | 选项怎么藏、谁来画 | 回想文字的组件 | 回想 |
|---|---|---|---|---|
| Utage | `AdvUguiSelection.text`（uGUI）/ `textMeshPro` → `TextMeshProNovelText.textMeshPro` | 组件透明度 0，按钮和点击区域不动；文字和逐字位置经已有的选项通道交给阅读层画在原位（`hookGlyphExtra` → `OverlayPlacement.extras`，kind 'o'） | `AdvUguiBacklog.text` / `textMeshProLogText`，名字 `characterName` / `textMeshProCharacterName`；全屏回想 `AdvUguiBacklogManager.fullScreenLogText` | Mono 插件按实际字形上报，见下文 |
| Naninovel | `ChoiceHandlerButton` 下的 TextMeshPro 标签（`NaninovelChoices.h` 已在读它的字形框） | 同上，位置用 TextMeshPro 的真实字形框 | `BacklogMessageUI` 下的消息文字和作者文字（由 `SetText` / `SetAuthor` 经事件设置） | IL2CPP 从 ScrollRect 可见区内的 TMP 字形上报回想行 |
| Fungus | `MenuDialog.cachedButtons` 各按钮下的文字 | 未做，本机无样本 | `NarrativeLogMenu.narrativeLogView` 下的文字 | 尚未接入 |

`draw.unityChoiceHide` 默认关闭。启用后，阅读层收到字框和组件隐藏确认才原位画选项。Utage 使用可完整放入标签的一行文字，按实际首选宽度分配字框。Naninovel 使用 TextMeshPro 排出的字框。点击区域由游戏按钮保有。

Naninovel 的 Mono 插件从启用中的 `BacklogMessageUI` 读取 `onMessageChanged` 和 `onAuthorChanged` 绑定的 `set_text` 目标，以及 `_authorLabel`。只处理该行下的文字组件，跳过外部监听目标。已验证托管组件回放，实机未验证。

Utage 的 Mono 插件可通过 `draw.unityBacklog` 接管回想行。它读取上表的正文和作者字段，比较实际字形与标签内容，检查屏幕和矩形裁剪区。全部可见且能完整定位的标签才会交给阅读层。离开可见区或关闭隐藏后恢复原透明度。魔法少女ノ魔女裁判（魔法少女的魔女审判）的 IL2CPP 回想正文通过预制体的 `onMessageChanged` 调用 `NaninovelTMProText.set_text`，作者另在 `_authorLabel` 中，滚动裁剪和停用时机仍未实机验证。

制服カノジョ3（制服女友3）的 Seed 启用 `source.scriptNameLines`。即使游戏库保留旧引擎标记，已绑定的剧本也可将同一文本流末尾的人物名与正文分开。

## 没有种子的游戏

没有种子的 Unity 游戏（含 Utage、Naninovel）走 `core/profiles/engines/unity.cjs` 的 `uncalibrated` 层，`draw.unityLines` 打开。有种子或已校准的游戏不进这一层，行为不变；种子写了 `ext.engineLayout: true` 的除外，它要的就是这一层。

钩子（`native/megulithook/UnityLines.h`）每帧看一次正文所在的文字组件，不改写游戏的字符串：

1. 找组件。先认框架登记的正文组件（`UnityRoles.h`），没有框架时取 MeguLit 已选文本流最近写过日文句子的组件。问句形式的系统提示（「セーブしますか？」）、含有刚读过的句子的回想文字、同一模板的多个组件（列表行、并排选项）都不算正文，留给游戏画。
2. 读字框。TextMeshPro 读 `textInfo.characterInfo`，uGUI 读 `TextGenerator` 的顶点，Utage 读自己的行数据和注音。经画布或相机换算成屏幕像素。读不出、不在屏幕上或超过 1500 字时不藏，游戏照常显示。
3. 藏。CanvasRenderer 透明度和 TMP 透明度设为 0，每帧核对。同位置同文字的影子组件一起藏。关闭隐藏或钩子退出时还原游戏最后设的值。
4. 报。`ToMe_UNITYLINE cells / gone`，格式见 `core/unity-lines.cjs` 文件头。逐字显示等停下来再报，停下以前由游戏画。整句一次写出的组件换到只有一两个字的一句（「私…」）时当场就藏，60 毫秒没有再长就报。同一组件里换行接着写的新句子算下一句，NVL 整页因此逐句对应；滚走的句子离开页面，留下的不重读。

一行一个组件的窗口（逆転裁判123 成歩堂セレクション（逆转裁判123）这一类）：同一个窗口里，和正文组件同类、同字号、同尺寸，正好排在它上方或下方、间距均匀且在 0.8 到 2.5 个字高之间的组件，算同一句的各行（`RowsOf`）。各行按从上到下连成一句，中间换行，每个字仍报自己的位置；整页打完才一起藏，任何一行藏不了就都不藏。名牌、选项（带点击件）、尺寸不同的组件不算；自己会折行的组件也不算。Utage、Naninovel 等框架登记的正文组件不走这条。各行物体同名、又总是整页一次写出的游戏，要等到一页里只有一行像台词时才认得出正文。

桥收到 `ToMe_UNITYLINE on` 后，uGUI、TextMeshPro 和 Naninovel 打印机的写回请求一律原样放行。名字框只在用户打开「名字牌也换成 MeguLit 的字」时才藏。

未覆盖：NGUI、FairyGUI、UI Toolkit、`TextMesh` 仍用原来的写回；没有框架的选项按钮由游戏画；实机未验证。原生自测 `native/megulithook/selftest/run-unitylines.cmd`，回放 `validation/unity-uncalibrated.test.cjs`。

## 逐版本表

| 游戏 | 可执行文件 SHA-256 | Unity | 运行时 | 框架 | 正文隐藏 | 名字框 | 选项 | 回想 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 星空鉄道とシロの旅（星空列车与白的旅行） | `515f47e4…c1c9` | 2020.3.12 | IL2CPP x86 | Utage 3，uGUI | `draw.unityUiHide` 控制 CanvasRenderer cull | 默认保留，主动替换时随正文藏 | 阅读层标注 | 未处理 | 12-01、12-03 的实机记录针对旧行为。本次通过原生自测，实机待复测 |
| 制服カノジョ3（制服女友3） | `6ea50577…9faf` | 6000.0.59f2 | Mono x64 | Utage 4，TextMeshPro | 写回透明色，另有 Mono 插件的透明度隐藏 | `draw.unityNameHide`，读码表 `nameTextPro` | 已定位的单行标签原位显示 | Mono 文字组件逐字框 | 待实机 |
| 魔法少女ノ魔女裁判（魔法少女的魔女审判） | `8bccd541…c5be` | 6000.0.48 | IL2CPP x64 | Naninovel（GIGA Creation 定制，`WitchTrialsTextPrinterPanel`） | 打印机钩子写回（`HideNaninovel`） | `draw.unityNameHide`；这部的名字牌由 `AuthorTextBuilder` 自己画，`authorNamePanel` 是否有值待实机 | 已定位且已隐藏的标签原位显示 | 阅读层按 TMP 行显示正文和作者 | 待实机 |
| ひぐらしのなく頃に奉 各章（寒蝉鸣泣之时） | 见 `The Seed/unity/higurashi-hou-*` | 5.x | Mono | 07th `TextController`，独立 TextMeshPro（MeshRenderer） | `hide.textTarget:'unityTmp'`，MeshRenderer 关 | 游戏不画独立名字框 | 未读 | 未读 | 正文此前实机通过（HANDOFF-done #1525）；本次未改这条路径 |
| レイジングループ（Raging Loop） | 按组件结构识别，不认哈希 | 2018.3.10 | Mono | KEMCO 自研 | 未校准层 `draw.kemcoSprites`：TextMesh 顶点透明度藏正文、影子和注音 | 同法藏，原位画 | 同法藏，原位画，点击交还游戏 | 未读 | 见 docs/re-unity-kemco.md |
| 海沙风云 Far Away | `c4d35f7a…1c65` | 2019.4.29 | IL2CPP x64 | Fungus | 写回 | 读码表行按 Fungus 源码写成 | 未处理 | 未读 | 本机无样本，未实机 |
| 月に寄りそう乙女の作法 | `c7375fbb…a16c` | 2020.3.29 | Mono | 自研，uGUI 逐字打字机 | 桥接改为遮盖模式（打字机读回文字，写回会卡死） | 物体名规则 | 未处理 | 未读 | 本机无样本，未实机 |

## 组件族（Mono 插件，`draw.unityComponents`）

Mono 插件（`native/unitytext`）原来只认 TextMeshPro 和 uGUI。`draw.unityComponents` 按 XUnity.AutoTranslator 的组件族再认四种。默认 `[]`，已适配的游戏行为不变。只能由 Seed 或引擎层写明要哪几种。

| 值 | 组件 | 怎么藏 | 字形框 | 读 |
|---|---|---|---|---|
| `ngui` | `UILabel` | `UILabel.OnFill` 的 Harmony 后置：本帧填进去的顶点色透明。NGUI 控件 alpha 为 0 时会丢掉几何，所以不改 alpha | `OnFill` 留下的四边形（阴影、描边的副本在前，取最后 n 个），对 `processedText` 去掉 BBCode | LunaHook `UILabel.set_text`，开了 `ngui` 时这条流只读不写回（`EmbedTextPolicy.UnityPluginHides`），否则写回空白会先把插件要找的那句清掉 |
| `fairygui` | `FairyGUI.TextField`（经 `DisplayObjectInfo.displayObject` 找到） | `DisplayObject.alpha` | `graphics.mesh` 的四边形，相机取 `StageCamera.main` | `UnityEngine.cpp` 的 `TextField.set_text`，只读 |
| `imgui` | `GUI.Label(Rect, GUIContent, GUIStyle)`（`GUILayout.Label` 也走这里） | Harmony 前置：一帧里画出这句的重绘调用中取文字最短的那一次（不是包含整段回想的日志），下一帧只把这一次改用空内容；布局和输入事件不动，游戏自己的 `GUIContent` 不动 | `GUIStyle.GetCursorPixelPosition` 逐字 | 没有专门入口，靠钩子已读到的句子匹配 |
| `utage` | `Utage.UguiNovelText`（本来就是 uGUI，照旧藏 CanvasRenderer） | 不变 | 换成 `UguiNovelTextGenerator.LineDataList` 里每个字的顶点。打字机没走到的字不报，注音不报 | 不变 |

- 认组件：只认钩子读到的那一句。TextMeshPro / uGUI 里有这句时，照旧由它们处理。没有时才在组件族里找包含这句、文字最短的组件。没有钩子句子时不认。
- 生命周期：一次只按住一个组件。组件被销毁就直接丢开，不还值；停用、换句、换组件时先还值再放手。
- 重复赋值：按住期间游戏又设了新值（淡入、按句换色、淡出到 0），就把这个值当作游戏的最新值，再设回透明。插件自己的「透明」是 1/65536（8 位颜色里就是 0），游戏设的 0 和它分得开，放手时还给游戏的是 0。同一句重复设置、打字机逐字增长都算同一行。IMGUI 每帧都会重画，同样算同一行。
- 恢复：还给游戏最后设的值。时机有四种：隐藏关掉、断开连接、换组件、插件卸载。NGUI 改用 `MarkAsChanged` 让它重新填一遍。卸载时撤掉 Harmony 补丁。
- `ngui`、`imgui` 需要 BepInEx 带的 HarmonyX。Unity 5.2 的引导加载（寒蝉）没有 HarmonyX，状态行会报 `unavailable`。
- 不认 `UnityEngine.TextMesh`：它的网格在引擎内部，没有 `MeshFilter`，拿不到字形框，只能藏不能原位画。要做得先按 `Font.GetCharacterInfo` 和 TextMesh 的排版参数自己算字形框，并有样本验证。
- 只对 Mono 插件生效。IL2CPP 游戏写了 `fairygui` 只会多读一条 FairyGUI 的句子，不会藏。
- 选择、按住、重复赋值、还原、NGUI 填充、IMGUI 只藏一次和 Utage 字形由 `validation/unity-components.test.cjs` 编进一个桩 UnityEngine 跑真代码验证。
- 实机情况：本机样本里没有用 NGUI、FairyGUI、IMGUI 画对话的游戏，这三种都没在游戏里验证过。Utage 的 uGUI 小说文字找到一个 Mono 样本（ノベじゃむ2017 出展作），隐藏桌面里画面取不到、进不了正文，逐字字形和隐藏仍待实机。

## 键

| 键 | 默认 | 作用 |
|---|---|---|
| `draw.unityLines` | false | 按文字组件读字框并在渲染层隐藏正文，不写回；打开后 `draw.unityUiHide` 不生效 |
| `draw.unityUiHide` | false | uGUI 对话行改为渲染层隐藏，不写回 |
| `draw.unityNameHide` | false | 用户主动替换时，随同一窗口的正文隐藏名字框 |
| `draw.unityChoiceHide` | false | 已定位的 Utage / Naninovel 选项交给阅读层 |
| `draw.unityBacklog` | false | Utage Mono、Naninovel Mono 和 IL2CPP 回想中完整可定位的标签交给阅读层 |
| `draw.unityComponents` | [] | Mono 插件另认的组件族：`ngui`、`fairygui`、`imgui`、`utage`（见「组件族」） |
| `draw.roles` | false；Utage 引擎层 true | 上报名字、选项、按钮的角色 |
| `draw.engineTable` | null | 版本层：Naninovel 的命名空间、菜单调用点等 |
| `hide.legacyUnityDialogue` | Unity 引擎层 true | 07th `TextController` 的旧版 TextMeshPro |

## 参考

- LunaHook Unity 引擎（GPL-3.0，本仓库 `vendor/source/lunahoook-adapted`）：setter 钩子和写回。
- XUnity.AutoTranslator v5.6.4（MIT）：组件族的划分、按组件保存状态、重复赋值和还原的做法，以及各框架的类名和成员名。没有复制代码。
- Fungus（MIT）：`SayDialog`、`MenuDialog`、`Writer`、`NarrativeLogMenu` 的字段名和方法名，没有复制代码。
- Utage、Naninovel 是商业闭源资产：类名、字段名和方法名取自本机游戏自带的元数据（Mono 程序集的元数据、IL2CPP 的 global-metadata），只记名字。
