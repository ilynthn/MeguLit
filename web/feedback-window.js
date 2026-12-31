/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 (maintainer: 反馈窗口也要全面优化 太丑 yui自动发送故障类型不用显示 默认开启) The feedback window, rebuilt on the shared
   glass sheet (game-dialog, tokens in controls-b-tokens.css; looks in feedback-sheet.css):
   - problem types as icon chips in three groups; the text box's hint follows the chosen type;
   - the game being played is filled in (feedback_context) and can be changed, nobody types a full title;
   - screenshots by paste, drop or picker (PNG / JPEG / WebP, at most 3, checked again by services/feedback.cjs images);
   - Yui's latest fault (services/yui.cjs latest) is shown and attached; Yui itself is no longer a checkbox here, it is on by
     default and switched in 设置 › 账号与联网 (yui-setting.js); the privacy link at the foot says what it sends;
   - 上传 first shows what will be sent and that it is scrubbed, then sends; the result shows the ticket, kept in the local
     history the guide's 问题反馈 tab lists (feedbackHistory);
   - 导出日志 is the quiet second way: a zip on the desktop for QQ group 1131267542, @lazydoll.
   The export helpers (exportWords, askProblem, exportLogs, exportReason) live here and are re-exported by feedback-ui.js. */

export const QQ_GROUP = '1131267542', QQ_MENTION = '@lazydoll';

const EXPORT = {
  zh: { button: '导出日志', note: `针对修复 · 发到 QQ 群 ${QQ_GROUP}`, working: '正在导出日志…', ask: '遇到了什么问题？', askHint: '会写进压缩包里的「问题说明.txt」，也会加进文件名', askPlaceholder: '例：点读层不显示 / 读音错了', askEmpty: '请先写一下遇到的问题，一句话也可以', go: '导出', cancel: '取消', saved: name => `日志已保存到桌面：${name}。发到 QQ 群 ${QQ_GROUP} 并 ${QQ_MENTION}，发完可以删掉`, reveal: '打开所在文件夹',
    revealMissing: '日志包已经不在桌面了，可能被移动或删掉了', revealFailed: name => `没能打开文件夹，日志包在桌面上：${name}`,
    failed: why => `导出日志失败：${why}`, reasons: { desktop: '找不到桌面文件夹', denied: '没有权限写入桌面（可能被安全软件拦住了）', full: '磁盘空间不足', busy: '桌面上的文件正被占用，请稍后再试', build: '打包日志时出错', other: '未知错误' } },
  ja: { button: 'ログを書き出す', note: `修正用・QQ グループ ${QQ_GROUP} へ`, working: 'ログを書き出しています…', ask: 'どんな問題がありましたか？', askHint: 'ZIP の中の「问题说明.txt」とファイル名に入ります', askPlaceholder: '例：タップ読みレイヤーが出ない／読みが間違っている', askEmpty: '問題をひとこと書いてください', go: '書き出す', cancel: 'キャンセル', saved: name => `ログをデスクトップに保存しました：${name}。QQ グループ ${QQ_GROUP} に送って ${QQ_MENTION} をメンションしてください。送ったら削除して大丈夫です`, reveal: 'フォルダーを開く',
    revealMissing: 'ログファイルがデスクトップに見つかりません。移動または削除された可能性があります', revealFailed: name => `フォルダーを開けませんでした。ログファイルはデスクトップにあります：${name}`,
    failed: why => `ログを書き出せませんでした：${why}`, reasons: { desktop: 'デスクトップのフォルダーが見つかりません', denied: 'デスクトップに書き込む権限がありません（セキュリティソフトにブロックされた可能性があります）', full: 'ディスクの空き容量が足りません', busy: 'デスクトップのファイルが使用中です。少し待ってからお試しください', build: 'ログをまとめる途中でエラーが起きました', other: '不明なエラー' } },
  en: { button: 'Export logs', note: `For targeted fixes · QQ group ${QQ_GROUP}`, working: 'Exporting logs…', ask: 'What went wrong?', askHint: 'It goes into the note file inside the zip and into the file name', askPlaceholder: 'e.g. the lookup layer does not show / wrong reading', askEmpty: 'Please say what went wrong; one sentence is fine', go: 'Export', cancel: 'Cancel', saved: name => `Logs saved to the desktop: ${name}. Send it to QQ group ${QQ_GROUP} and mention ${QQ_MENTION}; you can delete it afterwards`, reveal: 'Open folder',
    revealMissing: 'The log package is no longer on the desktop; it may have been moved or deleted', revealFailed: name => `Couldn't open the folder. The log package is on your desktop: ${name}`,
    failed: why => `Could not export the logs: ${why}`, reasons: { desktop: 'the Desktop folder was not found', denied: 'no permission to write to the Desktop (security software may have blocked it)', full: 'the disk is full', busy: 'a file on the Desktop is in use; try again shortly', build: 'packing the logs failed', other: 'unknown error' } },
};
export const exportWords = locale => EXPORT[locale] || EXPORT.zh;
/* the service error (a code, sometimes with a short detail) → why, in the reader's language */
export function exportReason(error, locale = 'zh') {
  const raw = String(error?.message || error || ''), r = exportWords(locale).reasons;
  const why = /DESKTOP_NOT_FOUND|ENOENT/.test(raw) ? r.desktop : /EACCES|EPERM/.test(raw) ? r.denied : /ENOSPC/.test(raw) ? r.full : /EBUSY|DESKTOP_NAME_TAKEN/.test(raw) ? r.busy : /LOG_BUILD_FAILED/.test(raw) ? r.build : r.other;
  const code = (/[A-Z][A-Z_]{3,}/.exec(raw) || [''])[0];
  return code && why === r.other ? `${why}（${code}）` : why;
}
/* asks for the problem (required); resolves the trimmed text, or '' when cancelled */
export function askProblem({ locale = 'zh', esc, initial = '' }) {
  const w = exportWords(locale), ask = document.createElement('dialog');
  ask.className = 'game-dialog feedback-dialog feedback-export-ask fb-sheet fb-ask';
  ask.innerHTML = `<div class="game-dialog-head"><span class="game-dialog-kicker">${esc(w.note)}</span><h2>${esc(w.ask)}</h2><p>${esc(w.askHint)}</p></div>
<div class="fb-body"><input class="feedback-contact fb-field" data-problem maxlength="300" placeholder="${esc(w.askPlaceholder)}">
<p class="feedback-status fb-status" role="status" aria-live="polite"></p></div>
<div class="dialog-actions"><button type="button" class="text-button" data-ask-cancel>${esc(w.cancel)}</button><button type="button" class="primary" data-ask-go>${esc(w.go)}</button></div>`;
  document.body.append(ask);
  const input = ask.querySelector('[data-problem]'), status = ask.querySelector('.feedback-status');
  input.value = initial;
  return new Promise(resolve => {
    let answer = '';
    ask.addEventListener('close', () => { ask.remove(); resolve(answer); }, { once: true });
    const go = () => { const value = input.value.trim(); if (!value) { status.textContent = w.askEmpty; status.dataset.state = 'bad'; input.focus(); return; } answer = value; ask.close(); };
    ask.querySelector('[data-ask-go]').onclick = go;
    ask.querySelector('[data-ask-cancel]').onclick = () => ask.close();
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); go(); } });
    ask.showModal(); input.focus();
  });
}
export async function exportLogs({ api, locale = 'zh', version = '', problem = '' }) {
  const w = exportWords(locale);
  try { const result = await api('logs_export_desktop', { problem, version }); return { ok: true, name: result.name, path: result.path, text: w.saved(result.name) }; }
  catch (error) { return { ok: false, text: w.failed(exportReason(error, locale)) }; }
}

/* ---- words ---- */
const ISSUES = [
  ['launch', ['crash', 'wont-open', 'freeze']],
  ['text', ['no-japanese', 'translation', 'choices', 'flicker']],
  ['other', ['embed', 'download', 'other']],
];
const ICON = {
  crash: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/>',
  'wont-open': '<path d="M12 3v8"/><path d="M6.6 6.6a7.5 7.5 0 1 0 10.8 0"/>',
  freeze: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  'no-japanese': '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="m9.5 8.5 5 5m0-5-5 5"/>',
  translation: '<path d="M3.5 6h9M8 4v2m-2.5 0c.8 3.6 3.2 6.4 6.5 7.6M10.5 6c-.8 3.6-3.2 6.4-6.5 7.6"/><path d="m13 20 3.8-8.5L20.5 20m-6.3-2.6h5"/>',
  choices: '<path d="M5 4v5a4 4 0 0 0 4 4h9"/><path d="m15 10 3 3-3 3"/><path d="M5 20v-4"/>',
  flicker: '<rect x="3.5" y="8" width="11" height="11" rx="2"/><path d="M9.5 8V6a2 2 0 0 1 2-2H18a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-3.5"/>',
  embed: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7 14h10M7 17h6M7 8h4"/>',
  download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 20h14"/>',
  other: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.7v.6"/><path d="M12 16.8v.2"/>',
  game: '<path d="M7 8h10a4 4 0 0 1 4 4v1.5a3.5 3.5 0 0 1-6.3 2.1L14 15h-4l-.7.6A3.5 3.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4z"/><path d="M8 11v3m-1.5-1.5h3"/><path d="M15.5 12h.01M17.5 13.5h.01"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m20.5 16-4.5-4.5L7 19"/>',
  yui: '<path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5L4.5 11 10 9z"/>',
  box: '<path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5z"/><path d="M4 7.5 12 11l8-3.5M12 11v9"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16.3 9.5"/>',
};
const svg = (name, cls = 'fb-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[name] || ''}</svg>`;

const W = {
  zh: {
    kicker: '问题反馈', title: '遇到什么问题了？', lead: '选个大概的类型，说说经过就好。日志会自动附上，不用打开 GitHub',
    groups: { launch: '启动和运行', text: '台词与翻译', other: '其他' },
    issues: { crash: '游戏闪退', 'wont-open': '打不开', freeze: '卡住或很慢', 'no-japanese': '日文没出来或点不了', translation: '翻译不显示或错位', choices: '选项没翻译', flicker: '文字闪烁或重叠', embed: '内嵌用不了', download: '下载失败', other: '其他问题' },
    hints: { crash: '在哪一步闪退的？比如：点开始游戏几秒后就关了 / 读档时退出', 'wont-open': '点了启动之后发生了什么？有没有弹出提示，提示里写了什么？', freeze: '卡在哪个画面？卡了多久，鼠标还能动吗？',
      'no-japanese': '游戏里正常显示台词时，阅读层是空的，还是有字但点不了？', translation: '翻译是完全没有，还是位置偏了、和台词对不上？', choices: '是哪个场景的选项？截一张图会很有帮助',
      flicker: '什么时候会闪或重叠？翻页、切换窗口还是全屏时？', embed: '打开内嵌后发生了什么？原文还在、译文没出来，还是画面不对？', download: '下载的是哪个文件、哪个站点？停在下载、解压还是导入？', other: '说说发生了什么，越具体越好修。建议和想说的话也欢迎' },
    placeholder: '说说发生了什么：做了什么操作、看到了什么、希望是什么样。截图可以直接粘贴进来',
    game: '游戏', gameNone: '不针对某个游戏', gameAuto: '已自动带上正在玩的游戏，不对可以改', gamePick: '没检测到正在玩的游戏，需要的话从列表里选',
    attach: '附上截图', attachHint: 'Ctrl+V 粘贴或拖进来，最多 3 张', remove: '移除这张截图', imageBad: '只支持图片（PNG、JPG、WebP）', imageMany: '最多附 3 张截图', drop: '松开即可附上截图',
    contact: '联系方式（选填，QQ 或邮箱，只给维护者看，不公开）',
    yuiSeen: (what, when) => `Yui 记下了最近一次故障：${what} · ${when}，会一起附上`,
    exportTitle: '要针对修复？', exportText: `导出日志压缩包到桌面，发到 QQ 群 ${QQ_GROUP} 并 ${QQ_MENTION}`,
    privacy: '隐私说明', privacyText: 'Yui 是 MeguLit 的匿名故障统计：只在出错时发送故障类型、出错前的一步、启动后的耗时和一个匿名去重编号，不含游戏名、台词、路径或任何个人信息，同类故障会汇总到 GitHub。可以在 设置 › 账号与联网 › 匿名故障统计 里关掉。上传反馈时，日志会先脱敏。',
    cancel: '取消', next: '检查并上传', back: '返回修改', send: '确认上传', sending: '正在打包日志并上传…', done: '完成',
    empty: '请选一个问题类型，或写一句说明',
    previewTitle: '将发送这些内容', previewLead: '确认没问题就上传。作者只用它来修这个问题',
    rows: { issues: '问题', text: '说明', game: '游戏', images: '截图', contact: '联系方式', logs: '日志包', yui: '最近故障' },
    noText: '（没写）', noContact: '没填', images: n => n ? `${n} 张，作为附件上传` : '没有', logs: '最近 7 天的 MeguLit 日志、版本和系统信息、库列表、Yui 故障记录',
    scrubbed: '上面就是脱敏后实际发送的内容：Windows 用户名、用户文件夹和网络共享路径、网址里的账号密码、邮箱、QQ 号、令牌和提取码都已去掉，私人网盘和 NAS 记作 private。截图和日志包作为附件上传，下载链接写在公开的 GitHub issue 里，30 天内可下载。联系方式不会写进公开 issue，只有维护者能看到。',
    sent: '已收到，谢谢！作者会尽快看', sentTextOnly: '日志没传上去，但你写的原因已经收到了，谢谢！', failed: '上传失败，请稍后再试',
    resultOk: '已收到，谢谢！', resultText: '你写的已经收到了', resultTextNote: '日志这次没传上去。需要的话，可以用下面的「导出日志」发到 QQ 群',
    ticket: t => `单号 ${t}`, noTicket: '已登记，单号稍后生成', resultNote: '提交过的反馈可以在顶栏「教程 › 问题反馈」里看到',
    faults: { crash: '游戏闪退', launch: '游戏启动失败', window: '游戏窗口没出现', blocked: '游戏启动被拦下', noText: '游戏没出字', hook: '读取台词失败', download: '下载失败', app: 'MeguLit 自身出错' },
    ago: { now: '刚刚', min: n => `${n} 分钟前`, hour: n => `${n} 小时前`, day: n => `${n} 天前` },
    history: '我提交过的反馈', historyEmpty: '还没有提交过反馈', historyLogs: '已收到 · 含日志', historyTextOnly: '已收到 · 仅文字', historyStatus: '状态跟进在 GitHub 上，作者处理后会在群里回复',
  },
  ja: {
    kicker: '不具合の報告', title: 'どんな問題がありましたか？', lead: 'だいたいの種類を選んで、起きたことを書いてください。ログは自動で添付されます。GitHub は不要です',
    groups: { launch: '起動と動作', text: 'セリフと翻訳', other: 'その他' },
    issues: { crash: 'ゲームが落ちる', 'wont-open': '起動しない', freeze: '固まる・遅い', 'no-japanese': '日本語が出ない・押せない', translation: '翻訳が出ない・ずれる', choices: '選択肢が未翻訳', flicker: '文字がちらつく・重なる', embed: '埋め込みが使えない', download: 'ダウンロード失敗', other: 'その他' },
    hints: { crash: 'どの場面で落ちましたか？例：開始して数秒で閉じた／ロード時に終了した', 'wont-open': '起動を押したあと何が起きましたか？メッセージが出たら、その内容も', freeze: 'どの画面で固まりましたか？どのくらい続き、マウスは動きますか？',
      'no-japanese': 'ゲームにセリフが出ているとき、読みレイヤーは空ですか？文字はあるのに押せませんか？', translation: '翻訳がまったく出ませんか？位置がずれたり、セリフと合っていませんか？', choices: 'どの場面の選択肢ですか？スクリーンショットがあると助かります',
      flicker: 'いつちらつき・重なりますか？ページ送り、ウィンドウ切り替え、全画面のとき？', embed: '埋め込みを開いたあと何が起きましたか？原文が残る、訳文が出ない、画面がおかしい？', download: 'どのファイル、どのサイトですか？ダウンロード・展開・取り込みのどこで止まりましたか？', other: '何が起きたか、できるだけ具体的に。ご意見やひとことも歓迎です' },
    placeholder: '何をして、何が見えて、どうなってほしいかを書いてください。スクリーンショットはそのまま貼り付けられます',
    game: 'ゲーム', gameNone: '特定のゲームではない', gameAuto: 'プレイ中のゲームを自動で選びました。違えば変更できます', gamePick: 'プレイ中のゲームが見つかりません。必要なら一覧から選んでください',
    attach: 'スクリーンショットを添付', attachHint: 'Ctrl+V で貼り付けるかドラッグ。3 枚まで', remove: 'このスクリーンショットを外す', imageBad: '画像（PNG・JPG・WebP）のみ対応しています', imageMany: 'スクリーンショットは 3 枚までです', drop: '離すと添付されます',
    contact: '連絡先（任意・QQ やメール。メンテナーだけが見ます。公開されません）',
    yuiSeen: (what, when) => `Yui が直近の障害を記録しています：${what} · ${when}。一緒に添付します`,
    exportTitle: '個別に直してほしいときは', exportText: `ログの ZIP をデスクトップに書き出し、QQ グループ ${QQ_GROUP} に送って ${QQ_MENTION} をメンションしてください`,
    privacy: 'プライバシー', privacyText: 'Yui は MeguLit の匿名障害統計です。エラー時に、障害の種類・直前の処理・起動からの経過時間・匿名の重複防止 ID だけを送ります。ゲーム名、セリフ、パス、個人情報は含みません。同じ種類の障害は GitHub に集計されます。設定 › アカウントとオンライン › 匿名の障害統計 でオフにできます。報告を送るとき、ログは先に匿名化されます。',
    cancel: 'キャンセル', next: '確認して送信', back: '戻って直す', send: '送信する', sending: 'ログをまとめて送信中…', done: '完了',
    empty: '種類を選ぶか、ひとこと書いてください',
    previewTitle: '送信する内容', previewLead: '問題なければ送信してください。作者はこの問題の修正にだけ使います',
    rows: { issues: '問題', text: '説明', game: 'ゲーム', images: 'スクリーンショット', contact: '連絡先', logs: 'ログ', yui: '直近の障害' },
    noText: '（なし）', noContact: '未入力', images: n => n ? `${n} 枚（添付ファイルとしてアップロード）` : 'なし', logs: '直近 7 日間の MeguLit ログ、バージョンと OS の情報、ライブラリ一覧、Yui の障害記録',
    scrubbed: '上が匿名化したあと実際に送る内容です：Windows のユーザー名、ユーザーフォルダーとネットワーク共有のパス、URL 内のアカウントとパスワード、メールアドレス、QQ 番号、トークン、パスコードを取り除き、個人のクラウドや NAS は private と記録します。スクリーンショットとログは添付ファイルとしてアップロードされ、ダウンロードリンクは公開の GitHub issue に載り、30 日間ダウンロードできます。連絡先は公開の issue に載らず、メンテナーだけが見られます。',
    sent: '受け取りました。ありがとうございます！', sentTextOnly: 'ログは送れませんでしたが、書いていただいた内容は届きました。ありがとうございます！', failed: '送信できませんでした。少し待ってからもう一度お試しください',
    resultOk: '受け取りました。ありがとうございます！', resultText: '書いた内容は届きました', resultTextNote: 'ログは今回送れませんでした。必要なら下の「ログを書き出す」で QQ グループに送ってください',
    ticket: t => `受付番号 ${t}`, noTicket: '登録しました。番号はあとで付きます', resultNote: '送った報告は、上のバーの「チュートリアル › 不具合を送る」で見られます',
    faults: { crash: 'ゲームが落ちた', launch: 'ゲームの起動に失敗', window: 'ゲームのウィンドウが出ない', blocked: 'ゲームの起動が止められた', noText: 'ゲームのセリフが取れない', hook: 'セリフの読み取りに失敗', download: 'ダウンロード失敗', app: 'MeguLit 自体のエラー' },
    ago: { now: 'たった今', min: n => `${n} 分前`, hour: n => `${n} 時間前`, day: n => `${n} 日前` },
    history: '送った報告', historyEmpty: 'まだ報告はありません', historyLogs: '受付済み · ログあり', historyTextOnly: '受付済み · 文字のみ', historyStatus: '進み具合は GitHub で管理しています。対応したら QQ グループで返信します',
  },
  en: {
    kicker: 'Report a problem', title: 'What went wrong?', lead: 'Pick a rough type and tell us what happened. Logs are attached automatically; no GitHub needed',
    groups: { launch: 'Starting and running', text: 'Lines and translation', other: 'Other' },
    issues: { crash: 'Game crashes', 'wont-open': 'Will not open', freeze: 'Freezes or slow', 'no-japanese': 'Japanese missing or not clickable', translation: 'Translation missing or misplaced', choices: 'Choices not translated', flicker: 'Text flickers or overlaps', embed: 'Embedding does not work', download: 'Download failed', other: 'Something else' },
    hints: { crash: 'When did it crash? e.g. it closed a few seconds after Start / it quit while loading a save', 'wont-open': 'What happened after you pressed Launch? If a message appeared, what did it say?', freeze: 'Which screen does it freeze on? For how long, and does the mouse still move?',
      'no-japanese': 'While the game shows a line, is the reading layer empty, or is the text there but not clickable?', translation: 'Is the translation missing entirely, or misplaced or out of step with the lines?', choices: 'Which scene are the choices in? A screenshot helps a lot',
      flicker: 'When does it flicker or overlap? Turning pages, switching windows or in full screen?', embed: 'What happened after turning embedding on? Original text left, no translation, or a wrong picture?', download: 'Which file and which site? Did it stop while downloading, extracting or importing?', other: 'Tell us what happened; the more specific, the easier to fix. Ideas and a hello are welcome too' },
    placeholder: 'What did you do, what did you see, and what did you expect? You can paste screenshots right in',
    game: 'Game', gameNone: 'Not about one game', gameAuto: 'The game you are playing is filled in; change it if needed', gamePick: 'No game is running; pick one from the list if it is about a game',
    attach: 'Attach screenshots', attachHint: 'Paste with Ctrl+V or drop them here, up to 3', remove: 'Remove this screenshot', imageBad: 'Only pictures (PNG, JPG, WebP) can be attached', imageMany: 'Up to 3 screenshots', drop: 'Drop to attach',
    contact: 'Contact (optional, QQ or e-mail; only the maintainers see it, never public)',
    yuiSeen: (what, when) => `Yui recorded the latest failure: ${what} · ${when}. It goes with your report`,
    exportTitle: 'Need a targeted fix?', exportText: `Export a log zip to the desktop, send it to QQ group ${QQ_GROUP} and mention ${QQ_MENTION}`,
    privacy: 'Privacy', privacyText: 'Yui is MeguLit’s anonymous failure statistics: only when something fails it sends the failure type, the step before it, the time since start and an anonymous report ID; no game titles, lines, paths or personal data. Failures of one kind are summed up on GitHub. Turn it off in Settings › Account and online › Anonymous failure statistics. Logs are scrubbed before a report is sent.',
    cancel: 'Cancel', next: 'Review and send', back: 'Back to edit', send: 'Send', sending: 'Packing logs and uploading…', done: 'Done',
    empty: 'Pick a problem type or write a sentence',
    previewTitle: 'This is what will be sent', previewLead: 'Send it if it looks right. The author uses it only to fix this problem',
    rows: { issues: 'Problem', text: 'Details', game: 'Game', images: 'Screenshots', contact: 'Contact', logs: 'Log package', yui: 'Latest failure' },
    noText: '(none)', noContact: 'not given', images: n => n ? `${n}, uploaded as attachments` : 'none', logs: 'MeguLit logs from the last 7 days, version and system information, the library list, Yui’s failure records',
    scrubbed: 'Above is exactly what is sent, already scrubbed: the Windows user name, user folder and network share paths, accounts and passwords in URLs, e-mail addresses, QQ numbers, tokens and share passcodes are removed, and a private cloud drive or NAS is recorded as private. Screenshots and logs are uploaded as attachments; their download link is in a public GitHub issue and works for 30 days. Your contact is not put in the public issue; only the maintainers can see it.',
    sent: 'Got it, thank you!', sentTextOnly: 'The logs did not go through, but what you wrote arrived. Thank you!', failed: 'Could not upload; please try again later',
    resultOk: 'Got it, thank you!', resultText: 'What you wrote arrived', resultTextNote: 'The logs did not go through this time. If needed, use Export logs below and send them to the QQ group',
    ticket: t => `Ticket ${t}`, noTicket: 'Recorded; the ticket number comes later', resultNote: 'Your reports are listed under Tutorial › Report in the top bar',
    faults: { crash: 'the game crashed', launch: 'the game failed to start', window: 'the game window never appeared', blocked: 'the game start was blocked', noText: 'no lines came from the game', hook: 'reading lines failed', download: 'a download failed', app: 'MeguLit itself failed' },
    ago: { now: 'just now', min: n => `${n} min ago`, hour: n => `${n} h ago`, day: n => `${n} d ago` },
    history: 'Your reports', historyEmpty: 'No reports yet', historyLogs: 'Received · with logs', historyTextOnly: 'Received · text only', historyStatus: 'Progress is tracked on GitHub; the author replies in the QQ group',
  },
};
export const feedbackWords = locale => W[locale] || W.zh;

/* Yui's fault type → a few words */
export function faultLabel(fault, locale = 'zh') {
  const f = feedbackWords(locale).faults, type = String(fault?.type || '');
  const what = type === 'game-crashed' ? f.crash : type === 'game-launch-failed' ? f.launch : type === 'game-window-timeout' ? f.window : type === 'game-launch-blocked' ? f.blocked
    : type === 'game-no-text' ? f.noText : /^game-hook|^hook-/.test(type) ? f.hook : type.startsWith('download-') ? f.download : f.app;
  return fault?.reasonCode ? `${what}（${fault.reasonCode}）` : what;
}
export function agoText(at, locale = 'zh', now = Date.now()) {
  const a = feedbackWords(locale).ago, m = Math.max(0, Math.round((now - Date.parse(at)) / 60000));
  return !Number.isFinite(m) ? '' : m < 1 ? a.now : m < 60 ? a.min(m) : m < 1440 ? a.hour(Math.round(m / 60)) : a.day(Math.round(m / 1440));
}
/* the latest fault as one note line for the relay (never more than what is in the local journal entry) */
export const faultNote = fault => fault ? `[Yui] ${[fault.type, fault.previous && `上一步 ${fault.previous}`, Number.isFinite(fault.ms) && `${fault.ms} ms`, fault.reasonCode && `原因码 ${fault.reasonCode}`, fault.site && `站点 ${fault.site}`, fault.stage && `阶段 ${fault.stage}`, fault.at].filter(Boolean).join(' · ')}` : '';
/* the GitHub issue number or the relay's id → the ticket shown to the reader */
export function ticketOf({ issueUrl = '', url = '', id = '' } = {}) {
  const n = /\/issues\/(\d+)$/.exec(String(issueUrl || url || ''))?.[1];
  return n ? `#${n}` : /^[\w-]{6,}$/.test(String(id || '')) ? String(id).slice(0, 8).toUpperCase() : '';
}

/* ---- the local history of sent reports ---- */
const HISTORY_KEY = 'megulit.feedbackHistory', HISTORY_MAX = 30;
export function feedbackHistory(store = globalThis.localStorage) {
  try { const v = JSON.parse(store?.getItem(HISTORY_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x.at === 'string').slice(0, HISTORY_MAX) : []; } catch { return []; }
}
export function rememberFeedback(entry, store = globalThis.localStorage) {
  try { store?.setItem(HISTORY_KEY, JSON.stringify([entry, ...feedbackHistory(store)].slice(0, HISTORY_MAX))); } catch { /* storage blocked: the result still shows */ }
}
export function historyHTML(locale, esc, items = feedbackHistory()) {
  const w = feedbackWords(locale);
  const rows = items.map(item => {
    const when = new Date(item.at), date = Number.isFinite(when.getTime()) ? `${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : '';
    const what = [...(item.issues || []).map(id => w.issues[id]).filter(Boolean), item.game].filter(Boolean).join(' · ') || w.issues.other;
    return `<li><span class="fb-h-when">${esc(date)}</span><span class="fb-h-what">${esc(what)}</span><span class="fb-h-ticket">${esc(item.ticket || '—')}</span><span class="fb-h-state" data-state="${item.logs ? 'logs' : 'text'}">${esc(item.logs ? w.historyLogs : w.historyTextOnly)}</span></li>`;
  }).join('');
  return `<section class="fb-history" aria-label="${esc(w.history)}"><h3>${esc(w.history)}</h3>${rows ? `<ul>${rows}</ul><p class="fb-h-note">${esc(w.historyStatus)}</p>` : `<p class="fb-h-empty">${esc(w.historyEmpty)}</p>`}</section>`;
}

/* ---- sending ---- */
/* reason + whole-app logs (+ screenshots, the game, Yui's latest fault); → {outcome:'full'|'text'|'', ticket, url}.
   If the log upload fails, the reason alone still goes through /api/feedback, never lost. */
export const gameNote = game => game?.title ? `[游戏] ${game.title}${game.engine ? `（${game.engine}）` : ''}` : '';
/* the note as it goes to the relay: the reason, the game and Yui's latest fault, never the contact (that goes in its own field,
   which the relay keeps away from the public issue). note: the text the preview showed, already scrubbed by the service */
export const joinNote = parts => parts.filter(Boolean).join('\n\n').slice(0, 2000);
export async function report({ api, reason, note: given = null, contact = '', locale = 'zh', version = '', game = null, images = [], fault = null }) {
  let note = given, why = '';
  try {
    /* no preview (the guide's report tab): the parts are scrubbed by the service here, the same way the window's preview does */
    if (note === null) note = joinNote((await api('feedback_scrub', { texts: [reason, gameNote(game), faultNote(fault)] })).texts);
    const send = async shots => {
      const pack = await api('diagnostics_build_all', { version, images: shots.map(i => ({ data: i.data })) });
      return api('diagnostics_upload', { path: pack.path, meta: { version, game: { id: String(game?.id || ''), title: String(game?.title || 'MeguLit'), engine: String(game?.engine || '') }, note, contact } });
    };
    /* #2841: the logs matter more than the screenshots. A package that cannot be built with them, or is too large with them, goes
       without, and the note says so */
    let result, dropped = '';
    try { result = await send(images); if (images.length && result?.state === 'failed' && /TOO_LARGE|HTTP_413/.test(String(result.error || ''))) dropped = 'upload ' + result.error; }
    catch (error) { if (!images.length) throw error; dropped = 'build ' + String(error?.message || error || '').slice(0, 120); }
    if (dropped) { const said = `\n\n[截图未带上：${dropped.trim()}]`; note = note.slice(0, 2000 - said.length) + said; result = await send([]); }
    if (result?.state === 'uploaded') return { outcome: 'full', ticket: ticketOf(result), url: String(result.issueUrl || '') };
    why = 'upload ' + String(result?.state || '') + ' ' + String(result?.error || '');
  } catch (error) { why = 'build ' + String(error?.message || error || '').slice(0, 120); /* fall through to the text-only report */ }
  /* E423 say why the logs did not go up, so a text-only report can still be diagnosed */
  let text;
  try { text = await api('feedback_send', { kind: 'feedback', text: `${note ?? joinNote([reason, gameNote(game), faultNote(fault)])}\n\n[日志未上传：${why.trim()}]`, contact, lang: locale, version }); } catch { text = { ok: false }; }
  return text?.ok ? { outcome: 'text', ticket: ticketOf(text), url: String(text.url || '') } : { outcome: '', ticket: '', url: '' };
}

/* a pasted or dropped picture → a data: URL the service accepts (PNG / JPEG / WebP, at most 2 MB so that three stay
   within the 6 MB services/feedback.cjs takes together, longest side 2560) */
const IMAGE_BYTES = 2 * 1024 * 1024, MAX_IMAGES = 3, MAX_SIDE = 2560;
async function imageData(file) {
  const read = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
  if (/^image\/(png|jpeg|webp)$/.test(file.type) && file.size <= IMAGE_BYTES) return read(file);
  const bitmap = await createImageBitmap(file), scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
  for (const quality of [0.88, 0.75, 0.6]) { const url = canvas.toDataURL('image/jpeg', quality); if (url.length * 0.75 <= IMAGE_BYTES) return url; }
  throw Error('FEEDBACK_IMAGE_TOO_LARGE');
}

/* the window. issue: a type to start with ('download' from the download panel); focus: 'export' to point at 导出日志 */
export function openFeedback({ api, locale = 'zh', esc, toast, version = '', issue = '', focus = '' }) {
  const w = feedbackWords(locale), x = exportWords(locale), dialog = document.createElement('dialog');
  dialog.className = 'game-dialog feedback-dialog fb-sheet';
  dialog.setAttribute('aria-label', w.title);
  const chip = id => `<button type="button" class="feedback-issue fb-chip" data-issue="${id}" aria-pressed="false">${svg(id)}<span>${esc(w.issues[id])}</span></button>`;
  dialog.innerHTML = `<div class="game-dialog-head"><span class="game-dialog-kicker">${esc(w.kicker)}</span><h2>${esc(w.title)}</h2><p>${esc(w.lead)}</p></div>
<div class="fb-body" data-step="form">
<div class="fb-game">${svg('game')}<label class="fb-game-label"><span>${esc(w.game)}</span><select class="fb-game-select" data-game aria-describedby="fb-game-hint"><option value="">${esc(w.gameNone)}</option></select></label><small id="fb-game-hint" class="fb-game-hint" data-game-hint></small></div>
<fieldset class="feedback-issues fb-issues"><legend class="fb-sr">${esc(w.kicker)}</legend>${ISSUES.map(([group, ids]) => `<div class="fb-group"><span class="fb-group-name">${esc(w.groups[group])}</span><div class="feedback-issue-options fb-chips">${ids.map(chip).join('')}</div></div>`).join('')}</fieldset>
<div class="fb-write"><textarea class="feedback-text fb-text" rows="5" maxlength="1800" placeholder="${esc(w.placeholder)}"></textarea>
<div class="fb-shots" data-shots><button type="button" class="fb-attach" data-attach>${svg('image')}<span>${esc(w.attach)}</span></button><small class="fb-attach-hint">${esc(w.attachHint)}</small><input type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/gif" multiple hidden data-file></div></div>
<input class="feedback-contact fb-field" maxlength="120" placeholder="${esc(w.contact)}">
<p class="fb-yui" data-yui-seen hidden>${svg('yui')}<span></span></p>
<p class="feedback-status fb-status" role="status" aria-live="polite"></p>
<div class="fb-export">${svg('box')}<div class="fb-export-text"><strong>${esc(w.exportTitle)}</strong><span>${esc(w.exportText)}</span></div><button type="button" class="fb-quiet" data-export>${esc(x.button)}</button></div>
<p class="feedback-export-result fb-export-result" role="status" aria-live="polite" hidden><span></span> <button type="button" class="fb-link" data-export-reveal hidden>${esc(x.reveal)}</button></p>
</div>
<div class="fb-body" data-step="preview" hidden><div class="fb-preview-head">${svg('shield')}<div><h3>${esc(w.previewTitle)}</h3><p>${esc(w.previewLead)}</p></div></div><dl class="fb-preview" data-preview></dl><p class="fb-scrubbed">${esc(w.scrubbed)}</p><p class="fb-status" data-send-status role="status" aria-live="polite"></p></div>
<div class="fb-body fb-result" data-step="result" hidden>${svg('check', 'fb-result-ico')}<h3 data-result-title></h3><p class="fb-ticket" data-result-ticket></p><p class="fb-result-note" data-result-note></p></div>
<p class="fb-privacy-text" data-privacy-text hidden>${esc(w.privacyText)}</p>
<div class="dialog-actions"><button type="button" class="fb-link fb-privacy" data-privacy aria-expanded="false">${svg('shield')}<span>${esc(w.privacy)}</span></button><button type="button" class="text-button" data-cancel>${esc(w.cancel)}</button><button type="button" class="primary" data-send>${esc(w.next)}</button></div>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  const $ = selector => dialog.querySelector(selector);
  const text = $('.fb-text'), contact = $('.feedback-contact'), status = $('.fb-status'), send = $('[data-send]'), cancel = $('[data-cancel]'), select = $('[data-game]'), hint = $('[data-game-hint]');
  const steps = { form: $('[data-step="form"]'), preview: $('[data-step="preview"]'), result: $('[data-step="result"]') };
  const chips = [...dialog.querySelectorAll('.fb-chip')];
  let games = [], fault = null, step = 'form';
  const images = [];
  const selected = () => chips.filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.dataset.issue);
  const game = () => games.find(g => g.id === select.value) || (select.value.startsWith('title:') ? { id: '', title: select.value.slice(6), engine: '' } : null);
  /* the hint follows the last chosen type */
  const followHint = () => { const ids = selected(); text.placeholder = ids.length ? w.hints[ids.at(-1)] : w.placeholder; };
  for (const c of chips) c.onclick = () => { c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true')); followHint(); status.textContent = ''; delete status.dataset.state; };
  if (issue && w.issues[issue]) { dialog.querySelector(`.fb-chip[data-issue="${issue}"]`)?.setAttribute('aria-pressed', 'true'); followHint(); }

  /* the game and Yui's latest fault */
  Promise.resolve().then(() => api('feedback_context')).then(ctx => {
    if (!dialog.isConnected || !ctx) return;
    games = Array.isArray(ctx.games) ? ctx.games.filter(g => g && g.title) : [];
    const current = ctx.game && ctx.game.title ? ctx.game : null;
    if (current && !games.some(g => g.id && g.id === current.id)) games.unshift(current.id ? current : { ...current, id: '' });
    select.insertAdjacentHTML('beforeend', games.map(g => `<option value="${esc(g.id || 'title:' + g.title)}">${esc(g.title)}</option>`).join(''));
    if (current) select.value = current.id || 'title:' + current.title;
    hint.textContent = current ? w.gameAuto : w.gamePick;
    fault = ctx.yui?.latest || null;
    if (fault) { const seen = $('[data-yui-seen]'); seen.hidden = false; seen.lastElementChild.textContent = w.yuiSeen(faultLabel(fault, locale), agoText(fault.at, locale)); }
  }).catch(() => { hint.textContent = w.gamePick; });

  /* screenshots: picker, paste, drop */
  const shots = $('[data-shots]'), file = $('[data-file]');
  const drawShots = () => {
    shots.querySelectorAll('.fb-shot').forEach(n => n.remove());
    images.forEach((image, index) => {
      const fig = document.createElement('figure'); fig.className = 'fb-shot';
      fig.innerHTML = `<img alt="" src="${image.data}"><button type="button" class="fb-shot-x" aria-label="${esc(w.remove)}" title="${esc(w.remove)}">×</button>`;
      fig.querySelector('button').onclick = () => { images.splice(index, 1); drawShots(); };
      shots.insertBefore(fig, $('[data-attach]'));
    });
    $('[data-attach]').hidden = images.length >= MAX_IMAGES;
  };
  const say = (message, state = 'bad') => { status.textContent = message; status.dataset.state = state; };
  const addFiles = async list => {
    for (const f of [...list]) {
      if (!/^image\//.test(f.type)) { say(w.imageBad); continue; }
      if (images.length >= MAX_IMAGES) { say(w.imageMany); break; }
      try { images.push({ data: await imageData(f), name: f.name || '' }); } catch { say(w.imageBad); }
    }
    if (dialog.isConnected) drawShots();
  };
  $('[data-attach]').onclick = () => file.click();
  file.onchange = () => { addFiles(file.files); file.value = ''; };
  dialog.addEventListener('paste', event => { const pics = [...(event.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (pics.length) { event.preventDefault(); addFiles(pics); } });
  dialog.addEventListener('dragover', event => { if ([...(event.dataTransfer?.items || [])].some(i => i.kind === 'file')) { event.preventDefault(); dialog.dataset.drop = 'on'; } });
  dialog.addEventListener('dragleave', event => { if (event.target === dialog || !dialog.contains(event.relatedTarget)) delete dialog.dataset.drop; });
  dialog.addEventListener('drop', event => { delete dialog.dataset.drop; if (event.dataTransfer?.files?.length) { event.preventDefault(); addFiles(event.dataTransfer.files); } });
  dialog.style.setProperty('--fb-drop-text', JSON.stringify(w.drop));

  /* privacy, a quiet link at the foot */
  const privacy = $('[data-privacy]'), privacyText = $('[data-privacy-text]');
  privacy.onclick = () => { privacyText.hidden = !privacyText.hidden; privacy.setAttribute('aria-expanded', String(!privacyText.hidden)); };

  /* 导出日志 */
  const exportButton = $('[data-export]'), exportResult = $('.feedback-export-result'), reveal = $('[data-export-reveal]');
  exportButton.onclick = async () => {
    const typed = [selected().map(id => w.issues[id]).join(' / '), text.value.trim()].filter(Boolean).join(' / ');
    const problem = typed ? typed.slice(0, 300) : await askProblem({ locale, esc });
    if (!problem || !dialog.isConnected) return;
    exportButton.disabled = true; exportButton.textContent = x.working; reveal.hidden = true;
    const result = await exportLogs({ api, locale, version, problem });
    if (!dialog.isConnected) return;
    exportButton.disabled = false; exportButton.textContent = x.button;
    exportResult.hidden = false; exportResult.dataset.state = result.ok ? 'ok' : 'bad'; exportResult.firstElementChild.textContent = result.text;
    reveal.hidden = !result.ok;
    reveal.disabled = false;
    reveal.onclick = result.ok ? async function revealFile() {
      reveal.disabled = true;
      let state = 'ok', message = result.text;
      try { await api('logs_export_reveal', { path: result.path }); }
      catch (error) {
        state = 'bad';
        message = /LOG_EXPORT_NOT_FOUND|DESKTOP_NOT_FOUND/.test(error?.message || error) ? x.revealMissing : x.revealFailed(result.name);
      }
      if (!dialog.isConnected || reveal.hidden || reveal.onclick !== revealFile) return;
      exportResult.dataset.state = state;
      exportResult.firstElementChild.textContent = message;
      reveal.disabled = false;
    } : null;
  };

  /* steps: form → preview (what will be sent) → result */
  const show = next => {
    step = next;
    for (const [name, node] of Object.entries(steps)) node.hidden = name !== next;
    privacy.hidden = next === 'result';
    if (next === 'result') privacyText.hidden = true;
    cancel.textContent = next === 'preview' ? w.back : w.cancel;
    cancel.hidden = next === 'result';
    send.textContent = next === 'form' ? w.next : next === 'preview' ? w.send : w.done;
  };
  const reason = () => [selected().map(id => w.issues[id]).join(' / '), text.value.trim()].filter(Boolean).join('\n\n');
  /* the preview is what goes out: the service scrubs the text, the game and Yui's fault line (site, reason code, step, time)
     first, the window shows those very strings and sends them as the note */
  let outgoing = null;
  const fillPreview = async () => {
    const g = game(), r = w.rows, ids = selected(), labels = ids.map(id => w.issues[id]).join(' / ');
    const { texts: [said, where, yui] } = await api('feedback_scrub', { texts: [text.value.trim(), gameNote(g), faultNote(fault)] });
    outgoing = { game: g, note: joinNote([labels, said, where, yui]) };
    const rows = [
      [r.issues, ids.length ? ids.map(id => w.issues[id]).join('、') : '—'],
      [r.text, said || w.noText],
      [r.game, where || w.gameNone],
      [r.images, w.images(images.length)],
      [r.contact, contact.value.trim() || w.noContact],
      ...(yui ? [[r.yui, yui]] : []),
      [r.logs, w.logs],
    ];
    $('[data-preview]').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  };
  cancel.onclick = () => { if (step === 'preview') { show('form'); text.focus(); } else dialog.close(); };
  send.onclick = async () => {
    if (step === 'result') { dialog.close(); return; }
    if (step === 'form') {
      if (!reason()) { say(w.empty); text.focus(); return; }
      send.disabled = true;
      try { await fillPreview(); } catch { say(w.failed); return; } finally { send.disabled = false; }
      if (!dialog.isConnected) return;
      show('preview'); send.focus(); return;
    }
    const said = $('[data-send-status]');
    send.disabled = true; cancel.disabled = true; send.setAttribute('aria-busy', 'true'); send.textContent = w.sending; said.textContent = ''; delete said.dataset.state;
    const g = outgoing.game, ids = selected();
    const result = await report({ api, note: outgoing.note, contact: contact.value.trim(), locale, version, game: g, images });
    if (!dialog.isConnected) return;
    send.disabled = false; cancel.disabled = false; send.removeAttribute('aria-busy');
    if (!result.outcome) { send.textContent = w.send; said.textContent = w.failed; said.dataset.state = 'bad'; return; }
    rememberFeedback({ at: new Date().toISOString(), ticket: result.ticket, logs: result.outcome === 'full', issues: ids, game: g?.title || '' });
    toast && toast(result.outcome === 'full' ? w.sent : w.sentTextOnly);
    $('[data-result-title]').textContent = result.outcome === 'full' ? w.resultOk : w.resultText;
    $('[data-result-ticket]').textContent = result.ticket ? w.ticket(result.ticket) : w.noTicket;
    $('[data-result-note]').textContent = result.outcome === 'full' ? w.resultNote : `${w.resultTextNote}${locale === 'en' ? '. ' : '。'}${w.resultNote}`;
    steps.result.dataset.state = result.outcome;
    show('result'); send.focus();
  };
  if (focus === 'export') { exportButton.scrollIntoView({ block: 'nearest' }); exportButton.focus(); }
  else text.focus();
  return dialog;
}
