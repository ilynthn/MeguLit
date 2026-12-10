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
| KEMCO（レイジングループ） | `Message.Mes(string,bool)`，逐字 `TextMesh` 精灵 | `MainScene.nameMessage` | `MainScene.dialogList` 的 `Button.Text` | 未读 |
| 07th（ひぐらしのなく頃に奉） | `Assets.Scripts.Core.TextWindow.TextController.SetText(4)`，日文槽在前 | 同一调用的说话人参数 | 未读 | 未读 |

选项和回想的隐藏点（写回点）：

| 框架 | 选项文字的组件 | 选项怎么藏、谁来画 | 回想文字的组件 | 回想 |
|---|---|---|---|---|
| Utage | `AdvUguiSelection.text`（uGUI）/ `textMeshPro` → `TextMeshProNovelText.textMeshPro` | 组件透明度 0，按钮和点击区域不动；文字和逐字位置经已有的选项通道交给阅读层画在原位（`hookGlyphExtra` → `OverlayPlacement.extras`，kind 'o'） | `AdvUguiBacklog.text` / `textMeshProLogText`，名字 `characterName` / `textMeshProCharacterName`；全屏回想 `AdvUguiBacklogManager.fullScreenLogText` | 等共用的回想通道，在那之前不在源头隐藏 |
| Naninovel | `ChoiceHandlerButton` 下的 TextMeshPro 标签（`NaninovelChoices.h` 已在读它的字形框） | 同上，位置用 TextMeshPro 的真实字形框 | `BacklogMessageUI` 下的消息文字和作者文字（由 `SetText` / `SetAuthor` 经事件设置） | 同上 |
| Fungus | `MenuDialog.cachedButtons` 各按钮下的文字 | 未做，本机无样本 | `NarrativeLogMenu.narrativeLogView` 下的文字 | 同上 |

选项这一步在后续 PR 里做（分支 `t3/unity-choice-embed`）：原位通道的逐字框入口由 Artemis 的 #2018 提供，等它合并后再开。在那之前选项维持现状：由阅读层在游戏的选项旁加注音和译文，游戏自己画选项文字。回想由游戏自己画（Naninovel 的回想面板打开时阅读层收起）。

## 逐版本表

| 游戏 | 可执行文件 SHA-256 | Unity | 运行时 | 框架 | 正文隐藏 | 名字框 | 选项 | 回想 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| 星空鉄道とシロの旅（星空列车与白的旅行） | `515f47e4…c1c9` | 2020.3.12 | IL2CPP x86 | Utage 3，uGUI | `draw.unityUiHide`：CanvasRenderer cull | 随正文一起藏（同一模块） | 阅读层标注 | 未处理 | 正文与名字此前实机通过（`Il2cppUiHide.h` 里 12-01、12-03 的记录）；本次改动后待复测 |
| 制服カノジョ3 | `6ea50577…9faf` | 6000.0.59f2 | Mono x64 | Utage 4，TextMeshPro | 写回透明色，另有 Mono 插件的透明度隐藏 | `draw.unityNameHide`，读码表 `nameTextPro` | 阅读层标注 | 未处理 | 待实机 |
| 魔法少女ノ魔女裁判（魔法少女的魔女审判） | `8bccd541…c5be` | 6000.0.48 | IL2CPP x64 | Naninovel（GIGA Creation 定制，`WitchTrialsTextPrinterPanel`） | 打印机钩子写回（`HideNaninovel`） | `draw.unityNameHide`；这部的名字牌由 `AuthorTextBuilder` 自己画，`authorNamePanel` 是否有值待实机 | `NaninovelChoices` 屏幕框 + 阅读层标注 | 回想打开时阅读层收起 | 待实机 |
| ひぐらしのなく頃に奉 各章（寒蝉鸣泣之时） | 见 `The Seed/unity/higurashi-hou-*` | 5.x | Mono | 07th `TextController`，独立 TextMeshPro（MeshRenderer） | `hide.textTarget:'unityTmp'`，MeshRenderer 关 | 游戏不画独立名字框 | 未读 | 未读 | 正文此前实机通过（HANDOFF-done #1525）；本次未改这条路径 |
| レイジングループ（Raging Loop） | 原版 Assembly-CSharp `c4d74235…7314` | 2018.3.10 | Mono | KEMCO 自研 | 只读诊断（`draw.kemcoSprites`） | 未处理 | 未处理 | 未读 | 静态，未实机 |
| 海沙风云 Far Away | `c4d35f7a…1c65` | 2019.4.29 | IL2CPP x64 | Fungus | 写回 | 读码表行按 Fungus 源码写成 | 未处理 | 未读 | 本机无样本，未实机 |
| 月に寄りそう乙女の作法 | `c7375fbb…a16c` | 2020.3.29 | Mono | 自研，uGUI 逐字打字机 | 桥接改为遮盖模式（打字机读回文字，写回会卡死） | 物体名规则 | 未处理 | 未读 | 本机无样本，未实机 |

## 键

| 键 | 默认 | 作用 |
|---|---|---|
| `draw.unityUiHide` | false | uGUI 对话行改为渲染层隐藏，不写回 |
| `draw.unityNameHide` | false | 对话行被写回时，同一窗口的名字框不画 |
| `draw.roles` | false；Utage 引擎层 true | 上报名字、选项、按钮的角色 |
| `draw.engineTable` | null | 版本层：Naninovel 的命名空间、菜单调用点等 |
| `hide.legacyUnityDialogue` | Unity 引擎层 true | 07th `TextController` 的旧版 TextMeshPro |

## 参考

- LunaHook Unity 引擎（GPL-3.0，本仓库 `preserved/source/lunahoook-adapted`）：setter 钩子和写回。
- Fungus（MIT）：`SayDialog`、`MenuDialog`、`Writer`、`NarrativeLogMenu` 的字段名和方法名，没有复制代码。
- Utage、Naninovel 是商业闭源资产：类名、字段名和方法名取自本机游戏自带的元数据（Mono 程序集的元数据、IL2CPP 的 global-metadata），只记名字。
