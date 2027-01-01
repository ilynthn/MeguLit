// SPDX-License-Identifier: GPL-3.0-or-later
/* 「添加」：一个窗口。选文件、选文件夹、拖进来、粘贴路径，就加进库（local-add.js）；粘贴网址就加进下面的资源列表。
   库左下角的「添加」、搜索结果上方、首页和空库的按钮都从这里进。
   服务端在 services/resources/。用户自己选的内容类型和连接方式总是算数，没选的才自动认。 */
import { openLibraryMenu, closeLibraryMenu } from './library-menu.js';
import { localWords, mountLocalAdd, typedPaths } from './local-add.js';
import { protocolIcon, connectionWords, connectionError } from './remote-connections.js';

const WORDS = {
  zh: {
    title: '添加', address: '粘贴网址、NAS 地址，或者电脑上的路径', findGame: '找游戏', findBook: '找小说和漫画', play: '直接放', add: '添加', adding: '正在看这是什么…', close: '关闭',
    put: '里面有', kinds: { game: '游戏', novel: '小说', comic: '漫画', video: '影视', audiobook: '有声书' }, how: '连接方式', auto: '自动识别',
    types: { watch: '视频链接', website: '网页', link: '文件链接', opds: 'OPDS 书库', komga: 'Komga', lanraragi: 'LANraragi', alist: 'AList / OpenList', webdav: 'WebDAV', smb: '共享文件夹', 'http-index': '目录网页', jellyfin: 'Jellyfin', emby: 'Emby', 'video-list': 'M3U 列表', 'video-service': '视频服务', 'site-index': '网站', aggregate: '聚合搜索' },
    login: '要登录', user: '用户名', pass: '密码或密钥', signIn: '登录', send: '照样连接',
    added: name => `加好了：${name}`, already: name => `「${name}」之前就加过了`, tryType: type => `换成「${type}」试试`, tryAuto: '让 MeguLit 自动认',
    empty: '还没有资源', origins: { manual: '自己加的', import: '导入的', config: '配置文件写入的', earlier: '以前加的' }, signInFirst: '还没登录',
    open: { system: '默认浏览器', app: 'MeguLit 里' }, openIn: '用什么打开', go: '打开', on: name => `启用「${name}」`, more: name => `「${name}」的操作`, pick: name => `选中「${name}」`, all: '全选',
    edit: '修改', again: '重新登录', remove: '删除', save: '保存', cancel: '取消', name: '名字', where: '地址',
    picked: n => `选了 ${n} 条`, disable: '停用', enable: '启用', removeAsk: n => n === 1 ? '删掉这一条？' : `删掉这 ${n} 条？`, removeNote: '下载好的东西都还在', keep: '不删',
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
    open: { system: 'Default browser', app: 'In MeguLit' }, openIn: 'Open with', go: 'Open', on: name => `Use ${name}`, more: name => `Actions for ${name}`, pick: name => `Select ${name}`, all: 'Select all',
    edit: 'Edit', again: 'Sign in again', remove: 'Delete', save: 'Save', cancel: 'Cancel', name: 'Name', where: 'Address',
    picked: n => `${n} selected`, disable: 'Turn off', enable: 'Turn on', removeAsk: n => n === 1 ? 'Delete this one?' : `Delete these ${n}?`, removeNote: 'Everything you downloaded stays', keep: 'Keep',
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
    open: { system: '既定のブラウザー', app: 'MeguLit の中' }, openIn: '開く場所', go: '開く', on: name => `「${name}」を使う`, more: name => `「${name}」の操作`, pick: name => `「${name}」を選ぶ`, all: 'すべて選ぶ',
    edit: '変更', again: 'ログインし直す', remove: '削除', save: '保存', cancel: 'キャンセル', name: '名前', where: 'アドレス',
    picked: n => `${n} 件を選択`, disable: '使わない', enable: '使う', removeAsk: n => n === 1 ? 'これを削除しますか？' : `この ${n} 件を削除しますか？`, removeNote: 'ダウンロードしたものは残ります', keep: '残す',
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
const ICON = { down: 'M7 10l5 5 5-5', more: 'M6 12h.01M12 12h.01M18 12h.01', close: 'M6.5 6.5l11 11M17.5 6.5l-11 11', play: 'M8 5.5v13l10-6.5z', lock: 'M6.5 11h11v8.5h-11zM9 11V8a3 3 0 0 1 6 0v3' };
const ART = { jellyfin: ICON.play, emby: ICON.play, 'video-list': ICON.play, 'video-service': ICON.play };
const picture = type => ART[type] ? svg(ART[type]).replace(/"16"/g, '"20"') : protocolIcon(type);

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
    <footer class="rs-foot"><button type="button" class="secondary" data-import>${esc(w.import)}</button><button type="button" class="secondary" data-export>${esc(w.export)}</button><span data-foot role="status" aria-live="polite"></span><input type="file" accept=".json,application/json" hidden></footer>`;
  const $ = selector => d.querySelector(selector), form = $('form'), said = $('[data-said]'), foot = $('[data-foot]'), list = $('[data-list]'), file = $('input[type=file]');
  let items = [], chosenType = type, picked = new Set(), editing = null, preview = null, busy = false, allowHttp = false, asking = false, fresh = '';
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
  const meta = item => [item.kinds.map(kind => w.kinds[kind]).join(locale === 'en' ? ', ' : '、'), w.types[item.type] || item.type, item.login ? w.signInFirst : w.origins[item.origin]].filter(Boolean);
  /* 长地址中间省略：开头是哪台机器，结尾是哪个文件夹，都看得见 */
  const place = at => at ? `<span class="rs-place" title="${esc(at)}"><span>${esc(at.slice(0, -16))}</span><span>${esc(at.slice(-16))}</span></span>` : '';
  const row = item => {
    const name = esc(item.name), edit = editing?.id === item.id ? editing : null;
    return `<li class="rs-row" data-id="${esc(item.id)}"${item.disabled ? ' data-off' : ''}${fresh === item.id ? ' data-fresh' : ''}><div class="rs-main"><input type="checkbox" data-pick aria-label="${esc(w.pick(item.name))}" ${picked.has(item.id) ? 'checked' : ''}>
      <span class="rs-art">${picture(item.type)}</span><span class="rs-text"><button type="button" class="rs-name" data-go ${item.disabled ? 'disabled' : ''}>${name}</button><span class="rs-meta">${meta(item).map(part => `<span>${esc(part)}</span>`).join('')}${place(item.address)}</span></span>
      ${item.login ? `<button type="button" class="rs-quiet" data-sign>${esc(w.signIn)}</button>` : item.open ? `<button type="button" class="rs-quiet" data-open aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.openIn)}">${esc(w.open[item.open])}${svg(ICON.down)}</button>` : ''}
      <input type="checkbox" class="switch" data-on aria-label="${esc(w.on(item.name))}" ${item.disabled ? '' : 'checked'}><button type="button" class="rs-icon" data-more aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.more(item.name))}">${svg(ICON.more)}</button></div>${edit ? editor(item, edit) : ''}</li>`;
  };
  const editor = (item, edit) => edit.mode === 'login'
    ? `<form class="rs-edit" data-edit>${account(false)}<div class="rs-actions"><button type="button" class="secondary" data-cancel>${esc(w.cancel)}</button><button type="submit" class="rg-cta">${esc(w.signIn)}</button></div><p class="rs-said" data-tone="bad" hidden></p></form>`
    : `<form class="rs-edit" data-edit><div class="rs-options"><input class="form-input" name="name" maxlength="100" value="${esc(item.name)}" aria-label="${esc(w.name)}">${item.fixed || item.type === 'aggregate' ? '' : `<input class="form-input" name="address" spellcheck="false" maxlength="2048" value="${esc(edit.address)}" aria-label="${esc(w.where)}">${chips(item.kinds, w.put)}<button type="button" class="rs-quiet" data-edit-type aria-haspopup="menu" aria-expanded="false" aria-label="${esc(w.how)}">${esc(typeLabel(edit.type))}${svg(ICON.down)}</button>`}</div><div class="rs-actions"><button type="button" class="secondary" data-cancel>${esc(w.cancel)}</button><button type="submit" class="rg-cta">${esc(w.save)}</button></div><p class="rs-said" data-tone="bad" hidden></p></form>`;
  function paint() {
    closeLibraryMenu(d);
    d.toggleAttribute('data-preview', !!preview);
    if (preview) { paintPreview(); return; }
    picked = new Set([...picked].filter(id => items.some(item => item.id === id)));
    const all = items.length && picked.size === items.length, several = picked.size > 0;
    $('[data-bulk]').hidden = !items.length;
    $('[data-bulk]').toggleAttribute('data-on', several);
    $('[data-bulk]').innerHTML = !items.length ? '' : asking ? `<span class="rs-ask"><strong>${esc(w.removeAsk(picked.size))}</strong>${esc(w.removeNote)}</span><button type="button" class="secondary" data-keep>${esc(w.keep)}</button><button type="button" class="secondary danger" data-do="remove">${esc(w.remove)}</button>`
      : `<label><input type="checkbox" data-all ${all ? 'checked' : ''}><span>${esc(several ? w.picked(picked.size) : w.all)}</span></label>${several ? `<span class="rs-gap"></span><button type="button" class="secondary" data-do="enable">${esc(w.enable)}</button><button type="button" class="secondary" data-do="disable">${esc(w.disable)}</button><button type="button" class="secondary danger" data-ask>${esc(w.remove)}</button>` : ''}`;
    if (items.length) { const box = $('[data-all]'); if (box) box.indeterminate = several && !all; }
    list.innerHTML = items.length ? items.map(row).join('') : `<li class="rs-empty">${esc(w.empty)}</li>`;
    $('[data-export]').disabled = !items.length;
  }
  async function load() { ({ items } = await call('list')); if (d.isConnected) paint(); }
  const note = (text, tone = '') => { foot.textContent = text; foot.dataset.tone = tone; };
  async function act(work) { try { await work(); note(''); onChange?.(); } catch (error) { note(resourceError(error, locale), 'bad'); } await load().catch(() => {}); }
  const itemOf = node => items.find(item => item.id === node.closest('[data-id]')?.dataset.id);
  async function edit(item, mode) {
    let address = '';
    if (mode === 'edit' && !item.fixed && item.type !== 'aggregate') { try { ({ address } = await call('address', { id: item.id })); } catch (error) { note(resourceError(error, locale), 'bad'); return; } }
    editing = { id: item.id, mode, type: item.type, address }; paint(); list.querySelector('[data-edit] input')?.focus(); list.querySelector('[data-edit]')?.scrollIntoView({ block: 'nearest' });
  }
  list.onclick = event => {
    /* 名字和下面那行都能点，不用对准字 */
    const button = event.target.closest('button') || event.target.closest('.rs-text, .rs-art')?.closest('.rs-main').querySelector('[data-go]:enabled'), item = button && itemOf(button);
    if (!item) return;
    const { dataset } = button;
    if ('kind' in dataset) button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
    else if ('go' in dataset) { if (item.login) void edit(item, 'login'); else void go(item); }
    else if ('sign' in dataset) edit(item, 'login');
    else if ('cancel' in dataset) { editing = null; paint(); }
    else if ('editType' in dataset) typeMenu(button, editing.type, value => { editing.type = value; button.innerHTML = esc(typeLabel(value)) + svg(ICON.down); }, { auto: false, only: TYPES.filter(one => one !== 'watch').filter(one => one === item.type || !['jellyfin', 'emby'].includes(one)) });
    else if ('open' in dataset) openLibraryMenu({ anchor: button, drop: true, label: w.openIn, esc, host: d, items: ['system', 'app'].map(id => ({ id, label: w.open[id], checked: item.open === id })), onPick: open => act(() => call('update', { id: item.id, open })) });
    else if ('more' in dataset) openLibraryMenu({ anchor: button, drop: true, label: w.more(item.name), esc, host: d,
      items: [{ id: 'go', label: w.go, disabled: item.disabled || item.login }, { id: 'edit', label: w.edit }, ...(['website', 'link', 'smb', 'site-index', 'aggregate', 'video-list', 'video-service'].includes(item.type) ? [] : [{ id: 'login', label: item.login ? w.signIn : w.again }]), 'sep', { id: 'remove', label: w.remove, danger: true }],
      onPick: id => { if (id === 'go') void go(item); else if (id === 'remove') { picked = new Set([item.id]); asking = true; paint(); $('[data-keep]').focus(); } else edit(item, id); } });
  };
  list.onchange = event => {
    const item = itemOf(event.target);
    if (!item) return;
    if (event.target.matches('[data-pick]')) { if (event.target.checked) picked.add(item.id); else picked.delete(item.id); asking = false; paint(); list.querySelector(`[data-id="${CSS.escape(item.id)}"] [data-pick]`)?.focus(); }
    else if (event.target.matches('[data-on]')) void act(() => call('update', { id: item.id, disabled: !event.target.checked }));
  };
  list.onsubmit = async event => {
    event.preventDefault();
    const box = event.target, item = itemOf(box), line = box.querySelector('.rs-said'), button = box.querySelector('[type=submit]');
    button.disabled = true;
    try {
      if (editing.mode === 'login') await call('login', { id: item.id, username: box.elements.username.value, secret: box.elements.secret.value, allowHttp: editing.allowHttp === true });
      else await call('update', { id: item.id, name: box.elements.name.value, ...(box.elements.address && box.elements.address.value.trim() !== editing.address ? { address: box.elements.address.value, allowHttp: editing.allowHttp === true } : {}), ...(box.querySelector('.rs-chips') ? { kinds: pressed(box) } : {}), ...(editing.type !== item.type ? { type: editing.type } : {}) });
      editing = null; await load(); onChange?.();
    } catch (error) {
      if (!box.isConnected) return;
      line.hidden = false; line.textContent = resourceError(error, locale); button.disabled = false;
      if (/_INSECURE$/.test(codeOf(error))) { editing.allowHttp = true; button.textContent = w.send; }
    }
  };
  $('[data-bulk]').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('ask' in button.dataset) { asking = true; paint(); $('[data-keep]').focus(); }
    else if ('keep' in button.dataset) { asking = false; paint(); }
    else void act(async () => { const does = button.dataset.do; asking = false; const done = await call('bulk', { ids: [...picked], does }); if (does === 'remove') picked.clear(); if (done.failed.length) throw Error(''); });
  };
  $('[data-bulk]').onchange = event => { if (!event.target.matches('[data-all]')) return; picked = new Set(event.target.checked ? items.map(item => item.id) : []); paint(); $('[data-all]')?.focus(); };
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
    $('[data-bulk]').hidden = false; $('[data-bulk]').toggleAttribute('data-on', true);
    $('[data-bulk]').innerHTML = `<strong>${esc(w.preview(add, count('have'), count('bad')))}</strong><span class="rs-gap"></span><button type="button" class="secondary" data-stop>${esc(w.cancel)}</button><button type="button" class="rg-cta" data-write ${add ? '' : 'disabled'}>${esc(w.doImport(add))}</button>`;
    list.innerHTML = preview.items.map(item => `<li class="rs-row" data-does="${item.does}"><div class="rs-main"><span class="rs-art">${picture(item.type || 'website')}</span><span class="rs-text"><span class="rs-name">${esc(item.name || item.address || '—')}</span><span class="rs-meta">${item.problem ? `<span>${esc(w.errors[item.problem] || w.failed)}</span>${item.name ? place(item.address) : ''}` : [item.kinds.map(kind => w.kinds[kind]).join(locale === 'en' ? ', ' : '、'), w.types[item.type]].filter(Boolean).map(part => `<span>${esc(part)}</span>`).join('') + place(item.address)}</span></span><span class="rs-does">${esc(w.does[item.does])}</span></div></li>`).join('');
    $('[data-stop]').onclick = event => { event.stopPropagation(); preview = null; paint(); };
    $('[data-write]').onclick = async event => {
      event.stopPropagation(); const button = event.currentTarget; button.disabled = true;
      try { const done = await call('import', { text: preview.text }); preview = null; ({ items } = done); note(w.imported(done.added) + (done.failed ? w.failedSome(done.failed) : '')); paint(); onChange?.(); }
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
      const text = await one.text(), { items: found } = await call('preview', { text });
      preview = { text, items: found }; say(''); note(''); paint();
    } catch (error) { note(resourceError(error, locale), 'bad'); }
  };
  $('[data-export]').onclick = async () => {
    try {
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
  d.addEventListener('close', () => { undrop(); local.close(); closeLibraryMenu(d); if (current === d) current = null; d.remove(); onClose?.(); }, { once: true });
  document.body.append(d); d.showModal(); form.elements.address.focus();
  if (paths.length) void local.take(paths);
  paint(); load().catch(error => note(resourceError(error, locale), 'bad'));
  return d;
}
