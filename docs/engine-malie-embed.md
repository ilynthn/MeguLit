# Malie 内嵌读码表

Malie（light、Campus 等，`malie.exe`，32 位，Direct3D 9）的消息窗怎么画字、没有种子的游戏怎么藏正文并报位置。改 `native/megulithook/MalieBody.h`、`MalieBodySig.h` 之前读。

## 引擎怎么显示一句话

每段排好版的文字是一个场景节点，类名 `RICHTEXT3D`。一页的字一次排完，消息窗每次点击后用另一个函数告诉节点「现在显示到第几个字」。名字、选项、回想页也是同一种节点，但没有人对它们调用这个函数，正文就靠这一点分出来。

| 要找的 | 形状 | 样本甲 | 样本乙 |
|---|---|---|---|
| 类的登记 | 引用字符串 `RICHTEXT3D` 的函数，把一组处理函数写进栈上的结构 | — | — |
| 画 `draw(节点, 位置)` | 登记表 `[ebp-2Ch]`；里面有 `SetTransform(256, …)`，按 34h 字节一个字往后走 | 0x65a740 | 0x6502a0 |
| 释放 | 登记表 `[ebp-3Ch]` | 0x65a700 | 0x650260 |
| 显示范围 `(节点, 从, 到)` | 把两个数写进节点文字的 +a4、+a8，只有消息窗和对话气泡调用 | 0x65abc0 | 0x650720 |
| 一帧结束 | `mov eax,[设备]; push eax; mov ecx,[eax]; mov eax,[ecx+0A8h]; call eax`（EndScene） | 0x50841e | 0x5039f5 |

节点 +1c 是文字：+84 字表、+88 字数、+90/94/98 偏移、+a4 从、+a8 到。一个字 34h 字节：+0 字码、+4 字格（左上右下）、+14 字图、+24 颜色、+2A 字号、+2C 为 1 是注音。

## 没有种子的游戏：正文不画、位置照报（2026-12-23）

`core/profiles/engines/malie.cjs` 的 `uncalibrated` 块打开 `draw.sourceHide: 1` 和 `draw.engineBody`；有种子的游戏没有这一层。

- 藏：画的那一次把「位置」参数换成透明度为 0 的副本，节点和字表不改；钩子一拆，下一帧就是游戏原来的画面
- 位置：字格经节点位置、设备当前的视图、投影和视口换算成画面上的点；窗口在移动时先收走，停稳再报
- 两次点击之间的字是一句，一页的几句留在页上，字表变了就是新的一页
- 一页里有引擎自己的图形字，整页留给游戏
- 连着四帧没画过这一页（菜单、回想盖住了消息窗），就告诉阅读层收走；再画出来时整页重报
- 上表缺一样就不挂钩，游戏照常画

文字流 `MalieBody` 只给消息窗刚显示的那几个字。LunaHook 原来的 Malie 流都保留。

测试：`validation/engine-body-malie-nexas.test.cjs`（阅读层看到什么）、`validation/engine-sig-malie-body.test.cjs`（签名）、`native/megulithook/selftest/enginebody.cpp`（哪一次游戏还画、哪一次不画）。
