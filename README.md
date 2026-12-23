<a id="ja"></a><a id="インストール"></a><a id="機能紹介"></a><a id="the-seed-と-qq-グループ"></a><a id="よくある質問"></a><a id="リポジトリ構成"></a><a id="en"></a><a id="install"></a><a id="features"></a><a id="the-seed-and-the-qq-group"></a><a id="faq-1"></a><a id="repository-layout"></a>

<div align="center">

简体中文 &nbsp;·&nbsp; [English](README.en.md) &nbsp;·&nbsp; [日本語](README.ja.md)

<img src="docs/assets/logo.webp" width="320" alt="MeguLit">

<h3>管理 Galgame、乙女游戏、漫画和小说，也用它们学日语</h3>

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

作品收进一个库，记着读到哪、读了多久。玩日文原版时，注音、翻译、查词和朗读直接出现在游戏画面上，一键做成 Anki 卡片。小说和漫画也在这里读，点哪个词就查哪个词。

<a id="zh-new"></a><a id="功能展示"></a><a id="现在能做什么"></a><a id="首页"></a><a id="游戏库"></a><a id="书架"></a>

## 一个库，放下所有作品

选好游戏文件夹，电脑和 Steam 里的游戏会自己进库。小说和漫画拖进来就能导入，EPUB、PDF、TXT 和常见的漫画压缩包都能直接打开。

Galgame、乙女、小说、漫画各有一页。小说这一页把正在读的几部摊开放着，点一下接着上次那页读。

<img src="docs/images/readme/bookshelf.webp" width="100%" alt="库里的小说：正在读的两部摊开放着，下面是其余的小说">

<a id="游戏启动"></a><a id="游戏详情"></a>

点开一部作品，哪天读的、那天收了哪些词和句子，都按日期排好。评价和笔记也写在这里。

<img src="docs/images/readme/game-detail.webp" width="100%" alt="CLANNAD 的详情页，动态里列着当天收录的生词和台词">

<a id="阅读层"></a><a id="altt-面板"></a><a id="学习"></a>

## 打开就能学日语

MeguLit 从游戏里读出正在显示的台词，在原来的位置画上带注音的日文，译文跟在下面。点一个词就出读音和意思，剧情不会跟着往下走。装了汉化补丁的游戏，译文直接用汉化组的。

有配音的句子放游戏原声，没有配音的用语音合成读给你听。

<img src="docs/images/readme/reader.webp" width="100%" alt="CLANNAD 的对话框里，日文带着注音，下面是译文，点「ラグビー部」弹出查词卡">

<a id="发现书籍详情和小说阅读器"></a>

小说一样带注音，点词查词，拖过一段就翻译。

<img src="docs/images/readme/novel-reader.webp" width="100%" alt="双页打开的「銀河鉄道の夜」，正在查「望遠鏡」">

漫画里的字也能点。第一次用要先装漫画识别组件，应用里会带着你装。

<img src="docs/images/readme/comic.webp" width="100%" alt="漫画的对白上点了「卒業」，旁边是查词卡">

<sub>漫画：ブラックジャックによろしく 佐藤秀峰</sub>

<a id="zh-kana"></a><a id="五十音"></a><a id="个人主页和等级"></a>

查过的词留在单词页，连着你遇到它的那句台词。做成 Anki 卡片时，那一幕的截图和原声会一起带上。从零开始的话，这里有五十音和从 N5 起步的语法课。

<img src="docs/images/readme/learning-words.webp" width="100%" alt="单词页：左边是收过的词，右边是这个词的读音、意思和出处的台词">

<a id="zh-install"></a><a id="安装"></a>

## 安装

1. 到 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载适合你系统的安装包。
2. 按提示安装运行组件，下载约 565 MB，占用约 1.8 GB。选好游戏文件夹，等它扫描完。
3. 在库里打开一部作品，点「启动游戏」。游戏要用**窗口模式**，进去后按 <kbd>Alt</kbd> + <kbd>T</kbd> 调字体、翻译和位置。

支持 Windows 10 和 11 的 x64 版本，需要 WebView2。缺 Visual C++ 运行库时，安装程序会补上。Mac 用户先看[安装说明](tools/macos/MeguLit-macOS-Install.md)和 [Wine 的限制](docs/macos-wine.md)，发布页提供 macOS 包时按芯片选。

<a id="支持哪些游戏"></a><a id="zh-seed"></a>

## 支持哪些游戏

学日语要用**剧情是日文**的版本，菜单汉化了没关系。

常见引擎都有支持，包括 KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py 和 Unity。同一个引擎的不同作品、不同版本，效果会有差别，具体到某一部可以查 [The Seed](The%20Seed)。读不到台词的话，[告诉我们](https://github.com/ilynthn/MeguLit/issues)游戏名和发行版。

<a id="faq"></a><a id="常见问题"></a><a id="接下来"></a><a id="日报"></a><a id="社区"></a><a id="教程中心和页面引导"></a><a id="工具"></a><a id="设置"></a><a id="传火碑"></a><a id="账号和自动更新"></a>

## 文档

[使用指南](docs/guide-zh.md)逐页讲每个功能。遇到问题先翻[常见问题](docs/guide-zh.md#faq)。

<a id="最近更新"></a><a id="1445当前版本"></a><a id="1445"></a><a id="1444"></a><a id="1443"></a><a id="1442"></a><a id="1441"></a><a id="1440"></a><a id="recent-updates"></a><a id="最近の更新"></a>

这一版改了什么，看[最新版本说明](docs/release-notes.md)。更早的在[历史更新](docs/release-history.md)。

<a id="从源码构建"></a><a id="仓库结构"></a>

## 参与开发

先读[贡献规则](AGENTS.md)，再看[从源码构建](docs/guide-zh.md#从源码构建)和[架构说明](docs/architecture.md)。报告问题、补一部游戏的适配、改一处翻译，都欢迎。

<a id="support"></a><a id="-support-megulit"></a>

MeguLit 免费，以 [GPL-3.0-or-later](LICENSE) 发布。觉得好用，可以[赞助一点](docs/support.md)。

<a id="致谢"></a>

## 用到的项目

致谢：[LunaHook](https://github.com/HIllya51/LunaHook)（文本 Hook）· [JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html)（词典）· [SudachiDict](https://github.com/WorksApplications/SudachiDict)（分词）· [KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel，CC BY-SA 3.0，笔顺）· [AivisSpeech](https://aivis-project.com/)（语音）· [Tauri](https://tauri.app/) · [Anki](https://apps.ankiweb.net/) & AnkiConnect · [Tomoyo](https://github.com/46daishi/tomoyo)（最早的灵感）

其余组件和许可证见 [THIRD-PARTY.md](THIRD-PARTY.md)。

<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>

<a id="zh-qq"></a>

## 交流群

<a href="https://qm.qq.com/q/C95LXYb5Sg"><img src="docs/assets/qq-group-qr.png" width="200" alt="MeguLit QQ 群 1131267542 二维码"></a>

QQ 群：**1131267542**，手机 QQ 扫码，或者[用网页加群](https://qm.qq.com/q/C95LXYb5Sg)。
