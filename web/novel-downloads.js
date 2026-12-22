// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架下载 / 导入任务在页面这边的一份镜像：任务由 services/novel/source/downloads.cjs 管，
   这里只轮询 novel_downloads、通知订阅者，并画封面上的进度环（iOS 装 App 那样：封面变暗、圆环走进度）。 */

import { failureCopy } from './novel-failure.js';

const labels = {
  zh: {
    queued: '排队中', resolving: '正在连接', matching: '正在配对', downloading: '正在下载', importing: '正在导入', paused: '已暂停',
    done: '已加入库', failed: '失败', canceled: '已取消', pause: '暂停', resume: '继续', cancel: '取消', retry: '重试',
    openPair: '打开对照', unpaired: '已加入库，未自动配对',
    open: '打开', remove: '移除', wish: '没找到正文，已作为待读书', duplicate: '库里已有',
    errors: { NOVEL_INVALID_PAIR: '配对状态已更改，请重新查找', NOVEL_DOWNLOAD_EXPIRED: '应用重启后书库链接失效，请重新搜索', HOSTED_INSECURE: '这个书库用 HTTP，要先确认',
      NOVEL_TEXT_QUALITY: '正文疑似扫描识别错误或乱码，未导入，请换一个版本',
      NOVEL_VOLUME_INCOMPLETE: '正文分页、章节或字数与目录不符，未导入',
      NOVEL_DOWNLOAD_INTERRUPTED: '下载中断，重试将复用可续传的部分',
      BOOK_SITE_AUTH: '来源需要登录', BOOK_SITE_DOWNLOAD_LIMIT: '来源今天的下载次数用完了', NOVEL_UNSUPPORTED: '格式不支持',
      NOVEL_FILE_TOO_LARGE: '文件太大', WEBNOVEL_SOURCE_DISABLED: '这个来源已关闭' },
  },
  en: {
    queued: 'Queued', resolving: 'Connecting', matching: 'Matching', downloading: 'Downloading', importing: 'Importing', paused: 'Paused',
    done: 'Added to library', failed: 'Failed', canceled: 'Canceled', pause: 'Pause', resume: 'Resume', cancel: 'Cancel', retry: 'Retry',
    openPair: 'Open side by side', unpaired: 'In your library, but not paired',
    open: 'Open', remove: 'Remove', wish: 'No text found — added as a want-to-read book', duplicate: 'Already in your library',
    errors: { NOVEL_INVALID_PAIR: 'Pairing has changed. Search again', NOVEL_DOWNLOAD_EXPIRED: 'Library links expire when the app restarts. Search again', HOSTED_INSECURE: 'This library uses HTTP. Confirm it first',
      NOVEL_TEXT_QUALITY: 'Possible OCR errors or garbled text. Import skipped. Try another edition',
      NOVEL_VOLUME_INCOMPLETE: 'Pages, chapters or text length do not match the listing. Import skipped',
      NOVEL_DOWNLOAD_INTERRUPTED: 'Download interrupted. Retry to resume where supported',
      BOOK_SITE_AUTH: 'The book site needs you to sign in', BOOK_SITE_DOWNLOAD_LIMIT: 'Daily download limit reached', NOVEL_UNSUPPORTED: 'Unsupported format',
      NOVEL_FILE_TOO_LARGE: 'File is too large', WEBNOVEL_SOURCE_DISABLED: 'This source is turned off' },
  },
  ja: {
    queued: '待機中', resolving: '接続中', matching: '照合中', downloading: 'ダウンロード中', importing: '取り込み中', paused: '一時停止',
    done: 'ライブラリに追加しました', failed: '失敗', canceled: 'キャンセル済み', pause: '一時停止', resume: '再開', cancel: 'キャンセル', retry: '再試行',
    openPair: '対訳で開く', unpaired: 'ライブラリに追加しましたが、自動で紐付けできませんでした',
    open: '開く', remove: '削除', wish: '本文が見つからないため「読みたい」として追加しました', duplicate: 'すでにライブラリにあります',
    errors: { NOVEL_INVALID_PAIR: '紐付けが変更されました。もう一度検索してください', NOVEL_DOWNLOAD_EXPIRED: 'アプリの再起動でライブラリのリンクが切れました。もう一度検索してください', HOSTED_INSECURE: 'このライブラリは HTTP です。先に確認してください',
      NOVEL_TEXT_QUALITY: '文字認識の誤りや文字化けの疑いがあるため取り込みませんでした。別の版をお試しください',
      NOVEL_VOLUME_INCOMPLETE: 'ページ、章、文字数が目録と合わないため取り込みませんでした',
      NOVEL_DOWNLOAD_INTERRUPTED: 'ダウンロードが中断されました。再試行すると可能な箇所から再開します',
      BOOK_SITE_AUTH: 'ブックサイトへのログインが必要です', BOOK_SITE_DOWNLOAD_LIMIT: '本日のダウンロード上限に達しました', NOVEL_UNSUPPORTED: '対応していない形式です',
      NOVEL_FILE_TOO_LARGE: 'ファイルが大きすぎます', WEBNOVEL_SOURCE_DISABLED: 'このソースはオフです' },
  },
};
export const downloadLabels = locale => labels[locale] || labels.zh;

export const ACTIVE_PHASES = new Set(['queued', 'resolving', 'matching', 'downloading', 'importing']);
export const taskActive = task => ACTIVE_PHASES.has(task?.phase);
/* 失败说明：几种要读者自己动手的（HTTP 书库、要登录、链接过期…）用专门的话；其余按服务端的原因码（novel-failure.js） */
export const taskErrorText = (task, locale) => {
  const w = downloadLabels(locale);
  if (w.errors[task.error]) return w.errors[task.error];
  const copy = failureCopy(task.reason, locale);
  return `${copy.title} · ${copy.text}`;
};

/* 0–1；不知道总量的阶段返回 null（转圈） */
export function taskFraction(task) {
  if (task.phase === 'done') return 1;
  if (task.phase === 'downloading' && task.total > 0) return Math.min(0.9, 0.9 * task.received / task.total);
  if (task.phase === 'importing' && task.request?.kind === 'book-site') return 0.95;
  if (task.phase === 'paused' && task.total > 0) return 0.9 * task.received / task.total;
  return ['queued', 'paused', 'failed', 'canceled'].includes(task.phase) ? 0 : null;
}

/* 搜索结果对应哪个任务：按任务的参数认，不靠页面自己算服务端的任务号 */
export function sameTask(task, ref) {
  const request = task.request || {};
  if (!ref || request.kind !== ref.kind) return false;
  if (ref.kind === 'book-site') return request.origin === ref.origin && request.id === ref.id && request.hash === ref.hash;
  if (ref.kind === 'hosted') return request.libraryId === ref.libraryId && request.ref === ref.ref;
  if (ref.kind === 'catalog') return request.provider === ref.provider && request.id === ref.id;
  if (ref.kind === 'website') return request.siteId === ref.siteId && request.bookId === ref.bookId;
  return request.id === ref.id;
}

export function ringHtml(task, w) {
  const fraction = taskFraction(task);
  const glyph = task.phase === 'paused' ? '<path d="M15 12.5v11l9-5.5z"/>'
    : task.phase === 'failed' ? '<path d="M18 11.5v8M18 23.2v.3"/>'
      : task.phase === 'done' ? '<path d="M12.5 18.5l3.8 3.8 7.4-8"/>'
        : task.pausable ? '<path d="M15 13.5v9M21 13.5v9"/>' : '';
  return `<span class="nv-dl-ring" data-phase="${task.phase}"${fraction === null ? ' data-indeterminate' : ''} style="--nv-dl:${fraction ?? 0.25}"
    role="img" aria-label="${w[task.phase] || ''}"><svg viewBox="0 0 36 36" aria-hidden="true">
    <circle class="nv-dl-track" cx="18" cy="18" r="15"/><circle class="nv-dl-arc" cx="18" cy="18" r="15" pathLength="100"/>
    <g class="nv-dl-glyph">${glyph}</g></svg></span>`;
}

/* 已画好的环原地更新，不重画封面 */
export function updateRing(ring, task, w) {
  if (!ring) return;
  const fraction = taskFraction(task);
  if (ring.dataset.phase !== task.phase) {
    ring.outerHTML = ringHtml(task, w);
    return;
  }
  ring.toggleAttribute('data-indeterminate', fraction === null);
  ring.style.setProperty('--nv-dl', String(fraction ?? 0.25));
}

export function createDownloadStore(api) {
  const listeners = new Set();
  let state = { tasks: [], concurrency: 3, active: 0 };
  let timer = 0;
  let loading = null;
  /* 订阅者拿到 (state, finished)：finished 是这次刚做完的任务，用来刷新书架 */
  const accept = next => {
    const finished = next.tasks.filter(task => task.phase === 'done' &&
      state.tasks.some(other => other.id === task.id && other.phase !== 'done'));
    state = next;
    for (const listener of listeners) listener(state, finished);
    schedule();
    return state;
  };
  function schedule() {
    clearTimeout(timer);
    if (listeners.size && state.tasks.some(taskActive)) timer = setTimeout(() => refresh().catch(() => {}), 500);
  }
  /* 一次请求失败也接着排下一次，不然任务在服务端做完了页面还停在旧进度 */
  function refresh() {
    loading ||= api('novel_downloads', { operation: 'list' }).then(accept, error => { schedule(); throw error; })
      .finally(() => { loading = null; });
    return loading;
  }
  return {
    get state() { return state; },
    refresh,
    subscribe(listener) {
      listeners.add(listener);
      listener(state, []);
      void refresh().catch(() => {});
      return () => { listeners.delete(listener); if (!listeners.size) clearTimeout(timer); };
    },
    task: ref => state.tasks.find(task => sameTask(task, ref)),
    async start(task, display) {
      const result = await api('novel_downloads', { operation: 'start', task: { ...task, display } });
      accept(result);
      return result.task;
    },
    control: (operation, id, extra = {}) => api('novel_downloads', { operation, id, ...extra }).then(accept),
  };
}
