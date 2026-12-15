<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# MeguLit for macOS

## 中文

1. 在苹果菜单的「关于本机」查看芯片。Apple 芯片下载 `MeguLit-macOS-ARM64.zip`，Intel 处理器下载 `MeguLit-macOS-Intel.zip`
2. 本版采用临时签名（ad hoc），未使用 Developer ID，也未经 Apple 公证。解压前，在终端输入 `shasum -a 256` 和一个空格，拖入 ZIP 并按回车。与[同版本官方发布页](https://github.com/ilynthn/MeguLit/releases)的 `SHA256SUMS-macOS.txt` 核对，摘要不符请勿打开
3. 解压，把 `MeguLit.app` 拖到「应用程序」并双击。首次打开时，macOS 可能提示无法验证开发者或无法确认 App 是否包含恶意软件。只有在信任来源并核对过文件后，才到「系统设置」→「隐私与安全性」，找到 MeguLit，点「仍要打开」，再点「打开」。如明确提示已损坏或检测到恶意软件，请停止安装。[Apple 说明](https://support.apple.com/zh-cn/102445)
4. 用自己的 Wine 或 CrossOver 启动游戏。正式版数据保存在 `~/Library/Application Support/MeguLit`，与 `MeguLit Dev.app` 的数据分开，不自动迁移

## English

1. Check About This Mac in the Apple menu. Choose `MeguLit-macOS-ARM64.zip` for Apple silicon or `MeguLit-macOS-Intel.zip` for Intel.
2. This build uses an ad hoc signature. It has no Developer ID signature or Apple notarization. In Terminal, type `shasum -a 256` followed by a space, drag the ZIP into the window and press Return. Compare the result with `SHA256SUMS-macOS.txt` on the [official release page](https://github.com/ilynthn/MeguLit/releases) for the same version. Stop if the hashes differ.
3. Unzip, drag `MeguLit.app` to Applications and double-click it. On first launch, macOS may say it cannot verify the developer or confirm that the app is free of malware. Proceed only if you trust the source and verified the file. In System Settings → Privacy & Security, find MeguLit, click Open Anyway and confirm with Open. Stop if macOS reports damage or detects malware. [Apple instructions](https://support.apple.com/en-us/102445)
4. Start your game with your own Wine or CrossOver installation. The release stores data in `~/Library/Application Support/MeguLit` and leaves the separate `MeguLit Dev.app` profile untouched. There is no automatic migration.

## 日本語

1. Apple メニューの「この Mac について」でチップを確認します。Apple シリコンなら `MeguLit-macOS-ARM64.zip`、Intel なら `MeguLit-macOS-Intel.zip` を選びます
2. このアプリはアドホック署名を使用しています。Developer ID による署名と Apple の公証はありません。ターミナルで `shasum -a 256` の後にスペースを入れ、ZIP をドラッグして Return キーを押します。[公式リリースページ](https://github.com/ilynthn/MeguLit/releases)の同じバージョンの `SHA256SUMS-macOS.txt` と一致しない場合は開かないでください
3. ZIP を展開し、`MeguLit.app` を「アプリケーション」に移してダブルクリックします。初回は、開発元を確認できない、またはマルウェアが含まれていないことを確認できないと表示される場合があります。入手元を信頼でき、ファイルを検証済みの場合に限り、「システム設定」→「プライバシーとセキュリティ」で MeguLit の「このまま開く」をクリックし、「開く」を選びます。破損やマルウェアの検出が報告された場合は中止してください。[Apple の手順](https://support.apple.com/ja-jp/102445)
4. お使いの Wine または CrossOver でゲームを起動します。正式版は `~/Library/Application Support/MeguLit` にデータを保存します。`MeguLit Dev.app` のデータとは別で、自動移行は行いません
