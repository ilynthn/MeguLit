# RPG Maker MV / MZ 内嵌读码表（2026-12-08）

目标（店主 2026-12-08）：对话框里不出现任何游戏原文，名字、正文、选项、回想都只显示 MeguLit 写进去的文字。

RPG Maker MV / MZ 是 NW.js 里的一块画布，所有字都经 `Bitmap.prototype.drawText` 画到窗口的 contents 位图上。MeguLit 用网页路线（`core/text-paths-web.cjs`）以 DevTools 协议连进游戏页面，注入 `core/text-paths-rpgm.cjs` 的页面脚本；游戏文件、存档一概不写。

## 按版本

| 引擎版本 / 签名 | 文本入口 | 正文 | 名字 | 选项 | 回想 / backlog | 隐藏方式 | 清页时机 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| MV 1.x（`www/js/rpg_core.js`，`Utils.RPGMAKER_NAME==='MV'`） | `Window_Message.startMessage`（`$gameMessage.allText()` 转义后进 `_textState`），逐字 `processNormalCharacter` → `contents.drawText` | `Window_Message` 的 contents，逐字框按 `measureTextWidth` 算 | 标准 MV 没有名字窗；名字写在正文里随正文隐藏。插件名字窗（YEP_MessageCore 等）类名同为 `Window_NameBox`，按名字处理 | `Window_ChoiceList`（是 `Window_Message` 的子窗口，场景里挂在 WindowLayer）；插件子窗口（TKM_ChoiceList 每项一个 `Window_TKMChoice`）按子窗口处理 | 插件自画（Lunatlazur_BackLog 的 `Window_BackLog`）。**未做**：共用回想通道出来前不在源头隐藏 | 正文：`draw.roles` + 用户隐藏原文时扣下 fillText/strokeText（可原样重放）。名字、选项：`draw.webUiHide` 时同样扣下字形，逐字框上报 `hidden=1`，阅读层原位画（下文） | `startMessage` / `newPage` / `terminateMessage`；名字、选项窗关上或离开场景时发空快照 | 七天，与陌生JK的密室生活（セヴンデイズ 見知らぬJKと密室生活，MV 1.6.2 + TKM_ChoiceList，汉化数据）：无头页面验证 | 名字/选项：静态 + 无头页面验证完成，**未做完整 app 实机** |
| MZ 1.x（`js/rmmz_core.js`，`Utils.RPGMAKER_NAME==='MZ'`） | 同上；`processCharacter` 攒成一段，`flushTextState` 一次 `contents.drawText` | 同上（整段画，逐字框按前缀宽度切） | `Window_NameBox`（`Scene_Message.createNameBoxWindow`，`refresh` → `drawTextEx`） | `Window_ChoiceList.drawItem` → `drawTextEx(commandName, itemLineRect)` | 标准 MZ 没有；插件自画，同 MV | 同上 | 同上 | 旧夜今宵譚 -Trace tag-（MZ 1.10.0，日文原版）：无头页面验证，名字框、正文、选项框里没有原文，关隐藏后原样画回 | 同上 |

## 名字、选项怎么不露原文（`draw.webUiHide`）

1. 谁在画：包装 `Window_Base.prototype.drawTextEx` / `drawText`，调用期间记下当前窗口（`S.owner`）。名字窗（`Window_NameBox`）、选项窗（`Window_ChoiceList`，以及它的子窗口）画到自己 contents 上的每次 `drawText` 是一条记录（run），带逐字框。
2. 第一帧就不露：用户隐藏原文时，这些 run 的 `fillText` / `strokeText` 被换成空函数，参数和画笔设置留着；窗口框、光标高亮、点击区都还是游戏自己的。关掉隐藏时按原来的画笔重放，和游戏自己画的一样（回归测试对比字形）。隐藏打开时名字或选项已经画出来了：调用窗口自己的 `refresh()` 重画一遍（此时已隐藏）。
3. 只算画在位图里的字：MV 的 `textWidthEx` 用在 contents 下面画一遍的办法量宽度，这种字不算。
4. 上报：每 250 ms 和每次画完（等两帧渲染后，窗口刚移动时变换才是新的）扫一次场景，名字一项、每个选项一项，`role=name|choice`、`hidden=1`、逐字框（画布 → 设备像素）。插件把选项主窗口 contents 设透明、字画在子窗口里（TKM）时按子窗口在屏幕上的顺序出项，选中项按主窗口当前 index 的矩形判断。
5. 内核：`core/web-ui-text.cjs` 把 `hidden=1` 的名字 / 选项记录放进 `state.hookGlyphExtras`（字形层名字、选项已经在用的同一个通道，`kind n|o`，面 `m<sw>x<sh>` 即页面本身），`OverlayPlacement.extras` → 阅读层 `textPlaceExtra`（按正文的样式画）和选项叠层（每项下面注音和译文）。游戏自己画着的（`hidden=0`）照旧走 art-text 在旁边注释。

## 回想 / backlog 插件的读取点（未接，等共用回想通道）

标准 MV / MZ 没有回想，都是插件自己做的。它们的共同点：记录在 `Window_Message` 的开始 / 结束处（`startMessage` / `terminateMessage` 包装），画在一个 `Window_Base` 子类上，画字走 `drawTextEx` → `contents.drawText`。所以本 PR 的「谁在画」账本（`S.owner` + 每次 `drawText` 一条带逐字框的记录）可以原样覆盖回想窗口，只差回想该交给阅读层的哪个通道（统筹规则：通道出来前不在源头隐藏）。

| 插件 | 记录点 | 画字点（窗口类） | 核对情况 |
|---|---|---|---|
| Lunatlazur_BackLog | `Window_Message.startMessage` 后把 `_textState.text` 按可见行数切段，连同名字窗 `_nameWindow._text` 推进 `BackLogManager.pushRow`；`terminateMessage` 清 busy | `Window_BackLog extends Window_Base`（全屏 `Graphics.width × height`），`refresh` → `drawRows(offset)` → 每段 `drawTextEx(row.text, x, y)`，名字另画在左侧 | 七天，与陌生JK的密室生活 的插件源码逐行核对 |
| Mano_Backlog、TextLog、NRP_MessageLog 等 | 推测同样在 `Window_Message` 的开始 / 结束处记录 | 推测各自的 `Window_Base` 子类 + `drawTextEx` | **未核对**：本机没有样本，拿到实物后补进本表 |

接通道时：把回想窗口的类（或「全屏、由 `Scene_*` 推入、内容是历史台词」这一形状）加入 `uiRoot` 的角色表，扣字形和上报沿用本 PR 的写法，上报的角色按共用通道定（Siglus 会话的第一版，见 `docs/hide-layers.md`）。

## 开关

- 名字只跟用户开关「设置 → 游戏中 → 读取与显示 → 名字牌也换成 MeguLit 的字」（内核 `core/name-plate.cjs`，网页路线收到 `cfg.names`）：关着时名字照游戏原样画、旁边注释；选项只跟 `draw.webUiHide`。

- `draw.roles`：RPG Maker 页面脚本装包装的前提（引擎层默认关，`core/profiles/engines/rpgmaker.cjs`）
- `draw.webUiHide`（新，默认关）：名字、选项随正文隐藏并由阅读层原位画
- 两个都关 = 原行为。

## 没做的

- 回想 / backlog（插件各自画）：等 Siglus 会话的共用回想通道（`docs/hide-layers.md`），之前不在源头隐藏。
- 菜单、标题、存读档界面不是对话框，保持游戏原文 + 旁边注释。
- 完整 app 实机（游戏进程 + MeguLit 阅读层）排在全机游戏锁后面。
