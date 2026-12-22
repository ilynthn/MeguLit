// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架工具栏的下载管理器（像浏览器的下载气泡）：有任务时工具栏出现下载按钮，进行中时按钮上走总进度环、写数量；
   点开是毛玻璃面板，列出所有任务（封面、书名、来源、进度 / 速度 / 剩余时间），能暂停、继续、取消、重试、打开，
   能设同时下载几个。任务本身由 services/novel/source/downloads.cjs 管，这里只画和发控制命令。 */
import { plainCover } from './novel-shelf.js';
import { downloadLabels, taskActive, taskErrorText, taskFraction } from './novel-downloads.js';
import { enhanceSelects } from './select-control.js';
import { failureCopy, runFailureAction } from './novel-failure.js';

const labels = {
  zh: {
    title: '下载', button: count => count ? `下载 · ${count} 个进行中` : '下载', empty: '还没有下载任务。在库搜索里点联网的书就会出现在这里。',
    parallel: '同时下载', clear: '清除已完成', restored: '应用重启后继续', left: time => `剩余 ${time}`, perSecond: speed => `${speed}/秒`,
    minutes: n => `${n} 分钟`, seconds: n => `${n} 秒`, episodes: n => `共 ${n} 话`,
  },
  en: {
    title: 'Downloads', button: count => count ? `Downloads · ${count} in progress` : 'Downloads', empty: 'No downloads yet. Online books you pick in library search show up here.',
    parallel: 'At once', clear: 'Clear finished', restored: 'Resumed after restart', left: time => `${time} left`, perSecond: speed => `${speed}/s`,
    minutes: n => `${n} min`, seconds: n => `${n} s`, episodes: n => `${n} episodes`,
  },
  ja: {
    title: 'ダウンロード', button: count => count ? `ダウンロード · ${count} 件進行中` : 'ダウンロード', empty: 'ダウンロードはまだありません。ライブラリ検索でオンラインの本を選ぶとここに表示されます。',
    parallel: '同時に', clear: '完了したものを消去', restored: '再起動後に再開', left: time => `残り ${time}`, perSecond: speed => `${speed}/秒`,
    minutes: n => `${n} 分`, seconds: n => `${n} 秒`, episodes: n => `全${n}話`,
  },
};

export function createDownloadManager({ api, esc, locale, downloads, onOpenBook, openSettings, toast }) {
  const w = labels[locale] || labels.zh;
  const d = downloadLabels(locale);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  /* 1 KB 以下写字节，1 MB 以下写整数 KB，再往上写一位小数的 MB / GB */
  const size = bytes => bytes < 1024 ? whole.format(bytes) + ' B' : bytes < 1048576 ? whole.format(bytes / 1024) + ' KB'
    : bytes < 1073741824 ? number.format(bytes / 1048576) + ' MB' : number.format(bytes / 1073741824) + ' GB';
  const duration = seconds => seconds >= 90 ? w.minutes(Math.round(seconds / 60)) : w.seconds(Math.max(1, Math.round(seconds)));
  const covers = new Map();

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nv-tool nv-dl-button';
  button.setAttribute('popovertarget', 'nv-dl-panel');
  button.dataset.nvDownloads = '';
  button.hidden = true;
  button.innerHTML = `<svg class="nv-dl-button-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="nv-dl-arc" cx="18" cy="18" r="16" pathLength="100"/></svg>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14"/></svg><b data-nv-dl-count hidden></b>`;
  const panel = document.createElement('section');
  panel.id = 'nv-dl-panel';
  panel.className = 'nv-dl-panel';
  panel.popover = 'auto';
  panel.setAttribute('aria-label', w.title);
  panel.innerHTML = `<header><h2>${esc(w.title)}</h2>
      <label class="nv-dl-parallel">${esc(w.parallel)}<select data-nv-dl-parallel>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}</option>`).join('')}</select></label>
      <button type="button" class="nv-dl-text" data-nv-dl-clear>${esc(w.clear)}</button></header>
    <ol class="nv-dl-list" data-nv-dl-list></ol><p class="nv-dl-empty" data-nv-dl-empty>${esc(w.empty)}</p>`;
  const list = panel.querySelector('[data-nv-dl-list]');
  const parallel = panel.querySelector('[data-nv-dl-parallel]');
  /* 和设置页同一个美化下拉（select-control.js），不用原生下拉 */
  enhanceSelects(panel);

  panel.addEventListener('beforetoggle', event => {
    if (event.newState !== 'open') return;
    paintList(downloads.state);
    const bounds = button.getBoundingClientRect();
    requestAnimationFrame(() => {
      const left = Math.max(8, Math.min(bounds.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8));
      Object.assign(panel.style, { left: `${left}px`, top: `${Math.min(bounds.bottom + 8, innerHeight - panel.offsetHeight - 8)}px` });
    });
  });
  parallel.onchange = () => void downloads.control('settings', '', { concurrency: Number(parallel.value) }).catch(() => {});
  panel.querySelector('[data-nv-dl-clear]').onclick = () => void downloads.control('clear', '').catch(() => {});

  function detail(task) {
    if (task.phase === 'failed') return taskErrorText(task, locale);
    if (task.phase === 'done') return task.pairFailed ? d.unpaired : task.wish ? d.wish : task.duplicate ? d.duplicate : d.done;
    if (task.phase === 'downloading' && task.total > 0) {
      const parts = [`${size(task.received)} / ${size(task.total)}`];
      if (task.speed > 0) parts.push(w.perSecond(size(task.speed)), w.left(duration((task.total - task.received) / task.speed)));
      return parts.join(' · ');
    }
    /* 不知道文件大小的（网文加入书架、书库、网站）：写阶段，网文再写共几话（加入书架只读目录，正文读的时候再取） */
    return [d[task.phase], task.episodes ? w.episodes(task.episodes) : '', task.restored && taskActive(task) ? w.restored : ''].filter(Boolean).join(' · ');
  }
  function actions(task) {
    const buttons = [];
    if (task.pausable && taskActive(task)) buttons.push(['pause', d.pause]);
    if (task.phase === 'paused') buttons.push(['resume', d.resume]);
    if (taskActive(task) || task.phase === 'paused') buttons.push(['cancel', d.cancel]);
    if (['failed', 'canceled'].includes(task.phase)) buttons.push(['retry', d.retry]);
    /* 失败的下一步（检查网络或代理、清理空间、提取日志），和搜索结果里同一套（novel-failure.js） */
    if (task.phase === 'failed' && !d.errors[task.error]) for (const action of failureCopy(task.reason, locale, { skip: ['retry', 'switch'] }).actions) buttons.push(['fail:' + action.id, action.label]);
    if (task.phase === 'done' && task.bookId) buttons.push(['open', task.readPair ? d.openPair : d.open]);
    if (!taskActive(task)) buttons.push(['remove', d.remove]);
    return buttons;
  }
  function coverHtml(task) {
    const image = task.cover || covers.get(task.id);
    if (image) return `<img src="${esc(image)}" alt="">`;
    if (task.coverFrom?.url && !covers.has(task.id)) {
      covers.set(task.id, '');
      const { url, ...from } = task.coverFrom;
      api('novel_source_cover', { url, ...from }).then(({ data }) => {
        if (!/^data:image\/(?:jpeg|png|webp|gif);base64,/.test(data)) return;
        covers.set(task.id, data);
        const slot = list.querySelector(`[data-nv-dl-task="${CSS.escape(task.id)}"] .nv-dl-cover`);
        if (slot) slot.innerHTML = coverHtml(task);
      }).catch(() => {});
    }
    return plainCover({ title: task.title, author: task.author }, esc);
  }
  /* 一行的骨架只建一次；之后轮询只改进度、文字，按钮只在这一行能做的事变了（换阶段）时重建，
     这样正在点或已聚焦的「暂停」「取消」不会在下一次刷新里被换掉 */
  function createRow(task) {
    const row = document.createElement('li');
    row.className = 'nv-dl-row';
    row.dataset.nvDlTask = task.id;
    row.innerHTML = `<span class="nv-dl-cover nv-cover">${coverHtml(task)}</span>
      <span class="nv-dl-copy"><strong>${esc(task.title)}</strong><small>${esc(task.edition || task.sourceName || '')}</small>
        <span class="nv-dl-bar" hidden><i></i></span><span class="nv-dl-detail"></span></span>
      <span class="nv-dl-actions"></span>`;
    return row;
  }
  function updateRow(row, task) {
    row.dataset.phase = task.phase;
    const fraction = taskFraction(task);
    const bar = row.querySelector('.nv-dl-bar');
    bar.hidden = !(taskActive(task) || task.phase === 'paused');
    bar.toggleAttribute('data-indeterminate', fraction === null);
    bar.firstElementChild.style.width = `${Math.round((fraction ?? 0.3) * 100)}%`;
    const text = detail(task);
    const detailEl = row.querySelector('.nv-dl-detail');
    if (detailEl.textContent !== text) detailEl.textContent = text;
    const buttons = actions(task);
    const signature = buttons.map(([action]) => action).join();
    if (row.dataset.actions === signature) return;
    row.dataset.actions = signature;
    row.querySelector('.nv-dl-actions').innerHTML = buttons.map(([action, label]) =>
      `<button type="button" class="nv-dl-text" data-nv-dl-action="${action}">${esc(label)}</button>`).join('');
  }
  function paintList(state) {
    /* 美化下拉看 option 的 selected 属性变化来更新显示（不发 change，免得又存一次设置） */
    if (parallel.value !== String(state.concurrency)) {
      for (const option of parallel.options) option.toggleAttribute('selected', option.value === String(state.concurrency));
      parallel.value = String(state.concurrency);
    }
    const rows = new Map([...list.children].map(row => [row.dataset.nvDlTask, row]));
    const ids = new Set(state.tasks.map(task => task.id));
    for (const [id, row] of rows) if (!ids.has(id)) row.remove();
    /* 按任务顺序就位：已在位置上的行不挪动（挪动 DOM 会丢焦点），新任务插到前面 */
    let cursor = list.firstElementChild;
    for (const task of state.tasks) {
      const row = rows.get(task.id) || createRow(task);
      updateRow(row, task);
      if (row === cursor) cursor = cursor.nextElementSibling;
      else list.insertBefore(row, cursor);
    }
    panel.querySelector('[data-nv-dl-empty]').hidden = state.tasks.length > 0;
    panel.querySelector('[data-nv-dl-clear]').hidden = !state.tasks.some(task => ['done', 'failed', 'canceled'].includes(task.phase));
  }
  list.addEventListener('click', event => {
    const control = event.target.closest('[data-nv-dl-action]');
    if (!control) return;
    const id = control.closest('[data-nv-dl-task]').dataset.nvDlTask;
    const task = downloads.state.tasks.find(entry => entry.id === id);
    if (control.dataset.nvDlAction === 'open') {
      panel.hidePopover();
      onOpenBook(task.readPair || task.bookId, task.wish, !!task.readPair);
      return;
    }
    if (control.dataset.nvDlAction.startsWith('fail:')) {
      if (control.dataset.nvDlAction !== 'fail:logs') panel.hidePopover();
      void Promise.resolve(runFailureAction(control.dataset.nvDlAction.slice(5), { api, locale, esc, toast, openSettings })).catch(() => {});
      return;
    }
    void downloads.control(control.dataset.nvDlAction, id).catch(() => {});
  });

  /* 按钮：总进度 = 进行中任务的平均进度；不知道总量的按半圈算 */
  function paintButton(state) {
    const running = state.tasks.filter(task => taskActive(task));
    button.hidden = !state.tasks.length;
    button.toggleAttribute('data-active', running.length > 0);
    const total = running.length ? running.reduce((sum, task) => sum + (taskFraction(task) ?? 0.5), 0) / running.length : 0;
    button.style.setProperty('--nv-dl', String(total));
    const count = button.querySelector('[data-nv-dl-count]');
    count.hidden = !running.length;
    count.textContent = String(running.length);
    button.title = w.button(running.length);
    button.setAttribute('aria-label', w.button(running.length));
  }
  const stop = downloads.subscribe(state => {
    paintButton(state);
    if (panel.matches(':popover-open')) paintList(state);
  });
  return { button, panel, destroy: () => { stop(); panel.remove(); } };
}
