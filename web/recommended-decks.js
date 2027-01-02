// SPDX-License-Identifier: GPL-3.0-or-later
/* 复习页的「推荐卡组」：直接铺在页面上，按语言切换，进度和结果写在那一行里。列表在 services/recommended-decks.json，下载、备份、导入在
   services/anki-decks.cjs；会碰到已有卡片的卡组，在 Anki 自己的窗口里导入。WORDS 也给 anki-account.js 和 anki-settings-plain.js 用。 */
import { languageName, keptLanguage } from './learning-language.js';
import { shelfEvents } from './novel-folder-import.js';

export const WORDS = {
  zh: {
    decks: '推荐卡组', user: 'Anki 用户', language: '学习的语言',
    unit: { word: '{n} 词', phrase: '{n} 条短语', sentence: '{n} 句', card: '{n} 张卡片', character: '{n} 字', point: '{n} 条语法' }, jump: '跳到', about: '约 ', meaning: '{l}释义', many: '{l}等 {n} 种语言释义', audio: '有发音', some: '部分有发音', silent: '没有发音',
    start: '开始背词', switched: '已切换到「{n}」，之后背的和新做的卡都记在这里', add: '添加', update: '更新', added: '已添加', page: '作者页面', none: '这种语言还没找到合适的', drop: '下好的 .apkg 拖到这页就能导入', pick: '选择文件',
    phase: { starting: '正在连接 Anki', downloading: '正在下载', checking: '正在备份和检查', importing: '正在导入', restoring: '正在放回你改过的内容' }, done: '已导入到「{p}」，共 {n} 张卡片', updated: '更新好了，复习进度都还在', plus: '新增 {n} 条', mine: '你改过的 {n} 条没动', restored: '上次更新断了，你改过的已经放回去', already: '这副已经在 Anki 里了', retry: '重试', inAnki: '在 Anki 里导入',
    errors: { DECK_OVERLAPS: '和 Anki 里已有的卡组重了，没有导入', DECK_SAME: 'Anki 里已经有其中 {n} 条，没有导入', DECK_HAS_PROGRESS: '里面带着别人的复习进度，没有导入', DECK_NEEDS_ANKI: '这个文件要在 Anki 里导入', DECK_FILE_KIND: '只能导入 .apkg 卡组', DECK_FILE_BROKEN: '文件打不开，可能没下载完整', DECK_DOWNLOAD_FAILED: '下载失败，检查一下网络', DECK_IMPORT_FAILED: '导入没成功，已经撤回', DECK_NOT_IMPORTED: '出了错，没有导入', DECK_HALF_DONE: '导入时和 Anki 断开了，可能只进去了一部分', DECK_UPDATE_FAILED: '更新没做完，你改过的都还在', DECK_UPDATE_PENDING: '更新中断了。你改过的已经存好，连上这个 Anki 用户就会放回去', DECK_BUSY: '另一副还在导入', ANKI_BACKUP_FAILED: '备份没做成，没有导入', ANKI_PROFILE_NEEDED: 'Anki 还没选用户，先在 Anki 里选一个', ANKI_PROFILE_CHANGED: 'Anki 换了用户，停下来了', ANKI_NOTES_MISSING: '导入了，但原来的卡片少了几张。导入前的备份在 MeguLit 的 data\\anki-backups 里', ANKI_EXECUTABLE_MISSING: '没有找到 Anki', ANKI_CONNECT_MISSING: 'Anki 里没装 AnkiConnect', ANKI_REVIEWING: '先结束这一轮复习', ANKI_SWITCH_TIMEOUT: '没切换成功，再试一次', other: '没连上 Anki' },
    choose: 'Anki 还没选用户', open: '打开 Anki',
    web: 'AnkiWeb', login: { in: '已登录', out: '没登录' }, last: '上次同步 {t}', sync: '立即同步', syncing: '正在同步', synced: '同步好了', signIn: '登录', mustChoose: 'Anki 要你选留哪一边的卡片，MeguLit 不替你选', chooseIn: '去 Anki 里选', failed: '同步没成功，检查一下网络', opened: 'Anki 窗口打开了。没看到登录框的话，点一下窗口上方的「同步」', finished: '弄好了',
  },
  en: {
    decks: 'Recommended decks', user: 'Anki profile', language: 'Language',
    unit: { word: '{n} words', phrase: '{n} phrases', sentence: '{n} sentences', card: '{n} cards', character: '{n} characters', point: '{n} grammar points' }, jump: 'Jump to', about: 'about ', meaning: '{l} meanings', many: 'meanings in {l} and more, {n} languages', audio: 'audio', some: 'some audio', silent: 'no audio',
    start: 'Study', switched: 'Switched to “{n}”. Reviews and new cards go here from now on', add: 'Add', update: 'Update', added: 'Added', page: 'Author’s page', none: 'Nothing suitable found for this language yet', drop: 'Drop a downloaded .apkg anywhere on this page', pick: 'Choose a file',
    phase: { starting: 'Connecting to Anki', downloading: 'Downloading', checking: 'Backing up and checking', importing: 'Importing', restoring: 'Putting your edits back' }, done: 'Imported into “{p}”, {n} cards', updated: 'Updated. Your review progress is unchanged', plus: '{n} new notes', mine: '{n} notes you edited were left as they are', restored: 'The last update was cut off. Your edits are back in place', already: 'This deck is already in Anki', retry: 'Try again', inAnki: 'Import in Anki',
    errors: { DECK_OVERLAPS: 'Overlaps with a deck you already have, so it was not imported', DECK_SAME: 'Anki already has {n} of these, so it was not imported', DECK_HAS_PROGRESS: 'Contains someone else’s review progress, so it was not imported', DECK_NEEDS_ANKI: 'This file has to be imported in Anki', DECK_FILE_KIND: 'Only .apkg decks can be imported', DECK_FILE_BROKEN: 'The file does not open; it may be incomplete', DECK_DOWNLOAD_FAILED: 'Download failed; check your connection', DECK_IMPORT_FAILED: 'The import failed and was undone', DECK_NOT_IMPORTED: 'Something went wrong; nothing was imported', DECK_HALF_DONE: 'Anki was disconnected during the import; part of the deck may be there', DECK_UPDATE_FAILED: 'The update did not finish. Your edits are still there', DECK_UPDATE_PENDING: 'The update was cut off. Your edits are saved and go back once this Anki profile is connected', DECK_BUSY: 'Another deck is still being imported', ANKI_BACKUP_FAILED: 'The backup failed, so nothing was imported', ANKI_PROFILE_NEEDED: 'No Anki profile is open; choose one in Anki first', ANKI_PROFILE_CHANGED: 'The Anki profile changed, so this stopped', ANKI_NOTES_MISSING: 'Imported, but some earlier cards are gone. The backup is in MeguLit’s data\\anki-backups', ANKI_EXECUTABLE_MISSING: 'Anki was not found', ANKI_CONNECT_MISSING: 'AnkiConnect is not installed in Anki', ANKI_REVIEWING: 'Finish this round of reviews first', ANKI_SWITCH_TIMEOUT: 'Could not switch; try again', other: 'Could not connect to Anki' },
    choose: 'No Anki profile is open', open: 'Open Anki',
    web: 'AnkiWeb', login: { in: 'Logged in', out: 'Not logged in' }, last: 'Last synced {t}', sync: 'Sync now', syncing: 'Syncing', synced: 'Synced', signIn: 'Log in', mustChoose: 'Anki needs you to choose which side to keep. MeguLit does not choose for you', chooseIn: 'Choose in Anki', failed: 'Sync failed; check your connection', opened: 'Anki is open. If you see no login box, click Sync at the top of its window', finished: 'Done',
  },
  ja: {
    decks: 'おすすめデッキ', user: 'Anki ユーザー', language: '学習する言語',
    unit: { word: '{n} 語', phrase: '{n} フレーズ', sentence: '{n} 文', card: '{n} 枚', character: '{n} 字', point: '{n} 項目' }, jump: '移動', about: '約 ', meaning: '{l}の訳', many: '{l}など {n} 言語の訳', audio: '音声あり', some: '一部音声あり', silent: '音声なし',
    start: '暗記する', switched: '「{n}」に切り替えました。これからの復習と新しいカードはここに入ります', add: '追加', update: '更新', added: '追加済み', page: '作者のページ', none: 'この言語に合うデッキはまだ見つかっていません', drop: 'ダウンロードした .apkg はこのページにドロップ', pick: 'ファイルを選ぶ',
    phase: { starting: 'Anki に接続しています', downloading: 'ダウンロード中', checking: 'バックアップと確認中', importing: '読み込み中', restoring: '自分で直した内容を戻しています' }, done: '「{p}」に {n} 枚追加しました', updated: '更新しました。復習の記録はそのままです', plus: '{n} 件追加', mine: '自分で直した {n} 件はそのまま', restored: '前回の更新が途中で切れたので、自分で直した内容を戻しました', already: 'このデッキはもう Anki にあります', retry: 'もう一度', inAnki: 'Anki で読み込む',
    errors: { DECK_OVERLAPS: 'すでにあるデッキと重なるため、読み込みませんでした', DECK_SAME: 'このうち {n} 件はもう Anki にあるため、読み込みませんでした', DECK_HAS_PROGRESS: '他の人の復習履歴が入っているため、読み込みませんでした', DECK_NEEDS_ANKI: 'このファイルは Anki で読み込んでください', DECK_FILE_KIND: '読み込めるのは .apkg だけです', DECK_FILE_BROKEN: 'ファイルを開けません。ダウンロードが途中かもしれません', DECK_DOWNLOAD_FAILED: 'ダウンロードできませんでした。接続を確認してください', DECK_IMPORT_FAILED: '読み込めなかったので、元に戻しました', DECK_NOT_IMPORTED: 'エラーのため、読み込みませんでした', DECK_HALF_DONE: '読み込み中に Anki との接続が切れました。一部だけ入っているかもしれません', DECK_UPDATE_FAILED: '更新は途中で終わりました。自分で直した内容はそのままです', DECK_UPDATE_PENDING: '更新が途中で切れました。自分で直した内容は保存してあり、この Anki ユーザーにつながると元に戻ります', DECK_BUSY: '別のデッキを読み込んでいます', ANKI_BACKUP_FAILED: 'バックアップできなかったため、読み込みませんでした', ANKI_PROFILE_NEEDED: 'Anki のユーザーが選ばれていません。先に Anki で選んでください', ANKI_PROFILE_CHANGED: 'Anki のユーザーが変わったため、中止しました', ANKI_NOTES_MISSING: '読み込みましたが、前からあったカードが減っています。バックアップは MeguLit の data\\anki-backups にあります', ANKI_EXECUTABLE_MISSING: 'Anki が見つかりません', ANKI_CONNECT_MISSING: 'Anki に AnkiConnect が入っていません', ANKI_REVIEWING: '先に今の復習を終えてください', ANKI_SWITCH_TIMEOUT: '切り替えられませんでした。もう一度試してください', other: 'Anki に接続できませんでした' },
    choose: 'Anki のユーザーが未選択です', open: 'Anki を開く',
    web: 'AnkiWeb', login: { in: 'ログイン済み', out: '未ログイン' }, last: '前回の同期 {t}', sync: '今すぐ同期', syncing: '同期中', synced: '同期しました', signIn: 'ログイン', mustChoose: 'どちらのカードを残すか Anki で選んでください。MeguLit が代わりに選ぶことはありません', chooseIn: 'Anki で選ぶ', failed: '同期できませんでした。接続を確認してください', opened: 'Anki を開きました。ログイン画面が出ないときは、上の「同期」を押してください', finished: '終わった',
  }
};
export const fill = (text, values) => text.replace(/\{(\w)\}/g, (_, key) => values[key]);
const ACTIVE = new Set(['starting', 'downloading', 'checking', 'importing', 'restoring']);
const MB = bytes => Math.max(1, Math.round(bytes / 1048576)) + ' MB';

/* 一副卡组的说明：作者、词数、释义语言、发音、大小，一项一格；来源页上查不到的就不写 */
export function deckFacts(deck, locale) {
  const w = WORDS[locale] || WORDS.zh, mine = deck.meanings?.includes(locale) ? locale : deck.meanings?.[0];
  return [deck.by || 'AnkiWeb', deck.level, deck.words && fill(w.unit[deck.unit || 'word'], { n: (deck.about ? w.about : '') + deck.words.toLocaleString('en-US') }),
    mine && fill(deck.languages ? w.many : w.meaning, { l: languageName(mine, locale), n: deck.languages }),
    deck.audio === true ? w.audio : deck.audio === 'some' ? w.some : deck.audio === false ? w.silent : '', deck.bytes && MB(deck.bytes)].filter(Boolean);
}
/* 按考试和用途分组，名字和先后在列表数据里；释义是界面语言的排前面 */
export function groupDecks(decks, groups, locale) {
  const mine = deck => deck.meanings?.includes(locale) ? 0 : 1;
  return groups.map(group => [group, decks.filter(deck => deck.group === group.id).sort((a, b) => mine(a) - mine(b))]).filter(([, list]) => list.length);
}
export const messageOf = (code, w, same) => code === 'DECK_OVERLAPS' && same ? fill(w.errors.DECK_SAME, { n: same.toLocaleString('en-US') }) : w.errors[code] || w.errors.other;
export const codeOf = error => String(error?.message || error || '').replace(/^Error:\s*/, '');

export const buttonHTML = (esc, key, label, { quiet, disabled, value = '' } = {}) => `<button type="button" class="ad-button${quiet ? ' is-quiet' : ''}" data-do="${key}" data-value="${esc(value)}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
export const noteHTML = (esc, text, bad) => `<p class="ad-note${bad ? ' is-error' : ''}" role="${bad ? 'alert' : 'status'}">${esc(text)}</p>`;
/* 重画时留住键盘焦点 */
export function redraw(host, html) {
  const held = host.contains?.(document.activeElement) ? document.activeElement.dataset : null;
  host.innerHTML = html;
  if (held?.do) host.querySelector(`[data-do="${held.do}"][data-value="${CSS.escape(held.value || '')}"]`)?.focus({ preventScroll: true });
}

/* 页面换了又回来，正在做的那副接着显示；早就做完的不再提 */
let watching = false;

/* host：推荐卡组那一块。first：还没有牌组时放「第一副」的地方，由页面给。
   onAdded：导入完了，牌组列表要重读。start(name)：复习这副。decks()：Anki 里现在有的牌组。 */
export function mountRecommended(host, { api, invoke, esc, locale = 'zh', page, openAnki, onAdded, start, decks, first }) {
  const w = WORDS[locale] || WORDS.zh, button = (...args) => buttonHTML(esc, ...args), note = (...args) => noteHTML(esc, ...args);
  let list = null, language = '', job = {}, timer = 0, windowOpen = false, asked = 0;
  const alive = () => host.isConnected, active = () => ACTIVE.has(job.phase);

  function progressHTML() {
    const share = job.phase === 'downloading' && job.total ? job.received / job.total : null;
    return `<div class="ad-progress" role="status"><span>${esc(w.phase[job.phase])}${share === null ? '' : ' ' + Math.floor(share * 100) + '%'}</span><i class="${share === null ? 'is-waiting' : ''}" style="--share:${share ?? 0}"></i></div>`;
  }
  function resultHTML(retry) {
    if (active()) return progressHTML();
    if (job.phase === 'done' && job.restored) return note(w.restored);
    if (job.phase === 'done' && job.updated) return [w.updated, job.fresh && fill(w.plus, { n: job.fresh.toLocaleString('en-US') }), job.mine && fill(w.mine, { n: job.mine.toLocaleString('en-US') })].filter(Boolean).map(text => note(text)).join('');
    if (job.phase === 'done') return note(job.already ? w.already : fill(w.done, { p: job.profile, n: (job.cards || 0).toLocaleString('en-US') }));
    if (job.phase !== 'error') return '';
    return note(messageOf(job.error, w, job.same), true) + `<div class="ad-actions">${windowOpen ? button('finished', w.finished) : job.canOpen ? button('in-anki', w.inAnki) : retry ? button(job.update ? 'update' : 'add', w.retry, { quiet: true, value: retry }) : ''}</div>`;
  }
  const into = deck => deck.names?.find(name => decks().includes(name));
  function rowHTML(deck) {
    const own = job.id === deck.id, has = deck.added || (own && job.phase === 'done'), name = has && into(deck);
    const renew = deck.update && !(own && (active() || job.phase === 'done' && !job.restored || job.phase === 'error'));
    const end = own && active() ? '' : renew ? button('update', w.update, { value: deck.id, disabled: active() }) : has ? name ? button('start', w.start, { quiet: true, value: name }) : `<span class="ad-added">${esc(w.added)}</span>`
      : own && (active() || job.phase === 'error') ? '' : deck.bytes ? button('add', w.add, { value: deck.id, disabled: active() }) : button('page', w.page, { quiet: true, value: deck.page });
    return `<li class="ad-deck" data-deck="${esc(deck.id)}"><div><button type="button" class="ad-name" data-do="page" data-value="${esc(deck.page)}" title="${esc(w.page)}">${esc(deck.name)}</button><p>${deckFacts(deck, locale).map(one => `<span>${esc(one)}</span>`).join('')}</p>${own ? resultHTML(deck.id) : ''}</div>${end}</li>`;
  }
  function draw() {
    const languages = list?.languages || [], groups = groupDecks(languages.find(one => one.language === language)?.decks || [], list?.groups || [], locale);
    redraw(host, `<header class="ad-head"><h2>${esc(w.decks)}</h2>${languages.length ? `<div class="mg-subnav-track is-minor" role="group" aria-label="${esc(w.language)}">${languages.map(one => `<button type="button" data-do="language" data-value="${one.language}" aria-pressed="${one.language === language}">${esc(languageName(one.language, locale))}</button>`).join('')}</div>` : ''}</header><div class="ad-sub">` +
      (groups.length > 2 ? `<nav class="ad-jump" aria-label="${esc(w.jump)}">${groups.map(([group]) => `<button type="button" class="ad-link" data-do="jump" data-value="${esc(group.id)}">${esc(group[locale] || group.zh)}</button>`).join('')}</nav>` : '') +
      `<span class="ad-drop">${esc(w.drop)}</span>${button('pick', w.pick, { quiet: true, disabled: active() })}</div>` +
      (job.name && job.phase !== 'idle' ? `<div class="ad-file"><strong>${esc(job.name)}</strong>${resultHTML('')}</div>` : '') +
      (!list ? '<p class="ad-wait"><span class="spinner"></span></p>' : groups.length ? `<div class="ad-groups">${groups.map(([group, some]) => `<section data-group="${esc(group.id)}"><h3>${esc(group[locale] || group.zh)}</h3><ul>${some.map(rowHTML).join('')}</ul></section>`).join('')}</div>` : languages.length ? note(w.none) : ''));
    drawFirst(groups.flatMap(([, some]) => some));
  }
  /* 还没有牌组：列表里第一副能一键添加的 */
  function drawFirst(all) {
    const place = first(), deck = place && (all.find(one => one.id === job.id) || all.find(one => one.bytes));
    if (place) redraw(place, deck ? `<ul>${rowHTML(deck)}</ul>` : '');
  }
  const listOf = next => Array.isArray(next?.languages) ? next : { languages: [] };
  async function load() {
    if (!list) {
      list = listOf(await api('anki_decks', { quick: true }));
      await pickLanguage();
      draw();
    }
    const ticket = ++asked, next = listOf(await api('anki_decks'));
    if (ticket !== asked) return;
    list = next;
    if (!active()) { const last = list.job || {}; if (ACTIVE.has(last.phase) || (watching && !job.phase)) job = last; if (!ACTIVE.has(last.phase)) watching = false; }
    if (active()) follow();
  }
  /* 默认是正在学的语言 */
  async function pickLanguage() {
    const kept = keptLanguage(), offered = new Set(list.languages.map(one => one.language)), used = offered.has(kept) ? [] : await api('learning_languages').catch(() => []);
    language = offered.has(kept) ? kept : (Array.isArray(used) ? used : []).map(one => one.language).find(one => offered.has(one)) || 'ja';
  }
  function follow() {
    watching = true;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!alive()) return;
      try { job = await api('anki_deck_status'); } catch {}
      if (active()) { draw(); follow(); return; }
      watching = false;
      await load().catch(() => {});
      if (job.phase === 'done') await onAdded();
      draw();
    }, 500);
  }
  async function begin(action, request, task) {
    if (active()) return;
    windowOpen = false;
    /* 先占住，连点第二下不再发 */
    job = { ...task, phase: 'starting' }; draw();
    try { job = await api(action, request); follow(); } catch (error) { job = { ...task, phase: 'error', error: codeOf(error) }; }
    draw();
  }
  const bring = path => begin('anki_deck_import', { path }, { name: path.split(/[\\/]/).pop() });
  const run = {
    language(value) { language = value; if (!active()) job = {}; draw(); },
    jump: value => host.querySelector(`[data-group="${CSS.escape(value)}"]`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }),
    page: value => api('open_source', { url: value }).catch(() => {}),
    add: value => begin('anki_deck_add', { id: value }, { id: value }),
    update: value => begin('anki_deck_add', { id: value, update: true }, { id: value, update: true }),
    start,
    pick: () => invoke('pick_patch_file', { title: w.pick }).then(path => path && bring(path)).catch(() => {}),
    async 'in-anki'() { windowOpen = true; draw(); await openAnki('import'); },
    /* 用户在 Anki 里弄完了：MeguLit 拉起来的 Anki 收回后台，再重读 */
    async finished() {
      windowOpen = false; job = {};
      const status = await api('anki_account').catch(() => null);
      if (status?.ours) await api('anki_hide').catch(() => {});
      await refresh(); await onAdded();
    }
  };
  const press = event => { const target = event.target.closest('button[data-do]'); if (target && !target.disabled) run[target.dataset.do]?.(target.dataset.value); };
  host.addEventListener('click', press);
  const stop = shelfEvents({ page, invoke, onUpdate: () => {}, canDrop: () => alive() && !active(), onDrop: paths => bring(paths.find(path => /\.apkg$/i.test(path)) || paths[0]) });
  async function refresh() { try { await load(); } catch { list ||= { languages: [] }; } draw(); }
  draw();
  return { refresh, draw, press, stop() { clearTimeout(timer); stop(); } };
}
