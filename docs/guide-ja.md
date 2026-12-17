<a id="ja"></a>

# 使い方

[MeguLit](../README.md) · [简体中文](guide-zh.md) · [English](guide-en.md) · [日本語](guide-ja.md) · [Releases](https://github.com/ilynthn/MeguLit/releases)

日本語のギャルゲーを遊ぶときに横で開いておくツールです。画面に出ている台詞をゲームから直接読み取るので（スクショや OCR は使いません）、その横にふりがなと訳文を付けます。分からない単語はゲーム画面の上でクリックすれば読みと意味が出て、クリックしてもシナリオは進みません。翻訳パッチが入っていれば、訳文はそのパッチのものを使います。

分からない一文は AI に文法を聞けますし、ボイス付きの台詞は原音で聞き直せます。調べた単語は単語帳に残り、スクショと原音付きの Anki カードにもできます。ゼロから始める人向けに五十音と文法の講座もあります。

ゲームは PC と Steam から自動で見つけ、自分の NAS やクラウド、よく使うダウンロードサイトからも入れられます。ゲームをしないときは、本棚で日本語のライトノベル・Web 小説・漫画を読んだり、日報でギャルゲーとラノベのニュースを見たりできます。

## 機能紹介

**ホーム**：あいさつ、レベル、学習カレンダー、累計読書。選んだ作品のカードとその台詞。**The Seed** と **QQ グループ**のカプセル

<img src="images/readme/home.webp" width="100%" alt="ホーム">

**ゲームライブラリ**：フォルダと Steam をスキャンして日本語原版の EXE を自動認識。シリーズはコレクションにまとまり、ブランド・ジャンル・テーマ・長さ・年代・プレイ状況・対応状況・エンジン・中国語の有無で件数付きの絞り込み（オフラインでも可）

<table>
<tr>
<td width="50%"><img src="images/readme/library.webp" alt="ゲームライブラリ"></td>
<td width="50%"><img src="images/readme/library-filters.webp" alt="絞り込み"></td>
</tr>
</table>

**ゲームを手に入れる**：NAS・クラウド・ダウンロードサイトを閲覧・検索・ダウンロード。ダウンロードは 1 つのパネルに。日本語データがなければワンクリックで取得。見つかった入手先を一覧にし、ハッシュ・安全な展開・本当に日本語で同じリリースかを確認してから配置し、元のファイルはバックアップして元に戻せます

<table>
<tr>
<td width="50%"><img src="images/readme/game-acquire.webp" alt="外部サイト / NAS / クラウド"></td>
<td width="50%"><img src="images/readme/downloads.webp" alt="ダウンロードパネル"></td>
</tr>
<tr>
<td colspan="2"><img src="images/readme/japanese-fetch.webp" alt="中国語版ガイド：PC 内の日本語版プログラムを検出"></td>
</tr>
</table>

**ゲーム詳細**：あらすじ、各サイトの評価と短評、読書記録、単語、保存した台詞、ゲーム資料。起動・日本語に切り替え・元の位置に表示の設定もここから

<img src="images/readme/game-detail.webp" width="100%" alt="ゲーム詳細">

**本棚**：小説と漫画を一緒に。ローカルの本・公開の日本語書籍ソース・自前の書庫・漫画をまとめて検索し、巻ごとにまとめて表示。EPUB・PDF・TXT と ZIP / CBZ / CBR / RAR / 7Z の漫画をそのまま開け、圧縮ファイルは展開不要

<table>
<tr>
<td width="50%"><img src="images/readme/bookshelf.webp" alt="本棚"></td>
<td width="50%"><img src="images/readme/book-search.webp" alt="統合検索"></td>
</tr>
</table>

**発見・書籍詳細・小説リーダー**：書誌検索、ランキング（小説家になろう・青空文庫・少年ジャンプ＋の公式無料話）、中国語タイトルからの原作検索、自前の書庫。すぐ読むか本棚へ。書籍詳細はホロカバーと日中英コミュニティの評価。Web 小説は日本語の段落ごとに中国語訳が下に並びます（自動で対応づけた人手翻訳、手持ちの TXT / EPUB / DOCX、または翻訳 API）。本・スクロール・文書の 3 モード、縦書き横書き、10 種の読書テーマ

<table>
<tr>
<td width="50%"><img src="images/readme/discover.webp" alt="発見"></td>
<td width="50%"><img src="images/readme/book-detail.webp" alt="書籍詳細"></td>
</tr>
<tr>
<td colspan="2"><img src="images/readme/novel-reader.webp" alt="小説リーダー（本モード・ルビ付き）"></td>
</tr>
</table>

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
<td colspan="2"><img src="images/readme/learning-review.webp" alt="復習"></td>
</tr>
<tr>
<td width="50%"><img src="images/readme/learning-kana.webp" alt="五十音"></td>
<td width="50%"><img src="images/readme/learning-grammar.webp" alt="文法"></td>
</tr>
</table>

**プロフィールとレベル**：背景・アバター・レベル・統計・好きなゲームのプロフィールカードをその場で編集。他の人の公開カードも見られます。レベルはホーム・学習・文法・プロフィールで共通の 1 本。「学習 → 成長」で今日の経験値の内訳と活動ごとの 1 日の上限を確認できます

<table>
<tr>
<td width="50%"><img src="images/readme/profile.webp" alt="プロフィールカード"></td>
<td width="50%"><img src="images/readme/level.webp" alt="学習 → 成長：レベルと経験値の内訳"></td>
</tr>
</table>

**日報とコミュニティ**：ギャルゲー・アニメ漫画・ライトノベルのニュースと毎日 20 語のホットワード。読書ランキング・作品ランキング・毎週のホットワード・交流・対応リクエスト

<table>
<tr>
<td width="50%"><img src="images/readme/daily.webp" alt="日報"></td>
<td width="50%"><img src="images/readme/community.webp" alt="コミュニティ：ライトノベルランキング（Bangumi）"></td>
</tr>
</table>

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

QQ グループ：**1131267542**（[Web から参加](https://qm.qq.com/q/C95LXYb5Sg)）。ホームのカプセルからも開けます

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
- `preserved/`：改変した LunaHook のソースと旧版アプリ。参照用です
- `.github/`：CI と署名のワークフロー

GPL-3.0-or-later · [LICENSE](../LICENSE) · [THIRD-PARTY.md](../THIRD-PARTY.md)
