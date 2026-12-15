// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网页读成 MeguLit 自己的界面要的东西（2026-12-15 店主：书架的网页也做成 shinnku 那样直接浏览，不显示网页）。
   在后台浏览器会话里对已经打开的页面运行（site-browser.cjs read），只读不改页面，返回：
   - text：正文段落（阅读模式式提取：正文最密、链接最少的那一块；<br> 分段的网文站也算）；
   - links：目录（同一块里链接地址形状相同、数量最多的那一组：章节目录、作品列表）；
   - next / prev / toc：上一页、下一页、回目录的链接；files：页面上的 EPUB / PDF 链接；
   两样都读不出来就是读不了这个页面，调用方退回窗口。 */

const READ = `(() => {
  const here = new URL(location.href);
  const clean = value => String(value || '').replace(/[\\s\\u3000]+/g, ' ').trim();
  const absolute = raw => { try { const url = new URL(raw, location.href); url.hash = ''; return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
  const hidden = node => { const style = getComputedStyle(node); return style.display === 'none' || style.visibility === 'hidden'; };
  const NOISE = 'script,style,noscript,template,svg,canvas,iframe,button,select,textarea,input,header,footer,nav,aside,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true]';
  const noisy = node => node.closest(NOISE);

  /* 目录：地址形状（数字换成 N）相同的同站链接，按所在的列表块分组，取最大的一组 */
  const shape = href => { const url = new URL(href); return url.host + url.pathname.replace(/\\d+/g, 'N').replace(/[^/]*[A-Za-z][^/]*\\.html?$/, 'X.html') + (url.search ? '?' + [...url.searchParams.keys()].sort().join('&') : ''); };
  const groups = new Map();
  for (const a of document.querySelectorAll('a[href]')) {
    const href = absolute(a.getAttribute('href'));
    const title = clean(a.textContent);
    /* 收起来的目录（一卷一个折叠块）也是目录：这里不看显示与否 */
    if (!href || !title || title.length > 90 || href === here.href.replace(/#.*$/, '') || noisy(a)) continue;
    if (new URL(href).host !== here.host) continue;
    const box = a.closest('ul,ol,dl,table,tbody') || a.parentElement?.parentElement || document.body;
    const key = shape(href);
    let group = groups.get(box);
    if (!group) groups.set(box, group = new Map());
    if (!group.has(key)) group.set(key, []);
    const list = group.get(key);
    if (!list.some(item => item.href === href)) list.push({ title, href });
  }
  /* 同一目录被分成好几个列表块（一卷一个 ul）：形状相同的块合起来 */
  const byShape = new Map();
  for (const group of groups.values()) for (const [key, list] of group) {
    if (list.length < 2) continue;
    const all = byShape.get(key) || [];
    for (const item of list) if (!all.some(seen => seen.href === item.href)) all.push(item);
    byShape.set(key, all);
  }
  const chapterLike = /第[\\d０-９一二三四五六七八九十百千]+[話话章回節节卷部]|chapter|episode|^\\d+[.．、\\s]|^[０-９]+/i;
  /* 在这一页的地址下面的链接（/作品/ 下的 /作品/1/、/novel/7.html 下的 /novel/7/12.html）多半是它的目录 */
  const base = here.pathname.replace(/\\.html?$/, '').replace(/\\/?$/, '/');
  const under = item => new URL(item.href).pathname.startsWith(base);
  let links = [];
  let best = 0;
  for (const list of byShape.values()) {
    const score = list.length + list.filter(item => chapterLike.test(item.title)).length + 2 * list.filter(under).length;
    if (list.length >= 5 && score > best) { best = score; links = list; }
  }

  /* 正文：段落文字最多、链接文字占比最小的块 */
  const ownText = node => [...node.childNodes].reduce((sum, child) => sum + (child.nodeType === 3 ? clean(child.textContent).length
    : child.nodeType === 1 && /^(?:P|SPAN|FONT|EM|STRONG|B|I|RUBY)$/.test(child.tagName) && !child.querySelector('a') ? clean(child.textContent).length : 0), 0);
  let body = null, top = 0;
  for (const node of document.querySelectorAll('article,main,section,div,td')) {
    if (noisy(node) || hidden(node)) continue;
    const own = ownText(node);
    if (own < 140) continue;
    const linkText = [...node.querySelectorAll('a')].reduce((sum, a) => sum + clean(a.textContent).length, 0);
    const total = clean(node.textContent).length || 1;
    const score = own * (1 - Math.min(0.9, linkText / total));
    if (score > top) { top = score; body = node; }
  }
  const text = [];
  if (body) {
    let line = '';
    const flush = kind => { const value = clean(line); if (value) text.push({ t: kind || 'p', text: value }); line = ''; };
    const walk = node => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) { line += child.textContent; continue; }
        if (child.nodeType !== 1 || child.matches(NOISE) || hidden(child)) continue;
        if (child.tagName === 'BR') { flush(); continue; }
        if (child.tagName === 'RT' || child.tagName === 'RP') continue;
        if (/^H[1-6]$/.test(child.tagName)) { flush(); line = child.textContent; flush('h'); continue; }
        const block = /^(?:P|DIV|LI|BLOCKQUOTE|SECTION|ARTICLE|DD|DT|TR|PRE)$/.test(child.tagName);
        if (block) flush();
        walk(child);
        if (block) flush();
      }
    };
    walk(body);
    flush();
  }
  const words = clean(text.map(item => item.text).join('')).length;

  /* 上一页 / 下一页 / 目录 */
  const pick = (rel, pattern) => {
    const tagged = document.querySelector('link[rel=' + rel + '][href], a[rel~=' + rel + '][href]');
    if (tagged) return absolute(tagged.getAttribute('href'));
    for (const a of document.querySelectorAll('a[href]')) if (pattern.test(clean(a.textContent)) && !hidden(a)) return absolute(a.getAttribute('href'));
    return '';
  };
  const next = pick('next', /^(?:次へ|次の?(?:話|ページ|章|エピソード)|下一[章页頁节節话話]|下[章页頁]|next(?: (?:chapter|page|episode))?|[»›→]|>>)$|^(?:次へ|下一[章页頁])\\s*[>»›→]?$/i);
  const prev = pick('prev', /^(?:前へ|前の?(?:話|ページ|章|エピソード)|上一[章页頁节節话話]|上[章页頁]|prev(?:ious)?(?: (?:chapter|page|episode))?|[«‹←]|<<)$|^[<«‹←]?\\s*(?:前へ|上一[章页頁])$/i);
  const toc = pick('contents', /^(?:目次|目录|目錄|章节目录|章節目錄|返回目录|返回目錄|contents|table of contents|index)$/i);

  /* 电子书文件（EPUB / PDF）的链接：网页书源可以直接下载进书架 */
  const files = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = absolute(a.getAttribute('href'));
    if (!href || !/\\.(?:epub|pdf)(?:[?#]|$)/i.test(new URL(href).pathname) || files.some(item => item.href === href) || hidden(a)) continue;
    files.push({ title: clean(a.textContent || a.getAttribute('download') || decodeURIComponent(new URL(href).pathname.split('/').pop())).slice(0, 120), href });
  }

  const description = clean(document.querySelector('meta[property="og:description"], meta[name=description]')?.content).slice(0, 600);
  const heading = clean(document.querySelector('h1')?.textContent);
  const title = clean(document.querySelector('meta[property="og:title"]')?.content) || heading || clean(document.title);
  /* 正文和目录同时都有：正文够长就是一章，目录是侧栏；否则正文是作品简介，主体是目录 */
  const reading = words >= 300 && words > links.length * 20;
  return {
    url: location.href, site: location.hostname, title: (heading || title).slice(0, 200),
    text: reading || words >= 40 ? text.slice(0, 3000) : [],
    description: reading ? '' : description,
    links: reading ? [] : links.slice(0, 2000), files: files.slice(0, 200),
    next: next !== location.href ? next : '', prev: prev !== location.href ? prev : '', toc: toc !== location.href ? toc : '',
    kind: reading ? 'text' : links.length || files.length ? 'links' : words >= 40 || description ? 'text' : 'none',
  };
})()`;

module.exports = { READ };
