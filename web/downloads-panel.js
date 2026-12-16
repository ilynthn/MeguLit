// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 下载 (approved by the maintainer): one panel for every download — games (remote_game_library), Japanese data (jp_fetch_*)
   and the bookshelf (novel_downloads) — opened from the bottom centre (the library's 管理下载, elsewhere a pill while something runs).
   Every task draws with the same progress row (steps: 排队 · 下载 · 校验 · 解压 · 部署 · 完成 / 失败, speed and time left, the
   volume being unpacked) and fails with the same error box (a cause in plain words and buttons that fix it; an unknown cause
   asks for the log package). On top sits one search for games, novels and comics; game results are grouped by work, each
   version opens a glass card with its details and 安装. The service does the work: this module only asks and draws. */
import { createDownloadStore, taskFraction } from './novel-downloads.js';

const WORDS = {
  zh: { title:'下载', close:'关闭', search:'搜游戏、小说、漫画', go:'搜索', all:'全部', game:'游戏', novel:'小说', comic:'漫画', tasks:'下载任务', idle:'现在没有下载。搜一部作品，或者在游戏库「外部网站 / NAS / 网盘」里挑一个文件。',
    steps:{ queued:'排队', download:'下载', verify:'校验', extract:'解压', deploy:'部署', done:'完成', failed:'失败', paused:'已暂停', review:'待确认' },
    kinds:{ game:'游戏', jp:'日文数据', book:'书架' }, volume:(n, m) => `第 ${n} / ${m} 卷`, left:s => `还剩 ${s}`, speed:'速度',
    pause:'暂停', resume:'继续', retry:'重试', cancel:'取消', remove:'从列表移除（不删文件）', openWork:'打开作品页', review:'查看并部署', openBook:'去书架阅读', install:'安装', installing:'正在安装', added:'已加入游戏库', play:'开始玩',
    searching:'正在搜…', nothing:'没有找到。换个写法试试，中文名、日文名都可以。', siteFailed:site => `${site} 没有响应，其他来源的结果照常显示`, more:'更多结果',
    version:{ original:'原版', chinese:'汉化', steam:'Steam', dl:'DL 版', patch:'补丁', other:'其他' }, lang:{ ja:'日文', zh:'中文', en:'英文' }, volumes:n => `${n} 个分卷`,
    files:'文件', size:'大小', from:'来源', about:'简介', readable:'可直接读', comicTag:'漫画', addShelf:'加入书架', onShelf:'已在书架', details:'详情',
    reasons:{ NETWORK:['网络不通','检查网络或代理，然后重试。'], LOGIN:['站点要求登录或有验证码','在浏览器里打开这个站，登录或过了验证以后再试；也可以换一个来源。'],
      SPACE:['磁盘空间不足','腾出空间，或者把下载位置换到空间多的盘。'], PASSWORD:['解压密码不对','输入发布页写的解压密码再试。'], VOLUMES:['分卷不全','有的分卷没下到。重试，或者换一个来源。'],
      CORRUPT:['文件损坏','下载的文件和来源对不上。重试，或者换一个来源。'], NOEXE:['找不到游戏程序','压缩包已经解开，但认不出哪个是游戏程序。手动选一下就能加入游戏库。'] },
    fix:{ retry:'重试', source:'换一个来源', space:'更改下载位置', password:'输入密码', exe:'手动选择启动程序', browser:'在浏览器里打开' }, passwordPh:'解压密码', passwordGo:'用这个密码继续',
    unknown:['原因不明','请在「帮助」里点「提取日志」，把日志压缩包发到 QQ 群 1131267542，并 @lazydoll 说明「下载失败」。'], logs:'打开帮助 · 提取日志',
    entry:'下载', running:n => `${n} 个下载进行中`, queuedN:n => `${n} 个下载在排队`, failedN:n => `${n} 个下载需要处理`, others:n => `等 ${n} 项`,
    groups:{ active:'正在下载', attention:'需要你处理', queued:'排队中', paused:'已暂停', done:'已完成' }, clearDone:'清除已完成', pauseAll:'全部暂停', resumeAll:'全部继续',
    first:'下一个就下它', up:'往前排', down:'往后排', folder:'打开所在目录', launch:'开始游戏', deploy:'去部署',
    sumSpeed:'速度', sumLeft:'还剩', sumDisk:'下载位置可用', change:'更改', none:'—' },
  en: { title:'Downloads', close:'Close', search:'Search games, novels, comics', go:'Search', all:'All', game:'Games', novel:'Novels', comic:'Comics', tasks:'Downloads', idle:'Nothing is downloading. Search for a work, or pick a file in Websites / NAS / Cloud drive in the library.',
    steps:{ queued:'Queued', download:'Download', verify:'Verify', extract:'Extract', deploy:'Install', done:'Done', failed:'Failed', paused:'Paused', review:'Waiting for you' },
    kinds:{ game:'Game', jp:'Japanese data', book:'Bookshelf' }, volume:(n, m) => `volume ${n} of ${m}`, left:s => `${s} left`, speed:'Speed',
    pause:'Pause', resume:'Resume', retry:'Retry', cancel:'Cancel', remove:'Remove from list (keeps files)', openWork:'Open the work', review:'Review and install', openBook:'Read on the shelf', install:'Install', installing:'Installing', added:'Added to the library', play:'Play',
    searching:'Searching…', nothing:'Nothing found. Try another spelling; Chinese and Japanese titles both work.', siteFailed:site => `${site} did not answer; results from other sources are shown`, more:'More results',
    version:{ original:'Original', chinese:'Chinese patch', steam:'Steam', dl:'DL', patch:'Patch', other:'Other' }, lang:{ ja:'Japanese', zh:'Chinese', en:'English' }, volumes:n => `${n} volumes`,
    files:'Files', size:'Size', from:'From', about:'About', readable:'Readable now', comicTag:'Comic', addShelf:'Add to shelf', onShelf:'On the shelf', details:'Details',
    reasons:{ NETWORK:['No connection','Check your network or proxy, then retry.'], LOGIN:['The site wants a login or a captcha','Open the site in your browser, sign in or pass the check, then try again; or use another source.'],
      SPACE:['Not enough disk space','Free some space, or move the download folder to a larger drive.'], PASSWORD:['Wrong archive password','Enter the password from the release page and try again.'], VOLUMES:['Volumes missing','Some volumes did not arrive. Retry, or use another source.'],
      CORRUPT:['File damaged','The download does not match its source. Retry, or use another source.'], NOEXE:['Game program not found','The archive is unpacked, but which file starts the game is unclear. Pick it and the game joins the library.'] },
    fix:{ retry:'Retry', source:'Use another source', space:'Change download folder', password:'Enter password', exe:'Choose the game program', browser:'Open in browser' }, passwordPh:'Archive password', passwordGo:'Continue with this password',
    unknown:['Unknown cause','In Help, click Export logs, send the log package to QQ group 1131267542 and @lazydoll with “download failed”.'], logs:'Open Help · Export logs',
    entry:'Downloads', running:n => n === 1 ? '1 download running' : `${n} downloads running`, queuedN:n => n === 1 ? '1 download queued' : `${n} downloads queued`, failedN:n => n === 1 ? '1 download needs you' : `${n} downloads need you`, others:n => `and ${n} more`,
    groups:{ active:'Downloading', attention:'Needs you', queued:'Up next', paused:'Paused', done:'Completed' }, clearDone:'Clear completed', pauseAll:'Pause all', resumeAll:'Resume all',
    first:'Download this next', up:'Move up', down:'Move down', folder:'Open folder', launch:'Play', deploy:'Install now',
    sumSpeed:'Speed', sumLeft:'Time left', sumDisk:'Free in download folder', change:'Change', none:'—' },
  ja: { title:'ダウンロード', close:'閉じる', search:'ゲーム・小説・漫画を検索', go:'検索', all:'すべて', game:'ゲーム', novel:'小説', comic:'漫画', tasks:'ダウンロード', idle:'ダウンロード中のものはありません。作品を検索するか、ライブラリの「外部サイト / NAS / クラウド」でファイルを選んでください。',
    steps:{ queued:'待機', download:'ダウンロード', verify:'検証', extract:'展開', deploy:'配置', done:'完了', failed:'失敗', paused:'一時停止', review:'確認待ち' },
    kinds:{ game:'ゲーム', jp:'日本語データ', book:'本棚' }, volume:(n, m) => `${m} 分割中 ${n} 番目`, left:s => `残り ${s}`, speed:'速度',
    pause:'一時停止', resume:'再開', retry:'再試行', cancel:'キャンセル', remove:'一覧から外す（ファイルは残す）', openWork:'作品ページを開く', review:'確認して配置', openBook:'本棚で読む', install:'インストール', installing:'インストール中', added:'ライブラリに追加しました', play:'プレイ',
    searching:'検索中…', nothing:'見つかりませんでした。表記を変えてみてください。中国語名・日本語名どちらでも検索できます。', siteFailed:site => `${site} が応答しません。ほかの結果は表示しています`, more:'さらに表示',
    version:{ original:'原版', chinese:'中国語化', steam:'Steam', dl:'DL 版', patch:'パッチ', other:'その他' }, lang:{ ja:'日本語', zh:'中国語', en:'英語' }, volumes:n => `${n} 分割`,
    files:'ファイル', size:'サイズ', from:'提供元', about:'紹介', readable:'すぐ読める', comicTag:'漫画', addShelf:'本棚に追加', onShelf:'本棚にあります', details:'詳細',
    reasons:{ NETWORK:['ネットワークにつながりません','ネットワークやプロキシを確認して再試行してください。'], LOGIN:['ログインか認証が必要なサイトです','ブラウザーでサイトを開き、ログインや認証を済ませてから再試行するか、別の提供元を使ってください。'],
      SPACE:['ディスクの空きが足りません','空きを作るか、保存先を空きの多いドライブに変えてください。'], PASSWORD:['展開パスワードが違います','配布ページのパスワードを入力して再試行してください。'], VOLUMES:['分割ファイルが足りません','一部の分割ファイルが届いていません。再試行するか、別の提供元を使ってください。'],
      CORRUPT:['ファイルが壊れています','ダウンロードしたファイルが提供元と一致しません。再試行するか、別の提供元を使ってください。'], NOEXE:['ゲームの実行ファイルが見つかりません','展開は済んでいますが、どれがゲームの実行ファイルか分かりません。選ぶとライブラリに追加されます。'] },
    fix:{ retry:'再試行', source:'別の提供元', space:'保存先を変更', password:'パスワードを入力', exe:'実行ファイルを選ぶ', browser:'ブラウザーで開く' }, passwordPh:'展開パスワード', passwordGo:'このパスワードで続ける',
    unknown:['原因不明','「ヘルプ」で「ログを抽出」を押し、ログの圧縮ファイルを QQ グループ 1131267542 に送って @lazydoll に「ダウンロード失敗」と伝えてください。'], logs:'ヘルプを開く · ログを抽出',
    entry:'ダウンロード', running:n => `${n} 件ダウンロード中`, queuedN:n => `${n} 件が待機中`, failedN:n => `${n} 件の対応が必要`, others:n => `ほか ${n} 件`,
    groups:{ active:'ダウンロード中', attention:'対応が必要', queued:'待機中', paused:'一時停止中', done:'完了' }, clearDone:'完了したものを消去', pauseAll:'すべて一時停止', resumeAll:'すべて再開',
    first:'次にダウンロード', up:'前へ', down:'後ろへ', folder:'フォルダーを開く', launch:'プレイ', deploy:'配置する',
    sumSpeed:'速度', sumLeft:'残り', sumDisk:'保存先の空き', change:'変更', none:'—' }
};
export const downloadWords = locale => WORDS[locale] || WORDS.zh;
const STEPS = ['queued','download','verify','extract','deploy','done'];
const svg = (d, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { down:'M12 4v10.5M7.5 10 12 14.5 16.5 10M5 19.5h14', close:'M6 6l12 12M18 6 6 18', search:'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5 20 20',
  game:'M6 9h12a3 3 0 0 1 3 3v2a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.8A3 3 0 0 1 3 14v-2a3 3 0 0 1 3-3zM8 11v2M7 12h2M15.5 12h.01M17.5 12h.01', book:'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13z',
  jp:'M4 6h9M8.5 4v2M6 6c0 4 2.5 7 6 8M11 6c-.5 3.5-2.5 6.5-6 8M14 20l3.5-9 3.5 9M15.2 17h4.6' };

/* every kind of task becomes one shape: { kind, id, title, step, state, received, total, fraction, speed, eta, volume, volumes, reason, gameId, bookId } */
const GAME_STEP = { queued:'queued', checking:'queued', verifying:'verify', downloading:'download', extracting:'extract', importing:'deploy', done:'done' };
export function fromGameJob(j) {
  const failed = j.status === 'error' || j.status === 'unrecognized';
  const step = failed ? (j.step || (j.status === 'unrecognized' ? 'deploy' : 'download')) : j.status === 'paused' ? (j.step || 'download') : GAME_STEP[j.status] || 'queued';
  return { kind:'game', id:j.id, title:j.name, step, state:failed ? 'failed' : j.status === 'paused' ? 'paused' : j.status === 'done' ? 'done' : 'active',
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
  return { kind:'book', id:task.id, title:task.display?.title || task.title || '', step:BOOK_STEP[task.phase] || 'download',
    state:task.phase === 'failed' ? 'failed' : task.phase === 'paused' ? 'paused' : task.phase === 'done' ? 'done' : 'active',
    received:0, total:0, fraction:taskFraction(task), speed:task.speed || 0, eta:task.eta ?? null, volume:0, volumes:0, reason:task.error || task.reason || '', bookId:task.bookId || '', queued:task.phase === 'queued' };
}
/* the panel's groups, Steam's 正在下载 / 接下来 / 已完成 with PS5's failed items first: a task the user has to act on, then the rest */
export const GROUPS = ['active','attention','queued','paused','done'];
export const groupOf = task => task.state === 'failed' || task.state === 'review' ? 'attention' : task.state === 'paused' ? 'paused' : task.state === 'done' ? 'done' : task.queued ? 'queued' : 'active';
/* what the dock and the summary say: the speed of everything running, the longest time left, the mean of the known fractions */
export function summarize(tasks) {
  const running = tasks.filter(t => groupOf(t) === 'active'), known = running.filter(t => t.fraction != null), etas = running.map(t => t.eta).filter(v => v != null && isFinite(v));
  return { running, queued:tasks.filter(t => groupOf(t) === 'queued'), attention:tasks.filter(t => groupOf(t) === 'attention'),
    speed:running.reduce((sum, t) => sum + (t.speed || 0), 0), eta:etas.length ? Math.max(...etas) : null,
    fraction:known.length ? known.reduce((sum, t) => sum + t.fraction, 0) / known.length : null };
}

const reasonCode = reason => { const raw = String(reason?.reasonCode || reason?.message || reason || ''); return /^[a-z_]+$/.test(raw) ? raw.toUpperCase() : (raw.match(/(?:HOSTED_|DOWNLOAD_|JP_FETCH_|NOVEL_)?([A-Z]+)$/)?.[1]) || ''; };
const ALIASES = { DISK_FULL:'SPACE', SITE_BLOCKED:'LOGIN', VOLUMES_MISSING:'VOLUMES', NO_EXE:'NOEXE', CHANGED:'CORRUPT', CAPTCHA:'LOGIN', AUTH:'LOGIN', DESTINATION:'SPACE', CHANGED:'CORRUPT', SIZE:'CORRUPT', FORMAT:'CORRUPT', PARTS:'VOLUMES', MISSING:'VOLUMES', EMPTY:'NOEXE', UNRECOGNIZED:'NOEXE', TIMEOUT:'NETWORK' };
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

/* the error box: a cause, one line of what to do, buttons that do it. actions maps a fix name to a function; an unknown cause
   always offers the log package */
export function failureBox(reason, { locale = 'zh', actions = {}, details = null } = {}) {
  const w = downloadWords(locale), kind = failureKind(reason), box = document.createElement('div');
  /* a cause the service names but that has no fix here (engine mismatch, game running…) shows the service's own words */
  const named = !kind && details?.[locale] && !/^(UNKNOWN|)$/.test(reasonCode(reason));
  const [title, text] = kind ? w.reasons[kind] : named ? [details[locale], ''] : w.unknown;
  box.className = 'dl-fail'; box.dataset.reason = kind || (named ? 'named' : 'unknown'); box.setAttribute('role', 'alert');
  box.innerHTML = `<strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}<div class="dl-fail-actions"></div>`;
  const fixes = { NETWORK:['retry'], LOGIN:['browser','retry','source'], SPACE:['space','retry'], PASSWORD:['password'], VOLUMES:['retry','source'], CORRUPT:['retry','source'], NOEXE:['exe'] }[kind] || ['retry'];
  const row = box.querySelector('.dl-fail-actions');
  for (const fix of fixes) if (actions[fix]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-btn'; b.dataset.fix = fix; b.textContent = w.fix[fix];
    b.onclick = () => fix === 'password' ? askPassword(box, w, actions.password) : actions[fix](); row.append(b);
  }
  if (!kind && !named) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-btn'; b.dataset.fix = 'logs'; b.textContent = w.logs;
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
/* 反馈 → 提取日志: the top bar's 反馈 opens the feedback window; its 提取日志 button is brought into view and focused */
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

/* what a row offers, by group: Steam's pause / remove on the row, Xbox's move up / down in the queue, a next step once done */
const rowOps = task => ({ active:['pause','cancel','folder'], queued:['first','up','down','cancel'], paused:['resume','cancel','folder'],
  attention:task.state === 'review' ? ['review','cancel'] : ['cancel','folder'],
  done:task.kind === 'book' ? ['openBook','remove'] : task.kind === 'jp' ? ['launch','remove'] : ['launch','openWork','folder','remove'] })[groupOf(task)];
const GAME_ONLY = new Set(['first','up','down','folder']);
const OP_ICON = { first:'M6 5h12M12 19V9.5M7.5 14 12 9.5l4.5 4.5', up:'M12 18.5V6M7 11l5-5 5 5', down:'M12 5.5V18M7 13l5 5 5-5',
  folder:'M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z' };

/* the progress row: icon, title, the step line, a bar that eases to its value, speed and time left, the controls */
export function progressRow(task, { locale = 'zh', on = {} } = {}) {
  const w = downloadWords(locale), row = document.createElement('article');
  row.className = 'dl-task'; row.dataset.kind = task.kind; row.dataset.id = task.id;
  row.innerHTML = `<span class="dl-task-icon">${svg(ICON[task.kind] || ICON.down, 18)}</span>
    <div class="dl-task-main"><div class="dl-task-head"><strong></strong><small class="dl-task-kind"></small></div>
      <ol class="dl-steps" aria-hidden="true">${STEPS.slice(0, -1).map(step => `<li data-step="${step}">${esc(w.steps[step])}</li>`).join('')}</ol>
      <div class="dl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <p class="dl-task-line"></p><div class="dl-task-fail"></div></div>
    <div class="dl-task-actions"></div>`;
  updateProgressRow(row, task, { locale, on });
  return row;
}
export function updateProgressRow(row, task, { locale = 'zh', on = {} } = {}) {
  const w = downloadWords(locale);
  row.dataset.state = task.state; row.dataset.step = task.step;
  row.querySelector('strong').textContent = task.title; row.querySelector('.dl-task-kind').textContent = w.kinds[task.kind] || '';
  const at = STEPS.indexOf(task.step);
  for (const li of row.querySelectorAll('.dl-steps li')) {
    const i = STEPS.indexOf(li.dataset.step);
    li.dataset.mark = task.state === 'done' || i < at ? 'done' : i === at ? (task.state === 'failed' ? 'failed' : task.state === 'paused' || task.state === 'review' ? 'paused' : 'now') : '';
  }
  const fraction = task.state === 'done' ? 1 : task.fraction;
  const bar = row.querySelector('.dl-bar');
  bar.dataset.indeterminate = String(fraction == null && task.state === 'active' && !task.queued);
  bar.style.setProperty('--p', String(fraction ?? 0));
  bar.setAttribute('aria-valuenow', String(Math.round((fraction ?? 0) * 100))); bar.setAttribute('aria-label', task.title);
  const parts = [task.state === 'done' ? w.steps.done : task.state === 'paused' ? w.steps.paused : task.state === 'review' ? w.steps.review : task.state === 'failed' ? w.steps.failed : w.steps[task.step]];
  if (task.step === 'extract' && task.volumes > 1 && task.state === 'active') parts.push(w.volume(task.volume || 1, task.volumes));
  if (task.total && task.state !== 'done') parts.push(`${human(task.received, locale)} / ${human(task.total, locale)}`);
  else if (fraction != null && task.state !== 'done') parts.push(Math.floor(fraction * 100) + '%');
  if (task.state === 'active' && task.speed) parts.push(`${human(task.speed, locale)}/s`);
  if (task.state === 'active' && task.eta != null) parts.push(w.left(duration(task.eta, locale)));
  if (task.state === 'done' && task.kind === 'game') parts.push(w.added);
  row.querySelector('.dl-task-line').textContent = parts.join(' · ');
  const fail = row.querySelector('.dl-task-fail'), key = task.state === 'failed' ? String(task.reason) : '';
  if (fail.dataset.key !== key) {
    fail.dataset.key = key;
    fail.replaceChildren(...(key || task.state === 'failed' ? [failureBox(task.reason, { locale, actions:on.fixes?.(task) || {}, details:task.details })] : []));
  }
  const actions = row.querySelector('.dl-task-actions'), ops = rowOps(task).filter(op => on[op] && (!GAME_ONLY.has(op) || task.kind === 'game') && (op !== 'launch' || task.gameId));
  const want = ops.join();
  if (actions.dataset.ops !== want) {
    actions.dataset.ops = want;
    actions.replaceChildren(...ops.map(op => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.op = op;
      if (OP_ICON[op]) { b.innerHTML = svg(OP_ICON[op], 16); b.setAttribute('aria-label', w[op]); b.title = w[op]; } else b.textContent = op === 'review' ? w.deploy : w[op];
      b.className = OP_ICON[op] ? 'dl-btn dl-op-icon' : ['launch','openBook','review'].includes(op) || op === 'openWork' && !ops.includes('launch') ? 'dl-btn dl-primary' : op === 'remove' || op === 'cancel' ? 'dl-btn dl-quiet' : 'dl-btn';
      b.onclick = async () => { b.disabled = true; try { await on[op](task); } finally { b.disabled = false; } };
      return b;
    }));
  }
}

/* all tasks, polled: fast while something runs, slowly otherwise. Sources that do not exist yet answer nothing. */
export function createTaskHub(api) {
  const listeners = new Set(), books = createDownloadStore(api);
  let tasks = [], timer = 0, bookTasks = [], stopBooks = null, info = { destination:'', free:null };
  const emit = () => { for (const listener of listeners) listener(tasks); };
  async function refresh() {
    const [games, japanese] = await Promise.all([
      /* the service lists jobs newest first and runs the oldest queued one next: the queue is shown in the order it runs */
      api('remote_game_library', { operation:'state' }).then(s => { info = { destination:s?.destination || '', free:s?.free ?? null }; const all = (s?.jobs || []).map(fromGameJob); return [...all.filter(t => !t.queued), ...all.filter(t => t.queued).reverse()]; }).catch(() => []),
      Promise.all(trackedJapanese().map(([id, title]) => api('jp_fetch_status', { id }).then(s => s && s.status !== 'idle' && s.status !== 'cancelled' ? fromJapaneseJob({ ...s, id, gameId:id, title }) : null).catch(() => null)))
        .then(list => list.filter(Boolean))]);
    void books.refresh().catch(() => {});
    tasks = [...games, ...japanese, ...bookTasks];
    emit(); schedule();
    return tasks;
  }
  function schedule() {
    clearTimeout(timer);
    if (listeners.size) timer = setTimeout(() => refresh().catch(() => {}), tasks.some(t => t.state === 'active') ? 800 : 8000);
  }
  return {
    get tasks() { return tasks; }, get info() { return info; }, refresh, books,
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
export function mountDownloadsDock({ api, locale = 'zh', invoke, onOpenGame, onOpenBook, onLaunch, host = document.body }) {
  mounted?.stop(); mounted?.dock.remove();
  const w = downloadWords(locale), hub = createTaskHub(api), root = document.documentElement, dock = document.createElement('button');
  dock.type = 'button'; dock.className = 'dl-dock'; dock.dataset.downloadsDock = ''; dock.hidden = true;
  dock.innerHTML = `<span class="dl-dock-icon">${svg(ICON.down, 16)}</span><span class="dl-dock-text"><strong></strong><small></small></span><span class="dl-dock-bar" aria-hidden="true"><i></i></span>`;
  host.append(dock);
  const open = () => openDownloads({ api, locale, invoke, hub, onOpenGame, onOpenBook, onLaunch });
  dock.onclick = open;
  const stop = hub.subscribe(tasks => {
    const sum = summarize(tasks), state = sum.running.length ? 'busy' : sum.attention.length ? 'attention' : sum.queued.length ? 'queued' : '';
    const label = sum.running.length ? (sum.running.length === 1 ? sum.running[0].title : w.running(sum.running.length)) : sum.attention.length ? w.failedN(sum.attention.length) : sum.queued.length ? w.queuedN(sum.queued.length) : '';
    const meta = sum.running.length ? [sum.fraction != null ? Math.floor(sum.fraction * 100) + '%' : '', sum.speed ? human(sum.speed, locale) + '/s' : '', sum.running.length === 1 && sum.queued.length ? w.others(sum.queued.length) : ''].filter(Boolean).join(' · ') : '';
    dock.hidden = !state; dock.dataset.state = state;
    dock.querySelector('strong').textContent = label; dock.querySelector('small').textContent = meta;
    dock.setAttribute('aria-label', label ? `${w.entry} · ${label}${meta ? ' · ' + meta : ''}` : w.entry); dock.title = dock.getAttribute('aria-label');
    if (state) root.dataset.downloads = state; else delete root.dataset.downloads;
    root.style.setProperty('--dl-p', String(sum.fraction ?? 0));
    root.style.setProperty('--dl-meta', JSON.stringify(sum.running.length ? meta : label));
  });
  mounted = { dock, hub, stop, open };
  return mounted;
}
/* the library's 管理下载, the add-game dialog's 还没有游戏？ and anything else that wants the panel: the one the dock opens */
export function showDownloads() { return mounted?.open(); }

let opened = null;
export async function openDownloads({ api, locale = 'zh', invoke, hub = createTaskHub(api), query = '', type = 'all', onOpenGame, onOpenBook, onLaunch }) {
  if (opened?.isConnected) { opened.querySelector('[data-dl-query]').focus(); return opened; }
  const w = downloadWords(locale), d = document.createElement('dialog');
  d.className = 'dl-panel'; d.setAttribute('aria-label', w.title);
  /* the summary is Steam's: how fast, how long, is there room, in one row of numbers */
  d.innerHTML = `<header class="dl-head"><h2>${esc(w.title)}</h2>
      <dl class="dl-sum"><div data-sum="speed"><dt>${esc(w.sumSpeed)}</dt><dd>${esc(w.none)}</dd></div><div data-sum="left"><dt>${esc(w.sumLeft)}</dt><dd>${esc(w.none)}</dd></div>
        <div data-sum="disk"><dt>${esc(w.sumDisk)}</dt><dd><span>${esc(w.none)}</span><button type="button" class="dl-link" data-dl-destination>${esc(w.change)}</button></dd></div></dl>
      <button type="button" class="dl-icon-btn" data-dl-close aria-label="${esc(w.close)}">${svg(ICON.close, 16)}</button></header>
    <form class="dl-search" role="search"><label class="dl-field"><span class="dl-search-icon">${svg(ICON.search, 16)}</span><input type="search" data-dl-query placeholder="${esc(w.search)}" aria-label="${esc(w.search)}"></label>
      <div class="dl-seg" role="radiogroup">${['all','game','novel','comic'].map(k => `<button type="button" role="radio" data-dl-type="${k}" aria-checked="${k === type}">${esc(w[k])}</button>`).join('')}</div></form>
    <div class="dl-scroll"><section class="dl-results" data-dl-results hidden></section>
      <section class="dl-tasks" aria-label="${esc(w.tasks)}" data-dl-tasks>${GROUPS.map(g => `<section class="dl-group" data-group="${g}" hidden><header class="dl-group-head"><h3>${esc(w.groups[g])}<span class="dl-group-count"></span></h3>${g === 'done' ? `<button type="button" class="dl-link" data-dl-clear>${esc(w.clearDone)}</button>` : g === 'active' ? `<button type="button" class="dl-link" data-dl-all="pause">${esc(w.pauseAll)}</button>` : g === 'paused' ? `<button type="button" class="dl-link" data-dl-all="resume">${esc(w.resumeAll)}</button>` : ''}</header><div class="dl-group-list"></div></section>`).join('')}
      <p class="dl-idle" data-dl-idle>${esc(w.idle)}</p></section></div>`;
  document.body.append(d); opened = d;
  const input = d.querySelector('[data-dl-query]'), list = d.querySelector('[data-dl-tasks]'), results = d.querySelector('[data-dl-results]');
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  const pickDestination = () => invoke?.('pick_directories', { multiple:false }).then(p => p?.[0] && call('destination', { directory:p[0] })).then(() => hub.refresh());
  const fixes = task => ({
    retry:() => control(task, 'resume'), source:() => { input.focus(); }, browser:task.site ? () => call('site_open', { site:task.site }) : null,
    space:pickDestination,
    password:password => call('resume', { id:task.id, password }).then(() => hub.refresh()),
    exe:() => invoke?.('pick_executable', { directory:task.directory }).then(p => p && call('select_exe', { id:task.id, executable:p })).then(() => hub.refresh())
  });
  async function control(task, op) {
    if (task.kind === 'book') await hub.books.control(op === 'cancel' || op === 'remove' ? 'remove' : op, task.id);
    else if (task.kind === 'jp' && task.state === 'done') untrackJapanese(task.id);
    else if (task.kind === 'jp') await api(op === 'pause' ? 'jp_fetch_pause' : op === 'cancel' || op === 'remove' ? 'jp_fetch_cancel' : 'jp_fetch_resume', { id:task.id });
    else if (['first','up','down'].includes(op)) await call('move', { id:task.id, to:op });
    else { if (op === 'cancel' && task.state === 'active') await call('pause', { id:task.id }); await call(op === 'cancel' || op === 'remove' ? 'dismiss' : op, { id:task.id }); }
    await hub.refresh();
  }
  const on = { pause:t => control(t, 'pause'), resume:t => control(t, 'resume'), retry:t => control(t, 'resume'), cancel:t => control(t, 'cancel'), remove:t => control(t, 'remove'),
    first:t => control(t, 'first'), up:t => control(t, 'up'), down:t => control(t, 'down'), folder:t => api('remote_game_open_directory', { id:t.id }),
    launch:t => { d.close(); onLaunch?.(t.gameId); },
    openWork:t => { if (t.gameId) { d.close(); onOpenGame?.(t.gameId); } }, openBook:t => { d.close(); onOpenBook?.(t.bookId); },
    review:t => { d.close(); import('./japanese-fetch.js').then(m => m.openJapaneseFetch({ api, locale, id:t.gameId, title:t.title, onLaunch:() => onLaunch?.(t.gameId) })); }, fixes };
  d.querySelector('[data-dl-destination]').onclick = pickDestination;
  /* PS5's Options → pause everything, and back: one control per row, run for each */
  for (const b of d.querySelectorAll('[data-dl-all]')) b.onclick = async () => {
    const op = b.dataset.dlAll, from = op === 'pause' ? ['active','queued'] : ['paused'];
    b.disabled = true;
    try { for (const task of hub.tasks.filter(t => from.includes(groupOf(t)))) await control(task, op).catch(() => {}); } finally { b.disabled = false; }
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
  };
  /* rows are kept and updated in place, so bars ease from their last value; new rows slide in, gone rows fade out; a row whose
     group changes (downloading → done) moves to that group */
  const unsubscribe = hub.subscribe(tasks => {
    const seen = new Set(), byGroup = new Map(GROUPS.map(g => [g, []]));
    for (const task of tasks) {
      const key = task.kind + ':' + task.id; seen.add(key);
      let row = list.querySelector(`.dl-task[data-key="${CSS.escape(key)}"]:not(.dl-leaving)`);
      if (row) updateProgressRow(row, task, { locale, on });
      else { row = progressRow(task, { locale, on }); row.dataset.key = key; row.classList.add('dl-entering'); row.addEventListener('animationend', () => row.classList.remove('dl-entering'), { once:true }); }
      byGroup.get(groupOf(task)).push(row);
    }
    for (const row of list.querySelectorAll('.dl-task:not(.dl-leaving)')) if (!seen.has(row.dataset.key)) {
      row.classList.add('dl-leaving');
      const gone = () => row.remove();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) gone(); else { row.addEventListener('animationend', gone, { once:true }); setTimeout(gone, 400); }
    }
    for (const [group, rows] of byGroup) {
      const section = list.querySelector(`.dl-group[data-group="${group}"]`), box = section.querySelector('.dl-group-list');
      section.hidden = !rows.length; section.querySelector('.dl-group-count').textContent = rows.length ? String(rows.length) : '';
      const here = [...box.children].filter(row => !row.classList.contains('dl-leaving'));
      if (rows.some((row, i) => here[i] !== row) || here.length !== rows.length) for (const row of rows) box.append(row);
      /* the queue's ends: the first cannot go up or jump ahead, the last cannot go down */
      rows.forEach((row, i) => { for (const [op, off] of [['first', i === 0], ['up', i === 0], ['down', i === rows.length - 1]]) { const b = row.querySelector(`[data-op="${op}"]`); if (b) b.disabled = group === 'queued' && off; } });
    }
    d.querySelector('[data-dl-idle]').hidden = tasks.length > 0;
    paintSummary(tasks);
    for (const card of results.querySelectorAll('[data-dl-version]')) paintVersionProgress(card, tasks);
  });
  /* search: games from the download sites (cursor batches), books from the bookshelf search; one result list, grouped */
  let run = 0, chosen = type;
  async function search() {
    const q = input.value.trim(), mine = ++run;
    results.hidden = !q; if (!q) return;
    results.innerHTML = `<p class="dl-note" data-dl-status>${esc(w.searching)}</p><div data-dl-groups></div><p class="dl-note dl-warn" data-dl-errors hidden></p>`;
    const games = [], books = [], errors = [];
    const paint = () => { if (mine === run) drawResults(results, { games, books, errors, type:chosen, locale, api, hub, on, onOpenGame, d }); };
    const jobs = [];
    if (chosen === 'all' || chosen === 'game') jobs.push((async () => {
      if (!await ensureConsent({ api, locale })) return;
      let page = await call('search', { query:q }).catch(() => null);
      for (let n = 0; page && mine === run && n < 6; n++) {
        games.push(...(page.items || [])); errors.push(...(page.errors || [])); paint();
        if (page.done || !page.cursor) break;
        page = await call('search', { cursor:page.cursor }).catch(() => null);
      }
    })());
    if (chosen !== 'game') jobs.push((async () => {
      const sources = await api('novel_search_sources').then(r => r.sources).catch(() => []);
      await Promise.all(sources.map(source => api('novel_search_all', { source:source.id, query:q })
        .then(r => { books.push(...(r.items || []).map(item => ({ ...item, sourceId:source.id }))); if (r.error) errors.push({ site:source.name || source.id, code:r.error }); paint(); })
        .catch(e => { errors.push({ site:source.name || source.id, code:e?.message }); paint(); })));
    })());
    paint();
    await Promise.all(jobs);
    if (mine === run) { const status = results.querySelector('[data-dl-status]'); status.textContent = games.length || books.length ? '' : w.nothing; status.hidden = !!(games.length || books.length); }
  }
  d.querySelector('.dl-search').onsubmit = event => { event.preventDefault(); void search(); };
  for (const b of d.querySelectorAll('[data-dl-type]')) b.onclick = () => {
    chosen = b.dataset.dlType; for (const other of d.querySelectorAll('[data-dl-type]')) other.setAttribute('aria-checked', String(other === b));
    if (input.value.trim()) void search();
  };
  const close = () => {
    if (d.dataset.closing) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return d.close();
    d.dataset.closing = '1'; setTimeout(() => d.close(), 180);
  };
  d.querySelector('[data-dl-close]').onclick = close;
  d.addEventListener('cancel', event => { event.preventDefault(); close(); });
  d.addEventListener('click', event => { if (event.target === d) close(); });
  d.addEventListener('close', () => { unsubscribe(); d.remove(); if (opened === d) opened = null; }, { once:true });
  d.showModal();
  if (query) { input.value = query; void search(); } else input.focus();
  return d;
}

/* the first time download-site results would show, the third-party notice is asked once (the same one as the site buttons) */
export async function ensureConsent({ api, locale }) {
  const state = await api('remote_game_library', { operation:'sites' }).catch(() => null);
  if (!state || state.accepted) return true;
  const { askSiteConsent } = await import('./remote-games.js');
  return askSiteConsent({ api, locale });
}

const groupKey = item => item.workId || item.vndbId || String(item.title || '').toLowerCase().replace(/[\s\-_~〜・:：!！?？「」『』()（）[\]【】]/g, '');
function drawResults(host, { games, books, errors, type, locale, api, hub, on, onOpenGame, d }) {
  const w = downloadWords(locale), groups = new Map();
  for (const item of games) { const key = groupKey(item); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); }
  const shown = books.filter(item => type === 'all' || (type === 'comic' ? (item.kind === 'comic' || item.format === 'comic') : !(item.kind === 'comic' || item.format === 'comic')));
  const box = host.querySelector('[data-dl-groups]');
  const html = [...groups.values()].map(list => {
    const head = list.find(i => i.cover) || list[0];
    return `<article class="dl-work" data-dl-work><div class="dl-cover">${head.cover ? `<img src="${esc(head.cover)}" alt="" loading="lazy">` : svg(ICON.game, 26)}</div>
      <div class="dl-work-main"><h4>${esc(head.title)}</h4><small class="dl-work-kind">${esc(w.game)} · ${list.length}</small>
      <ul class="dl-versions">${list.map((item, i) => `<li><button type="button" class="dl-version" data-dl-version="${esc(item.libraryId)}|${esc(item.path)}" data-dl-index="${games.indexOf(item)}">
        <span class="dl-site">${esc(item.site)}</span><span class="dl-tag" data-tag="${esc(item.version || 'other')}">${esc(w.version[item.version] || item.version || w.version.other)}</span>
        <span class="dl-meta">${esc([w.lang[item.language] || item.language || '', item.size ? human(item.size, locale) : '', item.volumes > 1 ? w.volumes(item.volumes) : ''].filter(Boolean).join(' · '))}</span>
        <span class="dl-version-progress"></span><span class="dl-go">›</span></button></li>`).join('')}</ul></div></article>`;
  }).join('') + shown.map((item, i) => `<article class="dl-work dl-book"><div class="dl-cover">${item.cover && /^(data:|https?:)/.test(item.cover) ? `<img src="${esc(item.cover)}" alt="" loading="lazy">` : svg(ICON.book, 24)}</div>
      <div class="dl-work-main"><h4>${esc(item.title)}</h4><small class="dl-work-kind">${esc(item.kind === 'comic' || item.format === 'comic' ? w.comic : w.novel)}${item.author ? ' · ' + esc(item.author) : ''}${item.sourceName || item.name ? ' · ' + esc(item.sourceName || item.name) : ''}</small>
      <div class="dl-book-tags">${item.readable ? `<span class="dl-tag" data-tag="readable">${esc(w.readable)}</span>` : ''}${item.kind === 'comic' || item.format === 'comic' ? `<span class="dl-tag" data-tag="comic">${esc(w.comicTag)}</span>` : ''}</div></div>
      ${item.task ? `<button type="button" class="dl-btn" data-dl-book="${books.indexOf(item)}">${esc(item.shelfId ? w.onShelf : w.addShelf)}</button>` : ''}</article>`).join('');
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
  const errorLine = host.querySelector('[data-dl-errors]');
  const failed = [...new Set(errors.map(e => e.site).filter(Boolean))];
  errorLine.hidden = !failed.length; errorLine.textContent = failed.map(w.siteFailed).join('；');
  for (const b of box.querySelectorAll('[data-dl-version]')) b.onclick = () => openVersion({ item:games[+b.dataset.dlIndex], locale, api, hub, on, onOpenGame, panel:d });
  for (const b of box.querySelectorAll('[data-dl-book]')) b.onclick = async () => { const item = books[+b.dataset.dlBook]; b.disabled = true; await hub.books.start(item.task, { title:item.title, author:item.author }).catch(() => {}); await hub.refresh(); };
  for (const card of box.querySelectorAll('[data-dl-version]')) paintVersionProgress(card, hub.tasks);
}
function paintVersionProgress(card, tasks) {
  const [libraryId, path] = card.dataset.dlVersion.split('|'), task = tasks.find(t => t.kind === 'game' && t.libraryId === libraryId && (t.path === path || t.title === path.split('/').pop()));
  const slot = card.querySelector('.dl-version-progress');
  slot.dataset.state = task?.state || ''; slot.style.setProperty('--p', String(task?.state === 'done' ? 1 : task?.fraction ?? 0));
}

/* the version card: cover, the work and this version, the files, 安装; after 安装 the same progress row runs in it */
async function openVersion({ item, locale, api, hub, on, onOpenGame, panel }) {
  const w = downloadWords(locale), d = document.createElement('dialog');
  d.className = 'remote-connections-dialog dl-version-card'; d.setAttribute('aria-label', item.title);
  const draw = detail => {
    const files = detail.files || [];
    d.innerHTML = `<header class="rc-head dl-vc-head"><div class="dl-cover dl-vc-cover">${detail.cover ? `<img src="${esc(detail.cover)}" alt="">` : svg(ICON.game, 30)}</div>
      <div><span class="rc-kicker">${esc(detail.site)}</span><h2>${esc(detail.title)}</h2>
      <p class="dl-vc-tags"><span class="dl-tag" data-tag="${esc(detail.version || 'other')}">${esc(w.version[detail.version] || detail.version || w.version.other)}</span>${detail.language ? `<span class="dl-tag">${esc(w.lang[detail.language] || detail.language)}</span>` : ''}${detail.size ? `<span class="dl-tag">${esc(human(detail.size, locale))}</span>` : ''}${detail.volumes > 1 ? `<span class="dl-tag">${esc(w.volumes(detail.volumes))}</span>` : ''}</p></div></header>
      <div class="rc-body dl-vc-body">${detail.description ? `<h3>${esc(w.about)}</h3><p class="dl-vc-about">${esc(detail.description)}</p>` : ''}
      ${files.length ? `<h3>${esc(w.files)}</h3><ul class="dl-vc-files">${files.map(f => `<li><span>${esc(f.name || f.path)}</span><small>${f.size ? esc(human(f.size, locale)) : ''}</small></li>`).join('')}</ul>` : ''}
      <p class="dl-vc-from">${esc(w.from)}：${esc(detail.site)}${detail.sourceUrl ? ` · <span>${esc(detail.sourceUrl)}</span>` : ''}</p>
      <div data-dl-vc-task></div>
      <div class="dialog-actions rc-actions"><button type="button" class="secondary" data-dl-vc-close>${esc(w.close)}</button><button type="button" class="rg-cta" data-dl-vc-install>${esc(w.install)}</button></div></div>`;
    d.querySelector('[data-dl-vc-close]').onclick = () => d.close();
    d.querySelector('[data-dl-vc-install]').onclick = async event => {
      const b = event.currentTarget; b.disabled = true; b.textContent = w.installing;
      try { await api('remote_game_library', { operation:'install', libraryId:item.libraryId, path:item.path, confirmed:true }); await hub.refresh(); }
      catch (e) { d.querySelector('[data-dl-vc-task]').replaceChildren(failureBox(e, { locale, actions:{ retry:() => b.click() } })); b.disabled = false; b.textContent = w.install; }
    };
  };
  draw(item);
  d.addEventListener('close', () => { stop(); d.remove(); }, { once:true });
  document.body.append(d); d.showModal();
  const stop = hub.subscribe(tasks => {
    const task = tasks.find(t => t.kind === 'game' && t.libraryId === item.libraryId && (t.path === item.path || t.title === String(item.path).split('/').pop()));
    const slot = d.querySelector('[data-dl-vc-task]'); if (!slot || !task) return;
    const row = slot.querySelector('.dl-task');
    if (row) updateProgressRow(row, task, { locale, on:{ ...on, openWork:t => { d.close(); panel?.close(); onOpenGame?.(t.gameId); } } });
    else slot.replaceChildren(progressRow(task, { locale, on:{ ...on, openWork:t => { d.close(); panel?.close(); onOpenGame?.(t.gameId); } } }));
    const install = d.querySelector('[data-dl-vc-install]'); if (install) install.hidden = true;
  });
  const detail = await api('remote_game_library', { operation:'detail', libraryId:item.libraryId, path:item.path }).catch(() => null);
  if (detail && d.open) { const task = d.querySelector('[data-dl-vc-task]')?.innerHTML; draw({ ...item, ...detail }); if (task) d.querySelector('[data-dl-vc-task]').innerHTML = task; }
}
