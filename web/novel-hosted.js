// SPDX-License-Identifier: GPL-3.0-or-later

const labels = {
  zh: { title: '我的书库', manage: '管理连接', hint: '浏览和搜索自建书库', query: '搜索我的书库', back: '返回', next: '下一页', read: '在线阅读', add: '加入书架',
    done: '已加入书架', empty: '没有找到书籍', loading: '正在读取书库…', connect: '添加书库连接', error: '无法读取书库，请检查连接', searchMissing: '书库未提供搜索接口',
    expired: '请重新打开书库后再试', folderError: '无法更新监视目录，请检查文件夹是否可访问', watch: '监视文件夹', unwatch: '停止监视', comic: '漫画', lastFolder: '上次导入', unavailable: '无法打开这本书的格式' },
  en: { title: 'My libraries', manage: 'Manage connections', hint: 'Browse your own libraries', query: 'Search my libraries', back: 'Back', next: 'Next page', read: 'Read online', add: 'Add to shelf',
    done: 'Added to shelf', empty: 'No books found', loading: 'Loading library…', connect: 'Connect a library', error: 'Could not read library. Check the connection', searchMissing: 'This library does not provide search',
    expired: 'Reopen the library and try again', folderError: 'Could not update the watched folder. Check that the folder is accessible', watch: 'Watch folder', unwatch: 'Stop watching', comic: 'Comic', lastFolder: 'Last import', unavailable: 'Unsupported book format' },
  ja: { title: 'マイライブラリ', manage: '接続を管理', hint: '自分の書庫を閲覧・検索', query: 'マイライブラリを検索', back: '戻る', next: '次のページ', read: 'オンラインで読む', add: '本棚に追加',
    done: '本棚に追加しました', empty: '本が見つかりません', loading: 'ライブラリを読み込み中…', connect: 'ライブラリに接続', error: 'ライブラリを読み込めません。接続を確認してください', searchMissing: 'このライブラリは検索に対応していません',
    expired: 'ライブラリを開き直してください', folderError: '監視フォルダーを更新できません。フォルダーにアクセスできるか確認してください', watch: 'フォルダーを監視', unwatch: '監視を停止', comic: '漫画', lastFolder: '前回の読み込み先', unavailable: 'この形式の本を開けません' }
};
export const hostedLabels = locale => labels[locale] || labels.zh;

const pendingConsent = new Map();
async function confirmHttp(api, locale, libraryId, current) {
  const { connectionWords, httpConsentButton } = await import('./remote-connections.js');
  const { origin } = await api('novel_hosted_library', { operation: 'httpOrigin', libraryId });
  if (!current()) return false;
  const words = connectionWords(locale), dialog = document.createElement('dialog');
  dialog.className = 'remote-connections-dialog';
  dialog.setAttribute('aria-label', words.books);
  const message = document.createElement('p'), actions = document.createElement('div'), close = document.createElement('button');
  message.textContent = words.insecure;
  actions.className = 'dialog-actions';
  close.type = 'button'; close.className = 'secondary'; close.textContent = words.close;
  close.onclick = () => dialog.close();
  return new Promise((resolve, reject) => {
    const approve = httpConsentButton(locale, origin, async confirmedOrigin => {
      await api('novel_hosted_library', { operation: 'allowHttp', libraryId, origin: confirmedOrigin });
      dialog.close('allowed');
    }, err => { reject(err); dialog.close(); });
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'allowed'); };
    actions.append(close, approve); dialog.append(message, actions); document.body.append(dialog); dialog.showModal();
  });
}

export async function withLibraryConsent(api, locale, libraryId, run, current) {
  try { return await run(); }
  catch (e) {
    if (!libraryId || !current() || !String(e?.message || e).includes('HOSTED_INSECURE')) throw e;
    if (!pendingConsent.has(libraryId)) {
      pendingConsent.set(libraryId, confirmHttp(api, locale, libraryId, current).finally(() => pendingConsent.delete(libraryId)));
    }
    if (!await pendingConsent.get(libraryId) || !current()) throw e;
    return run();
  }
}

export function hostedShelf(host, { api, locale, esc, toast, onRead, onAdded }) {
  const w = hostedLabels(locale);
  const call = (operation, args) => api('novel_hosted_library', { ...args, operation });
  let generation = 0, timer, screen, current, hubQuery;
  const history = [];
  const msg = error => ({ HOSTED_SEARCH: w.searchMissing, HOSTED_EXPIRED: w.expired, HOSTED_FORMAT: w.unavailable }[error?.message] || w.error);
  function reset(next) {
    clearTimeout(timer);
    screen = next;
    host.toggleAttribute('data-nv-search-results', next === 'search');
    host.replaceChildren();
    host.hidden = !next;
    return ++generation;
  }
  async function manage() {
    try {
      const { openConnections } = await import('./remote-connections.js');
      await openConnections('books', () => {
        if (screen === 'browse') void browse();
        else if (screen === 'hub-search') search(hubQuery, true);
      }, { api, locale });
    } catch (e) { toast(msg(e)); }
  }
  function enter(target) {
    if (current) history.push(current);
    current = target;
    void browse(current);
  }
  function back() {
    void browse(history.pop());
  }
  async function rows(list, place, revision, library, query, ref) {
    place.textContent = w.loading;
    let result;
    const approved = run => withLibraryConsent(api, locale, library.id, run, () => revision === generation);
    try { result = await approved(() => call('browse', { libraryId: library.id, query, ref })); }
    catch (e) { if (revision === generation) place.textContent = msg(e); return; }
    if (revision !== generation) return;
    const buttons = result.items.map((item, i) => '<article class="nv-hosted-item"><div><strong>' + esc(item.title) + '</strong>' +
      (item.author ? '<small>' + esc(item.author) + '</small>' : '') + '</div>' +
      (item.kind === 'folder' ? '<button class="nv-ghost" data-folder="' + i + '" aria-label="' + esc(item.title) + '">›</button>' :
        '<button class="nv-ghost" data-read="' + i + '">' + esc(w.read) + '</button><button class="nv-ghost" data-download="' + i + '">' + esc(w.add) + '</button>') + '</article>');
    place.innerHTML = (buttons.join('') || '<p class="nv-hint">' + esc(w.empty) + '</p>') +
      (result.next ? '<button class="nv-ghost" data-next>' + esc(w.next) + '</button>' : '');
    place.onclick = async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled || revision !== generation) return;
      if (button.hasAttribute('data-next')) {
        button.remove();
        const next = document.createElement('div');
        list.append(next);
        void rows(list, next, revision, library, query, result.next);
        return;
      }
      if (button.hasAttribute('data-folder')) {
        const folder = result.items[Number(button.dataset.folder)];
        const target = { library, ref: folder.ref, title: folder.title };
        if (screen === 'browse') enter(target);
        else {
          history.length = 0;
          list.dispatchEvent(new CustomEvent('hosted-folder', { bubbles: true, detail: target }));
        }
        return;
      }
      const download = button.hasAttribute('data-download'), item = result.items[Number(download ? button.dataset.download : button.dataset.read)];
      button.disabled = true;
      try {
        const book = await approved(() => call(download ? 'download' : 'read', { libraryId: library.id, ref: item.ref }));
        if (download) { onAdded(); if (revision === generation) { button.textContent = w.done; toast(w.done); } }
        else if (revision === generation) await onRead(book.id, () => revision === generation);
      } catch (e) { if (revision === generation) toast(msg(e)); }
      finally { if (!download || button.textContent !== w.done) button.disabled = false; }
    };
  }
  function header(target) {
    const backButton = target ? '<button class="nv-ghost" data-back>' + esc(w.back) + '</button>' : '';
    host.innerHTML = '<header class="nv-hosted-head">' + backButton +
      (target ? '<h3>' + esc(target.title || target.library.name) + '</h3>' : '') +
      '<button class="nv-ghost" data-manage>' + esc(w.manage) + '</button></header><div data-catalog></div>';
    host.querySelector('[data-back]')?.addEventListener('click', back);
    host.querySelector('[data-manage]').onclick = manage;
    return host.querySelector('[data-catalog]');
  }
  function connectButton(catalog) {
    host.querySelector('[data-manage]')?.remove();
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'nv-primary'; button.textContent = w.connect;
    button.onclick = manage; catalog.append(button);
  }
  async function browse(target) {
    const revision = reset('browse');
    current = target;
    const catalog = header(target);
    if (target) {
      const place = document.createElement('div');
      catalog.append(place);
      await rows(catalog, place, revision, target.library, '', target.ref);
      return;
    }
    history.length = 0;
    let libraries;
    try { libraries = (await call('list')).libraries; }
    catch (e) { if (revision === generation) catalog.textContent = msg(e); return; }
    if (revision !== generation) return;
    if (!libraries.length) { connectButton(catalog); return; }
    for (const library of libraries) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'nv-ghost nv-hosted-source';
      button.textContent = library.name + ' · ' + library.protocol.toUpperCase();
      button.onclick = () => enter({ library }); catalog.append(button);
    }
  }
  function search(query, inHub = false) {
    const revision = reset(query ? inHub ? 'hub-search' : 'search' : null);
    if (!query) return;
    const catalog = inHub ? header() : host;
    if (inHub) hubQuery = query;
    timer = setTimeout(async () => {
      let sources;
      try { sources = (await call('list')).libraries; }
      catch (e) { if (revision === generation) catalog.textContent = msg(e); return; }
      if (revision !== generation) return;
      if (inHub && !sources?.length) { connectButton(catalog); return; }
      for (const library of sources || []) {
        const section = document.createElement('section'), heading = document.createElement('h3'), place = document.createElement('div');
        heading.textContent = library.name; section.append(heading, place); catalog.append(section);
        void rows(section, place, revision, library, query, null);
      }
    }, inHub ? 0 : 300);
  }
  return { search, hide: () => reset(null), restore: (target = current) => browse(target) };
}
