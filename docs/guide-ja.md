<a id="ja"></a>

# 使い方

[MeguLit](../README.md) · [简体中文](guide-zh.md) · [English](guide-en.md) · [日本語](guide-ja.md) · [Releases](https://github.com/ilynthn/MeguLit/releases)

日本語のギャルゲーを遊ぶときに横で開いておくツールです。画面に出ている台詞をゲームから直接読み取るので（スクショや OCR は使いません）、その横にふりがなと訳文を付けます。分からない単語はゲーム画面の上でクリックすれば読みと意味が出て、クリックしてもシナリオは進みません。翻訳パッチが入っていれば、訳文はそのパッチのものを使います。

分からない一文は AI に文法を聞けますし、ボイス付きの台詞は原音で聞き直せます。調べた単語は単語帳に残り、スクショと原音付きの Anki カードにもできます。ゼロから始める人向けに五十音と文法の講座もあります。

ギャルゲー・乙女ゲー・漫画・小説の管理にも使えます。PC と Steam のゲームは自動でライブラリに入り、取り込んだ小説や漫画も同じライブラリに並びます。コミュニティではゲーム・小説・マンガ・アニメ・ドラマのニュースを毎日見られます。

## 機能紹介

**ホーム**：ゲーム・小説・漫画の切り替えと検索。おすすめを 1 作品ずつ表示し、その下にジャンル別の一覧と、遊んだ作品に近い作品が並びます

<img src="images/readme/home.webp" width="100%" alt="ホーム">

**ライブラリ**：ゲーム、乙女ゲーム、小説、漫画をまとめて管理。左上で種類を切り替えます。フォルダと Steam をスキャンして日本語原版の EXE を自動認識し、シリーズはコレクションにまとめます。状態・長さ・ジャンル・発売時期・ブランド・エンジン・対応状況・中国語版の有無で絞り込み、条件をコレクションとして保存できます

<table>
<tr>
<td width="50%"><img src="images/readme/library.webp" alt="ライブラリ：最近の作品とすべての作品"></td>
<td width="50%"><img src="images/readme/library-filters.webp" alt="絞り込み"></td>
</tr>
</table>

**ゲームの起動**　ライブラリでインストール済みの作品を選び、「ゲームを起動」をクリックします。複数のバージョンがある場合は、作品の詳細ページで日本語版の実行ファイルを選べます。

**作品の詳細**：あらすじと各サイトの評価、日付ごとに保存した単語と台詞、感想とメモ、読書記録、進み具合、ゲーム資料。起動と日本語への切り替えもここから

<img src="images/readme/game-detail.webp" width="100%" alt="CLANNAD の詳細ページ">

**小説と漫画**：ライブラリの左上で「小説」か「漫画」を選びます。読みかけの作品は上に開いた状態で並び、クリックすると続きから読めます。EPUB・PDF・TXT と ZIP / CBZ / CBR / RAR / 7Z の漫画をそのまま開け、圧縮ファイルは展開不要

<img src="images/readme/bookshelf.webp" width="100%" alt="ライブラリの小説">

**小説と漫画のリーダー**：クリックで単語を調べ、ドラッグで翻訳。Web 小説は日本語の段落ごとに中国語訳が下に並びます（手持ちの TXT / EPUB / DOCX、または翻訳 API）。本・スクロール・文書の 3 モード、10 種の読書テーマ。漫画の中の文字も、認識用の部品を入れればクリックできます

<table>
<tr>
<td><img src="images/readme/novel-reader.webp" alt="小説リーダー：見開き、ルビと辞書カード"></td>
</tr>
<tr>
<td><img src="images/readme/comic.webp" alt="漫画リーダー：台詞の単語をクリック"></td>
</tr>
</table>

<sub>漫画：ブラックジャックによろしく 佐藤秀峰</sub>

**リーディングレイヤーと Alt+T**：ふりがな（ゲーム本来のルビを優先）、クリックで辞書（口語・方言にも対応）、選択肢の訳文、話者ごとの文字色。元の位置に描くか、ゲームの上に重ねて表示。<kbd>Alt</kbd> + <kbd>T</kbd> でゲーム内パネル、外観ページでは各パネルのライブサムネイルを確認できます

<table>
<tr>
<td width="50%"><img src="images/readme/native.webp" alt="CLANNAD のゲーム本来の文字"></td>
<td width="50%"><img src="images/readme/reader.webp" alt="CLANNAD でのリーディングレイヤー：ルビ・訳文・辞書カード"></td>
</tr>
<tr>
<td colspan="2"><img src="images/readme/altt.webp" alt="Alt+T パネル"></td>
</tr>
</table>

**学習**：Anki 本来のスケジューラによる復習、五十音（拗音・特殊音を含む）、読んだ台詞を例文にした文法 N5–N0、単語帳、統計

<table>
<tr>
<td colspan="2"><img src="images/readme/learning-words.webp" alt="単語：保存した単語と、読み方・意味・出会った台詞"></td>
</tr>
<tr>
<td width="50%"><img src="images/readme/learning-kana.webp" alt="五十音"></td>
<td width="50%"><img src="images/readme/learning-grammar.webp" alt="文法"></td>
</tr>
</table>

**プロフィールとレベル**：背景・アバター・レベル・統計・好きなゲームのプロフィールカードをその場で編集。他の人の公開カードも見られます。レベルはホーム・学習・文法・プロフィールで共通の 1 本。プロフィールの「成長」で今日の経験値の内訳と活動ごとの 1 日の上限を確認できます

<img src="images/readme/level.webp" width="100%" alt="プロフィールの成長：レベル、学習カレンダー、レベルの記録">

**コミュニティ**：開くと「今日」。ニュース、今日更新のアニメ、新作が並び、ゲーム・小説・マンガ・アニメ・日本ドラマ・米国ドラマ・映画を直接選べます。ライブラリの作品に関するものが先頭に来ます（照合はこの PC の中だけ）。記事は単語をクリックして辞書を引け、訳も読めます。ほかに読書ランキング・作品ランキング・毎日と毎週の注目ワード・交流・対応リクエスト

<img src="images/readme/community.webp" width="100%" alt="コミュニティ：毎週のホットワード">

**チュートリアル・ツール・設定**：チュートリアルセンター（分類別のトピックに実画面のデモと手順、実際の画面で案内する「一緒にやってみる」）と各ページの「?」。ツールは用途別で、何が変わるか・元に戻せるかをカードごとに明記。設定は 6 グループ、ピンイン検索とリアルタイムプレビュー付きで、ダーク・ライト両テーマ

<table>
<tr>
<td width="50%"><img src="images/readme/tutorial.webp" alt="チュートリアル"></td>
<td width="50%"><img src="images/readme/tools.webp" alt="ツール"></td>
</tr>
<tr>
<td width="50%"><img src="images/readme/settings-dark.webp" alt="設定（ダーク）"></td>
<td width="50%"><img src="images/readme/settings-light.webp" alt="設定（ライト）"></td>
</tr>
</table>

ほかに、キャリブレーションを共有したプレイヤーの名が刻まれた 3D ページ **伝火碑（でんかひ）**、お気に入り・単語帳・進捗が同期される Web プロフィールもあります

## インストール

1. [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から Windows インストーラーをダウンロードして開きます。インストール済みの場合は MeguLit のアプリ内で更新してください
2. インストール先とショートカットを選んで「インストール」を押すと、コンポーネント（約 565 MB）のダウンロードが始まります。必要に応じて Microsoft Visual C++ x64 ランタイムもインストールします
3. ゲームフォルダを選び、作品を選んで「ゲーム起動」。**ウィンドウモード**で遊んでください。<kbd>Alt</kbd> + <kbd>T</kbd> でメニュー

シナリオ本文は日本語原文である必要があります。Windows 11 / 10 x64 と WebView2 Runtime が必要です。アップデートは自動で、プログラムだけを置き換えます

## The Seed と QQ グループ

**The Seed** はゲームとバージョンごとの数 KB の差分データです（コードなし、パスや個人情報なし）。MeguLit はゲームを見分けて調整済みの設定を使い、キャリブレーションは共有され、ホットアップデートで届きます。[`The Seed/`](../The%20Seed) には百作以上が入っています。詳しくは[中国語の節](guide-zh.md#zh-seed)へ

QQ グループ：**1131267542**（[Web から参加](https://qm.qq.com/q/C95LXYb5Sg)）。タイトルバーからも開けます

## よくある質問

- **フルスクリーンで翻訳が欠ける・文字がデスクトップに出る**：**ウィンドウモード**で遊んでください。排他フルスクリーンではオーバーレイを前面に保てません
- **文字化けする**：本文が日本語か確認し、<kbd>Alt</kbd> + <kbd>T</kbd> からテキストストリームを選び直してください
- **アップデートでデータは消える？**：消えません。プログラムだけを置き換えます
- **アップデートに失敗する／再起動しても古いバージョンのまま**：多くはウイルス対策ソフト（Windows セキュリティやほかの製品）の誤検知で、MeguLit のファイルがブロックまたは隔離されています。タスクトレイから MeguLit を終了し、隔離・保護の履歴からファイルを復元して、MeguLit のフォルダー（`MeguLit.exe` があるフォルダー）を除外に追加してください。そのあと MeguLit を開いて、もう一度アップデートを確認します。それでも駄目なら [Releases](https://github.com/ilynthn/MeguLit/releases/latest) から完全版をダウンロードしてすべて展開し、MeguLit を終了してから、展開した `MeguLit` フォルダーの中身をすべてインストール先フォルダーにコピーし、上書きしてください。ライブラリ、学習記録、設定、ダウンロード済みのランタイムは残ります。解決しない場合は、ウイルス対策ソフトに表示された脅威名と `logs\update.log` を添えて [Issue](https://github.com/ilynthn/MeguLit/issues) でお知らせください。ログ内のファイルパスと Windows ユーザー名は、先に削除するか `***` に置き換えてください

## リポジトリ構成

- `desktop/`：Tauri のデスクトップホスト（Rust）。ローカルサービスを起動し、ウィンドウを管理します
- `services/`、`core/`：ローカルサービスとコア。ゲーム識別、フック、読み、翻訳、辞書、Anki、設定
- `web/`：メイン画面。`web/reader/` はゲームの上に重ねるリーダー
- `native/`：ゲームに注入する C++ フック DLL と C# ヘルパー
- `engine/`：Rust 製のオフライン・シナリオリーダー
- `The Seed/`：作品・リリースごとの対応データ（設定のみ）
- `setup/`：インストーラー
- `relay/`：オンラインサービス（Cloudflare Worker）
- `site/`：公式サイトとダウンロードミラー
- `tools/`：ビルド、リリース、対応作業、保守用のツール
- `validation/`：テスト
- `docs/`：設計資料と作業ノート。入口は [docs/README.md](README.md)
- `vendor/`：改変した LunaHook のソースと旧版アプリ。参照用です
- `.github/`：CI と署名のワークフロー

GPL-3.0-or-later · [LICENSE](../LICENSE) · [THIRD-PARTY.md](../THIRD-PARTY.md)
