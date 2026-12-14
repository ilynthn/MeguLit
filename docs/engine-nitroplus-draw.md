# Nitroplus system.dll 源头隐藏

2003 年前后的 Nitroplus 作品（沙耶の唄 等）由游戏 exe 加载 `system.dll`，剧本放在 `.pak` 里。这一代运行库的对话框文字怎么让游戏不画，记在这里。改 `native/megulithook/NitroDraw.h` 或给同代 Nitroplus 作品开隐藏之前读。逆向只读本机的游戏副本（静态，capstone 反汇编），自测只存匹配要用的代码窗口（`native/megulithook/selftest/nitrodraw-snippets.h`）。

## 画字例程

所有文字窗口的每个字都经过 `system.dll` 里同一个例程：

    glyph(window, hdc, x, y, const char *ch, colour, flags)   stdcall，ret 1Ch

它读 `ch` 处的一个字（单字节或双字节）。全角空格 `81 40` 和半角空格只量宽度、不画。每个字调两次：先画阴影（颜色 `0x10101`，坐标 +2），再画字本身。

签名：例程开头的 SEH 序言加 0xBC 字节栈帧，以及前 0x100 字节内的空白判断 `cmp esi,8140h; mov [esp+28h],esi; je; cmp esi,20h; je`。两者在模块里都必须恰好出现一次，否则不挂钩。

## 调用方的角色

文字窗口逐字画字用的是它自己的一个例程（this = 窗口，ret 0Ch），第三个参数决定画法：

- 0：对话框打字机（正文；开头的提示文字也是按一页正文显示的）；
- 非 0：整串一次画完（选项，每个选项各占一个窗口）。

这个例程只对该参数分支一次（`cmp [esp+24h],ebx; jne 整串`）。从这次判断到跳转目标之间的字形调用对属于打字机，角色是 line；跳转目标处的那一对是整串。其余调用方没有角色，任何时候都不动。

| 作品 | system.dll | 画字例程 | 打字机判断 | line（返回地址） | 整串（选项） | 其他 |
|---|---|---|---|---|---|---|
| 沙耶の唄（汉化补丁不改 system.dll） | 2003 | 0x34fc0 | 0x34563 | 345ae/345cf、3464a/34671 | 3479f/347c0 | 33d53/33d6e、34b95/34bae |

## 隐藏

`draw.sourceHide` 的第 1 位（控制文件写成 `srcHide=1`）只在 MeguLit 隐藏游戏原文时才发给游戏（`HookNative.sourceHideWanted`）。打开后，打字机画的每个字（阴影和字本身）在进入例程前，栈上的字符指针都会换成一个静态的 `81 40`，例程就只量宽度。剧本、排版、笔位、回想都不变，游戏内存不写任何东西，游戏也不会画 MeguLit 的字。用户关掉隐藏（Alt+H、读模式、校准）后，控制文件里没有了 srcHide，250 ms 内恢复由游戏画原文。

Nitroplus 引擎层（`core/profiles/engines/nitroplus.cjs`）默认打开这一位，内核默认仍是 0。更晚的 NPA / NPK 运行库没有这个例程，签名找不到，什么都不挂。

`roles=1` 时每一行输出一条诊断记录 `ToMe_DRAWRUN engine=nitroplus run=N site= role=<line|-> win= n= x0= y0= x1= y1= [hid=1] text=`。游戏线程只往当前这一行里拷字节；记录的转码和写出都在监视线程里做，并且在锁外：LunaHook 自己挂着的 API 不会在持锁时被调用。

## 实机核对（2026-12-15，隐藏桌面，游戏副本）

- 恢复日文：正文不画，选项照常显示，翻页正常；
- 撤销恢复（汉化补丁）：正文不画，翻页正常；
- 去掉 srcHide：一页之内恢复为游戏自己画的文字；
- 再次恢复日文：正文不画。
