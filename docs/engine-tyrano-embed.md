# TyranoScript 内嵌读码表（2026-12-08）

目标（店主 2026-12-08）：对话框里不出现任何游戏原文，名字、正文、选项、回想都只显示 MeguLit 写进去的文字。

TyranoScript 在 NW.js（V4 及以前）或 Electron（V5）里用 DOM 排字。MeguLit 用网页路线（`core/text-paths-web.cjs`）以 DevTools 协议连进游戏页面，注入 `PAGE_SCRIPT`；游戏文件、存档一概不写。读剧本（离线、配对、翻译）是另一条路：`services/original-engines/tyrano.cjs`。

## 按版本

| 引擎版本 / 签名 | 文本入口 | 正文 | 名字 | 选项 | 回想 / backlog | 隐藏方式 | 清页时机 | 已验证游戏 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| V5（`tyrano.plugin.kag.version` 500 起，Electron：`resources/app.asar`，UA 含 `TyranoErectron`） | `kag.tag.text.start` → `showMessage` 预建逐字 span（`.char`，描边 / 阴影另有 `.stroke` `.fill` `.dummy` 副本），`addOneChar` 逐个显示；`stat.is_adding_text` 为打字中 | `kag.getMessageInnerLayer()`（当前消息层的 `.message_inner`），逐字框 `Range.getClientRects` | `kag.chara.getCharaNameArea()`（默认 `.chara_name_area`，`#名前` / `chara_ptext` 写入） | `glink` 生成的 `.glink_button`（带 `data-event-tag="glink"`；指定图片时为 `.button_graphic`，文字仍在里面） | `[showlog]` / 菜单「Log」：`kag.menu.displayLog` 把 `stat.log` 排进菜单层 `.log_body`（`tyrano/html/backlog.html`）。**未做**：共用回想通道出来前不在源头隐藏 | 正文：数据属性 + 一条 CSS 规则把字设透明（排版、打字、点击等待都是游戏的）。名字、选项：`draw.webUiHide` 时 `<html data-megulit-uihide>` 上的同一类规则，元素插入的那一帧就透明；阅读层原位画 | 第一个可见字换了 = 换句；消息层清空 / 断开发空记录；菜单层打开时撤下正文和名字 / 选项 | 塩味の夢の中（餅学研究会，V5 / Electron 7.1.2，日文原版）：无头页面验证，名字「汐見 寧央」和选项「汐見くん……？」游戏里不显示，阅读层收到原位框，关隐藏后原样回来 | 名字/选项：静态 + 无头页面验证完成，**未做完整 app 实机** |
| V4 及以前（NW.js：`package.nw` / exe 尾部 zip，`nw.dll`） | 同上（`kag.tag.text`、`showMessage`） | 同上 | 同上 | 同上 | 同上（`displayLog`） | 同上 | 同上 | SweetDolls（V5 NW.js 版，见 engine-tyrano/sweetdolls-hidden-20261122.md，正文隐藏） | 名字/选项：只有回归测试，**未实机** |

## 名字、选项怎么不露原文（`draw.webUiHide`）

1. `uiHiding()` = 用户隐藏原文 + `draw.roles` + `draw.webUiHide`（嵌入模式不算）。
2. 成立时 `<html>` 挂 `data-megulit-uihide`，样式里一条规则让 `.chara_name_area` 和 `.glink_button` 及其子元素的 `color` / `-webkit-text-fill-color` / 阴影 / 描边都透明。名字区、按钮的背景图、位置、点击都是游戏的；元素一插进来就是透明的，不等扫描。
3. 正文消息层里套着名字区或选项时（`mixed`），原来为了不把它们一起藏掉就不藏正文；名字、选项也藏时这一限制取消。
4. 上报：DOM 一变（40 ms 合并）和每 300 ms 扫一次，名字一项、每个选项一项，`role=name|choice`、`hidden=1`（计算后的颜色确实透明才算）、逐字框。
5. 内核：`core/web-ui-text.cjs`（RPG Maker 同一个）把隐藏的名字 / 选项放进 `state.hookGlyphExtras`，经 `OverlayPlacement.extras` 到阅读层原位画（`textPlaceExtra`，正文样式）和选项叠层（每项下注音和译文）。

## 开关

- 名字只跟用户开关「设置 → 游戏中 → 读取与显示 → 名字牌也换成 MeguLit 的字」（内核 `core/name-plate.cjs`，网页路线收到 `cfg.names`）：关着时名字照游戏原样画、旁边注释；选项只跟 `draw.webUiHide`。

- `draw.roles`（Tyrano 引擎层默认关，`core/profiles/engines/tyrano.cjs`）+ `draw.webUiHide`（默认关）。都关 = 原行为。

## 没做的

- 回想（`.log_body`）：等共用回想通道（`docs/hide-layers.md`），之前不在源头隐藏。
- `[button]` 图片按钮上的文字（`.tyrano_button_text`）、菜单：不是对话框，保持游戏原文 + 旁注。
- 完整 app 实机排在全机游戏锁后面。
