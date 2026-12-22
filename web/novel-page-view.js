// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架里的网页用书架自己的界面看（2026-12-15 店主：做成 shinnku 那样直接浏览，不跳系统浏览器，也不让人觉得 MeguLit 里单开了个
   浏览器）。网页由后台浏览器会话读成正文、目录和上下页（services/browser/readable.cjs），这里只画：标题、正文段落、目录列表、
   EPUB / PDF 链接、上一页 / 目录 / 下一页。链接在这里面一页页往下走，「返回」回到上一页。
   站点要人机验证时先说明，验证窗口（标题「需要在 xxx 完成验证」）过了自动关窗，这里接着读。读不出正文也读不出目录的网页才给
   「在 MeguLit 窗口中打开」的退路。 */

const TEXT = {
  zh: { loading: site => `正在读取 ${site}…`, back: '返回', close: '关闭', prev: '上一页', next: '下一页', toc: '目录',
    contents: count => `目录 · ${count} 项`, files: '电子书文件', download: '下载到库', downloading: '正在下载，完成后自动加入库',
    verify: site => `${site} 需要人机验证。验证窗口已打开，完成后会自动回到这里。`, verifyClosed: '验证窗口已关闭，这一页还没读到。',
    retryVerify: '重新验证', retry: '重试', failed: '这一页没有读到，请检查网络后重试。',
    fallback: '这个网页读不出正文和目录。', openWindow: '在 MeguLit 窗口中打开', empty: '这一页没有可读的内容。' },
  ja: { loading: site => `${site} を読み込み中…`, back: '戻る', close: '閉じる', prev: '前へ', next: '次へ', toc: '目次',
    contents: count => `目次 · ${count} 件`, files: '電子書籍ファイル', download: 'ライブラリにダウンロード', downloading: 'ダウンロード中です。完了するとライブラリに追加されます',
    verify: site => `${site} で認証が必要です。認証ウィンドウを開きました。完了すると自動でここに戻ります。`, verifyClosed: '認証ウィンドウが閉じられたため、このページを読み込めませんでした。',
    retryVerify: 'もう一度認証', retry: '再試行', failed: 'このページを読み込めませんでした。ネットワークを確認して再試行してください。',
    fallback: 'このページから本文も目次も読み取れませんでした。', openWindow: 'MeguLit のウィンドウで開く', empty: 'このページには読める内容がありません。' },
  en: { loading: site => `Reading ${site}…`, back: 'Back', close: 'Close', prev: 'Previous', next: 'Next', toc: 'Contents',
    contents: count => `Contents · ${count}`, files: 'E-book files', download: 'Download to library', downloading: 'Downloading. It is added to your library when done',
    verify: site => `${site} asks for a human check. The check window is open and brings you back here when you are through.`, verifyClosed: 'The check window was closed before this page could be read.',
    retryVerify: 'Check again', retry: 'Try again', failed: 'This page could not be read. Check your connection and try again.',
    fallback: 'No text or contents could be read from this page.', openWindow: 'Open in a MeguLit window', empty: 'Nothing on this page to read.' },
};

export const pageViewText = locale => TEXT[locale] || TEXT.zh;

/* 书架自己的后台会话（services/novel/pages.cjs）。route:false：成为小说家吧的页面也当网页读（已经在网文阅读器里看原网页时） */
export const shelfPages = (api, { route = true } = {}) => ({
  read: url => api('novel_page_read', { url, route }),
  verify: url => api('novel_page_verify', { url }),
  fallback: url => api('novel_page_open', { url }),
});

/* 网页书源：用这个网站自己的会话（登录和验证都在里面），电子书链接直接下载进书架 */
export const websitePages = (api, site) => {
  const call = (operation, extra) => api('novel_website_sources', { operation, id: site.id, ...extra });
  return {
    read: url => call('page', { url }),
    verify: url => call('authenticate', { reason: 'page', authUrl: url }),
    fetch: url => call('fetch', { url }),
  };
};

export function openPageView({ esc, locale, url, pages, toast = () => {}, onWebNovel }) {
  const t = pageViewText(locale);
  const dialog = document.createElement('dialog');
  dialog.className = 'remote-connections-dialog nv-page-view';
  dialog.setAttribute('aria-labelledby', 'nv-page-view-title');
  dialog.innerHTML = `<header class="rc-head nv-page-head">
      <button type="button" class="nv-page-back" data-page-back hidden aria-label="${esc(t.back)}">‹ ${esc(t.back)}</button>
      <div class="nv-page-heading"><span class="rc-kicker" data-page-site></span><h2 id="nv-page-view-title" data-page-title></h2></div>
      <button type="button" class="nv-page-close" data-page-close aria-label="${esc(t.close)}">×</button></header>
    <div class="nv-page-body" data-page-body aria-live="polite"></div>`;
  const body = dialog.querySelector('[data-page-body]');
  const history = [];
  let current = '';
  let ticket = 0;
  let open = true;
  const finish = () => { if (!open) return; open = false; ticket++; if (dialog.open) dialog.close(); dialog.remove(); };
  dialog.addEventListener('close', finish, { once: true });
  dialog.querySelector('[data-page-close]').onclick = finish;
  dialog.querySelector('[data-page-back]').onclick = () => { if (history.length) go(history.pop(), { back: true }); };
  document.body.append(dialog);
  dialog.showModal();

  const siteOf = value => { try { return new URL(value).hostname; } catch { return ''; } };
  function head(site, title) {
    dialog.querySelector('[data-page-site]').textContent = site;
    dialog.querySelector('[data-page-title]').textContent = title || site;
    dialog.querySelector('[data-page-back]').hidden = !history.length;
  }
  const note = (text, actions = '') => `<div class="nv-page-note"><p>${esc(text)}</p>${actions}</div>`;
  const button = (data, label, primary) => `<button type="button" class="${primary ? 'nv-glass-cta' : 'nv-glass-cta nv-glass-quiet'}" ${data}>${esc(label)}</button>`;

  async function go(target, { back = false } = {}) {
    const mine = ++ticket;
    if (!back && current && target !== current) history.push(current);
    current = target;
    head(siteOf(target), '');
    body.innerHTML = `<p class="nv-import-busy" role="status"><span class="nv-import-spinner" aria-hidden="true"></span>${esc(t.loading(siteOf(target)))}</p>`;
    let result;
    try { result = await pages.read(target); }
    catch { result = { error: 'NOVEL_PAGE_NETWORK' }; }
    if (mine !== ticket) return;
    if (result.route?.kind === 'webnovel' && onWebNovel) { finish(); onWebNovel(result.route); return; }
    if (result.auth) return checking(target, result, mine);
    paint(result);
  }

  /* 验证：第一次自动弹验证窗口，之后每两秒问一次，窗口过了就接着读；用户把窗口关了就停下来说明 */
  async function checking(target, result, mine) {
    head(result.site || siteOf(target), '');
    if (result.closed) {
      body.innerHTML = note(t.verifyClosed, button('data-page-verify', t.retryVerify, true));
      body.querySelector('[data-page-verify]').onclick = () => { void startCheck(target, ++ticket); };
      return;
    }
    if (!result.pending) return startCheck(target, mine);
    body.innerHTML = note(t.verify(result.site || siteOf(target)));
    await new Promise(resolve => setTimeout(resolve, 2000));
    if (mine !== ticket) return;
    let next;
    try { next = await pages.read(target); } catch { next = { error: 'NOVEL_PAGE_NETWORK' }; }
    if (mine !== ticket) return;
    if (next.auth) return checking(target, next, mine);
    paint(next);
  }
  async function startCheck(target, mine) {
    body.innerHTML = note(t.verify(siteOf(target)));
    try { await pages.verify(target); } catch { /* the next read says what happened */ }
    if (mine !== ticket) return;
    return checking(target, { auth: 'verify', pending: true, site: siteOf(target) }, mine);
  }

  function paint(result) {
    const site = result.site || siteOf(current);
    if (result.url && result.url !== current && !history.includes(result.url)) current = result.url;
    head(site, result.title);
    if (result.error) {
      body.innerHTML = note(t.failed, button('data-page-retry', t.retry, true));
      body.querySelector('[data-page-retry]').onclick = () => go(current, { back: true });
      return;
    }
    if (result.fallback) {
      body.innerHTML = note(t.fallback, pages.fallback ? button('data-page-window', t.openWindow, false) : '');
      body.querySelector('[data-page-window]')?.addEventListener('click', () => {
        pages.fallback(current).catch(() => toast(t.failed));
      });
      return;
    }
    const text = (result.text || []).map(block => block.t === 'h' ? `<h3>${esc(block.text)}</h3>` : `<p>${esc(block.text)}</p>`).join('');
    const links = result.links || [];
    const files = result.files || [];
    const nav = [['prev', result.prev], ['toc', result.toc], ['next', result.next]].filter(([, href]) => href);
    const navHtml = nav.length ? `<nav class="nv-page-nav">${nav.map(([key, href]) =>
      `<button type="button" class="nv-glass-cta nv-glass-quiet" data-page-go="${esc(href)}">${esc(key === 'prev' ? '‹ ' + t.prev : key === 'next' ? t.next + ' ›' : t.toc)}</button>`).join('')}</nav>` : '';
    body.innerHTML = `${result.description ? `<p class="nv-page-description">${esc(result.description)}</p>` : ''}
      ${text ? `<article class="nv-page-text" lang="${/[぀-ヿ]/.test(result.text.map(block => block.text).join('').slice(0, 400)) ? 'ja' : ''}">${text}</article>` : ''}
      ${files.length ? `<h3 class="nv-page-section">${esc(t.files)}</h3><ul class="nv-page-list">${files.map(file => `<li><span>${esc(file.title)}</span>
        ${pages.fetch ? `<button type="button" class="nv-glass-cta nv-glass-quiet" data-page-fetch="${esc(file.href)}">${esc(t.download)}</button>` : ''}</li>`).join('')}</ul>` : ''}
      ${links.length ? `<h3 class="nv-page-section">${esc(t.contents(links.length))}</h3><ul class="nv-page-list">${links.map(link => `<li>
        <button type="button" class="nv-page-link" data-page-go="${esc(link.href)}">${esc(link.title)}</button></li>`).join('')}</ul>` : ''}
      ${!text && !links.length && !files.length && !result.description ? note(t.empty) : ''}
      ${navHtml}`;
    body.scrollTop = 0;
    dialog.scrollTop = 0;
  }

  body.addEventListener('click', event => {
    const link = event.target.closest('[data-page-go]');
    if (link) { void go(link.dataset.pageGo); return; }
    const file = event.target.closest('[data-page-fetch]');
    if (file) {
      file.disabled = true;
      pages.fetch(file.dataset.pageFetch).then(result => {
        if (result?.auth) { void startCheck(file.dataset.pageFetch, ++ticket); return; }
        toast(t.downloading);
      }, () => { file.disabled = false; toast(t.failed); });
    }
  });

  void go(url);
  return { close: finish, get open() { return open; } };
}
