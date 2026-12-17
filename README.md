# MeguLit

[简体中文](#zh) · [English](#en) · [日本語](#ja)　｜　**[下载 v1.4.45](https://github.com/ilynthn/MeguLit/releases/latest)** · [官网](https://megulit.com) · [文档](docs/README.md)

<a id="zh"></a><a id="简体中文"></a><a id="它做什么"></a>

在日文原版视觉小说里点一个词就能查读音和意思，注音和译文显示在台词旁边，还能把原声和例句做成 Anki 卡片

<!-- 首页展示截图由维护者补充 -->

<a id="zh-install"></a><a id="安装"></a>

## 快速开始

项目持续开发中，功能、数据格式和界面可能变化 · In active development · 開発中

1. 从 [Releases](https://github.com/ilynthn/MeguLit/releases/latest) 下载 Windows 安装程序，已有用户可在应用内更新
2. 安装运行组件（下载约 565 MB，需约 1.8 GB 空间），选好游戏文件夹，等待扫描完成
3. 在游戏库选一部作品，点「启动游戏」，用**窗口模式**游玩，按 <kbd>Alt</kbd> + <kbd>T</kbd> 打开阅读设置

<a id="支持哪些游戏"></a><a id="zh-seed"></a>

Windows 10 / 11 x64 需要 WebView2，安装程序按需安装 Visual C++ x64 运行库。macOS 支持 Apple 芯片和 Intel，见 [安装说明](tools/macos/MeguLit-macOS-Install.md) 和 [Wine 限制](docs/macos-wine.md)

学日语请使用**剧情仍为日文**的版本，菜单汉化不影响阅读。KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity 等引擎的支持程度因作品和版本而异，按 [The Seed](The%20Seed) 查适配，读不到台词可[反馈游戏名和发行版](https://github.com/ilynthn/MeguLit/issues)

<a id="zh-new"></a><a id="功能展示"></a><a id="现在能做什么"></a><a id="接下来"></a><a id="zh-kana"></a><a id="五十音"></a><a id="faq"></a><a id="常见问题"></a>

## 使用指南

[图文指南](docs/guide-zh.md) · [功能一览](docs/guide-zh.md#现在能做什么) · [五十音](docs/guide-zh.md#zh-kana) · [常见问题](docs/guide-zh.md#faq) · [适配说明](docs/guide-zh.md#zh-seed) · [后续计划](docs/guide-zh.md#接下来)

<a id="首页"></a><a id="游戏库"></a><a id="游戏获取"></a><a id="游戏详情"></a><a id="书架"></a><a id="发现书籍详情和小说阅读器"></a>

[首页](docs/guide-zh.md#首页) · [游戏库](docs/guide-zh.md#游戏库) · [游戏获取](docs/guide-zh.md#游戏获取) · [游戏详情](docs/guide-zh.md#游戏详情) · [书架](docs/guide-zh.md#书架) · [发现、书籍详情和小说阅读器](docs/guide-zh.md#发现书籍详情和小说阅读器)

<a id="阅读层"></a><a id="altt-面板"></a><a id="学习"></a><a id="个人主页和等级"></a>

[阅读层](docs/guide-zh.md#阅读层) · [Alt+T 面板](docs/guide-zh.md#altt-面板) · [学习](docs/guide-zh.md#学习) · [个人主页和等级](docs/guide-zh.md#个人主页和等级)

<a id="日报"></a><a id="社区"></a><a id="教程中心和页面引导"></a><a id="工具"></a><a id="设置"></a><a id="传火碑"></a><a id="账号和自动更新"></a>

[日报](docs/guide-zh.md#日报) · [社区](docs/guide-zh.md#社区) · [教程中心和页面引导](docs/guide-zh.md#教程中心和页面引导) · [工具](docs/guide-zh.md#工具) · [设置](docs/guide-zh.md#设置) · [传火碑](docs/guide-zh.md#传火碑) · [账号和自动更新](docs/guide-zh.md#账号和自动更新)

<a id="最近更新"></a><a id="1445当前版本"></a><a id="1445"></a><a id="1444"></a><a id="1443"></a><a id="1442"></a><a id="1441"></a><a id="1440"></a><a id="recent-updates"></a><a id="最近の更新"></a>

[最新版本说明](notes.md) · [历史更新 / Release history / 更新履歴](docs/release-history.md) · [全部版本](https://github.com/ilynthn/MeguLit/releases)

<a id="en"></a><a id="install"></a><a id="features"></a><a id="the-seed-and-the-qq-group"></a><a id="faq-1"></a><a id="repository-layout"></a>

## English

Click a word in a Japanese visual novel to look it up, see furigana and translations beside the dialogue, and save voiced examples to Anki.

[Download](https://github.com/ilynthn/MeguLit/releases/latest) for Windows 10 / 11 x64 with WebView2 or [install on macOS](tools/macos/MeguLit-macOS-Install.md) (Apple silicon or Intel). Select your game folder, launch a game with Japanese dialogue in **windowed mode**, then press <kbd>Alt</kbd> + <kbd>T</kbd>. Support varies by game and edition.

[User guide](docs/guide-en.md) · [FAQ](docs/guide-en.md#faq) · [Compatibility](The%20Seed) · [Repository layout](docs/guide-en.md#repository-layout)

<a id="ja"></a><a id="インストール"></a><a id="機能紹介"></a><a id="the-seed-と-qq-グループ"></a><a id="よくある質問"></a><a id="リポジトリ構成"></a>

## 日本語

日本語のノベルゲームで単語をクリックすると、読み方と意味を調べられます。台詞の横にふりがなと訳文を表示し、音声付きの例文を Anki に保存できます

[Windows 10 / 11 x64 版](https://github.com/ilynthn/MeguLit/releases/latest)（WebView2 が必要）または [macOS 版](tools/macos/MeguLit-macOS-Install.md)（Apple シリコン・Intel）をインストールし、ゲームフォルダーを選びます。日本語の作品を**ウィンドウモード**で起動し、<kbd>Alt</kbd> + <kbd>T</kbd> で設定を開きます。対応状況は作品やバージョンによって異なります

[使い方](docs/guide-ja.md) · [よくある質問](docs/guide-ja.md#よくある質問) · [対応作品](The%20Seed) · [リポジトリ構成](docs/guide-ja.md#リポジトリ構成)

<a id="从源码构建"></a><a id="仓库结构"></a><a id="致谢"></a><a id="support"></a><a id="-support-megulit"></a>

## 开发与支持

[从源码构建](docs/guide-zh.md#从源码构建) · [架构](docs/architecture.md) · [贡献规则](AGENTS.md) · [GPL-3.0-or-later](LICENSE) · [致谢](docs/guide-zh.md#致谢) · [第三方许可](THIRD-PARTY.md) · [♡ Support MeguLit](docs/support.md)

<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>

<a id="zh-qq"></a>

## 交流群

<a href="https://qm.qq.com/q/C95LXYb5Sg"><img src="docs/assets/qq-group-qr.png" width="200" alt="MeguLit QQ 群 1131267542 二维码"></a>

QQ 群：**1131267542** &nbsp;·&nbsp; 手机 QQ 扫码，或者[点这里用网页加群](https://qm.qq.com/q/C95LXYb5Sg)

[![QQ 群](https://img.shields.io/badge/QQ%20%E7%BE%A4-1131267542-c8323c?style=flat-square)](https://qm.qq.com/q/C95LXYb5Sg)
