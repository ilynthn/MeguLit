<div align="center">

[简体中文](README.md) &nbsp;·&nbsp; [English](README.en.md) &nbsp;·&nbsp; 日本語

<img src="docs/assets/logo.webp" width="320" alt="MeguLit">

<h3>ギャルゲー、乙女ゲーム、漫画、小説をまとめて管理し、そのまま日本語を学ぶ</h3>

**[MeguLit を入手](https://github.com/ilynthn/MeguLit/releases/latest)** &nbsp;·&nbsp; **[公式サイト](https://megulit.com)** &nbsp;·&nbsp; [使い方](docs/guide-ja.md) &nbsp;·&nbsp; [不具合の報告](https://github.com/ilynthn/MeguLit/issues)

[![Version](https://img.shields.io/github/v/release/ilynthn/MeguLit?style=flat-square&label=version&color=e0a84b)](https://github.com/ilynthn/MeguLit/releases/latest)
[![Platform](https://img.shields.io/badge/Windows%2010%20%2F%2011-x64-3b2124?style=flat-square)](#install)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-8b1e2d?style=flat-square)](LICENSE)

<picture>
<source media="(prefers-color-scheme: light)" srcset="docs/images/readme/library-light.webp">
<img src="docs/images/readme/library.webp" width="100%" alt="MeguLit のライブラリ。上に最近の作品、下にすべての作品">
</picture>

</div>

作品はひとつのライブラリに入り、どこまで読んだか、どれだけ読んだかが残ります。日本語版のゲームを遊ぶと、ふりがな、訳文、辞書、音声がゲーム画面の上に出て、そのまま Anki カードにできます。小説と漫画もここで開けて、同じように単語を調べられます。

画面は日本語、中国語、英語に対応しています。以下の画像は中国語表示です。

## すべての作品をひとつのライブラリに

ゲームのフォルダーを選ぶと、PC と Steam のゲームが自動で入ります。小説と漫画はドラッグするだけで取り込めます。EPUB、PDF、TXT、一般的な漫画の圧縮ファイルはそのまま開けます。

ギャルゲー、乙女ゲーム、小説、漫画はそれぞれ別のページに並びます。小説のページでは読みかけの作品が開いた状態で置かれ、クリックすると前回のページに戻ります。

<img src="docs/images/readme/bookshelf.webp" width="100%" alt="ライブラリの小説。読みかけの 2 作品が開いて並び、その下に残りの小説">

作品を開くと、読んだ日ごとに保存した単語と台詞が並びます。感想やメモもここに書けます。

<img src="docs/images/readme/game-detail.webp" width="100%" alt="CLANNAD の詳細ページ。その日に保存した単語と台詞が並ぶ">

## 開けば日本語の勉強になる

MeguLit は表示中の台詞をゲームから読み取り、同じ位置にふりがな付きで描き直して、その下に訳文を出します。単語をクリックすると読み方と意味が出ます。クリックしても物語は進みません。翻訳パッチを入れたゲームでは、そのパッチの訳文を使います。

ボイスのある台詞は元の音声を、ない台詞は合成音声を再生します。

<img src="docs/images/readme/reader.webp" width="100%" alt="CLANNAD のテキスト欄にふりがなと訳文が付き、「側」の辞書カードが出ている">

小説にも同じようにふりがなが付き、クリックで単語を調べられます。範囲をドラッグすると訳文が出ます。

<img src="docs/images/readme/novel-reader.webp" width="100%" alt="見開きで開いた「銀河鉄道の夜」で「望遠鏡」を調べている">

漫画の中の文字もクリックできます。初回だけ文字認識の部品が必要で、アプリが手順を案内します。

<img src="docs/images/readme/comic.webp" width="100%" alt="漫画の台詞の「卒業」をクリックし、横に辞書カードが出ている">

<sub>漫画：ブラックジャックによろしく 佐藤秀峰</sub>

調べた単語は、出会った台詞と一緒に単語ページに残ります。Anki カードにすると、その場面の画像と元の音声も入ります。ゼロから始める人には、五十音と N5 から始まる文法のレッスンがあります。

<img src="docs/images/readme/learning-words.webp" width="100%" alt="単語ページ。左に保存した単語、右に読み方、意味、出会った台詞">

<a id="install"></a><a id="インストール"></a>

## インストール

1. [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から、お使いの環境に合うインストーラーを入手します。
2. 案内に従って実行用の部品を入れます。ダウンロードは約 565 MB、必要な空き容量は約 1.8 GB です。ゲームのフォルダーを選び、スキャンが終わるのを待ちます。
3. ライブラリで作品を開き、「ゲームを起動」を押します。ゲームは**ウィンドウモード**で遊び、<kbd>Alt</kbd> + <kbd>T</kbd> で文字、翻訳、位置を調整します。

Windows 10 / 11 の x64 版に対応し、WebView2 が必要です。Visual C++ ランタイムがない場合はインストーラーが追加します。Mac の場合は先に[インストール手順](tools/macos/MeguLit-macOS-Install.md)と [Wine の制限](docs/macos-wine.md)を読み、リリースに macOS 版があればチップに合うものを選んでください。

## 対応しているゲーム

日本語の学習には、**本文が日本語**の版を使ってください。メニューが翻訳されていても問題ありません。

KiriKiri、YU-RIS、Artemis、BGI、Siglus、Ren'Py、Unity など、よく使われるエンジンに対応しています。同じエンジンでも作品や版によって結果は変わるので、作品ごとの状況は [The Seed](The%20Seed) で確かめてください。台詞を読み取れないときは、ゲーム名と版を[知らせてください](https://github.com/ilynthn/MeguLit/issues)。

## ドキュメント

各ページの説明は[使い方](docs/guide-ja.md)に、困ったときの答えは[よくある質問](docs/guide-ja.md#よくある質問)にあります。変更点は[最新版の説明](docs/release-notes.md)と[更新履歴](docs/release-history.md)をご覧ください。

## 開発に参加する

まず[貢献のルール](AGENTS.md)を読み、続けて[リポジトリ構成](docs/guide-ja.md#リポジトリ構成)と[設計の説明](docs/architecture.md)をご覧ください。不具合の報告、1 作品の対応追加、訳語ひとつの修正も歓迎します。

MeguLit は無料で、[GPL-3.0-or-later](LICENSE) と[追加条項](ADDITIONAL_TERMS.md)で公開しています。気に入ったら[支援](docs/support.md)もできます。

## 謝辞

[LunaHook](https://github.com/HIllya51/LunaHook)（テキストフック）、[JMdict / EDRDG](https://www.edrdg.org/jmdict/j_jmdict.html)（辞書）、[SudachiDict](https://github.com/WorksApplications/SudachiDict)（形態素解析）、[KanjiVG](https://kanjivg.tagaini.net/)（筆順、© Ulrich Apel、CC BY-SA 3.0）、[AivisSpeech](https://aivis-project.com/)（音声）、[Tauri](https://tauri.app/)、[Anki](https://apps.ankiweb.net/) と AnkiConnect。残りは[謝辞の全文](README.md#致谢)と [THIRD-PARTY.md](THIRD-PARTY.md) にあります。

<sub>Free code signing provided by <a href="https://about.signpath.io">SignPath.io</a>, certificate by <a href="https://signpath.org">SignPath Foundation</a> · <a href="docs/CODE-SIGNING.md">Code signing policy</a></sub>
