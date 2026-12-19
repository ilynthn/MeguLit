// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 聚合搜索 (approved by the maintainer): the 外部网站 / NAS / 网盘 window searches every Galgame site SearchGal
   indexes at once. services/remote-games/searchgal.cjs talks to the service and groups the answer by site; this module only
   asks and draws. A result the site file index downloads (direct) joins the download queue; a work on a site MeguLit reads by rules opens as
   its folder in the game library; any other page opens in MeguLit's own window, never the system browser.
   2026-12-14 (owner: 超长的就做成抽屉形式; 一个框搜所有): the results are drawn by siteResults(), shared with the library's main
   search box (library-online.js): one card per site, ranked by how many results match the words; a card shows its first three
   results and keeps the rest in a drawer; sites that found nothing or failed fold into one line under the cards; a whole row
   is the button. aggregateSearch() runs one search at a time (a new one, or cancel(), stops the one before). */
import { compareResults, features } from './result-rank.js';
const WORDS = {
  zh:{ entry:'聚合搜索', entryHelp:'一次搜多个 Galgame 资源站', title:'聚合搜索', back:'返回', placeholder:'游戏名，中文名、日文名都可以', go:'搜索', clear:'清除',
    creditBefore:'搜索结果来自 ', creditAfter:'（开源项目，与 MeguLit 无关）。MeguLit 只把搜索词发给它，结果里的网站都是第三方网站。',
    emptyTitle:'一次搜遍 Galgame 资源站', emptyText:'中文名、日文名、简称都可以。能直接下载的结果带下载标记，其余的在 MeguLit 里打开。', recent:'最近搜过', clearRecent:'清除记录', sitesLink:'看常用下载站',
    searching:(done, total) => total ? `正在搜 ${done} / ${total} 个站…` : '正在连接 SearchGal…', finished:(total, n) => `搜了 ${total} 个站，${n} 个站有结果`,
    nothing:'没有找到。换个写法试试，中文名、日文名都可以。', count:n => `${n} 条`, download:'下载', open:'打开网页', siteError:'这个站这次没搜成：',
    more:n => `展开其余 ${n} 条`, less:'收起', quiet:(empty, failed) => [empty ? `${empty} 个站没有结果` : '', failed ? `${failed} 个站出错` : ''].filter(Boolean).join(' · '), noResult:'没有结果',
    started:name => `已加入下载：${name}`, reading:name => `正在读取下载源：${name}…`, account:'这个下载源的网盘要登录才能下载，MeguLit 没法在后台替你下，换一个下载源试试', empty:'这部作品在这个站上还没有资源', siteDown:host => `连不上 ${host}：这个下载站现在打不开，过一会儿再试或换一个下载源`, opened:name => `已在 MeguLit 窗口中打开：${name}`, failed:'没能完成：',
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
    started:name => `Added to downloads: ${name}`, reading:name => `Reading the download source: ${name}…`, account:'This source\'s file host needs an account, so MeguLit cannot download it in the background. Try another source', empty:'This site has no files for this work yet', siteDown:host => `Cannot reach ${host}. The download site is not responding; try again later or pick another source`, opened:name => `Opened in a MeguLit window: ${name}`, failed:'Could not finish: ',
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
    started:name => `ダウンロードに追加しました：${name}`, reading:name => `ダウンロード元を読み込んでいます：${name}…`, account:'このダウンロード元のストレージはログインが必要なため、MeguLit はバックグラウンドでダウンロードできません。別のダウンロード元を試してください', empty:'このサイトにはまだこの作品のファイルがありません', siteDown:host => `${host} に接続できません。ダウンロードサイトが応答していません。しばらくしてから試すか、別のダウンロード元を選んでください`, opened:name => `MeguLit のウィンドウで開きました：${name}`, failed:'完了できませんでした：',
    tagSep:'、', tags:{ NoReq:'ログイン不要', Login:'要ログイン', LoginPay:'有料', LoginRep:'返信で解放', SuDrive:'自前ストレージ', SplDrive:'速度制限あり', NoSplDrive:'速度制限なし', MixDrive:'ストレージ混在', BTmag:'BT・マグネット', magic:'プロキシが必要', OnlinePlay:'オンラインで遊ぶ' },
    errors:{ NETWORK:['SearchGal（{host}）につながりません','ネットワークとプロキシを確認してください。サービスが一時的に止まっていることもあります。しばらくしてから検索し直してください。'], CERT:['{host} の証明書が信頼できません','HTTPS 証明書が無効なため、検索語は送信していません。'],
      RESPONSE:['SearchGal から検索結果が返ってきませんでした','サービスのアドレスが変わった可能性があります（{host}）。'], INTERRUPTED:['SearchGal との接続が途中で切れました','切れる前に届いた結果だけを表示しています。'],
      TIMEOUT:['SearchGal の検索が 2 分以内に終わりませんでした','届いた結果だけを表示しています。'], STATUS:['SearchGal が検索を拒否しました（HTTP {status}）','サービス（{host}）が MeguLit からのリクエストを受け付けませんでした。'],
      403:'サービスの保護機能がリクエストを止めました。', 429:'検索が多すぎます。少し待ってから検索し直してください。', 500:'サービスでエラーが起きました。しばらくしてから検索し直してください。', OTHER:['検索を完了できませんでした',''] } }
};
export const aggregateWords = locale => WORDS[locale] || WORDS.zh;
/* 2026-12-18 在线结果按作品分开，每条下载源带生肉熟肉、年份、平台、版本（services/remote-games/release-name.cjs 读出来的） */
const WORK_WORDS = {
  zh:{ files:n => `${n} 个文件`, sources:n => `${n} 个下载源`, others:n => `其他 ${n} 部作品`, language:{ translated:'熟肉', raw:'生肉' }, editions:{ パッケージ版:'盒装版', 廉価版:'廉价版' } },
  en:{ files:n => `${n} files`, sources:n => n === 1 ? '1 source' : `${n} sources`, others:n => `${n} other ${n === 1 ? 'work' : 'works'}`, language:{ translated:'Translated', raw:'Japanese' },
    editions:{ 初回限定版:'First limited', 初回版:'First press', 通常版:'Regular', 限定版:'Limited', 豪华版:'Deluxe', 完全版:'Complete', 廉価版:'Budget', DL版:'Download', パッケージ版:'Boxed',
      体验版:'Trial', 硬盘版:'Pre-installed', 免安装版:'No install', 重制版:'Remaster', 修正版:'Patched', 最终版:'Final', 官中:'Official Chinese', 原版:'Original release', 镜像:'Disc image', 补丁:'Patch', 全CG存档:'Full CG save' } },
  ja:{ files:n => `${n} ファイル`, sources:n => `ダウンロード元 ${n} 件`, others:n => `ほかの作品 ${n} 件`, language:{ translated:'中国語訳', raw:'日本語版' },
    editions:{ 豪华版:'豪華版', 体验版:'体験版', 硬盘版:'インストール済み', 免安装版:'インストール不要', 重制版:'リマスター', 修正版:'修正版', 最终版:'最終版', 官中:'公式中国語版', 原版:'オリジナル版', 镜像:'ディスクイメージ', 补丁:'パッチ', 全CG存档:'CG 全開放セーブ' } }
};
const SOURCES_SHOWN = 4;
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
/* a result a click downloads (a file, a library entry, or a work on a site MeguLit reads by rules) */
export const fetchable = item => !!(item?.direct || item?.libraryId || item?.fetch);
export async function openResult(item, { api, locale, askConsent, onDownload, onBrowse, line, translated }) {
  const w = aggregateWords(locale), say = text => { if (line) line.textContent = text; };
  if (!(await askConsent())) return;
  try {
    if (item.libraryId) { const job = await api('remote_game_library', { operation:'download', libraryId:item.libraryId, path:item.path, cover:item.cover || undefined, work:item.title || item.name || undefined }); say(w.started(item.name)); await onDownload?.(job); }
    else if (item.direct) { const started = await api('remote_game_library', { operation:'aggregate_download', url:item.url, locale }); say(w.started(item.name)); await onDownload?.(started?.job); }
    /* a work page on a site read by rules (2026-12-19 店主：点了就在后台直接下载，不露网页): the service picks the resource and queues it */
    else if (item.fetch) {
      say(w.reading(item.name));
      try {
        const started = await api('remote_game_library', { operation:'aggregate_fetch', url:item.url, locale, work:item.release?.title || item.name,
          translated:typeof translated === 'boolean' ? translated : item.release?.language === 'translated' });
        say(w.started(item.name)); await onDownload?.(started?.job);
      } catch (e) { const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1]; if (code === 'ACCOUNT' || code === 'EMPTY') { say(code === 'ACCOUNT' ? w.account : w.empty); return; }
        /* the site itself did not answer: name it, never 「服务器」 (that reads as MeguLit's own) */
        if (['NETWORK', 'PROXY', 'TIMEOUT'].includes(code)) { say(w.siteDown(new URL(item.url).hostname)); return; } throw e; }
    }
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
/* the same folding as services/remote-games/release-name.cjs fold, so the words compare with the keys it gives each result */
const fold = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s\u3000・·～〜~\-_:：;；!！?？'"`’“”.,，。、+＋&＆*＊☆★♪【】[\]()（）「」『』/／|｜]/g, '');
const rank = (group, words) => { const key = fold(words); return group.items.reduce((score, item) => score + (key && fold(item.name).includes(key) ? 3 : 1), 0); };

/* The result cards, shared by the window's 聚合搜索 and the library's main search box. add(groups) as batches arrive, reset()
   for a new search; the cards re-rank as results come in, drawers that are open stay open. */
export function siteResults(host, { locale, query, onChoose, preview, byWork = false, limit = 3, popularity }) {
  const w = aggregateWords(locale), ww = WORK_WORDS[locale] || WORK_WORDS.zh, groups = [], open = new Set(), lines = new Map(), shown = new Set();
  /* 人气 per work name, asked once per name (popularity(names) answers { name: votes }); the blocks re-rank when it comes */
  const votes = new Map(), asked = new Set();
  function askVotes(works) {
    const names = works.map(work => work.title).filter(name => !asked.has(name)).slice(0, 100);
    if (!popularity || !names.length) return;
    names.forEach(name => asked.add(name));
    Promise.resolve(popularity(names)).then(found => {
      const known = Object.entries(found || {}).filter(([name, n]) => asked.has(name) && Number.isFinite(n));
      known.forEach(([name, n]) => votes.set(name, n));
      if (known.length) paint();
    }).catch(() => { /* ranked by the words and the sources alone */ });
  }
  host.classList.add('ag-results');
  host.toggleAttribute('data-ag-by-work', byWork);
  host.innerHTML = '<div class="ag-groups" data-ag-groups></div><details class="ag-quiet" data-ag-quiet hidden><summary></summary><ul></ul></details>';
  const grid = host.querySelector('[data-ag-groups]'), quiet = host.querySelector('[data-ag-quiet]');
  function tagsOf(group) {
    const tags = element('span', 'ag-tags');
    for (const tag of group.tags || []) { if (!w.tags[tag] || TONE[tag] === 'good' || UNSAID.has(tag)) continue; if (tags.firstChild) tags.append(element('span', 'ag-tag-sep', w.tagSep)); const pill = element('span', 'ag-tag', w.tags[tag]); pill.dataset.tag = tag; pill.dataset.tone = TONE[tag] || 'plain'; tags.append(pill); }
    return tags;
  }
  /* a whole row is the button: a file joins the download queue, a page opens inside MeguLit. Only a download gets a mark;
     nothing here points out of MeguLit (2026-12-18 店主：去掉外部跳转按钮). */
  function choose(b, item, line) { b.onclick = async () => { b.disabled = true; try { await onChoose(item, line); } finally { b.disabled = false; } }; }
  function downloadMark(item) {
    if (!fetchable(item)) return [];
    const mark = element('span', 'ag-action'); mark.innerHTML = icon(ICONS.download); mark.setAttribute('aria-label', w.download);
    return [mark];
  }
  function row(item, line) {
    const li = element('li'), b = element('button', 'ag-item');
    b.type = 'button'; b.dataset.direct = String(fetchable(item)); b.title = item.name;
    if (preview) b.append(preview(item));
    b.append(element('span', 'ag-name', item.name), ...downloadMark(item));
    choose(b, item, line);
    li.append(b); return li;
  }
  /* one download source of a work: the clean name (and who translated it) on one line, its labels under it, the site on the
     right; the file's full name shows on hover */
  function labelsOf(release) {
    const box = element('span', 'ag-labels'), add = (kind, text) => { const tag = element('span', 'ag-label ag-src-tag', text); tag.dataset.kind = kind; box.append(tag); };
    if (!release) return box;
    if (release.language) { add('language', ww.language[release.language]); box.lastChild.dataset.language = release.language; }
    if (release.year) add('year', String(release.year));
    for (const platform of release.platforms || []) add('platform', platform);
    for (const edition of release.editions || []) add('edition', ww.editions[edition] || edition);
    if (release.version) add('version', release.version);
    return box;
  }
  const cleanName = item => [item.release?.title || item.title || item.name, item.release?.group].filter(Boolean).join(' · ');
  /* files: how many files of one site read the same (the row stands for them all); raw: an extra one of those, named by its file */
  function sourceRow(item, site, line, { files = [], raw = false } = {}) {
    const li = element('li'), b = element('button', 'ag-item ag-source'), release = item.release;
    b.type = 'button'; b.dataset.direct = String(fetchable(item)); b.title = files.length > 1 ? files.map(f => f.name).join('\n') : item.name;
    const main = element('span', 'ag-source-main'), labels = labelsOf(release);
    if (files.length > 1) { const count = element('span', 'ag-label ag-src-tag', ww.files(files.length)); count.dataset.kind = 'files'; labels.append(count); b.dataset.files = String(files.length); }
    main.append(element('span', 'ag-name ag-src-name', raw ? item.name : cleanName(item)), labels);
    const where = element('span', 'ag-source-site');
    where.append(element('span', 'ag-site ag-src-site', site.name), tagsOf(site));
    b.append(main, where, ...downloadMark(item));
    choose(b, item, line);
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
  /* 2026-12-18 店主：游戏在线结果按作品分开，同系列的不同作品各占一块，块里是这部作品的下载源。Every site's results are put
     together by work: two results are the same work when they share a name or alias (release keys) or a VNDB number. A block
     always has room for SOURCES_SHOWN sources, so every block is the same height; the rest open with 展开. */
  function worksOf(found) {
    const entries = [], parent = [], owner = new Map();
    const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    for (const site of found) for (const item of site.items) {
      const index = entries.push({ item, site }) - 1, release = item.release;
      parent.push(index);
      const keys = [...(release?.keys?.length ? release.keys : [fold(item.title || item.name)]), ...(release?.vndb ? ['vndb:' + release.vndb] : [])];
      for (const key of keys) {
        if (!key) continue;
        if (owner.has(key)) parent[root(index)] = root(owner.get(key)); else owner.set(key, index);
      }
    }
    const byRoot = new Map();
    for (let i = 0; i < entries.length; i++) { const r = root(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(entries[i]); }
    const key = fold(query());
    return [...byRoot.values()].map((list, order) => {
      const keys = new Set(list.flatMap(e => e.item.release?.keys || [fold(e.item.title || e.item.name)]));
      /* the work's name: one of the names its sources go by (命运石之门／Steins;Gate 0 is two), the one nearest the search words,
         then the one most sources use, then the shorter; of the spellings of that name, the most used */
      const byName = new Map();
      for (const e of list) for (const name of e.item.release?.names || [e.item.title || e.item.name]) {
        const k = fold(name); if (!k) continue;
        const entry = byName.get(k) || byName.set(k, { n:0, spellings:new Map() }).get(k);
        entry.n++; entry.spellings.set(name, (entry.spellings.get(name) || 0) + 1);
      }
      const near = k => !key ? 0 : k === key ? 2 : k.includes(key) ? 1 : 0;
      const [, best] = [...byName].sort(([a, x], [b, y]) => near(b) - near(a) || y.n - x.n || a.length - b.length)[0] || [];
      const title = best ? [...best.spellings].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0] : (list[0].item.title || list[0].item.name);
      const match = !key ? 1 : keys.has(key) ? 2 : [...keys].some(k => k.includes(key)) ? 1 : 0;
      /* files you can download here first, then by site order */
      const sources = list.slice().sort((a, b) => Number(fetchable(b.item)) - Number(fetchable(a.item)) || a.site.order - b.site.order);
      const cover = list.find(e => /^data:image\//.test(e.item.cover || ''))?.item.cover || list.find(e => e.item.cover)?.item.cover;
      /* 热度: how many sites carry it; 人气: its VNDB ratings; their weight against the words is web/result-rank.js's */
      const names = [title, ...list.flatMap(e => e.item.release?.names || [e.item.title || e.item.name]), ...keys];
      const rank = { features:features(names, query(), fold), votes:votes.get(title), sources:new Set(list.map(e => e.site.name)).size, order };
      return { key:[...keys].sort()[0] || title, title, match, sources, cover, order, rank };
    }).sort((a, b) => compareResults(a.rank, b.rank));
  }
  function workBlock(work) {
    const box = element('section', 'ag-work lo-game'), head = element('header', 'ag-work-head lo-title'), name = element('span', 'ag-work-name lo-name');
    const line = element('p', 'ag-line'); line.setAttribute('role', 'status'); line.textContent = lines.get(work.key) || '';
    new MutationObserver(() => lines.set(work.key, line.textContent)).observe(line, { childList:true, characterData:true, subtree:true });
    box.dataset.work = work.title; box.dataset.match = String(work.match);
    if (!shown.has(work.key)) { shown.add(work.key); box.classList.add('ag-new'); }
    name.append(element('strong', '', work.title), element('small', '', ww.sources(work.sources.length)));
    head.append(...(preview ? [preview({ title:work.title, name:work.title, cover:work.cover })] : []), name);
    /* files of one site that read exactly the same (name, translator, labels) are one row saying how many; the four rows go to
       different sources or editions, and the files the row stands for are listed by their own names when the block opens */
    const same = new Map();
    for (const source of work.sources) {
      const r = source.item.release, sign = [source.site.name, cleanName(source.item), r?.language, r?.year, ...(r?.platforms || []), ...(r?.editions || []), r?.version].join('\n');
      (same.get(sign) || same.set(sign, []).get(sign)).push(source);
    }
    const rows = [...same.values()].map(list => ({ ...list[0], files:list.map(e => e.item) }));
    const extra = [...same.values()].flatMap(list => list.slice(1).map(source => ({ ...source, raw:true })));
    const first = element('ul', 'ag-items ag-sources lo-slots'), rest = [...rows.slice(SOURCES_SHOWN), ...extra];
    first.append(...rows.slice(0, SOURCES_SHOWN).map(({ item, site, files }) => sourceRow(item, site, line, { files })));
    /* fewer sources than the block holds: keep the room, so the blocks line up */
    for (let n = rows.length; n < SOURCES_SHOWN; n++) { const slot = element('li', 'ag-slot'); slot.setAttribute('aria-hidden', 'true'); first.append(slot); }
    box.append(head, first);
    const more = element('button', 'ag-more');
    more.type = 'button';
    if (rest.length) {
      const drawer = element('div', 'ag-drawer'), inner = element('ul', 'ag-items ag-sources lo-rest');
      inner.append(...rest.map(({ item, site, files, raw }) => sourceRow(item, site, line, { files, raw }))); drawer.append(inner); box.append(drawer);
      more.dataset.agMore = '';
      const set = state => {
        drawer.toggleAttribute('data-open', state); drawer.inert = !state; box.toggleAttribute('data-expanded', state); more.setAttribute('aria-expanded', String(state));
        more.innerHTML = `<span>${state ? w.less : w.more(rest.length)}</span>${icon(ICONS.chevron)}`;
        if (state) open.add(work.key); else open.delete(work.key);
      };
      set(open.has(work.key));
      more.onclick = () => set(!drawer.hasAttribute('data-open'));
    } else { /* nothing more: the row keeps its room, so the blocks stay the same height */ more.disabled = true; more.dataset.empty = ''; more.setAttribute('aria-hidden', 'true'); more.tabIndex = -1; }
    box.append(more, line);
    return box;
  }
  function paintWorks(found) {
    const works = worksOf(found), related = works.filter(work => work.match);
    askVotes(related.length ? related : works);
    /* works that do not hold the words wait in one fold under the rest (when nothing holds them, every work shows) */
    const main = related.length ? related : works, others = related.length ? works.filter(work => !work.match) : [];
    const blocks = element('div', 'ag-works'); blocks.append(...main.map(workBlock));
    const parts = [blocks];
    if (others.length) {
      const drawer = element('details', 'ag-other-works'), summary = element('summary');
      drawer.open = open.has('other-works');
      summary.innerHTML = `<span>${ww.others(others.length)}</span>${icon(ICONS.chevron)}`;
      const more = element('div', 'ag-works'); more.append(...others.map(workBlock));
      drawer.append(summary, more);
      drawer.addEventListener('toggle', () => { if (drawer.open) open.add('other-works'); else open.delete('other-works'); });
      parts.push(drawer);
    }
    grid.replaceChildren(...parts);
  }
  function paint() {
    const words = query(), found = groups.filter(g => g.items.length), silent = groups.filter(g => !g.items.length);
    if (byWork) paintWorks(found);
    else {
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
    reset() { groups.length = 0; open.clear(); lines.clear(); shown.clear(); votes.clear(); asked.clear(); paint(); },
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
