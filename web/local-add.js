/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 「添加」窗口里加本机东西的那一半：选的、拖进来的、粘进来的路径 → 认出是什么 → 用原来的动作加进库，结果就写在窗口里。
   认是哪一类由 services/local-look.cjs 做；这里只管加进去和显示，外框在 resources.js。 */
import { openLibraryMenu } from './library-menu.js';

const WORDS = {
  zh: {
    files: '选文件', folder: '选文件夹', pickTitle: '选择要添加的文件', folderTitle: '选择要添加的文件夹', looking: '正在看里面有什么…', stop: '停下', adding: '正在加…', wait: '等着加',
    kinds: { game: '游戏', novel: '小说', comic: '漫画', video: '影视', audiobook: '有声书', list: '影视', disc: '光盘镜像' }, have: '已经在库里了', done: '加好了', open: '打开', install: '安装', rename: '改名', name: '名字', save: '保存', cancel: '取消',
    change: name => `「${name}」认错了，换一类`, which: '用哪个启动？', many: (name, n) => `「${name}」里有 ${n} 部`, all: '全选', addMany: n => `加这 ${n} 部`, close: '收起', watchAsk: '以后新放进这个文件夹的书也自动加吗？', watch: '自动加', watching: '好，以后新放进去的会自动加',
    none: { MISSING: '找不到这个文件或文件夹', EMPTY: '里面没有游戏、小说、漫画或视频', TYPE: '这种文件加不了', LINK: '这个快捷方式指的东西已经不在了' }, notThat: kind => `按${kind}没找到能加的，先不动`, failed: '没加上，再试一次'
  },
  en: {
    files: 'Files', folder: 'Folder', pickTitle: 'Choose what to add', folderTitle: 'Choose folders to add', looking: 'Looking inside…', stop: 'Stop', adding: 'Adding…', wait: 'Waiting',
    kinds: { game: 'Game', novel: 'Novel', comic: 'Manga', video: 'Video', audiobook: 'Audiobook', list: 'Video', disc: 'Disc image' }, have: 'Already in your library', done: 'Added', open: 'Open', install: 'Install', rename: 'Rename', name: 'Name', save: 'Save', cancel: 'Cancel',
    change: name => `Change what ${name} is`, which: 'Which one starts it?', many: (name, n) => `${n} found in ${name}`, all: 'Select all', addMany: n => `Add ${n}`, close: 'Close', watchAsk: 'Add new books in this folder on their own from now on?', watch: 'Add them', watching: 'New books will be added on their own',
    none: { MISSING: 'That file or folder can’t be found', EMPTY: 'No games, novels, manga or videos in there', TYPE: 'This kind of file can’t be added', LINK: 'What this shortcut points to is gone' }, notThat: kind => `Nothing in there to add as ${kind.toLowerCase()}, so it stays as it was`, failed: 'That didn’t work. Try again'
  },
  ja: {
    files: 'ファイル', folder: 'フォルダー', pickTitle: '追加するファイルを選択', folderTitle: '追加するフォルダーを選択', looking: '中身を見ています…', stop: 'やめる', adding: '追加しています…', wait: '順番待ち',
    kinds: { game: 'ゲーム', novel: '小説', comic: '漫画', video: '映像', audiobook: 'オーディオブック', list: '映像', disc: 'ディスクイメージ' }, have: 'もうライブラリにあります', done: '追加しました', open: '開く', install: 'インストール', rename: '名前を変更', name: '名前', save: '保存', cancel: 'キャンセル',
    change: name => `「${name}」の種類を変える`, which: 'どれで起動しますか？', many: (name, n) => `「${name}」に ${n} 作品`, all: 'すべて選ぶ', addMany: n => `${n} 作品を追加`, close: '閉じる', watchAsk: '今後このフォルダーに入れた本も自動で追加しますか？', watch: '自動で追加', watching: '今後入れた本は自動で追加されます',
    none: { MISSING: 'ファイルかフォルダーが見つかりません', EMPTY: 'ゲーム・小説・漫画・動画はありませんでした', TYPE: 'この種類のファイルは追加できません', LINK: 'このショートカットの先はもうありません' }, notThat: kind => `${kind}として追加できるものがないので、そのままにしました`, failed: '追加できませんでした。もう一度試してください'
  }
};
export const localWords = locale => WORDS[locale] || WORDS.zh;
const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ART = { game: svg('M7.5 8h9a4.5 4.5 0 0 1 4.4 5.4l-.6 2.8a2.3 2.3 0 0 1-4 1l-1.6-1.7H9.3l-1.6 1.7a2.3 2.3 0 0 1-4-1l-.6-2.8A4.5 4.5 0 0 1 7.5 8zM8.5 10.5v3M7 12h3M15.5 12h.01'),
  novel: svg('M12 6.5C10 5 7 4.5 4 4.5v13.5c3 0 6 .5 8 2 2-1.5 5-2 8-2V4.5c-3 0-6 .5-8 2zM12 6.5V20'), comic: svg('M4.5 4.5h15v15h-15zM4.5 12h15M11 4.5V12M14 12v7.5'),
  video: svg('M4 6h16v12H4zM10.5 9.5v5l4-2.5z'), audiobook: svg('M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15M4.5 14h2.5v5H4.5zM17 14h2.5v5H17z'), disc: svg('M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4') };
export const KIND_ART = { ...ART };
ART.list = ART.video; ART.none = svg('M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM12 8v5M12 16h.01');
const MORE = 'M7 10l5 5 5-5', BOOK = new Set(['novel', 'comic']), FILM = new Set(['video', 'audiobook']);
const fileName = at => String(at).split(/[\\/]+/).filter(Boolean).at(-1) || String(at);

/* 地址框里粘的是本机路径就拆成一条条的：「复制为路径」选了几个时是 "甲" "乙" 连在一起。共享文件夹（\\机器\共享）留给资源 */
export function typedPaths(text) {
  const value = String(text || '').trim(), quoted = value.match(/"[^"]+"/g), parts = quoted && quoted.join('').length === value.replace(/\s+(?=")/g, '').length ? quoted : [value];
  const clean = parts.map(one => one.replace(/^["'“”「]+|["'“”」]+$/g, '').trim());
  const local = one => /^(?:[a-z]:[\\/]|file:\/\/\/|\/(?!\/))/i.test(one) || /^\\\\[^\\]+\\[^\\]+\\.+\.[a-z\d]{2,4}$/i.test(one);
  return clean.every(local) ? clean : [];
}

/* host：结果放哪；say(文字, 语气, [[按钮, 做什么]])：地址框下面那一行；
   onOpen(kind, id)、onAdded({ games, shelf })、onDisc(paths)、onList(path)；errorText(kind, error) 给人看的原因 */
export function mountLocalAdd({ host, dialog, api, invoke, locale, esc, say, errorText, onOpen, onAdded, onDisc, onList }) {
  const w = localWords(locale), view = 'add-' + Date.now() + '-' + Math.random().toString(36).slice(2), rows = [];
  let serial = 0, turn = 0, group = null, chain = Promise.resolve(), dead = false;
  const rowOf = node => rows.find(row => String(row.key) === node.closest('[data-local]')?.dataset.local);

  /* ---------- 画 ---------- */
  const others = row => row.id && row.folder && !row.have ? ['game', 'novel', 'comic', 'video'] : BOOK.has(row.kind) && row.id ? ['novel', 'comic'] : [];
  function line(row) {
    const types = others(row), kind = esc(w.kinds[row.kind] || ''), bad = row.state === 'bad';
    const about = bad ? `<span class="rs-why">${esc(row.why)}</span>` : row.state === 'wait' ? `<span>${esc(w.wait)}</span>` : row.state === 'adding' ? `<span>${esc(w.adding)}</span>` : row.state === 'choose' ? `<span>${esc(w.which)}</span>` : row.have ? `<span>${esc(w.have)}</span>` : row.id ? `<span>${esc(w.done)}</span>` : '';
    const title = row.naming != null ? `<form class="rs-rename"><input class="form-input" name="title" maxlength="240" value="${esc(row.naming)}" aria-label="${esc(w.name)}"><button type="submit" class="rs-quiet">${esc(w.save)}</button><button type="button" class="rs-quiet" data-unname>${esc(w.cancel)}</button></form>`
      : `<span class="rs-text"><button type="button" class="rs-name" data-open-local ${row.id ? '' : 'disabled'}>${esc(row.title || row.name || fileName(row.path))}</button><span class="rs-meta">${kind && !types.length && !bad ? `<span>${kind}</span>` : ''}${about}${row.note ? `<span class="rs-why">${esc(row.note)}</span>` : ''}</span></span>`;
    return `<li class="rs-row" data-local="${row.key}" data-state="${row.state || 'done'}"><div class="rs-main"><span class="rs-art">${ART[row.kind] || ART.none}</span>${title}
      ${row.naming == null && row.kind === 'game' && row.id && !row.have ? `<button type="button" class="rs-quiet" data-name>${esc(w.rename)}</button>` : ''}${types.length ? `<button type="button" class="rs-chip" data-kindof aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.change(row.title || row.name))}">${kind}${svg(MORE).replaceAll('"20"', '"16"')}</button>` : ''}
      ${row.kind === 'disc' ? `<button type="button" class="rs-chip" data-disc>${esc(w.install)}</button>` : row.id ? `<button type="button" class="rs-chip" data-open-local>${esc(w.open)}</button>` : ''}</div>
      ${row.state === 'choose' ? `<div class="rs-which">${row.choices.map((file, at) => `<button type="button" class="rs-chip" data-exe="${at}">${esc(fileName(file))}</button>`).join('')}</div>` : ''}</li>`;
  }
  const open = () => group.items.filter(one => !one.have);
  function groupHTML() {
    const free = open(), on = free.filter(one => one.on).length;
    return `<div class="rs-bulk rs-found"><label><input type="checkbox" data-found-all ${free.length && on === free.length ? 'checked' : ''} ${free.length ? '' : 'disabled'}><strong>${esc(w.many(group.name, group.items.length))}</strong></label><span class="rs-gap"></span><button type="button" class="secondary" data-found-close>${esc(w.close)}</button><button type="button" class="rg-cta" data-found-add ${on ? '' : 'disabled'}>${esc(w.addMany(on))}</button></div>
      <ul class="rs-list">${group.items.map((one, at) => `<li class="rs-row" data-found="${at}"><label class="rs-main"><input type="checkbox" ${one.have || one.on ? 'checked' : ''} ${one.have ? 'disabled' : ''}><span class="rs-art">${ART[one.kind] || ART.none}</span><span class="rs-text"><span class="rs-name">${esc(one.name)}</span><span class="rs-meta"><span>${esc(w.kinds[one.kind])}</span>${one.have ? `<span>${esc(w.have)}</span>` : `<span class="rs-place" title="${esc(one.exe || one.path)}"><span>${esc(one.exe || one.path)}</span></span>`}</span></span></label></li>`).join('')}</ul>`;
  }
  function paint() {
    if (dead) return;
    const typing = host.querySelector('.rs-rename input'), draft = typing && rowOf(typing); if (draft?.naming != null) draft.naming = typing.value;
    const at = host.querySelector('.rs-list')?.scrollTop || 0;
    host.hidden = !group && !rows.length; dialog.toggleAttribute('data-found', !!group);
    host.innerHTML = group ? groupHTML() : rows.length ? `<ul class="rs-list">${rows.map(line).join('')}</ul>` : '';
    if (host.firstElementChild) host.querySelector('.rs-list').scrollTop = at;
    if (group) { const free = open(), on = free.filter(one => one.on).length; host.querySelector('[data-found-all]').indeterminate = on > 0 && on < free.length; }
  }

  /* ---------- 加 ---------- */
  const ACTIONS = {
    async game(row) {
      let title = row.name, auto;
      if (row.ask !== false) { const found = await api('game_title_lookup', { executable: row.exe }).catch(() => null); if (found?.title && (found.source !== 'folder' || !row.name)) { title = found.title; auto = true; } }
      const { id } = await api('save_game', { title: title || fileName(row.exe), executable: row.exe, ...(auto ? { titleAuto: true } : {}) });
      return { id, title };
    },
    async book(row) {
      const { imported, skipped, failed } = await api('novel_import', { paths: [row.path] }), one = imported[0] || skipped[0];
      if (!one) throw Object.assign(Error(failed[0]?.error || 'NOVEL_PARSE_FAILED'), { reason: failed[0]?.reason });
      if (row.forced && imported[0]) await api('novel_category_save', { id: one.id, kind: row.kind });
      return { id: one.id, title: one.title, have: !imported[0] };
    },
    async film(row) { const { id } = await api('video_open_local', { path: row.path }), found = await api('video_detail', { id }).catch(() => null); return { id, title: found?.work?.title || found?.title }; }
  };
  const does = kind => BOOK.has(kind) ? 'book' : FILM.has(kind) ? 'film' : 'game';
  async function save(row) {
    row.state = 'adding'; paint();
    try { Object.assign(row, await ACTIONS[does(row.kind)](row), { state: 'done', why: '' }); return true; }
    catch (error) { row.state = 'bad'; row.why = await errorText(does(row.kind), error).catch(() => '') || w.failed; return false; }
    finally { paint(); }
  }
  /* 一条一条加：几部一起写库、一起查片名会互相等 */
  const queue = list => chain = chain.then(async () => {
    const touched = new Set();
    for (const row of list) { if (await save(row) && !row.have) touched.add(does(row.kind)); }
    if (touched.size) await onAdded?.({ games: touched.has('game'), shelf: touched.has('book') || touched.has('film') });
  }).catch(() => {});
  function put(item, extra = {}) {
    const same = rows.findIndex(row => (row.exe || row.path) === (item.exe || item.path));
    if (same >= 0) { if (['wait', 'adding'].includes(rows[same].state)) return null; rows.splice(same, 1); }
    const row = { ...item, key: ++serial, state: 'wait', ...extra };
    if (item.have) Object.assign(row, { id: item.have, have: true, state: 'done' });
    else if (item.kind === 'none') Object.assign(row, { state: 'bad', why: w.none[item.reason] || w.failed });
    else if (item.kind === 'choice') Object.assign(row, { kind: 'game', state: 'choose' });
    else if (item.kind === 'disc') row.state = 'done';
    rows.unshift(row); return row;
  }
  async function take(paths, { as, replace } = {}) {
    const mine = ++turn;
    say(w.looking, '', [[w.stop, () => { turn++; void api('local_look', { operation: 'stop', view }).catch(() => {}); say(''); }]]);
    let items;
    try { ({ items } = await api('local_look', { paths, view, ...(as ? { as } : {}) })); }
    catch { if (mine === turn && !dead) say(w.failed, 'bad'); return; }
    if (mine !== turn || dead) return;
    say('');
    if (replace) { if (items[0]?.kind === 'none') { replace.note = w.notThat(w.kinds[as]); paint(); return; } await undo(replace); }
    /* 光盘镜像和 M3U 列表各有自己的那一步，单独选的时候直接过去 */
    if (items.length === 1 && items[0].kind === 'disc') { onDisc(items[0].paths); return; }
    if (items.length === 1 && items[0].kind === 'list') { onList(items[0].path); return; }
    const lots = items.filter(one => one.kind === 'many'), ready = [];
    for (const item of items) if (item.kind !== 'many') { const row = put(item); if (row?.state === 'wait' && item.kind === 'list') { rows.splice(rows.indexOf(row), 1); onList(item.path); return; } if (row?.state === 'wait') ready.push(row); }
    if (lots.length) { const all = lots.flatMap(one => one.items); group = { name: lots.map(one => one.name).join('、'), folder: lots.length === 1 ? lots[0].path : '', items: all.map(one => ({ ...one, on: !one.have })) }; }
    paint(); host.scrollIntoView?.({ block: 'nearest' });
    if (ready.length) void queue(ready);
  }
  /* 换一类：只撤刚才在这个窗口里加的那一条，文件不动 */
  async function undo(row) {
    await api({ game: 'remove_game', book: 'novel_remove', film: 'video_remove' }[does(row.kind)], { id: row.id });
    rows.splice(rows.indexOf(row), 1); await onAdded?.({ games: does(row.kind) === 'game', shelf: does(row.kind) !== 'game' });
  }
  async function retype(row, kind) {
    if (kind === row.kind) return;
    row.note = '';
    try {
      if (BOOK.has(kind) && BOOK.has(row.kind)) { await api('novel_category_save', { id: row.id, kind }); row.kind = kind; paint(); await onAdded?.({ shelf: true }); }
      else await take([row.path], { as: kind, replace: row });
    } catch (error) { row.note = await errorText(does(row.kind), error).catch(() => '') || w.failed; paint(); }
  }

  /* ---------- 点 ---------- */
  host.onclick = event => {
    const button = event.target.closest('button'), row = button && rowOf(button);
    if (!button) return;
    const { dataset } = button;
    if ('foundClose' in dataset) { group = null; paint(); }
    else if ('foundAdd' in dataset) { const list = group.items.filter(one => one.on && !one.have), { folder } = group, shelf = folder && group.items.every(one => BOOK.has(one.kind)); group = null; const ready = list.reverse().map(item => put(item, { ask: false })).filter(Boolean).reverse(); paint();
      /* 一整个文件夹的书：顺手问一句以后要不要自动加 */
      void queue(ready).then(() => { if (shelf && !dead) say(w.watchAsk, '', [[w.watch, () => api('novel_import_folders', { operation: 'watch', folder }).then(() => say(w.watching, 'good'), () => say(w.failed, 'bad'))]]); }); }
    else if (!row) return;
    else if ('openLocal' in dataset) onOpen(does(row.kind), row.id);
    else if ('disc' in dataset) onDisc(row.paths);
    else if ('exe' in dataset) { row.exe = row.choices[Number(dataset.exe)]; void queue([row]); }
    else if ('name' in dataset) { row.naming = row.title || ''; paint(); host.querySelector('.rs-rename input')?.select(); }
    else if ('unname' in dataset) { delete row.naming; host.querySelector('.rs-rename')?.remove(); paint(); }
    else if ('kindof' in dataset) openLibraryMenu({ anchor: button, drop: true, label: w.change(row.title || row.name), esc, host: dialog, items: others(row).map(id => ({ id, label: w.kinds[id], checked: id === row.kind })), onPick: kind => void retype(row, kind) });
  };
  host.onchange = event => {
    if (!group) return;
    if (event.target.matches('[data-found-all]')) { for (const one of open()) one.on = event.target.checked; }
    else { const at = event.target.closest('[data-found]')?.dataset.found; if (at == null) return; group.items[at].on = event.target.checked; }
    const again = event.target.matches('[data-found-all]') ? '[data-found-all]' : `[data-found="${event.target.closest('[data-found]').dataset.found}"] input`;
    paint(); host.querySelector(again)?.focus();
  };
  host.onsubmit = async event => {
    event.preventDefault();
    const row = rowOf(event.target), title = event.target.elements.title.value.trim();
    if (!title) return;
    try { await api('save_game', { id: row.id, title, executable: row.exe }); row.title = title; delete row.naming; event.target.remove(); paint(); await onAdded?.({ games: true }); }
    catch (error) { row.note = await errorText('game', error).catch(() => '') || w.failed; delete row.naming; event.target.remove(); paint(); }
  };

  /* ---------- 选 ---------- */
  const pickFiles = async () => {
    /* 旧的窗口程序只会选一个 */
    const list = await invoke('pick_files', { title: w.pickTitle }).catch(() => invoke('pick_patch_file', { title: w.pickTitle, directory: '' }).then(file => file ? [file] : []).catch(() => []));
    if (list?.length && !dead) await take(list);
  };
  const pickFolder = async () => { const list = await invoke('pick_directories', { multiple: true, initial: null, title: w.folderTitle }).catch(() => []); if (list?.length && !dead) await take(list); };
  return { take, pickFiles, pickFolder, close() { dead = true; turn++; void api('local_look', { operation: 'stop', view }).catch(() => {}); } };
}
