// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 › 账号与联网 里的 Bangumi 一块（services/bangumi-sync）。连接、第一次的对照、拿不准的、库里没有的、撤回。
   另外给详情页的 bangumi-detail.js 提供同一套找条目的面板和报错文字。 */
import { libraryStatusName } from './library-items.js';

const TOKEN_PAGE = 'https://next.bgm.tv/demo/access-token/create';
const SUBJECT = 'https://bgm.tv/subject/';
const ROWS = 60;

const T = {
  zh: {
    title: 'Bangumi', intro: '连上你的 Bangumi 账号，库里的状态和那边的收藏就会一起更新。令牌加密存在这台电脑上，不经过 MeguLit 的服务器。',
    getToken: '去 Bangumi 生成令牌', token: '把生成的令牌贴到这里',
    guide: ['先登录 Bangumi，登录后会看到这样的表单。', '名称随便填，比如 MeguLit。', '有效期改成 365 天。默认只有 7 天，不改的话一周就要重来。', '权限范围只勾最上面两项，「获取用户收藏」和「修改用户收藏」。别全勾，那样令牌还能发帖、改账号设置。', '点最下面的 Submit。页面顶上绿色条里那串 40 位的字母数字就是令牌，马上复制，它只显示这一次。没复制到就再生成一个。', '回来贴到下面，点「连接」。'],
    notPasskey: '令牌不是 Bangumi 的密码，也不是 Bangumi 设置里的 Passkey。', guideImage: 'Bangumi 生成令牌的表单：名称填了 megulit，有效期选了 365 天，权限范围只勾了最上面两项',
    csrf: '网页上报 Invalid CSRF token 怎么办', csrfDo: ['开一个无痕窗口。Chrome 和 Edge 按 Ctrl+Shift+N，Firefox 按 Ctrl+Shift+P。', '在里面打开这个网址，登录后照上面再做一次。'], csrfWhy: '这是 Bangumi 网站的 bug。这个浏览器以前登录过另一个 Bangumi 账号就会这样，刷新和重新登录都没用。', copy: '复制网址', copied: '已复制', connect: '连接', connecting: '正在连接…', disconnect: '断开', disconnected: '已断开，两边的内容都还在',
    never: '还没有同步过', synced: '{at}同步过', now: '刚刚', syncedNow: '刚刚同步过', sync: '现在同步', cancel: '停下', expired: '令牌过期了，去 Bangumi 重新生成一个贴进来就能接着用。',
    phase: { start: '准备中…', pull: '正在取你的收藏 {done} / {total}', match: '正在给库里的作品找对应的条目 {done} / {total}', write: '正在同步 {done} / {total}', undo: '正在撤回 {done} / {total}', add: '正在加入库 {done} / {total}' },
    firstNone: '两边没有不一样的地方，确认后就开始自动同步。', first: '有 {n} 部两边不一样。先选好听谁的，选之前两边都不会动。', later: '有 {n} 部两边不一样',
    allBangumi: '都以 Bangumi 为准', allMegulit: '都以 MeguLit 为准', start: '开始同步', startPicks: '按我选的开始同步', applyPicks: '按我选的同步', keep: '没选的两边都不动。',
    none: '没有', here: 'MeguLit', rate: '{n} 分', ep: '看到第 {n} 话', watched: '看到第 {n} 集', vol: '看到第 {n} 卷',
    unsure: '有 {n} 部拿不准是不是同一部，先没同步', reason: { several: '几个版本对到了不同的条目', name: '名字不一样', kind: '一边是小说，一边是漫画' }, maybe: '可能是「{title}」', yes: '是这部', other: '换一个', skip: '不同步这部',
    missing: 'Bangumi 上有 {n} 部库里没有', look: '看看有哪些', fold: '收起', filter: '按名字找', add: '把选中的 {n} 部加入库', addNone: '加入库', more: '再看一些', nothing: '没有找到',
    privacy: '新加到 Bangumi 的收藏', privacyOptions: { adult: '成人作品只有自己能看到', all: '全部只有自己能看到', none: '全部公开' },
    undo: '撤回最近一次同步', undoGo: '撤回', undoCount: '{at}，改了 {n} 部', left: '这些是同步时新加到 Bangumi 的，那边不让程序删，不想留的话点开自己删一下：',
    search: '搜 Bangumi', searchGo: '搜索', err: { BANGUMI_TOKEN_SHAPE: '这不像是令牌。令牌是一串 40 位的字母数字，中间没有空格和冒号，在网页顶上的绿色条里', BANGUMI_TOKEN_INVALID: '这个令牌用不了，看看是不是没复制全', BANGUMI_TOKEN_EXPIRED: '令牌过期了，重新生成一个吧', BANGUMI_BUSY: 'Bangumi 让我们慢一点，过一会儿会自己接着同步',
      BANGUMI_OFFLINE: '连不上 Bangumi，本机的状态都还在，连上后会补上', BANGUMI_REFUSED: 'Bangumi 没有接受这次请求，晚点再试试', BANGUMI_WORKING: '正在同步，等它做完', BANGUMI_ENTRY_TYPE: '这个条目的类型不对，换一个', BANGUMI_ENTRY_MISSING: 'Bangumi 上找不到这个条目',
      NOVEL_ONLINE_NOT_BOOK: '这个条目不能用，换一个', VAULT_UNAVAILABLE: 'Windows 的加密存储用不了，没法保存令牌', other: '没成功，再试一次吧' }
  },
  en: {
    title: 'Bangumi', intro: 'Connect your Bangumi account and the statuses in your library stay in step with your collection there. The token is encrypted on this PC and never goes through MeguLit’s servers.',
    getToken: 'Create a token on Bangumi', token: 'Paste the token here',
    guide: ['Sign in to Bangumi, and you will see a form like the one in the picture.', '名称 (name) can be anything, such as MeguLit.', 'Set 有效期 (valid for) to 365天 (365 days). The default is 7 days, and with that you would have to do this again in a week.', 'Under 权限范围 (permissions), tick only the top two: 获取用户收藏 (read your collection) and 修改用户收藏 (change your collection). If you tick everything, the token can also post as you and change your account settings.', 'Press Submit at the bottom. A green bar appears at the top of the page, and the string of 40 letters and digits in it is your token. Copy it right away, because it is shown only once. If you didn’t copy it in time, create another one.', 'Come back, paste it below and press Connect.'],
    notPasskey: 'The token is neither your Bangumi password nor the Passkey in Bangumi’s settings.', guideImage: 'Bangumi’s token form: the name is megulit, 365 days is selected and only the top two permissions are ticked',
    csrf: 'If the page says “Invalid CSRF token”', csrfDo: ['Open a private window with Ctrl+Shift+N in Chrome or Edge, or Ctrl+Shift+P in Firefox.', 'In that window, open the address below, sign in and follow the token steps again.'], csrfWhy: 'This is a bug on Bangumi’s site. It happens if you have signed in to a different Bangumi account in this browser before. Refreshing or signing in again does not help.', copy: 'Copy address', copied: 'Copied', connect: 'Connect', connecting: 'Connecting…', disconnect: 'Disconnect', disconnected: 'Disconnected. Nothing was removed on either side',
    never: 'Not synced yet', synced: 'Synced {at}', now: 'just now', syncedNow: 'Synced just now', sync: 'Sync now', cancel: 'Stop', expired: 'The token has expired. Create a new one on Bangumi and paste it here to carry on.',
    phase: { start: 'Getting ready…', pull: 'Reading your collection {done} / {total}', match: 'Matching your library {done} / {total}', write: 'Syncing {done} / {total}', undo: 'Undoing {done} / {total}', add: 'Adding to your library {done} / {total}' },
    firstNone: 'Both sides already agree. Confirm and syncing starts.', first: '{n} works differ. Choose which side to follow first; nothing changes until you do.', later: '{n} works differ',
    allBangumi: 'Follow Bangumi', allMegulit: 'Follow MeguLit', start: 'Start syncing', startPicks: 'Start with my choices', applyPicks: 'Sync my choices', keep: 'Anything you leave alone stays as it is on both sides.',
    none: 'None', here: 'MeguLit', rate: 'Rated {n}', ep: 'Chapter {n}', watched: 'Episode {n}', vol: 'Volume {n}',
    unsure: '{n} works might not be the same entry, so they are not synced yet', reason: { several: 'Its versions match different entries', name: 'The names differ', kind: 'One is a novel, the other a manga' }, maybe: 'Maybe “{title}”', yes: 'That’s it', other: 'Pick another', skip: 'Don’t sync this',
    missing: '{n} works on Bangumi are not in your library', look: 'Show them', fold: 'Hide', filter: 'Find by name', add: 'Add {n} to the library', addNone: 'Add to library', more: 'Show more', nothing: 'Nothing found',
    privacy: 'New entries on Bangumi', privacyOptions: { adult: 'Adult works are private', all: 'All private', none: 'All public' },
    undo: 'Undo the last sync', undoGo: 'Undo', undoCount: '{at}, {n} works changed', left: 'These were added to Bangumi by the sync. Apps can’t delete them there, so open the ones you don’t want and remove them yourself:',
    search: 'Search Bangumi', searchGo: 'Search', err: { BANGUMI_TOKEN_SHAPE: 'That doesn’t look like a token. A token is 40 letters and digits with no spaces or colons, shown in the green bar at the top of the Bangumi page', BANGUMI_TOKEN_INVALID: 'That token doesn’t work. Was all of it copied?', BANGUMI_TOKEN_EXPIRED: 'The token has expired. Create a new one', BANGUMI_BUSY: 'Bangumi asked us to slow down. Syncing carries on by itself in a while',
      BANGUMI_OFFLINE: 'Can’t reach Bangumi. Your statuses are safe here and will be sent once it’s back', BANGUMI_REFUSED: 'Bangumi didn’t accept that. Try again later', BANGUMI_WORKING: 'A sync is running. Wait for it to finish', BANGUMI_ENTRY_TYPE: 'That entry is a different kind of work. Pick another', BANGUMI_ENTRY_MISSING: 'Bangumi has no such entry',
      NOVEL_ONLINE_NOT_BOOK: 'That entry can’t be used. Pick another', VAULT_UNAVAILABLE: 'Windows protected storage isn’t available, so the token can’t be saved', other: 'That didn’t work. Try again' }
  },
  ja: {
    title: 'Bangumi', intro: 'Bangumi のアカウントをつなぐと、ライブラリのステータスと向こうのコレクションが一緒に更新されます。トークンはこの PC に暗号化して保存し、MeguLit のサーバーは通りません。',
    getToken: 'Bangumi でトークンを作る', token: '作ったトークンをここに貼り付け',
    guide: ['Bangumi にログインすると、画像のようなフォームが表示されます。', '「名称」（名前）は何でもかまいません。MeguLit などと入れてください。', '「有效期」（有効期限）を「365天」（365 日）に変えます。初期設定は 7 日で、そのままだと一週間で期限が切れ、作り直すことになります。', '「权限范围」（権限）では、一番上の「获取用户收藏」（コレクションの読み取り）とその下の「修改用户收藏」（コレクションの変更）の 2 つだけにチェックを入れます。すべてチェックすると、投稿やアカウント設定の変更までできるトークンになってしまいます。', '一番下の Submit を押します。ページ上部の緑の帯に出る 40 文字の英数字がトークンです。一度しか表示されないので、すぐコピーしてください。コピーしそびれたら、もう一度作れば大丈夫です。', 'MeguLit に戻り、下の欄にトークンを貼り付けて「つなぐ」を押します。'],
    notPasskey: 'トークンは Bangumi のパスワードでも、Bangumi の設定にある Passkey でもありません。', guideImage: 'Bangumi のトークン作成フォーム。名前は megulit、有効期限は 365 日、権限は上の 2 つだけにチェックが入っている',
    csrf: 'Invalid CSRF token と表示されたら', csrfDo: ['シークレットウィンドウ（プライベートウィンドウ）を開きます。Chrome と Edge は Ctrl+Shift+N、Firefox は Ctrl+Shift+P です。', '開いたウィンドウで下のアドレスを開き、ログインして、トークンを作る手順をもう一度行います。'], csrfWhy: 'Bangumi のサイトの不具合です。以前このブラウザで別の Bangumi アカウントにログインしたことがあると起こります。ページを再読み込みしても、ログインし直しても直りません。', copy: 'アドレスをコピー', copied: 'コピーしました', connect: 'つなぐ', connecting: '接続中…', disconnect: '切断', disconnected: '切断しました。どちらの内容もそのままです',
    never: 'まだ同期していません', synced: '{at}に同期', now: 'たった今', syncedNow: 'たった今同期しました', sync: '今すぐ同期', cancel: '止める', expired: 'トークンの期限が切れました。Bangumi で新しく作って貼り付ければ続きから使えます。',
    phase: { start: '準備中…', pull: 'コレクションを読み込み中 {done} / {total}', match: 'ライブラリの作品と照合中 {done} / {total}', write: '同期中 {done} / {total}', undo: '元に戻しています {done} / {total}', add: 'ライブラリに追加中 {done} / {total}' },
    firstNone: '違いはありません。確認すると自動で同期が始まります。', first: '{n} 作品で内容が違います。どちらに合わせるか選んでください。選ぶまで何も変わりません。', later: '{n} 作品で内容が違います',
    allBangumi: 'Bangumi に合わせる', allMegulit: 'MeguLit に合わせる', start: '同期を始める', startPicks: '選んだとおりに始める', applyPicks: '選んだとおりに同期', keep: '選ばなかった作品はどちらも変わりません。',
    none: 'なし', here: 'MeguLit', rate: '{n} 点', ep: '第 {n} 話まで', watched: '第 {n} 話まで視聴', vol: '第 {n} 巻まで',
    unsure: '{n} 作品は同じ作品か確かめられないので、まだ同期していません', reason: { several: 'バージョンごとに違う項目になっています', name: '名前が違います', kind: '小説と漫画で種類が違います' }, maybe: '「{title}」かもしれません', yes: 'これで合ってる', other: '別のを選ぶ', skip: '同期しない',
    missing: 'ライブラリにない作品が Bangumi に {n} 件あります', look: '見てみる', fold: '閉じる', filter: '名前で探す', add: '選んだ {n} 件をライブラリに追加', addNone: 'ライブラリに追加', more: 'もっと見る', nothing: '見つかりません',
    privacy: 'Bangumi に新しく加える作品', privacyOptions: { adult: '成人向けは自分だけに表示', all: 'すべて自分だけに表示', none: 'すべて公開' },
    undo: '最後の同期を元に戻す', undoGo: '元に戻す', undoCount: '{at}、{n} 作品を変更', left: '同期で Bangumi に新しく加わった作品です。アプリからは消せないので、いらないものは開いて自分で消してください：',
    search: 'Bangumi を検索', searchGo: '検索', err: { BANGUMI_TOKEN_SHAPE: 'トークンではないようです。トークンは空白やコロンのない 40 文字の英数字で、Bangumi のページ上部の緑の帯に表示されます', BANGUMI_TOKEN_INVALID: 'このトークンは使えません。全部コピーできているか確かめてください', BANGUMI_TOKEN_EXPIRED: 'トークンの期限が切れました。作り直してください', BANGUMI_BUSY: 'Bangumi の制限にかかりました。しばらくすると自動で続きます',
      BANGUMI_OFFLINE: 'Bangumi につながりません。この PC のステータスは残っていて、つながったら送ります', BANGUMI_REFUSED: 'Bangumi が受け付けませんでした。あとで試してください', BANGUMI_WORKING: '同期中です。終わるまで待ってください', BANGUMI_ENTRY_TYPE: '種類の違う項目です。別のを選んでください', BANGUMI_ENTRY_MISSING: 'Bangumi にこの項目はありません',
      NOVEL_ONLINE_NOT_BOOK: 'この項目は使えません。別のを選んでください', VAULT_UNAVAILABLE: 'Windows の暗号化ストアが使えず、トークンを保存できません', other: 'うまくいきませんでした。もう一度試してください' }
  }
};
export const bangumiWords = locale => T[locale] || T.zh;
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
export function bangumiError(t, error) {
  const raw = String(error?.code || error?.message || error || '');
  return t.err[Object.keys(t.err).find(code => raw.includes(code))] || t.err.other;
}
export const openSubject = (api, id) => api('open_source', { url: SUBJECT + id });

const justNow = at => Date.now() - at < 60000;
function ago(at, locale) {
  if (justNow(at)) return bangumiWords(locale).now;
  const seconds = Math.min(0, Math.round((at - Date.now()) / 1000));
  const format = new Intl.RelativeTimeFormat({ zh: 'zh-CN', ja: 'ja', en: 'en' }[locale], { numeric: 'auto' });
  return seconds > -3600 ? format.format(Math.round(seconds / 60), 'minute') : seconds > -86400 ? format.format(Math.round(seconds / 3600), 'hour') : format.format(Math.round(seconds / 86400), 'day');
}

/* 找条目：搜索框和结果，选中就定下。设置里和详情页用同一个 */
export function mountEntrySearch(host, { api, locale, esc, item, query, onPicked }) {
  const t = bangumiWords(locale);
  host.innerHTML = `<form class="bgm-search"><input type="search" maxlength="120" value="${esc(query || '')}" aria-label="${esc(t.search)}" placeholder="${esc(t.search)}"><button class="secondary">${esc(t.searchGo)}</button></form><p class="settings-help" role="status" hidden></p><ul class="bgm-found"></ul>`;
  const form = host.querySelector('form'), status = host.querySelector('[role=status]'), list = host.querySelector('ul');
  const say = text => { status.textContent = text; status.hidden = !text; };
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    form.lastElementChild.disabled = true;
    say('');
    try {
      const { items } = await api('bangumi_search', { item, query: form.firstElementChild.value });
      list.innerHTML = items.map(row => `<li><button type="button" class="bgm-pick" data-id="${row.id}"><span lang="ja">${esc(row.name || row.title)}</span><small>${esc([row.title === row.name ? '' : row.title, row.year].filter(Boolean).join(' · '))}</small></button></li>`).join('');
      if (!items.length) say(t.nothing);
    } catch (error) { say(bangumiError(t, error)); }
    form.lastElementChild.disabled = false;
  };
  list.onclick = async event => {
    const pick = event.target.closest('[data-id]');
    if (!pick) return;
    for (const button of list.querySelectorAll('button')) button.disabled = true;
    try { onPicked(await api('bangumi_bind', { item, id: Number(pick.dataset.id) })); }
    catch (error) {
      say(bangumiError(t, error));
      for (const button of list.querySelectorAll('button')) button.disabled = false;
    }
  };
  form.firstElementChild.focus();
}

export async function mountBangumiSettings({ target, api, locale, esc, toast }) {
  const t = bangumiWords(locale);
  const panel = document.createElement('section');
  panel.className = 'panel bgm-sync';
  target.replaceChildren(panel);
  const picks = {}, chosen = new Set();
  let status, lists, timer, shown = ROWS, open = false, missing = { items: [], total: 0, query: '' };

  const button = (action, label, kind = 'secondary', extra = '') => `<button type="button" class="${kind}" data-act="${action}" ${extra}>${esc(label)}</button>`;
  const valueText = (row, { field }, value) => field === 'status' ? statusName(value, row.type) : fill(t[field === 'ep' && row.type === 'video' ? 'watched' : field], { n: value });
  /* 只写有值的，一项都没有才写「没有」 */
  const sideText = (row, key) => row.fields.filter(field => field[key] != null).map(field => valueText(row, field, field[key])).join(' · ') || t.none;
  const statusName = (value, type) => libraryStatusName(value, locale, type === 'video' ? 'mixed' : type);
  const busy = () => Boolean(status.job);

  /* 步骤、报错时的办法和输入框放在一起：没连接和令牌过期时出现，连上就没有了 */
  function tokenForm() {
    const list = steps => steps.map(step => `<li>${esc(step)}</li>`).join('');
    return `<div class="bgm-guide"><div class="bgm-how">${button('page', t.getToken)}<ol>${list(t.guide)}</ol><p>${esc(t.notPasskey)}</p></div><img src="assets/bangumi-token-form.webp" width="320" height="376" alt="${esc(t.guideImage)}"></div>
      <details class="settings-more bgm-csrf"><summary><span class="settings-label">${esc(t.csrf)}</span></summary><ol>${list(t.csrfDo)}</ol><p class="review-controls"><code>${esc(TOKEN_PAGE)}</code>${button('copy', t.copy)}</p><p>${esc(t.csrfWhy)}</p></details>
      <div class="review-controls bgm-connect"><input type="password" name="bangumi-token" autocomplete="off" spellcheck="false" aria-label="${esc(t.token)}" placeholder="${esc(t.token)}">${button('connect', t.connect, 'primary')}</div>`;
  }
  function differentHTML() {
    const rows = lists.different;
    if (!rows.length && status.previewed) return '';
    const side = (row, key, name) => `<button type="button" class="bgm-side" data-side="${key}" data-id="${row.id}" aria-pressed="${picks[row.id] === key}"><small>${esc(name)}</small><span>${esc(sideText(row, key))}</span></button>`;
    const picked = rows.filter(row => picks[row.id]).length;
    return `<div class="bgm-part" data-part="different"><p class="settings-label">${esc(rows.length ? fill(status.previewed ? t.later : t.first, { n: rows.length }) : t.firstNone)}</p>${rows.length ? `<div class="review-controls">${button('all-bangumi', t.allBangumi)}${button('all-megulit', t.allMegulit)}</div>
      <ul class="bgm-list">${rows.slice(0, shown).map(row => `<li><span class="bgm-name" lang="ja">${esc(row.title)}</span><span class="bgm-sides" role="group" aria-label="${esc(row.title)}">${side(row, 'bangumi', 'Bangumi')}${side(row, 'megulit', t.here)}</span></li>`).join('')}</ul>${rows.length > shown ? button('more-different', t.more, 'text-button') : ''}` : ''}
      ${!status.previewed || picked ? `<div class="review-controls">${button('apply', status.previewed ? t.applyPicks : picked ? t.startPicks : t.start, 'primary')}${rows.length ? `<span class="settings-help">${esc(t.keep)}</span>` : ''}</div>` : ''}</div>`;
  }
  function unsureHTML() {
    if (!lists.unsure.length) return '';
    return `<div class="bgm-part" data-part="unsure"><p class="settings-label">${esc(fill(t.unsure, { n: lists.unsure.length }))}</p><ul class="bgm-list">${lists.unsure.slice(0, shown).map(row => `<li data-item="${esc(row.item)}"><span class="bgm-name"><span lang="ja">${esc(row.title)}</span><small>${esc(fill(t.maybe, { title: row.candidate.title }) + ' · ' + t.reason[row.reason])}</small></span><span class="review-controls">${button('yes', t.yes, 'secondary', `data-id="${row.candidate.id}"`)}${button('other', t.other, 'text-button')}${button('skip', t.skip, 'text-button')}</span><div class="bgm-finder" hidden></div></li>`).join('')}</ul></div>`;
  }
  function missingHTML() {
    if (!lists.missing) return '';
    return `<div class="bgm-part" data-part="missing"><div class="settings-row"><span class="settings-label">${esc(fill(t.missing, { n: lists.missing }))}</span>${button('look', open ? t.fold : t.look, 'text-button', `aria-expanded="${open}"`)}</div>${open ? `<div class="review-controls"><input type="search" data-filter value="${esc(missing.query)}" aria-label="${esc(t.filter)}" placeholder="${esc(t.filter)}">${button('add', chosen.size ? fill(t.add, { n: chosen.size }) : t.addNone, 'primary', chosen.size ? '' : 'disabled')}</div>
      <ul class="bgm-list">${missing.items.map(row => `<li><label class="bgm-check"><input type="checkbox" data-id="${row.id}" ${chosen.has(row.id) ? 'checked' : ''}><span class="bgm-name"><span lang="ja">${esc(row.name || row.title)}</span><small>${esc([row.title === row.name ? '' : row.title, row.year, statusName(row.status, row.type), row.rate ? fill(t.rate, { n: row.rate }) : ''].filter(Boolean).join(' · '))}</small></span></label></li>`).join('')}</ul>${missing.items.length < missing.total ? button('more-missing', t.more, 'text-button') : missing.total ? '' : `<p class="settings-help">${esc(t.nothing)}</p>`}` : ''}</div>`;
  }
  const phaseText = () => fill(t.phase[status.job.phase] || t.phase.start, status.job);

  function render() {
    const head = `<h3 class="panel-title">${esc(t.title)}</h3>`;
    if (!status.connected) { panel.innerHTML = `${head}<p class="settings-help">${esc(t.intro)}</p>${tokenForm()}<p class="settings-help" role="status"></p>`; return; }
    const note = busy() ? phaseText() : status.error && !status.expired ? t.err[status.error] || t.err.other : status.syncedAt ? justNow(status.syncedAt) ? t.syncedNow : fill(t.synced, { at: ago(status.syncedAt, locale) }) : t.never;
    const left = status.left?.length ? `<div class="bgm-part"><p class="settings-help">${esc(t.left)}</p><p class="review-controls">${status.left.map(row => button('open', row.title, 'text-button', `data-id="${row.id}"`)).join('')}</p></div>` : '';
    const undo = lists?.undo ? `<div class="settings-row"><span class="setting-description"><span class="settings-label">${esc(t.undo)}</span><small class="settings-help">${esc(fill(t.undoCount, { at: ago(lists.undo.at, locale), n: lists.undo.count }))}</small></span>${button('undo', t.undoGo)}</div>` : '';
    panel.innerHTML = `${head}<div class="settings-row"><span class="setting-description"><span class="settings-label">${esc(status.name)}</span><small class="settings-help" role="status" data-note>${esc(note)}</small></span><span class="review-controls">${busy() ? button('cancel', t.cancel) : status.expired ? '' : button('sync', t.sync)}${button('disconnect', t.disconnect, 'text-button')}</span></div>
      ${status.expired ? `<p class="settings-help">${esc(t.expired)}</p>${tokenForm()}<p class="settings-help" role="status"></p>` : ''}${left}${busy() || status.expired || !lists || !status.syncedAt ? '' : differentHTML() + unsureHTML() + missingHTML()}
      <label class="settings-row"><span class="settings-label">${esc(t.privacy)}</span><select data-privacy>${Object.entries(t.privacyOptions).map(([key, label]) => `<option value="${key}" ${status.privacy === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>${busy() ? '' : undo}`;
  }
  async function load() {
    clearTimeout(timer);
    status = await api('bangumi_status');
    lists = status.connected && !status.job ? await api('bangumi_lists').catch(() => null) : null;
    if (!target.isConnected) return;
    if (open && lists) await page(0);
    render();
    watch();
  }
  /* 后台在做事时每秒看一次进度；做完重新取一遍列表 */
  function watch() {
    clearTimeout(timer);
    if (!busy()) return;
    timer = setTimeout(async () => {
      if (!target.isConnected) return;
      const next = await api('bangumi_status').catch(() => status);
      if (!next.job) return void load().catch(() => {});
      status = next;
      const note = panel.querySelector('[data-note]');
      if (note) note.textContent = phaseText();
      watch();
    }, 1000);
  }
  async function page(offset) {
    const next = await api('bangumi_missing', { offset, query: missing.query });
    missing = { ...missing, total: next.total, items: offset ? [...missing.items, ...next.items] : next.items };
  }
  /* 重画会换掉整块：焦点还给同一个按钮 */
  function repaint(selector) { render(); if (selector) panel.querySelector(selector)?.focus(); }
  const start = async (action, request) => { await api(action, request); for (const id of Object.keys(picks)) delete picks[id]; await load(); };

  const act = {
    page: () => api('open_source', { url: TOKEN_PAGE }),
    async copy(control) {
      try { await navigator.clipboard.writeText(TOKEN_PAGE); control.textContent = t.copied; }
      catch { getSelection().selectAllChildren(panel.querySelector('.bgm-csrf code')); }
    },
    async connect(control) {
      const input = panel.querySelector('[name=bangumi-token]');
      if (!input.value.trim()) return input.focus();
      control.textContent = t.connecting;
      try { await api('bangumi_connect', { token: input.value }); await load(); }
      catch (error) { control.textContent = t.connect; [...panel.querySelectorAll('[role=status]')].at(-1).textContent = bangumiError(t, error); }
    },
    async disconnect() { await api('bangumi_disconnect'); toast(t.disconnected); await load(); },
    sync: () => start('bangumi_sync'),
    cancel: async () => { await api('bangumi_cancel'); await load(); },
    undo: () => start('bangumi_undo'),
    'all-bangumi': () => start('bangumi_apply', { side: 'bangumi' }),
    'all-megulit': () => start('bangumi_apply', { side: 'megulit' }),
    apply: () => start('bangumi_apply', { picks: { ...picks } }),
    'more-different': () => { shown += ROWS; repaint(); },
    open: control => openSubject(api, control.dataset.id),
    async yes(control) { await api('bangumi_bind', { item: control.closest('[data-item]').dataset.item, id: Number(control.dataset.id) }); await load(); },
    async skip(control) { await api('bangumi_skip', { item: control.closest('[data-item]').dataset.item, on: true }); await load(); },
    other(control) {
      const row = control.closest('[data-item]'), finder = row.querySelector('.bgm-finder');
      finder.hidden = !finder.hidden;
      if (!finder.hidden) mountEntrySearch(finder, { api, locale, esc, item: row.dataset.item, query: row.querySelector('[lang=ja]').textContent, onPicked: () => load() });
    },
    async look() { open = !open; if (open) await page(0); repaint('[data-act=look]'); },
    async 'more-missing'() { await page(missing.items.length); repaint(); },
    async add() { await api('bangumi_add', { ids: [...chosen] }); chosen.clear(); await load(); }
  };
  panel.addEventListener('click', async event => {
    const side = event.target.closest('[data-side]');
    if (side) {
      const { id, side: want } = side.dataset;
      if (picks[id] === want) delete picks[id]; else picks[id] = want;
      const top = panel.querySelector('[data-part=different] .bgm-list').scrollTop;
      repaint(`[data-side="${want}"][data-id="${id}"]`);
      panel.querySelector('[data-part=different] .bgm-list').scrollTop = top;
      return;
    }
    const control = event.target.closest('[data-act]');
    if (!control || control.disabled) return;
    control.disabled = true;
    try { await act[control.dataset.act](control); }
    catch (error) { toast(bangumiError(t, error)); }
    finally { control.disabled = false; }
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.name === 'bangumi-token') { event.preventDefault(); panel.querySelector('[data-act=connect]').click(); }
  });
  panel.addEventListener('change', event => {
    const box = event.target;
    if (box.matches('[data-privacy]')) api('bangumi_privacy', { privacy: box.value }).then(next => { status.privacy = next.privacy; }).catch(error => toast(bangumiError(t, error)));
    if (box.type !== 'checkbox') return;
    if (box.checked) chosen.add(Number(box.dataset.id)); else chosen.delete(Number(box.dataset.id));
    const add = panel.querySelector('[data-act=add]');
    add.disabled = !chosen.size;
    add.textContent = chosen.size ? fill(t.add, { n: chosen.size }) : t.addNone;
  });
  let typing;
  panel.addEventListener('input', event => {
    if (!event.target.matches('[data-filter]')) return;
    clearTimeout(typing);
    missing.query = event.target.value;
    typing = setTimeout(async () => {
      await page(0).catch(() => {});
      if (!target.isConnected) return;
      repaint('[data-filter]');
      const input = panel.querySelector('[data-filter]');
      input?.setSelectionRange(input.value.length, input.value.length);
    }, 250);
  });
  await load();
}
