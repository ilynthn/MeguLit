<a id="ja"></a><a id="インストール"></a><a id="機能紹介"></a><a id="the-seed-と-qq-グループ"></a><a id="よくある質問"></a><a id="リポジトリ構成"></a><a id="en"></a><a id="install"></a><a id="features"></a><a id="the-seed-and-the-qq-group"></a><a id="faq-1"></a><a id="repository-layout"></a>

<div align="center">

简体中文 &nbsp;·&nbsp; [English](README.en.md) &nbsp;·&nbsp; [日本語](README.ja.md)

<img src="docs/assets/logo.webp" width="320" alt="MeguLit">

<h3>通过Galgame/乙女/漫画/小说 学习日语</h3>

**[安装 MeguLit](https://github.com/ilynthn/MeguLit/releases/latest)** &nbsp;·&nbsp; **[官网](https://megulit.com)** &nbsp;·&nbsp; [使用指南](docs/guide-zh.md) &nbsp;·&nbsp; [交流群](#zh-qq)

[![Version](https://img.shields.io/github/v/release/ilynthn/MeguLit?style=flat-square&label=version&color=e0a84b)](https://github.com/ilynthn/MeguLit/releases/latest)
[![Platform](https://img.shields.io/badge/Windows%2010%20%2F%2011-x64-3b2124?style=flat-square)](#zh-install)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8b1e2d?style=flat-square)](LICENSE)
[![QQ 群](https://img.shields.io/badge/QQ%20%E7%BE%A4-1131267542-c8323c?style=flat-square)](https://qm.qq.com/q/C95LXYb5Sg)

<picture>
<source media="(prefers-color-scheme: light)" srcset="docs/images/readme/library-light.webp">
<img src="docs/images/readme/library.webp" width="100%" alt="MeguLit 的库：最近在读的一行，下面是全部作品">
</picture>

</div>

<a id="zh"></a><a id="简体中文"></a><a id="它做什么"></a>

我之前玩日文原版的时候就是一直来回切屏查词，割裂感很强，不够沉浸，于是就有了这个项目

也就是说用 MeguLit 的话就不用一直来回切屏了，注音和翻译都在游戏画面上，哪个词不会点哪个，想背的或者感兴趣的就可以直接加进 Anki以后复习，漫画和小说也可以

<a id="zh-new"></a><a id="功能展示"></a><a id="现在能做什么"></a><a id="首页"></a><a id="游戏库"></a><a id="书架"></a>

## 游戏小说漫画都放一个库

选好游戏文件夹它会自己扫描添加，Steam 里的也会自己进库

小说和漫画也是，EPUB、PDF、TXT 和漫画压缩包都认

正在看的小说会摊开放在最前面，点一下接着上次的继续读

<img src="docs/images/readme/bookshelf.webp" width="100%" alt="库里的小说：正在读的两部摊开放着，下面是其余的小说">

<a id="游戏启动"></a><a id="游戏详情"></a>

点开一部作品，能看到哪天玩过、那天收了哪些词和句子，评价和笔记也写在这里

<img src="docs/images/readme/game-detail.webp" width="100%" alt="CLANNAD 的详情页，动态里列着当天收录的生词和台词">

<a id="阅读层"></a><a id="altt-面板"></a><a id="学习"></a>

## 边玩边学

台词还是在原来的地方显示并且外观几乎不变，上面多了注音，下面是译文

不会的词点一下就有读音和释义，类似点读笔的感觉

如果有汉化补丁的话，就可以开启零延迟翻译并且更加自然，译文会直接用汉化组翻译好的。

保存的单词，有配音就放原声，没配音的会用本地的语音引擎合成出来

<img src="docs/images/readme/reader.webp" width="100%" alt="CLANNAD 的对话框里，日文带着注音，下面是译文，点「側」弹出查词卡">

<a id="发现书籍详情和小说阅读器"></a>

小说也有注音，点词就能查，整段看不懂就选中翻译

<img src="docs/images/readme/novel-reader.webp" width="100%" alt="双页打开的「銀河鉄道の夜」，正在查「望遠鏡」">

漫画里的字也能点，第一次用会提示你装个识别组件

<img src="docs/images/readme/comic.webp" width="100%" alt="漫画的对白上点了「卒業」，旁边是查词卡">

<sub>漫画：ブラックジャックによろしく 佐藤秀峰</sub>

<a id="zh-kana"></a><a id="五十音"></a><a id="个人主页和等级"></a>

查过的词都收在单词页，还记着是在哪句台词里碰到的

做成 Anki 卡片会带上当时的截图和原声

五十音都不会也没事，可以从五十音学起，后面有从 N5 开始的语法课

<img src="docs/images/readme/learning-words.webp" width="100%" alt="单词页：左边是收过的词，右边是这个词的读音、意思和出处的台词">

<a id="zh-install"></a><a id="安装"></a>

## 安装

1. 到 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载安装包
2. 打开后按提示装运行组件，要下 565 MB 左右，装完占 1.8 GB 左右
3. 选好游戏文件夹，等它扫完
4. 在库里点开一部，点「启动游戏」，记得开**窗口模式**

进了游戏按 <kbd>Alt</kbd> + <kbd>T</kbd> 可以调字体、翻译和位置

Windows 10 和 11 的 x64 都能用，需要 WebView2，缺 Visual C++ 运行库的话安装程序会帮你装

用 Mac 的先看[安装说明](tools/macos/MeguLit-macOS-Install.md)和 [Wine 的限制](docs/macos-wine.md)，发布页有 macOS 包的话按自己的芯片选

<a id="支持哪些游戏"></a><a id="zh-seed"></a>

## 支持哪些游戏

**剧情得是日文的**，菜单是中文没关系，steam上购买的没有日文的话，比如Clannad这种，可以自己在网上搜索一下社区分享的日语补丁资源

KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity 这些常见引擎都支持

同一个引擎的游戏效果也不一定一样，换个版本都可能不同，想查某一部就翻 [The Seed](The%20Seed)

有读不到台词的来[说一声](https://github.com/ilynthn/MeguLit/issues)，写上游戏名和版本就行

<a id="faq"></a><a id="常见问题"></a><a id="接下来"></a><a id="日报"></a><a id="社区"></a><a id="教程中心和页面引导"></a><a id="工具"></a><a id="设置"></a><a id="传火碑"></a><a id="账号和自动更新"></a>

## 文档

每个功能怎么用都在[使用指南](docs/guide-zh.md)里，出了问题先翻[常见问题](docs/guide-zh.md#faq)

<a id="最近更新"></a><a id="1445当前版本"></a><a id="1445"></a><a id="1444"></a><a id="1443"></a><a id="1442"></a><a id="1441"></a><a id="1440"></a><a id="recent-updates"></a><a id="最近の更新"></a>

这版改了什么在[最新版本说明](docs/release-notes.md)，更早的在[历史更新](docs/release-history.md)

<a id="从源码构建"></a><a id="仓库结构"></a>

## 参与开发

报问题、适配游戏、改翻译等等等等都非常欢迎直接pr，也可以直接来qq群里讨论

动手前先看一下[贡献规则](AGENTS.md)，还有[从源码构建](docs/guide-zh.md#从源码构建)和[架构说明](docs/architecture.md)

<a id="support"></a><a id="-support-megulit"></a>

MeguLit 是免费的，代码按 [GPL-3.0-or-later](LICENSE) 开源，另有几条[附加条款](ADDITIONAL_TERMS.md)，觉得好用可以[赞助一点](docs/support.md)

<a id="致谢"></a>

## 用到的项目

致谢：[LunaHook](https://github.com/HIllya51/LunaHook)（文本 Hook）· [JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html)（词典）· [SudachiDict](https://github.com/WorksApplications/SudachiDict)（分词）· [KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel，CC BY-SA 3.0，笔顺）· [AivisSpeech](https://aivis-project.com/)（语音）· [Tauri](https://tauri.app/) · [Anki](https://apps.ankiweb.net/) & AnkiConnect · [Tomoyo](https://github.com/46daishi/tomoyo)（最早的灵感）

其他组件和许可证都在 [THIRD-PARTY.md](THIRD-PARTY.md)

<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>

<a id="zh-qq"></a>

## 交流群

<a href="https://qm.qq.com/q/C95LXYb5Sg"><img src="docs/assets/qq-group-qr.png" width="200" alt="MeguLit QQ 群 1131267542 二维码"></a>

QQ 群：**1131267542**，手机扫码就能进，也可以[用网页加群](https://qm.qq.com/q/C95LXYb5Sg)
