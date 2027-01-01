// SPDX-License-Identifier: GPL-3.0-or-later
/* 「添加」：一个窗口。选文件、选文件夹、拖进来、粘贴路径，就加进库（local-add.js）；粘贴网址就加进下面的资源列表。
   库左下角的「添加」、搜索结果上方、首页和空库的按钮都从这里进。
   服务端在 services/resources/。用户自己选的内容类型和连接方式总是算数，没选的才自动认。 */
import { openLibraryMenu, closeLibraryMenu } from './library-menu.js';
import { KIND_ART, localWords, mountLocalAdd, typedPaths } from './local-add.js';
import { connectionWords, connectionError } from './remote-connections.js';

const WORDS = {
  zh: {
    title: '添加', address: '粘贴网址、NAS 地址，或者电脑上的路径', findGame: '找游戏', findBook: '找小说和漫画', play: '直接放', add: '添加', adding: '正在看这是什么…', close: '关闭',
    put: '里面有', kinds: { game: '游戏', novel: '小说', comic: '漫画', video: '影视', audiobook: '有声书' }, how: '连接方式', auto: '自动识别',
    types: { watch: '视频链接', website: '网页', link: '文件链接', opds: 'OPDS 书库', komga: 'Komga', lanraragi: 'LANraragi', alist: 'AList / OpenList', webdav: 'WebDAV', smb: '共享文件夹', 'http-index': '目录网页', jellyfin: 'Jellyfin', emby: 'Emby', 'video-list': 'M3U 列表', 'video-service': '视频服务', 'site-index': '网站', aggregate: '聚合搜索' },
    login: '要登录', user: '用户名', pass: '密码或密钥', signIn: '登录', send: '照样连接',
    added: name => `加好了：${name}`, already: name => `「${name}」之前就加过了`, tryType: type => `换成「${type}」试试`, tryAuto: '让 MeguLit 自动认',
    empty: '还没有资源', origins: { manual: '自己加的', import: '导入的', config: '配置文件写入的', earlier: '以前加的' }, signInFirst: '还没登录',
    open: { system: '默认浏览器', app: 'MeguLit 里' }, openIn: '用什么打开', go: '打开', on: name => `启用「${name}」`, pick: name => `选中「${name}」`, all: '全选',
    edit: '改名、改地址', again: '重新登录', remove: '删除', save: '保存', cancel: '取消', name: '名字', where: '地址',
    picked: n => `选了 ${n} 条`, disable: '停用', enable: '启用', removeNote: '删除。下载好的东西都还在', list: '资源', many: '多选', gone: (n, name) => n === 1 ? `删掉了「${name}」` : `删掉了 ${n} 条`, undo: '撤销', offline: '连不上', retry: '重试', checking: '正在连…',
    import: '导入列表', export: '导出列表', reading: '正在读文件…', preview: (add, have, bad) => [`会添加 ${add} 条`, have ? `${have} 条已经有了` : '', bad ? `${bad} 条用不了` : ''].filter(Boolean).join('，'), does: { add: '会添加', have: '已经有了', bad: '用不了' }, doImport: n => `添加这 ${n} 条`, imported: n => `加好了 ${n} 条`, failedSome: n => `，有 ${n} 条没存上`,
    exported: n => `导出了 ${n} 条，账号和密码没有写进去`, leftLocal: n => `，${n} 条只在你家里能用的没导出`, leftSecret: n => `，${n} 条地址里带着密钥的没导出`, leftUnread: n => `，${n} 条读不出来`,
    errors: { RESOURCE_ADDRESS: '这个地址不完整，再检查一下', RESOURCE_ACCOUNT_IN_ADDRESS: '账号密码别写在地址里，填到下面', RESOURCE_LOGIN: '要登录才能连，填一下账号', RESOURCE_KIND: '选一下里面有什么', RESOURCE_NOT_MATCHED: '按这种方式连不上', RESOURCE_TYPE: '不认识这种连接方式', RESOURCE_SCHEME: '只能导入网址', RESOURCE_HAVE: '这个地址已经在列表里了',
      HOSTED_DUPLICATE: '聚合搜索只能有一个，先把原来的删掉', RESOURCE_GONE: '这一条已经不在了', RESOURCE_OFF: '这一条停用着', RESOURCE_FIXED: '这一条写在配置文件里，要到那边改', RESOURCE_SAVE: '没存上，看看磁盘是不是满了', RESOURCE_FILE: '这不是资源列表文件', RESOURCE_FILE_SIZE: '这个文件太大了', HOSTED_NETWORK: '连不上，看看地址对不对、网络通不通', HOSTED_AUTH: '账号或密码不对', HOSTED_INSECURE: '这个地址没有加密，账号会明文发出去', OPEN_FAILED: '没能打开浏览器' }, failed: '没成功，再试一次'
  },
  en: {
    title: 'Add', address: 'Paste a web address, NAS address or a path on this PC', findGame: 'Find games', findBook: 'Find novels and manga', play: 'Play it now', add: 'Add', adding: 'Checking what this is…', close: 'Close',
    put: 'It has', kinds: { game: 'Games', novel: 'Novels', comic: 'Manga', video: 'Video', audiobook: 'Audiobooks' }, how: 'Connection', auto: 'Detect',
    types: { watch: 'Video link', website: 'Web page', link: 'File link', opds: 'OPDS library', komga: 'Komga', lanraragi: 'LANraragi', alist: 'AList / OpenList', webdav: 'WebDAV', smb: 'Shared folder', 'http-index': 'File listing', jellyfin: 'Jellyfin', emby: 'Emby', 'video-list': 'M3U list', 'video-service': 'Video service', 'site-index': 'Website', aggregate: 'Combined search' },
    login: 'Needs a login', user: 'Username', pass: 'Password or key', signIn: 'Sign in', send: 'Connect anyway',
    added: name => `Added ${name}`, already: name => `You already have ${name}`, tryType: type => `Try “${type}”`, tryAuto: 'Let MeguLit detect it',
    empty: 'No resources yet', origins: { manual: 'Added by you', import: 'Imported', config: 'From a config file', earlier: 'Added earlier' }, signInFirst: 'Not signed in',
    open: { system: 'Default browser', app: 'In MeguLit' }, openIn: 'Open with', go: 'Open', on: name => `Use ${name}`, pick: name => `Select ${name}`, all: 'Select all',
    edit: 'Rename or edit', again: 'Sign in again', remove: 'Delete', save: 'Save', cancel: 'Cancel', name: 'Name', where: 'Address',
    picked: n => `${n} selected`, disable: 'Turn off', enable: 'Turn on', removeNote: 'Delete. Everything you downloaded stays', list: 'Resources', many: 'Select', gone: (n, name) => n === 1 ? `Deleted ${name}` : `Deleted ${n}`, undo: 'Undo', offline: 'Can’t connect', retry: 'Retry', checking: 'Connecting…',
    import: 'Import list', export: 'Export list', reading: 'Reading the file…', preview: (add, have, bad) => [`${add} to add`, have ? `${have} you already have` : '', bad ? `${bad} can’t be used` : ''].filter(Boolean).join(', '), does: { add: 'Will be added', have: 'Already here', bad: 'Can’t be used' }, doImport: n => `Add ${n}`, imported: n => `Added ${n}`, failedSome: n => `; ${n} could not be saved`,
    exported: n => `Exported ${n}. Accounts and passwords are not in the file`, leftLocal: n => `; ${n} that only work at home were left out`, leftSecret: n => `; ${n} with a key in the address were left out`, leftUnread: n => `; ${n} could not be read`,
    errors: { RESOURCE_ADDRESS: 'That address looks incomplete', RESOURCE_ACCOUNT_IN_ADDRESS: 'Keep the login out of the address and enter it below', RESOURCE_LOGIN: 'It needs a login. Enter your account', RESOURCE_KIND: 'Pick what it has', RESOURCE_NOT_MATCHED: 'It can’t be reached this way', RESOURCE_TYPE: 'Unknown connection type', RESOURCE_SCHEME: 'Only web addresses can be imported', RESOURCE_HAVE: 'This address is already in the list',
      HOSTED_DUPLICATE: 'There can be one combined search. Delete the old one first', RESOURCE_GONE: 'This one is gone', RESOURCE_OFF: 'This one is turned off', RESOURCE_FIXED: 'This one lives in a config file. Change it there', RESOURCE_SAVE: 'Could not save. Is the disk full?', RESOURCE_FILE: 'This is not a resource list', RESOURCE_FILE_SIZE: 'This file is too large', HOSTED_NETWORK: 'No answer. Check the address and your network', HOSTED_AUTH: 'Wrong username or password', HOSTED_INSECURE: 'This address is not encrypted, so your login would be sent in the clear', OPEN_FAILED: 'The browser did not open' }, failed: 'That didn’t work. Try again'
  },
  ja: {
    title: '追加', address: 'URL、NAS のアドレス、パソコン内のパスを貼り付け', findGame: 'ゲームを探す', findBook: '小説と漫画を探す', play: 'すぐ再生', add: '追加', adding: '種類を調べています…', close: '閉じる',
    put: '中身', kinds: { game: 'ゲーム', novel: '小説', comic: '漫画', video: '映像', audiobook: 'オーディオブック' }, how: '接続方法', auto: '自動で判別',
    types: { watch: '動画リンク', website: 'ウェブページ', link: 'ファイルのリンク', opds: 'OPDS 書庫', komga: 'Komga', lanraragi: 'LANraragi', alist: 'AList / OpenList', webdav: 'WebDAV', smb: '共有フォルダー', 'http-index': 'ファイル一覧ページ', jellyfin: 'Jellyfin', emby: 'Emby', 'video-list': 'M3U リスト', 'video-service': '動画サービス', 'site-index': 'ウェブサイト', aggregate: '横断検索' },
    login: 'ログインが必要', user: 'ユーザー名', pass: 'パスワードかキー', signIn: 'ログイン', send: 'このまま接続',
    added: name => `追加しました：${name}`, already: name => `「${name}」はもう追加してあります`, tryType: type => `「${type}」で試す`, tryAuto: 'MeguLit に判別させる',
    empty: 'まだリソースがありません', origins: { manual: '自分で追加', import: '読み込み', config: '設定ファイルから', earlier: '以前に追加' }, signInFirst: '未ログイン',
    open: { system: '既定のブラウザー', app: 'MeguLit の中' }, openIn: '開く場所', go: '開く', on: name => `「${name}」を使う`, pick: name => `「${name}」を選ぶ`, all: 'すべて選ぶ',
    edit: '名前や内容を変更', again: 'ログインし直す', remove: '削除', save: '保存', cancel: 'キャンセル', name: '名前', where: 'アドレス',
    picked: n => `${n} 件を選択`, disable: '使わない', enable: '使う', removeNote: '削除。ダウンロードしたものは残ります', list: 'リソース', many: '複数選択', gone: (n, name) => n === 1 ? `「${name}」を削除しました` : `${n} 件を削除しました`, undo: '元に戻す', offline: 'つながりません', retry: '再試行', checking: '接続中…',
    import: 'リストを読み込む', export: 'リストを書き出す', reading: 'ファイルを読んでいます…', preview: (add, have, bad) => [`${add} 件を追加`, have ? `${have} 件は追加済み` : '', bad ? `${bad} 件は使えません` : ''].filter(Boolean).join('、'), does: { add: '追加します', have: '追加済み', bad: '使えません' }, doImport: n => `${n} 件を追加`, imported: n => `${n} 件を追加しました`, failedSome: n => `。${n} 件は保存できませんでした`,
    exported: n => `${n} 件を書き出しました。アカウントとパスワードは入っていません`, leftLocal: n => `。家の中だけで使える ${n} 件は除きました`, leftSecret: n => `。アドレスにキーが入っている ${n} 件は除きました`, leftUnread: n => `。${n} 件は読めませんでした`,
    errors: { RESOURCE_ADDRESS: 'アドレスが途中で切れていないか確かめてください', RESOURCE_ACCOUNT_IN_ADDRESS: 'アカウントはアドレスに書かず、下に入れてください', RESOURCE_LOGIN: 'ログインが必要です。アカウントを入れてください', RESOURCE_KIND: '中身を選んでください', RESOURCE_NOT_MATCHED: 'この方法ではつながりません', RESOURCE_TYPE: 'この接続方法はわかりません', RESOURCE_SCHEME: '読み込めるのは URL だけです', RESOURCE_HAVE: 'このアドレスはもう一覧にあります',
      HOSTED_DUPLICATE: '横断検索は一つだけです。先に前のものを削除してください', RESOURCE_GONE: 'これはもうありません', RESOURCE_OFF: 'これは使わない設定です', RESOURCE_FIXED: '設定ファイルにあるものです。そちらで変えてください', RESOURCE_SAVE: '保存できません。ディスクの空きを確かめてください', RESOURCE_FILE: 'リソースの一覧ファイルではありません', RESOURCE_FILE_SIZE: 'ファイルが大きすぎます', HOSTED_NETWORK: 'つながりません。アドレスとネットワークを確かめてください', HOSTED_AUTH: 'ユーザー名かパスワードが違います', HOSTED_INSECURE: '暗号化されていないアドレスです。アカウントがそのまま送られます', OPEN_FAILED: 'ブラウザーを開けませんでした' }, failed: 'うまくいきませんでした。もう一度試してください'
  }
};
export const resourceWords = locale => WORDS[locale] || WORDS.zh;
export const RESOURCE_KINDS = ['game', 'novel', 'comic', 'video', 'audiobook'];
/* 用户能选的连接方式，常见的在前 */
const TYPES = ['watch', 'website', 'webdav', 'alist', 'smb', 'http-index', 'link', 'opds', 'komga', 'lanraragi', 'jellyfin', 'emby', 'video-list', 'video-service', 'aggregate'];
/* 一看就是一个视频的链接：直接去放，放过的自己进库 */
const FILM = /\.(?:mp4|m4v|webm|mkv|mov|ts|m2ts|avi|m3u8)$/i;
const film = address => { try { const url = new URL(address); return /^https?:$/.test(url.protocol) && FILM.test(decodeURIComponent(url.pathname)); } catch { return false; } };
/* 这种连不上时最可能其实是哪种 */
const NEXT = { website: [], webdav: ['http-index', 'alist'], alist: ['webdav', 'website'], 'http-index': ['website', 'webdav'], link: ['website'], opds: ['komga', 'website'], komga: ['opds'], lanraragi: ['opds'], jellyfin: ['emby'], emby: ['jellyfin'], 'video-list': ['link', 'website'], 'video-service': ['website'], smb: [], aggregate: ['website'] };
const codeOf = error => String(error?.message || error).match(/(?:RESOURCE|HOSTED|VIDEO|BOOK_SITE|NOVEL|OPEN)_[A-Z_]+/)?.[0] || '';
export function resourceError(error, locale) {
  const w = resourceWords(locale), code = codeOf(error).replace(/^VIDEO_SERVER_(AUTH|INSECURE)$/, 'HOSTED_$1').replace(/^VIDEO_(?:SERVER|SERVICE|LINK)_OFFLINE$|^VIDEO_(?:SOURCE_SLOW|SERVICE_TIMEOUT)$/, 'HOSTED_NETWORK');
  if (w.errors[code]) return w.errors[code];
  return /^HOSTED_/.test(code) ? connectionError(error, connectionWords(locale)) : w.failed;
}
const svg = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { down: 'M7 10l5 5 5-5', close: 'M6.5 6.5l11 11M17.5 6.5l-11 11', edit: 'M5 19l.9-3.9L16.2 4.8l3 3L8.9 18.1zM14 7l3 3', power: 'M12 4v7.5M7.4 7.2a7 7 0 1 0 9.2 0', bin: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5' };
/* 只放一类的画那一类；放好几类的画一台服务器 */
const SERVER = svg('M4.5 5h15v6h-15zM4.5 13h15v6h-15zM8 8h.01M8 16h.01').replaceAll('"16"', '"20"');
const picture = kinds => kinds?.length === 1 && KIND_ART[kinds[0]] || SERVER;
/* 列表上只写是哪台机器，整条地址悬停和改的时候看得到 */
const host = at => { if (/^\\\\/.test(at)) return at.split('\\').slice(0, 3).join('\\'); try { return new URL(at).host.replace(/^www\./, '') || at; } catch { return at; } };
/* 试着连一下的结果：好的几分钟内不再问，坏的每次开窗口都重试 */
const reached = new Map(), FRESH = 5 * 60 * 1000, UNDO = 10000;
const askable = item => !item.disabled && !item.login && !['website', 'site-index', 'aggregate'].includes(item.type);

let current = null;
/* kinds：从哪一页进来就先选上哪一类；paths：拖到主窗口上的，直接加；onOpen(item)：把这条资源打开；onChange：列表变了
   本机那一半：onOpenLocal(kind, id)、onAdded({ games, shelf })、onDisc(paths)、onList(path)、onWatch(网址)、onFind('game' | 'book')、localError(kind, error) */
export function openResources({ api, locale, esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), toast = () => {}, kinds = [], type = 'auto', paths = [], onOpen, onChange, onClose, onOpenLocal, onAdded, onDisc, onList, onWatch, onFind, localError = async () => '', invoke = async () => null }) {
  if (current?.open) { if (paths.length) void current.take(paths); current.querySelector('[name=address]').focus(); return current; }
  const w = resourceWords(locale), lw = localWords(locale), call = (operation, values) => api('resource_library', { operation, locale, ...values });
  const d = current = document.createElement('dialog');
  d.className = 'remote-games-dialog rs-dialog'; d.setAttribute('aria-labelledby', 'rs-title');
  const chips = (chosen, label) => `<span class="rs-chips" role="group" aria-label="${esc(label)}">${RESOURCE_KINDS.map(kind => `<button type="button" class="rs-chip" data-kind="${kind}" aria-pressed="${chosen.includes(kind)}">${esc(w.kinds[kind])}</button>`).join('')}</span>`;
  const account = hidden => `<div class="rs-account" data-account ${hidden ? 'hidden' : ''}><input class="form-input" name="username" autocomplete="off" spellcheck="false" placeholder="${esc(w.user)}" aria-label="${esc(w.user)}"><input class="form-input" name="secret" type="password" autocomplete="new-password" placeholder="${esc(w.pass)}" aria-label="${esc(w.pass)}"></div>`;
  d.innerHTML = `<header class="rs-head"><h2 id="rs-title">${esc(w.title)}</h2><button type="button" class="rs-icon" data-close aria-label="${esc(w.close)}">${svg(ICON.close)}</button></header>
    <form class="rs-form" autocomplete="off"><div class="rs-line"><input class="form-input" name="address" spellcheck="false" placeholder="${esc(w.address)}" aria-label="${esc(w.address)}"><button type="submit" class="rg-cta">${esc(w.add)}</button><span class="rs-split" aria-hidden="true"></span><button type="button" class="secondary" data-pick-files>${esc(lw.files)}</button><button type="button" class="secondary" data-pick-folder>${esc(lw.folder)}</button></div>
      <div class="rs-options" data-find>${onFind ? `<button type="button" class="rs-quiet" data-find-kind="game">${esc(w.findGame)}</button><button type="button" class="rs-quiet" data-find-kind="book">${esc(w.findBook)}</button>` : ''}</div>
      <div class="rs-options" data-options hidden><span class="rs-label">${esc(w.put)}</span>${chips(kinds, w.put)}<span class="rs-gap"></span><button type="button" class="rs-quiet" data-login aria-expanded="false">${esc(w.login)}</button><button type="button" class="rs-quiet" data-type aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.how)}"></button></div>
      ${account(true)}<div class="rs-said" data-said role="status" aria-live="polite" hidden></div></form>
    <section class="rs-local" data-locals aria-live="polite" hidden></section>
    <section class="rs-body"><div class="rs-bulk" data-bulk></div><ul class="rs-list" data-list></ul></section>
    <footer class="rs-foot"><button type="button" class="secondary" data-import>${esc(w.import)}</button><button type="button" class="secondary" data-export>${esc(w.export)}</button><span data-foot role="status" aria-live="polite"></span><button type="button" class="rs-quiet" data-undo hidden>${esc(w.undo)}</button><input type="file" accept=".json,application/json" hidden></footer>`;
  const $ = selector => d.querySelector(selector), form = $('form'), said = $('[data-said]'), foot = $('[data-foot]'), list = $('[data-list]'), file = $('input[type=file]');
  let items = [], chosenType = type, picked = new Set(), editing = null, preview = null, busy = false, allowHttp = false, choosing = false, last = '', fresh = '', footText = '', gone = null;
  const preset = kinds.length > 0 || type !== 'auto', paste = form.elements.address;
  const local = d.local = mountLocalAdd({ host: $('[data-locals]'), dialog: d, api, invoke, locale, esc, say, errorText: localError, onAdded,
    onOpen: (kind, id) => { d.close(); onOpenLocal?.(kind, id); }, onDisc: list => { d.close(); onDisc?.(list); }, onList: file => { d.close(); onList?.(file); } });
  d.take = local.take;
  /* 粘的是网址才问「里面有什么」，平时这一格放别的入口，窗口高矮不变 */
  function settle() { const asks = preset || chosenType !== 'auto' || !!paste.value.trim() && !typedPaths(paste.value).length; $('[data-options]').hidden = !asks; $('[data-find]').hidden = asks; }

  /* ---------- 上面那一栏 ---------- */
  const pressed = root => [...root.querySelectorAll('[data-kind][aria-pressed=true]')].map(chip => chip.dataset.kind);
  const typeLabel = value => value === 'auto' ? w.auto : w.types[value] || value;
  function setType(value) { chosenType = value; $('[data-type]').innerHTML = `${esc(typeLabel(value))}${svg(ICON.down)}`; if (['jellyfin', 'emby'].includes(value)) showLogin(true); settle(); }
  function showLogin(open) { form.querySelector('[data-account]').hidden = !open; $('[data-login]').setAttribute('aria-expanded', String(open)); }
  function typeMenu(anchor, chosen, pick, { auto = true, only = TYPES } = {}) {
    openLibraryMenu({ anchor, drop: true, label: w.how, esc, host: d, items: [...(auto ? [{ id: 'auto', label: w.auto, checked: chosen === 'auto' }] : []), ...only.map(id => ({ id, label: w.types[id], checked: chosen === id }))], onPick: pick });
  }
  /* actions：[文字, 点了做什么]，跟在说明后面 */
  function say(text, tone = '', actions = []) {
    said.hidden = !text; said.dataset.tone = tone; said.replaceChildren(text);
    for (const [label, run] of actions) { const button = document.createElement('button'); button.type = 'button'; button.className = 'rs-quiet'; button.textContent = label; button.onclick = run; said.append(button); }
  }
  async function add() {
    if (busy) return;
    const address = form.elements.address.value.trim(), chosen = pressed(form);
    if (!address) { form.elements.address.focus(); return; }
    const typed = chosenType === 'auto' ? typedPaths(address) : [];
    if (typed.length) { paste.value = ''; settle(); await local.take(typed); return; }
    if (onWatch && (chosenType === 'watch' || chosenType === 'auto' && film(address))) { const url = /^https?:/i.test(address) ? address : 'https://' + address; d.close(); onWatch(url); return; }
    busy = true; form.toggleAttribute('data-busy', true); form.querySelector('[type=submit]').disabled = true; say(w.adding);
    try {
      await settleGone();
      const open = !form.querySelector('[data-account]').hidden;
      const saved = await call('save', { address, type: chosenType, kinds: chosen, allowHttp, ...(open ? { username: form.elements.username.value, secret: form.elements.secret.value } : {}) });
      say(saved.already ? w.already(saved.item.name) : w.added(saved.item.name), 'good', onWatch && saved.item.type === 'website' && saved.item.kinds.every(kind => kind === 'video') ? [[w.play, () => { d.close(); onWatch(/^https?:/i.test(address) ? address : 'https://' + address); }]] : []);
      form.elements.address.value = form.elements.username.value = form.elements.secret.value = ''; allowHttp = false; showLogin(false); setType('auto'); for (const chip of form.querySelectorAll('[data-kind]')) chip.setAttribute('aria-pressed', 'false');
      fresh = saved.id; await load(); list.querySelector(`[data-id="${CSS.escape(saved.id)}"]`)?.scrollIntoView({ block: 'nearest' });
      onChange?.();
    } catch (error) { problem(error); }
    finally { busy = false; form.removeAttribute('data-busy'); form.querySelector('[type=submit]').disabled = false; }
  }
  function problem(error) {
    const code = codeOf(error), use = value => () => { setType(value); void add(); }, text = resourceError(error, locale);
    if (/_LOGIN$|_AUTH$/.test(code)) { showLogin(true); (form.elements.username.value ? form.elements.secret : form.elements.username).focus(); say(text, 'bad'); return; }
    if (/_INSECURE$/.test(code)) { say(text, 'bad', [[w.send, () => { allowHttp = true; void add(); }]]); return; }
    /* 本机清单里的入口和聚合搜索，用之前要先看过那份说明 */
    if (code === 'HOSTED_CONSENT') { say(''); void import('./remote-games.js').then(m => m.askSiteConsent({ api, locale })).then(yes => { if (yes) void add(); }); return; }
    if (code === 'RESOURCE_KIND') { form.querySelector('.rs-chips').animate?.([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 160 }); say(text, 'bad'); return; }
    if (code === 'RESOURCE_ADDRESS' || code === 'RESOURCE_ACCOUNT_IN_ADDRESS') { if (code.endsWith('IN_ADDRESS')) showLogin(true); say(text, 'bad'); form.elements.address.focus(); return; }
    /* 认不出来或者按选的方式连不上：说清楚，再给两条路 */
    const other = chosenType === 'auto' ? ['website'] : NEXT[chosenType] || [];
    say(text, 'bad', [...(chosenType === 'auto' ? [] : [[w.tryAuto, use('auto')]]), ...other.map(value => [w.tryType(w.types[value]), use(value)])]);
  }
  form.onsubmit = event => { event.preventDefault(); void add(); };
  form.elements.address.oninput = () => { allowHttp = false; if (!busy) say(''); settle(); };
  $('[data-pick-files]').onclick = () => void local.pickFiles(); $('[data-pick-folder]').onclick = () => void local.pickFolder();
  $('[data-find]').onclick = event => { const kind = event.target.closest('[data-find-kind]')?.dataset.findKind; if (kind) { d.close(); onFind(kind); } };
  $('[data-login]').onclick = () => { const open = form.querySelector('[data-account]').hidden; showLogin(open); if (open) form.elements.username.focus(); };
  $('[data-type]').onclick = event => typeMenu(event.currentTarget, chosenType, setType);
  setType(chosenType);

  /* ---------- 列表 ---------- */
  const kindText = one => one.kinds.map(kind => w.kinds[kind]).join(locale === 'en' ? ', ' : '、');
  const place = at => at ? `<span class="rs-place" title="${esc(at)}">${esc(host(at))}</span>` : '';
  /* 左边是名字和里面有什么，右边一栏是怎么连的、在哪台机器；窄窗口把机器名并到左边 */
  const words = (one, name, under) => `<span class="rs-who">${name}<span class="rs-under">${under}</span></span>`;
  const from = one => `<span class="rs-from"><span>${esc(w.types[one.type] || one.type || '')}</span>${place(one.address)}</span>`;
  const act1 = (data, label, tip, icon) => `<button type="button" class="rs-icon" ${data} aria-label="${esc(label)}" title="${esc(tip)}">${svg(icon)}</button>`;
  const state = item => {
    if (item.disabled) return `<button type="button" class="rs-quiet" data-on aria-label="${esc(w.on(item.name))}">${esc(w.enable)}</button>`;
    if (item.login) return `<button type="button" class="rs-quiet" data-sign>${esc(w.signIn)}</button>`;
    const seen = reached.get(item.id);
    if (!seen?.error) return '';
    const auth = /_(AUTH|LOGIN)$/.test(codeOf(seen.error));
    return `<span class="rs-bad" title="${esc(resourceError(seen.error, locale))}">${esc(auth ? w.signInFirst : w.offline)}</span><button type="button" class="rs-quiet" ${auth ? 'data-sign' : 'data-retry'}>${esc(auth ? w.signIn : w.retry)}</button>`;
  };
  const row = item => {
    const edit = editing?.id === item.id ? editing : null;
    return `<li class="rs-row" data-id="${esc(item.id)}"${item.disabled ? ' data-off' : ''}${fresh === item.id ? ' data-fresh' : ''}${picked.has(item.id) ? ' data-picked' : ''}${edit ? ' data-editing' : ''}><div class="rs-it"><label class="rs-mark"><input type="checkbox" data-pick aria-label="${esc(w.pick(item.name))}" ${picked.has(item.id) ? 'checked' : ''}>${picture(item.kinds)}</label>
      ${words(item, `<button type="button" class="rs-name" data-go ${item.disabled && !selecting() ? 'disabled' : ''}>${esc(item.name)}</button>`, `<span>${esc(kindText(item))}</span>${item.address ? `<span class="rs-near" aria-hidden="true">${esc(host(item.address))}</span>` : ''}`)}
      <span class="rs-state" data-state-of>${state(item)}</span>${from(item)}
      <span class="rs-acts">${act1('data-edit-this', w.edit + ' ' + item.name, w.edit, ICON.edit)}${item.disabled ? '<span class="rs-hole"></span>' : act1('data-halt', w.disable + ' ' + item.name, w.disable, ICON.power)}${act1('data-remove', w.remove + ' ' + item.name, w.removeNote, ICON.bin)}</span></div>${edit ? editor(item, edit) : ''}</li>`;
  };
  const selecting = () => choosing || picked.size > 0;
  const mayLogin = item => !item.fixed && !['website', 'link', 'smb', 'site-index', 'aggregate', 'video-list', 'video-service'].includes(item.type);
  const line = (label, body) => `<div class="rs-field"><span>${esc(label)}</span>${body}</div>`;
  const editor = (item, edit) => edit.mode === 'login'
    ? `<form class="rs-edit" data-edit>${account(false)}<div class="rs-actions"><button type="button" class="secondary" data-cancel>${esc(w.cancel)}</button><button type="submit" class="rg-cta">${esc(w.signIn)}</button></div><p class="rs-said" data-tone="bad" hidden></p></form>`
    : `<form class="rs-edit" data-edit>${line(w.name, `<input class="form-input" name="name" maxlength="100" value="${esc(item.name)}" aria-label="${esc(w.name)}">`)}${item.fixed || item.type === 'aggregate' ? '' : line(w.where, `<input class="form-input" name="address" spellcheck="false" maxlength="2048" value="${esc(edit.address)}" aria-label="${esc(w.where)}">`) + line(w.put, chips(item.kinds, w.put)) + line(w.how, `<button type="button" class="rs-chip" data-edit-type aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.how)}">${esc(typeLabel(edit.type))}${svg(ICON.down)}</button>`)}${item.open ? line(w.openIn, `<span class="rs-chips" role="group" aria-label="${esc(w.openIn)}">${['system', 'app'].map(id => `<button type="button" class="rs-chip" data-open="${id}" aria-pressed="${item.open === id}">${esc(w.open[id])}</button>`).join('')}</span>`) : ''}<div class="rs-actions">${mayLogin(item) ? `<button type="button" class="rs-quiet" data-sign>${esc(item.login ? w.signIn : w.again)}</button>` : ''}<span class="rs-origin">${esc(w.origins[item.origin] || '')}</span><button type="button" class="secondary" data-cancel>${esc(w.cancel)}</button><button type="submit" class="rg-cta">${esc(w.save)}</button></div><p class="rs-said" data-tone="bad" hidden></p></form>`;
  function paint() {
    closeLibraryMenu(d);
    d.toggleAttribute('data-preview', !!preview);
    if (preview) { paintPreview(); return; }
    picked = new Set([...picked].filter(id => items.some(item => item.id === id)));
    if (!items.length) choosing = false;
    const all = items.length && picked.size === items.length, on = selecting(), none = picked.size ? '' : 'disabled';
    d.toggleAttribute('data-selecting', on);
    $('[data-bulk]').hidden = !items.length;
    $('[data-bulk]').innerHTML = !items.length ? '' : on
      ? `<label><span class="rs-mark"><input type="checkbox" data-all ${all ? 'checked' : ''}></span><span>${esc(picked.size ? w.picked(picked.size) : w.all)}</span></label><span class="rs-gap"></span><button type="button" class="rs-chip" data-do="enable" ${none}>${esc(w.enable)}</button><button type="button" class="rs-chip" data-do="disable" ${none}>${esc(w.disable)}</button><button type="button" class="rs-chip" data-do="remove" ${none}>${esc(w.remove)}</button><button type="button" class="rs-quiet" data-done>${esc(w.cancel)}</button>`
      : `<strong>${esc(w.list)}</strong><span>${items.length}</span><span class="rs-gap"></span>${items.length > 1 ? `<button type="button" class="rs-quiet" data-many>${esc(w.many)}</button>` : ''}`;
    if (on && items.length) $('[data-all]').indeterminate = picked.size > 0 && !all;
    list.innerHTML = items.length ? items.map(row).join('') : `<li class="rs-empty"><span>${SERVER}${esc(w.empty)}</span></li>`;
    $('[data-export]').disabled = !items.length;
  }
  /* 一条一条问，连不上的只改那一行，不动正在填的东西 */
  let asks = [], asked = 0;
  const showState = id => { const item = items.find(one => one.id === id), cell = item && list.querySelector(`[data-id="${CSS.escape(id)}"] [data-state-of]`); if (cell && !preview) cell.innerHTML = state(item); };
  async function check(id) {
    let error = null;
    try { await call('check', { id }); } catch (reason) { error = reason; }
    if (/RESOURCE_(GONE|OFF)$/.test(codeOf(error))) return;
    reached.set(id, { error, at: Date.now() }); if (d.isConnected) showState(id);
  }
  async function pump() { asked++; try { while (asks.length && d.isConnected) await check(asks.shift()); } finally { asked--; } }
  function look() {
    for (const item of items) { const seen = reached.get(item.id); if (askable(item) && !looked.has(item.id) && (!seen || seen.error || Date.now() - seen.at > FRESH)) { looked.add(item.id); asks.push(item.id); } }
    while (asked < 3 && asks.length) void pump();
  }
  const looked = new Set();
  const keep = found => found.filter(item => !gone?.ids.has(item.id));
  async function load() { const got = await call('list'); items = keep(got.items); if (d.isConnected) { paint(); look(); } }
  function showFoot() { const names = gone && [...gone.ids.values()]; foot.textContent = footText || (names ? w.gone(names.length, names[0]) : ''); $('[data-undo]').hidden = !gone; }
  const note = (text, tone = '') => { footText = text; foot.dataset.tone = tone; showFoot(); };
  async function act(work) { try { await work(); note(''); onChange?.(); } catch (error) { note(resourceError(error, locale), 'bad'); } await load().catch(() => {}); }
  /* 删除先从列表上拿掉，过一会儿或关窗口时才真的删，这之前都能撤销 */
  function drop(chosen) {
    if (!chosen.length) return;
    gone ||= { ids: new Map() };
    for (const item of chosen) { gone.ids.set(item.id, item.name); picked.delete(item.id); if (editing?.id === item.id) editing = null; }
    choosing = false; items = keep(items); note(''); paint(); $('[data-undo]').focus({ preventScroll: true }); wait();
  }
  function wait() { clearTimeout(gone.timer); gone.timer = setTimeout(() => { if (!gone) return; if ($('[data-undo]').matches(':hover, :focus-visible')) wait(); else void settleGone(); }, UNDO); }
  async function settleGone() {
    if (!gone) return;
    const mine = gone; clearTimeout(mine.timer); $('[data-undo]').hidden = true;
    if (mine.work) return mine.work;
    return mine.work = (async () => {
      let failed = false;
      try { failed = (await call('bulk', { ids: [...mine.ids.keys()], does: 'remove' })).failed.length > 0; } catch { failed = true; }
      if (gone === mine) gone = null;
      if (d.isConnected) { if (failed) { note(w.failed, 'bad'); await load().catch(() => {}); } else showFoot(); }
      onChange?.();
    })();
  }
  $('[data-undo]').onclick = async () => { if (!gone || gone.work) return; clearTimeout(gone.timer); const back = [...gone.ids.keys()]; gone = null; note(''); await load().catch(() => {}); list.querySelector(`[data-id="${CSS.escape(back[0])}"] [data-go]`)?.focus(); };
  const itemOf = node => items.find(item => item.id === node.closest('[data-id]')?.dataset.id);
  async function edit(item, mode) {
    let address = '';
    if (mode === 'edit' && !item.fixed && item.type !== 'aggregate') { try { ({ address } = await call('address', { id: item.id })); } catch (error) { note(resourceError(error, locale), 'bad'); return; } }
    editing = { id: item.id, mode, type: item.type, address }; paint(); list.querySelector('[data-edit] input')?.focus(); list.querySelector('[data-edit]')?.scrollIntoView({ block: 'nearest' });
  }
  list.onclick = event => {
    /* 整行都能点开，不用对准字；选的时候点哪里都是选 */
    if (event.target.closest('.rs-mark, .rs-edit :not(button)') && !event.target.closest('button')) { if (event.shiftKey) reach = true; return; }
    const button = event.target.closest('button') || event.target.closest('.rs-it')?.querySelector('[data-go]:enabled'), item = button && itemOf(button);
    if (!item) return;
    const { dataset } = button;
    if (selecting() && 'go' in dataset) { reach = event.shiftKey; choose(item, !picked.has(item.id)); list.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-go]`)?.focus(); return; }
    if ('kind' in dataset) button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
    else if ('open' in dataset) for (const one of button.parentNode.children) one.setAttribute('aria-pressed', String(one === button));
    else if ('go' in dataset) { if (item.login) void edit(item, 'login'); else void go(item); }
    else if ('sign' in dataset) void edit(item, 'login');
    else if ('retry' in dataset) { button.parentNode.textContent = w.checking; void check(item.id).then(() => list.querySelector(`[data-id="${CSS.escape(item.id)}"] :is([data-retry], [data-go])`)?.focus()); }
    else if ('cancel' in dataset) { editing = null; paint(); list.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-edit-this]`)?.focus(); }
    else if ('editType' in dataset) typeMenu(button, editing.type, value => { editing.type = value; button.innerHTML = esc(typeLabel(value)) + svg(ICON.down); }, { auto: false, only: TYPES.filter(one => one !== 'watch').filter(one => one === item.type || !['jellyfin', 'emby'].includes(one)) });
    else if ('editThis' in dataset) { if (editing?.id === item.id) { editing = null; paint(); list.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-edit-this]`)?.focus(); } else void edit(item, 'edit'); }
    else if ('remove' in dataset) drop([item]);
    else if ('halt' in dataset || 'on' in dataset) void act(() => call('update', { id: item.id, disabled: 'halt' in dataset })).then(() => list.querySelector(`[data-id="${CSS.escape(item.id)}"] :is([data-halt], [data-on])`)?.focus());
  };
  /* 按住 Shift 从上一条选到这一条 */
  let reach = false;
  function choose(item, yes) {
    const at = items.indexOf(item), from = reach ? items.findIndex(one => one.id === last) : -1;
    for (const one of from < 0 ? [item] : items.slice(Math.min(at, from), Math.max(at, from) + 1)) if (yes) picked.add(one.id); else picked.delete(one.id);
    reach = false; last = item.id; editing = null; paint();
  }
  list.onchange = event => {
    const item = itemOf(event.target);
    if (!item || !event.target.matches('[data-pick]')) return;
    choose(item, event.target.checked); list.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-pick]`)?.focus();
  };
  list.onsubmit = async event => {
    event.preventDefault();
    const box = event.target, item = itemOf(box), line = box.querySelector('.rs-said'), button = box.querySelector('[type=submit]');
    button.disabled = true;
    try {
      if (editing.mode === 'login') await call('login', { id: item.id, username: box.elements.username.value, secret: box.elements.secret.value, allowHttp: editing.allowHttp === true });
      else await call('update', { id: item.id, name: box.elements.name.value, ...(box.elements.address && box.elements.address.value.trim() !== editing.address ? { address: box.elements.address.value, allowHttp: editing.allowHttp === true } : {}), ...(box.querySelector('[data-kind]') ? { kinds: pressed(box) } : {}), ...(box.querySelector('[data-open][aria-pressed=true]') ? { open: box.querySelector('[data-open][aria-pressed=true]').dataset.open } : {}), ...(editing.type !== item.type ? { type: editing.type } : {}) });
      editing = null; reached.delete(item.id); looked.delete(item.id); await load(); onChange?.();
    } catch (error) {
      if (!box.isConnected) return;
      line.hidden = false; line.textContent = resourceError(error, locale); button.disabled = false;
      if (/_INSECURE$/.test(codeOf(error))) { editing.allowHttp = true; button.textContent = w.send; }
    }
  };
  $('[data-bulk]').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('many' in button.dataset) { choosing = true; editing = null; paint(); $('[data-all]').focus(); }
    else if ('done' in button.dataset) { leave(); }
    else if (button.dataset.do === 'remove') drop(items.filter(item => picked.has(item.id)));
    else if ('do' in button.dataset) void act(async () => { const done = await call('bulk', { ids: [...picked], does: button.dataset.do }); if (done.failed.length) throw Error(''); });
  };
  function leave() { choosing = false; picked.clear(); paint(); ($('[data-many]') || $('[data-go]'))?.focus(); }
  /* Esc 先收起多选和正在改的，再关窗口 */
  d.addEventListener('cancel', event => { if (preview || !selecting() && !editing) return; event.preventDefault(); if (selecting()) leave(); else { const { id } = editing; editing = null; paint(); list.querySelector(`[data-id="${CSS.escape(id)}"] [data-edit-this]`)?.focus(); } });
  $('[data-bulk]').onchange = event => { if (!event.target.matches('[data-all]')) return; choosing = true; picked = new Set(event.target.checked ? items.map(item => item.id) : []); paint(); $('[data-all]')?.focus(); };
  form.querySelector('.rs-chips').onclick = event => { const chip = event.target.closest('[data-kind]'); if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')); };
  async function go(item) {
    try {
      const result = item.type === 'website' ? await call('open', { id: item.id }) : null;
      if (!result || result.opened === 'novel') { d.close(); await onOpen?.(item, result); }
    } catch (error) { note(resourceError(error, locale), 'bad'); }
  }

  /* ---------- 导入导出 ---------- */
  function paintPreview() {
    const count = does => preview.items.filter(item => item.does === does).length, add = count('add');
    d.removeAttribute('data-selecting'); $('[data-bulk]').hidden = false;
    $('[data-bulk]').innerHTML = `<strong>${esc(w.preview(add, count('have'), count('bad')))}</strong><span class="rs-gap"></span><button type="button" class="secondary" data-stop>${esc(w.cancel)}</button><button type="button" class="rg-cta" data-write ${add ? '' : 'disabled'}>${esc(w.doImport(add))}</button>`;
    list.innerHTML = preview.items.map(item => `<li class="rs-row" data-does="${item.does}"><div class="rs-it"><span class="rs-mark">${picture(item.kinds)}</span>${words(item, `<span class="rs-name">${esc(item.name || item.address || '—')}</span>`, item.problem ? `<span>${esc(w.errors[item.problem] || w.failed)}</span>` : `<span>${esc(kindText(item))}</span><span class="rs-near" aria-hidden="true">${esc(host(item.address))}</span>`)}<span class="rs-state"></span>${item.problem ? '<span class="rs-from"></span>' : from(item)}<span class="rs-does">${esc(w.does[item.does])}</span></div></li>`).join('');
    $('[data-stop]').onclick = event => { event.stopPropagation(); preview = null; paint(); };
    $('[data-write]').onclick = async event => {
      event.stopPropagation(); const button = event.currentTarget; button.disabled = true;
      try { const done = await call('import', { text: preview.text }); preview = null; items = keep(done.items); note(w.imported(done.added) + (done.failed ? w.failedSome(done.failed) : '')); paint(); look(); onChange?.(); }
      catch (error) { note(resourceError(error, locale), 'bad'); button.disabled = false; }
    };
  }
  $('[data-import]').onclick = () => file.click();
  file.onchange = async () => {
    const one = file.files[0]; file.value = '';
    if (!one) return;
    note(w.reading);
    try {
      if (one.size > 1024 * 1024) throw Error('RESOURCE_FILE_SIZE');
      await settleGone();
      const text = await one.text(), { items: found } = await call('preview', { text });
      preview = { text, items: found }; say(''); note(''); paint();
    } catch (error) { note(resourceError(error, locale), 'bad'); }
  };
  $('[data-export]').onclick = async () => {
    try {
      await settleGone();
      const { text, count, left } = await call('export'), link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); link.download = 'megulit-resources.json';
      d.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      note(w.exported(count) + (left.local ? w.leftLocal(left.local) : '') + (left.secret ? w.leftSecret(left.secret) : '') + (left.unread ? w.leftUnread(left.unread) : ''));
    } catch (error) { note(resourceError(error, locale), 'bad'); }
  };
  $('[data-close]').onclick = () => d.close();
  /* 拖文件、文件夹、网址进来 */
  let undrop = () => {}; void import('./video-player.js').then(m => { if (d.isConnected) undrop = m.onDrop(invoke, list => void local.take(list)); });
  d.ondragover = event => { if ([...event.dataTransfer?.types || []].some(kind => ['Files', 'text/uri-list'].includes(kind))) { event.preventDefault(); event.stopPropagation(); } };
  d.ondrop = event => {
    event.preventDefault(); event.stopPropagation();
    const list = [...event.dataTransfer?.files || []].map(one => one.path).filter(Boolean), url = (event.dataTransfer?.getData('text/uri-list') || '').split(/\r?\n/).find(one => /^https?:/i.test(one));
    if (list.length) void local.take(list); else if (url) { paste.value = url; paste.oninput(); paste.focus(); }
  };
  d.addEventListener('close', () => { asks = []; void settleGone(); undrop(); local.close(); closeLibraryMenu(d); if (current === d) current = null; d.remove(); onClose?.(); }, { once: true });
  document.body.append(d); d.showModal(); form.elements.address.focus();
  if (paths.length) void local.take(paths);
  paint(); load().catch(error => note(resourceError(error, locale), 'bad'));
  return d;
}
