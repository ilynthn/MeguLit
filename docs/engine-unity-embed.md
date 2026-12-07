# Unity 内嵌读码表

Unity 游戏的对话框文字都经过文字组件的 setter，MeguLit 在 setter 上读原文、把原文藏掉，阅读层在原位置画自己的文字。这份表按框架记录：正文、名字、选项、回想各自从哪个入口读，藏在哪里，什么时候清，哪些游戏实机验证过。改 Unity 的内嵌先查这张表，做完把结果写回这张表。

相关文档：[隐藏分层](hide-layers.md)、[画字协议](engine-draw-protocol.md)、[差分分层](diff-layers.md)、[KEMCO 消息组件](re-unity-kemco.md)、[IL2CPP 插件来源路径](engine-unity-il2cpp-play.md)。

## 通用入口（所有框架、所有版本）

`native/megulithook/UnityEngine.cpp` 按名字找方法，Mono 用 JIT 后的地址，IL2CPP 用 il2cpp API，不依赖地址和版本。

| 入口 | 组件 | 读 | 藏 |
|---|---|---|---|
| `TMPro.TMP_Text.set_text`、`TextMeshPro.set_text`、`TextMeshProUGUI.SetText(2)` | TextMeshPro | 第 2 个参数（C# 字符串） | 写回：整句包一层全透明颜色 `<color=#01010100>`（`EmbedTextPolicy.UnityVeil`），游戏读回去的仍是自己的字 |
| `UnityEngine.UI.Text.set_text` | uGUI Text | 同上 | 同上；`draw.unityUiHide` 打开时改为 CanvasRenderer 透明度 0（剥掉透明度调用的构建改用 cull），不动文字 |
| `UIElements.TextElement.set_text`、`TextField.set_value`、`GUIText.set_text`、`TextMesh.set_text`、NGUI `UILabel.set_text` | 其他文字组件 | 同上 | 写回 |
| `System.String` 的 `Replace` / `Substring` / `IndexOf` 等 | 无组件 | 兜底流 | 只读 |

- 桥接（`native/HookBridge.cs`）只对选中的那一个流写回，名字流和别的流不写。
- 组件指针取方法的第 1 个参数（x64 是 rcx，x86 是第一个栈参数），两种运行时相同。
- 清页：setter 收到空串或只有空白和标签的串。

## 名字框

游戏原文被藏住时，阅读层在自己那一行上方画说话人名牌（`core/hook-native.cjs speakerPlate`，Unity 没有声明 `hide.nameChannel`）。游戏自己的名字框如果还画着，原文名字就在对话框里又出现一次。

`draw.unityNameHide`（内核默认关）打开后，控制文件带 `unityNameHide=1`，`native/megulithook/Il2cppUiHide.h` 在对话行被写回时让同一个消息窗口的名字框不画：

- TextMeshPro 名字框改 `TMP_Text.alpha`。名字用了后备字体时由子网格画，只改 CanvasRenderer 会漏。
- uGUI 名字框改 CanvasRenderer 透明度（或 cull）。
- 每帧在 `CanvasUpdateRegistry.PerformUpdate` 里保持；游戏给名字设新颜色不会让它露出来，还原时还给游戏最后设的值。
- 还原时机：隐藏关掉、桥接断开、卸钩子；桥接放行的一行（快进连发、读不出的行）由游戏自己画，名字框跟着回来。
- 游戏在 setter 里把桥接写回的空白或透明串再设一遍，不算新的一行。

哪个组件是名字框，先查框架读码表，查不到用物体名规则（文字所在物体或往上两级叫 name / speaker / author，且和对话行同在一个窗口）。框架自己的名字字段有值时，只藏那个字段指向的组件。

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
| KEMCO（レイジングループ） | `Message.Mes(string,bool)`，逐字 `TextMesh` 精灵 | `MainScene.nameMessage` | `MainScene.dialogList` 的 `Button.Text` | 未读 |
| 07th（ひぐらしのなく頃に奉） | `Assets.Scripts.Core.TextWindow.TextController.SetText(4)`，日文槽在前 | 同一调用的说话人参数 | 未读 | 未读 |

## 选项

选项文字走已有的选项通道，不另起一套。

| 步骤 | 位置 | 说明 |
|---|---|---|
| 认出选项文字 | `native/megulithook/UnityRoles.h` 角色 Choice | Utage：`AdvUguiSelection.Init(2)` 登记拥有者，`text`（uGUI）或 `textMeshPro`（经 `TextMeshProNovelText`）指向的组件就是这一项的文字。Naninovel 由 `NaninovelChoices.h` 从 `ChoiceHandlerPanel.AddChoiceButton` 读 |
| 上报文字和位置 | `native/megulithook/UnityChoiceText.h`、`Il2cppUiHide.h` 的 Choice 部分 | 文字 setter 里记下选项文字，之后每 80 ms 在画布更新时量位置，沿用 Naninovel 的线格式 `ToMe_NANICHOICE add / box / remove / clear`。位置是估算：文字框、对齐、字号和首选宽度，全角一格、半角半格，经组件变换和画布相机投影到屏幕。不读网格，所以 uGUI 和 TextMeshPro、Mono 和 IL2CPP 是同一份代码 |
| 内核 | `core/naninovel-ui-source.cjs choice()` | 把选项和按钮框交给阅读层的选项叠层，在游戏的选项旁加注音和译文 |
| 游戏里不画 | `Il2cppUiHide.h ChoiceTick` | `draw.unityChoiceHide` 打开且对话流处于隐藏时，选项文字组件透明度 0（TextMeshPro 改文字透明度，uGUI 改 CanvasRenderer）。按钮和点击区域不动。隐藏关掉、选项消失、卸钩子时还原 |
| 阅读层画在原位 | `core/naninovel-ui-source.cjs placeOptions()` | 量到位置且字数对得上的选项，交给名字和选项已经在用的原位通道：`HookNative.glyphExtra` 的 `placed`（逐字框，屏幕像素）→ `OverlayPlacement.extras` → 阅读层 `textPlaceExtra`。选项离开屏幕或位置丢失时发 `gone` |

`placed` 这个入口由 Artemis 的 #2018 提供。它合并之前，`draw.unityChoiceHide` 不要在任何差分里打开，否则游戏里的选项文字藏掉了，阅读层却画不出来。

回想目前不藏。等共用的回想通道定下来再接，在那之前不在源头隐藏回想里的文字。

## 逐版本表

| 游戏 | 可执行文件 SHA-256 | Unity | 运行时 | 框架 | 正文隐藏 | 名字框 | 选项 | 回想 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 星空鉄道とシロの旅（星空列车与白的旅行） | `515f47e4…c1c9` | 2020.3.12 | IL2CPP x86 | Utage 3，uGUI | `draw.unityUiHide`：CanvasRenderer cull | 随正文一起藏（同一模块） | 阅读层标注 | 未处理 | 正文与名字 2026-12-03 实机通过 |
| 制服カノジョ3 | `6ea50577…9faf` | 6000.0.59f2 | Mono x64 | Utage 4，TextMeshPro | 写回透明色，另有 Mono 插件的透明度隐藏 | `draw.unityNameHide`，读码表 `nameTextPro` | 阅读层标注 | 未处理 | 待实机 |
| 魔法少女ノ魔女裁判（魔法少女的魔女审判） | `8bccd541…c5be` | 6000.0.48 | IL2CPP x64 | Naninovel（GIGA Creation 定制，`WitchTrialsTextPrinterPanel`） | 打印机钩子写回（`HideNaninovel`） | `draw.unityNameHide`；这部的名字牌由 `AuthorTextBuilder` 自己画，`authorNamePanel` 是否有值待实机 | `NaninovelChoices` 屏幕框 + 阅读层标注 | 回想打开时阅读层收起 | 待实机 |
| ひぐらしのなく頃に奉 各章（寒蝉鸣泣之时） | 见 `The Seed/unity/higurashi-hou-*` | 5.x | Mono | 07th `TextController`，独立 TextMeshPro（MeshRenderer） | `hide.textTarget:'unityTmp'`，MeshRenderer 关 | 游戏不画独立名字框 | 未读 | 未读 | 正文 2026-12-04 实机通过 |
| レイジングループ（Raging Loop） | 原版 Assembly-CSharp `c4d74235…7314` | 2018.3.10 | Mono | KEMCO 自研 | 只读诊断（`draw.kemcoSprites`） | 未处理 | 未处理 | 未读 | 静态，未实机 |
| 海沙风云 Far Away | `c4d35f7a…1c65` | 2019.4.29 | IL2CPP x64 | Fungus | 写回 | 读码表行按 Fungus 源码写成 | 未处理 | 未读 | 本机无样本，未实机 |
| 月に寄りそう乙女の作法 | `c7375fbb…a16c` | 2020.3.29 | Mono | 自研，uGUI 逐字打字机 | 桥接改为遮盖模式（打字机读回文字，写回会卡死） | 物体名规则 | 未处理 | 未读 | 本机无样本，未实机 |

## 键

| 键 | 默认 | 作用 |
|---|---|---|
| `draw.unityUiHide` | false | uGUI 对话行改为渲染层隐藏，不写回 |
| `draw.unityNameHide` | false | 对话行被写回时，同一窗口的名字框不画 |
| `draw.unityChoiceBoxes` | false | 上报框架选项文字的位置（Utage），游戏画面不变 |
| `draw.unityChoiceHide` | false | 在上一项的基础上，游戏里不画选项文字，由阅读层画在原位 |
| `draw.roles` | false；Utage 引擎层 true | 上报名字、选项、按钮的角色 |
| `draw.engineTable` | null | 版本层：Naninovel 的命名空间、菜单调用点等 |
| `hide.legacyUnityDialogue` | Unity 引擎层 true | 07th `TextController` 的旧版 TextMeshPro |

## 参考

- LunaHook Unity 引擎（GPL-3.0，本仓库 `preserved/source/lunahoook-adapted`）：setter 钩子和写回。
- Fungus（MIT）：`SayDialog`、`MenuDialog`、`Writer`、`NarrativeLogMenu` 的字段名和方法名，没有复制代码。
- Utage、Naninovel 是商业闭源资产：类名、字段名和方法名取自本机游戏自带的元数据（Mono 程序集的元数据、IL2CPP 的 global-metadata），只记名字。
