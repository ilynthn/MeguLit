// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 聚合搜索 (approved by the maintainer): the 外部网站 / NAS / 网盘 window searches every Galgame site SearchGal
   indexes at once. services/remote-games/searchgal.cjs talks to the service and groups the answer by site; this module only
   asks and draws. A result the site file index downloads (direct) joins the download queue; a work on a site MeguLit reads by rules opens as
   its folder in the game library; any other page opens in MeguLit's own window, never the system browser.
   2026-12-14 (owner: 超长的就做成抽屉形式; 一个框搜所有): the results are drawn by siteResults(), shared with the library's main
   search box (library-online.js): one card per site, ranked by how many results match the words; a card shows its first three
   results and keeps the rest in a drawer; sites that found nothing or failed fold into one line under the cards; a whole row
   is the button. aggregateSearch() runs one search at a time (a new one, or cancel(), stops the one before). */
const WORDS = {
  zh:{ entry:'聚合搜索', entryHelp:'一次搜多个 Galgame 资源站', title:'聚合搜索', back:'返回', placeholder:'游戏名，中文名、日文名都可以', go:'搜索', clear:'清除',
    creditBefore:'搜索结果来自 ', creditAfter:'（开源项目，与 MeguLit 无关）。MeguLit 只把搜索词发给它，结果里的网站都是第三方网站。',
    emptyTitle:'一次搜遍 Galgame 资源站', emptyText:'中文名、日文名、简称都可以。能直接下载的结果带下载标记，其余的在 MeguLit 里打开。', recent:'最近搜过', clearRecent:'清除记录', sitesLink:'看常用下载站',
    searching:(done, total) => total ? `正在搜 ${done} / ${total} 个站…` : '正在连接 SearchGal…', finished:(total, n) => `搜了 ${total} 个站，${n} 个站有结果`,
    nothing:'没有找到。换个写法试试，中文名、日文名都可以。', count:n => `${n} 条`, download:'下载', open:'打开网页', siteError:'这个站这次没搜成：',
    more:n => `展开其余 ${n} 条`, less:'收起', quiet:(empty, failed) => [empty ? `${empty} 个站没有结果` : '', failed ? `${failed} 个站出错` : ''].filter(Boolean).join(' · '), noResult:'没有结果',
    started:name => `已加入下载：${name}`, opened:name => `已在 MeguLit 窗口中打开：${name}`, failed:'没能完成：',
    tagSep:'，', tags:{ NoReq:'免登录', Login:'需登录', LoginPay:'需付费', LoginRep:'需回复', SuDrive:'自建盘', SplDrive:'限速盘', NoSplDrive:'不限速盘', MixDrive:'混合盘', BTmag:'BT 磁力', magic:'需魔法', OnlinePlay:'在线游玩' },
    errors:{ NETWORK:['连不上 SearchGal（{host}）','检查网络和代理。服务本身也可能暂时停了，过一会儿再搜。'], CERT:['{host} 的证书不受信任','HTTPS 证书无效，搜索词没有发出去。'],
      RESPONSE:['SearchGal 返回的不是搜索结果','服务地址可能变了（{host}）。'], INTERRUPTED:['和 SearchGal 的连接中途断开','下面只有断开前收到的结果。'],
      TIMEOUT:['SearchGal 两分钟内没有搜完','下面只有已经收到的结果。'], STATUS:['SearchGal 拒绝了这次搜索（HTTP {status}）','服务（{host}）没有接受来自 MeguLit 的请求。'],
      403:'服务的防护拦下了这次请求。', 429:'搜得太频繁了，等一会儿再搜。', 500:'服务出错了，等一会儿再搜。', OTHER:['搜索没能完成',''] } },
  en:{ entry:'Search all sites', entryHelp:'Search many Galgame download sites at once', title:'Search all sites', back:'Back', placeholder:'Game title, in Chinese or Japanese', go:'Search', clear:'Clear',
    creditBefore:'Results come from ', creditAfter:' (an open-source project, not part of MeguLit). MeguLit sends it only your search words; the sites in the results are third-party sites.',
    emptyTitle:'Search every Galgame site at once', emptyText:'Chinese, Japanese and short titles all work. Results you can download here are marked; the rest open in MeguLit.', recent:'Recent searches', clearRecent:'Clear', sitesLink:'Download sites',
    searching:(done, total) => total ? `Searching ${done} of ${total} sites…` : 'Connecting to SearchGal…', finished:(total, n) => `Searched ${total} sites, ${n} with results`,
    nothing:'Nothing found. Try another spelling; Chinese and Japanese titles both work.', count:n => n === 1 ? '1 result' : `${n} results`, download:'Download', open:'Open page', siteError:'This site could not be searched: ',
    more:n => `Show ${n} more`, less:'Show less', quiet:(empty, failed) => [empty ? `${empty} ${empty === 1 ? 'site' : 'sites'} found nothing` : '', failed ? `${failed} ${failed === 1 ? 'site' : 'sites'} failed` : ''].filter(Boolean).join(' · '), noResult:'Nothing found',
    started:name => `Added to downloads: ${name}`, opened:name => `Opened in a MeguLit window: ${name}`, failed:'Could not finish: ',
    tagSep:', ', tags:{ NoReq:'No login', Login:'Login', LoginPay:'Paid', LoginRep:'Reply to unlock', SuDrive:'Own storage', SplDrive:'Throttled drive', NoSplDrive:'Full-speed drive', MixDrive:'Mixed drives', BTmag:'BT / magnet', magic:'Needs proxy', OnlinePlay:'Play online' },
    errors:{ NETWORK:['Cannot reach SearchGal ({host})','Check your network and proxy. The service may also be down for a while; search again later.'], CERT:['The certificate of {host} is not trusted','The HTTPS certificate is invalid, so the search words were not sent.'],
      RESPONSE:['SearchGal did not answer with search results','Its address may have changed ({host}).'], INTERRUPTED:['The connection to SearchGal broke off','Only the results received before that are shown.'],
      TIMEOUT:['SearchGal did not finish within two minutes','Only the results received so far are shown.'], STATUS:['SearchGal refused the search (HTTP {status})','The service ({host}) did not accept the request from MeguLit.'],
      403:'Its protection blocked the request.', 429:'Too many searches. Wait a moment and search again.', 500:'The service failed. Search again later.', OTHER:['The search could not finish',''] } },
  ja:{ entry:'まとめて検索', entryHelp:'複数の Galgame 配布サイトを一度に検索', title:'まとめて検索', back:'戻る', placeholder:'ゲーム名（中国語名・日本語名どちらでも）', go:'検索', clear:'クリア',
    creditBefore:'検索結果は ', creditAfter:' によるものです（オープンソースのプロジェクトで、MeguLit とは無関係です）。MeguLit が送るのは検索語だけです。結果のサイトはすべて第三者のサイトです。',
    emptyTitle:'Galgame サイトをまとめて検索', emptyText:'中国語名・日本語名・略称どれでも検索できます。ここでダウンロードできる結果には印が付き、それ以外は MeguLit 内で開きます。', recent:'最近の検索', clearRecent:'履歴を消す', sitesLink:'よく使うダウンロードサイト',
    searching:(done, total) => total ? `${total} サイト中 ${done} サイトを検索済み…` : 'SearchGal に接続中…', finished:(total, n) => `${total} サイトを検索、${n} サイトで見つかりました`,
    nothing:'見つかりませんでした。表記を変えてみてください。中国語名・日本語名どちらでも検索できます。', count:n => `${n} 件`, download:'ダウンロード', open:'ページを開く', siteError:'このサイトは検索できませんでした：',
    more:n => `残り ${n} 件を表示`, less:'閉じる', quiet:(empty, failed) => [empty ? `${empty} サイトは該当なし` : '', failed ? `${failed} サイトでエラー` : ''].filter(Boolean).join(' · '), noResult:'該当なし',
    started:name => `ダウンロードに追加しました：${name}`, opened:name => `MeguLit のウィンドウで開きました：${name}`, failed:'完了できませんでした：',
    tagSep:'、', tags:{ NoReq:'ログイン不要', Login:'要ログイン', LoginPay:'有料', LoginRep:'返信で解放', SuDrive:'自前ストレージ', SplDrive:'速度制限あり', NoSplDrive:'速度制限なし', MixDrive:'ストレージ混在', BTmag:'BT・マグネット', magic:'プロキシが必要', OnlinePlay:'オンラインで遊ぶ' },
    errors:{ NETWORK:['SearchGal（{host}）につながりません','ネットワークとプロキシを確認してください。サービスが一時的に止まっていることもあります。しばらくしてから検索し直してください。'], CERT:['{host} の証明書が信頼できません','HTTPS 証明書が無効なため、検索語は送信していません。'],
      RESPONSE:['SearchGal から検索結果が返ってきませんでした','サービスのアドレスが変わった可能性があります（{host}）。'], INTERRUPTED:['SearchGal との接続が途中で切れました','切れる前に届いた結果だけを表示しています。'],
      TIMEOUT:['SearchGal の検索が 2 分以内に終わりませんでした','届いた結果だけを表示しています。'], STATUS:['SearchGal が検索を拒否しました（HTTP {status}）','サービス（{host}）が MeguLit からのリクエストを受け付けませんでした。'],
      403:'サービスの保護機能がリクエストを止めました。', 429:'検索が多すぎます。少し待ってから検索し直してください。', 500:'サービスでエラーが起きました。しばらくしてから検索し直してください。', OTHER:['検索を完了できませんでした',''] } }
};
export const aggregateWords = locale => WORDS[locale] || WORDS.zh;
const TONE = { NoReq:'good', NoSplDrive:'good', OnlinePlay:'good', magic:'warn', LoginPay:'warn', SplDrive:'warn' };
/* Tags read as one line of words, only the ones that change what you do: "no login" or "full speed" is what you expect, and every
   site stores files on its own storage, so those say nothing. */
const UNSAID = new Set(['SuDrive']);
const RECENT_KEY = 'megulit-aggregate-recent';
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
const element = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
const icon = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = { search:'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5 20 20', clear:'M7 7l10 10M17 7 7 17', back:'M15 18 9 12l6-6',
  download:'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14', open:'M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4', chevron:'m6 9 6 6 6-6', globe:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3.5 9h17M3.5 15h17M12 3c2.5 2.6 3.6 5.6 3.6 9s-1.1 6.4-3.6 9c-2.5-2.6-3.6-5.6-3.6-9S9.5 5.6 12 3z' };
export const aggregateIcon = name => icon(ICONS[name]);

/* the whole-service failure in plain words: what happened, then what it means */
export function aggregateProblem(error, locale) {
  const w = aggregateWords(locale), [title, fix] = w.errors[error?.code] || w.errors.OTHER;
  const status = Number(error?.status) || 0, extra = error?.code === 'STATUS' ? w.errors[status] || (status >= 500 ? w.errors[500] : '') : '';
  return { title:fill(title, error || {}), fix:[fill(fix, error || {}), extra].filter(Boolean).join(' ') };
}

/* One search at a time. start() calls onPage for every batch the service sends and resolves 'done', or 'stale' once a newer
   start() or cancel() took over; a stale search is cancelled on the service too. */
export function aggregateSearch(api) {
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  let run = 0, cursor = null;
  const cancel = () => { ++run; if (cursor) void call('aggregate_cancel', { cursor }).catch(() => {}); cursor = null; };
  async function start(query, onPage) {
    cancel();
    const mine = run;
    try {
      let page = await call('aggregate_search', { query });
      for (;;) {
        if (mine !== run) return 'stale';
        cursor = page.cursor;
        onPage(page);
        if (page.done) { cursor = null; return 'done'; }
        page = await call('aggregate_search', { cursor });
      }
    } catch (e) {
      if (mine !== run) return 'stale';
      cursor = null; throw e;
    }
  }
  return { start, cancel };
}

/* what a click on a result does: the third-party notice first, then a direct file joins the download queue (onDownload shows
   it and gets the queued job, so a caller can follow that job by its id), a work on a site read by rules opens as its folder
   (onBrowse), any other result in MeguLit's window */
export async function openResult(item, { api, locale, askConsent, onDownload, onBrowse, line }) {
  const w = aggregateWords(locale), say = text => { if (line) line.textContent = text; };
  if (!(await askConsent())) return;
  try {
    if (item.libraryId) { const job = await api('remote_game_library', { operation:'download', libraryId:item.libraryId, path:item.path, cover:item.cover || undefined, work:item.title || item.name || undefined }); say(w.started(item.name)); await onDownload?.(job); }
    else if (item.direct) { const started = await api('remote_game_library', { operation:'aggregate_download', url:item.url, locale }); say(w.started(item.name)); await onDownload?.(started?.job); }
    else await openPage(api, item.url, item.name, line, locale, onBrowse);
  } catch (e) { say(w.failed + (e?.message || e)); }
}
/* a page: the service answers with the library route of a work on a site it reads by rules, else opens the page in the built-in
   window (services/browser/site-browser.cjs), where downloads join the queue. Never the system browser. */
async function openPage(api, url, name, line, locale, onBrowse) {
  const w = aggregateWords(locale);
  try {
    const opened = await api('remote_game_library', { operation:'site_page', url, locale });
    if (opened?.route && onBrowse) { await onBrowse(opened.route); return; }
    if (line) line.textContent = w.opened(name);
  } catch (e) { if (line) line.textContent = w.failed + (e?.message || e); }
}

/* how well a site's results answer the words: results whose name holds the words count three times */
const fold = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s　・·～〜~\-_:：!！?？「」『』()（）[\]【】]/g, '');
const rank = (group, words) => { const key = fold(words); return group.items.reduce((score, item) => score + (key && fold(item.name).includes(key) ? 3 : 1), 0); };

/* The result cards, shared by the window's 聚合搜索 and the library's main search box. add(groups) as batches arrive, reset()
   for a new search; the cards re-rank as results come in, drawers that are open stay open. */
export function siteResults(host, { locale, query, onChoose, preview, limit = 3 }) {
  const w = aggregateWords(locale), groups = [], open = new Set(), lines = new Map(), shown = new Set();
  host.classList.add('ag-results');
  host.innerHTML = '<div class="ag-groups" data-ag-groups></div><details class="ag-quiet" data-ag-quiet hidden><summary></summary><ul></ul></details>';
  const grid = host.querySelector('[data-ag-groups]'), quiet = host.querySelector('[data-ag-quiet]');
  function tagsOf(group) {
    const tags = element('span', 'ag-tags');
    for (const tag of group.tags || []) { if (!w.tags[tag] || TONE[tag] === 'good' || UNSAID.has(tag)) continue; if (tags.firstChild) tags.append(element('span', 'ag-tag-sep', w.tagSep)); const pill = element('span', 'ag-tag', w.tags[tag]); pill.dataset.tag = tag; pill.dataset.tone = TONE[tag] || 'plain'; tags.append(pill); }
    return tags;
  }
  function row(item, line, site) {
    const li = element('li'), b = element('button', 'ag-item');
    b.type = 'button'; b.dataset.direct = String(!!(item.direct || item.libraryId)); b.title = item.name + '\n' + (item.direct || item.libraryId ? w.download : w.open) + (item.url ? ' · ' + item.url : '');
    if (preview && !site) b.append(preview(item));
    b.append(element('span', 'ag-name', site ? site.name : item.name));
    if (site) {
      if (item.title && item.title !== item.name) b.append(element('small', 'ag-version', item.name));
      b.append(tagsOf(site));
    }
    const mark = element('span', 'ag-action'); mark.innerHTML = icon(item.direct || item.libraryId ? ICONS.download : ICONS.open); mark.setAttribute('aria-label', item.direct || item.libraryId ? w.download : w.open);
    b.append(mark);
    b.onclick = async () => { b.disabled = true; try { await onChoose(item, line); } finally { b.disabled = false; } };
    li.append(b); return li;
  }
  function card(group) {
    const box = element('section', 'ag-group'), head = element('header', 'ag-head'), line = element('p', 'ag-line');
    box.dataset.result = 'found'; box.dataset.site = group.name; line.setAttribute('role', 'status'); line.textContent = lines.get(group.name) || '';
    new MutationObserver(() => lines.set(group.name, line.textContent)).observe(line, { childList:true, characterData:true, subtree:true });
    if (!shown.has(group.name)) { shown.add(group.name); box.classList.add('ag-new'); }
    head.append(element('strong', 'ag-site', group.name), element('small', 'ag-count', w.count(group.items.length)), tagsOf(group));
    /* a card is one module of the grid: three results; the rest wait in a drawer, and an open drawer makes the card two modules
       tall and scrolls inside it, so no card ever pushes its row apart */
    const body = element('div', 'ag-body'), first = element('ul', 'ag-items');
    first.append(...group.items.slice(0, limit).map(item => row(item, line)));
    body.append(first); box.append(head, body);
    const rest = group.items.slice(limit);
    if (rest.length) {
      const drawer = element('div', 'ag-drawer'), inner = element('ul', 'ag-items'), more = element('button', 'ag-more');
      inner.append(...rest.map(item => row(item, line))); drawer.append(inner); body.append(drawer);
      more.type = 'button'; more.dataset.agMore = '';
      const set = state => {
        drawer.toggleAttribute('data-open', state); drawer.inert = !state; box.toggleAttribute('data-expanded', state); more.setAttribute('aria-expanded', String(state));
        more.innerHTML = `<span>${state ? w.less : w.more(rest.length)}</span>${icon(ICONS.chevron)}`;
        if (state) open.add(group.name); else { open.delete(group.name); body.scrollTop = 0; }
      };
      set(open.has(group.name));
      more.onclick = () => set(!drawer.hasAttribute('data-open'));
      box.append(more);
    }
    box.append(line);
    return box;
  }
  function exactMatches(matches) {
    const box = element('section', 'ag-group lo-exact'), head = element('header', 'lo-title');
    const lead = matches[0].item;
    head.append(preview(lead), element('strong', '', lead.title || lead.name), element('small', '', w.count(matches.length)));
    const line = element('p', 'ag-line'), list = element('ul', 'ag-items');
    line.setAttribute('role', 'status');
    list.append(...matches.map(({ item, site }) => row(item, line, site)));
    box.append(head, list, line);
    return box;
  }
  function paint() {
    const words = query(), found = groups.filter(g => g.items.length), silent = groups.filter(g => !g.items.length);
    if (preview) {
      // A long list of unrelated hits should never outrank a single exact title.
      const key = fold(words);
      const match = item => { const name = fold(item.title || item.name); return name === key ? 2 : name.includes(key) ? 1 : 0; };
      const exact = [];
      for (const site of found) {
        for (const item of site.items) if (key && match(item) === 2) exact.push({ site, item });
      }
      const combine = exact.length > 1;
      const other = found.map(group => ({ ...group, items:group.items.filter(item => !combine || match(item) < 2)
        .sort((a, b) => match(b) - match(a)) })).filter(group => group.items.length);
      other.sort((a, b) => match(b.items[0]) - match(a.items[0]) || a.order - b.order);
      grid.replaceChildren(...(combine ? [exactMatches(exact)] : []), ...other.map(card));
    } else {
      found.sort((a, b) => rank(b, words) - rank(a, words) || a.order - b.order);
      grid.replaceChildren(...found.map(card));
    }
    quiet.hidden = !silent.length;
    if (silent.length) {
      const failed = silent.filter(g => g.error).length;
      quiet.querySelector('summary').innerHTML = `<span>${w.quiet(silent.length - failed, failed)}</span>${icon(ICONS.chevron)}`;
      quiet.querySelector('ul').replaceChildren(...silent.map(group => {
        const li = element('li', 'ag-quiet-site'); li.dataset.site = group.name; li.dataset.result = group.error ? 'failed' : 'empty';
        li.append(element('strong', 'ag-site', group.name), tagsOf(group), element('span', group.error ? 'ag-site-error' : 'ag-site-empty', group.error ? w.siteError + group.error : w.noResult));
        return li;
      }));
    }
  }
  return {
    add(list) { for (const group of list) groups.push({ ...group, items:group.items || [], order:groups.length }); paint(); },
    reset() { groups.length = 0; open.clear(); lines.clear(); shown.clear(); paint(); },
    found:() => groups.filter(g => g.items.length).length,
    count:() => groups.length
  };
}

function readRecent() { try { const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(list) ? list.filter(x => typeof x === 'string').slice(0, 8) : []; } catch { return []; } }
function saveRecent(list) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8))); } catch { /* not remembered */ } }

export function mountAggregate(pane, { api, locale, askConsent, onDownload, onBack, onSites, onBrowse, query:initial }) {
  const w = aggregateWords(locale), runner = aggregateSearch(api);
  pane.classList.add('ag-pane');
  pane.innerHTML = `<div class="ag-top"><button type="button" class="ag-back" data-ag-back></button>
      <form class="ag-search" role="search">${icon(ICONS.search)}<input type="search" data-ag-query maxlength="100" autocomplete="off" spellcheck="false">
        <button type="button" class="ag-clear" data-ag-clear hidden></button><button class="ag-go" data-ag-go></button></form></div>
    <p class="ag-status" data-ag-status role="status" aria-live="polite"></p><div data-ag-problem></div>
    <section class="ag-empty" data-ag-empty><span class="ag-empty-mark">${icon(ICONS.globe)}</span><h3></h3><p></p>
      <div class="ag-recent" data-ag-recent hidden><span class="ag-recent-label"></span><div class="ag-chips"></div><button type="button" class="ag-recent-clear" data-ag-recent-clear></button></div>
      <button type="button" class="ag-sites-link" data-ag-sites hidden></button></section>
    <div data-ag-groups-host></div><p class="ag-credit" data-ag-credit></p>`;
  const $ = selector => pane.querySelector(selector), input = $('[data-ag-query]'), status = $('[data-ag-status]'), empty = $('[data-ag-empty]'), clear = $('[data-ag-clear]');
  $('[data-ag-back]').innerHTML = icon(ICONS.back) + `<span>${w.back}</span>`; $('[data-ag-go]').textContent = w.go; input.placeholder = w.placeholder; input.setAttribute('aria-label', w.title);
  clear.innerHTML = icon(ICONS.clear); clear.setAttribute('aria-label', w.clear); clear.title = w.clear;
  empty.querySelector('h3').textContent = w.emptyTitle; empty.querySelector('p').textContent = w.emptyText;
  $('.ag-recent-label').textContent = w.recent; $('[data-ag-recent-clear]').textContent = w.clearRecent;
  if (onSites) { const link = $('[data-ag-sites]'); link.hidden = false; link.innerHTML = icon(ICONS.globe) + `<span>${w.sitesLink}</span>`; link.onclick = () => onSites(); }
  let project = 'https://github.com/Moe-Sakura/SearchGal', searched = '';
  const results = siteResults($('[data-ag-groups-host]'), { locale, query:() => searched,
    onChoose:(item, line) => openResult(item, { api, locale, askConsent, onDownload, onBrowse, line }) });
  const credit = () => {
    const link = element('button', 'ag-link', 'SearchGal'); link.type = 'button'; link.dataset.agProject = '';
    link.onclick = async () => { if (await askConsent()) await openPage(api, project, 'SearchGal', status, locale); };
    $('[data-ag-credit]').replaceChildren(w.creditBefore, link, w.creditAfter);
  };
  credit();
  function recent() {
    const list = readRecent(), box = $('[data-ag-recent]');
    box.hidden = !list.length;
    box.querySelector('.ag-chips').replaceChildren(...list.map(text => { const chip = element('button', 'ag-chip', text); chip.type = 'button'; chip.onclick = () => { input.value = text; void search(); }; return chip; }));
  }
  recent();
  $('[data-ag-recent-clear]').onclick = () => { saveRecent([]); recent(); };
  function problem(error) {
    const target = $('[data-ag-problem]');
    if (!error) { target.replaceChildren(); return; }
    const { title, fix } = aggregateProblem(error, locale), box = element('div', 'rg-problem ag-problem');
    box.append(element('strong', '', title)); if (fix) box.append(element('p', '', fix));
    target.replaceChildren(box);
  }
  const idle = () => { empty.hidden = !!searched; pane.toggleAttribute('data-searched', !!searched); };
  async function search() {
    const query = input.value.trim();
    searched = query; results.reset(); problem(null); idle(); clear.hidden = !input.value;
    if (!query) { runner.cancel(); status.textContent = ''; return; }
    saveRecent([query, ...readRecent().filter(text => text !== query)]); recent();
    status.textContent = w.searching(0, 0);
    try {
      const end = await runner.start(query, page => {
        if (page.project && page.project !== project) { project = page.project; credit(); }
        results.add(page.groups || []);
        const found = results.found();
        status.textContent = !page.done ? w.searching(page.completed || 0, page.total || 0)
          : results.count() ? w.finished(page.total ?? results.count(), found) : page.error ? '' : w.nothing;
        if (page.done) problem(page.error);
      });
      if (end === 'stale') return;
    } catch (e) {
      status.textContent = ''; problem({ code:'OTHER' });
      $('[data-ag-problem] .ag-problem')?.append(element('p', '', String(e?.message || e)));
    }
  }
  $('.ag-search').onsubmit = event => { event.preventDefault(); void search(); };
  input.addEventListener('input', () => { clear.hidden = !input.value; });
  clear.onclick = () => { input.value = ''; void search(); input.focus(); };
  $('[data-ag-back]').onclick = () => onBack?.();
  idle();
  if (initial) { input.value = initial; void search(); }
  return {
    focus:() => input.focus(),
    search:text => { input.value = text; void search(); },
    close:() => runner.cancel()
  };
}
