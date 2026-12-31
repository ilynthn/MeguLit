// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 下载 (approved by the maintainer): one page for every download — games (remote_game_library), Japanese data (jp_fetch_*)
   and the bookshelf (novel_downloads) — opened from the bottom centre (the library's 管理下载, elsewhere a pill while something runs).
   2026-12-16 (owner: 好丑呀 还要继续优化): a page, not a box, on the library's plain ground (no blurred cover behind it: 太丑了). Each part learns from the platform that does it best (reference in the PR):
   Steam's hero on top (a big cover, the work, a big bar, how much and how long, a live speed graph), PS5 / Xbox rows with the work's
   cover, Epic / Battle.net's one stage word with a bar for that stage (the five steps open with the row), Steam / Xbox's row end
   (pause or resume, then ⋯ for the rest), PS5 / Xbox's failed row (a red edge, the cause in plain words, one button that fixes it).
   The service does the work: this module only asks and draws. */
import { createDownloadStore, taskFraction } from './novel-downloads.js';
import { libraryArt, positionCover } from './library-art.js';
import { openLibraryMenu } from './library-menu.js';

const WORDS = {
  zh: { emptyQueue:'暂无排队任务', title:'下载', close:'关闭', tasks:'下载任务', idle:'现在没有下载。在库里搜一部作品，或者在「外部网站 / NAS / 网盘」里挑一个文件。',
    steps:{ queued:'排队', download:'下载', verify:'校验', extract:'解压', deploy:'部署', done:'完成', failed:'失败', paused:'已暂停', review:'待确认' },
    stage:{ queued:'排队中', download:'下载中', verify:'校验中', extract:'解压中', deploy:'部署中', done:'已完成', failed:'失败', paused:'已暂停', review:'待确认' },
    kinds:{ game:'游戏', jp:'日文数据', book:'小说' }, left:s => `还剩 ${s}`,
    pause:'暂停', resume:'继续', cancel:'取消下载', remove:'从列表移除（不删文件）', openWork:'打开作品页', openBook:'去小说阅读', added:'已加入库', more:'更多',
    reasons:{ NETWORK:['网络不通','检查网络或代理，然后重试。'], LOGIN:['站点要求登录或有验证码','在浏览器里打开这个站，登录或过了验证以后再试；也可以换一个来源。'],
      SPACE:['磁盘空间不足','腾出空间，或者把下载位置换到空间多的盘。'], PASSWORD:['解压密码不对','输入发布页写的解压密码再试。'], VOLUMES:['分卷不全','有的分卷没下到。重试，或者换一个来源。'],
      CORRUPT:['文件损坏','下载的文件和来源对不上。重试，或者换一个来源。'], NOEXE:['找不到游戏程序','压缩包已经解开，但认不出哪个是游戏程序。手动选一下就能加入库。'] },
    fix:{ retry:'重试', source:'换一个来源', space:'更改下载位置', password:'输入密码', exe:'手动选择启动程序', browser:'在浏览器里打开' }, passwordPh:'解压密码', passwordGo:'用这个密码继续',
    unknown:['原因不明','点顶栏的「遇到问题？点这里反馈」，再点「提取日志」，把日志压缩包发到 QQ 群 1131267542，并 @lazydoll 说明「下载失败」。'], logs:'打开反馈 · 提取日志',
    reviewNote:'日文数据下好了，看一眼要替换哪些文件再部署。',
    entry:'下载', running:n => `${n} 个下载进行中`, queuedN:n => `${n} 个下载在排队`, failedN:n => `${n} 个下载需要处理`, others:n => `等 ${n} 项`,
    groups:{ active:'同时在下载', attention:'需要你处理', queued:'排队中', paused:'已暂停', done:'已完成' }, now:'正在下载', clearDone:'清除已完成', pauseAll:'全部暂停', resumeAll:'全部继续',
    nextUp:'下一个', queueAt:n => `第 ${n} 个`, first:'下一个就下它', up:'往前排', down:'往后排', folder:'打开所在目录', launch:'开始游戏', deploy:'去部署',
    sumSpeed:'速度', sumPeak:'峰值', sumLeft:'还剩', sumDisk:'下载位置可用', change:'更改', none:'—', network:'下载速度' },
  en: { emptyQueue:'No downloads in the queue', title:'Downloads', close:'Close', tasks:'Downloads', idle:'Nothing is downloading. Search for a work in the library, or pick a file in Websites / NAS / Cloud drive.',
    steps:{ queued:'Queued', download:'Download', verify:'Verify', extract:'Extract', deploy:'Install', done:'Done', failed:'Failed', paused:'Paused', review:'Waiting for you' },
    stage:{ queued:'Queued', download:'Downloading', verify:'Verifying', extract:'Extracting', deploy:'Installing', done:'Completed', failed:'Failed', paused:'Paused', review:'Waiting for you' },
    kinds:{ game:'Game', jp:'Japanese data', book:'Novels' }, left:s => `${s} left`,
    pause:'Pause', resume:'Resume', cancel:'Cancel download', remove:'Remove from list (keeps files)', openWork:'Open the work', openBook:'Read in the library', added:'Added to the library', more:'More',
    reasons:{ NETWORK:['No connection','Check your network or proxy, then retry.'], LOGIN:['The site wants a login or a captcha','Open the site in your browser, sign in or pass the check, then try again; or use another source.'],
      SPACE:['Not enough disk space','Free some space, or move the download folder to a larger drive.'], PASSWORD:['Wrong archive password','Enter the password from the release page and try again.'], VOLUMES:['Volumes missing','Some volumes did not arrive. Retry, or use another source.'],
      CORRUPT:['File damaged','The download does not match its source. Retry, or use another source.'], NOEXE:['Game program not found','The archive is unpacked, but which file starts the game is unclear. Pick it and the game joins the library.'] },
    fix:{ retry:'Retry', source:'Use another source', space:'Change download folder', password:'Enter password', exe:'Choose the game program', browser:'Open in browser' }, passwordPh:'Archive password', passwordGo:'Continue with this password',
    unknown:['Unknown cause','Click “Having trouble? Send feedback” in the top bar, then Export logs, send the log package to QQ group 1131267542 and @lazydoll with “download failed”.'], logs:'Open feedback · Export logs',
    reviewNote:'The Japanese data is ready. Check which files it replaces, then install.',
    entry:'Downloads', running:n => n === 1 ? '1 download running' : `${n} downloads running`, queuedN:n => n === 1 ? '1 download queued' : `${n} downloads queued`, failedN:n => n === 1 ? '1 download needs you' : `${n} downloads need you`, others:n => `and ${n} more`,
    groups:{ active:'Also downloading', attention:'Needs you', queued:'Up next', paused:'Paused', done:'Completed' }, now:'Downloading', clearDone:'Clear completed', pauseAll:'Pause all', resumeAll:'Resume all',
    nextUp:'Next', queueAt:n => `#${n} in line`, first:'Download this next', up:'Move up', down:'Move down', folder:'Open folder', launch:'Play', deploy:'Install now',
    sumSpeed:'Speed', sumPeak:'Peak', sumLeft:'Time left', sumDisk:'Free in download folder', change:'Change', none:'—', network:'Download speed' },
  ja: { emptyQueue:'待機中のダウンロードはありません', title:'ダウンロード', close:'閉じる', tasks:'ダウンロード', idle:'ダウンロード中のものはありません。ライブラリで作品を検索するか、「外部サイト / NAS / クラウド」でファイルを選んでください。',
    steps:{ queued:'待機', download:'ダウンロード', verify:'検証', extract:'展開', deploy:'配置', done:'完了', failed:'失敗', paused:'一時停止', review:'確認待ち' },
    stage:{ queued:'待機中', download:'ダウンロード中', verify:'検証中', extract:'展開中', deploy:'配置中', done:'完了', failed:'失敗', paused:'一時停止中', review:'確認待ち' },
    kinds:{ game:'ゲーム', jp:'日本語データ', book:'小説' }, left:s => `残り ${s}`,
    pause:'一時停止', resume:'再開', cancel:'ダウンロードを取り消す', remove:'一覧から外す（ファイルは残す）', openWork:'作品ページを開く', openBook:'ライブラリで読む', added:'ライブラリに追加しました', more:'その他',
    reasons:{ NETWORK:['ネットワークにつながりません','ネットワークやプロキシを確認して再試行してください。'], LOGIN:['ログインか認証が必要なサイトです','ブラウザーでサイトを開き、ログインや認証を済ませてから再試行するか、別の提供元を使ってください。'],
      SPACE:['ディスクの空きが足りません','空きを作るか、保存先を空きの多いドライブに変えてください。'], PASSWORD:['展開パスワードが違います','配布ページのパスワードを入力して再試行してください。'], VOLUMES:['分割ファイルが足りません','一部の分割ファイルが届いていません。再試行するか、別の提供元を使ってください。'],
      CORRUPT:['ファイルが壊れています','ダウンロードしたファイルが提供元と一致しません。再試行するか、別の提供元を使ってください。'], NOEXE:['ゲームの実行ファイルが見つかりません','展開は済んでいますが、どれがゲームの実行ファイルか分かりません。選ぶとライブラリに追加されます。'] },
    fix:{ retry:'再試行', source:'別の提供元', space:'保存先を変更', password:'パスワードを入力', exe:'実行ファイルを選ぶ', browser:'ブラウザーで開く' }, passwordPh:'展開パスワード', passwordGo:'このパスワードで続ける',
    unknown:['原因不明','画面上部の「困ったときはこちら」から「ログを抽出」を押し、ログの圧縮ファイルを QQ グループ 1131267542 に送って @lazydoll に「ダウンロード失敗」と伝えてください。'], logs:'報告画面を開く · ログを抽出',
    reviewNote:'日本語データの準備ができました。置き換えるファイルを確かめてから配置してください。',
    entry:'ダウンロード', running:n => `${n} 件ダウンロード中`, queuedN:n => `${n} 件が待機中`, failedN:n => `${n} 件の対応が必要`, others:n => `ほか ${n} 件`,
    groups:{ active:'同時にダウンロード中', attention:'対応が必要', queued:'待機中', paused:'一時停止中', done:'完了' }, now:'ダウンロード中', clearDone:'完了したものを消去', pauseAll:'すべて一時停止', resumeAll:'すべて再開',
    nextUp:'次', queueAt:n => `${n} 番目`, first:'次にダウンロード', up:'前へ', down:'後ろへ', folder:'フォルダーを開く', launch:'プレイ', deploy:'配置する',
    sumSpeed:'速度', sumPeak:'ピーク', sumLeft:'残り', sumDisk:'保存先の空き', change:'変更', none:'—', network:'ダウンロード速度' }
};
export const downloadWords = locale => WORDS[locale] || WORDS.zh;
const STEPS = ['queued','download','verify','extract','deploy','done'];
const svg = (d, size = 16, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { down:'M12 4v10.5M7.5 10 12 14.5 16.5 10M5 19.5h14', close:'M6 6l12 12M18 6 6 18' };

/* every kind of task becomes one shape: { kind, id, title, work, cover, step, state, received, total, fraction, speed, eta, volume, volumes, reason, gameId, bookId } */
const GAME_STEP = { queued:'queued', checking:'queued', verifying:'verify', downloading:'download', extracting:'extract', importing:'deploy', done:'done' };
export function fromGameJob(j) {
  const failed = j.status === 'error' || j.status === 'unrecognized';
  const step = failed ? (j.step || (j.status === 'unrecognized' ? 'deploy' : 'download')) : j.status === 'paused' ? (j.step || 'download') : GAME_STEP[j.status] || 'queued';
  return { kind:'game', id:j.id, title:j.name, work:j.work || '', cover:j.cover || '', step, state:failed ? 'failed' : j.status === 'paused' ? 'paused' : j.status === 'done' ? 'done' : 'active',
    received:j.received || 0, total:j.total || 0, fraction:j.total ? Math.min(1, (j.received || 0) / j.total) : null, speed:j.speed || 0, eta:j.eta ?? null,
    volume:j.volume || 0, volumes:j.volumes || 0, reason:j.status === 'unrecognized' ? 'NOEXE' : j.reasonCode || j.reason || '', details:j.details || null, gameId:j.gameId || '', libraryId:j.libraryId || '', path:j.path || '', directory:j.directory || '', queued:j.status === 'queued' };
}
const JP_STEP = { idle:'queued', checking:'queued', find:'queued', queued:'queued', downloading:'download', download:'download', verifying:'verify', verify:'verify', extracting:'extract', extract:'extract', preview:'deploy', deploying:'deploy', deploy:'deploy', done:'done' };
export function fromJapaneseJob(j) {
  const status = j.status || j.phase || 'idle', failed = status === 'error' || status === 'failed';
  return { kind:'jp', id:j.id, title:j.title || j.name || '', step:failed ? JP_STEP[j.step] || 'download' : JP_STEP[status] || 'queued',
    state:failed ? 'failed' : status === 'paused' ? 'paused' : status === 'done' ? 'done' : status === 'preview' ? 'review' : 'active', received:j.received || 0, total:j.total || 0,
    fraction:j.total ? Math.min(1, (j.received || 0) / j.total) : null, speed:j.speed || 0, eta:j.eta ?? null, volume:0, volumes:0, reason:j.reasonCode || j.error || j.reason || '', details:j.details || null, gameId:j.gameId || j.id, queued:status === 'queued' };
}
/* the service keeps Japanese-data jobs per game and has no list of them: the window remembers which games it started one for */
const JP_KEY = 'megulit-jp-fetch-jobs';
export function untrackJapanese(gameId) {
  try { const all = JSON.parse(sessionStorage.getItem(JP_KEY) || '{}'); delete all[gameId]; sessionStorage.setItem(JP_KEY, JSON.stringify(all)); } catch {}
}
export function trackJapanese(gameId, title) {
  try { const all = JSON.parse(sessionStorage.getItem(JP_KEY) || '{}'); all[gameId] = title; sessionStorage.setItem(JP_KEY, JSON.stringify(all)); } catch {}
}
const trackedJapanese = () => { try { return Object.entries(JSON.parse(sessionStorage.getItem(JP_KEY) || '{}')); } catch { return []; } };
const BOOK_STEP = { queued:'queued', resolving:'queued', matching:'verify', downloading:'download', importing:'deploy', done:'done' };
export function fromBookTask(task) {
  return { kind:'book', id:task.id, title:task.display?.title || task.title || '', cover:task.display?.cover || '', step:BOOK_STEP[task.phase] || 'download',
    state:task.phase === 'failed' ? 'failed' : task.phase === 'paused' ? 'paused' : task.phase === 'done' ? 'done' : 'active',
    received:0, total:0, fraction:taskFraction(task), speed:task.speed || 0, eta:task.eta ?? null, volume:0, volumes:0, reason:task.error || task.reason || '', bookId:task.bookId || '', queued:task.phase === 'queued' };
}
/* the page's groups under the hero: a task the user has to act on first (PS5), then the queue, the paused, the finished (Steam) */
export const GROUPS = ['active','attention','queued','paused','done'];
export const groupOf = task => task.state === 'failed' || task.state === 'review' ? 'attention' : task.state === 'paused' ? 'paused' : task.state === 'done' ? 'done' : task.queued ? 'queued' : 'active';
/* what the dock and the summary say: the speed of everything running, the longest time left, the mean of the known fractions */
export function summarize(tasks) {
  const running = tasks.filter(t => groupOf(t) === 'active'), known = running.filter(t => t.fraction != null), etas = running.map(t => t.eta).filter(v => v != null && isFinite(v));
  return { running, queued:tasks.filter(t => groupOf(t) === 'queued'), attention:tasks.filter(t => groupOf(t) === 'attention'),
    speed:running.reduce((sum, t) => sum + (t.speed || 0), 0), eta:etas.length ? Math.max(...etas) : null,
    fraction:known.length ? known.reduce((sum, t) => sum + t.fraction, 0) / known.length : null };
}
/* the name a person knows: the work they picked, else the file name without its archive ending */
export const taskName = task => task.work || String(task.title || '').replace(/\.(7z|zip|rar|tar|gz|iso)(\.\d+)?$/i, '') || task.title || '';
/* the work's cover, from the library's own covers: the game it became, else a game whose title is the same work; only then the
   cover the site showed when it was picked. Missing images use a typographic landscape. */
const norm = value => String(value || '').toLowerCase().replace(/\.(7z|zip|rar|tar|gz|iso)(\.\d+)?$/i, '').replace(/[\s\-_~〜・:：;；!！?？「」『』()（）[\]【】.,，。'"＊*]/g, '');
function indexCovers(games) {
  const ids = new Map(), names = new Map();
  for (const game of games) {
    if (game.id) ids.set(game.id, game);
    for (const alias of [game.title, game.name, game.original]) {
      if (typeof alias !== 'string') continue;
      const key = norm(alias);
      if (key) names.set(key, names.has(key) && names.get(key) !== game ? null : game);
    }
  }
  // A substring can also be a sequel. Leave ambiguous names to the source's own picture.
  return task => task.gameId ? ids.get(task.gameId) : names.get(norm(taskName(task)));
}
export function coverFor(task, games = []) {
  return indexCovers(games)(task)?.cover || task.cover || '';
}
/* Epic / Battle.net: one word for where it is, and the bar measures that stage only (a stage without a measure moves without a number) */
export function stageOf(task, locale = 'zh') {
  const w = downloadWords(locale), state = task.state;
  const label = state === 'active' ? (task.queued ? w.stage.queued : w.stage[task.step] || w.stage.download) + (task.step === 'extract' && task.volumes > 1 ? ` ${task.volume || 1}/${task.volumes}` : '') : w.stage[state] || '';
  const fraction = state === 'done' ? 1 : task.queued ? null : task.step === 'download' || task.kind === 'book' ? task.fraction
    : task.step === 'extract' && task.volumes > 1 ? Math.max(0, Math.min(1, ((task.volume || 1) - 1) / task.volumes)) : null;
  return { label, fraction };
}

const reasonCode = reason => { const raw = String(reason?.reasonCode || reason?.message || reason || ''); return /^[a-z_]+$/.test(raw) ? raw.toUpperCase() : (raw.match(/(?:HOSTED_|DOWNLOAD_|JP_FETCH_|NOVEL_)?([A-Z]+)$/)?.[1]) || ''; };
const ALIASES = { DISK_FULL:'SPACE', SITE_BLOCKED:'LOGIN', VOLUMES_MISSING:'VOLUMES', NO_EXE:'NOEXE', CAPTCHA:'LOGIN', AUTH:'LOGIN', DESTINATION:'SPACE', CHANGED:'CORRUPT', SIZE:'CORRUPT', FORMAT:'CORRUPT', PARTS:'VOLUMES', MISSING:'VOLUMES', EMPTY:'NOEXE', UNRECOGNIZED:'NOEXE', TIMEOUT:'NETWORK' };
export const failureKind = reason => { const code = reasonCode(reason); const known = ALIASES[code] || code; return downloadWords('zh').reasons[known] ? known : ''; };
const human = (bytes, locale) => {
  if (!bytes) return '0 B';
  const units = ['B','KB','MB','GB','TB'], i = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / 1024 ** i).toLocaleString(locale === 'en' ? 'en-US' : locale === 'ja' ? 'ja-JP' : 'zh-CN', { maximumFractionDigits:i >= 3 ? 2 : 1 }) + ' ' + units[i];
};
const duration = (seconds, locale) => {
  if (seconds == null || !isFinite(seconds)) return '';
  const s = Math.max(1, Math.round(seconds)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return locale === 'en' ? (h ? `${h} h ${m % 60} min` : m ? `${m} min` : `${s} s`) : locale === 'ja' ? (h ? `${h} 時間 ${m % 60} 分` : m ? `${m} 分` : `${s} 秒`) : (h ? `${h} 小时 ${m % 60} 分` : m ? `${m} 分钟` : `${s} 秒`);
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

/* the failure: a cause, one line of what to do, the button that fixes it first and in colour. actions maps a fix name to a function;
   an unknown cause always offers the log package. In a row it is flat (the row's red edge says it failed); elsewhere a box. */
export function failureBox(reason, { locale = 'zh', actions = {}, details = null } = {}) {
  const w = downloadWords(locale), kind = failureKind(reason), box = document.createElement('div');
  /* a cause the service names but that has no fix here (engine mismatch, game running…) shows the service's own words */
  const named = !kind && details?.[locale] && !/^(UNKNOWN|)$/.test(reasonCode(reason));
  const [title, text] = kind ? w.reasons[kind] : named ? [details[locale], ''] : w.unknown;
  box.className = 'dl-fail'; box.dataset.reason = kind || (named ? 'named' : 'unknown'); box.setAttribute('role', 'alert');
  box.innerHTML = `<div class="dl-fail-text"><strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}</div><div class="dl-fail-actions"></div>`;
  const fixes = { NETWORK:['retry'], LOGIN:['browser','retry','source'], SPACE:['space','retry'], PASSWORD:['password'], VOLUMES:['retry','source'], CORRUPT:['retry','source'], NOEXE:['exe'] }[kind] || ['retry'];
  const row = box.querySelector('.dl-fail-actions');
  for (const fix of fixes) if (actions[fix]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = row.children.length ? 'dl-btn dl-quiet' : 'dl-btn dl-primary'; b.dataset.fix = fix; b.textContent = w.fix[fix];
    b.onclick = () => fix === 'password' ? askPassword(box, w, actions.password) : actions[fix](); row.append(b);
  }
  if (!kind && !named) {
    const b = document.createElement('button'); b.type = 'button'; b.className = row.children.length ? 'dl-btn dl-quiet' : 'dl-btn dl-primary'; b.dataset.fix = 'logs'; b.textContent = w.logs;
    b.onclick = () => openLogExport(); row.append(b);
  }
  return box;
}
function askPassword(box, w, use) {
  if (box.querySelector('.dl-password')) return box.querySelector('.dl-password input').focus();
  const form = document.createElement('form'); form.className = 'dl-password';
  form.innerHTML = `<input type="password" autocomplete="off" placeholder="${esc(w.passwordPh)}" aria-label="${esc(w.passwordPh)}" required><button class="dl-btn dl-primary">${esc(w.passwordGo)}</button>`;
  form.onsubmit = event => { event.preventDefault(); const value = form.querySelector('input').value; form.querySelector('input').value = ''; use(value); };
  box.append(form); form.querySelector('input').focus();
}
/* 反馈 → 提取日志: the top bar's 遇到问题？点这里反馈 opens the feedback window; its 提取日志 button is brought into view and focused */
export function openLogExport() {
  document.querySelector('[data-top-feedback]')?.click();
  let tries = 0;
  const find = () => {
    const button = [...document.querySelectorAll('dialog[open] button')].find(b => /提取日志|Export logs|ログを抽出/.test(b.textContent));
    if (button) { button.scrollIntoView({ block:'center' }); button.focus(); button.classList.add('dl-flash'); return; }
    if (++tries < 40) setTimeout(find, 50);
  };
  find();
}

/* the row's end, by group: one control that pauses or resumes or plays, then ⋯ with the rest (Steam / Xbox). A task that waits for
   the user has its button on the cause line instead, so the end keeps only ⋯. */
const rowOps = task => ({
  active:{ main:'pause', menu:['cancel','folder'] }, queued:{ main:'pause', menu:['first','up','down','cancel'] }, paused:{ main:'resume', menu:['cancel','folder'] },
  attention:{ main:'', menu:task.state === 'review' ? ['cancel'] : ['cancel','folder'] },
  done:task.kind === 'book' ? { main:'openBook', menu:['remove'] } : task.kind === 'jp' ? { main:'launch', menu:['remove'] } : { main:'launch', menu:['openWork','folder','remove'] } })[groupOf(task)];
const GAME_ONLY = new Set(['first','up','down','folder']);
const OP_ICON = { pause:'M9 6.5v11M15 6.5v11', resume:'M8.5 5.8v12.4L18.5 12z', launch:'M8.5 5.8v12.4L18.5 12z', cancel:'M7 7l10 10M17 7 7 17',
  first:'M6 5h12M12 19V9.5M7.5 14 12 9.5l4.5 4.5', up:'M12 18.5V6M7 11l5-5 5 5', down:'M12 5.5V18M7 13l5 5 5-5',
  folder:'M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z',
  openBook:'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13z',
  openWork:'M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V14M13.5 5H19v5.5M19 5l-8 8', remove:'M5 7h14M10 11v5.5M14 11v5.5M7 7l.8 11a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7M9.5 7V5h5v2' };
const MORE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
const usable = (task, on) => op => !!op && !!on[op] && (!GAME_ONLY.has(op) || task.kind === 'game') && (op !== 'launch' || !!task.gameId) && (op !== 'openWork' || !!task.gameId);

const hue = title => [...String(title || '')].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7) % 64;
const paintings = new WeakMap();
function paintThumb(box, task, cover, art, id, lead = false) {
  const name = taskName(task), last = paintings.get(box);
  if (last && last.cover === cover && last.id === id && last.lead === lead && last.name === name) return;
  const current = { cover, id, lead, name };
  paintings.set(box, current);
  function fallback(source = cover) {
    box.replaceChildren();
    box.style.setProperty('--dl-h', String(340 + hue(name)));
    if (!source) {
      const label = document.createElement('span');
      label.textContent = name; box.append(label); return;
    }
    const image = new Image();
    image.loading = lead ? 'eager' : 'lazy'; image.decoding = 'async';
    image.onload = () => {
      if (image.parentNode !== box) return;
      positionCover(image, lead ? 640 : 184, lead ? 208 : 86);
    };
    image.onerror = () => { if (image.parentNode === box) fallback(''); };
    image.alt = ''; image.src = source; box.append(image);
  }
  fallback();
  if (task.kind !== 'game' || !art || (!id && !name)) return;
  art(id, lead ? 'lead' : 'download', name).then(asset => {
    if (paintings.get(box) !== current || !box.isConnected) return;
    if (!asset?.src) return;
    const wide = new Image();
    wide.alt = '';
    wide.onerror = () => { if (paintings.get(box) === current) fallback(); };
    wide.onload = () => {
      if (paintings.get(box) !== current || !box.isConnected) return;
      box.replaceChildren(wide);
      if (asset.logo) {
        const logo = new Image();
        logo.className = 'dl-logo'; logo.alt = ''; logo.onerror = () => logo.remove();
        logo.src = asset.logo; box.append(logo);
      }
    };
    wide.src = asset.src;
  });
}

/* the progress row, in Steam's columns: the work's cover; its name over how much; the status (one word, the percent, that stage's
   bar); a failure's fix; the row's buttons. The row opens (click) to the five steps. on.cover(task) gives the cover; on[op] the
   controls; on.fixes(task) the failure's fixes. */
export function progressRow(task, { locale = 'zh', on = {} } = {}) {
  const w = downloadWords(locale), row = document.createElement('article');
  row.className = 'dl-task'; row.dataset.kind = task.kind; row.dataset.id = task.id;
  row.innerHTML = `<span class="dl-thumb" aria-hidden="true"></span>
    <div class="dl-task-main"><div class="dl-task-head"><button type="button" class="dl-task-title" data-dl-toggle aria-expanded="false"><strong></strong></button><small class="dl-task-kind"></small></div>
      <span class="dl-task-line"></span><ol class="dl-steps">${STEPS.slice(0, -1).map(step => `<li data-step="${step}">${esc(w.steps[step])}</li>`).join('')}</ol></div>
    <div class="dl-task-status"><span class="dl-stage"></span><span class="dl-pct"></span><div class="dl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>
    <div class="dl-task-end"><div class="dl-task-fail"></div><div class="dl-task-actions"></div></div>`;
  row.addEventListener('click', event => {
    if (event.target.closest('button:not([data-dl-toggle]), a, input, form, .dl-task-fail')) return;
    const open = row.dataset.open !== '1'; row.dataset.open = open ? '1' : '';
    row.querySelector('[data-dl-toggle]').setAttribute('aria-expanded', String(open));
  });
  updateProgressRow(row, task, { locale, on });
  return row;
}
export function updateProgressRow(row, task, { locale = 'zh', on = {} } = {}) {
  const w = downloadWords(locale);
  row.task = task; row.dataset.state = task.state; row.dataset.step = task.step; row.dataset.group = groupOf(task);
  if (!on.art) paintThumb(row.querySelector('.dl-thumb'), task, on.cover?.(task) ?? task.cover ?? '');
  row.toggleAttribute('data-work-title', task.kind === 'game' && !!task.work);
  row.querySelector('strong').textContent = taskName(task);
  row.querySelector('.dl-task-kind').textContent = [w.kinds[task.kind] || '', task.work && task.work !== task.title ? task.title : ''].filter(Boolean).join(' · ');
  const at = STEPS.indexOf(task.step);
  for (const li of row.querySelectorAll('.dl-steps li')) {
    const i = STEPS.indexOf(li.dataset.step);
    li.dataset.mark = task.state === 'done' || i < at ? 'done' : i === at ? (task.state === 'failed' ? 'failed' : task.state === 'paused' || task.state === 'review' ? 'paused' : 'now') : '';
  }
  const stage = stageOf(task, locale), bar = row.querySelector('.dl-bar');
  row.querySelector('.dl-stage').textContent = stage.label;
  bar.dataset.indeterminate = String(stage.fraction == null && task.state === 'active' && !task.queued);
  bar.style.setProperty('--p', String(stage.fraction ?? 0));
  bar.setAttribute('aria-valuenow', String(Math.round((stage.fraction ?? 0) * 100))); bar.setAttribute('aria-label', `${taskName(task)} · ${stage.label}`);
  row.querySelector('.dl-pct').textContent = stage.fraction != null && task.state !== 'done' && task.state !== 'failed' ? (stage.fraction > 0 && stage.fraction < .01 ? '<1%' : Math.floor(stage.fraction * 100) + '%') : '';
  const parts = [];
  if (task.state === 'done') { if (task.kind === 'game' && task.gameId) parts.push(w.added); }
  else if (task.state !== 'failed' && task.state !== 'review') {
    if (task.total && (task.step === 'download' || task.queued || task.state === 'paused')) parts.push(task.received && !task.queued ? `${human(task.received, locale)} / ${human(task.total, locale)}` : human(task.total, locale));
    if (task.state === 'active' && task.speed) parts.push(`${human(task.speed, locale)}/s`);
    if (task.state === 'active' && task.eta != null) parts.push(w.left(duration(task.eta, locale)));
  }
  row.querySelector('.dl-task-line').textContent = parts.join(' · ');
  /* Steam: a failed row is a row; its status says what went wrong in a word or two (the rest on hover) and the fix sits beside the row's buttons */
  const fail = row.querySelector('.dl-task-fail'), key = task.state === 'failed' ? 'failed:' + String(task.reason) : task.state === 'review' ? 'review' : '';
  if (fail.dataset.key !== key) {
    fail.dataset.key = key;
    if (task.state === 'failed') fail.replaceChildren(failureBox(task.reason, { locale, actions:on.fixes?.(task) || {}, details:task.details }));
    else if (task.state === 'review' && on.review) {
      const box = document.createElement('div'); box.className = 'dl-fail'; box.dataset.reason = 'review';
      box.innerHTML = `<div class="dl-fail-text"><p>${esc(w.reviewNote)}</p></div><div class="dl-fail-actions"><button type="button" class="dl-btn" data-fix="review">${esc(w.deploy)}</button></div>`;
      box.querySelector('button').onclick = () => on.review(row.task);
      fail.replaceChildren(box);
    } else fail.replaceChildren();
  }
  const stageWord = row.querySelector('.dl-stage'), cause = fail.querySelector('.dl-fail strong')?.textContent;
  if (task.state === 'failed' && cause) stageWord.textContent = cause;
  stageWord.title = task.state === 'failed' || task.state === 'review' ? fail.querySelector('.dl-fail p')?.textContent || '' : '';
  /* an entry that cannot start the game (opened from a search, not from the app) shows the work's page in its place */
  const ops = rowOps(task), ok = usable(task, on), main = ok(ops.main) ? ops.main : ops.main === 'launch' && ok('openWork') ? 'openWork' : '', menu = ops.menu.filter(op => op !== main && ok(op));
  const actions = row.querySelector('.dl-task-actions'), want = main + '|' + menu.join();
  if (actions.dataset.ops === want) return;
  actions.dataset.ops = want;
  const button = (op, icon) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-btn dl-op-icon'; b.dataset.op = op;
    b.innerHTML = icon; b.setAttribute('aria-label', w[op]); b.dataset.tip = w[op];
    return b;
  };
  const kids = [];
  if (main === 'launch' || main === 'openBook') {
    /* Steam's 开始游戏: the one worded button on a finished row */
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-btn dl-play dl-primary'; b.dataset.op = main;
    b.innerHTML = svg(OP_ICON[main], 16) + `<span>${esc(w[main])}</span>`;
    b.onclick = async () => { b.disabled = true; try { await on[main](row.task); } finally { b.disabled = false; } };
    kids.push(b);
  } else if (main) {
    const b = button(main, svg(OP_ICON[main], 16));
    b.onclick = async () => { b.disabled = true; try { await on[main](row.task); } finally { b.disabled = false; } };
    kids.push(b);
  } else kids.push(Object.assign(document.createElement('span'), { className:'dl-op-gap' }));
  if (menu.length) {
    const b = button('more', MORE); b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
    b.onclick = () => openLibraryMenu({ anchor:b, drop:true, host:row.closest('dialog') || document.body, label:w.more, esc, icon:name => svg(OP_ICON[name] || '', 16, 'icon'),
      items:menu.map(op => ({ id:op, label:w[op], icon:op, danger:op === 'cancel', disabled:(op === 'first' || op === 'up') && /first|only/.test(row.dataset.pos || '') || op === 'down' && /last|only/.test(row.dataset.pos || '') })),
      onPick:op => on[op]?.(row.task) });
    kids.push(b);
  }
  actions.replaceChildren(...kids);
}

/* all tasks, polled: fast while something runs, slowly otherwise. Sources that do not exist yet answer nothing. The speed of
   everything running is kept for Steam's graph (the last two minutes). */
const HISTORY = 150;
export function createTaskHub(api) {
  const listeners = new Set(), books = createDownloadStore(api), history = [];
  let tasks = [], timer = 0, bookTasks = [], stopBooks = null, info = { destination:'', free:null }, samples = 0;
  const emit = () => { for (const listener of listeners) listener(tasks); };
  let revision = 0;
  async function refresh() {
    const ticket = ++revision;
    const [games, japanese] = await Promise.all([
      /* the service lists jobs newest first and runs the oldest queued one next: the queue is shown in the order it runs */
      api('remote_game_library', { operation:'state' }).then(s => { if (ticket !== revision) return []; info = { destination:s?.destination || '', free:s?.free ?? null }; const all = (s?.jobs || []).map(fromGameJob); return [...all.filter(t => !t.queued), ...all.filter(t => t.queued).reverse()]; }).catch(() => []),
      Promise.all(trackedJapanese().map(([id, title]) => api('jp_fetch_status', { id }).then(s => s && s.status !== 'idle' && s.status !== 'cancelled' ? fromJapaneseJob({ ...s, id, gameId:id, title }) : null).catch(() => null)))
        .then(list => list.filter(Boolean))]);
    if (ticket !== revision) return tasks;
    void books.refresh().catch(() => {});
    tasks = [...games, ...japanese, ...bookTasks];
    const sum = summarize(tasks);
    if (sum.running.length) { history.push(sum.speed); samples++; if (history.length > HISTORY) history.splice(0, history.length - HISTORY); } else if (!tasks.some(t => t.state === 'paused')) history.length = 0;
    emit(); schedule();
    return tasks;
  }
  function schedule() {
    clearTimeout(timer);
    if (listeners.size) timer = setTimeout(() => refresh().catch(() => {}), tasks.some(t => t.state === 'active') ? 800 : 8000);
  }
  return {
    get tasks() { return tasks; }, get info() { return info; }, get history() { return history; }, get samples() { return samples; }, refresh, books,
    subscribe(listener) {
      listeners.add(listener);
      if (!stopBooks) stopBooks = books.subscribe(state => { bookTasks = (state.tasks || []).map(fromBookTask); tasks = [...tasks.filter(t => t.kind !== 'book'), ...bookTasks]; emit(); });
      listener(tasks); void refresh().catch(() => {});
      return () => { listeners.delete(listener); if (!listeners.size) { clearTimeout(timer); stopBooks?.(); stopBooks = null; } };
    }
  };
}

/* 2026-12-16 (owner: 右上角下载不用了吧，下面不是有下载吗): no top-bar icon. Downloads live at the bottom centre, like Steam's 管理下载:
   the library's status bar keeps its 管理下载 button, and every other page gets a small glass pill in the same place, shown only
   while something downloads, waits or needs the user. Both carry Steam's thin progress line. The state goes on <html> as
   data-downloads and --dl-p / --dl-meta, so the library's button shows it without this module touching the library. */
let mounted = null;
export function mountDownloadsDock({ api, locale = 'zh', invoke, onOpenGame, onOpenBook, onLaunch, onFindSource, games, host = document.body }) {
  mounted?.stop(); mounted?.dock.remove();
  const w = downloadWords(locale), hub = createTaskHub(api), root = document.documentElement, dock = document.createElement('button');
  dock.type = 'button'; dock.className = 'dl-dock'; dock.dataset.downloadsDock = ''; dock.hidden = true;
  dock.innerHTML = `<span class="dl-dock-icon">${svg(ICON.down, 16)}</span><span class="dl-dock-text"><strong></strong><small></small></span><span class="dl-dock-bar" aria-hidden="true"><i></i></span>`;
  host.append(dock);
  const open = () => openDownloads({ api, locale, invoke, hub, onOpenGame, onOpenBook, onLaunch, onFindSource, games });
  dock.onclick = open;
  const stop = hub.subscribe(tasks => {
    const sum = summarize(tasks), state = sum.running.length ? 'busy' : sum.attention.length ? 'attention' : sum.queued.length ? 'queued' : '';
    const label = sum.running.length ? (sum.running.length === 1 ? taskName(sum.running[0]) : w.running(sum.running.length)) : sum.attention.length ? w.failedN(sum.attention.length) : sum.queued.length ? w.queuedN(sum.queued.length) : '';
    const meta = sum.running.length ? [sum.fraction != null ? Math.floor(sum.fraction * 100) + '%' : '', sum.speed ? human(sum.speed, locale) + '/s' : '', sum.running.length === 1 && sum.queued.length ? w.others(sum.queued.length) : ''].filter(Boolean).join(' · ') : '';
    dock.hidden = !state; dock.dataset.state = state;
    dock.querySelector('strong').textContent = label; dock.querySelector('small').textContent = meta;
    dock.setAttribute('aria-label', label ? `${w.entry} · ${label}${meta ? ' · ' + meta : ''}` : w.entry); dock.title = dock.getAttribute('aria-label');
    if (state) root.dataset.downloads = state; else delete root.dataset.downloads;
    root.style.setProperty('--dl-p', String(sum.fraction ?? 0));
    /* 作品库底栏：下载时「管理下载」换成正在下的那部和进度、速度，像 Steam 底栏 */
    root.style.setProperty('--dl-meta', JSON.stringify(sum.running.length ? [label, meta].filter(Boolean).join(' · ') : label));
  });
  mounted = { dock, hub, stop, open };
  return mounted;
}
/* the library's 管理下载, the add-game dialog's 还没有游戏？ and anything else that wants the page: the one the dock opens */
export function showDownloads() { return mounted?.open(); }

/* Steam's network graph: one bar per sample (0.8 s) at a fixed width, the newest on the right, and a line at the peak. A new sample
   slides the bars one slot to the left instead of redrawing them stretched, so the graph moves steadily and never jumps */
export const GRAPH = { width:600, height:96, slots:120 };
function paintGraph(figure, history, locale, samples = history.length) {
  const w = downloadWords(locale), { width:W, height:H, slots:N } = GRAPH, slot = W / N, shown = history.slice(-N);
  const peak = Math.max(0, ...history), top = Math.max(1, peak * 1.2);
  figure.querySelector('.dl-graph-bars').setAttribute('d', shown.map((v, i) => {
    const x = W - (shown.length - i) * slot, y = H - (v / top) * H;
    return v > 0 ? `M${(x + slot * .15).toFixed(2)} ${H}V${y.toFixed(2)}H${(x + slot * .85).toFixed(2)}V${H}Z` : '';
  }).join(''));
  const peakY = H - (peak / top) * H;
  figure.querySelector('.dl-graph-peak').setAttribute('d', peak ? `M0 ${peakY.toFixed(2)}H${W}` : '');
  figure.querySelector('[data-sum="peak"] dd').textContent = peak ? human(peak, locale) + '/s' : w.none;
  const bars = figure.querySelector('.dl-graph-slide');
  if (Number(figure.dataset.samples || 0) < samples && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    bars.style.transition = 'none'; bars.style.transform = `translateX(${slot}px)`;
    void bars.getBoundingClientRect();
    bars.style.transition = 'transform .8s linear'; bars.style.transform = 'translateX(0)';
  }
  figure.dataset.samples = String(samples);
}

let opened = null;
export async function openDownloads({ api, locale = 'zh', invoke, hub = createTaskHub(api), onOpenGame, onOpenBook, onLaunch, onFindSource, games }) {
  if (opened?.isConnected) { opened.querySelector('[data-dl-close]').focus(); return opened; }
  const w = downloadWords(locale), d = document.createElement('dialog');
  d.className = 'dl-panel'; d.setAttribute('aria-label', w.title);
  /* The art, speed graph and controls share one band. Batch actions live on the list headings. */
  const tool = (attr, icon, word) => `<button type="button" class="dl-btn dl-op-icon" ${attr} aria-label="${esc(word)}" data-tip="${esc(word)}">${svg(icon, 16)}</button>`;
  d.innerHTML = `<div class="dl-page">
    <section class="dl-hero" data-dl-hero aria-label="${esc(w.now)}"><div class="dl-hero-tools">${tool('data-dl-close', ICON.close, w.close)}</div><div class="dl-hero-slot"></div>
      <figure class="dl-graph" aria-label="${esc(w.network)}">
        <svg viewBox="0 0 ${GRAPH.width} ${GRAPH.height}" preserveAspectRatio="none" aria-hidden="true"><path class="dl-graph-base" d="M0 ${GRAPH.height}H${GRAPH.width}"/><g class="dl-graph-slide"><path class="dl-graph-bars"/></g><path class="dl-graph-peak"/></svg>
        <figcaption><dl class="dl-stats">${[['speed', w.sumSpeed], ['peak', w.sumPeak], ['left', w.sumLeft]].map(([k, t]) => `<div data-sum="${k}"><dt>${esc(t)}</dt><dd>${esc(w.none)}</dd></div>`).join('')}
          <div data-sum="disk"><dt>${esc(w.sumDisk)}</dt><dd><span>${esc(w.none)}</span><button type="button" class="dl-link" data-dl-destination>${esc(w.change)}</button></dd></div></dl></figcaption></figure></section>
    <section class="dl-tasks" aria-label="${esc(w.tasks)}" data-dl-tasks>${GROUPS.map(g => `<section class="dl-group" data-group="${g}" hidden><header class="dl-group-head"><h3>${esc(w.groups[g])}<span class="dl-group-count"></span></h3>${g === 'done' ? `<button type="button" class="dl-link" data-dl-clear>${esc(w.clearDone)}</button>` : ''}</header><div class="dl-group-list"></div></section>`).join('')}
      <p class="dl-idle" data-dl-idle>${esc(w.idle)}</p></section></div>`;
  document.body.append(d); opened = d; document.documentElement.dataset.downloadsPage = '';
  const list = d.querySelector('[data-dl-tasks]'), hero = d.querySelector('[data-dl-hero]'), slot = hero.querySelector('.dl-hero-slot');
  const bulk = (op, label) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'dl-link'; b.dataset.dlAll = op; b.textContent = label;
    return b;
  };
  const pauseAll = bulk('pause', w.pauseAll), resumeAll = bulk('resume', w.resumeAll);
  const heading = group => list.querySelector('[data-group="' + group + '"] .dl-group-head');
  const emptyQueue = document.createElement('p');
  emptyQueue.className = 'dl-idle'; emptyQueue.textContent = w.emptyQueue;
  heading('queued').after(emptyQueue);
  heading('queued').append(pauseAll); heading('paused').append(resumeAll);
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  const pickDestination = () => invoke?.('pick_directories', { multiple:false }).then(p => p?.[0] && call('destination', { directory:p[0] })).then(() => hub.refresh());
  const fixes = task => ({
    retry:() => control(task, 'resume'), source:onFindSource ? () => { close(); onFindSource(taskName(task)); } : null, browser:task.site ? () => call('site_open', { site:task.site }) : null,
    space:pickDestination,
    password:password => call('resume', { id:task.id, password }).then(() => hub.refresh()),
    exe:() => invoke?.('pick_executable', { directory:task.directory }).then(p => p && call('select_exe', { id:task.id, executable:p })).then(() => hub.refresh())
  });
  async function control(task, op) {
    if (task.kind === 'book') {
      /* the bookshelf service removes only a finished, failed or paused task: a running one is cancelled first, then removed */
      if (op === 'cancel' && task.state !== 'done' && task.state !== 'failed' && task.state !== 'paused') await hub.books.control('cancel', task.id);
      await hub.books.control(op === 'cancel' || op === 'remove' ? 'remove' : op, task.id);
    }
    else if (task.kind === 'jp' && task.state === 'done') untrackJapanese(task.id);
    else if (task.kind === 'jp') await api(op === 'pause' ? 'jp_fetch_pause' : op === 'cancel' || op === 'remove' ? 'jp_fetch_cancel' : 'jp_fetch_resume', { id:task.id });
    else if (['first','up','down'].includes(op)) await call('move', { id:task.id, to:op });
    else { if (op === 'cancel' && task.state === 'active') await call('pause', { id:task.id }); await call(op === 'cancel' || op === 'remove' ? 'dismiss' : op, { id:task.id }); }
    if (task.kind === 'game') {
      // The search dialog stops polling as soon as a job pauses. Dismiss may arrive later.
      document.dispatchEvent(new Event('megulit:game-downloads-changed'));
      if (mounted && mounted.hub !== hub) void mounted.hub.refresh().catch(() => {});
    }
    await hub.refresh();
  }
  const art = libraryArt(api);
  let library, match;
  // Defer the full local image until a row approaches the viewport. Progress ticks keep the same node.
  const near = new WeakSet();
  const visible = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const row = entry.target;
      if (!entry.isIntersecting || !row.isConnected) continue;
      near.add(row); visible.unobserve(row);
      paintRow(row);
    }
  }, { root:d.querySelector('.dl-page'), rootMargin:'240px' });
  function paintRow(row) {
    const list = (typeof games === 'function' ? games() : games) || [];
    if (library !== list) { library = list; match = indexCovers(list); }
    const t = row.task, lead = row.classList.contains('dl-task-hero'), game = match(t);
    const id = t.kind === 'game' && (t.gameId || game?.id);
    const box = row.querySelector('.dl-thumb');
    if (t.kind === 'game' && !lead && !near.has(row)) {
      visible.observe(row);
      if (paintings.has(box)) { paintings.delete(box); box.replaceChildren(); }
      return;
    }
    paintThumb(box, t, game?.cover || t.cover || '', art, id, lead);
  }
  const on = { art, pause:t => control(t, 'pause'), resume:t => control(t, 'resume'), cancel:t => control(t, 'cancel'), remove:t => control(t, 'remove'),
    first:t => control(t, 'first'), up:t => control(t, 'up'), down:t => control(t, 'down'), folder:t => api('remote_game_open_directory', { id:t.id }),
    launch:onLaunch ? t => { d.close(); onLaunch(t.gameId); } : null,
    openWork:t => { if (t.gameId) { d.close(); onOpenGame?.(t.gameId); } }, openBook:t => { d.close(); onOpenBook?.(t.bookId); },
    review:t => { d.close(); import('./japanese-fetch.js').then(m => m.openJapaneseFetch({ api, locale, id:t.gameId, title:t.title, onLaunch:() => onLaunch?.(t.gameId) })); }, fixes };
  d.querySelector('[data-dl-destination]').onclick = pickDestination;
  for (const b of d.querySelectorAll('[data-dl-all]')) b.onclick = async () => {
    const op = b.dataset.dlAll, from = op === 'pause' ? ['active','queued'] : ['paused'], tasks = hub.tasks.filter(t => from.includes(groupOf(t)));
    /* the service lists paused games newest first and runs whatever is resumed first: resume the oldest first, so the queue keeps its order */
    const order = op === 'resume' ? [...tasks.filter(t => t.kind === 'game').reverse(), ...tasks.filter(t => t.kind !== 'game')] : tasks;
    b.disabled = true;
    try { for (const task of order) await control(task, op).catch(() => {}); } finally { b.disabled = false; }
  };
  d.querySelector('[data-dl-clear]').onclick = async () => {
    for (const task of hub.tasks.filter(t => t.state === 'done')) await control(task, 'remove').catch(() => {});
  };
  const paintSummary = tasks => {
    const sum = summarize(tasks), info = hub.info || {};
    d.querySelector('[data-sum="speed"] dd').textContent = sum.speed ? human(sum.speed, locale) + '/s' : w.none;
    d.querySelector('[data-sum="left"] dd').textContent = sum.eta != null ? duration(sum.eta, locale) : w.none;
    d.querySelector('[data-sum="disk"] span').textContent = info.free != null ? human(info.free, locale) : w.none;
    d.querySelector('[data-sum="disk"]').title = info.destination || '';
    const group = heading(sum.running.length > 1 ? 'active' : 'queued');
    if (pauseAll.parentElement !== group) group.append(pauseAll);
    pauseAll.hidden = sum.running.length + sum.queued.length < 2;
    resumeAll.hidden = tasks.filter(t => groupOf(t) === 'paused').length < 2;
  };
  /* rows are kept and updated in place, so bars ease from their last value; new rows slide in, gone rows fade out; a row whose
     group changes (downloading → done) moves to that group. The first running task (a game before the others) is the hero. */
  const unsubscribe = hub.subscribe(tasks => {
    const seen = new Set(), byGroup = new Map(GROUPS.map(g => [g, []]));
    for (const task of tasks) {
      const key = task.kind + ':' + task.id; seen.add(key);
      let row = d.querySelector(`.dl-task[data-key="${CSS.escape(key)}"]:not(.dl-leaving)`);
      if (row) updateProgressRow(row, task, { locale, on });
      else { row = progressRow(task, { locale, on }); row.dataset.key = key; row.classList.add('dl-entering'); row.addEventListener('animationend', () => row.classList.remove('dl-entering'), { once:true }); }
      byGroup.get(groupOf(task)).push(row);
    }
    for (const row of d.querySelectorAll('.dl-task:not(.dl-leaving)')) if (!seen.has(row.dataset.key)) {
      visible.unobserve(row); row.classList.add('dl-leaving');
      const gone = () => row.remove();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) gone(); else { row.addEventListener('animationend', gone, { once:true }); setTimeout(gone, 400); }
    }
    const running = byGroup.get('active'), paused = byGroup.get('paused');
    const lead = running.find(row => row.task.kind === 'game') || running[0] ||
      paused.find(row => row === slot.firstElementChild) || paused[0];
    byGroup.set('paused', paused.filter(row => row !== lead));
    byGroup.set('active', running.filter(row => row !== lead));
    for (const row of d.querySelectorAll('.dl-task-hero')) if (row !== lead) row.classList.remove('dl-task-hero');
    if (lead) { lead.classList.add('dl-task-hero'); if (slot.firstElementChild !== lead) slot.replaceChildren(lead); }
    else slot.replaceChildren();
    if (lead) paintRow(lead);
    for (const rows of byGroup.values()) rows.forEach(paintRow);
    if (lead && running.length <= 1 && lead.task.step === 'download') {
      const t = lead.task;
      lead.querySelector('.dl-task-line').textContent = t.total ? human(t.received, locale) + ' / ' + human(t.total, locale) : '';
    }
    hero.dataset.lead = lead ? '1' : '';
    hero.setAttribute('aria-label', lead?.task.state === 'paused' ? w.stage.paused : w.now);
    emptyQueue.hidden = !lead || tasks.length > 1;
    paintGraph(hero.querySelector('.dl-graph'), hub.history || [], locale, hub.samples);
    for (const [group, rows] of byGroup) {
      const section = list.querySelector(`.dl-group[data-group="${group}"]`), box = section.querySelector('.dl-group-list');
      section.hidden = !rows.length && (group !== 'queued' || emptyQueue.hidden);
      section.querySelector('.dl-group-count').textContent = String(rows.length);
      const here = [...box.children].filter(row => !row.classList.contains('dl-leaving'));
      if (rows.some((row, i) => here[i] !== row) || here.length !== rows.length) for (const row of rows) box.append(row);
      /* the queue's ends, for ⋯: the first cannot go up or jump ahead, the last cannot go down */
      rows.forEach((row, i) => { row.dataset.pos = group !== 'queued' ? '' : rows.length === 1 ? 'only' : i === 0 ? 'first' : i === rows.length - 1 ? 'last' : 'mid'; });
      /* under 排队中 the stage word would repeat the heading: the place in line says more (Xbox's queue) */
      if (group === 'queued') rows.forEach((row, i) => { row.querySelector('.dl-stage').textContent = i === 0 ? w.nextUp : w.queueAt(i + 1); });
    }
    d.querySelector('[data-dl-idle]').hidden = tasks.length > 0;
    paintSummary(tasks);
  });
  const close = () => {
    if (d.dataset.closing) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return d.close();
    d.dataset.closing = '1'; setTimeout(() => d.close(), 180);
  };
  d.querySelector('[data-dl-close]').onclick = close;
  d.addEventListener('cancel', event => { event.preventDefault(); close(); });
  d.addEventListener('close', () => { visible.disconnect(); unsubscribe(); d.remove(); if (opened === d) { opened = null; delete document.documentElement.dataset.downloadsPage; } }, { once:true });
  d.showModal();
  d.querySelector('[data-dl-close]').focus();
  return d;
}

/* the first time list entry results would show, the local list notice is asked once (the same one as the entry buttons) */
export async function ensureConsent({ api, locale }) {
  const state = await api('remote_game_library', { operation:'sites' }).catch(() => null);
  if (!state || state.accepted) return true;
  const { askSiteConsent } = await import('./remote-games.js');
  return askSiteConsent({ api, locale });
}
