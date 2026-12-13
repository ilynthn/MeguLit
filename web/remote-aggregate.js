// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 聚合搜索 (approved by the maintainer): the 外部网站 / NAS / 网盘 window searches every Galgame site SearchGal
   indexes at once. services/remote-games/searchgal.cjs talks to the service and groups the answer by site; this module only
   asks and draws: one card per site with SearchGal's platform tags as small capsules, a site that failed says why inside its
   own card, a service that cannot be reached says why above them all. A result the site file index downloads (direct) joins
   the download queue; any other opens in MeguLit's web window. */
const WORDS = {
  zh:{ entry:'聚合搜索', entryHelp:'一次搜多个 Galgame 资源站', title:'聚合搜索', back:'返回', placeholder:'游戏名，中文名、日文名都可以', go:'搜索',
    creditBefore:'搜索结果来自 ', creditAfter:'（开源项目，与 MeguLit 无关）。MeguLit 只把搜索词发给它，结果里的网站都是第三方网站。',
    searching:(done, total) => total ? `正在搜 ${done} / ${total} 个站…` : '正在连接 SearchGal…', finished:(total, n) => `搜了 ${total} 个站，${n} 个站有结果`,
    nothing:'没有找到。换个写法试试，中文名、日文名都可以。', count:n => `${n} 条`, download:'下载', open:'打开网页', siteError:'这个站这次没搜成：',
    started:name => `已加入下载：${name}`, opened:name => `已在网页窗口打开：${name}`, failed:'没能完成：',
    tags:{ NoReq:'免登录', Login:'需登录', LoginPay:'需付费', LoginRep:'需回复', SuDrive:'自建盘', SplDrive:'限速盘', NoSplDrive:'不限速盘', MixDrive:'混合盘', BTmag:'BT 磁力', magic:'需魔法', OnlinePlay:'在线游玩' },
    errors:{ NETWORK:['连不上 SearchGal（{host}）','检查网络和代理。服务本身也可能暂时停了，过一会儿再搜。'], CERT:['{host} 的证书不受信任','HTTPS 证书无效，搜索词没有发出去。'],
      RESPONSE:['SearchGal 返回的不是搜索结果','服务地址可能变了（{host}）。'], INTERRUPTED:['和 SearchGal 的连接中途断开','下面只有断开前收到的结果。'],
      TIMEOUT:['SearchGal 两分钟内没有搜完','下面只有已经收到的结果。'], STATUS:['SearchGal 拒绝了这次搜索（HTTP {status}）','服务（{host}）没有接受来自 MeguLit 的请求。'],
      403:'服务的防护拦下了这次请求。', 429:'搜得太频繁了，等一会儿再搜。', 500:'服务出错了，等一会儿再搜。', OTHER:['搜索没能完成',''] } },
  en:{ entry:'Search all sites', entryHelp:'Search many Galgame download sites at once', title:'Search all sites', back:'Back', placeholder:'Game title, in Chinese or Japanese', go:'Search',
    creditBefore:'Results come from ', creditAfter:' (an open-source project, not part of MeguLit). MeguLit sends it only your search words; the sites in the results are third-party sites.',
    searching:(done, total) => total ? `Searching ${done} of ${total} sites…` : 'Connecting to SearchGal…', finished:(total, n) => `Searched ${total} sites, ${n} with results`,
    nothing:'Nothing found. Try another spelling; Chinese and Japanese titles both work.', count:n => n === 1 ? '1 result' : `${n} results`, download:'Download', open:'Open page', siteError:'This site could not be searched: ',
    started:name => `Added to downloads: ${name}`, opened:name => `Opened in the web window: ${name}`, failed:'Could not finish: ',
    tags:{ NoReq:'No login', Login:'Login', LoginPay:'Paid', LoginRep:'Reply to unlock', SuDrive:'Own storage', SplDrive:'Throttled drive', NoSplDrive:'Full-speed drive', MixDrive:'Mixed drives', BTmag:'BT / magnet', magic:'Needs proxy', OnlinePlay:'Play online' },
    errors:{ NETWORK:['Cannot reach SearchGal ({host})','Check your network and proxy. The service may also be down for a while; search again later.'], CERT:['The certificate of {host} is not trusted','The HTTPS certificate is invalid, so the search words were not sent.'],
      RESPONSE:['SearchGal did not answer with search results','Its address may have changed ({host}).'], INTERRUPTED:['The connection to SearchGal broke off','Only the results received before that are shown.'],
      TIMEOUT:['SearchGal did not finish within two minutes','Only the results received so far are shown.'], STATUS:['SearchGal refused the search (HTTP {status})','The service ({host}) did not accept the request from MeguLit.'],
      403:'Its protection blocked the request.', 429:'Too many searches. Wait a moment and search again.', 500:'The service failed. Search again later.', OTHER:['The search could not finish',''] } },
  ja:{ entry:'まとめて検索', entryHelp:'複数の Galgame 配布サイトを一度に検索', title:'まとめて検索', back:'戻る', placeholder:'ゲーム名（中国語名・日本語名どちらでも）', go:'検索',
    creditBefore:'検索結果は ', creditAfter:' によるものです（オープンソースのプロジェクトで、MeguLit とは無関係です）。MeguLit が送るのは検索語だけです。結果のサイトはすべて第三者のサイトです。',
    searching:(done, total) => total ? `${total} サイト中 ${done} サイトを検索済み…` : 'SearchGal に接続中…', finished:(total, n) => `${total} サイトを検索、${n} サイトで見つかりました`,
    nothing:'見つかりませんでした。表記を変えてみてください。中国語名・日本語名どちらでも検索できます。', count:n => `${n} 件`, download:'ダウンロード', open:'ページを開く', siteError:'このサイトは検索できませんでした：',
    started:name => `ダウンロードに追加しました：${name}`, opened:name => `Web ウィンドウで開きました：${name}`, failed:'完了できませんでした：',
    tags:{ NoReq:'ログイン不要', Login:'要ログイン', LoginPay:'有料', LoginRep:'返信で解放', SuDrive:'自前ストレージ', SplDrive:'速度制限あり', NoSplDrive:'速度制限なし', MixDrive:'ストレージ混在', BTmag:'BT・マグネット', magic:'プロキシが必要', OnlinePlay:'オンラインで遊ぶ' },
    errors:{ NETWORK:['SearchGal（{host}）につながりません','ネットワークとプロキシを確認してください。サービスが一時的に止まっていることもあります。しばらくしてから検索し直してください。'], CERT:['{host} の証明書が信頼できません','HTTPS 証明書が無効なため、検索語は送信していません。'],
      RESPONSE:['SearchGal から検索結果が返ってきませんでした','サービスのアドレスが変わった可能性があります（{host}）。'], INTERRUPTED:['SearchGal との接続が途中で切れました','切れる前に届いた結果だけを表示しています。'],
      TIMEOUT:['SearchGal の検索が 2 分以内に終わりませんでした','届いた結果だけを表示しています。'], STATUS:['SearchGal が検索を拒否しました（HTTP {status}）','サービス（{host}）が MeguLit からのリクエストを受け付けませんでした。'],
      403:'サービスの保護機能がリクエストを止めました。', 429:'検索が多すぎます。少し待ってから検索し直してください。', 500:'サービスでエラーが起きました。しばらくしてから検索し直してください。', OTHER:['検索を完了できませんでした',''] } }
};
export const aggregateWords = locale => WORDS[locale] || WORDS.zh;
const TONE = { NoReq:'good', NoSplDrive:'good', OnlinePlay:'good', magic:'warn', LoginPay:'warn', SplDrive:'warn' };
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
const element = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };

/* the whole-service failure in plain words: what happened, then what it means */
export function aggregateProblem(error, locale) {
  const w = aggregateWords(locale), [title, fix] = w.errors[error?.code] || w.errors.OTHER;
  const status = Number(error?.status) || 0, extra = error?.code === 'STATUS' ? w.errors[status] || (status >= 500 ? w.errors[500] : '') : '';
  return { title:fill(title, error || {}), fix:[fill(fix, error || {}), extra].filter(Boolean).join(' ') };
}

export function mountAggregate(pane, { api, locale, invoke, askConsent, onDownload, onBack }) {
  const w = aggregateWords(locale), call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  pane.classList.add('ag-pane');
  pane.innerHTML = `<div class="ag-top"><button type="button" class="secondary rg-compact ag-back" data-ag-back></button>
      <form class="ag-search" role="search"><input class="form-input" type="search" data-ag-query maxlength="100"><button class="rg-cta" data-ag-go></button></form></div>
    <p class="ag-credit" data-ag-credit></p><p class="ag-status" data-ag-status role="status" aria-live="polite"></p>
    <div data-ag-problem></div><div class="ag-groups" data-ag-groups></div>`;
  const $ = selector => pane.querySelector(selector), input = $('[data-ag-query]'), groups = $('[data-ag-groups]'), status = $('[data-ag-status]');
  $('[data-ag-back]').textContent = w.back; $('[data-ag-go]').textContent = w.go; input.placeholder = w.placeholder; input.setAttribute('aria-label', w.title);
  let project = 'https://github.com/Moe-Sakura/SearchGal', run = 0, cursor = null, found = 0;
  const credit = () => {
    const link = element('button', 'ag-link', 'SearchGal'); link.type = 'button'; link.dataset.agProject = '';
    link.onclick = () => openPage(project, 'SearchGal', status);
    $('[data-ag-credit]').replaceChildren(w.creditBefore, link, w.creditAfter);
  };
  credit();
  async function openPage(url, name, line) {
    try { await invoke('site_page_open', { url }); line.textContent = w.opened(name); }
    catch (e) { line.textContent = w.failed + (e?.message || e); }
  }
  async function choose(item, control, line) {
    if (!(await askConsent())) return;
    control.disabled = true;
    try {
      if (item.direct) { await call('aggregate_download', { url:item.url, locale }); line.textContent = w.started(item.name); await onDownload?.(); }
      else await openPage(item.url, item.name, line);
    } catch (e) { line.textContent = w.failed + (e?.message || e); }
    finally { control.disabled = false; }
  }
  function card(group) {
    const box = element('section', 'ag-group'), head = element('header', 'ag-head'), tags = element('span', 'ag-tags');
    box.dataset.result = group.error ? 'failed' : 'found'; box.dataset.site = group.name;
    for (const tag of group.tags) { const pill = element('span', 'ag-tag', w.tags[tag]); pill.dataset.tag = tag; pill.dataset.tone = TONE[tag] || 'plain'; tags.append(pill); }
    head.append(element('strong', 'ag-site', group.name));
    if (group.items.length) head.append(element('small', 'ag-count', w.count(group.items.length)));
    head.append(tags);
    box.append(head);
    const line = element('p', 'ag-line'); line.setAttribute('role', 'status');
    if (group.error) box.append(element('p', 'ag-site-error', w.siteError + group.error));
    if (group.items.length) {
      const list = element('ul', 'ag-items');
      for (const item of group.items) {
        const li = element('li'), b = element('button', 'ag-item');
        b.type = 'button'; b.dataset.direct = String(item.direct); b.title = item.url;
        b.append(element('span', 'ag-name', item.name), element('span', 'ag-action', item.direct ? w.download : w.open));
        b.onclick = () => choose(item, b, line);
        li.append(b); list.append(li);
      }
      box.append(list);
    }
    box.append(line);
    return box;
  }
  function problem(error) {
    const target = $('[data-ag-problem]');
    if (!error) { target.replaceChildren(); return; }
    const { title, fix } = aggregateProblem(error, locale), box = element('div', 'rg-problem ag-problem');
    box.append(element('strong', '', title)); if (fix) box.append(element('p', '', fix));
    target.replaceChildren(box);
  }
  async function search() {
    const query = input.value.trim(), mine = ++run;
    if (cursor) void call('aggregate_cancel', { cursor }).catch(() => {});
    cursor = null; found = 0; groups.replaceChildren(); problem(null);
    if (!query) { status.textContent = ''; return; }
    status.textContent = w.searching(0, 0);
    let page;
    try {
      page = await call('aggregate_search', { query });
      for (;;) {
        if (mine !== run || !pane.isConnected) return;
        cursor = page.cursor;
        if (page.project && page.project !== project) { project = page.project; credit(); }
        for (const group of page.groups || []) { groups.append(card(group)); if (group.items.length) found++; }
        status.textContent = !page.done ? w.searching(page.completed || 0, page.total || 0)
          : groups.childElementCount ? w.finished(page.total ?? groups.childElementCount, found) : page.error ? '' : w.nothing;
        if (page.done) { problem(page.error); return; }
        page = await call('aggregate_search', { cursor });
      }
    } catch (e) {
      if (mine !== run) return;
      cursor = null; status.textContent = ''; problem({ code:'OTHER' });
      $('[data-ag-problem] .ag-problem')?.append(element('p', '', String(e?.message || e)));
    }
  }
  $('.ag-search').onsubmit = event => { event.preventDefault(); void search(); };
  $('[data-ag-back]').onclick = () => onBack?.();
  return {
    focus:() => input.focus(),
    close:() => { ++run; if (cursor) void call('aggregate_cancel', { cursor }).catch(() => {}); cursor = null; }
  };
}
