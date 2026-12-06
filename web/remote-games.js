// SPDX-License-Identifier: GPL-3.0-or-later
import { openConnections, connectionForm, connectionWords, connectionError, connectionFix, httpConsentButton, protocolIcon, protocolName, protocolBlurb, protocols } from './remote-connections.js';
const labels = {
  zh:{ settings:'我的书库与网盘', manage:'管理连接', search:'搜索', query:'搜索当前目录及子目录', up:'上一级', more:'继续浏览', download:'下载', location:'下载到', change:'更改', empty:'此目录没有条目', noMatch:'没有找到匹配的游戏', noSource:'添加自己的网盘或 NAS 后即可浏览', close:'关闭', loading:'正在读取…', folder:'文件夹', archive:'压缩包', program:'程序', file:'文件', pause:'暂停', resume:'继续', dismiss:'移除任务', queued:'排队中', checking:'正在检查文件与空间', downloading:'下载中', extracting:'正在解压', importing:'正在识别', paused:'已暂停', done:'下载完成，已加入游戏库', unrecognized:'已保存，未找到可识别的游戏程序', error:'下载失败', space:'磁盘空间不足', changed:'远端文件已变更，请重试', format:'无法读取此目录或压缩包格式', limit:'条目过多，请选择更小的目录', destination:'请选择本地磁盘上的文件夹', missing:'找不到文件或连接', size:'无法确定文件大小', path:'包含无法安全保存的文件名', expired:'目录已过期，请重新搜索', emptyGame:'这个文件夹里没有文件',
    kicker:'游戏库', lede:'从自己的 NAS、网盘或共享文件夹下载游戏，下载完会自动解压并加入游戏库', sources:'连接', add:'添加连接', emptyTitle:'还没有连接', emptyText:'连上放游戏的 NAS、自建网盘或共享文件夹，就能在这里浏览，一键下载入库。', supports:'支持的类型', crumbs:'路径', folderOffer:'这个文件夹里有游戏程序（.exe）', downloadFolder:'下载整个文件夹', retry:'重试', jobs:'下载', jobsHint:'下载完成后会自动解压并加入游戏库', cancel:'取消', remove:'移除', ok:'已连接', bad:'连接失败', busy:'正在连接', idle:'未打开', added:'已加入游戏库：', results:'搜索结果' },
  en:{ settings:'My book servers and storage', manage:'Manage connections', search:'Search', query:'Search this folder and its subfolders', up:'Up', more:'Load more', download:'Download', location:'Download to', change:'Change', empty:'This folder is empty', noMatch:'No matching games', noSource:'Add your storage or NAS to browse its files', close:'Close', loading:'Loading…', folder:'Folder', archive:'Archive', program:'Program', file:'File', pause:'Pause', resume:'Resume', dismiss:'Dismiss transfer', queued:'Queued', checking:'Checking files and disk space', downloading:'Downloading', extracting:'Extracting', importing:'Identifying game', paused:'Paused', done:'Downloaded and added to the library', unrecognized:'Saved. No game program was identified', error:'Download failed', space:'Not enough disk space', changed:'The remote file changed. Retry the download', format:'Unsupported directory or archive format', limit:'Too many entries. Choose a smaller folder', destination:'Choose a folder on a local disk', missing:'File or connection not found', size:'Could not determine the file size', path:'A filename cannot be saved safely', expired:'Listing expired. Search again', emptyGame:'This folder contains no files',
    kicker:'Library', lede:'Download games from your own NAS, drive or shared folder. Finished downloads are extracted and added to the library', sources:'Connections', add:'Add connection', emptyTitle:'No connections yet', emptyText:'Connect the NAS, self-hosted drive or shared folder that holds your games, then browse it here and download with one click.', supports:'Supported types', crumbs:'Path', folderOffer:'This folder contains a game program (.exe)', downloadFolder:'Download the whole folder', retry:'Retry', jobs:'Downloads', jobsHint:'Finished downloads are extracted and added to the library', cancel:'Cancel', remove:'Remove', ok:'Connected', bad:'Connection failed', busy:'Connecting', idle:'Not opened', added:'Added to the library: ', results:'Search results' },
  ja:{ settings:'自分の書庫とストレージ', manage:'接続を管理', search:'検索', query:'このフォルダー以下を検索', up:'上の階層へ', more:'続きを表示', download:'ダウンロード', location:'保存先', change:'変更', empty:'このフォルダーは空です', noMatch:'該当するゲームはありません', noSource:'ストレージまたは NAS を追加するとファイルを閲覧できます', close:'閉じる', loading:'読み込み中…', folder:'フォルダー', archive:'圧縮ファイル', program:'プログラム', file:'ファイル', pause:'一時停止', resume:'再開', dismiss:'タスクを削除', queued:'待機中', checking:'ファイルと空き容量を確認中', downloading:'ダウンロード中', extracting:'展開中', importing:'ゲームを識別中', paused:'一時停止中', done:'ダウンロード完了、ライブラリに追加しました', unrecognized:'保存しました。ゲームの実行ファイルは見つかりませんでした', error:'ダウンロード失敗', space:'空き容量が不足しています', changed:'リモートファイルが変更されました。再試行してください', format:'未対応の一覧または圧縮形式です', limit:'項目が多すぎます。小さいフォルダーを選択してください', destination:'ローカルディスクのフォルダーを選択してください', missing:'ファイルまたは接続が見つかりません', size:'ファイルサイズを取得できません', path:'安全に保存できないファイル名があります', expired:'一覧の有効期限が切れました。検索し直してください', emptyGame:'フォルダーにファイルがありません',
    kicker:'ライブラリ', lede:'自分の NAS やストレージ、共有フォルダーからゲームをダウンロード。完了すると自動で展開してライブラリに追加します', sources:'接続', add:'接続を追加', emptyTitle:'接続がまだありません', emptyText:'ゲームを置いている NAS、自前ストレージ、共有フォルダーをつなぐと、ここで閲覧してワンクリックで取り込めます。', supports:'対応している種類', crumbs:'パス', folderOffer:'このフォルダーにはゲームの実行ファイル（.exe）があります', downloadFolder:'フォルダーごとダウンロード', retry:'再試行', jobs:'ダウンロード', jobsHint:'完了すると自動で展開してライブラリに追加します', cancel:'キャンセル', remove:'削除', ok:'接続済み', bad:'接続失敗', busy:'接続中', idle:'未接続', added:'ライブラリに追加しました：', results:'検索結果' }
};
export const remoteSettingsTitle = locale => (labels[locale] || labels.zh).settings;
const glyph = (d, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const shapes = {
  folder:'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  archive:'M5.5 3.5h13v17h-13zM12 3.5v2M12 7.5v2M12 11.5v2M10.5 15h3v2.5h-3z',
  program:'M3.5 5h17v14h-17zM3.5 9h17M6.5 7h.01M9 7h.01',
  file:'M6.5 3h7.5l4 4v14h-11.5zM14 3v4h4',
  download:'M12 4v10.5M7.5 10 12 14.5 16.5 10M5 19.5h14',
  done:'M5 12.5l4.5 4.5L19 7.5',
  plus:'M12 5v14M5 12h14',
  chevron:'M9.5 6l6 6-6 6',
  open:'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM12 11v5M9.5 13.5h5'
};

function button(text, click, style = 'secondary') {
  const b = document.createElement('button'); b.type = 'button'; b.className = style; b.textContent = text; b.onclick = click; return b;
}
function sizeLabel(bytes, locale) {
  const n = (value, digits) => value.toLocaleString(locale, { maximumFractionDigits:digits });
  return bytes < 1024 ** 2 ? Math.ceil(bytes / 1024) + ' KiB' : bytes < 1024 ** 3 ? n(bytes / 1024 ** 2, 1) + ' MiB' : n(bytes / 1024 ** 3, 2) + ' GiB';
}
const dateLabel = (ms, locale) => new Date(ms).toLocaleDateString({ zh:'zh-CN', ja:'ja-JP', en:'en-US' }[locale] || locale, { year:'numeric', month:'2-digit', day:'2-digit' });
const ACTIVE = ['queued','checking','downloading','extracting'];

export async function openRemoteGames({ api, invoke, locale }) {
  const t = labels[locale] || labels.zh, c = connectionWords(locale);
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  const d = document.createElement('dialog');
  d.className = 'remote-games-dialog'; d.setAttribute('aria-label',c.games);
  const kinds = Object.keys(protocols.games).map(p => `<li><button type="button" class="rg-kind" data-kind-start="${p}"><span class="rc-type-icon">${protocolIcon(p)}</span>
    <span><strong>${protocolName('games',p,locale)}</strong><small>${protocolBlurb(p,locale)}</small></span></button></li>`).join('');
  d.innerHTML = `<header class="rg-head"><span class="rg-kicker">${t.kicker}</span><h2>${c.games}</h2><p>${t.lede}</p></header>
    <div class="rg-body"><aside class="rg-side"><span class="rg-label">${t.sources}</span><div class="rg-sources" data-sources></div>
      <button type="button" class="rg-add" data-add>${glyph(shapes.plus,16)}<span>${t.add}</span></button><button type="button" class="rg-manage" data-manage>${t.manage}</button></aside>
    <section class="rg-main">
      <div class="rg-pane rg-empty" data-pane="empty"><span class="rg-empty-mark">${protocolIcon('alist')}</span><h3>${t.emptyTitle}</h3><p>${t.emptyText}</p>
        <span class="rg-label">${t.supports}</span><ul class="rg-kinds">${kinds}</ul><button type="button" class="rg-cta" data-start>${t.add}</button></div>
      <div class="rg-pane rg-adding" data-pane="add"><h3>${t.add}</h3></div>
      <div class="rg-pane rg-browse" data-pane="browse"><div class="rg-bar"><nav class="rg-crumbs" data-path aria-label="${t.crumbs}"></nav>
        <form class="rg-search" role="search"><input class="form-input" type="search" placeholder="${t.query}" aria-label="${t.query}"><button class="secondary">${t.search}</button></form></div>
        <div class="rg-offer" data-folder-offer hidden>${glyph(shapes.program)}<span>${t.folderOffer}</span><button type="button" data-folder-download class="secondary rg-compact">${t.downloadFolder}</button></div>
        <div data-notice role="status"></div><ul class="remote-entries"></ul><button type="button" data-more class="secondary rg-more" hidden>${t.more}</button></div>
    </section></div>
    <section class="rg-jobs" hidden><header><strong>${t.jobs}</strong><small data-jobs-note aria-live="polite">${t.jobsHint}</small></header><div data-jobs></div></section>
    <footer class="rg-foot"><button type="button" class="rg-dest" data-change><span class="rg-dest-icon">${glyph(shapes.open,20)}</span>
      <span class="rg-dest-text"><small>${t.location}</small><strong data-destination></strong></span><span class="rg-dest-action">${t.change}</span></button>
      <button type="button" data-close class="secondary">${t.close}</button></footer>`;
  const $ = selector => d.querySelector(selector), query = $('input[type=search]');
  const notice = $('[data-notice]'), rows = $('.remote-entries'), more = $('[data-more]'), sourceList = $('[data-sources]');
  let folder = '/', cursor = null, view = 0, timer, poll = 0, current = '', libraries = [], mode = '';
  const health = new Map(), seen = new Map();
  const reason = e => {
    const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1];
    return ({ SPACE:t.space, CHANGED:t.changed, FORMAT:t.format, LIMIT:t.limit, DESTINATION:t.destination, MISSING:t.missing,
      PATH:t.path, SIZE:t.size, EXPIRED:t.expired, EMPTY:t.emptyGame, TRANSFER:t.error })[code] || connectionError(e,c);
  };
  function setMode(next, protocol) {
    mode = next; d.dataset.mode = next;
    for (const pane of d.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== next;
    $('.rg-side').hidden = !libraries.length; $('.rg-body').toggleAttribute('data-no-side', !libraries.length);
    const pane = $('[data-pane=add]');
    pane.querySelector('form')?.remove();
    if (next === 'add') {
      pane.append(connectionForm('games', { api, locale, protocol, cancelLabel:t.cancel,
        onCancel:() => setMode(libraries.length ? 'browse' : 'empty'), onSaved:saved => sources(saved?.id) }));
      pane.querySelector('.rc-actions [type=submit]')?.classList.replace('primary', 'rg-cta');
      pane.querySelector('[name=address]').focus();
    }
    renderSources();
  }
  function renderSources() {
    sourceList.replaceChildren(...libraries.map(s => {
      const b = document.createElement('button'), state = health.get(s.id) || 'idle';
      b.type = 'button'; b.className = 'rg-source'; b.dataset.source = s.id; b.dataset.state = state;
      b.setAttribute('aria-pressed', String(mode === 'browse' && s.id === current));
      b.innerHTML = `<span class="rc-type-icon">${protocolIcon(s.protocol)}</span><span class="rg-source-text"><strong></strong><small><i class="rg-dot"></i></small></span>`;
      b.querySelector('strong').textContent = s.name;
      b.querySelector('small').append(protocolName('games',s.protocol,locale) + (state === 'idle' ? '' : ' · ' + t[state]));
      b.onclick = () => { current = s.id; setMode('browse'); void go('/'); };
      return b;
    }));
  }
  function setHealth(id, state) { health.set(id, state); renderSources(); }
  async function offerConsent(target,libraryId,retry) {
    try {
      const { origin } = await call('http_origin',{ libraryId });
      if (!target.isConnected || !d.open) return;
      target.append(httpConsentButton(locale, origin, async approvedOrigin => {
        await call('allow_http',{ libraryId,origin:approvedOrigin }); await retry();
      }, e => { problem(e); }));
    } catch (e) { if (d.open) problem(e); }
  }
  function problem(e, retry) {
    const box = document.createElement('div'), title = document.createElement('strong'), fix = document.createElement('p'), actions = document.createElement('div');
    box.className = 'rg-problem'; actions.className = 'rg-problem-actions';
    title.textContent = reason(e); fix.textContent = connectionFix(e,c); fix.hidden = !fix.textContent;
    if (retry) actions.append(button(t.retry, retry));
    box.append(title, fix, actions); notice.replaceChildren(box);
    return actions;
  }
  const say = text => { notice.textContent = text; };
  function renderJobs(state) {
    $('[data-destination]').textContent = state.destination;
    $('.rg-jobs').hidden = !state.jobs.length;
    const jobs = state.jobs.map(j => {
      const active = ACTIVE.includes(j.status), finished = ['done','unrecognized'].includes(j.status);
      if (j.status === 'done' && seen.has(j.id) && seen.get(j.id) !== 'done') $('[data-jobs-note]').textContent = t.added + j.name;
      seen.set(j.id, j.status);
      const row = document.createElement('article'), mark = document.createElement('span'), body = document.createElement('div');
      const title = document.createElement('strong'), line = document.createElement('p');
      row.className = 'rg-job'; row.dataset.status = j.status; mark.className = 'rg-icon';
      mark.innerHTML = glyph(j.status === 'done' ? shapes.done : shapes.archive);
      title.textContent = j.name;
      line.textContent = (j.reason ? reason(j.reason) : t[j.status]) + (j.directory ? ' · ' + j.directory : '');
      const head = document.createElement('div'); head.className = 'rg-job-head'; head.append(title,line); body.append(head);
      if (j.total && !finished) {
        const bar = document.createElement('progress'), meta = document.createElement('small');
        bar.max = j.total; bar.value = j.received; bar.setAttribute('aria-label',j.name);
        meta.textContent = sizeLabel(j.received,locale) + ' / ' + sizeLabel(j.total,locale) + ' · ' + Math.floor(j.received / j.total * 100) + '%';
        line.append(document.createTextNode(' · '), meta); body.append(bar);
      }
      const actions = document.createElement('div'); actions.className = 'rg-job-actions';
      if (j.reason === 'HOSTED_INSECURE') void offerConsent(actions,j.libraryId,async () => { await call('resume',{ id:j.id }); await updateJobs(); });
      /* extraction can be cancelled (unpack takes the abort signal) but not paused: resuming would extract from the start */
      const ops = j.status === 'extracting' ? ['cancel'] : active ? ['pause','cancel'] : ['paused','error'].includes(j.status) ? ['resume','cancel'] : j.status === 'importing' ? [] : ['remove'];
      for (const op of ops) {
        actions.append(button(t[op], async event => {
          event.currentTarget.disabled = true;
          try {
            /* cancel = the existing pause, then dismiss (dismiss only takes a stopped job) */
            if (op === 'cancel' && active) await call('pause',{ id:j.id });
            await call(op === 'cancel' || op === 'remove' ? 'dismiss' : op,{ id:j.id }); await updateJobs();
          } catch (e) { say(reason(e)); }
        }, op === 'cancel' || op === 'remove' ? 'secondary rg-compact rg-quiet' : 'secondary rg-compact'));
      }
      row.append(mark, body, actions); return row;
    });
    $('[data-jobs]').replaceChildren(...jobs);
  }
  async function updateJobs() {
    const ticket = ++poll; clearTimeout(timer);
    const state = await call('state');
    if (!d.open || ticket !== poll) return;
    renderJobs(state);
    if (state.jobs.some(j => [...ACTIVE,'importing'].includes(j.status))) {
      timer = setTimeout(() => updateJobs().catch(e => { say(reason(e)); }),700);
    }
  }
  function crumbs() {
    const nav = $('[data-path]'), parts = folder.split('/').filter(Boolean), source = libraries.find(s => s.id === current);
    const items = [['/', source?.name || '/'], ...parts.map((name, i) => ['/' + parts.slice(0, i + 1).join('/'), name])];
    nav.replaceChildren(...items.flatMap(([path, name], i) => {
      const last = i === items.length - 1 && !query.value.trim(), node = document.createElement(last ? 'span' : 'button');
      node.className = 'rg-crumb'; node.textContent = name; node.dataset.crumb = path;
      if (last) node.setAttribute('aria-current', 'location'); else { node.type = 'button'; node.onclick = () => go(path); }
      if (!i) { node.insertAdjacentHTML('afterbegin', protocolIcon(source?.protocol)); }
      const sep = document.createElement('span'); sep.className = 'rg-sep'; sep.innerHTML = glyph(shapes.chevron, 14);
      return i ? [sep, node] : [node];
    }));
    if (query.value.trim()) {
      const sep = document.createElement('span'), tail = document.createElement('span');
      sep.className = 'rg-sep'; sep.innerHTML = glyph(shapes.chevron, 14); tail.className = 'rg-crumb'; tail.textContent = t.results;
      tail.setAttribute('aria-current', 'location'); nav.append(sep, tail);
    }
  }
  function go(path) { folder = path; query.value = ''; return list(); }
  function entryRow(item) {
    const li = document.createElement('li'), mark = document.createElement('span'), desc = document.createElement('div'), meta = document.createElement('small');
    li.dataset.kind = item.kind; mark.className = 'rg-icon'; mark.innerHTML = glyph(shapes[item.kind] || shapes.file); desc.className = 'rg-entry-text';
    if (item.dir) desc.append(button(item.name,() => go(item.path),'remote-folder'));
    else { const label = document.createElement('strong'); label.textContent = item.name; desc.append(label); }
    meta.textContent = [query.value.trim() ? item.path.slice(0, item.path.lastIndexOf('/')) || '/' : '', t[item.kind],
      item.size == null ? '' : sizeLabel(item.size,locale), item.modified ? dateLabel(item.modified,locale) : ''].filter(Boolean).join(' · ');
    desc.append(meta); li.append(mark, desc);
    if (item.kind !== 'file') {
      const get = button('', event => download(event.currentTarget,item.path), 'secondary rg-dl rg-compact');
      get.innerHTML = glyph(shapes.download, 16) + `<span>${t.download}</span>`; get.setAttribute('aria-label', t.download + ' · ' + item.name);
      li.append(get);
    }
    return li;
  }
  async function list(append = false) {
    const ticket = ++view, id = current;
    if (!append) { rows.replaceChildren(); cursor = null; $('[data-folder-offer]').hidden = true; }
    crumbs(); more.hidden = true;
    if (!id) { say(t.noSource); return; }
    say(t.loading);
    if (health.get(id) !== 'ok') setHealth(id, 'busy');
    try {
      const data = await call('browse',{ libraryId:id, path:folder, query:query.value.trim(), cursor });
      if (ticket !== view || !d.open) return;
      setHealth(id, 'ok');
      cursor = data.cursor; more.hidden = !cursor;
      if (folder !== '/' && !query.value.trim() && data.items.some(item => item.kind === 'program')) {
        $('[data-folder-offer]').hidden = false;
        $('[data-folder-download]').onclick = event => download(event.currentTarget,folder);
      }
      rows.append(...data.items.map(entryRow));
      say(rows.childElementCount || cursor ? '' : query.value.trim() ? t.noMatch : t.empty);
    } catch (e) {
      if (view !== ticket) return;
      const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1];
      if (['NETWORK','AUTH','ADDRESS','CERT','FORMAT','RESPONSE','ORIGIN','REDIRECT','INSECURE','VAULT'].includes(code)) setHealth(id, 'bad');
      const actions = problem(e, () => list());
      if (code === 'INSECURE') await offerConsent(actions,id,() => list());
    }
  }
  async function download(control,path) {
    control.disabled = true;
    try { await call('download',{ libraryId:current,path }); await updateJobs(); }
    catch (e) { problem(e); } finally { control.disabled = false; }
  }
  async function sources(select) {
    ({ libraries } = await call('list'));
    if (!d.open) return;
    if (select && libraries.some(s => s.id === select)) current = select;
    /* falling back to another connection: the old folder belongs to the removed one, start at its root */
    if (!libraries.some(s => s.id === current)) { current = libraries[0]?.id || ''; folder = '/'; }
    if (!libraries.length) { setMode(mode === 'add' && !select ? 'add' : 'empty'); return; }
    if (mode !== 'add' || select) { setMode('browse'); await go(select ? '/' : folder); }
    else renderSources();
  }
  $('form.rg-search').onsubmit = e => { e.preventDefault(); void list(); };
  more.onclick = () => list(true);
  $('[data-start]').onclick = () => setMode('add');
  $('[data-add]').onclick = () => setMode('add');
  for (const kind of d.querySelectorAll('[data-kind-start]')) kind.onclick = () => setMode('add', kind.dataset.kindStart);
  $('[data-manage]').onclick = () => openConnections('games',() => sources(),{ api,locale });
  $('[data-change]').onclick = async () => {
    try { const paths = await invoke('pick_directories',{ multiple:false }); if (paths?.[0]) { await call('destination',{ directory:paths[0] }); await updateJobs(); } }
    catch (e) { problem(e); }
  };
  $('[data-close]').onclick = () => d.close();
  d.addEventListener('close',() => { clearTimeout(timer); ++view; ++poll; d.remove(); },{ once:true });
  document.body.append(d); d.showModal();
  await Promise.all([sources(),updateJobs()]).catch(e => { problem(e); });
  return d;
}
/* 2026-12-07 settings: one entry row per kind of connection. 我的书库 sits on 书源与书库, 我的网盘 / NAS (games) on 游戏库 */
const rowHelp = {
  zh:{ books:'连上 OPDS、Komga、LANraragi 等自己的书库，书架里直接浏览和下载', games:'连上放游戏的 NAS、网盘或共享文件夹，浏览后一键下载进游戏库' },
  en:{ books:'Connect your own OPDS, Komga or LANraragi server and browse it from the bookshelf', games:'Connect the NAS, drive or shared folder that holds your games, then download them into the library' },
  ja:{ books:'OPDS・Komga・LANraragi など自分の書庫をつなぎ、本棚から閲覧・ダウンロード', games:'ゲームを置いた NAS・ストレージ・共有フォルダーをつなぎ、ライブラリへダウンロード' }
};
export async function mountRemoteSettings(target, context, only) {
  const { api,locale } = context, t = connectionWords(locale), help = rowHelp[locale] || rowHelp.zh;
  const { navRow } = await import('./settings-compact.js');
  const { groups } = await api('remote_game_library',{ operation:'groups' });
  const shown = groups.filter(group => !only || only.includes(group));
  if (!shown.length) return;
  if (context.heading !== false) { const heading = document.createElement('h3'); heading.className = 'sc-title'; heading.textContent = only?.length === 1 ? t[shown[0]] : remoteSettingsTitle(locale); target.append(heading); }
  for (const group of shown) target.append(navRow({ label:t[group], help:help[group], icon:glyph(shapes[group === 'books' ? 'archive' : 'folder'], 18), onClick:() => openConnections(group,undefined,context) }));
}
