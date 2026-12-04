// SPDX-License-Identifier: GPL-3.0-or-later
import { openConnections, connectionWords, connectionError, httpConsentButton } from './remote-connections.js';
const labels = {
  zh:{ settings:'我的书库与网盘', manage:'管理连接', search:'搜索', query:'搜索当前目录及子目录', up:'上一级', more:'继续浏览', download:'下载', location:'下载到', change:'更改', empty:'此目录没有条目', noMatch:'没有找到匹配的游戏', noSource:'添加自己的网盘或 NAS 后即可浏览', close:'关闭', loading:'正在读取…', folder:'文件夹', archive:'压缩包', program:'程序', file:'文件', pause:'暂停', resume:'继续', dismiss:'移除任务', queued:'排队中', checking:'正在检查文件与空间', downloading:'下载中', extracting:'正在解压', importing:'正在识别', paused:'已暂停', done:'已加入游戏库', unrecognized:'已保存，未找到可识别的游戏程序', error:'下载失败', space:'磁盘空间不足', changed:'远端文件已变更，请重试', format:'无法读取此目录或压缩包格式', limit:'条目过多，请选择更小的目录', destination:'请选择本地磁盘上的文件夹', missing:'找不到文件或连接', size:'无法确定文件大小', path:'包含无法安全保存的文件名', expired:'目录已过期，请重新搜索', emptyGame:'这个文件夹里没有文件' },
  en:{ settings:'My book servers and storage', manage:'Manage connections', search:'Search', query:'Search this folder and its subfolders', up:'Up', more:'Load more', download:'Download', location:'Download to', change:'Change', empty:'This folder is empty', noMatch:'No matching games', noSource:'Add your storage or NAS to browse its files', close:'Close', loading:'Loading…', folder:'Folder', archive:'Archive', program:'Program', file:'File', pause:'Pause', resume:'Resume', dismiss:'Dismiss transfer', queued:'Queued', checking:'Checking files and disk space', downloading:'Downloading', extracting:'Extracting', importing:'Identifying game', paused:'Paused', done:'Added to library', unrecognized:'Saved. No game program was identified', error:'Download failed', space:'Not enough disk space', changed:'The remote file changed. Retry the download', format:'Unsupported directory or archive format', limit:'Too many entries. Choose a smaller folder', destination:'Choose a folder on a local disk', missing:'File or connection not found', size:'Could not determine the file size', path:'A filename cannot be saved safely', expired:'Listing expired. Search again', emptyGame:'This folder contains no files' },
  ja:{ settings:'自分の書庫とストレージ', manage:'接続を管理', search:'検索', query:'このフォルダー以下を検索', up:'上の階層へ', more:'続きを表示', download:'ダウンロード', location:'保存先', change:'変更', empty:'このフォルダーは空です', noMatch:'該当するゲームはありません', noSource:'ストレージまたは NAS を追加するとファイルを閲覧できます', close:'閉じる', loading:'読み込み中…', folder:'フォルダー', archive:'圧縮ファイル', program:'プログラム', file:'ファイル', pause:'一時停止', resume:'再開', dismiss:'タスクを削除', queued:'待機中', checking:'ファイルと空き容量を確認中', downloading:'ダウンロード中', extracting:'展開中', importing:'ゲームを識別中', paused:'一時停止中', done:'ライブラリに追加済み', unrecognized:'保存しました。ゲームの実行ファイルは見つかりませんでした', error:'ダウンロード失敗', space:'空き容量が不足しています', changed:'リモートファイルが変更されました。再試行してください', format:'未対応の一覧または圧縮形式です', limit:'項目が多すぎます。小さいフォルダーを選択してください', destination:'ローカルディスクのフォルダーを選択してください', missing:'ファイルまたは接続が見つかりません', size:'ファイルサイズを取得できません', path:'安全に保存できないファイル名があります', expired:'一覧の有効期限が切れました。検索し直してください', emptyGame:'フォルダーにファイルがありません' }
};
export const remoteSettingsTitle = locale => (labels[locale] || labels.zh).settings;

function button(text, click, style = 'secondary') {
  const b = document.createElement('button'); b.type = 'button'; b.className = style; b.textContent = text; b.onclick = click; return b;
}
function sizeLabel(bytes, locale) {
  return bytes < 1024 ** 2 ? Math.ceil(bytes / 1024) + ' KiB' : (bytes / 1024 ** 2).toLocaleString(locale,{ maximumFractionDigits:1 }) + ' MiB';
}
export async function openRemoteGames({ api, invoke, locale }) {
  const t = labels[locale] || labels.zh, c = connectionWords(locale);
  const call = (operation, params = {}) => api('remote_game_library', { operation, ...params });
  const d = document.createElement('dialog');
  d.className = 'remote-games-dialog'; d.setAttribute('aria-label',c.games);
  d.innerHTML = `<h2>${c.games}</h2><div class="remote-toolbar"><select data-storage aria-label="${c.games}"></select><button class="secondary" data-manage>${t.manage}</button></div>
    <form class="remote-toolbar"><input class="form-input" type="search" placeholder="${t.query}" aria-label="${t.query}"><button class="secondary">${t.search}</button></form>
    <div class="remote-toolbar"><button type="button" data-up class="secondary">${t.up}</button><strong data-path></strong><button type="button" data-folder-download class="secondary" hidden>${t.download} · .exe</button></div>
    <p role="status" data-notice></p><ul class="remote-entries"></ul><button type="button" data-more class="secondary" hidden>${t.more}</button>
    <div class="remote-toolbar remote-location"><span>${t.location} <span data-destination></span></span><button type="button" class="secondary" data-change>${t.change}</button></div>
    <section data-jobs></section><div class="dialog-actions"><button type="button" data-close class="secondary">${t.close}</button></div>`;
  const $ = selector => d.querySelector(selector), storage = $('[data-storage]'), query = $('input[type=search]');
  const notice = $('[data-notice]'), rows = $('.remote-entries'), more = $('[data-more]');
  let folder = '/', cursor = null, view = 0, timer, poll = 0;
  const reason = e => {
    const code = String(e?.message || e).match(/HOSTED_([A-Z]+)/)?.[1];
    return ({ SPACE:t.space, CHANGED:t.changed, FORMAT:t.format, LIMIT:t.limit, DESTINATION:t.destination, MISSING:t.missing,
      PATH:t.path, SIZE:t.size, EXPIRED:t.expired, EMPTY:t.emptyGame, TRANSFER:t.error })[code] || connectionError(e,c);
  };
  async function offerConsent(target,libraryId,retry) {
    try {
      const { origin } = await call('http_origin',{ libraryId });
      if (!target.isConnected || !d.open) return;
      target.append(httpConsentButton(locale, origin, async approvedOrigin => {
        await call('allow_http',{ libraryId,origin:approvedOrigin }); await retry();
      }, e => { notice.textContent = reason(e); }));
    } catch (e) { if (d.open) notice.textContent = reason(e); }
  }
  function renderJobs(state) {
    $('[data-destination]').textContent = state.destination;
    const jobs = state.jobs.map(j => {
      const active = ['queued','checking','downloading','extracting'].includes(j.status);
      const row = document.createElement('article'), title = document.createElement('strong'), line = document.createElement('p');
      title.textContent = j.name;
      line.textContent = (j.reason ? reason(j.reason) : t[j.status]) + (j.directory ? ' · ' + j.directory : '');
      row.append(title,line);
      if (j.total && !['done','unrecognized'].includes(j.status)) {
        const bar = document.createElement('progress'); bar.max = j.total; bar.value = j.received; bar.setAttribute('aria-label',j.name);
        row.append(bar, document.createTextNode(' '+sizeLabel(j.received,locale)+' / '+sizeLabel(j.total,locale)));
      }
      const actions = document.createElement('div'); actions.className = 'remote-toolbar';
      if (j.reason === 'HOSTED_INSECURE') void offerConsent(actions,j.libraryId,async () => { await call('resume',{ id:j.id }); await updateJobs(); });
      for (const op of active ? ['pause'] : ['paused','error'].includes(j.status) ? ['resume','dismiss'] : j.status === 'importing' ? [] : ['dismiss']) {
        actions.append(button(t[op], async event => {
          event.currentTarget.disabled = true;
          try { await call(op,{ id:j.id }); await updateJobs(); } catch (e) { notice.textContent = reason(e); }
        }));
      }
      row.append(actions); return row;
    });
    $('[data-jobs]').replaceChildren(...jobs);
  }
  async function updateJobs() {
    const current = ++poll; clearTimeout(timer);
    const state = await call('state');
    if (!d.open || current !== poll) return;
    renderJobs(state);
    if (state.jobs.some(j => ['queued','checking','downloading','extracting','importing'].includes(j.status))) {
      timer = setTimeout(() => updateJobs().catch(e => { notice.textContent = reason(e); }),700);
    }
  }
  function go(path) { folder = path; query.value = ''; return list(); }
  async function list(append = false) {
    const current = ++view;
    if (!append) { rows.replaceChildren(); cursor = null; $('[data-folder-download]').hidden = true; }
    $('[data-path]').textContent = folder; $('[data-up]').disabled = folder === '/'; more.hidden = true;
    if (!storage.value) { notice.textContent = t.noSource; return; }
    notice.textContent = t.loading;
    try {
      const data = await call('browse',{ libraryId:storage.value, path:folder, query:query.value.trim(), cursor });
      if (current !== view || !d.open) return;
      cursor = data.cursor; more.hidden = !cursor;
      if (folder !== '/' && !query.value.trim() && data.items.some(item => item.kind === 'program')) {
        const candidate = $('[data-folder-download]');
        candidate.hidden = false;
        candidate.textContent = ({ zh:'下载此文件夹（含 .exe）',en:'Download this folder (contains an .exe)',ja:'このフォルダーを保存（.exe あり）' })[locale];
        candidate.onclick = event => download(event.currentTarget,folder);
      }
      for (const item of data.items) {
        const li = document.createElement('li'), desc = document.createElement('div'), kind = document.createElement('small');
        if (item.dir) desc.append(button(item.name,() => go(item.path),'remote-folder'));
        else { const label = document.createElement('strong'); label.textContent = item.name; desc.append(label); }
        kind.textContent = (query.value.trim() ? item.path + ' · ' : '') + t[item.kind] + (item.size == null ? '' : ' · '+sizeLabel(item.size,locale));
        desc.append(kind); li.append(desc);
        if (item.kind !== 'file') li.append(button(t.download,event => download(event.currentTarget,item.path)));
        rows.append(li);
      }
      notice.textContent = rows.childElementCount || cursor ? '' : query.value.trim() ? t.noMatch : t.empty;
    } catch (e) {
      if (view !== current) return;
      notice.textContent = reason(e);
      if (String(e?.message || e).includes('HOSTED_INSECURE')) await offerConsent(notice,storage.value,() => list());
    }
  }
  async function download(control,path) {
    control.disabled = true;
    try { await call('download',{ libraryId:storage.value,path }); await updateJobs(); }
    catch (e) { notice.textContent = reason(e); } finally { control.disabled = false; }
  }
  async function sources() {
    const previously = storage.value, { libraries } = await call('list');
    storage.replaceChildren(...libraries.map(s => new Option(s.name,s.id)));
    if (libraries.some(s => s.id === previously)) storage.value = previously;
    await go('/');
  }
  $('form').onsubmit = e => { e.preventDefault(); void list(); };
  storage.onchange = () => go('/');
  $('[data-up]').onclick = () => go(folder.slice(0,folder.lastIndexOf('/')) || '/');
  more.onclick = () => list(true);
  $('[data-manage]').onclick = () => openConnections('games',sources,{ api,locale });
  $('[data-change]').onclick = async () => {
    try { const paths = await invoke('pick_directories',{ multiple:false }); if (paths?.[0]) { await call('destination',{ directory:paths[0] }); await updateJobs(); } }
    catch (e) { notice.textContent = reason(e); }
  };
  $('[data-close]').onclick = () => d.close();
  d.addEventListener('close',() => { clearTimeout(timer); ++view; ++poll; d.remove(); },{ once:true });
  document.body.append(d); d.showModal();
  await Promise.all([sources(),updateJobs()]).catch(e => { notice.textContent = reason(e); });
  return d;
}
export async function mountRemoteSettings(target, context) {
  const { api,locale } = context, t = connectionWords(locale), panel = document.createElement('section');
  panel.className = 'panel'; target.append(panel);
  const heading = document.createElement('h2'); heading.textContent = remoteSettingsTitle(locale); panel.append(heading);
  const { groups } = await api('remote_game_library',{ operation:'groups' });
  for (const group of groups) panel.append(button(t[group],() => openConnections(group,undefined,context)));
}
