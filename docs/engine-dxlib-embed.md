# DxLib 内嵌读码表

没有引擎、直接用 DxLib 画字的游戏，没有种子、没人校准过时怎么藏住正文。Wolf RPG Editor 也用 DxLib，但它有自己的一层，见 [engine-wolf-embed.md](engine-wolf-embed.md)。

## 哪些字是正文

DxLib 里没有「对话框」这个概念，游戏每帧把标题、按钮、数值、台词都用同一个字符串绘制函数画出来。能分开它们的是：只有正文是一个字一个字打出来的（`native/megulithook/DxTextLane.h`）。

1. 一行从一两个字开始，下一帧接着变长，连续三次，而且有日文：这一行的字体、位置就是文字窗口。
2. 还不知道窗口在哪时，刚出现的一两个字先扣住最多 0.2 秒，看它变不变长；不变长就还给游戏，这个位置以后不再扣。所以第一句也不会先闪一下原文。
3. 知道窗口在哪以后，在窗口里一次全部出现的文字（选项、瞬间显示的页）不当正文，留给游戏。同一页收起来再打开的除外。

画面画在和窗口长宽比不同的底图上时不藏：字最后落在窗口哪里不知道。

库里没有这类游戏的引擎名，钩子在程序里认出 DxLib 后报一行 `ToMe_DRAWRUN engine=dxlib found`，桥转成 `hookEnginePackage`。见过一次打字之后才说 `ready`，在那之前按普通游戏处理。

## 逐版本核对

字符串绘制函数的参数字节数和各参数的位置见 `DxTextSig.h` 的 `AbiOf`；对不上任何一种就不接管。自测：`native/megulithook/selftest/run-ownstream.cmd`。
