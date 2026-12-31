# RPG Maker MV / MZ 内嵌读码表（2026-12-08）

目标（店主 2026-12-08）：对话框里不出现任何游戏原文，名字、正文、选项、回想都只显示 MeguLit 写进去的文字。

RPG Maker MV / MZ 是 NW.js 里的一块画布，所有字都经 `Bitmap.prototype.drawText` 画到窗口的 contents 位图上。MeguLit 用网页路线（`core/text-paths-web.cjs`）以 DevTools 协议连进游戏页面，注入 `core/text-paths-rpgm.cjs` 的页面脚本；游戏文件、存档一概不写。

MV 自带的 NW.js 0.29 没有 DevTools 服务，加了 `--remote-debugging-port` 也不开端口（`nw.dll` 里没有 `DevTools listening on` 这句）。这种运行库改走 `core/nw-link.cjs`：从同一磁盘的 `MeguLit-Shadow` 影子目录启动（文件夹是联接，文件是硬链接），只有影子目录里的 `package.json` 多一个 NW.js 自带的 `inject_js_start` 字段。那个脚本比游戏脚本先跑，用本次启动的口令连回本机端口，页面脚本和之后的流程与有端口时相同；连接断开就把原文还给游戏。`package.json` 的 `name` 不变，所以配置目录和网页存储还是原来的；存档经联接写回游戏自己的 `www/save`。主页放在程序旁边、又还没有 `save` 文件夹的游戏不走这条路，免得存档落进影子目录。游戏所在的盘建不了影子目录时（挂载的光盘镜像不能写，exFAT 不支持硬链接），影子目录放到 MeguLit 自己的 `data/nw-shadow`（管理员模式且安装目录已锁定时是 `cache/nw-shadow`）：程序旁边的文件复制一份，子文件夹仍是联接。网络盘的文件夹联接不通，照旧从原位置普通启动。

## 按版本

| 引擎版本 / 签名 | 文本入口 | 正文 | 名字 | 选项 | 回想 / backlog | 隐藏方式 | 清页时机 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| MV 1.x（`www/js/rpg_core.js`，`Utils.RPGMAKER_NAME==='MV'`） | `Window_Message.startMessage`（`$gameMessage.allText()` 转义后进 `_textState`），逐字 `processNormalCharacter` → `contents.drawText` | `Window_Message` 的 contents，逐字框按 `measureTextWidth` 算 | 标准 MV 没有名字窗；名字写在正文里随正文隐藏。插件名字窗（YEP_MessageCore 等）类名同为 `Window_NameBox`，按名字处理 | `Window_ChoiceList`（是 `Window_Message` 的子窗口，场景里挂在 WindowLayer）；插件子窗口（TKM_ChoiceList 每项一个 `Window_TKMChoice`）按子窗口处理 | `draw.rpgmBacklog` 接管 Lunatlazur_BackLog 的 `Window_BackLog`，其他插件保持原样 | 正文：`draw.roles` + 用户隐藏原文时扣下 fillText/strokeText（可原样重放）。名字、选项：`draw.webUiHide` 时同样扣下字形，逐字框上报 `hidden=1`，阅读层原位画（下文） | `startMessage` / `newPage` / `terminateMessage`；名字、选项窗关上或离开场景时发空快照 | 七天，与陌生JK的密室生活（セヴンデイズ 見知らぬJKと密室生活，MV 1.6.2 + TKM_ChoiceList，汉化数据）：无头页面验证 | 名字/选项：静态 + 无头页面验证完成，**未做完整 app 实机** |
| MZ 1.x（`js/rmmz_core.js`，`Utils.RPGMAKER_NAME==='MZ'`） | 同上；`processCharacter` 攒成一段，`flushTextState` 一次 `contents.drawText` | 同上（整段画，逐字框按前缀宽度切） | `Window_NameBox`（`Scene_Message.createNameBoxWindow`，`refresh` → `drawTextEx`） | `Window_ChoiceList.drawItem` → `drawTextEx(commandName, itemLineRect)` | 标准 MZ 没有；插件自画，同 MV | 同上 | 同上 | 旧夜今宵譚 -Trace tag-（MZ 1.10.0，日文原版）：无头页面验证，名字框、正文、选项框里没有原文，关隐藏后原样画回 | 同上 |

## 名字和选项的原位显示

1. 谁在画：包装 `Window_Base.prototype.drawTextEx` / `drawText`，调用期间记下当前窗口（`S.owner`）。名字窗（`Window_NameBox`）、选项窗（`Window_ChoiceList`，以及它的子窗口）画到自己 contents 上的每次 `drawText` 是一条记录（run），带逐字框。
2. 第一帧就不露：用户隐藏原文时，这些 run 的 `fillText` / `strokeText` 被换成空函数，参数和画笔设置留着；窗口框、光标高亮、点击区都还是游戏自己的。关掉隐藏时按原来的画笔重放，和游戏自己画的一样（回归测试对比字形）。隐藏打开时名字或选项已经画出来了：调用窗口自己的 `refresh()` 重画一遍（此时已隐藏）。
3. 只算画在位图里的字：MV 的 `textWidthEx` 用在 contents 下面画一遍的办法量宽度，这种字不算。
4. 上报：每 250 ms 和每次画完（等两帧渲染后，窗口刚移动时变换才是新的）扫一次场景，名字一项、每个选项一项，`role=name|choice`、`hidden=1`、逐字框（画布 → 设备像素）。插件把选项主窗口 contents 设透明、字画在子窗口里（TKM）时按子窗口在屏幕上的顺序出项，选中项按主窗口当前 index 的矩形判断。
5. 内核：`core/web-ui-text.cjs` 把 `hidden=1` 的名字 / 选项记录放进 `state.hookGlyphExtras`（字形层名字、选项已经在用的同一个通道，`kind n|o`，面 `m<sw>x<sh>` 即页面本身），`OverlayPlacement.extras` → 阅读层 `textPlaceExtra`（按正文的样式画）和选项叠层（每项下面注音和译文）。游戏自己画着的（`hidden=0`）照旧走 art-text 在旁边注释。

## 回想插件的读取点

只认当前场景的 `_backLogWindow`，并核对 `Window_BackLog` 类和 `drawRows`、`refresh` 方法。按实际位图上的字形坐标分行，沿用 `role=log`。滚动刷新更换位图后丢弃旧记录，定位失败或关闭权限时在当前位图重放原字形

| 插件 | 记录点 | 画字点（窗口类） | 核对情况 |
|---|---|---|---|
| Lunatlazur_BackLog | `Window_Message.startMessage` 后把 `_textState.text` 按可见行数切段，连同名字窗 `_nameWindow._text` 推进 `BackLogManager.pushRow`；`terminateMessage` 清 busy | `Window_BackLog extends Window_Base`（全屏 `Graphics.width × height`），`refresh` → `drawRows(offset)` → 每段 `drawTextEx(row.text, x, y)`，名字另画在左侧 | 七天，与陌生JK的密室生活 的插件源码逐行核对 |
| Mano_Backlog、TextLog、NRP_MessageLog 等 | 推测同样在 `Window_Message` 的开始 / 结束处记录 | 推测各自的 `Window_Base` 子类 + `drawTextEx` | **未核对**：本机没有样本，拿到实物后补进本表 |

## 开关

- 开启隐藏原文后，`draw.webNameHide` 控制名字，`draw.webChoiceHide` 控制选项，均默认关闭。名字还需打开「名字牌也换成 MeguLit 的字」
- 旧配置同时启用 `draw.roles` 和 `draw.webUiHide` 时保留两项权限。首次单独改动其中一项时，另一项保留原值
- `draw.roles` 控制正文。单独启用名字、选项或 `draw.rpgmBacklog` 不会接管正文。回想默认关闭
- `draw.rpgmMessageOnly` 开启后，`draw.roles` 只读正文、名字和选项，标题、菜单、帮助和插件自己的界面不上报，保持游戏原样。默认关闭
- 没有 Seed 的游戏走引擎文件的 `uncalibrated` 块：`source.textPath`、`draw.roles`、`draw.webChoiceHide`、`draw.webNameHide`、`draw.rpgmMessageOnly` 打开，台词取自页面
- 带选项（或数字、物品输入）的对话不会停在 `startPause`，`onEndOfText` 直接进 `startInput`。这句话在 `startInput` 时上报

## 没做的

- 其他回想插件未验证
- 菜单、标题、存读档界面不是对话框，保持游戏原文 + 旁边注释。
- 完整 app 实机（游戏进程 + MeguLit 阅读层）排在全机游戏锁后面。
