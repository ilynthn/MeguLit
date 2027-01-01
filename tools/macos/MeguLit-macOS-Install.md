<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# MeguLit for macOS

## 中文

需要 macOS 12 或更新，并且 Safari 是 17 或更新（「系统设置」→「通用」→「软件更新」里更新）

1. 点左上角苹果菜单 →「关于本机」看芯片。Apple 芯片（M1、M2 这些）下载 `MeguLit-macOS-ARM64.zip`，Intel 处理器下载 `MeguLit-macOS-Intel.zip`
2. 双击 ZIP 解压，把 `MeguLit.app` 拖进「应用程序」
3. 双击 `MeguLit.app`。第一次会先验证，可能要等半分钟，然后弹出「未打开 MeguLit」，说 Apple 无法验证。这是因为 MeguLit 没有 Apple 的付费开发者签名，不是下载坏了。点「完成」，不要点「移到废纸篓」
4. 打开「系统设置」→「隐私与安全性」，拉到下面的「安全性」，在「已阻止 MeguLit」那一行点「仍要打开」，再点一次「仍要打开」并输入 Mac 的开机密码。以后双击就能直接打开。没看到这一行，就再双击一次 MeguLit，回来再看。[Apple 的说明](https://support.apple.com/zh-cn/102445)
5. macOS 14 或更早的系统也可以按住 Control 点 `MeguLit.app`，选「打开」，再点「打开」
6. 用自己的 Wine 或 CrossOver 启动游戏

关掉窗口后 MeguLit 还在屏幕右上角的菜单栏里，点那里的图标选「打开主页」就能叫回来。还是打不开的话，在访达里按 Command + Shift + G，粘贴 `~/Library/Logs/MeguLit`，把里面的 `startup.log` 发给我们

只有信任来源时才点「仍要打开」。想确认文件没被改过，在终端输入 `shasum -a 256` 和一个空格，拖入 ZIP 按回车，和[同版本官方发布页](https://github.com/ilynthn/MeguLit/releases)的 `SHA256SUMS-macOS.txt` 对比，不一样就别打开。系统说「已损坏」或发现恶意软件时也别打开，重新从官方发布页下载

本版用临时签名（ad hoc），没有 Developer ID 签名，也没经过 Apple 公证。数据保存在 `~/Library/Application Support/MeguLit`，与 `MeguLit Dev.app` 的数据分开，不自动迁移

## English

Requires macOS 12 or later with Safari 17 or later (update in System Settings → General → Software Update).

1. Open the Apple menu → About This Mac. Download `MeguLit-macOS-ARM64.zip` for Apple silicon (M1, M2 and so on) or `MeguLit-macOS-Intel.zip` for Intel.
2. Double-click the ZIP to unpack it and drag `MeguLit.app` to Applications.
3. Double-click `MeguLit.app`. The first time, macOS verifies it for up to half a minute and then says "MeguLit" Not Opened because Apple could not verify it. MeguLit has no paid Apple developer signature; the download is not broken. Click Done, not Move to Trash.
4. Open System Settings → Privacy & Security and scroll down to Security. Next to "MeguLit" was blocked, click Open Anyway, click Open Anyway again and enter your Mac password. From then on a double click opens it. If the line is missing, double-click MeguLit once more and look again. [Apple instructions](https://support.apple.com/en-us/102445)
5. On macOS 14 or earlier you can also Control-click `MeguLit.app`, choose Open and click Open.
6. Start your game with your own Wine or CrossOver installation.

After you close its window, MeguLit stays in the menu bar at the top right. Click its icon and choose Open home to bring it back. If it still does not open, press Command + Shift + G in Finder, paste `~/Library/Logs/MeguLit` and send us `startup.log`.

Click Open Anyway only if you trust the source. To check the file, type `shasum -a 256` and a space in Terminal, drag the ZIP into the window and press Return. Compare the result with `SHA256SUMS-macOS.txt` on the [official release page](https://github.com/ilynthn/MeguLit/releases) for the same version. Do not open the app if they differ. If macOS reports damage or malware, do not open it either; download it again from the official page.

This build uses an ad hoc signature. It has no Developer ID signature or Apple notarization. Data is stored in `~/Library/Application Support/MeguLit`, separate from the `MeguLit Dev.app` profile. There is no automatic migration.

## 日本語

macOS 12 以降と Safari 17 以降が必要です（「システム設定」→「一般」→「ソフトウェアアップデート」で更新できます）

1. Apple メニュー →「この Mac について」でチップを確認します。Apple シリコン（M1、M2 など）なら `MeguLit-macOS-ARM64.zip`、Intel なら `MeguLit-macOS-Intel.zip` をダウンロードします
2. ZIP をダブルクリックして展開し、`MeguLit.app` を「アプリケーション」に移します
3. `MeguLit.app` をダブルクリックします。初回は検証に 30 秒ほどかかることがあり、その後 Apple が検証できないため開けなかったと表示されます。MeguLit に Apple の有料の開発元署名がないためで、ファイルの破損ではありません。「ゴミ箱に入れる」ではなく「完了」をクリックします
4. 「システム設定」→「プライバシーとセキュリティ」を開き、下の「セキュリティ」まで進みます。MeguLit がブロックされたという行の「このまま開く」をクリックし、もう一度「このまま開く」をクリックして Mac のパスワードを入力します。次回からはダブルクリックで開きます。行がない場合は、MeguLit をもう一度ダブルクリックしてから確認してください。[Apple の手順](https://support.apple.com/ja-jp/102445)
5. macOS 14 以前では、Control キーを押しながら `MeguLit.app` をクリックし、「開く」を選んで「開く」をクリックする方法もあります
6. お使いの Wine または CrossOver でゲームを起動します

ウィンドウを閉じても、MeguLit は画面右上のメニューバーに残ります。アイコンをクリックして「ホームを開く」を選ぶと戻ります。それでも開けない場合は、Finder で Command + Shift + G を押して `~/Library/Logs/MeguLit` を貼り付け、中の `startup.log` をお送りください

「このまま開く」は、入手元を信頼できる場合だけクリックしてください。ファイルを確認するには、ターミナルで `shasum -a 256` の後にスペースを入れ、ZIP をドラッグして Return キーを押します。[公式リリースページ](https://github.com/ilynthn/MeguLit/releases)の同じバージョンの `SHA256SUMS-macOS.txt` と一致しない場合は開かないでください。破損やマルウェアが報告された場合も開かず、公式ページからダウンロードし直してください

このアプリはアドホック署名を使用しています。Developer ID による署名と Apple の公証はありません。データは `~/Library/Application Support/MeguLit` に保存され、`MeguLit Dev.app` のデータとは別です。自動移行は行いません
