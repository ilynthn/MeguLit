# Artemis：逐句消息窗口（范例）

这是「从已解码剧本读窗口」的做法范例，配合 [script-layout.md](script-layout.md) 的逐句接口（`Line.layout`）。

## 原则

窗口位置、尺寸、字号都写在游戏自己的代码里。不要在运行时测框，也不要用一次测好的固定框。先找到正文窗口真正被移动的那段代码，从游戏文件里读出数字，再在剧本里重放决定窗口的状态。读不到确定的数字就不给 layout，阅读层保持原有排版。

## ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）的实际链路（IET ADV 库）

1. 场景脚本 `scenario/*.iet` 没有「换框」标签。每页是 `[speaker_change_pf name chrdef]` + 若干 `[maintxt_print2 text]` + `[batch_pf]`。
2. `system/adv_macro_pf.iet` 的 `*speaker_change_pf` 按说话人的站位标志（`位置＿<名字>`）调用 `[txtwin_pos x y]`：LEFT 220、CENTER 120、RIGHT 40，y 352。MD_、HI_ 前缀与对应基本位相同。站位标志由 `*chara_app_pf` 按 `place` 设置，`*chara_app_pf` 本身也按登场位置调用 `txtwin_pos`。宏体开头有一个提前 `[return]`（小说模式），截取宏体要到下一个 `*标签` 为止。
3. `system/adv_talk_msg.lua` 的 `AD_AdvMainWinFrame01`（WIN_NOML，普通对白窗）里：
   - 框左上 = `txtwin.{x,y} × 4/3`，y 再 `+27`
   - 正文层在框内偏移 `(62, 45)`
   - 框宽 `AD_MAIN_WIN_FRAME_W = 939`，正文宽按两侧对称取 `939 − 2×62`
4. 画布宽高取自 `system.ini`。正文字号和行距由 #1916 的 `core/artemis-dialogue-metrics.cjs` 从 `AD_AdvMainWinFontInit` 读取。
5. `S_Batch.txtwin.x` 每批重置为 −1，表示「不改」。所以说话人没有站位记录时，窗口留在上一个位置，重放时同样沿用。
6. 旁白走另一种窗口类型（WIN_JINO），不在这条规则里，不给 layout。

代码：
- `core/artemis-window.cjs`：从游戏文件或 PFS 读上面的数字。任何一项不是字面量，或 MD_/HI_ 与基本位不一致，就返回 null。
- `services/original-engines/scenes.cjs` 的 `parseIet(text, window)`：逐页重放站位，输出 `layouts`。

实机核对（1280×720）：罗伯特（RIGHT）正文 x=115，实测 117；马可（LEFT）x=355，实测框从 330 起，加 62 的正文偏移后吻合。

## 其他 Artemis 游戏怎么套

- 先在 `system/` 里找出移动正文窗口的宏或 Lua：搜 `txtwin`、`lyprop`、`chgmsg` 的 left/top，以及 `S_Mode.txtwin`。
- 换框的触发可能是说话人站位、场景模式或显式标签。只重放能从剧本静态确定的状态。依赖存档里的跨场景状态时，场景开头没有证据就不给 layout。
- 数字一律从游戏文件读，不写进 seed。seed 只登记这部游戏特有、代码里读不出的东西。
