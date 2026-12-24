# NeXAS 内嵌读码表

NeXAS（GIGA、Entergram 等，32 位）的消息窗怎么画字、没有种子的游戏怎么藏正文并报位置。改 `native/megulithook/NexasBody.h`、`NexasBodySig.h` 之前读。这里只讲文字用 UTF-8 的新版（2024 年起，五个程序核对过，字段位置全部相同）；更早的 Shift_JIS 版没有核对，签名不命中，照旧由游戏自己画。

## 引擎怎么显示一句话

画面上每段文字都是一个 `CString` 对象，一个字一个 `CChar`，建对象时整句排完，打字效果只是逐个放出来。程序带着 C++ 类名（RTTI），按类名就能找到方法表。

| 要找的 | 形状 |
|---|---|
| 方法表 | `.?AVCString@@` → 类型描述 → 对象定位 → 表：[0] 释放、[1] 每帧更新、[2] 画（画布, dx, dy） |
| 画的核对 | 里面有 `cmp byte [对象+1fd],0`、`+206`、字表 `+a0`、偏移 `+1b0` |
| 消息窗的当前句 | `mov eax,[全局]; test eax,eax; je …; cmp byte [eax+1fa],0`，全程序只指向同一个全局 |

`CString`：+28/+2c 位置，+a0/+a4 字表，+10c/110/118/11c 淡入淡出，+9c 等于一个固定的数时正在逐字显示，+154 种类（1、2、200000h 是正文，8 名字，10h 选项，20h 回想，其余是界面），+1fd、+206 不画。
`CChar`：+28/+2c 位置，+40/+44 宽高，+a4 前一个字（注音另成一串，第一个是 0），+a8 字（UTF-8），+d0 颜色，+f4 引擎自己的图形字。

## 没有种子的游戏：正文不画、位置照报（2026-12-23）

`core/profiles/engines/nexas.cjs` 的 `uncalibrated` 块打开 `draw.sourceHide: 1` 和 `draw.engineBody`；有种子的游戏没有这一层。

- 分出正文：第一次画的时候，种类是正文，而且就是消息窗的当前句。设置页里的示例文字种类也是正文，但从来不是当前句
- 藏：画的那一次把 dx 移到画面外，对象不改；钩子一拆，下一帧就是游戏原来的画面
- 字形不能抹：引擎用 GetGlyphOutline 逐字取字形，画进自己的文字图，之后一直用这张图。打字时字形层把字抹掉，图里就永远缺这个字，关掉隐藏、打开回想页都是空的。引擎一侧报了 `MeguLit_SRCHIDE hit` 且 `draw.engineBody` 开着时，HookBridge 的 `GlyphFor` 不再开字形层（所有走引擎一侧藏字的未校准游戏都一样）
- 整页有几段时，隐藏从整帧开始：打开隐藏时这一帧前面的段落已经画了，后面的也留给游戏，下一帧再从第一段起按顺序报
- 全屏文字页：前面的段落还在画，就都留在页上；新的一句和旧的一句占同一块地方时，旧的收走
- 正在逐字显示时整句的淡入值还是 0，只看它会把打字中的原文漏给玩家
- 更新了几帧却没有画（窗口关掉、菜单盖住），就告诉阅读层收走；再画出来时重报。卡顿的游戏画一次之前会连着更新很多次，相隔不到 5 毫秒的算同一帧
- 一句里有引擎自己的图形字，整句留给游戏
- 上表缺一样就不挂钩，游戏照常画

文字流 `MeguLitBody` 给出这一句的整句文字，认出这一版以后不再自动选 LunaHook 原来的 NeXAS 流；有种子的游戏照旧用。

## 点词时游戏也翻页（2026-12-24）

这些游戏用 DirectInput 读鼠标。DirectInput 读的是原始输入，Windows 先把它交给游戏，再轮到鼠标钩子，所以 `native/ReaderPointerGate.cs` 收下的那一下，游戏照样看得见。`native/megulithook/DirectMouse.h` 在游戏里补这一段：按下的那一刻指针在别的程序的窗口上，这一下就不给游戏，直到松开。阅读层画在选项上、应当交还游戏的地方（`input.choicesToGame`），由 `GalWindowBridge.cs` 在阅读层窗口上挂 `MeguLitPassed` 说明，照旧给游戏。只在正文藏着、宿主还连着时起作用；别的用 DirectInput 的引擎要用，在自己的 Watch 里调 `DirectMouse::Arm()`。

测试：`validation/engine-body-malie-nexas.test.cjs`（阅读层看到什么）、`validation/engine-sig-nexas-body.test.cjs`（签名）、`native/megulithook/selftest/enginebody.cpp`（哪一次游戏还画、哪一次不画）。
