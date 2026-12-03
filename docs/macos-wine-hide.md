# Wine 原文隐藏验证

macOS 的「读取 Wine 游戏台词」首先使用只读模式。只有在相应 runner、渲染后端和游戏上实际观察到原文消失、菜单保留、关闭后原文恢复，才能把该组合标为可隐藏。目前商业游戏和 Mac 实机均未验证，阅读层保留游戏原画

| 路径 | Wine 作业观察什么 | 适用范围与降级 |
| --- | --- | --- |
| 引擎写回 | `embedwait` 在 PE32 和 PE32+ 中回放现有写回答复、缓存和未选流 | 验证通信语义。没有实际引擎像素证据时使用只读台词 |
| GDI 文字与字形 | `gdihide` 检查逐字、菜单和姓名；`glyph` 在自己的进程内加载字体模块，在离屏 DIB 检查原文、菜单与关闭后的字形像素 | 要求真正执行日文字形绘制。缺少字体会让作业失败 |
| GDI+ | `glyph` 比较台词和菜单的像素 | Wine 9 x64 首轮通过，x86 首轮在绘制前退出 |
| Direct2D／DirectWrite | `glyph` 分别检查 DrawText 和 DrawTextLayout | Wine 9 x86 首轮报告 Direct2D 钩子不可用，该组合保留原文。x64 首轮已安装钩子，隐藏像素复验中 |
| 引擎绘制层 | `drawskip` 在确定的消息层、姓名层和菜单层回放渲染调用 | 引擎上下文为夹具。其他引擎或未知绘制层使用只读台词 |
| D3DMetal、DXVK、DXMT、Unity／IL2CPP | 上述夹具未覆盖 | 未验证，保留原文 |

在 PR 的 **Wine original text** 工作流中分别查看各位数及路径的退出码和断言。该工作流使用独立 Wine prefix 和虚拟显示器。判定商业游戏需要另外记录 runner、后端、游戏版本和三次切换的可见结果

Wine 9 x86 的首轮结果为 GDI 11/11、GDI+ 和 DirectWrite 布局钩子已安装，Direct2D 明确报告不可用。复验遇到这一报告时继续完成 GDI 与 GDI+ 的像素检查，关闭隐藏并验证原文和菜单可见。如果能创建 Direct2D 绘制目标，还检查其空帧和关闭隐藏后的台词像素。超时、缺少字体或已安装钩子却隐藏失败仍使作业失败。[x86 首轮作业](https://github.com/ilynthn/MeguLit/actions/runs/47098425261/job/144229642563)

Wine 9 x64 的写回作业曾在两个文本流连续请求同一句台词时失败。定序回放让前一个回调保留已经发出信号的句柄，检查选中流在自己的答复到来前仍需等待。源码在 Wine 下为每次写回答复使用自动重置事件。使用预编译钩子的测试包需单独验证所带 DLL 版本；此夹具只验证从当前源码编译的等待逻辑。[x64 写回日志](https://github.com/ilynthn/MeguLit/actions/runs/47103386483/job/144243915531)

Ubuntu 24.04、Wine 9 x64 和 IPAGothic 的首轮字形作业中，GDI 字形、GDI+、菜单保留和关闭后的 GDI 恢复均通过。Direct2D 的两条隐藏断言失败。原夹具只清理了目标 HDC，Wine 会在 EndDraw 时将单独的 DXGI 表面复制过去。复验显式清白该表面，检查空帧、隐藏、菜单及恢复的墨迹像素。Direct2D 在复验前保留原文。[首轮作业](https://github.com/ilynthn/MeguLit/actions/runs/47098425261/job/144229642561)
