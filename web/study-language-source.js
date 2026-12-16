// SPDX-License-Identifier: GPL-3.0-or-later
/* 多语言学习 E: what the player sees when a chosen study language has no script in the game folder.
   One region, drawn inside whatever hosts it (the launch dialog, or the game page's right column), walks:
   缺什么 → 去下载站找 (only when the player asks) → 候选版本 → 第一次确认（下载，写明占用）→ 下载 / 解压 / 提取 / 校验 / 写入
   → 第二次确认（删除安装包，写明腾出多少）; or 用我的翻译设置试译 → the built-in samples → keep it, or deploy a local model with
   the shared picker (web/local-model-picker.js). services/language-source.cjs and services/study-model.cjs decide everything;
   this module only asks and draws. Their events (study-language-needed, language-source, study-model) land in one small store, so
   a region opened later, or on another page, picks up a download that is still running. */

const WORDS = {
  zh: {
    missingKicker: '缺少剧本', missingTitle: n => `游戏文件夹里没有${n}剧本`,
    missingText: n => `可以去下载站找${n}版，先找补丁再找整包；也可以用你的翻译设置先试译几句，看看效果。`,
    seenText: (n, s) => `游戏里读到的是${s}台词，没有对应的${n}。可以去下载站找${n}版，或者用你的翻译设置试译。`,
    search: '去下载站找', trial: '用我的翻译设置试译', back: '返回', retry: '重新查找', close: '完成',
    noSource: '还没认出游戏原文是哪种语言，读到几句台词后就能试译。',
    sitesKicker: '下载站', searching: n => `正在找${n}版…`, checkingLocal: '先核对本机已有的剧本，再查下载站目录。', searchingText: '只发送作品的公开信息（VNDB 或 Steam 编号），不发送游戏文件和台词。',
    busyText: '等这次下载结束后再来查。',
    found: n => `下载站 · 找到 ${n} 个`, pick: n => `选一个${n}版本`, patch: '补丁', edition: '整包', unknownSize: '大小未标注',
    editionNote: '没有找到补丁，下面是完整的游戏包；MeguLit 只从里面取剧本，不安装游戏。',
    verifyNote: '下载后才核对是不是你的这个版本；对不上就不写入。', partial: '有的下载站没有连上，结果可能不全。',
    next: '下一步',
    confirmKicker: '确认下载', confirmTitle: t => `下载「${t}」？`,
    factSource: '来源', factSize: '占用', factWrite: '写入',
    sizeText: s => `约 ${s}，先放在 MeguLit 的下载暂存区`, writeText: '只在游戏文件夹里新建一份剧本文件，不改动原有文件和存档',
    confirmText: '不运行安装程序。剧本写好、校验通过后，会再问你要不要删掉安装包。',
    download: s => s ? `确认下载 ${s}` : '确认下载',
    progressKicker: n => `正在获取${n}剧本`, steps: { download: '下载', unpack: '解压', extract: '提取', verify: '校验', write: '写入' },
    progressText: n => `可以先关掉这里或启动游戏；装好后游戏里的${n}一行会自动补上。`, cancel: '取消下载',
    of: (a, b) => `${a} / ${b}`,
    cleanupKicker: '确认清理', cleanupTitle: n => `${n}剧本已写好，校验通过`,
    cleanupText: s => `下载的安装包还留在下载暂存区。删掉可以腾出 ${s}；以后要重装需要重新下载。`,
    keep: '保留安装包', remove: s => s ? `删除，腾出 ${s}` : '删除安装包',
    cleanedKicker: '完成', cleanedTitle: n => `${n}剧本已就绪`, cleanedText: s => `安装包已删除，腾出 ${s}。`, keptText: '安装包保留在下载暂存区，随时可以再删。',
    keptKicker: '没有删除', keptTitle: '安装包没有删除',
    keptChanged: '剧本或安装包在你确认之后有变化，为安全起见保留原样。',
    where: '下载的文件在 MeguLit 数据目录的 data\\study-scripts\\downloads 里。',
    failKicker: '没有装上', failTitle: step => `在「${step}」这一步停下了`, untouched: '游戏文件夹没有改动。',
    failWhy: {
      download: '下载中断了，可能是网络或下载站的问题。', disk: '磁盘空间不够，放不下安装包。',
      'archive-reader': '安装包打不开：可能要密码，或是还不支持的格式。', coverage: '下载的剧本和你的游戏版本对不上，这个候选以后不再列出。',
      changed: '游戏文件或候选在途中有变化。', busy: '这部作品已经有一个下载在进行。', cancelled: '你取消了下载。'
    },
    cancelledKicker: '已取消', cancelledTitle: '下载已取消',
    noneKicker: '下载站', noneTitle: n => `没找到${n}版`,
    noneText: n => `常用下载站上没有这部作品的${n}补丁或整包。可以先用你的翻译设置试译。`,
    unsureTitle: '找到了条目，但对不上你的版本',
    unsureText: '下载站上有这部作品的条目，但平台、版本或作品（外传、移植版）对不上你的发行版，为了不装错没有列出。可以先试译。',
    offlineTitle: '下载站没有连上', offlineText: '网络或站点暂时访问不了。稍后再查，或者先试译。',
    lockedKicker: '暂时不能下载', lockedTitle: '还核对不了这部作品的剧本',
    locked: {
      identity: '这部作品还没有公开编号（VNDB 或 Steam），没法按编号在下载站上找。可以在作品资料里补上，或者先试译。',
      coverage: 'MeguLit 还核对不了这个引擎、这个版本的剧本，下载来的剧本没法确认每一句都对得上。可以先试译。',
      'read-only': '这个版本的剧本只能读取，没法确认写入后游戏能正常运行。可以先试译。',
      changed: '游戏文件在查找途中有变化，请重新查找。',
      'not-local': '本机没有找到这种语言的剧本，可以去下载站找。'
    },
    installedKicker: '已就绪', installedTitle: n => `${n}剧本已经装好`,
    trialKicker: (s, t) => `试译 · ${s} → ${t}`, trialTitle: '先用几句内置样例看看效果',
    trialText: '用你在「设置 → 翻译」里选好的服务，翻译 MeguLit 自带的样例句，不发送游戏台词。满意再让它翻译整部作品。',
    trialRun: '试译样例', trialBusy: '正在试译…', trialDone: '试译结果',
    trialKeep: '用它翻译这部作品', trialKept: n => `游戏里缺${n}的句子会用你的翻译设置实时补上。`,
    useLocal: '改用本机模型',
    trialFail: '试译没有通过',
    trialDisabled: '整句翻译已关闭。请到「设置 → 翻译」开启整句翻译，再使用这项服务。',
    trialWhy: {
      MODEL_PROVIDER: '还没有选翻译服务。可以在「设置 → 翻译」里填你自己的 API，或者改用本机模型。',
      MODEL_DIRECTION: '这个方向的样例 MeguLit 还没有准备。', MODEL_TRIAL: '译文里没有出现应有的内容，可能这个服务不擅长这个方向。',
      TRANSLATE_KEY: 'API 密钥无效或没有权限。', TRANSLATE_QUOTA: '翻译服务的额度用完了。', TRANSLATE_TIMEOUT: '翻译服务没有及时回应。',
      TRANSLATE_MODEL: '服务地址或模型名不对。', TRANSLATE_UNREACHABLE: '连不上翻译服务。', other: '翻译服务返回了错误。'
    },
    modelKicker: (s, t) => `本机模型 · ${s} → ${t}`, modelTitle: '选一个能翻这个方向的模型',
    modelText: '只列出支持这个方向、你的电脑能跑的模型。部署后会先试译样例，全部通过才换上，否则保留原来的设置。',
    modelSteps: { checking: '检查', downloading: '下载模型', verifying: '校验', runtime: '运行库', starting: '启动', trial: '试译' },
    modelReady: m => `已换成 ${m}，翻译设置已保存。`, modelFail: '部署没有完成，原来的翻译设置保持不变。',
    modelBusy: '已经有一个模型在部署，等它结束再选。', modelCancelled: '已取消部署，原来的翻译设置保持不变。',
    modelWhy: {
      MODEL_SETTINGS_CHANGED: '部署期间翻译设置被改过，为了不覆盖你的改动，没有换上新模型。',
      MODEL_CAPACITY: '这台电脑的显存或内存不够跑这个模型。', MODEL_PORT: '本机翻译端口被别的程序占用了。', MODEL_DOWNLOAD: '模型下载失败。',
      MODEL_INTEGRITY: '模型文件校验没有通过。', MODEL_START: '模型没能启动。', MODEL_TRIAL: '样例试译没有通过。', MODEL_DIRECTION: '这个模型不支持这个方向。',
      MODEL_RESTORE: '恢复原来的本机模型时出错，请在「设置 → 翻译」里检查。', other: '部署中途出错。'
    },
    cardTitle: '学习语言', open: '查看'
  },
  en: {
    missingKicker: 'Script missing', missingTitle: n => `No ${n} script in the game folder`,
    missingText: n => `Look for a ${n} release on the download sites, patches first, then full packages. Or try your translation settings on a few lines first.`,
    seenText: (n, s) => `The game shows ${s} lines with no ${n} to match. Look for a ${n} release on the download sites, or try your translation settings.`,
    search: 'Search download sites', trial: 'Try my translation settings', back: 'Back', retry: 'Search again', close: 'Done',
    noSource: 'MeguLit has not yet worked out which language the game text is in. Once a few lines have been read, you can try a translation.',
    busyText: 'Search again once that download has finished.',
    sitesKicker: 'Download sites', searching: n => `Looking for a ${n} release…`, checkingLocal: 'Checking the scripts already on this computer first, then the download site listings.', searchingText: 'Only the work’s public details (its VNDB or Steam ID) are sent. Your game files and lines are not.',
    found: n => `Download sites · ${n} found`, pick: n => `Choose a ${n} release`, patch: 'Patch', edition: 'Full package', unknownSize: 'Size not listed',
    editionNote: 'No patch was found, so these are full game packages. MeguLit only takes the script out of them and installs nothing.',
    verifyNote: 'Whether it matches your release is checked after the download. If it does not, nothing is written.', partial: 'Some download sites could not be reached, so this list may be incomplete.',
    next: 'Next',
    confirmKicker: 'Confirm download', confirmTitle: t => `Download “${t}”?`,
    factSource: 'From', factSize: 'Space', factWrite: 'Writes',
    sizeText: s => `About ${s}, kept in MeguLit’s download area first`, writeText: 'One new script file in the game folder. Existing files and saves stay as they are',
    confirmText: 'No installer is run. Once the script is written and checked, you will be asked whether to delete the package.',
    download: s => s ? `Download ${s}` : 'Download',
    progressKicker: n => `Getting the ${n} script`, steps: { download: 'Download', unpack: 'Unpack', extract: 'Extract', verify: 'Check', write: 'Write' },
    progressText: n => `You can close this or start the game. The ${n} line fills in by itself once it is installed.`, cancel: 'Cancel download',
    of: (a, b) => `${a} / ${b}`,
    cleanupKicker: 'Confirm clean-up', cleanupTitle: n => `${n} script written and checked`,
    cleanupText: s => `The downloaded package is still in the download area. Deleting it frees ${s}; reinstalling later means downloading it again.`,
    keep: 'Keep the package', remove: s => s ? `Delete, free ${s}` : 'Delete the package',
    cleanedKicker: 'Done', cleanedTitle: n => `${n} script ready`, cleanedText: s => `Package deleted, ${s} freed.`, keptText: 'The package stays in the download area. You can delete it later.',
    keptKicker: 'Not deleted', keptTitle: 'The package was not deleted',
    keptChanged: 'The script or the package changed after you confirmed, so everything was left as it was.',
    where: 'Downloaded files are in data\\study-scripts\\downloads inside MeguLit’s data folder.',
    failKicker: 'Not installed', failTitle: step => `Stopped at “${step}”`, untouched: 'Your game folder was not changed.',
    failWhy: {
      download: 'The download broke off. The network or the site may be the cause.', disk: 'There is not enough disk space for the package.',
      'archive-reader': 'The package could not be opened. It may need a password or use a format not supported yet.', coverage: 'The script does not match your release. This candidate will not be listed again.',
      changed: 'The game files or the candidate changed along the way.', busy: 'Another download for this work is already running.', cancelled: 'You cancelled the download.'
    },
    cancelledKicker: 'Cancelled', cancelledTitle: 'Download cancelled',
    noneKicker: 'Download sites', noneTitle: n => `No ${n} release found`,
    noneText: n => `The download sites have no ${n} patch or package for this work. You can try your translation settings first.`,
    unsureTitle: 'Listings found, but none match your release',
    unsureText: 'There are listings for this work, but their platform, version or title (a side story or a port) differs from your release, so they are left out to avoid a wrong install. You can try your translation settings.',
    offlineTitle: 'The download sites could not be reached', offlineText: 'The network or the sites are unavailable right now. Search again later, or try your translation settings.',
    lockedKicker: 'Download not available', lockedTitle: 'This work’s script cannot be checked yet',
    locked: {
      identity: 'This work has no public ID yet (VNDB or Steam), so the sites cannot be searched by it. Add one under the work’s details, or try your translation settings.',
      coverage: 'MeguLit cannot yet check scripts for this engine and release, so a downloaded script could not be matched line by line. Try your translation settings.',
      'read-only': 'This release’s script can only be read; MeguLit cannot confirm the game still runs with a new one. Try your translation settings.',
      changed: 'The game files changed during the search. Search again.',
      'not-local': 'No script in this language was found on this computer. You can search the download sites.'
    },
    installedKicker: 'Ready', installedTitle: n => `${n} script installed`,
    trialKicker: (s, t) => `Trial · ${s} → ${t}`, trialTitle: 'Try a few built-in sample lines first',
    trialText: 'Your service from Settings → Translation translates MeguLit’s own sample lines. No game text is sent. Keep it for the whole work only if you like the result.',
    trialRun: 'Translate samples', trialBusy: 'Translating…', trialDone: 'Trial result',
    trialKeep: 'Use it for this work', trialKept: n => `Lines missing ${n} in the game will be translated live with your settings.`,
    useLocal: 'Use a local model',
    trialFail: 'The trial did not pass',
    trialDisabled: 'Turn on full-sentence translation in Settings → Translation before using this service.',
    trialWhy: {
      MODEL_PROVIDER: 'No translation service is chosen yet. Add your own API under Settings → Translation, or use a local model.',
      MODEL_DIRECTION: 'MeguLit has no sample lines for this direction yet.', MODEL_TRIAL: 'The translation did not contain what it should. This service may not handle this direction well.',
      TRANSLATE_KEY: 'The API key is invalid or lacks permission.', TRANSLATE_QUOTA: 'The translation service has run out of quota.', TRANSLATE_TIMEOUT: 'The translation service did not answer in time.',
      TRANSLATE_MODEL: 'The service address or model name is wrong.', TRANSLATE_UNREACHABLE: 'The translation service cannot be reached.', other: 'The translation service returned an error.'
    },
    modelKicker: (s, t) => `Local model · ${s} → ${t}`, modelTitle: 'Choose a model for this direction',
    modelText: 'Only models that support this direction and fit this computer are listed. After setup the sample lines are translated; the model is switched in only if all of them pass, otherwise your settings stay as they were.',
    modelSteps: { checking: 'Check', downloading: 'Download', verifying: 'Verify', runtime: 'Runtime', starting: 'Start', trial: 'Trial' },
    modelReady: m => `Switched to ${m}. Translation settings saved.`, modelFail: 'Setup did not finish. Your translation settings stay as they were.',
    modelBusy: 'Another model is being set up. Choose once it has finished.', modelCancelled: 'Setup cancelled. Your translation settings stay as they were.',
    modelWhy: {
      MODEL_SETTINGS_CHANGED: 'Your translation settings changed during setup, so the new model was not switched in over your change.',
      MODEL_CAPACITY: 'This computer does not have enough video memory or memory for this model.', MODEL_PORT: 'Another program is using the local translation port.', MODEL_DOWNLOAD: 'The model download failed.',
      MODEL_INTEGRITY: 'The model file failed its check.', MODEL_START: 'The model did not start.', MODEL_TRIAL: 'The sample translation did not pass.', MODEL_DIRECTION: 'This model does not support this direction.',
      MODEL_RESTORE: 'Restoring your previous local model failed. Check Settings → Translation.', other: 'Something went wrong during setup.'
    },
    cardTitle: 'Study languages', open: 'Open'
  },
  ja: {
    missingKicker: '台本なし', missingTitle: n => `ゲームフォルダに${n}の台本がありません`,
    missingText: n => `ダウンロードサイトで${n}版を探せます（パッチを先に、次に完全版）。翻訳設定で数行だけ試訳して確かめることもできます。`,
    seenText: (n, s) => `ゲームには${s}の台詞があり、対応する${n}がありません。ダウンロードサイトで${n}版を探すか、翻訳設定で試訳できます。`,
    search: 'ダウンロードサイトで探す', trial: '翻訳設定で試訳する', back: '戻る', retry: 'もう一度探す', close: '完了',
    noSource: 'ゲームの原文が何語かまだ分かりません。台詞を何行か読み取ったあとで試訳できます。',
    busyText: 'そのダウンロードが終わってから、もう一度探してください。',
    sitesKicker: 'ダウンロードサイト', searching: n => `${n}版を探しています…`, checkingLocal: 'まずこのパソコンにある台本を確認し、次にダウンロードサイトの目録を調べます。', searchingText: '送るのは作品の公開情報（VNDB か Steam の ID）だけで、ゲームファイルや台詞は送りません。',
    found: n => `ダウンロードサイト · ${n} 件`, pick: n => `${n}版を選ぶ`, patch: 'パッチ', edition: '完全版', unknownSize: 'サイズ不明',
    editionNote: 'パッチが見つからなかったため、完全版のパッケージを表示しています。MeguLit は台本だけを取り出し、ゲームはインストールしません。',
    verifyNote: 'お使いの版と一致するかはダウンロード後に確認し、一致しなければ書き込みません。', partial: '一部のダウンロードサイトに接続できなかったため、結果が欠けている可能性があります。',
    next: '次へ',
    confirmKicker: 'ダウンロードの確認', confirmTitle: t => `「${t}」をダウンロードしますか？`,
    factSource: '取得元', factSize: '使用容量', factWrite: '書き込み',
    sizeText: s => `約 ${s}。まず MeguLit のダウンロード領域に置きます`, writeText: 'ゲームフォルダに台本ファイルを 1 つ新しく作るだけで、既存のファイルとセーブには触れません',
    confirmText: 'インストーラーは実行しません。台本を書き込んで検証したあと、パッケージを削除するかもう一度確認します。',
    download: s => s ? `${s} をダウンロード` : 'ダウンロード',
    progressKicker: n => `${n}の台本を取得中`, steps: { download: 'ダウンロード', unpack: '展開', extract: '抽出', verify: '検証', write: '書き込み' },
    progressText: n => `ここを閉じても、ゲームを起動しても構いません。入り次第、ゲーム内の${n}の行が自動で表示されます。`, cancel: 'ダウンロードを中止',
    of: (a, b) => `${a} / ${b}`,
    cleanupKicker: '後片付けの確認', cleanupTitle: n => `${n}の台本を書き込み、検証しました`,
    cleanupText: s => `ダウンロードしたパッケージはダウンロード領域に残っています。削除すると ${s} 空きます。再インストールには再ダウンロードが必要です。`,
    keep: 'パッケージを残す', remove: s => s ? `削除して ${s} 空ける` : 'パッケージを削除',
    cleanedKicker: '完了', cleanedTitle: n => `${n}の台本の準備ができました`, cleanedText: s => `パッケージを削除し、${s} 空きました。`, keptText: 'パッケージはダウンロード領域に残しています。あとで削除できます。',
    keptKicker: '削除していません', keptTitle: 'パッケージは削除していません',
    keptChanged: '確認のあとで台本かパッケージが変わったため、安全のためそのままにしました。',
    where: 'ダウンロードしたファイルは MeguLit のデータフォルダ内の data\\study-scripts\\downloads にあります。',
    failKicker: '入りませんでした', failTitle: step => `「${step}」の段階で止まりました`, untouched: 'ゲームフォルダは変更していません。',
    failWhy: {
      download: 'ダウンロードが途切れました。ネットワークかサイトの問題かもしれません。', disk: 'パッケージを置くディスク容量が足りません。',
      'archive-reader': 'パッケージを開けません。パスワードが必要か、未対応の形式です。', coverage: '台本がお使いの版と一致しません。この候補は今後表示しません。',
      changed: '途中でゲームファイルか候補が変わりました。', busy: 'この作品のダウンロードがすでに進行中です。', cancelled: 'ダウンロードを中止しました。'
    },
    cancelledKicker: '中止', cancelledTitle: 'ダウンロードを中止しました',
    noneKicker: 'ダウンロードサイト', noneTitle: n => `${n}版は見つかりませんでした`,
    noneText: n => `ダウンロードサイトにこの作品の${n}パッチや完全版はありません。まず翻訳設定で試訳できます。`,
    unsureTitle: '項目はありましたが、お使いの版と一致しません',
    unsureText: 'この作品の項目はありますが、プラットフォーム・バージョン・作品（外伝や移植版）がお使いの版と違うため、誤インストールを避けて表示していません。翻訳設定で試訳できます。',
    offlineTitle: 'ダウンロードサイトに接続できません', offlineText: 'ネットワークかサイトに今つながりません。あとで探すか、翻訳設定で試訳してください。',
    lockedKicker: 'まだダウンロードできません', lockedTitle: 'この作品の台本はまだ確認できません',
    locked: {
      identity: 'この作品にはまだ公開 ID（VNDB か Steam）がなく、サイトを ID で探せません。作品情報で追加するか、翻訳設定で試訳してください。',
      coverage: 'このエンジン・この版の台本は MeguLit がまだ確認できず、ダウンロードした台本が一行ずつ一致するか確かめられません。翻訳設定で試訳してください。',
      'read-only': 'この版の台本は読み取りだけで、書き込んでもゲームが動くか確認できません。翻訳設定で試訳してください。',
      changed: '検索中にゲームファイルが変わりました。もう一度探してください。',
      'not-local': 'このパソコンにこの言語の台本は見つかりませんでした。ダウンロードサイトで探せます。'
    },
    installedKicker: '準備完了', installedTitle: n => `${n}の台本は導入済みです`,
    trialKicker: (s, t) => `試訳 · ${s} → ${t}`, trialTitle: 'まず内蔵の例文で試す',
    trialText: '「設定 → 翻訳」で選んだサービスで、MeguLit 内蔵の例文を訳します。ゲームの台詞は送りません。気に入ったら作品全体に使えます。',
    trialRun: '例文を試訳', trialBusy: '試訳中…', trialDone: '試訳の結果',
    trialKeep: 'この作品に使う', trialKept: n => `ゲーム内で${n}がない台詞は、翻訳設定でその場で訳します。`,
    useLocal: 'ローカルモデルを使う',
    trialFail: '試訳が通りませんでした',
    trialDisabled: '「設定 → 翻訳」で全文翻訳をオンにしてから、このサービスを使ってください。',
    trialWhy: {
      MODEL_PROVIDER: '翻訳サービスがまだ選ばれていません。「設定 → 翻訳」で自分の API を入れるか、ローカルモデルを使ってください。',
      MODEL_DIRECTION: 'この方向の例文はまだ用意していません。', MODEL_TRIAL: '訳文に必要な内容がありません。このサービスはこの方向が苦手かもしれません。',
      TRANSLATE_KEY: 'API キーが無効か、権限がありません。', TRANSLATE_QUOTA: '翻訳サービスの利用枠を使い切りました。', TRANSLATE_TIMEOUT: '翻訳サービスが時間内に応答しませんでした。',
      TRANSLATE_MODEL: 'サービスのアドレスかモデル名が違います。', TRANSLATE_UNREACHABLE: '翻訳サービスに接続できません。', other: '翻訳サービスがエラーを返しました。'
    },
    modelKicker: (s, t) => `ローカルモデル · ${s} → ${t}`, modelTitle: 'この方向を訳せるモデルを選ぶ',
    modelText: 'この方向に対応し、このパソコンで動くモデルだけを表示します。導入後に例文を試訳し、すべて通った場合だけ切り替えます。通らなければ設定は元のままです。',
    modelSteps: { checking: '確認', downloading: 'ダウンロード', verifying: '検証', runtime: 'ランタイム', starting: '起動', trial: '試訳' },
    modelReady: m => `${m} に切り替え、翻訳設定を保存しました。`, modelFail: '導入が完了しませんでした。翻訳設定は元のままです。',
    modelBusy: '別のモデルを導入中です。終わってから選んでください。', modelCancelled: '導入を中止しました。翻訳設定は元のままです。',
    modelWhy: {
      MODEL_SETTINGS_CHANGED: '導入中に翻訳設定が変更されたため、その変更を上書きしないよう新しいモデルには切り替えませんでした。',
      MODEL_CAPACITY: 'このパソコンの VRAM かメモリが足りません。', MODEL_PORT: 'ローカル翻訳のポートを別のプログラムが使っています。', MODEL_DOWNLOAD: 'モデルのダウンロードに失敗しました。',
      MODEL_INTEGRITY: 'モデルファイルの検証に失敗しました。', MODEL_START: 'モデルを起動できませんでした。', MODEL_TRIAL: '例文の試訳が通りませんでした。', MODEL_DIRECTION: 'このモデルはこの方向に対応していません。',
      MODEL_RESTORE: '元のローカルモデルに戻せませんでした。「設定 → 翻訳」を確認してください。', other: '導入の途中でエラーが起きました。'
    },
    cardTitle: '学習言語', open: '開く'
  }
};
export const COPY = WORDS;
const STEPS = ['download', 'unpack', 'extract', 'verify', 'write'];
const MODEL_STEPS = ['checking', 'downloading', 'verifying', 'runtime', 'starting', 'trial'];
const escText = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function bytes(n, locale = 'zh') {
  if (!(n > 0)) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'], i = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)));
  return new Intl.NumberFormat(locale, { maximumFractionDigits: i >= 3 ? 1 : 0 }).format(n / 1024 ** i) + ' ' + units[i];
}
const languageName = (tag, locale) => { try { return new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' }).of(tag) || tag; } catch { return tag; } };
const codeOf = error => (/[A-Z][A-Z_]{3,}/.exec(String(error?.message || error || '')) || [''])[0];

/* ---------- the store: the latest word from the service, by game and language ---------- */
const jobs = new Map(), needs = new Map(), bus = new EventTarget();
let model = null;
const jobKey = (id, language) => id + '\n' + language;
export function studyLanguageEvent(kind, data) {
  if (!data || typeof data !== 'object') return;
  /* this region serves study mode only; play mode keeps its own launch check */
  const learn = (data.mode ?? 'learn') === 'learn';
  if (kind === 'study-language-needed' && learn && data.id && Array.isArray(data.languages)) {
    /* targets is every language this launch still lacks; languages only the ones this event adds. An empty source waits for evidence: never guess Japanese */
    const before = needs.get(data.id), seen = [...new Set([...(before?.languages || []), ...data.languages])];
    needs.set(data.id, { sourceLanguage: data.sourceLanguage || before?.sourceLanguage || '', languages: Array.isArray(data.targets) && data.targets.length ? [...new Set(data.targets)] : seen, at: Date.now() });
  }
  if (kind === 'language-source' && learn && data.id && data.language && data.token) jobs.set(jobKey(data.id, data.language), data);
  if (kind === 'study-model') model = data;
  bus.dispatchEvent(new CustomEvent('change', { detail: { kind, data } }));
}
export const studyLanguageState = id => ({ need: needs.get(id) || null, jobs: [...jobs.values()].filter(j => j.id === id), model });
/* the main window hears the three events once (web/app.js); the service sends them to every window */
export function listenStudyLanguage(invoke) {
  const internals = window.__TAURI_INTERNALS__;
  if (!internals?.transformCallback) return;
  for (const kind of ['study-language-needed', 'language-source', 'study-model']) {
    const handler = internals.transformCallback(response => studyLanguageEvent(kind, response?.payload));
    invoke('plugin:event|listen', { event: kind, target: { kind: 'Any' }, handler }).catch(() => {});
  }
}

/* ---------- the region ---------- */
/* missing: the languages the folder lacks (one or two); sourceLanguage: the language the folder's script has.
   origin 'launch' (the launch dialog) or 'game' (the game page, after the game asked through study-language-needed). */
export function mountLanguageSource({ host, id, api, locale = 'zh', esc = escText, missing, sourceLanguage = '', origin = 'launch', onInstalled = () => {}, onLayout = () => {}, toast = () => {} }) {
  const w = WORDS[locale] || WORDS.zh, name = tag => languageName(tag, locale);
  const targets = [...new Set(missing)].slice(0, 2);
  let lang = targets[0], names = targetNames(), completed = false;
  function targetNames() { return targets.map(name).join(locale === 'en' ? ' and ' : '・'); }
  const box = document.createElement('section');
  box.className = 'study-source'; box.dataset.studySource = ''; box.setAttribute('aria-live', 'polite');
  host.append(box);
  let gone = false, timer = 0, picker = null, view = '', chosen = null, offered = [], sites = null, job = null, lastModelStep = 'checking', asked = 0;
  /* the trial needs a known source language; until the game shows one, only the download sites are offered */
  const trialButton = () => sourceLanguage ? button(w.trial, 'trial') : '';
  /* sentences of one message: a space between them in English only */
  const join = parts => parts.filter(Boolean).join(locale === 'en' ? ' ' : '');

  /* the same buttons as the launch dialog around it: a quiet glass pill, and the warm one with ✦ for the step that goes ahead */
  const button = (label, act, kind = 'secondary') => kind === 'primary'
    ? `<button type="button" class="mg-btn-primary ss-primary" data-ss="${act}"><span aria-hidden="true">✦</span>${esc(label)}</button>`
    : `<button type="button" class="secondary" data-ss="${act}">${esc(label)}</button>`;
  function paint(next, { kicker = '', tone = '', title = '', text = '', body = '', actions = '' }) {
    if (gone) return;
    const wide = next === 'model';
    view = next; box.dataset.view = next;
    box.innerHTML = `<p class="ss-kicker"${tone ? ` data-tone="${tone}"` : ''}>${esc(kicker)}</p>${title ? `<h3 class="ss-title">${esc(title)}</h3>` : ''}${text ? `<p class="ss-text">${text}</p>` : ''}${body}${actions ? `<div class="ss-actions">${actions}</div>` : ''}`;
    box.toggleAttribute('data-wide', wide);
    onLayout({ wide, view: next });
  }

  function notice() {
    ++asked;
    stopPicker();
    const seen = needs.get(id), from = seen?.sourceLanguage || sourceLanguage;
    paint('notice', {
      kicker: w.missingKicker, title: w.missingTitle(names),
      text: esc(origin === 'game' && seen && from ? w.seenText(names, name(from)) : w.missingText(names)),
      body: sourceLanguage ? '' : `<p class="ss-note">${esc(w.noSource)}</p>`,
      actions: searchButtons() + trialButton()
    });
  }

  /* ---------- the download sites ---------- */
  function searchButtons() {
    if (targets.length < 2) return button(w.search, 'search');
    return targets.map(tag => button(w.search + ' · ' + name(tag), tag === lang ? 'search' : 'other')).join('');
  }
  const call = (operation, extra = {}) => api('language_source', { id, language: lang, mode: 'learn', operation, ...extra });
  async function siteNames() {
    if (sites) return sites;
    const list = await api('remote_game_library', { operation: 'sites' }).then(r => r?.sites || []).catch(() => []);
    return (sites = new Map(list.map(s => [s.id, (s.hosts && s.hosts[0]) || s.name || s.id])));
  }
  async function search() {
    /* each lookup supersedes the last one on the service; here too, so a slow earlier reply never paints over a newer one */
    const mine = ++asked;
    chosen = null; offered = [];
    paint('searching', { kicker: w.sitesKicker, title: w.searching(name(lang)), text: esc(w.checkingLocal), body: '<div class="ss-wait" aria-hidden="true"><i></i></div>', actions: button(w.back, 'notice') });
    let result;
    try { result = await call('search'); } catch { result = { status: 'failed', reason: 'catalog' }; }
    if (gone || mine !== asked || view !== 'searching') return;
    outcome(result);
  }
  async function requestConsent(mine) {
    const { askSiteConsent } = await import('./remote-games.js');
    if (gone || mine !== asked) return;
    const yes = await askSiteConsent({ api, locale });
    if (gone || mine !== asked) return;
    return yes ? search() : notice();
  }
  function outcome(result) {
    if (result.status === 'consent') return requestConsent(asked);
    const again = targets.length > 1 ? searchButtons() : button(w.retry, 'search'), trial = trialButton();
    if (result.status === 'available' && result.candidates?.length) return results(result);
    if (result.status === 'installed' || result.status === 'local') return ready(result);
    if (result.status === 'failed' && result.reason === 'busy') return paint('busy', { kicker: w.sitesKicker, title: w.failWhy.busy, text: esc(w.busyText), actions: button(w.back, 'notice') + trial });
    if (result.status === 'failed') return paint('offline', { kicker: w.noneKicker, title: w.offlineTitle, text: esc(w.offlineText), actions: again + trial });
    if (result.status === 'no-match' && result.reason === 'not-verified') return paint('unsure', { kicker: w.noneKicker, title: w.unsureTitle, text: esc(w.unsureText), actions: again + trial });
    if (result.status === 'no-match') return paint('none', { kicker: w.noneKicker, title: w.noneTitle(name(lang)), text: esc(w.noneText(name(lang))), actions: again + trial });
    /* unverified: the local check cannot vouch for this script yet. That never means the work exists in one language only */
    const why = w.locked[result.reason] || w.locked.coverage, searchable = ['changed', 'not-local'].includes(result.reason);
    paint('locked', { kicker: w.lockedKicker, title: result.reason === 'not-local' ? w.missingTitle(name(lang)) : w.lockedTitle, text: esc(why), actions: (searchable ? again : button(w.back, 'notice')) + trial });
  }
  async function results(result, mine = asked) {
    const names = await siteNames();
    if (gone || mine !== asked) return;
    offered = result.candidates;
    chosen = offered.find(c => c.token === chosen?.token) || offered[0];
    const rows = offered.map(c => `<label class="ss-candidate"><input type="radio" name="ss-pick" value="${esc(c.token)}"${c === chosen ? ' checked' : ''}>
      <span class="ss-candidate-main"><strong>${esc(c.title)}</strong><small><span>${esc(names.get(c.site) || c.site)}</span><span data-kind="${esc(c.source)}">${esc(c.source === 'patch' ? w.patch : w.edition)}</span></small></span>
      <span class="ss-size">${esc(bytes(c.size, locale) || w.unknownSize)}</span></label>`).join('');
    const notes = [offered[0].source === 'edition' ? w.editionNote : '', w.verifyNote, result.partial ? w.partial : ''].filter(Boolean).map(n => `<p class="ss-note">${esc(n)}</p>`).join('');
    paint('results', { kicker: w.found(offered.length), title: w.pick(name(lang)), body: `<fieldset class="ss-candidates">${rows}</fieldset>${notes}`, actions: button(w.back, 'notice') + button(w.next, 'confirm', 'primary') });
    box.querySelector('.ss-candidates').onchange = event => { chosen = offered.find(c => c.token === event.target.value) || chosen; };
  }
  async function confirmDownload() {
    if (!chosen) return;
    const names = await siteNames(), size = bytes(chosen.size, locale);
    paint('confirm', {
      kicker: w.confirmKicker, title: w.confirmTitle(chosen.title), text: esc(w.confirmText),
      body: `<dl class="ss-facts"><div><dt>${esc(w.factSource)}</dt><dd>${esc([names.get(chosen.site) || chosen.site, chosen.source === 'patch' ? w.patch : w.edition].join(' · '))}</dd></div>
        <div><dt>${esc(w.factSize)}</dt><dd>${esc(size ? w.sizeText(size) : w.unknownSize)}</dd></div><div><dt>${esc(w.factWrite)}</dt><dd>${esc(w.writeText)}</dd></div></dl>`,
      actions: button(w.back, 'results') + button(w.download(size), 'download', 'primary')
    });
  }
  async function startDownload() {
    const mine = ++asked;
    const go = box.querySelector('[data-ss=download]');
    if (go) go.disabled = true;
    let result;
    try { result = await call('download', { token: chosen.token, confirmed: true }); } catch { result = { status: 'failed', reason: 'download' }; }
    if (gone || mine !== asked) return;
    if (result.status === 'consent') return requestConsent(mine);
    if (result.token) { job = result; jobs.set(jobKey(id, lang), result); return progress(); }
    /* the service still wants the yes: stay on the same candidate and ask again */
    if (result.status === 'available' && result.reason === 'confirmation') return confirmDownload();
    if (result.status === 'failed' && result.reason !== 'busy') return failed(result);
    outcome(result);
  }

  /* ---------- the five steps ---------- */
  function stepList(list, labels, current, failedAt) {
    const at = current === 'done' ? list.length : list.indexOf(current);
    return `<ol class="ss-steps">${list.map((s, i) => `<li data-mark="${failedAt && i === at ? 'failed' : i < at ? 'done' : i === at ? 'now' : ''}">${esc(labels[s])}</li>`).join('')}</ol>`;
  }
  const stepOf = j => j.step || (j.status === 'downloading' ? 'download' : j.status === 'verifying' ? 'verify' : j.reason === 'archive-reader' ? 'unpack' : j.reason === 'coverage' ? 'verify' : 'download');
  function progress() {
    clearTimeout(timer);
    if (!job || gone) return;
    /* the store follows what this region learned, so a region opened later starts from here */
    if (job.token) jobs.set(jobKey(id, lang), job);
    /* only an installed job that the service says can be cleaned asks the second question */
    if (job.status === 'installed') return job.canDelete === true ? cleanup() : installed();
    if (job.status === 'cleaned') return cleaned();
    if (job.status === 'failed' || job.status === 'kept') return failed(job);
    const step = stepOf(job), p = job.total > 0 ? Math.min(100, Math.floor(job.received / job.total * 100)) : 0;
    const bar = step === 'download' ? `<div class="ss-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span><i style="width:${p}%"></i></span><small>${esc(job.total ? w.of(bytes(job.received, locale) || '0 B', bytes(job.total, locale)) : '')}</small></div>` : '';
    if (view === 'progress' && box.querySelector('.ss-steps')) {
      box.querySelector('.ss-steps').outerHTML = stepList(STEPS, w.steps, step);
      const old = box.querySelector('.ss-bar');
      if (old && bar) { old.querySelector('i').style.width = p + '%'; old.setAttribute('aria-valuenow', p); old.querySelector('small').textContent = job.total ? w.of(bytes(job.received, locale) || '0 B', bytes(job.total, locale)) : ''; }
      else if (old) old.remove();
      else if (bar) box.querySelector('.ss-steps').insertAdjacentHTML('afterend', bar);
    } else paint('progress', { kicker: w.progressKicker(name(lang)), body: stepList(STEPS, w.steps, step) + bar, text: esc(w.progressText(name(lang))), actions: button(w.cancel, 'cancel') });
    timer = setTimeout(poll, 1000);
  }
  async function poll() {
    if (gone || !job) return;
    let next = null;
    try { next = await call('status', { token: job.token }); } catch { /* the event or the next poll tells */ }
    if (gone || !job || !['progress', 'cleanup'].includes(view)) return;
    if (next?.token === job.token) job = { ...job, ...next };
    else if (next?.status && !next.token) {
      /* the service no longer holds this job (it restarted): it answered from the game folder instead */
      jobs.delete(jobKey(id, lang)); job = null;
      return outcome(next);
    }
    progress();
  }
  function markInstalled() {
    if (completed) return;
    completed = true;
    onInstalled(lang);
  }
  function cleanup() {
    const size = bytes(job.total, locale);
    paint('cleanup', { kicker: w.cleanupKicker, title: w.cleanupTitle(name(lang)), text: esc(size ? w.cleanupText(size) : w.keptText), body: stepList(STEPS, w.steps, 'done'),
      actions: button(w.keep, 'keep') + (job.canDelete !== false ? button(w.remove(size || ''), 'clean', 'primary') : '') });
    markInstalled();
  }
  async function clean() {
    const go = box.querySelector('[data-ss=clean]');
    if (go) go.disabled = true;
    let result;
    try { result = await call('delete', { token: job.token, confirmed: true }); } catch { result = { status: 'kept', reason: 'changed' }; }
    if (gone) return;
    const size = bytes(job.total, locale);
    jobs.delete(jobKey(id, lang));
    if (result.status === 'cleaned') return cleaned();
    paint('kept', { kicker: w.keptKicker, tone: 'warn', title: w.keptTitle, text: esc(join([w.keptChanged, w.where])), actions: button(w.close, 'done') });
  }
  function cleaned() {
    markInstalled();
    const size = bytes(job?.total, locale);
    jobs.delete(jobKey(id, lang));
    paint('cleaned', { kicker: w.cleanedKicker, title: w.cleanedTitle(name(lang)), text: esc(size ? w.cleanedText(size) : ''), actions: button(w.close, 'done') });
  }
  /* written and checked, but nothing the service would let us delete (an install found again after a restart, or files it no longer vouches for) */
  function installed() {
    jobs.delete(jobKey(id, lang));
    paint('ready', { kicker: w.installedKicker, title: w.installedTitle(name(lang)), body: stepList(STEPS, w.steps, 'done'), actions: button(w.close, 'done') });
    markInstalled();
  }
  function ready() {
    paint('ready', { kicker: w.installedKicker, title: w.installedTitle(name(lang)), actions: button(w.close, 'done') });
    markInstalled();
  }
  function failed(result) {
    jobs.delete(jobKey(id, lang));
    const left = result.received > 0 || (result.step && result.step !== 'download');
    if (result.status === 'kept') {
      /* kept: cancelled, or the clean-up was not confirmed, or its conditions no longer hold. Nothing was deleted either way */
      if (result.reason === 'cancelled') return paint('failed', { kicker: w.cancelledKicker, title: w.cancelledTitle, text: esc(join([w.failWhy.cancelled, w.untouched, left ? w.where : ''])), actions: button(w.retry, 'search') + trialButton() });
      return paint('kept', { kicker: w.keptKicker, tone: 'warn', title: w.keptTitle, text: esc(join([result.reason === 'changed' ? w.keptChanged : w.keptText, w.where])), actions: button(w.close, 'done') });
    }
    const reason = result.reason || 'download', step = stepOf({ ...result, status: '' });
    /* a job that ran shows where it stopped; a refusal before any job (the game changed under the candidate) has no steps to show */
    paint('failed', {
      kicker: w.failKicker, tone: 'error',
      title: result.token ? w.failTitle(w.steps[step]) : w.failWhy[reason] || w.failWhy.download,
      body: result.token ? stepList(STEPS, w.steps, step, true) : '',
      text: esc(join([result.token ? w.failWhy[reason] || w.failWhy.download : '', w.untouched, left ? w.where : ''])),
      actions: button(w.retry, 'search') + trialButton()
    });
  }

  /* ---------- the trial ---------- */
  const direction = () => `${name(sourceLanguage)} → ${targets.map(name).join(' / ')}`;
  function trial() {
    stopPicker();
    paint('trial', { kicker: w.trialKicker(name(sourceLanguage), targets.map(name).join(' / ')), title: w.trialTitle, text: esc(w.trialText),
      actions: button(w.back, 'notice') + button(w.useLocal, 'model') + button(w.trialRun, 'run', 'primary') });
  }
  const resultList = list => `<ul class="ss-samples">${list.map(r => `<li><small>${esc(name(r.sourceLanguage))} → ${esc(name(r.targetLanguage))}</small><span lang="${esc(r.sourceLanguage)}">${esc(r.sample)}</span><b lang="${esc(r.targetLanguage)}">${esc(r.translation)}</b></li>`).join('')}</ul>`;
  async function runTrial() {
    const go = box.querySelector('[data-ss=run]');
    if (go) { go.disabled = true; go.textContent = w.trialBusy; }
    try {
      const result = await api('study_model', { operation: 'try-provider', sourceLanguage, targets, confirmed: true });
      if (gone) return;
      if (result?.status !== 'ready') throw Error('MODEL_TRIAL');
      paint('trial-ready', { kicker: w.trialKicker(name(sourceLanguage), targets.map(name).join(' / ')), title: w.trialDone, body: resultList(result.results || []),
        actions: button(w.useLocal, 'model') + button(w.trialKeep, 'keep-trial', 'primary') });
    } catch (error) {
      if (gone) return;
      const code = codeOf(error);
      paint('trial-failed', { kicker: w.trialFail, tone: 'error', title: direction(), text: esc(w.trialWhy[code] || w.trialWhy.other), actions: button(w.back, 'trial') + button(w.useLocal, 'model', 'primary') });
    }
  }
  async function keepTrial() {
    const settings = await api('settings_get').catch(() => null);
    if (gone || view !== 'trial-ready') return;
    const prefs = settings?.values?.translation;
    if (!prefs?.provider || prefs.enabled === false) {
      return paint('trial-off', { kicker: w.trialDone, title: direction(), text: esc(prefs?.enabled === false ? w.trialDisabled : w.trialWhy.MODEL_PROVIDER),
        actions: button(w.back, 'trial') + button(w.useLocal, 'model') });
    }
    paint('trial-kept', { kicker: w.installedKicker, title: w.trialKeep, text: esc(w.trialKept(names)), actions: button(w.close, 'done') });
  }

  /* ---------- a local model, through the shared picker ---------- */
  function stopPicker() { picker?.destroy(); picker = null; }
  async function modelView() {
    paint('model', { kicker: w.modelKicker(name(sourceLanguage), targets.map(name).join(' / ')), title: w.modelTitle, text: esc(w.modelText),
      body: '<div class="ss-model-progress" hidden></div><div class="ss-picker"></div>',
      actions: button(w.back, 'trial') });
    const { mountLocalPicker } = await import('./local-model-picker.js');
    if (gone || view !== 'model') return;
    /* the picker reads and sets a settings form's fields; here they are detached inputs (a form inside the launch form would be dropped) */
    const fields = Object.fromEntries(Object.entries({ provider: 'sakura', model: '', baseUrl: '', localPrompt: 'auto' }).map(([key, value]) => { const input = document.createElement('input'); input.name = key; input.value = value; return [key, input]; }));
    const form = { elements: { namedItem: key => fields[key] || null } }, panel = box.querySelector('.ss-picker');
    picker = mountLocalPicker({ form, panel, locale, esc, api, toast, providers: { sakura: { runtime: 'builtin' }, llamacpp: { runtime: 'builtin' } }, save: async () => {},
      study: { sourceLanguage, targets, onProgress: modelProgress, onApplied: modelReady } });
    if (model?.token && !['ready', 'failed', 'cancelled'].includes(model.status)) modelProgress(model);
  }
  function modelProgress(state) {
    if (gone || view !== 'model' || !state?.status) return;
    const host = box.querySelector('.ss-model-progress');
    if (!host) return;
    if (state.status === 'ready') return modelReady(state);
    /* busy: another deployment holds the slot, nothing started. unknown: the token is no longer the current one */
    if (state.status === 'busy') { host.hidden = false; host.innerHTML = `<p class="ss-text">${esc(w.modelBusy)}</p>`; return; }
    if (state.status === 'unknown' || state.status === 'confirmation') { host.hidden = true; host.innerHTML = ''; lastModelStep = 'checking'; return; }
    if (state.status === 'cancelled') {
      host.hidden = false;
      host.innerHTML = `<p class="ss-text">${esc(w.modelCancelled)}</p>`;
      lastModelStep = 'checking';
      return;
    }
    if (state.status === 'failed') {
      host.hidden = false;
      host.innerHTML = `${stepList(MODEL_STEPS, w.modelSteps, lastModelStep, true)}<p class="ss-text" data-tone="error">${esc(join([w.modelWhy[state.reason] || w.modelWhy.other, w.modelFail]))}</p>`;
      lastModelStep = 'checking';
      return;
    }
    if (!MODEL_STEPS.includes(state.status)) return;
    lastModelStep = state.status;
    host.hidden = false;
    host.innerHTML = stepList(MODEL_STEPS, w.modelSteps, state.status);
  }
  function modelReady(state) {
    if (gone) return;
    stopPicker();
    paint('model-ready', { kicker: w.modelKicker(name(sourceLanguage), targets.map(name).join(' / ')), title: w.trialDone, text: esc(w.modelReady(state.id || '')), body: resultList(state.results || []),
      actions: button(w.close, 'done') });
  }

  /* ---------- wiring ---------- */
  box.addEventListener('click', event => {
    const b = event.target.closest('[data-ss]');
    if (!b || gone) return;
    const act = b.dataset.ss;
    if (act === 'notice') return notice();
    if (act === 'other') { lang = targets.find(tag => tag !== lang); return search(); }
    if (act === 'search') return search();
    if (act === 'results') return results({ candidates: offered });
    if (act === 'confirm') return confirmDownload();
    if (act === 'download') return startDownload();
    /* cancel only asks; the final word comes from the event or the next status */
    if (act === 'cancel') { b.disabled = true; return call('cancel', { token: job.token }).then(r => { if (!gone && job && r?.token === job.token) { job = { ...job, ...r }; progress(); } }).catch(() => { b.disabled = false; }); }
    if (act === 'keep') return jobs.delete(jobKey(id, lang)), paint('kept', { kicker: w.cleanedKicker, title: w.cleanedTitle(name(lang)), text: esc(join([w.keptText, w.where])), actions: button(w.close, 'done') });
    if (act === 'clean') return clean();
    if (act === 'trial') return trial();
    if (act === 'run') return runTrial();
    if (act === 'keep-trial') return keepTrial();
    if (act === 'model') return modelView();
    if (act === 'done') {
      if (!completed || targets.length === 1) return dispose(true);
      targets.splice(targets.indexOf(lang), 1);
      lang = targets[0]; names = targetNames(); completed = false;
      job = chosen = null; offered = [];
      return resume();
    }
  });
  const onEvent = event => {
    const { kind, data } = event.detail;
    if (kind !== 'language-source' || data.id !== id || data.language !== lang || (data.mode ?? 'learn') !== 'learn') {
      /* fall through to the model event below */
    } else if (data.status === 'checking' && !data.token) {
      /* the local check passed; the site listings are being read now */
      if (view === 'searching') { const text = box.querySelector('.ss-text'); if (text) text.textContent = w.searchingText; }
    } else if (data.token && (job ? job.token === data.token : view === 'notice')) {
      job = { ...job, ...data };
      if (['progress', 'cleanup', 'notice'].includes(view)) progress();
    }
    /* the game has now shown which language its text is in: the trial becomes possible */
    if (kind === 'study-language-needed' && data.id === id && data.sourceLanguage && !sourceLanguage) {
      sourceLanguage = data.sourceLanguage;
      if (view === 'notice') notice();
    }
    if (kind === 'study-model' && view === 'model') {
      modelProgress(data);
      picker?.paint();
    }
  };
  bus.addEventListener('change', onEvent);

  function dispose(done = false) {
    if (gone) return;
    gone = true; clearTimeout(timer); stopPicker();
    bus.removeEventListener('change', onEvent);
    box.remove();
    onLayout({ wide: false, view: 'closed', done });
  }
  /* a download already running for this game and language (the region was closed, or opened on another page) carries on here */
  function resume() {
    const running = jobs.get(jobKey(id, lang));
    if (running && running.status !== 'kept' && running.status !== 'failed') { job = running; progress(); } else notice();
  }
  resume();
  return { dispose: () => dispose(false), get view() { return view; } };
}

/* ---------- the game page: a quiet card in the right column ---------- */
/* Shown only while this game asked for a language its folder lacks, or a download for it runs or waits to be cleaned up. */
export function mountStudySourceCard({ main, id, api, locale = 'zh', esc = escText, toast }) {
  const w = WORDS[locale] || WORDS.zh;
  let card = null, region = null;
  function wanted() {
    const s = studyLanguageState(id), job = s.jobs.find(j => ['downloading', 'verifying', 'installed'].includes(j.status));
    if (job) return { missing: [job.language, ...(s.need?.languages || [])], sourceLanguage: s.need?.sourceLanguage || '' };
    if (s.need?.languages?.length) return { missing: s.need.languages, sourceLanguage: s.need.sourceLanguage || '' };
    return null;
  }
  function place() {
    const aside = main.querySelector('.detail-aside');
    const want = wanted();
    if (!aside || !want) { if (!want && card && !region) { card.remove(); card = null; } return; }
    if (card && card.isConnected && card.parentElement === aside) return;
    if (!card) {
      card = document.createElement('section');
      card.className = 'panel study-source-card'; card.dataset.studySourceCard = '';
      card.innerHTML = `<h2 class="ss-card-title">${esc(w.cardTitle)}</h2><div class="ss-card-body"></div>`;
      region = mountLanguageSource({ host: card.querySelector('.ss-card-body'), id, api, locale, esc, toast, origin: 'game', missing: want.missing, sourceLanguage: want.sourceLanguage,
        onInstalled: tag => {
          const need = needs.get(id), languages = need?.languages.filter(other => other !== tag);
          if (languages?.length) needs.set(id, { ...need, languages }); else needs.delete(id);
        }, onLayout: ({ view, done }) => { if (view === 'closed' && done) { needs.delete(id); card?.remove(); card = null; region = null; } } });
    }
    aside.prepend(card);
  }
  const observer = new MutationObserver(() => place());
  observer.observe(main, { childList: true, subtree: true });
  const onChange = () => place();
  bus.addEventListener('change', onChange);
  place();
  return () => { observer.disconnect(); bus.removeEventListener('change', onChange); region?.dispose(); card?.remove(); };
}
